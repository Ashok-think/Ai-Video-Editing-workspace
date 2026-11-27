/**
 * Talking-head engines: cut a footage clip to the kept parts of its speech,
 * key a green screen to a video with real transparency, and find where the
 * speaker is so captions and graphics can stay clear of the face.
 *
 *   cutOps(store, compositionId, clipNodeId, keep, opts)
 *       patch ops (for project_apply_patch) that replace one clip, and the
 *       audio clips that carry its sound, with the kept pieces back to back;
 *       later layers move up (ripple, optional) and caption layers made from
 *       speech move with their words
 *   keyGreenScreen(input, output, opts)
 *       FFmpeg chromakey (or colorkey) plus despill, written as VP9 WebM with
 *       alpha (yuva420p). The desktop preview (Chromium) plays its
 *       transparency, and the exporter decodes it with libvpx-vp9, which keeps
 *       the alpha that FFmpeg's own VP9 decoder drops (alphaDecoder in media.ts)
 *   subjectBox(matte, opts)
 *       the subject's box and an estimated head box over time, from the alpha
 *       of a keyed WebM or the brightness of a matte video
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { TICKS_PER_SECOND, findComposition, sampleAnimation, ticksPerFrame, type Animation, type Node, type PatchOp, type Project, type TimedSpeechWord } from "@layerstage/core";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { alphaDecoder, probeMedia } from "./media.ts";

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const sec = (ticks: number) => ticks / TICKS_PER_SECOND;

// ------------------------------------------------------------------ cutting

export interface CutOpsOptions {
  /** Move the layers after the clip up by the time saved and shorten the composition (default true). */
  ripple?: boolean;
  /** Audio clips that carry the clip's sound, besides those found (the same file in sync, or a voice clip with exactly the clip's timing and trim). */
  audioNodeIds?: readonly string[];
  /** Move caption layers made from speech with their words (default true). */
  captions?: boolean;
  /**
   * The speech words, in seconds of the clip's source file. With them a
   * caption whose text is exactly its spoken words loses the words that were
   * cut, and goes when all of them were.
   */
  words?: readonly Pick<TimedSpeechWord, "text" | "start" | "end">[];
  /** Fade at each join of a separate audio clip, so the cut does not click (default 4 ms). */
  joinFadeMs?: number;
}

export interface CutPiece {
  node_id: string;
  /** Seconds of the source file. */
  source: [number, number];
  /** Seconds on the composition's timeline. */
  start: number;
  duration: number;
}

export interface CutOpsResult {
  /** The revision the ops were built against: pass it as base_revision. */
  base_revision: number;
  ops: PatchOp[];
  message: string;
  pieces: CutPiece[];
  /** Separate audio clips cut the same way, with the ids of their pieces. */
  audio: { node_id: string; pieces: string[] }[];
  captions: { moved: string[]; rewritten: string[]; removed: string[] };
  /** Other layers moved or shortened by the ripple. */
  rippled: string[];
  /** Layers that needed a judgement call, for the person to check. */
  review: string[];
  saved_seconds: number;
  composition_seconds: { before: number; after: number };
}

/** Patches hold at most this many ops. */
const MAX_OPS = 500;
const MAX_KEYS = 200;

/** Text layers made from speech: captions_add and similar tools. */
export function isCaptionNode(node: Node): boolean {
  return node.type === "text" && (/caption/i.test(node.provenance.tool ?? "") || /^caption\b/i.test(node.name) || /-caption-\d+$/.test(node.node_id));
}

/** Easing of the segment an animation is in at local time t: "hold" holds, the rest are sampled linearly when cut. */
function cutEasing(animation: Animation, t: number): Animation["keys"][number]["easing"] {
  const k = animation.keys.findLast((key) => key.at <= t);
  return k?.easing === "hold" && animation.keys.some((key) => key.at > t) ? "hold" : "linear";
}

/**
 * An animation restricted to the local range [from, to] and rebased to 0, so
 * the visible motion is unchanged: keys inside are kept, both ends are
 * sampled, and a partly kept eased segment is sampled every few frames.
 */
