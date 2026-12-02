/**
 * Quality Director: measures a rendered video composition against the studio
 * skills' quality bar (QUALITY_LIMITS in edits studio-skills.ts) and returns
 * timecoded revision requests, in bounded passes.
 *
 * It combines visualReview (blank and frozen stretches, text safe zone, size,
 * contrast, repeated compositions), audioReview with its stems kept (loudness,
 * peaks, clipping, abrupt starts, silences, music under the voice) and
 * verifyRenderedSync on the sound-effects stem, at the creative/sound-plan.json
 * anchors when there is a plan, so a quiet effect under the music is measured
 * on its own. It adds:
 *
 *   static holds   the picture (captions hidden), sampled 6 times a second, does
 *                  not change for longer than the section's energy allows
 *   nearly empty   4 or more frames in a row with little edge energy and little
 *                  luma spread: on the samples, and frame by frame around each
 *                  transition's mid-point
 *   no subject     a scene whose first 3 frames are all nearly empty
 *   captions       against the measured speech timeline (creative/speech/*.json):
 *                  start against the first word, chunks ending on a function
 *                  word, reading speed, too short, overlapping another text box
 *   music balance  music under the voice outside 8 to 12 dB
 *
 * Only measured numbers, each with its method; nothing is scored. Each pass is
 * kept in creative/quality/pass-<n>.json. After max_passes the run is done and
 * the requests still open are listed for the person.
 */
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Canvas } from "@napi-rs/canvas";
import {
  SpeechTimelineSchema,
  TICKS_PER_SECOND,
  audioClips,
  evaluateComposition,
  findComposition,
  ticksPerFrame,
  type DisplayItem,
  type Project,
  type ReferenceStyleProfile,
  type SpeechTimeline,
} from "@layerstage/core";
// Source path until @layerstage/edits exports studio-skills.ts from its index.
import { CAPTION_FUNCTION_WORDS, QUALITY_LIMITS, type StudioSkillId } from "../../edits/src/studio-skills.ts";
import { resolveInside } from "./paths.ts";
import { audioReview, type AudioReview } from "./pro.ts";
import { LocalRenderer } from "./renderer.ts";
import { measureSound, verifyRenderedSync, type SyncReport } from "./sound-library.ts";
import { writeAtomic, type ProjectStore } from "./store.ts";
import { visualReview, type VisualReview, type VisualReviewScene } from "./visual-review.ts";
import { sceneBindings } from "./production.ts";
import { reviewSceneTextEvidence, type SceneTextQuality } from "./scene-text-evidence.ts";

export type QualityEnergy = "low" | "mid" | "high";

export interface QualityRequest {
  /** Stable within a pass: "<check>@<seconds>". */
  id: string;
  /** Seconds on the composition's timeline. */
  at: number;
  until?: number;
  skill: StudioSkillId;
  severity: "fix" | "improve";
  check: string;
  issue: string;
  evidence: { values: Record<string, number | string | boolean | null>; method: string };
  /** The concrete change asked for. */
  request: string;
  tool_hint: string;
  node_id?: string;
}

export interface QualityReview {
  composition_id: string;
  /** Which pass this is, from 1. */
  pass: number;
  max_passes: number;
  /** No more passes: nothing left to fix, or max_passes reached. */
  done: boolean;
  /** No "fix" request is open. */
  passed: boolean;
  requests: QualityRequest[];
  /** When the run ends with requests open: what is left for the person. */
  for_person?: string[];
  measured: Record<string, unknown>;
  method: string[];
  notes: string[];
  /** The bookkeeping file of this pass. */
  file?: string;
}

export interface QualityReviewOptions {
  /** Default: the next pass of the latest unfinished run for this composition (and job), else 1. */
  pass?: number;
  /** Default 2. */
  max_passes?: number;
  /** Ties the passes to a Pro job. */
  job_id?: string;
  /** Energy of the whole video (default mid, or the reference profile's by quarter). */
  energy?: QualityEnergy;
  /** Energy of time ranges, seconds; wins over `energy`. */
  shots?: { start: number; end: number; energy: QualityEnergy }[];
  /** Scenes for the transition, subject and composition checks; default: full-width video and image layers. */
  scenes?: VisualReviewScene[];
  /** Text layers that are captions; default: names starting "Caption" and ids like "-caption-3" or "-cap-3". */
  caption_node_ids?: string[];
  profile?: ReferenceStyleProfile;
  /**
   * Least median colourfulness of the picture (default 45: "colourful"; 0 turns the check off). The person wants
   * clean, vibrant colour; a black-and-white or monochrome brief should pass 0.
   */
  min_colourfulness?: number;
  /** Picture samples per second (default 6). */
  fps?: number;
  ffmpegPath?: string;
  /** Write creative/quality/pass-<n>.json (default true). */
  save?: boolean;
  /** Leave out a half (for tests). */
  skip?: ("visual" | "audio")[];
}

export const QUALITY_DIR = "creative/quality";
const PASS_FORMAT = "layerstage.quality-pass";
const SW = 64;
const T = TICKS_PER_SECOND;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const s2 = (v: number) => v.toFixed(2);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : undefined;
};
const quote = (s: string) => `"${s.replace(/\s+/g, " ").trim().slice(0, 48)}"`;

// ------------------------------------------------------------------ picture measures

export interface FrameMeasure {
  /** Seconds. */
  t: number;
  mean: number;
  /** Standard deviation of luma, 0 to 1. */
  std: number;
  /** Mean of (|horizontal| + |vertical| central difference) / 2 over the frame, 0 to 1. */
  edge: number;
  /** Colourfulness (Hasler and Süsstrunk): 0 grey, about 33 moderate, 45 colourful, 59 and up highly colourful. */
  colour?: number;
}

/** Luma of a frame scaled to `w`×`h` with smoothing. */
function lumaOf(canvas: Canvas, small: Canvas): Float32Array {
  const g = small.getContext("2d");
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.clearRect(0, 0, small.width, small.height);
  g.drawImage(canvas, 0, 0, small.width, small.height);
  const d = g.getImageData(0, 0, small.width, small.height).data;
  const out = new Float32Array(small.width * small.height);
  for (let i = 0; i < out.length; i++) out[i] = (0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!) / 255;
  lastColour = colourfulness(d);
  return out;
}

/** Colourfulness of the frame last measured by lumaOf. */
let lastColour = 0;

/** Hasler and Süsstrunk colourfulness of RGBA pixels (0 grey; 45 and up colourful). */
export function colourfulness(d: Uint8ClampedArray | Uint8Array): number {
  let n = 0;
  let mrg = 0;
  let myb = 0;
  let srg = 0;
  let syb = 0;
  for (let i = 0; i < d.length; i += 4) {
    const rg = d[i]! - d[i + 1]!;
    const yb = (d[i]! + d[i + 1]!) / 2 - d[i + 2]!;
    mrg += rg;
    myb += yb;
    srg += rg * rg;
    syb += yb * yb;
    n++;
  }
  if (!n) return 0;
  mrg /= n;
  myb /= n;
  return Math.sqrt(Math.max(0, srg / n - mrg * mrg) + Math.max(0, syb / n - myb * myb)) + 0.3 * Math.sqrt(mrg * mrg + myb * myb);
}

/** Mean, spread and edge energy of a luma frame. */
export function measureLuma(luma: Float32Array, w: number, h: number, t = 0): FrameMeasure {
  let sum = 0;
  for (const v of luma) sum += v;
  const mean = sum / luma.length;
  let v2 = 0;
  for (const v of luma) v2 += (v - mean) ** 2;
  let e = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      e += (Math.abs(luma[i + 1]! - luma[i - 1]!) + Math.abs(luma[i + w]! - luma[i - w]!)) / 2;
      n++;
    }
  return { t, mean, std: Math.sqrt(v2 / luma.length), edge: n ? e / n : 0 };
}

export const isNearlyEmpty = (f: Pick<FrameMeasure, "edge" | "std">) => f.edge < QUALITY_LIMITS.empty_edge_energy && f.std < QUALITY_LIMITS.empty_luma_std;

/** Mean absolute difference of two luma frames. */
export function lumaDifference(a: Float32Array, b: Float32Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i]! - b[i]!);
  return d / a.length;
}

/**
 * Stretches where consecutive samples differ by less than the static threshold
 * for longer than the energy at that time allows. `diffs[i]` is the difference
 * between sample i-1 and i (diffs[0] is ignored).
 */
