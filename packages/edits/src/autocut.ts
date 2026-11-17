/**
 * Cinematic auto edit: cuts clips to the beat of a song and gives the result
 * a film look. Everything it makes is ordinary layers on the timeline (clips,
 * music, sound effects, letterbox bars, fades) plus a colour grade, so the
 * person can change any cut, look or sound afterwards.
 */
import { secondsToTicks, ticksPerFrame, type Composition, type Keyframe, type Node, type PatchOp, type Project } from "@layerstage/core";
import type { BeatAnalysis } from "./beats.ts";
import { lookAdjust, lookById } from "./looks.ts";

export interface AutoCutClip {
  asset_id: string;
  kind: "video" | "image";
  /** Seconds; videos only. */
  duration?: number;
}

export interface AutoCutOptions {
  music_asset_id: string;
  music_duration: number;
  beats: BeatAnalysis;
  clips: AutoCutClip[];
  /** Longest result in seconds. Default: the song, at most 60 s. */
  seconds?: number;
  /** Filter id, or "none". Default "cinematic". */
  look?: string;
  /** Black bars at the top and bottom, like a film. Default true. */
  letterbox?: boolean;
  /** Sound effect asset ids already in the project. */
  sfx?: { whoosh?: string; impact?: string; riser?: string };
  /** A whoosh into every 4th cut. Default false: only the drop gets a riser and an impact. */
  whooshes?: boolean;
  stage?: { width: number; height: number };
  name?: string;
  /** "fast" cuts on every other beat, "calm" every 4 beats. Default: chosen from the tempo. */
  pace?: "fast" | "medium" | "calm";
}

export interface AutoCutResult {
  ops: PatchOp[];
  composition_id: string;
  shots: number;
  seconds: number;
}

const authored = (tool: string) => ({ source: "authored" as const, actor: "editor", tool });

function freshId(taken: Set<string>, base: string): string {
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
}