function sliceAnimation(animation: Animation, from: number, to: number, tpf: number): Animation {
  const keys = animation.keys;
  const out = new Map<number, Animation["keys"][number]>();
  const put = (at: number) => out.set(at - from, { at: at - from, value: sampleAnimation(animation, at), easing: cutEasing(animation, at) });
  put(from);
  for (const [k, key] of keys.entries()) {
    if (key.at <= from || key.at >= to) continue;
    const next = keys[k + 1];
    out.set(key.at - from, { at: key.at - from, value: key.value, easing: next && next.at > to && key.easing !== "hold" ? "linear" : key.easing });
  }
  // Segments cut by from or to are sampled, since the same easing over a shorter span would look different.
  for (const edge of [from, to]) {
    const seg = keys.findIndex((k, i) => i < keys.length - 1 && k.at < edge && edge < keys[i + 1]!.at);
    if (seg < 0 || keys[seg]!.easing === "linear" || keys[seg]!.easing === "hold") continue;
    const a = Math.max(from, keys[seg]!.at);
    const b = Math.min(to, keys[seg + 1]!.at);
    const step = Math.max(tpf, Math.ceil((b - a) / tpf / 40) * tpf);
    for (let t = a + step; t < b; t += step) if (!out.has(t - from)) put(t);
  }
  put(to);
  const exact = keys.find((k) => k.at === from);
  if (exact) out.get(0)!.easing = exact.easing;
  const sorted = [...out.values()].sort((x, y) => x.at - y.at);
  return { property: animation.property, keys: sorted.length > MAX_KEYS ? [sorted[0]!, sorted.at(-1)!] : sorted };
}

/** Keys after a new, shorter duration are dropped and the value there becomes the last key. Undefined when nothing changes. */
function clipAnimations(animations: Animation[] | undefined, duration: number): Animation[] | undefined {
  if (!animations?.length || animations.every((a) => a.keys.every((k) => k.at <= duration))) return undefined;
  return animations.map((a) => {
    const keys = a.keys.filter((k) => k.at <= duration);
    if (keys.length === a.keys.length) return a;
    if (!keys.length || keys.at(-1)!.at < duration) keys.push({ at: duration, value: sampleAnimation(a, duration), easing: "linear" });
    return { property: a.property, keys };
  });
}

const sameWords = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, " ").trim() === b.toLowerCase().replace(/\s+/g, " ").trim();
const mid = (w: { start: number; end: number }) => (w.start + Math.max(w.start, w.end)) / 2;

/**
 * Ops that replace a footage clip (video or audio) with the parts of its
 * source in `keep` (seconds of the source file, for example findCuts' keep),
 * placed back to back where the clip starts. Audio clips of the same file in
 * sync with it (and audioNodeIds) are cut the same way, with short fades at
 * the joins. Caption layers move with the words they show; with ripple, every
 * later layer moves up by the time saved and the composition gets that much
 * shorter. Kept ranges are widened to whole frames, so no cut lands inside a
 * kept word.
 */