export function staticHolds(times: number[], diffs: number[], fps: number, limitAt: (t: number) => { energy: QualityEnergy; limit: number }): { from: number; to: number; seconds: number; max_diff: number; energy: QualityEnergy; limit: number }[] {
  const out: ReturnType<typeof staticHolds> = [];
  let start = -1;
  let maxDiff = 0;
  const close = (end: number) => {
    const count = end - start + 1;
    const seconds = count / fps;
    const from = times[start - 1]!;
    const to = times[end]!;
    const { energy, limit } = limitAt((from + to) / 2);
    if (seconds > limit + 1e-6) out.push({ from: r2(from), to: r2(to), seconds: r2(seconds), max_diff: r4(maxDiff), energy, limit });
  };
  for (let i = 1; i < diffs.length; i++) {
    if (diffs[i]! < QUALITY_LIMITS.static_luma_diff) {
      if (start < 0) {
        start = i;
        maxDiff = 0;
      }
      maxDiff = Math.max(maxDiff, diffs[i]!);
    } else if (start >= 0) {
      close(i - 1);
      start = -1;
    }
  }
  if (start >= 0) close(diffs.length - 1);
  return out;
}

/** Runs of at least `min` consecutive nearly empty frames: [first index, last index]. */
export function emptyRuns(frames: Pick<FrameMeasure, "edge" | "std">[], min: number = QUALITY_LIMITS.empty_run_frames): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= frames.length; i++) {
    const empty = i < frames.length && isNearlyEmpty(frames[i]!);
    if (empty && from < 0) from = i;
    if (!empty && from >= 0) {
      if (i - from >= min) out.push([from, i - 1]);
      from = -1;
    }
  }
  return out;
}

// ------------------------------------------------------------------ captions

export interface CaptionLayer {
  node_id: string;
  text: string;
  /** Seconds on the composition's timeline. */
  start: number;
  end: number;
}

export interface TimedWord {
  text: string;
  /** Seconds on the composition's timeline. */
  start: number;
  end: number;
}