export function planAutoCut(project: Project, o: AutoCutOptions): AutoCutResult {
  if (!o.clips.length) throw new Error("Import some video clips or pictures first: there is nothing to cut.");
  if (!project.assets[o.music_asset_id]) throw new Error(`Unknown music "${o.music_asset_id}"`);
  const fps = { num: 30, den: 1 };
  const tpf = ticksPerFrame(fps);
  const frame = (s: number) => Math.max(0, Math.round(secondsToTicks(s) / tpf) * tpf);
  const stage = o.stage ?? { width: 1080, height: 1920 };
  const total = Math.min(o.seconds ?? 60, o.music_duration, 300);
  if (total < 2) throw new Error("The song is too short to cut to.");
  const duration = frame(total);

  // Cut points: beats, every few beats depending on the tempo, ending at the song's end.
  const beatGap = o.beats.beats.length > 1 ? (o.beats.beats.at(-1)! - o.beats.beats[0]!) / (o.beats.beats.length - 1) : 0.5;
  // Above about 150 BPM every 4 beats, otherwise every 2: shots of roughly 1 to 1.6 s.
  const pace = o.pace ?? (beatGap < 0.4 ? "medium" : "fast");
  const every = pace === "fast" ? 2 : pace === "medium" ? 4 : 8;
  const strongLimit = quantile(o.beats.strength, 0.75);
  const cuts: { at: number; strong: boolean }[] = [{ at: 0, strong: true }];
  o.beats.beats.forEach((t, i) => {
    if (t <= 0.4 || t >= total - 0.6) return;
    const strong = (o.beats.strength[i] ?? 0) >= strongLimit;
    const last = cuts.at(-1)!.at;
    // Every `every` beats, and earlier on a hard hit; never shorter than 0.6 s.
    if (t - last >= 0.6 && (i % every === 0 || (strong && t - last >= beatGap * Math.max(1, every / 2)))) cuts.push({ at: t, strong });
  });
  if (cuts.length === 1) for (let t = 2; t < total - 1; t += 2) cuts.push({ at: t, strong: false });

  const taken = new Set<string>([...project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)]), ...Object.keys(project.assets)]);
  const compositionId = freshId(taken, "cinematic-edit");
  const nodes: Node[] = [];
  const used = new Map<string, number>();
  cuts.forEach((cut, i) => {
    const start = frame(cut.at);
    const end = i + 1 < cuts.length ? frame(cuts[i + 1]!.at) : duration;
    const length = end - start;
    if (length < tpf) return;
    const clip = o.clips[i % o.clips.length]!;
    const seconds = length / secondsToTicks(1);
    // Push in slowly during the shot; on a hard hit, start with a punch.
    const scale: Keyframe[] = cut.strong && i > 0 ? [{ at: 0, value: 1.14, easing: "ease-out" }, { at: Math.min(length, frame(0.25)), value: 1.0, easing: "linear" }, { at: length, value: 1.05, easing: "linear" }] : [{ at: 0, value: 1.0, easing: "linear" }, { at: length, value: 1.07, easing: "linear" }];
    const keys = scale.filter((k, j, a) => j === 0 || k.at > a[j - 1]!.at);
    const base = {
      node_id: freshId(taken, `shot-${i + 1}`),
      name: `Shot ${i + 1}`,
      transform: { x: 0, y: 0, width: stage.width, height: stage.height, rotation: 0, opacity: 1 },
      timing: { start, duration: length },
      provenance: authored("cinematic_edit"),
      ...(keys.length >= 2 ? { animations: [{ property: "scale" as const, keys }] } : {}),
    };
    if (clip.kind === "video") {
      const available = Math.max(0, (clip.duration ?? seconds) - seconds);
      const from = available > 0 ? (used.get(clip.asset_id) ?? available * 0.15) % available : 0;
      used.set(clip.asset_id, from + seconds + 0.5);
      // A clip shorter than the shot shows its last frame for the rest; keep shots within the file.
      const playable = clip.duration ? Math.min(length, frame(clip.duration - from)) : length;
      nodes.push({ ...base, timing: { start, duration: Math.max(tpf, playable) }, type: "video", asset_id: clip.asset_id, fit: "cover", source_start: frame(from), volume: 0 });
    } else nodes.push({ ...base, type: "image", asset_id: clip.asset_id, fit: "cover" });
  });
  const shots = nodes.length;

  // Fade from black at the start and to black at the end.
  const black = "#000000";
  const fadeIn = frame(Math.min(0.6, total / 6));
  const fadeOut = frame(Math.min(1, total / 5));
  nodes.push({ node_id: freshId(taken, "fade-in"), name: "Fade from black", type: "rect", fill: black, radius: 0, transform: { x: 0, y: 0, width: stage.width, height: stage.height, rotation: 0, opacity: 1 }, timing: { start: 0, duration: Math.max(tpf * 2, fadeIn) }, animations: [{ property: "opacity", keys: [{ at: 0, value: 1, easing: "ease-in" }, { at: Math.max(tpf * 2, fadeIn), value: 0, easing: "linear" }] }], provenance: authored("cinematic_edit") });
  nodes.push({ node_id: freshId(taken, "fade-out"), name: "Fade to black", type: "rect", fill: black, radius: 0, transform: { x: 0, y: 0, width: stage.width, height: stage.height, rotation: 0, opacity: 1 }, timing: { start: duration - fadeOut, duration: fadeOut }, animations: [{ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-in" }, { at: fadeOut, value: 1, easing: "linear" }] }], provenance: authored("cinematic_edit") });

  if (o.letterbox !== false) {
    // 2.39:1 bars on landscape; thinner bars on vertical video, so the picture stays big.
    const bar = stage.width >= stage.height ? Math.round((stage.height - stage.width / 2.39) / 2) : Math.round(stage.height * 0.06);
    if (bar > 0)
      for (const [name, y] of [
        ["Letterbox top", 0],
        ["Letterbox bottom", stage.height - bar],
      ] as const)
        nodes.push({ node_id: freshId(taken, name.toLowerCase().replace(/ /g, "-")), name, type: "rect", fill: black, radius: 0, transform: { x: 0, y, width: stage.width, height: bar, rotation: 0, opacity: 1 }, timing: { start: 0, duration }, provenance: authored("cinematic_edit") });
  }

  nodes.push({ node_id: freshId(taken, "music"), name: "Music", type: "audio", asset_id: o.music_asset_id, source_start: 0, volume: 1, role: "music", fade_in: frame(0.3), fade_out: frame(Math.min(1.5, total / 4)), timing: { start: 0, duration }, provenance: authored("cinematic_edit") });

  // Sound design: a whoosh into some cuts, a riser into the first big hit and an impact on it.
  const sfx = (asset: string | undefined, name: string, at: number, length: number, volume: number) => {
    if (!asset || !project.assets[asset]) return;
    const start = Math.max(0, Math.min(duration - tpf, frame(at)));
    const assetLength = project.assets[asset]!.duration ?? secondsToTicks(length);
    nodes.push({ node_id: freshId(taken, name.toLowerCase().replace(/ /g, "-")), name, type: "audio", asset_id: asset, source_start: 0, volume, role: "sfx", fade_in: 0, fade_out: 0, timing: { start, duration: Math.max(tpf, Math.min(assetLength, duration - start, secondsToTicks(length))) }, provenance: authored("cinematic_edit") });
  };
  const drop = cuts.find((c) => c.strong && c.at >= total * 0.2 && c.at > 2.5);
  if (drop) {
    sfx(o.sfx?.riser, "Riser", drop.at - 2, 2, 0.5);
    sfx(o.sfx?.impact, "Impact", drop.at - 0.02, 1.5, 0.7);
  }
  cuts.forEach((c, i) => {
    if (o.whooshes && i > 0 && i % 4 === 0 && c !== drop) sfx(o.sfx?.whoosh, `Whoosh ${i / 4}`, c.at - 0.18, 0.6, 0.45);
  });

  const look = o.look === "none" ? undefined : lookById(o.look ?? "cinematic");
  if (o.look && o.look !== "none" && !look) throw new Error(`Unknown look "${o.look}"`);
  const composition: Composition = {
    composition_id: compositionId,
    name: (o.name ?? `Cinematic edit (${Math.round(o.beats.bpm)} BPM)`).slice(0, 120),
    kind: "video",
    fps,
    duration,
    stage: { width: stage.width, height: stage.height, background: black },
    nodes,
    ...(look ? { grade: lookAdjust(look) } : {}),
  };
  return { ops: [{ op: "add_composition", composition }], composition_id: compositionId, shots, seconds: duration / secondsToTicks(1) };
}

function quantile(values: number[], q: number): number {
  if (!values.length) return Infinity;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}