export function cutOps(store: { readonly project: Project }, compositionId: string, clipNodeId: string, keep: readonly (readonly [number, number])[], opts: CutOpsOptions = {}): CutOpsResult {
  const project = store.project;
  const comp = findComposition(project, compositionId);
  if (!comp) throw new Error(`Unknown composition "${compositionId}"`);
  if (comp.kind !== "video") throw new Error(`"${compositionId}" is a still image; cuts need a video composition`);
  const clip = comp.nodes.find((n) => n.node_id === clipNodeId);
  if (!clip) throw new Error(`"${clipNodeId}" is not a layer of "${compositionId}"`);
  if (clip.type !== "video" && clip.type !== "audio") throw new Error(`"${clipNodeId}" is a ${clip.type} layer; give the video (or audio) clip of the speaker`);
  if (clip.locked) throw new Error(`"${clip.name}" is locked`);
  const tpf = ticksPerFrame(comp.fps);
  const ripple = opts.ripple ?? true;
  const clipStart = clip.timing?.start ?? 0;
  const clipDur = clip.timing?.duration ?? comp.duration;
  const clipEnd = clipStart + clipDur;
  const srcStart = clip.source_start;
  const srcEnd = srcStart + clipDur;

  // Kept source ranges in ticks, widened to whole frames and merged.
  const down = (t: number) => srcStart + Math.floor((t - srcStart) / tpf) * tpf;
  const up = (t: number) => srcStart + Math.ceil((t - srcStart) / tpf) * tpf;
  const ranges: [number, number][] = [];
  for (const [a, b] of [...keep].map(([a, b]) => [Math.round(a * TICKS_PER_SECOND), Math.round(b * TICKS_PER_SECOND)] as const).sort((x, y) => x[0] - y[0])) {
    const lo = Math.max(srcStart, down(a));
    const hi = Math.min(srcEnd, up(b));
    if (hi <= lo) continue;
    const last = ranges.at(-1);
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else ranges.push([lo, hi]);
  }
  if (!ranges.length) throw new Error(`None of the kept ranges falls inside "${clip.name}" (source ${r3(sec(srcStart))}-${r3(sec(srcEnd))} s). Keep ranges are seconds of the clip's source file.`);
  let at = clipStart;
  const placed = ranges.map(([a, b]) => {
    const p = { a, b, start: at };
    at += b - a;
    return p;
  });
  const saved = clipDur - (at - clipStart);

  /** Source tick of the clip to timeline tick after the cut; a time that was cut maps to its join. */
  const sourceToTimeline = (s: number) => {
    for (const p of placed) {
      if (s < p.a) return p.start;
      if (s < p.b) return p.start + (s - p.a);
    }
    return at;
  };
  /** Timeline tick before the cut to timeline tick after it: frame-aligned inside the clip, shifted exactly after it. */
  const mapTick = (t: number) => (t <= clipStart ? t : t >= clipEnd ? (ripple ? t - saved : t) : Math.round(sourceToTimeline(srcStart + (t - clipStart)) / tpf) * tpf);
  const keptSource = (s: number) => placed.some((p) => s >= p.a && s < p.b);

  const taken = new Set<string>([...Object.keys(project.assets), ...project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)])]);
  const freshId = (base: string) => {
    const root = base.slice(0, 56);
    let id = root;
    for (let i = 2; taken.has(id); i++) id = `${root}-${i}`;
    taken.add(id);
    return id;
  };
  // Node order as it will be when each op runs, so add_node indices land right after their anchor.
  const order = comp.nodes.map((n) => n.node_id);
  const ops: PatchOp[] = [];
  const ends = new Map<string, number>(comp.nodes.map((n) => [n.node_id, n.timing ? n.timing.start + n.timing.duration : 0]));
  const addAfter = (anchor: string, node: Node) => {
    const index = order.indexOf(anchor) + 1;
    order.splice(index, 0, node.node_id);
    ops.push({ op: "add_node", composition_id: comp.composition_id, node, index });
    ends.set(node.node_id, node.timing!.start + node.timing!.duration);
  };
  const remove = (id: string) => {
    order.splice(order.indexOf(id), 1);
    ops.push({ op: "remove_node", node_id: id });
    ends.delete(id);
  };
  const joinFade = Math.round(((opts.joinFadeMs ?? 4) / 1000) * TICKS_PER_SECOND);
  /** Fades of piece k of n: the clip's own fades at its ends, a short fade at every join. */
  const fades = (k: number, n: number, dur: number, fadeIn: number, fadeOut: number) => {
    const fin = k === 0 ? Math.min(fadeIn, dur) : Math.min(joinFade, Math.floor(dur / 4));
    const fout = Math.max(0, Math.min(k === n - 1 ? fadeOut : Math.min(joinFade, Math.floor(dur / 4)), dur - fin));
    return { fade_in: fin, fade_out: fout };
  };

  /** Replaces a media node with pieces (source tick, timeline tick, length): the first keeps its id. */
  const replace = (node: Extract<Node, { type: "video" | "audio" }>, parts: { src: number; start: number; dur: number }[], animate: boolean): string[] => {
    const ids: string[] = [];
    let anchor = node.node_id;
    parts.forEach((part, k) => {
      const timing = { start: part.start, duration: part.dur };
      const audioFades = node.type === "audio" ? fades(k, parts.length, part.dur, node.fade_in, node.fade_out) : {};
      const local = part.src - node.source_start;
      const animations = animate && node.type === "video" && node.animations?.length ? node.animations.map((a) => sliceAnimation(a, local, local + part.dur, tpf)) : undefined;
      if (k === 0) {
        ops.push({ op: "update_node", node_id: node.node_id, set: { timing, source_start: part.src, ...audioFades } });
        if (animations) ops.push({ op: "set_animations", node_id: node.node_id, animations });
        ends.set(node.node_id, part.start + part.dur);
        ids.push(node.node_id);
        return;
      }
      const copy = structuredClone(node);
      copy.node_id = freshId(`${node.node_id}-${k + 1}`);
      copy.name = `${node.name} (${k + 1})`.slice(0, 120);
      copy.timing = timing;
      copy.source_start = part.src;
      delete copy.component_id;
      if (copy.type === "audio") Object.assign(copy, audioFades);
      else if (animations) copy.animations = animations;
      addAfter(anchor, copy);
      anchor = copy.node_id;
      ids.push(copy.node_id);
    });
    return ids;
  };

  // The clip itself.
  const clipIds = replace(clip, placed.map((p) => ({ src: p.a, start: p.start, dur: p.b - p.a })), true);
  const pieces: CutPiece[] = placed.map((p, k) => ({ node_id: clipIds[k]!, source: [r3(sec(p.a)), r3(sec(p.b))], start: r3(sec(p.start)), duration: r3(sec(p.b - p.a)) }));

  // Separate audio clips that carry the clip's sound: named ones, and the same file in sync with the clip.
  const explicit = new Set(opts.audioNodeIds ?? []);
  for (const id of explicit) {
    const n = comp.nodes.find((x) => x.node_id === id);
    if (!n || n.type !== "audio") throw new Error(`"${id}" is not an audio layer of "${compositionId}"`);
  }
  const offsetOf = (n: { timing?: { start: number }; source_start: number }) => n.source_start - (n.timing?.start ?? 0);
  const review: string[] = [];
  const linked = comp.nodes.filter((n): n is Extract<Node, { type: "audio" }> => {
    if (n.type !== "audio" || n.node_id === clip.node_id) return false;
    const start = n.timing?.start ?? 0;
    const end = start + (n.timing?.duration ?? comp.duration);
    // The same file in sync, or a voice track laid exactly under the clip (its sound extracted to an audio file).
    const sameSpan = start === clipStart && end === clipEnd && n.source_start === clip.source_start && n.role === "voice";
    const synced = explicit.has(n.node_id) || sameSpan || (n.asset_id === clip.asset_id && Math.abs(offsetOf(n) - offsetOf(clip)) < tpf / 2);
    if (!synced || end <= clipStart || start >= clipEnd) return false;
    if (n.locked) review.push(`"${n.name}" (${n.node_id}) carries the clip's sound but is locked, so it was not cut.`);
    return !n.locked;
  });
  const audio: CutOpsResult["audio"] = [];
  for (const a of linked) {
    const aStart = a.timing?.start ?? 0;
    const aDur = a.timing?.duration ?? comp.duration;
    const delta = offsetOf(a) - offsetOf(clip);
    const parts: { src: number; start: number; dur: number }[] = [];
    if (aStart < clipStart) parts.push({ src: a.source_start, start: aStart, dur: clipStart - aStart });
    for (const p of placed) {
      const x = Math.max(p.a + delta, a.source_start + Math.max(0, clipStart - aStart));
      const y = Math.min(p.b + delta, a.source_start + aDur);
      if (y > x) parts.push({ src: x, start: p.start + (x - (p.a + delta)), dur: y - x });
    }
    if (aStart + aDur > clipEnd) parts.push({ src: a.source_start + (clipEnd - aStart), start: mapTick(clipEnd), dur: aStart + aDur - clipEnd });
    if (parts.length) audio.push({ node_id: a.node_id, pieces: replace(a, parts, false) });
    else {
      remove(a.node_id);
      audio.push({ node_id: a.node_id, pieces: [] });
    }
  }

  // Captions follow their words; with ripple, the other layers move up.
  const handled = new Set([clip.node_id, ...linked.map((n) => n.node_id)]);
  const captions: CutOpsResult["captions"] = { moved: [], rewritten: [], removed: [] };
  const rippled: string[] = [];
  const spoken = (opts.words ?? []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.text.trim());
  const withCaptions = opts.captions ?? true;
  for (const n of comp.nodes) {
    if (handled.has(n.node_id) || !n.timing) continue;
    const start = n.timing.start;
    const end = start + n.timing.duration;
    const caption = withCaptions && isCaptionNode(n);
    const overlaps = start < clipEnd && end > clipStart;
    if (end <= clipStart || (!ripple && !(caption && overlaps))) continue;
    if (n.locked) {
      if (overlaps || saved > 0) review.push(`"${n.name}" (${n.node_id}) is locked, so it did not move with the cut.`);
      continue;
    }
    let newStart = mapTick(start);
    let newEnd = mapTick(end);
    const set: Extract<PatchOp, { op: "update_node" }>["set"] = {};
    if (caption && overlaps) {
      // The words the caption shows (by their middle), when its text is exactly those words.
      const s0 = sec(srcStart + Math.max(0, start - clipStart));
      const s1 = sec(srcStart + Math.min(clipDur, end - clipStart));
      const said = spoken.filter((w) => mid(w) >= s0 && mid(w) < s1);
      const literal = n.type === "text" && "literal" in n.text ? n.text.literal : undefined;
      if (literal !== undefined && said.length && sameWords(said.map((w) => w.text.trim()).join(" "), literal)) {
        const kept = said.filter((w) => keptSource(Math.round(mid(w) * TICKS_PER_SECOND)));
        if (!kept.length) newEnd = newStart;
        else if (kept.length < said.length) {
          set.text = { literal: kept.map((w) => w.text.trim()).join(" ") };
          captions.rewritten.push(n.node_id);
        }
      }
      if (newEnd - newStart < tpf) {
        remove(n.node_id);
        captions.removed.push(n.node_id);
        continue;
      }
    }
    if (newEnd - newStart < tpf) {
      // Shown only during cut material: kept at the join with its own length, for the person to judge.
      newEnd = newStart + n.timing.duration;
      review.push(`"${n.name}" (${n.node_id}) was on screen only during parts that were cut; it now starts at the join at ${r3(sec(newStart))} s. Keep it there or remove it.`);
    }
    if (newStart === start && newEnd === end && !set.text) continue;
    set.timing = { start: newStart, duration: newEnd - newStart };
    if (n.type === "audio") Object.assign(set, fades(0, 1, newEnd - newStart, n.fade_in, n.fade_out));
    ops.push({ op: "update_node", node_id: n.node_id, set });
    ends.set(n.node_id, newEnd);
    const clipped = n.type !== "audio" ? clipAnimations(n.animations, newEnd - newStart) : undefined;
    if (clipped) ops.push({ op: "set_animations", node_id: n.node_id, animations: clipped });
    (caption ? captions.moved : rippled).push(n.node_id);
  }

  // With ripple the composition ends that much earlier, but never before a layer ends.
  let duration = comp.duration;
  if (ripple && saved > 0) {
    duration = Math.max(tpf, Math.ceil(Math.max(comp.duration - saved, ...ends.values()) / tpf) * tpf);
    if (duration < comp.duration) ops.push({ op: "update_composition", composition_id: comp.composition_id, set: { duration } });
    else duration = comp.duration;
  }

  if (ops.length > MAX_OPS) throw new Error(`This cut needs ${ops.length} operations and a patch holds at most ${MAX_OPS}. Cut a shorter part of "${clip.name}" first.`);
  const savedSeconds = r3(sec(saved));
  return {
    base_revision: project.revision,
    ops: saved > 0 ? ops : [],
    message: `Cut "${clip.name}" to ${pieces.length} piece${pieces.length === 1 ? "" : "s"}, ${savedSeconds} s shorter`,
    pieces,
    audio,
    captions,
    rippled,
    review,
    saved_seconds: savedSeconds,
    composition_seconds: { before: r3(sec(comp.duration)), after: r3(sec(duration)) },
  };
}