/** Lower case, accents and punctuation removed: "B-roll," -> "broll". */
export const normWord = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const ENDS_CLAUSE = /[.,!?;:…—–-]["'”’)\]]*$/;

/**
 * Caption checks that need no rendering: start against the first spoken word
 * (when words are given), chunks ending on a function word, reading speed and
 * time on screen. `fps` aligns suggested times to frames; `end` is the
 * composition's length.
 */
export function checkCaptions(captions: CaptionLayer[], words: TimedWord[] | undefined, opts: { fps: number; end: number }): { requests: QualityRequest[]; measured: Record<string, unknown> } {
  const L = QUALITY_LIMITS;
  const sorted = [...captions].sort((a, b) => a.start - b.start);
  const requests: QualityRequest[] = [];
  const frame = (t: number) => Math.round(t * opts.fps) / opts.fps;
  const offsets: number[] = [];
  let unmatched = 0;
  let dangling = 0;
  let fast = 0;
  let short = 0;
  let maxCps = 0;
  const spoken = (words ?? []).map((w) => ({ ...w, n: normWord(w.text) })).filter((w) => w.n);
  sorted.forEach((c, k) => {
    const next = sorted.slice(k + 1).find((x) => x.start >= c.start + 1e-3);
    const tokens = c.text.split(/\s+/).filter(Boolean);
    const norms = tokens.map(normWord).filter(Boolean);
    const dur = Math.max(0, c.end - c.start);
    const limitEnd = next ? next.start : opts.end;
    const room = Math.max(0, limitEnd - c.end);
    // Start against the first spoken word: the nearest match within 1.5 s, preferring one followed by the caption's next words.
    if (words && norms.length) {
      let best: { w: (typeof spoken)[number]; score: number; dist: number } | undefined;
      for (let i = 0; i < spoken.length; i++) {
        const w = spoken[i]!;
        if (w.n !== norms[0] || Math.abs(w.start - c.start) > 1.5) continue;
        let score = 0;
        for (let j = 1; j < norms.length && spoken[i + j]?.n === norms[j]; j++) score++;
        const dist = Math.abs(w.start - c.start);
        if (!best || score > best.score || (score === best.score && dist < best.dist)) best = { w, score, dist };
      }
      if (!best) {
        unmatched++;
        requests.push({
          id: `caption_unmatched@${s2(c.start)}`, at: r2(c.start), until: r2(c.end), skill: "caption", severity: "improve", check: "caption_unmatched", node_id: c.node_id,
          issue: `Caption ${quote(c.text)} has no spoken "${tokens[0]}" within 1.5 s of its start (${s2(c.start)} s).`,
          evidence: { values: { caption_start_s: r3(c.start), window_s: 1.5 }, method: "Caption words matched to the measured speech timeline by spelling (case, accents and punctuation ignored)." },
          request: "Re-time it from the speech timeline (speech_captions), or make its words match what is said.",
          tool_hint: "speech_captions",
        });
      } else {
        const off = (c.start - best.w.start) * 1000;
        offsets.push(off);
        if (Math.abs(off) > L.caption_start_ms) {
          const to = Math.max(0, frame(best.w.start));
          requests.push({
            id: `caption_start@${s2(c.start)}`, at: r2(Math.min(c.start, best.w.start)), until: r2(c.end), skill: "caption", severity: "fix", check: "caption_start", node_id: c.node_id,
            issue: `Caption ${quote(c.text)} starts ${Math.round(Math.abs(off))} ms ${off > 0 ? "after" : "before"} "${best.w.text}" is spoken (${s2(best.w.start)} s); the limit is ${L.caption_start_ms} ms.`,
            evidence: { values: { caption_start_s: r3(c.start), word_start_s: r3(best.w.start), offset_ms: Math.round(off), limit_ms: L.caption_start_ms }, method: "Caption start against the start of its first word on the measured speech timeline, mapped through the voice clip's position and trim." },
            request: `Start it at ${to.toFixed(3)} s (now ${c.start.toFixed(3)} s), keeping its end${c.end <= to + L.caption_min_seconds ? ` at least ${L.caption_min_seconds} s later` : ""}.`,
            tool_hint: "project_apply_patch",
          });
        }
      }
    }
    // A chunk that ends on a function word mid-phrase.
    const lastRaw = tokens.at(-1) ?? "";
    const last = normWord(lastRaw);
    if (tokens.length > 1 && CAPTION_FUNCTION_WORDS.has(last) && !ENDS_CLAUSE.test(lastRaw)) {
      dangling++;
      const continues = next && next.start - c.end < 1;
      requests.push({
        id: `caption_dangling@${s2(c.start)}`, at: r2(c.start), until: r2(c.end), skill: "caption", severity: "fix", check: "caption_dangling", node_id: c.node_id,
        issue: `Caption ${quote(c.text)} ends on the function word "${lastRaw}", so the phrase breaks in the middle.`,
        evidence: { values: { last_word: lastRaw }, method: "Last word of the caption against a list of articles, conjunctions, prepositions, auxiliaries and possessives, when no punctuation closes it." },
        request: continues ? `Move "${lastRaw}" to the start of the next caption (${quote(next.text)}) so this one ends on "${tokens.at(-2)}".` : `End it on a content word: move or drop "${lastRaw}".`,
        tool_hint: "project_apply_patch",
      });
    }
    // Reading speed and time on screen.
    const chars = c.text.replace(/\s+/g, " ").trim().length;
    const cps = dur > 0 ? chars / dur : Infinity;
    if (Number.isFinite(cps)) maxCps = Math.max(maxCps, cps);
    if (cps > L.caption_max_cps && dur >= L.caption_min_seconds) {
      fast++;
      const need = chars / L.caption_max_cps - dur;
      const fits = room >= need;
      requests.push({
        id: `caption_fast@${s2(c.start)}`, at: r2(c.start), until: r2(c.end), skill: "caption", severity: fits ? "fix" : "improve", check: "caption_reading_speed", node_id: c.node_id,
        issue: `Caption ${quote(c.text)} is ${chars} characters in ${s2(dur)} s: ${r2(cps)} characters per second (limit ${L.caption_max_cps}).`,
        evidence: { values: { characters: chars, seconds: r3(dur), cps: r2(cps), limit_cps: L.caption_max_cps, room_after_s: r3(room) }, method: "Characters including spaces divided by the time the caption is on screen." },
        request: fits
          ? `Keep it on screen until ${frame(c.end + need).toFixed(3)} s (${s2(need)} s longer); ${next ? `the next caption starts at ${s2(next.start)} s` : "nothing follows it"}.`
          : `Use shorter wording here, at most ${Math.floor(L.caption_max_cps * (dur + room))} characters (numerals for numbers, fewer filler words), or let it run into the pause after it.`,
        tool_hint: "project_apply_patch",
      });
    }
    if (dur < L.caption_min_seconds - 1e-3) {
      short++;
      const canExtend = limitEnd - c.start >= L.caption_min_seconds;
      requests.push({
        id: `caption_short@${s2(c.start)}`, at: r2(c.start), until: r2(c.end), skill: "caption", severity: "fix", check: "caption_too_short", node_id: c.node_id,
        issue: `Caption ${quote(c.text)} is on screen ${s2(dur)} s; the minimum is ${L.caption_min_seconds} s.`,
        evidence: { values: { seconds: r3(dur), limit_s: L.caption_min_seconds }, method: "Time between the caption's start and end on the timeline." },
        request: canExtend ? `Keep it until ${frame(c.start + L.caption_min_seconds).toFixed(3)} s.` : `Merge it with the next caption (${next ? quote(next.text) : "the following words"}).`,
        tool_hint: "project_apply_patch",
      });
    }
  });
  const abs = offsets.map(Math.abs);
  return {
    requests,
    measured: {
      captions: sorted.length,
      ...(words ? { matched_words: offsets.length, unmatched, start_offset_ms: { median: abs.length ? Math.round(median(abs)!) : null, max: abs.length ? Math.round(Math.max(...abs)) : null } } : {}),
      max_cps: r2(maxCps),
      dangling,
      fast,
      too_short: short,
    },
  };
}

// ------------------------------------------------------------------ helpers over the project

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The glyphs' box inside a text layer: lines measured with the real font, wrapped to the layer width, aligned as drawn. */
function glyphBox(item: Extract<DisplayItem, { type: "text" }>, measure: (line: string) => number | undefined): Box {
  let lines = 0;
  let widest = 0;
  for (const line of item.content.split("\n")) {
    const w = measure(line) ?? item.width;
    lines += Math.max(1, Math.ceil(w / Math.max(1, item.width) - 1e-6));
    widest = Math.max(widest, Math.min(w, item.width));
  }
  const gh = Math.min(item.height, item.size * item.line_height * lines);
  const gw = Math.min(item.width, widest);
  const x = item.align === "left" ? item.x : item.align === "right" ? item.x + item.width - gw : item.x + (item.width - gw) / 2;
  const y = item.vertical_align === "top" ? item.y : item.vertical_align === "bottom" ? item.y + item.height - gh : item.y + (item.height - gh) / 2;
  const pad = item.box?.padding ?? 0;
  return { x: x - pad, y: y - pad, w: gw + 2 * pad, h: gh + 2 * pad };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/, "").slice(0, 40);

/** Measured speech timelines whose audio plays in the composition, as words on its timeline. */
async function speechOnTimeline(store: ProjectStore, project: Project, compositionId: string): Promise<{ words: TimedWord[]; timelines: { id: string; timing: SpeechTimeline["timing"]; matched_by: string; node_id: string }[]; unplaced: string[] }> {
  const comp = findComposition(project, compositionId);
  const out: TimedWord[] = [];
  const timelines: { id: string; timing: SpeechTimeline["timing"]; matched_by: string; node_id: string }[] = [];
  const unplaced: string[] = [];
  if (!comp || comp.kind !== "video") return { words: out, timelines, unplaced };
  const dir = path.join(store.dir, "creative", "speech");
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort().slice(0, 20);
  const clips = audioClips(project, compositionId).map((c) => ({ ...c, node: comp.nodes.find((n) => n.node_id === c.node_id), asset: project.assets[c.asset_id]! }));
  const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
  for (const f of files) {
    const parsed = SpeechTimelineSchema.safeParse(JSON.parse((await readFile(path.join(dir, f), "utf8").catch(() => "null")).replace(/^\uFEFF/, "")));
    if (!parsed.success) continue;
    const t = parsed.data;
    const stem = path.basename(t.audio.path.replace(/\\/g, "/"), path.extname(t.audio.path));
    const voices = clips.filter((c) => c.node?.type === "audio" && c.node.role === "voice" && c.asset.duration !== undefined && Math.abs(c.asset.duration / T - t.audio.duration) <= 0.15);
    let clip: (typeof clips)[number] | undefined;
    let how = "";
    for (const [by, test] of [
      ["sha256", (c: (typeof clips)[number]) => Boolean(t.audio.sha256) && c.asset.sha256 === t.audio.sha256],
      ["path", (c: (typeof clips)[number]) => norm(c.asset.path) === norm(t.audio.path)],
      ["asset id", (c: (typeof clips)[number]) => c.asset_id === slug(stem)],
    ] as const) {
      clip = clips.find(test);
      if (clip) {
        how = by;
        break;
      }
    }
    if (!clip && voices.length === 1) {
      clip = voices[0];
      how = "the only voice clip of the same length";
    }
    if (!clip) {
      unplaced.push(f.replace(/\.json$/, ""));
      continue;
    }
    timelines.push({ id: f.replace(/\.json$/, ""), timing: t.timing, matched_by: how, node_id: clip.node_id });
    if (t.timing !== "measured") continue;
    const from = clip.source_start / T;
    const to = from + clip.duration / T;
    for (const w of t.words) if (w.start >= from - 0.05 && w.start < to) out.push({ text: w.text, start: r3(clip.start / T + w.start - from), end: r3(clip.start / T + Math.max(w.start, w.end) - from) });
  }
  out.sort((a, b) => a.start - b.start);
  return { words: out, timelines, unplaced };
}

/** Passes kept so far. */
async function readPasses(projectDir: string): Promise<{ pass: number; run_id: string; composition_id: string; job_id?: string; done: boolean; at: string }[]> {
  const dir = path.join(projectDir, ...QUALITY_DIR.split("/"));
  const out: { pass: number; run_id: string; composition_id: string; job_id?: string; done: boolean; at: string }[] = [];
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    if (!/^pass-\d{1,3}\.json$/.test(f)) continue;
    try {
      const p = JSON.parse(await readFile(path.join(dir, f), "utf8")) as { format?: string; pass?: number; run_id?: string; composition_id?: string; job_id?: string; done?: boolean; at?: string };
      if (p.format === PASS_FORMAT && typeof p.pass === "number" && p.run_id && p.composition_id && p.at) out.push({ pass: p.pass, run_id: p.run_id, composition_id: p.composition_id, ...(p.job_id ? { job_id: p.job_id } : {}), done: Boolean(p.done), at: p.at });
    } catch {
      // Not a pass file.
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || b.pass - a.pass);
}

// ------------------------------------------------------------------ the review

export async function qualityReview(store: ProjectStore, compositionId: string, opts: QualityReviewOptions = {}): Promise<QualityReview> {
  const project = await store.reload();
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") throw new Error(`Video composition "${compositionId}" not found`);
  const L = QUALITY_LIMITS;
  const fps = opts.fps ?? L.sample_fps;
  const compFps = comp.fps.num / comp.fps.den;
  const tpf = ticksPerFrame(comp.fps);
  const seconds = comp.duration / T;
  const tickAt = (t: number) => Math.min(comp.duration - tpf, Math.max(0, Math.round((t * T) / tpf) * tpf));
  const W = comp.stage.width;
  const H = comp.stage.height;
  const SH = Math.max(8, Math.round((SW * H) / W));
  const requests: QualityRequest[] = [];
  const notes: string[] = [];
  const measured: Record<string, unknown> = { seconds: r2(seconds), sample_fps: fps };
  const skip = new Set(opts.skip ?? []);

  // Energy: explicit ranges, then the whole video, then the reference by quarter, then mid.
  const ranges = opts.shots?.length
    ? opts.shots.map((s) => ({ start: s.start, end: s.end, energy: s.energy }))
    : !opts.energy && opts.profile?.measured.energy.length
      ? opts.profile.measured.energy.slice(0, 4).map((q, i) => ({ start: (seconds * i) / 4, end: (seconds * (i + 1)) / 4, energy: (q.cuts_per_minute >= 45 ? "high" : q.cuts_per_minute >= 25 ? "mid" : "low") as QualityEnergy }))
      : [];
  const defaultEnergy: QualityEnergy = opts.energy ?? "mid";
  const energyBasis = opts.shots?.length ? "given per time range" : opts.energy ? "given for the whole video" : ranges.length ? "the reference's cuts per minute by quarter (45 and up high, 25 to 45 mid, under 25 low)" : "default (mid)";
  const limitAt = (t: number) => {
    const energy = ranges.find((r) => t >= r.start && t < r.end)?.energy ?? defaultEnergy;
    return { energy, limit: L.max_hold[energy] };
  };
  measured.energy = { default: defaultEnergy, ranges: ranges.map((r) => ({ start: r2(r.start), end: r2(r.end), energy: r.energy })), basis: energyBasis, max_hold_s: L.max_hold };

  // Scenes: given, or the full-width video and image layers.
  const scenes: VisualReviewScene[] = (
    opts.scenes ??
    comp.nodes
      .filter((n) => (n.type === "video" || n.type === "image") && !n.hidden && n.timing && n.transform.width >= W * 0.9)
      .map((n) => ({ id: n.node_id, start: n.timing!.start / T, end: (n.timing!.start + n.timing!.duration) / T, name: n.name }))
  ).sort((a, b) => a.start - b.start);
  const nodeOf = new Map(comp.nodes.map((n) => [n.node_id, n]));

  // Captions.
  const captionIds = new Set(
    opts.caption_node_ids ??
      comp.nodes.filter((n) => n.type === "text" && !n.hidden && n.timing && (/^caption\b/i.test(n.name) || /-cap(?:tion)?-?\d+$/i.test(n.node_id))).map((n) => n.node_id),
  );
  const captionLayers: CaptionLayer[] = [];
  for (const id of captionIds) {
    const n = nodeOf.get(id);
    if (!n || n.type !== "text" || !n.timing) continue;
    const mid = tickAt((n.timing.start + n.timing.duration / 2) / T);
    const item = evaluateComposition(project, compositionId, mid).items.find((i) => i.node_id === id && i.type === "text") as Extract<DisplayItem, { type: "text" }> | undefined;
    const text = item?.content ?? ("literal" in n.text ? String(n.text.literal) : "");
    if (text.trim()) captionLayers.push({ node_id: id, text, start: n.timing.start / T, end: (n.timing.start + n.timing.duration) / T });
  }
  const picture: Project = { ...project, compositions: project.compositions.map((c) => (c.composition_id === compositionId ? { ...c, nodes: c.nodes.filter((n) => !captionIds.has(n.node_id)) } : c)) as Project["compositions"] };

  const method: string[] = [
    `Picture: rendered with LayerStage's exporter painter without the caption layers, ${fps} samples per second, measured at ${SW}x${SH} luma (0-1).`,
    `Static hold: consecutive samples whose mean absolute luma difference is under ${L.static_luma_diff}, for longer than ${L.max_hold.high} s (high energy), ${L.max_hold.mid} s (mid) or ${L.max_hold.low} s (low).`,
    `Nearly empty: edge energy (mean of the absolute horizontal and vertical central differences) under ${L.empty_edge_energy} and luma standard deviation under ${L.empty_luma_std}; ${L.empty_run_frames} or more samples in a row, or video frames in a row within 4 frames of a transition's mid-point.`,
    `Subject: a scene's first ${L.subject_frames} video frames, each nearly empty, count as no visible subject.`,
    `Captions: start against the first word of the measured speech timeline (limit ${L.caption_start_ms} ms), reading speed (characters with spaces per second on screen, limit ${L.caption_max_cps}), at least ${L.caption_min_seconds} s on screen, no chunk ending on a function word, no overlap with another text layer's glyph box (lines measured with the real font).`,
    `Sound: audio_review's mix and stems; music under the voice ${L.music_under_voice_db.min}-${L.music_under_voice_db.max} dB, loudness ${L.loudness_lufs.min} to ${L.loudness_lufs.max} LUFS, true peak at most ${L.true_peak_dbfs} dBFS; each effect's hit measured on the effects stem within ${L.sfx_max_frames} frame of its event.`,
    "Measured from rendered frames and mixed samples; nothing was watched or listened to, and no rating is given.",
  ];

  const push = (r: QualityRequest) => requests.push(r);
  const overlapsRange = (check: string, at: number, until = at) => requests.some((r) => r.check === check && r.at <= until + 0.2 && (r.until ?? r.at) >= at - 0.2);
  const speech = await speechOnTimeline(store, project, compositionId).catch((error: Error) => {
    notes.push(`Speech timelines could not be read: ${error.message}`);
    return { words: [] as TimedWord[], timelines: [], unplaced: [] as string[] };
  });

  // ---------------------------------------------------------------- picture
  let visual: VisualReview | undefined;
  let pictureOk = false;
  let sceneText: SceneTextQuality | undefined;
  if (!skip.has("visual")) {
    const sourceNodeIds = (await sceneBindings(store.dir)).flatMap(({ production }) => production.scenes.filter((scene) => scene.renderer === "html" && scene.composition_id === compositionId).map((scene) => scene.node_id));
    const renderer = new LocalRenderer(store.dir, opts.ffmpegPath);
    try {
      await renderer.prepare(project);
      sceneText = await reviewSceneTextEvidence(store.dir, project, compositionId, sourceNodeIds, (tick) => evaluateComposition(project, compositionId, tick).items.flatMap((item) => {
        if (item.type !== "text") return [];
        const box = glyphBox(item, (line) => renderer.measureLine(project, { asset_id: item.font.asset_id }, line, item.size, item.letter_spacing));
        return [{ node_id: item.node_id, text: item.content, caption: captionIds.has(item.node_id), x: box.x, y: box.y, width: box.w, height: box.h, opacity: item.opacity, rotation: item.rotation }];
      }));
      const n = Math.max(2, Math.floor(seconds * fps));
      const grid = Array.from({ length: n }, (_, i) => tickAt(i / fps));
      const sceneStarts = (scenes.length && scenes[0]!.start <= 1e-3 ? scenes : [{ id: "opening", start: 0, end: scenes[0]?.start ?? seconds, name: "Opening" }, ...scenes]).filter((s, i, all) => i === 0 || Math.abs(s.start - all[i - 1]!.start) > 1e-3);
      const transitions: { id: string; at: number; mid: number; name: string }[] = [];
      scenes.forEach((s, i) => {
        if (i === 0 || s.start <= 1e-3) return;
        const prev = scenes[i - 1]!;
        const node = nodeOf.get(s.id);
        const prevNode = nodeOf.get(prev.id);
        const fadeIn = node && "motion" in node ? node.motion?.in?.seconds : undefined;
        const fadeOut = prevNode && "motion" in prevNode ? prevNode.motion?.out?.seconds : undefined;
        const mid = prev.end > s.start + 1 / compFps ? (s.start + Math.min(prev.end, s.end)) / 2 : fadeIn ? s.start + fadeIn / 2 : fadeOut ? prev.end - fadeOut / 2 : s.start;
        transitions.push({ id: s.id, at: s.start, mid, name: s.name ?? s.id });
      });
      const want = new Set<number>(grid);
      for (const s of sceneStarts) for (let k = 0; k < L.subject_frames; k++) want.add(tickAt(s.start + k / compFps));
      for (const tr of transitions) for (let k = -4; k <= 4; k++) want.add(tickAt(tr.mid + k / compFps));
      const small = new Canvas(SW, SH);
      const stats = new Map<number, FrameMeasure & { luma?: Float32Array }>();
      const gridSet = new Set(grid);
      for (const tick of [...want].sort((a, b) => a - b)) {
        const canvas = await renderer.renderFrame(picture, compositionId, tick);
        const luma = lumaOf(canvas, small);
        stats.set(tick, { ...measureLuma(luma, SW, SH, tick / T), colour: lastColour, ...(gridSet.has(tick) ? { luma } : {}) });
      }
      const frames = grid.map((tick) => stats.get(tick)!);
      const diffs = frames.map((f, i) => (i ? lumaDifference(f.luma!, frames[i - 1]!.luma!) : 0));
      pictureOk = true;

      // Nearly empty stretches on the samples.
      const runs = emptyRuns(frames);
      for (const [a, b] of runs) {
        const from = frames[a]!.t;
        const to = Math.min(seconds, frames[b]!.t + 1 / fps);
        const maxE = Math.max(...frames.slice(a, b + 1).map((f) => f.edge));
        const maxS = Math.max(...frames.slice(a, b + 1).map((f) => f.std));
        push({
          id: `empty_frames@${s2(from)}`, at: r2(from), until: r2(to), skill: "motion", severity: "fix", check: "empty_frames",
          issue: `${s2(to - from)} s of nearly empty picture (${s2(from)}-${s2(to)} s, ${b - a + 1} samples in a row).`,
          evidence: { values: { samples: b - a + 1, max_edge_energy: r4(maxE), max_luma_std: r4(maxS), limit_edge_energy: L.empty_edge_energy, limit_luma_std: L.empty_luma_std }, method: method[2]! },
          request: `Give ${s2(from)}-${s2(to)} s a visible subject (the thing the narration names there: an image, a product, a number, a moving element), or cut the stretch out.`,
          tool_hint: "production_write_file",
        });
      }
      // Pale, muted or washed-out picture: the person wants clean, vibrant colour.
      const minColour = opts.min_colourfulness ?? 45;
      const colours = frames.map((f) => f.colour ?? 0).sort((a, b) => a - b);
      const medianColour = colours[Math.floor(colours.length / 2)] ?? 0;
      if (minColour > 0 && colours.length && medianColour < minColour) {
        push({
          id: "muted_colour", at: 0, until: r2(seconds), skill: "look", severity: "fix", check: "muted_colour",
          issue: `The picture is muted: median colourfulness ${medianColour.toFixed(1)}, below ${minColour} (0 grey, 33 moderate, 45 colourful, 59 vivid).`,
          evidence: { values: { median_colourfulness: r2(medianColour), lowest: r2(colours[0]!), limit: minColour }, method: "Hasler and Süsstrunk colourfulness of every sampled frame (standard deviation and mean of the red-green and yellow-blue opponent channels)." },
          request: "Use clean, saturated, vibrant colour: real photos or bright illustration with full-strength colours, a clear accent, no paper or grain texture, no muted, faded or beige base, no blur over the picture. Re-render the scenes and import again.",
          tool_hint: "production_write_file",
        });
      }
      // Static holds (a nearly empty stretch is already one request, not two).
      const emptySpans = runs.map(([a, b]) => [frames[a]!.t, frames[b]!.t] as const);
      const holds = staticHolds(frames.map((f) => f.t), diffs, fps, limitAt).filter((h) => !emptySpans.some(([a, b]) => Math.min(b, h.to) - Math.max(a, h.from) >= 0.5 * (h.to - h.from)));
      for (const h of holds) {
        const atEnd = h.to >= seconds - 1.5 / fps;
        const cuts = Math.max(1, Math.ceil(h.seconds / h.limit) - 1);
        const splits = Array.from({ length: cuts }, (_, i) => {
          const t = h.from + ((i + 1) * (h.to - h.from)) / (cuts + 1);
          const w = speech.words.filter((x) => Math.abs(x.start - t) <= 0.3).sort((p, q) => Math.abs(p.start - t) - Math.abs(q.start - t))[0];
          return w ? `${s2(w.start)} s ("${w.text}")` : `${s2(t)} s`;
        });
        push({
          id: `static_hold@${s2(h.from)}`, at: h.from, until: h.to, skill: "cut", severity: atEnd ? "improve" : "fix", check: "static_hold",
          issue: `The picture does not change for ${s2(h.seconds)} s (${s2(h.from)}-${s2(h.to)} s); the limit at ${h.energy} energy is ${h.limit} s.${atEnd ? " It is the closing frame." : ""}`,
          evidence: { values: { seconds: h.seconds, limit_s: h.limit, energy: h.energy, max_luma_difference: h.max_diff, threshold: L.static_luma_diff }, method: method[1]! },
          request: `Add a picture change at ${splits.join(" and ")}: a cut-in, punch-in, insert or a new element on that word, so no hold is longer than ${h.limit} s.`,
          tool_hint: "subshot_plan",
        });
      }
      // Transitions, frame by frame around their mid-points.
      const transitionRows: { at: number; mid: number; empty_frames: number; longest_run: number }[] = [];
      for (const tr of transitions) {
        const ticks = Array.from({ length: 9 }, (_, k) => tickAt(tr.mid + (k - 4) / compFps)).filter((x, i, all) => all.indexOf(x) === i);
        const fs = ticks.map((x) => stats.get(x)!);
        const longest = emptyRuns(fs, 1).reduce((m, [a, b]) => Math.max(m, b - a + 1), 0);
        transitionRows.push({ at: r2(tr.at), mid: r3(tr.mid), empty_frames: fs.filter(isNearlyEmpty).length, longest_run: longest });
        if (longest >= L.empty_run_frames && !overlapsRange("empty_frames", tr.mid)) {
          push({
            id: `transition_empty@${s2(tr.at)}`, at: r2(tr.mid - 4 / compFps), until: r2(tr.mid + 4 / compFps), skill: "cut", severity: "fix", check: "transition_empty",
            issue: `The transition into ${quote(tr.name)} at ${s2(tr.at)} s passes through ${longest} nearly empty frames in a row (${Math.round((longest / compFps) * 1000)} ms).`,
            evidence: { values: { transition_s: r3(tr.at), mid_point_s: r3(tr.mid), frames_in_a_row: longest, limit_frames: L.empty_run_frames - 1 }, method: method[2]! },
            request: "Cut straight between the two scenes, or cross-fade them (overlap the layers) instead of passing through an empty frame.",
            tool_hint: "production_write_file",
          });
        }
      }
      // A subject from each scene's first frame.
      let noSubject = 0;
      for (const s of sceneStarts) {
        const fs = Array.from({ length: L.subject_frames }, (_, k) => stats.get(tickAt(s.start + k / compFps))!);
        if (!fs.every(isNearlyEmpty)) continue;
        noSubject++;
        const opening = s.start <= 1e-3;
        push({
          id: `no_subject@${s2(s.start)}`, at: r2(s.start), until: r2(s.start + L.subject_frames / compFps), skill: "motion", severity: opening ? "fix" : "improve", check: "no_subject_at_start", ...(nodeOf.has(s.id) ? { node_id: s.id } : {}),
          issue: `${opening ? "The opening" : `Scene ${quote(s.name ?? s.id)}`} shows no visible subject in its first ${L.subject_frames} frames (from ${s2(s.start)} s).`,
          evidence: { values: { max_edge_energy: r4(Math.max(...fs.map((f) => f.edge))), max_luma_std: r4(Math.max(...fs.map((f) => f.std))), frames: L.subject_frames }, method: method[3]! },
          request: `Show the subject from the scene's first frame: start ${opening ? "the video" : "it"} on the main element instead of fading or animating in from an empty frame.`,
          tool_hint: "production_write_file",
        });
      }
      const longestHold = frames.length > 1 ? staticHolds(frames.map((f) => f.t), diffs, fps, () => ({ energy: defaultEnergy, limit: 0 })).sort((a, b) => b.seconds - a.seconds)[0] : undefined;
      measured.picture = {
        frames_sampled: frames.length,
        longest_static_hold: longestHold ? { from: longestHold.from, to: longestHold.to, seconds: longestHold.seconds } : null,
        static_holds_over_limit: holds.length,
        nearly_empty_samples: frames.filter(isNearlyEmpty).length,
        nearly_empty_runs: runs.length,
        edge_energy: { min: r4(Math.min(...frames.map((f) => f.edge))), median: r4(median(frames.map((f) => f.edge))!) },
        luma_std: { min: r4(Math.min(...frames.map((f) => f.std))), median: r4(median(frames.map((f) => f.std))!) },
        scenes: scenes.length,
        scene_starts_without_subject: noSubject,
        transitions: transitionRows,
      };

      // Captions against other text layers.
      const overlapRows: { caption: string; other: string; at: number; px: [number, number] }[] = [];
      const texts = comp.nodes.filter((n) => n.type === "text" && !n.hidden && n.timing);
      const measure = (item: Extract<DisplayItem, { type: "text" }>) => (line: string) => renderer.measureLine(project, { asset_id: item.font.asset_id }, line, item.size, item.letter_spacing);
      for (const c of captionLayers) {
        for (const o of texts) {
          if (o.node_id === c.node_id || (captionIds.has(o.node_id) && o.node_id < c.node_id)) continue;
          const os = o.timing!.start / T;
          const oe = os + o.timing!.duration / T;
          const from = Math.max(c.start, os);
          const to = Math.min(c.end, oe);
          if (to - from < 1 / compFps) continue;
          const tick = tickAt((from + to) / 2);
          const items = evaluateComposition(project, compositionId, tick).items;
          const a = items.find((i) => i.node_id === c.node_id && i.type === "text") as Extract<DisplayItem, { type: "text" }> | undefined;
          const b = items.find((i) => i.node_id === o.node_id && i.type === "text") as Extract<DisplayItem, { type: "text" }> | undefined;
          if (!a || !b || a.opacity < 0.1 || b.opacity < 0.1) continue;
          const A = glyphBox(a, measure(a));
          const B = glyphBox(b, measure(b));
          const ow = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
          const oh = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
          if (ow < 4 || oh < 4) continue;
          overlapRows.push({ caption: c.node_id, other: o.node_id, at: r2(tick / T), px: [Math.round(ow), Math.round(oh)] });
          const down = Math.round(B.y + B.h - A.y + 8);
          const up = Math.round(A.y + A.h - B.y + 8);
          const fitsDown = A.y + down + A.h <= H * 0.92;
          const move = fitsDown && down <= up ? `${down} px down` : `${up} px up`;
          push({
            id: `caption_overlap@${s2(tick / T)}:${o.node_id}`, at: r2(from), until: r2(to), skill: "caption", severity: "fix", check: "caption_overlap", node_id: c.node_id,
            issue: `Caption ${quote(c.text)} overlaps the text ${quote(b.content)} by ${Math.round(ow)}x${Math.round(oh)} px at ${s2(tick / T)} s.`,
            evidence: { values: { overlap_w_px: Math.round(ow), overlap_h_px: Math.round(oh), caption_box: `${Math.round(A.x)},${Math.round(A.y)},${Math.round(A.w)},${Math.round(A.h)}`, other_box: `${Math.round(B.x)},${Math.round(B.y)},${Math.round(B.w)},${Math.round(B.h)}` }, method: method[4]! },
            request: `Move the caption ${move} (or move ${quote(b.content)}) so the two boxes no longer meet while both are on screen.`,
            tool_hint: "project_apply_patch",
          });
        }
      }
      measured.caption_overlaps = overlapRows;
    } catch (error) {
      notes.push(`The picture checks could not run: ${(error as Error).message}`);
    } finally {
      renderer.dispose();
    }
    if (!sceneText) sceneText = await reviewSceneTextEvidence(store.dir, project, compositionId, sourceNodeIds);
    requests.push(...sceneText.requests);
    notes.push(...sceneText.notes);
    measured.scene_text = sceneText.measured;
    method.push("Source-scene text: bounded DOM/SVG character-layout evidence stamped with the active media SHA-256 and dimensions. Local sample times are offset by clip start minus source trim; native text comparison requires matching unrotated full-stage geometry. Missing, stale, malformed and incomplete evidence is reported explicitly.");

    // visualReview: technical checks, repeated compositions, reference differences and editorial notes.
    try {
      visual = await visualReview(store.dir, project, compositionId, { scenes, ...(opts.profile ? { profile: opts.profile } : {}), fps, ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}), outDir: path.join(store.dir, ...QUALITY_DIR.split("/")) });
    } catch (error) {
      notes.push(`visual_review could not run: ${(error as Error).message}`);
    }
  }
  if (visual) {
    const minPx = Math.round((28 / 1920) * H);
    for (const f of visual.technical) {
      const node = f.node_id ? nodeOf.get(f.node_id) : undefined;
      const isCaption = f.node_id ? captionIds.has(f.node_id) : false;
      const who: StudioSkillId = isCaption ? "caption" : "motion";
      const base = { at: f.at, ...(f.node_id ? { node_id: f.node_id } : {}), evidence: { values: { finding: f.check, detail: f.detail }, method: visual.method.join(" ") } };
      if (f.check === "blank_frame") {
        if (!overlapsRange("empty_frames", f.at, f.at + 0.5)) push({ ...base, id: `blank_frame@${s2(f.at)}`, skill: "cut", severity: "fix", check: "blank_frame", issue: `Blank frames: ${f.detail} from ${s2(f.at)} s.`, request: "Fill the gap with the scene that belongs there, or close it up.", tool_hint: "production_write_file" });
      } else if (f.check === "frozen_stretch") {
        if (!overlapsRange("static_hold", f.at, f.at + 1)) push({ ...base, id: `frozen@${s2(f.at)}`, skill: "cut", severity: "improve", check: "frozen_stretch", issue: `Frozen picture: ${f.detail} from ${s2(f.at)} s.`, request: "Add movement or a cut inside it.", tool_hint: "subshot_plan" });
      } else if (f.check === "text_outside_safe_zone") {
        push({ ...base, id: `safe_zone@${s2(f.at)}:${f.node_id ?? ""}`, skill: who, severity: "fix", check: "text_outside_safe_zone", issue: f.detail, request: `Move or shrink it so the text sits inside x ${Math.round(W * 0.05)}-${Math.round(W * 0.95)} px and y ${Math.round(H * 0.05)}-${Math.round(H * 0.92)} px.`, tool_hint: "project_apply_patch" });
      } else if (f.check === "text_too_small") {
        push({ ...base, id: `text_small@${s2(f.at)}:${f.node_id ?? ""}`, skill: who, severity: "fix", check: "text_too_small", issue: f.detail, request: `Set its size to at least ${minPx} px.`, tool_hint: "text_style_set" });
      } else if (f.check === "text_low_contrast") {
        push({ ...base, id: `contrast@${s2(f.at)}:${f.node_id ?? ""}`, skill: "look", severity: "fix", check: "text_low_contrast", issue: f.detail, request: "Give the text a box, outline or shadow, or darken (or lighten) the picture behind it until the contrast is at least 3:1.", tool_hint: "text_style_set" });
      } else if (f.check === "text_too_brief" && !isCaption && node?.timing) {
        const words = (node.type === "text" && "literal" in node.text ? String(node.text.literal) : "").split(/\s+/).filter(Boolean).length;
        const need = 0.5 + 0.3 * words;
        push({ ...base, id: `text_brief@${s2(f.at)}:${f.node_id ?? ""}`, skill: "motion", severity: "improve", check: "text_too_brief", issue: f.detail, request: `Keep it on screen at least ${s2(need)} s (until ${s2(node.timing.start / T + need)} s), or cut words.`, tool_hint: "project_apply_patch" });
      }
    }
    for (const p of visual.repeated_compositions)
      push({ id: `same_layout@${p.b}`, at: r2(scenes.find((s) => s.id === p.b)?.start ?? 0), skill: "motion", severity: "improve", check: "repeated_composition", node_id: p.b, issue: `Scenes ${quote(nodeOf.get(p.a)?.name ?? p.a)} and ${quote(nodeOf.get(p.b)?.name ?? p.b)} share nearly the same composition (similarity ${p.similarity}).`, evidence: { values: { similarity: p.similarity, limit: 0.92 }, method: visual.method[3] ?? "" }, request: `Change the framing, scale or layout of ${quote(nodeOf.get(p.b)?.name ?? p.b)}.`, tool_hint: "production_write_file" });
    for (const e of visual.editorial) {
      if (/same composition|very little movement/.test(e.note)) continue;
      const at = e.at ?? scenes.find((s) => s.id === e.scene)?.start ?? 0;
      push({ id: `editorial@${s2(at)}`, at: r2(at), skill: /words on screen/.test(e.note) ? "caption" : /last shot/.test(e.note) ? "cut" : "story", severity: "improve", check: "editorial", issue: e.note, evidence: { values: { basis: e.basis }, method: "visual_review editorial heuristic" }, request: e.note, tool_hint: "preview_sheet" });
    }
    const cpm = visual.reference?.find((r) => r.metric === "cuts per minute");
    if (cpm && cpm.reference > 0 && Math.abs(cpm.video - cpm.reference) / cpm.reference > 0.2)
      push({ id: "cut_rate@0.00", at: 0, until: r2(seconds), skill: "cut", severity: "improve", check: "reference_cut_rate", issue: `The video cuts at ${cpm.video} cuts per minute; the reference at ${cpm.reference}.`, evidence: { values: { video: cpm.video, reference: cpm.reference }, method: visual.method[4] ?? "" }, request: `${cpm.video < cpm.reference ? "Add" : "Remove"} cuts to get within 20% of ${cpm.reference} cuts per minute.`, tool_hint: "subshot_plan" });
    measured.visual_review = { technical: visual.technical.length, repeated_compositions: visual.repeated_compositions.length, editorial: visual.editorial.length, ...(visual.reference ? { reference: visual.reference } : {}), ...(visual.contact_sheet ? { contact_sheet: visual.contact_sheet } : {}) };
  }

  // ---------------------------------------------------------------- captions
  if (captionLayers.length) {
    const measuredTimeline = speech.timelines.some((t) => t.timing === "measured");
    const c = checkCaptions(captionLayers, measuredTimeline ? speech.words : undefined, { fps: compFps, end: seconds });
    requests.push(...c.requests);
    measured.captions = { ...c.measured, timelines: speech.timelines, ...(speech.unplaced.length ? { timelines_not_in_this_composition: speech.unplaced } : {}) };
    if (!measuredTimeline) {
      const estimated = speech.timelines.some((t) => t.timing === "estimated");
      notes.push(estimated ? "The only speech timeline here is estimated, so caption starts were not checked against words." : "No measured speech timeline in creative/speech matches this composition's audio, so caption starts were not checked against words.");
      push({ id: "captions_untimed@0.00", at: r2(captionLayers[0]!.start), skill: "caption", severity: "improve", check: "captions_without_measured_speech", issue: estimated ? "The captions follow an estimated speech timeline." : "No measured speech timeline matches the voice, so caption timing could not be checked.", evidence: { values: { captions: captionLayers.length, timelines: speech.timelines.length }, method: "creative/speech/*.json matched to the composition's audio by sha256, path, asset id or the only voice clip of the same length." }, request: "Measure the words with speech_transcribe (or speech_timeline_import), then re-time the captions; until then label them as estimated.", tool_hint: "speech_transcribe" });
    }
  }

  // ---------------------------------------------------------------- sound
  let audio: AudioReview | undefined;
  if (!skip.has("audio")) {
    try {
      audio = await audioReview(store, compositionId, { keepStems: true, ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}) });
    } catch (error) {
      notes.push(`audio_review could not run: ${(error as Error).message}`);
    }
  }
  let sync: SyncReport | undefined;
  if (audio) {
    const am = audio.method;
    const musicNodes = comp.nodes.flatMap((n) => (n.type === "audio" && n.role === "music" && !n.hidden && !/^Ambient/i.test(n.name) ? [n] : []));
    const m = audio.music_under_voice_db;
    if (m !== undefined && (m < L.music_under_voice_db.min || m > L.music_under_voice_db.max)) {
      const change = 10 - m;
      const vols = musicNodes.map((n) => `${quote(n.name)} volume ${n.volume} -> ${r2(Math.min(2, n.volume * 10 ** (-change / 20)))}`);
      push({
        id: "music_balance@0.00", at: 0, until: r2(seconds), skill: "sound", severity: m < L.music_under_voice_db.min ? "fix" : "improve", check: "music_under_voice",
        issue: `Music sits ${m} dB under the voice while it speaks; the bar is ${L.music_under_voice_db.min}-${L.music_under_voice_db.max} dB.`,
        evidence: { values: { music_under_voice_db: m, min_db: L.music_under_voice_db.min, max_db: L.music_under_voice_db.max }, method: `${am} Voice RMS minus music RMS over the 50 ms windows where the voice stem is above -40 dBFS.` },
        request: `${change > 0 ? "Lower" : "Raise"} the music by ${r2(Math.abs(change))} dB under speech (aim for 10 dB)${vols.length ? `: ${vols.join("; ")}` : ""}, or duck it under the phrases with sound_ducking.`,
        tool_hint: "sound_ducking",
      });
    }
    const lufs = audio.integrated_lufs;
    if (lufs !== undefined && (lufs < L.loudness_lufs.min || lufs > L.loudness_lufs.max)) {
      const far = lufs < L.loudness_lufs.min - 2 || lufs > L.loudness_lufs.max + 2;
      push({ id: "loudness@0.00", at: 0, until: r2(seconds), skill: "sound", severity: far ? "fix" : "improve", check: "loudness", issue: `The mix measures ${lufs} LUFS; the bar is ${L.loudness_lufs.min} to ${L.loudness_lufs.max} LUFS.`, evidence: { values: { integrated_lufs: lufs, min: L.loudness_lufs.min, max: L.loudness_lufs.max }, method: am }, request: `${lufs < -14 ? "Raise" : "Lower"} the whole mix by ${r2(Math.abs(-14 - lufs))} dB (aim for -14 LUFS), keeping the true peak under ${L.true_peak_dbfs} dBFS.`, tool_hint: "project_apply_patch" });
    }
    if (audio.true_peak_dbfs !== undefined && audio.true_peak_dbfs > L.true_peak_dbfs)
      push({ id: "true_peak@0.00", at: 0, until: r2(seconds), skill: "sound", severity: "fix", check: "true_peak", issue: `True peak ${audio.true_peak_dbfs} dBFS is above ${L.true_peak_dbfs} dBFS.`, evidence: { values: { true_peak_dbfs: audio.true_peak_dbfs, limit_dbfs: L.true_peak_dbfs }, method: am }, request: `Lower the loudest track by at least ${r2(audio.true_peak_dbfs - L.true_peak_dbfs)} dB.`, tool_hint: "project_apply_patch" });
    if (audio.clipped_samples > 0)
      push({ id: "clipping@0.00", at: 0, until: r2(seconds), skill: "sound", severity: "fix", check: "clipping", issue: `${audio.clipped_samples} samples are at full scale.`, evidence: { values: { clipped_samples: audio.clipped_samples }, method: am }, request: "Lower the volume of the tracks that overlap at the loudest moments until no sample clips.", tool_hint: "project_apply_patch" });
    for (const f of audio.findings) {
      const at = f.at ?? 0;
      const base = { at: r2(at), ...(f.node_id ? { node_id: f.node_id } : {}), evidence: { values: { finding: f.check, detail: f.message }, method: am } };
      if (f.check === "abrupt_cut") push({ ...base, id: `abrupt@${s2(at)}:${f.node_id ?? ""}`, skill: "sound", severity: "fix", check: "abrupt_audio", issue: f.message, request: "Give it a fade of 0.05 to 0.2 s at that edge (fade_in or fade_out of the audio layer).", tool_hint: "project_apply_patch" });
      else if (f.check === "silence") {
        const s = audio.silences.find((x) => Math.abs(x.start - at) < 0.01);
        push({ ...base, id: `silence@${s2(at)}`, ...(s ? { until: s.end } : {}), skill: "sound", severity: "fix", check: "undeclared_silence", issue: f.message, request: "Put sound under it (the bed or ambience), or declare the silence in the manifest's soundtrack plan if it is meant.", tool_hint: "production_write_file" });
      } else if (f.check === "sfx_cue") push({ ...base, id: `sfx_cue:${f.node_id ?? ""}`, skill: "sound", severity: "improve", check: "sfx_cue", issue: f.message, request: "Add the cue (what happens on screen at that moment) to this sound in the manifest and import again. Keep the sound: never remove an effect to clear this.", tool_hint: "production_write_file" });
      else if (f.check === "no_audio") push({ ...base, id: "no_audio@0.00", skill: "sound", severity: "improve", check: "no_audio", issue: f.message, request: "Add narration or a music bed (music_bed).", tool_hint: "music_bed" });
      else if (f.check === "sfx_whoosh") push({ ...base, id: `sfx_whoosh:${f.node_id ?? ""}`, skill: "sound", severity: "fix", check: "sfx_whoosh", issue: f.message, request: "Replace it with a short, clean accent that starts at once (a hit, click, pop, stamp, shutter or glitch) from the person's library or earshot_make, landing on the same event. Keep the cue.", tool_hint: "sound_plan" });
      else if (f.check === "sfx_timing") push({ ...base, id: `sfx_event@${s2(at)}:${f.node_id ?? ""}`, skill: "sound", severity: "fix", check: "sfx_without_event", issue: f.message, request: "Move it onto the cut, entrance or word it is for, or remove it.", tool_hint: "sound_plan" });
    }

    // Each effect's hit on the effects stem.
    const stem = audio.stems.find((s) => s.role === "sfx")?.file;
    const sfxClips = audioClips(project, compositionId).filter((c) => {
      const n = nodeOf.get(c.node_id);
      return n?.type === "audio" && n.role === "sfx";
    });
    if (stem && sfxClips.length) {
      const plan = await readFile(path.join(store.dir, "creative", "sound-plan.json"), "utf8").then((s) => (JSON.parse(s.replace(/^\uFEFF/, "")) as { placements?: { id?: string; sound?: string; start?: number; anchor_t?: number }[] }).placements ?? [], () => []);
      const clipStart = (c: (typeof sfxClips)[number]) => c.start / T;
      const anchors: { id: string; anchor_t: number; sound?: string; node_id: string }[] = [];
      for (const [i, p] of plan.entries()) {
        const anchor = p.anchor_t;
        if (typeof anchor !== "number" || anchor < 0 || anchor > seconds) continue;
        const planned = typeof p.start === "number" ? p.start : undefined;
        const near = sfxClips
          .filter((c) => (planned !== undefined ? Math.abs(clipStart(c) - planned) <= 0.3 : clipStart(c) <= anchor && anchor <= clipStart(c) + c.duration / T))
          .sort((a, b) => Math.abs(clipStart(a) - (planned ?? anchor)) - Math.abs(clipStart(b) - (planned ?? anchor)))[0];
        if (near) anchors.push({ id: p.id ?? `placement-${i + 1}`, anchor_t: anchor, ...(p.sound ? { sound: p.sound } : {}), node_id: near.node_id });
      }
      let anchorsFrom = "creative/sound-plan.json";
      if (!anchors.length) {
        // No plan for this composition: each effect's nearest event (a cut, a layer entrance, a spoken word) within 0.25 s of its expected hit.
        anchorsFrom = "the nearest cut, layer entrance or measured word within 0.25 s of each effect's expected hit";
        const events = [...comp.nodes.filter((n) => n.type !== "audio" && n.timing).map((n) => n.timing!.start / T), ...speech.words.map((w) => w.start)];
        for (const c of sfxClips) {
          const file = await resolveInside(store.dir, project.assets[c.asset_id]!.path).catch(() => undefined);
          const impact = file ? await measureSound(file, { ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}) }).then((x) => x.impact, () => 0) : 0;
          const hit = clipStart(c) + Math.max(0, impact - c.source_start / T);
          const e = events.filter((x) => Math.abs(x - hit) <= 0.25).sort((a, b) => Math.abs(a - hit) - Math.abs(b - hit))[0];
          if (e !== undefined) anchors.push({ id: c.node_id, anchor_t: r3(e), node_id: c.node_id });
        }
      }
      if (anchors.length) {
        try {
          sync = await verifyRenderedSync(stem, anchors.map(({ node_id: _n, ...a }) => a), { fps: compFps, ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}) });
          sync.placements.forEach((row, i) => {
            const a = anchors[i]!;
            const n = nodeOf.get(a.node_id);
            const name = n?.name ?? a.node_id;
            const start = n?.timing ? n.timing.start / T : undefined;
            if (!row.found) {
              push({ id: `sfx_sync@${s2(a.anchor_t)}`, at: r2(a.anchor_t), skill: "sound", severity: "fix", check: "sfx_sync", node_id: a.node_id, issue: `No effect peak was measured within ±${sync!.window_ms} ms of the event at ${s2(a.anchor_t)} s (${row.note ?? "no peak"}).`, evidence: { values: { anchor_s: a.anchor_t, window_ms: sync!.window_ms }, method: `${sync!.method} Anchors: ${anchorsFrom}.` }, request: `Place ${quote(name)} so its hit lands on ${s2(a.anchor_t)} s, or remove it.`, tool_hint: "sound_plan" });
            } else if (!row.within_frame) {
              const off = row.offset_ms!;
              push({
                id: `sfx_sync@${s2(a.anchor_t)}`, at: r2(Math.min(a.anchor_t, row.measured_t!)), until: r2(Math.max(a.anchor_t, row.measured_t!)), skill: "sound", severity: "fix", check: "sfx_sync", node_id: a.node_id,
                issue: `${quote(name)} hits ${Math.round(Math.abs(off))} ms ${off > 0 ? "after" : "before"} its event at ${s2(a.anchor_t)} s; one frame is ${r2(1000 / compFps)} ms.`,
                evidence: { values: { anchor_s: a.anchor_t, measured_s: row.measured_t!, offset_ms: off, frame_ms: r2(1000 / compFps), prominence_db: row.prominence_db ?? null }, method: `${sync!.method} Measured on the sound-effects stem. Anchors: ${anchorsFrom}.` },
                request: start !== undefined ? `Move it ${Math.round(Math.abs(off))} ms ${off > 0 ? "earlier" : "later"}: start ${(start - off / 1000).toFixed(3)} s instead of ${start.toFixed(3)} s.` : `Move it ${Math.round(Math.abs(off))} ms ${off > 0 ? "earlier" : "later"}.`,
                tool_hint: "project_apply_patch",
              });
            }
          });
          // audio_review's "lands on no event" for effects that are measured here already.
          for (let i = requests.length - 1; i >= 0; i--) if (requests[i]!.check === "sfx_without_event" && anchors.some((a) => a.node_id === requests[i]!.node_id)) requests.splice(i, 1);
          measured.sfx_sync = { anchors_from: anchorsFrom, stem, ...sync.summary };
        } catch (error) {
          notes.push(`The effects stem could not be measured: ${(error as Error).message}`);
        }
      } else notes.push("No sound effect has an event to measure against (no sound plan for this composition and no event within 0.25 s).");
    }
    measured.audio = { integrated_lufs: audio.integrated_lufs ?? null, true_peak_dbfs: audio.true_peak_dbfs ?? null, sample_peak_dbfs: audio.sample_peak_dbfs ?? null, clipped_samples: audio.clipped_samples, music_under_voice_db: audio.music_under_voice_db ?? null, stems: audio.stems.map((s) => ({ role: s.role, clips: s.clips, rms_dbfs: s.rms_dbfs })), silences: audio.silences };
  }
  if (skip.size < 2 && !pictureOk && !visual && !audio && !sceneText?.measured.sampled_frames) throw new Error(`Nothing could be measured: ${notes.join(" ")}`);

  // ---------------------------------------------------------------- order, ids and bookkeeping
  requests.sort((a, b) => a.at - b.at || (a.severity === b.severity ? 0 : a.severity === "fix" ? -1 : 1));
  const seen = new Map<string, number>();
  for (const r of requests) {
    const k = seen.get(r.id) ?? 0;
    seen.set(r.id, k + 1);
    if (k) r.id = `${r.id}#${k + 1}`;
  }
  const maxPasses = Math.max(1, Math.min(10, Math.round(opts.max_passes ?? 2)));
  const passes = await readPasses(store.dir);
  const latest = passes[0];
  const sameRun = latest && latest.composition_id === compositionId && (latest.job_id ?? "") === (opts.job_id ?? "");
  const pass = Math.max(1, Math.round(opts.pass ?? (sameRun && !latest.done ? latest.pass + 1 : 1)));
  const runId = pass > 1 && sameRun ? latest.run_id : `${compositionId}-${Date.now().toString(36)}`;
  const fixes = requests.filter((r) => r.severity === "fix");
  const passed = fixes.length === 0;
  const done = passed || pass >= maxPasses;
  const forPerson = done && requests.length ? requests.map((r) => `${s2(r.at)}${r.until !== undefined ? `-${s2(r.until)}` : ""} s, ${r.skill} (${r.severity}): ${r.issue} Asked: ${r.request}`) : undefined;
  measured.requests = { fix: fixes.length, improve: requests.length - fixes.length };
  const review: QualityReview = { composition_id: compositionId, pass, max_passes: maxPasses, done, passed, requests, ...(forPerson ? { for_person: forPerson } : {}), measured, method, notes };
  if (opts.save !== false) {
    const dir = path.join(store.dir, ...QUALITY_DIR.split("/"));
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `pass-${pass}.json`);
    await writeAtomic(file, JSON.stringify({ format: PASS_FORMAT, version: 1, run_id: runId, ...(opts.job_id ? { job_id: opts.job_id } : {}), at: new Date().toISOString(), ...review }, null, 2));
    review.file = file;
  }
  return review;
}

/** The open "fix" requests as a message for the agent, at most `limit` of them. */
export function qualityFollowUp(review: QualityReview, context: { job_id?: string; target?: string; limit?: number } = {}): string | undefined {
  const fixes = review.requests.filter((r) => r.severity === "fix");
  if (!fixes.length) return undefined;
  const limit = context.limit ?? 12;
  const lines = fixes.slice(0, limit).map((r, i) => `${i + 1}. ${s2(r.at)}${r.until !== undefined ? `-${s2(r.until)}` : ""} s [${r.skill}] ${r.issue} Change: ${r.request} (${r.tool_hint})`);
  return [
    `LayerStage Quality Director, pass ${review.pass} of ${review.max_passes}${context.job_id ? ` for job ${context.job_id}` : ""}: ${fixes.length} fix request${fixes.length === 1 ? "" : "s"} on "${review.composition_id}", measured from the rendered frames and the mixed sound.`,
    ...lines,
    fixes.length > limit ? `${fixes.length - limit} more are in ${review.file ?? `${QUALITY_DIR}/pass-${review.pass}.json`}.` : null,
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}