// ------------------------------------------------------------------ FFmpeg helpers

interface RunOptions {
  ffmpegPath?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Runs FFmpeg and returns what it wrote to stdout. stderr is read (kept for the error message), so the child never stalls. */
async function ffmpeg(args: string[], opts: RunOptions = {}): Promise<Buffer> {
  const ff = await resolveFfmpeg(opts.ffmpegPath);
  return new Promise((resolve, reject) => {
    const child = spawn(ff.path, ["-hide_banner", "-nostdin", "-loglevel", "error", ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const chunks: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-4000)));
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, opts.timeoutMs ?? 30 * 60_000);
    opts.signal?.addEventListener("abort", kill, { once: true });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      if (opts.signal?.aborted) reject(new Error("Cancelled"));
      else if (code !== 0) reject(new Error(`FFmpeg failed (${code}): ${err.trim().split("\n").slice(-3).join(" ")}`));
      else resolve(Buffer.concat(chunks));
    });
  });
}

/** Even size at most `width` wide with the source's aspect ratio. */
function smallSize(w: number, h: number, width: number): { width: number; height: number } {
  const k = Math.min(1, width / w);
  return { width: Math.max(2, Math.round((w * k) / 2) * 2), height: Math.max(2, Math.round((h * k) / 2) * 2) };
}

// ------------------------------------------------------------------ green screen

export interface KeyOptions extends RunOptions {
  /** The screen colour, #rrggbb. Default: measured from the pixels at the edges of the picture. */
  color?: string;
  /**
   * How far from the screen colour a pixel may be and still be keyed out
   * (FFmpeg's similarity, 0.01 to 0.5). Default: from the spread of the
   * screen colour at the edges, which grows with uneven light and noise.
   */
  similarity?: number;
  /** Soft edge: distance over which a pixel goes from keyed to kept (default 0.06). */
  blend?: number;
  /** Spill removal strength 0 to 1 (default 1, FFmpeg's despill), or false for none. */
  despill?: number | false;
  /** chromakey (YUV, ignores brightness: default) or colorkey (RGB). */
  method?: "chromakey" | "colorkey";
  /** VP9 quality, lower is better (default 26). */
  crf?: number;
  /** Keep the sound (default true; needs FFmpeg's Opus encoder). */
  audio?: boolean;
}

export interface KeyResult {
  output: string;
  color: string;
  /** Whether the colour was measured from the picture's edges. */
  auto_color: boolean;
  screen: "green" | "blue";
  /** Share of the edge pixels that have the screen colour (0 to 1). */
  border_match?: number;
  method: "chromakey" | "colorkey";
  similarity: number;
  blend: number;
  despill: number | false;
  width: number;
  height: number;
  seconds: number;
  /** VP9 with alpha (yuva420p) in WebM: decode it with libvpx-vp9 to keep the transparency. */
  format: "webm-vp9-alpha";
  filter: string;
  ms: number;
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const quantile = (values: number[], q: number) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0;
};
/** U and V as FFmpeg's chromakey computes them for its key colour (BT.601, limited range). */
const uv = (r: number, g: number, b: number): [number, number] => [((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128, ((112 * r - 94 * g - 18 * b + 128) >> 8) + 128];
function hue(r: number, g: number, b: number): { h: number; c: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const c = max - min;
  if (!c) return { h: 0, c };
  const h = max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return { h: h * 60, c };
}

/** Frames of a video as small RGB images, at evenly spaced times. */
async function sampleFrames(file: string, times: number[], size: { width: number; height: number }, opts: RunOptions): Promise<Buffer[]> {
  const out: Buffer[] = [];
  for (const t of times) {
    const frame = await ffmpeg(["-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-an", "-sn", "-vf", `scale=${size.width}:${size.height}:flags=area,format=rgb24`, "-f", "rawvideo", "pipe:1"], opts);
    if (frame.length >= size.width * size.height * 3) out.push(frame.subarray(0, size.width * size.height * 3));
  }
  return out;
}

/** The screen colour and a similarity that covers its spread, from the pixels at the edges of sampled frames. */
export async function measureScreen(file: string, opts: RunOptions & { method?: "chromakey" | "colorkey"; samples?: number } = {}): Promise<{ color: string; screen: "green" | "blue"; border_match: number; similarity: number }> {
  const info = await probeMedia(file, opts.ffmpegPath);
  if (!info.video) throw new Error(`${path.basename(file)} has no picture`);
  const seconds = sec(info.duration);
  const n = Math.max(1, Math.min(12, opts.samples ?? 5));
  const size = smallSize(info.video.width, info.video.height, 128);
  const frames = await sampleFrames(file, Array.from({ length: n }, (_, k) => (seconds * (k + 0.5)) / n), size, opts);
  if (!frames.length) throw new Error(`Could not read frames of ${path.basename(file)}`);
  const band = Math.max(2, Math.round(Math.min(size.width, size.height) * 0.06));
  const classes = { green: [] as [number, number, number][], blue: [] as [number, number, number][] };
  let edge = 0;
  for (const f of frames) {
    for (let y = 0; y < size.height; y++) {
      for (let x = 0; x < size.width; x++) {
        if (x >= band && x < size.width - band && y >= band && y < size.height - band) continue;
        edge++;
        const o = (y * size.width + x) * 3;
        const r = f[o]!, g = f[o + 1]!, b = f[o + 2]!;
        const { h, c } = hue(r, g, b);
        if (c < 40) continue;
        if (h >= 70 && h <= 170) classes.green.push([r, g, b]);
        else if (h >= 190 && h <= 260) classes.blue.push([r, g, b]);
      }
    }
  }
  const screen = classes.blue.length > classes.green.length ? "blue" : "green";
  const pixels = classes[screen];
  const match = edge ? pixels.length / edge : 0;
  if (match < 0.25) throw new Error(`No green or blue screen found at the edges of the picture (${Math.round(match * 100)}% of the edge pixels look like one). Pass the screen colour.`);
  const key: [number, number, number] = [median(pixels.map((p) => p[0])), median(pixels.map((p) => p[1])), median(pixels.map((p) => p[2]))];
  let similarity: number;
  if ((opts.method ?? "chromakey") === "chromakey") {
    const [ku, kv] = uv(...key);
    const spread = pixels.map(([r, g, b]) => {
      const [u, v] = uv(r, g, b);
      return Math.sqrt(((u - ku) ** 2 + (v - kv) ** 2) / (255 * 255 * 2));
    });
    // chromakey averages a 3x3 neighbourhood, which halves the noise of single pixels.
    similarity = Math.max(0.06, Math.min(0.3, quantile(spread, 0.95) * 0.6 + 0.03));
  } else {
    const spread = pixels.map(([r, g, b]) => Math.sqrt((r - key[0]) ** 2 + (g - key[1]) ** 2 + (b - key[2]) ** 2) / (255 * Math.sqrt(3)));
    similarity = Math.max(0.08, Math.min(0.4, quantile(spread, 0.95) + 0.04));
  }
  return { color: hex(...key), screen, border_match: Math.round(match * 1000) / 1000, similarity: Math.round(similarity * 1000) / 1000 };
}

/**
 * Keys a green (or blue) screen out of a video: FFmpeg chromakey or colorkey,
 * then despill, written to `output` as VP9 WebM with alpha. LayerStage
 * composites it for real: the preview plays WebM transparency and the
 * exporter decodes it with libvpx-vp9.
 */
export async function keyGreenScreen(input: string, output: string, opts: KeyOptions = {}): Promise<KeyResult> {
  const t0 = Date.now();
  if (path.extname(output).toLowerCase() !== ".webm") throw new Error("The keyed video is written as WebM (VP9 with alpha): give an output path ending in .webm");
  const ff = await resolveFfmpeg(opts.ffmpegPath);
  if (!ff.encoders.includes("libvpx-vp9")) throw new Error(`This FFmpeg build (${ff.source}) has no VP9 encoder (libvpx-vp9), which the keyed video needs.`);
  const info = await probeMedia(input, opts.ffmpegPath);
  if (!info.video) throw new Error(`${path.basename(input)} has no picture`);
  const method = opts.method ?? "chromakey";
  if (opts.color !== undefined && !/^#?[0-9a-fA-F]{6}$/.test(opts.color)) throw new Error(`"${opts.color}" is not a #rrggbb colour`);
  const measured = opts.color === undefined || opts.similarity === undefined ? await measureScreen(input, { ...opts, method }) : undefined;
  const color = opts.color ? `#${opts.color.replace(/^#/, "").toLowerCase()}` : measured!.color;
  const [kg, kb] = [3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number];
  const screen: "green" | "blue" = opts.color ? (kb > kg ? "blue" : "green") : measured!.screen;
  const similarity = Math.max(0.01, Math.min(0.5, opts.similarity ?? measured!.similarity));
  const blend = Math.max(0, Math.min(0.5, opts.blend ?? 0.06));
  const despill = opts.despill === false ? false : Math.max(0, Math.min(1, opts.despill ?? 1));
  const key = `0x${color.slice(1)}`;
  // Through RGB first, so the picture's YUV is BT.601 as chromakey assumes for its key colour.
  const keyer = method === "chromakey" ? `format=rgb24,format=yuva444p,chromakey=color=${key}:similarity=${similarity}:blend=${blend},format=rgba` : `format=rgba,colorkey=color=${key}:similarity=${similarity}:blend=${blend}`;
  const spill = despill === false || despill === 0 ? "" : `,despill=type=${screen}:mix=0.5:expand=0:${screen === "green" ? "green" : "blue"}=${-despill}`;
  const filter = `${keyer}${spill},scale=out_color_matrix=bt709:out_range=tv,format=yuva420p`;
  const withAudio = (opts.audio ?? true) && Boolean(info.audio) && ff.encoders.includes("libopus");
  await mkdir(path.dirname(path.resolve(output)), { recursive: true });
  await ffmpeg([
    "-y", "-i", input,
    "-map", "0:v:0", ...(withAudio ? ["-map", "0:a:0", "-c:a", "libopus", "-b:a", "160k"] : ["-an"]),
    "-vf", filter,
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", String(Math.round(opts.crf ?? 26)), "-row-mt", "1", "-deadline", "good", "-cpu-used", "4",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-metadata", "comment=Green-screen key made in LayerStage",
    output,
  ], opts);
  return {
    output,
    color,
    auto_color: !opts.color,
    screen,
    ...(measured ? { border_match: measured.border_match } : {}),
    method,
    similarity,
    blend,
    despill,
    width: info.video.width,
    height: info.video.height,
    seconds: r3(sec(info.duration)),
    format: "webm-vp9-alpha",
    filter,
    ms: Date.now() - t0,
  };
}

// ------------------------------------------------------------------ where the speaker is

/** [x, y, width, height] as fractions of the frame (0 to 1). */
export type Box = [number, number, number, number];

export interface SubjectSample {
  /** Seconds. */
  t: number;
  box: Box | null;
  /** The top of the subject down to the narrowest row above the shoulders (the neck): roughly the head. */
  head: Box | null;
  /** Share of the frame the subject covers. */
  coverage: number;
}

export interface SubjectTrack {
  /** Where the matte came from: the alpha of a keyed video, or the brightness of a matte video. */
  source: "alpha" | "luma";
  /** Size of the analysed frames (the matte scaled down). */
  width: number;
  height: number;
  samples: SubjectSample[];
  /** Union of the boxes over time. */
  box: Box | null;
  head: Box | null;
  /** Share of the frame on each side that the subject never enters: room for captions and graphics. */
  free: { left: number; right: number; top: number; bottom: number };
}

const round3box = (b: Box): Box => b.map(r3) as Box;
function union(boxes: (Box | null)[]): Box | null {
  const list = boxes.filter((b): b is Box => b !== null);
  if (!list.length) return null;
  const x0 = Math.min(...list.map((b) => b[0]));
  const y0 = Math.min(...list.map((b) => b[1]));
  const x1 = Math.max(...list.map((b) => b[0] + b[2]));
  const y1 = Math.max(...list.map((b) => b[1] + b[3]));
  return round3box([x0, y0, x1 - x0, y1 - y0]);
}

/** Subject and head box of one matte frame (one byte per pixel). Exported for tests. */
export function matteBoxes(pixels: Uint8Array, width: number, height: number, threshold = 0.5): { box: Box | null; head: Box | null; coverage: number } {
  const limit = Math.round(threshold * 255);
  const rows = new Int32Array(height);
  const cols = new Int32Array(width);
  const rowMin = new Int32Array(height).fill(width);
  const rowMax = new Int32Array(height).fill(-1);
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[y * width + x]! < limit) continue;
      rows[y]!++;
      cols[x]!++;
      count++;
      if (x < rowMin[y]!) rowMin[y] = x;
      if (x > rowMax[y]!) rowMax[y] = x;
    }
  }
  // Rows and columns with only a few pixels are noise, not the subject.
  const minRow = Math.max(2, Math.round(width * 0.02));
  const minCol = Math.max(2, Math.round(height * 0.02));
  let x0 = -1, x1 = -1, y0 = -1, y1 = -1;
  for (let x = 0; x < width; x++) if (cols[x]! >= minCol) (x0 < 0 && (x0 = x), (x1 = x));
  for (let y = 0; y < height; y++) if (rows[y]! >= minRow) (y0 < 0 && (y0 = y), (y1 = y));
  if (x0 < 0 || y0 < 0) return { box: null, head: null, coverage: r3(count / (width * height)) };
  const box: Box = [x0 / width, y0 / height, (x1 - x0 + 1) / width, (y1 - y0 + 1) / height];
  // The head: from the top to the narrowest row before the shoulders get much wider than it.
  const widths = Array.from({ length: y1 - y0 + 1 }, (_, k) => (rowMax[y0 + k]! >= rowMin[y0 + k]! && rows[y0 + k]! >= minRow ? rowMax[y0 + k]! - rowMin[y0 + k]! + 1 : 0));
  let widest = 0;
  let neck = -1;
  for (let k = 0; k < widths.length; k++) {
    const w = widths[k]!;
    if (k < widths.length * 0.08 || w > widest) {
      if (neck < 0) widest = Math.max(widest, w);
      continue;
    }
    if (neck < 0 || w < widths[neck]!) neck = k;
    if (w > widest * 1.5) break;
  }
  let headRows = neck > 0 && widths.slice(neck).some((w) => w > widest * 1.5) ? neck : Math.round(widths.length * 0.4);
  headRows = Math.max(1, headRows);
  let hx0 = width, hx1 = -1;
  for (let y = y0; y < y0 + headRows; y++) {
    if (rows[y]! < minRow) continue;
    hx0 = Math.min(hx0, rowMin[y]!);
    hx1 = Math.max(hx1, rowMax[y]!);
  }
  const head: Box | null = hx1 >= hx0 ? [hx0 / width, y0 / height, (hx1 - hx0 + 1) / width, headRows / height] : null;
  return { box: round3box(box), head: head ? round3box(head) : null, coverage: r3(count / (width * height)) };
}

/**
 * Where the subject is over time, from a keyed video's alpha (a WebM made by
 * keyGreenScreen) or a matte video (white subject on black): its box, an
 * estimated head box (top of the matte down to the neck) and the free margins.
 * `fps` samples per second (default 4), at most `maxSamples` (default 240).
 */
export async function subjectBox(matte: string, opts: RunOptions & { fps?: number; threshold?: number; maxSamples?: number; width?: number } = {}): Promise<SubjectTrack> {
  const info = await probeMedia(matte, opts.ffmpegPath);
  if (!info.video) throw new Error(`${path.basename(matte)} has no picture`);
  const seconds = sec(info.duration);
  const decoder = await alphaDecoder(matte, opts.ffmpegPath);
  const size = smallSize(info.video.width, info.video.height, Math.max(32, Math.min(640, opts.width ?? 160)));
  const maxSamples = Math.max(1, Math.min(2000, opts.maxSamples ?? 240));
  const fps = Math.min(Math.max(0.05, opts.fps ?? 4), maxSamples / Math.max(seconds, 0.001));
  const extract = decoder ? "format=yuva420p,alphaextract,format=gray" : "format=gray";
  // Every step-th frame from the first, so each sample's time is exact (the fps filter would pick a later frame per slot).
  const sourceFps = info.video.fps && info.video.fps > 0 ? info.video.fps : undefined;
  const step = sourceFps ? Math.max(1, Math.round(sourceFps / fps)) : 1;
  const pick = sourceFps ? `framestep=${step}` : `fps=${fps}`;
  const raw = await ffmpeg([...(decoder ? ["-c:v", decoder] : []), "-i", matte, "-an", "-sn", "-vf", `${pick},scale=${size.width}:${size.height}:flags=area,${extract}`, "-f", "rawvideo", "pipe:1"], opts);
  const frame = size.width * size.height;
  const samples: SubjectSample[] = [];
  for (let k = 0; (k + 1) * frame <= raw.length && k < maxSamples; k++) {
    const b = matteBoxes(raw.subarray(k * frame, (k + 1) * frame), size.width, size.height, opts.threshold ?? 0.5);
    samples.push({ t: r3(sourceFps ? (k * step) / sourceFps : k / fps), ...b });
  }
  const box = union(samples.map((s) => s.box));
  return {
    source: decoder ? "alpha" : "luma",
    width: size.width,
    height: size.height,
    samples,
    box,
    head: union(samples.map((s) => s.head)),
    free: box ? { left: box[0], right: r3(1 - box[0] - box[2]), top: box[1], bottom: r3(1 - box[1] - box[3]) } : { left: 1, right: 1, top: 1, bottom: 1 },
  };
}
