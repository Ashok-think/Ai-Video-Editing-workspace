/**
 * Builders for common editor operations. Each returns patch ops for the core
 * patch engine, so every action is atomic, validated and undoable.
 */
import {
  findNode,
  isMediaNode,
  isVisualNode,
  sampleAnimation,
  secondsToTicks,
  ticksPerFrame,
  type Animation,
  type AudioNode,
  type AudioRole,
  type Composition,
  type MediaFrame,
  type Node,
  type PatchOp,
  type Project,
  type TextNode,
  type VideoNode,
} from "@layerstage/core";

export function uniqueId(project: Project, base: string): string {
  const taken = new Set<string>();
  project.compositions.forEach((c) => {
    taken.add(c.composition_id);
    c.nodes.forEach((n) => taken.add(n.node_id));
  });
  Object.keys(project.assets).forEach((a) => taken.add(a));
  const clean = base.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 48) || "layer";
  if (!taken.has(clean)) return clean;
  for (let i = 2; ; i++) if (!taken.has(`${clean}-${i}`)) return `${clean}-${i}`;
}

const authored = { source: "authored" as const, actor: "editor" };

function firstFontToken(project: Project, prefer: string[]): { token: string } | { asset_id: string } {
  for (const name of prefer) if (project.tokens[name]?.type === "font") return { token: name };
  const anyToken = Object.entries(project.tokens).find(([, t]) => t.type === "font");
  if (anyToken) return { token: anyToken[0] };
  const anyFont = Object.entries(project.assets).find(([, a]) => a.kind === "font");
  if (!anyFont) throw new Error("This project has no font. Import a font first.");
  return { asset_id: anyFont[0] };
}

function firstColor(project: Project, prefer: string[], fallback: string) {
  for (const name of prefer) if (project.tokens[name]?.type === "color") return { token: name };
  return fallback;
}

/** Timing for a new layer in a video composition: from the playhead, 3 s or to the end. */
function newTiming(comp: Composition, tick: number) {
  if (comp.kind !== "video") return undefined;
  const tpf = ticksPerFrame(comp.fps);
  const start = Math.min(Math.floor(tick / tpf) * tpf, comp.duration - tpf);
  const duration = Math.min(secondsToTicks(3) - (secondsToTicks(3) % tpf), comp.duration - start);
  return { start, duration };
}

export type TextPreset = "heading" | "subheading" | "body" | "caption";

export function addText(project: Project, comp: Composition, preset: TextPreset, tick: number): { ops: PatchOp[]; id: string } {
  const sizes: Record<TextPreset, number> = { heading: 140, subheading: 72, body: 44, caption: 32 };
  const size = Math.round((sizes[preset] * comp.stage.width) / 1080);
  const id = uniqueId(project, `${comp.composition_id}-${preset}`);
  const width = Math.round(comp.stage.width * 0.8);
  const height = Math.round(size * (preset === "heading" ? 2.1 : 1.6));
  const node: TextNode = {
    node_id: id,
    name: preset[0]!.toUpperCase() + preset.slice(1),
    type: "text",
    transform: { x: Math.round((comp.stage.width - width) / 2), y: Math.round((comp.stage.height - height) / 2), width, height, rotation: 0, opacity: 1 },
    text: { literal: preset === "heading" ? "Your headline" : preset === "subheading" ? "A short subheading" : preset === "body" ? "Body text that explains the idea." : "Caption" },
    style: {
      font: firstFontToken(project, preset === "heading" || preset === "subheading" ? ["font.heading"] : ["font.body"]),
      size,
      color: firstColor(project, ["brand.ink", "brand.paper"], "#111111"),
      align: "center",
      vertical_align: "middle",
      line_height: preset === "heading" ? 0.95 : 1.2,
      letter_spacing: 0,
    },
    provenance: authored,
  };
  const timing = newTiming(comp, tick);
  if (timing) node.timing = timing;
  return { ops: [{ op: "add_node", composition_id: comp.composition_id, node }], id };
}

export type ShapePreset = "rect" | "rounded" | "pill" | "line";

export function addShape(project: Project, comp: Composition, preset: ShapePreset, tick: number): { ops: PatchOp[]; id: string } {
  const w = comp.stage.width;
  const size = Math.round(w * 0.4);
  const dims = preset === "line" ? { width: Math.round(w * 0.6), height: Math.max(4, Math.round(w / 270)) } : preset === "pill" ? { width: size, height: Math.round(size / 3.5) } : { width: size, height: size };
  const radius = preset === "rounded" ? Math.round(size / 8) : preset === "pill" ? dims.height / 2 : 0;
  const id = uniqueId(project, `${comp.composition_id}-${preset === "line" ? "line" : "shape"}`);
  const node: Node = {
    node_id: id,
    name: { rect: "Rectangle", rounded: "Rounded rectangle", pill: "Pill", line: "Line" }[preset],
    type: "rect",
    transform: { x: Math.round((comp.stage.width - dims.width) / 2), y: Math.round((comp.stage.height - dims.height) / 2), ...dims, rotation: 0, opacity: 1 },
    fill: firstColor(project, ["brand.primary"], "#8b7bff"),
    radius,
    provenance: authored,
  };
  const timing = newTiming(comp, tick);
  if (timing) node.timing = timing;
  return { ops: [{ op: "add_node", composition_id: comp.composition_id, node }], id };
}

export function addImage(project: Project, comp: Composition, assetId: string, tick: number, at?: { x: number; y: number }): { ops: PatchOp[]; id: string } {
  const asset = project.assets[assetId];
  if (!asset || asset.kind !== "image") throw new Error(`"${assetId}" is not an image`);
  const iw = asset.width ?? 512;
  const ih = asset.height ?? 512;
  const scale = Math.min(1, (comp.stage.width * 0.5) / iw, (comp.stage.height * 0.5) / ih);
  const width = Math.round(iw * scale);
  const height = Math.round(ih * scale);
  // A drop next to the stage still lands fully on it, so the new layer is visible and can be clicked.
  const clamp = (v: number, size: number, max: number) => Math.min(Math.max(v, size / 2), max - size / 2);
  const cx = clamp(at?.x ?? comp.stage.width / 2, width, comp.stage.width);
  const cy = clamp(at?.y ?? comp.stage.height / 2, height, comp.stage.height);
  const id = uniqueId(project, `${comp.composition_id}-${assetId}`);
  const node: Node = {
    node_id: id,
    name: assetId.replace(/[-_]+/g, " "),
    type: "image",
    transform: { x: Math.round(cx - width / 2), y: Math.round(cy - height / 2), width, height, rotation: 0, opacity: 1 },
    asset_id: assetId,
    fit: "contain",
    provenance: authored,
  };
  const timing = newTiming(comp, tick);
  if (timing) node.timing = timing;
  return { ops: [{ op: "add_node", composition_id: comp.composition_id, node }], id };
}

export function duplicateNode(project: Project, nodeId: string): { ops: PatchOp[]; id: string } | undefined {
  const loc = findNode(project, nodeId);
  if (!loc) return undefined;
  const id = uniqueId(project, `${nodeId}-copy`);
  const copy = JSON.parse(JSON.stringify(loc.node)) as Node;
  copy.node_id = id;
  copy.name = `${loc.node.name} copy`;
  if (isVisualNode(copy)) copy.transform = { ...copy.transform, x: copy.transform.x + 24, y: copy.transform.y + 24 };
  delete copy.component_id;
  copy.provenance = authored;
  return { ops: [{ op: "add_node", composition_id: loc.composition.composition_id, node: copy, index: loc.nodeIndex + 1 }], id };
}

/**
 * Puts photos and clips in a circle frame: the box becomes a square around its centre (so the circle is round),
 * the picture fills it (cover), and a thin border in the brand's paper colour (or white) goes around it.
 * Layers that already have a frame keep their border, shadow, zoom and pan.
 */
export function circleFrameOps(project: Project, comp: Composition, nodeIds: string[]): PatchOp[] {
  const ops: PatchOp[] = [];
  const border = { paint: firstColor(project, ["brand.paper"], "#ffffff"), width: Math.max(2, Math.round(comp.stage.width / 180)) };
  for (const node of comp.nodes) {
    if (!nodeIds.includes(node.node_id) || node.locked || (node.type !== "image" && node.type !== "video")) continue;
    const t = node.transform;
    const side = Math.round(Math.min(t.width, t.height));
    const transform = { ...t, x: Math.round(t.x + (t.width - side) / 2), y: Math.round(t.y + (t.height - side) / 2), width: side, height: side };
    const base: MediaFrame = node.frame ?? { shape: "circle", border };
    const { radius: _radius, ...keep } = base;
    const frame: MediaFrame = { ...keep, shape: "circle" };
    ops.push({ op: "update_node", node_id: node.node_id, set: { transform, fit: "cover", frame } });
  }
  return ops;
}

export function deleteNode(project: Project, nodeId: string): PatchOp[] {
  return findNode(project, nodeId) ? [{ op: "remove_node", node_id: nodeId }] : [];
}

const MAX_KEYS = 200;

/**
 * Restricts an animation to the local range [from, to] and rebases it to 0,
 * so the visible motion is unchanged frame for frame. Whole segments keep
 * their keys and easing. A segment that the cut passes through cannot be
 * expressed with the same easing over a shorter span, so it is sampled at
 * every frame with linear keys (coarser if that would exceed the key limit).
 */
function cutAnimation(animation: Animation, from: number, to: number, tpf: number): Animation {
  const keys = animation.keys;
  const out = new Map<number, { at: number; value: number; easing: Animation["keys"][number]["easing"] }>();
  const put = (at: number, easing: Animation["keys"][number]["easing"]) => out.set(at, { at: at - from, value: sampleAnimation(animation, at), easing });
  const segmentOf = (t: number) => keys.findIndex((k, i) => i < keys.length - 1 && k.at < t && t < keys[i + 1]!.at);
  const partial = new Set([segmentOf(from), segmentOf(to)].filter((i) => i >= 0));

  put(from, "linear");
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    if (k.at > from && k.at < to) out.set(k.at, { at: k.at - from, value: k.value, easing: partial.has(i) ? "linear" : k.easing });
  }
  for (const i of partial) {
    const a = Math.max(from, keys[i]!.at);
    const b = Math.min(to, keys[i + 1]!.at);
    // Up to half the key budget per cut segment: one key per frame for normal fades.
    const step = Math.max(tpf, Math.ceil((b - a) / tpf / (MAX_KEYS / 2 - 2)) * tpf);
    for (let t = a + step; t < b; t += step) if (!out.has(t)) put(t, "linear");
  }
  put(to, "linear");

  // Easing of the first key: if `from` sits on an original key, keep that key's easing.
  const exact = keys.find((k) => k.at === from);
  const first = out.get(from)!;
  if (exact) first.easing = exact.easing;
  else if (segmentOf(from) < 0) first.easing = (keys.find((k) => k.at > from) ? "linear" : "hold") as typeof first.easing;

  const sorted = [...out.values()].sort((x, y) => x.at - y.at);
  return { property: animation.property, keys: sorted.length > MAX_KEYS ? [sorted[0]!, sorted[sorted.length - 1]!] : sorted };
}

/** Splits a video layer at the playhead into two layers. */
export function splitNode(project: Project, nodeId: string, tick: number): { ops: PatchOp[]; id: string } | undefined {
  const loc = findNode(project, nodeId);
  if (!loc || loc.composition.kind !== "video") return undefined;
  const comp = loc.composition;
  const node = loc.node;
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  const at = Math.round(tick / ticksPerFrame(comp.fps)) * ticksPerFrame(comp.fps);
  if (at <= start || at >= start + duration) return undefined;
  const firstLen = at - start;
  const secondLen = start + duration - at;
  const id = uniqueId(project, `${nodeId}-b`);
  const second = JSON.parse(JSON.stringify(node)) as Node;
  second.node_id = id;
  second.name = `${node.name} (2)`;
  second.timing = { start: at, duration: secondLen };
  delete second.component_id;
  const tpf = ticksPerFrame(comp.fps);
  // The second half of a media clip continues where the first half stops in the source file.
  if (isMediaNode(second) && isMediaNode(node)) {
    second.source_start = node.source_start + firstLen;
    if (second.type === "audio" && node.type === "audio") {
      // Fade in stays on the first half, fade out moves to the second half.
      second.fade_in = 0;
      second.fade_out = Math.min(node.fade_out, secondLen);
    }
  }
  const ops: PatchOp[] = [];
  if (node.type === "audio") {
    ops.push({ op: "update_node", node_id: nodeId, set: { timing: { start, duration: firstLen }, fade_in: Math.min(node.fade_in, firstLen), fade_out: 0 } });
  } else {
    if (node.animations?.length && isVisualNode(second)) second.animations = node.animations.map((a) => cutAnimation(a, firstLen, duration, tpf));
    ops.push(
      { op: "update_node", node_id: nodeId, set: { timing: { start, duration: firstLen } } },
      { op: "set_animations", node_id: nodeId, animations: (node.animations ?? []).map((a) => cutAnimation(a, 0, firstLen, tpf)) },
    );
  }
  ops.push({ op: "add_node", composition_id: comp.composition_id, node: second, index: loc.nodeIndex + 1 });
  return { id, ops };
}

/**
 * Deletes the part of a clip before ("left", CapCut's Q) or after ("right",
 * W) the playhead, keeping the clip's id. Media clips keep playing the same
 * source frames; animations keep their on-screen motion.
 */
export function trimToPlayhead(project: Project, nodeId: string, tick: number, side: "left" | "right"): PatchOp[] | undefined {
  const loc = findNode(project, nodeId);
  if (!loc || loc.composition.kind !== "video" || loc.node.locked) return undefined;
  const comp = loc.composition;
  const node = loc.node;
  const tpf = ticksPerFrame(comp.fps);
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  const at = Math.round(tick / tpf) * tpf;
  if (at <= start || at >= start + duration) return undefined;
  const cut = at - start;
  if (side === "right") {
    const fades = node.type === "audio" ? { fade_in: Math.min(node.fade_in, cut), fade_out: Math.min(node.fade_out, cut - Math.min(node.fade_in, cut)) } : {};
    const ops: PatchOp[] = [{ op: "update_node", node_id: nodeId, set: { timing: { start, duration: cut }, ...fades } }];
    if (isVisualNode(node) && node.animations?.length) ops.push({ op: "set_animations", node_id: nodeId, animations: node.animations.map((a) => cutAnimation(a, 0, cut, tpf)) });
    return ops;
  }
  const rest = duration - cut;
  const set: Extract<PatchOp, { op: "update_node" }>["set"] = { timing: { start: at, duration: rest } };
  if (isMediaNode(node)) set.source_start = node.source_start + cut;
  if (node.type === "audio") {
    set.fade_in = Math.min(node.fade_in, rest);
    set.fade_out = Math.min(node.fade_out, rest - set.fade_in);
  }
  const ops: PatchOp[] = [{ op: "update_node", node_id: nodeId, set }];
  if (isVisualNode(node) && node.animations?.length) ops.push({ op: "set_animations", node_id: nodeId, animations: node.animations.map((a) => cutAnimation(a, cut, duration, tpf)) });
  return ops;
}

/**
 * Pastes a copied layer into a composition: a new id, at the playhead in
 * video compositions, offset a little if it is pasted where it came from.
 */
export function pasteNode(project: Project, comp: Composition, copied: Node, tick: number): { ops: PatchOp[]; id: string } {
  const node = JSON.parse(JSON.stringify(copied)) as Node;
  const id = uniqueId(project, `${copied.node_id}-copy`);
  node.node_id = id;
  node.name = `${copied.name} copy`;
  delete node.component_id;
  node.provenance = authored;
  if (comp.kind === "video") {
    const tpf = ticksPerFrame(comp.fps);
    const length = Math.min(node.timing?.duration ?? comp.duration, comp.duration);
    const start = Math.max(0, Math.min(Math.round(tick / tpf) * tpf, comp.duration - length));
    node.timing = { start, duration: Math.max(tpf, Math.floor(length / tpf) * tpf) };
  } else {
    if (node.type === "video" || node.type === "audio") throw new Error("Video and audio can only be pasted into video compositions.");
    delete node.timing;
    if (isVisualNode(node)) delete node.animations;
  }
  if (isVisualNode(node) && comp.nodes.some((n) => n.node_id === copied.node_id)) node.transform = { ...node.transform, x: node.transform.x + 24, y: node.transform.y + 24 };
  return { ops: [{ op: "add_node", composition_id: comp.composition_id, node }], id };
}

/** Largest timing a media clip may have: it cannot play past the end of its source file or the composition. */
export function mediaMaxDuration(project: Project, comp: Composition, node: Node, start: number): number {
  const limit = comp.kind === "video" ? comp.duration - start : Infinity;
  if (!isMediaNode(node)) return limit;
  const source = project.assets[node.asset_id]?.duration;
  return source === undefined ? limit : Math.min(limit, source - node.source_start);
}

/** Adds a video clip that fills the stage, from the playhead, as long as the source allows. */
export function addVideo(project: Project, comp: Composition, assetId: string, tick: number): { ops: PatchOp[]; id: string } {
  const asset = project.assets[assetId];
  if (!asset || asset.kind !== "video") throw new Error(`"${assetId}" is not a video`);
  if (comp.kind !== "video") throw new Error("Video clips can only be added to video compositions.");
  const id = uniqueId(project, `${comp.composition_id}-${assetId}`);
  const node: VideoNode = {
    node_id: id,
    name: assetId.replace(/[-_]+/g, " "),
    type: "video",
    transform: { x: 0, y: 0, width: comp.stage.width, height: comp.stage.height, rotation: 0, opacity: 1 },
    asset_id: assetId,
    source_start: 0,
    volume: 1,
    fit: "cover",
    provenance: authored,
  };
  node.timing = mediaTiming(comp, tick, asset.duration);
  // A full-stage clip goes under the existing layers.
  return { ops: [{ op: "add_node", composition_id: comp.composition_id, node, index: 0 }], id };
}

/** Adds an audio clip (music, sound effect or voice) from the playhead. */
export function addAudio(project: Project, comp: Composition, assetId: string, tick: number, role?: AudioRole): { ops: PatchOp[]; id: string } {
  const asset = project.assets[assetId];
  if (!asset || asset.kind !== "audio") throw new Error(`"${assetId}" is not an audio file`);
  if (comp.kind !== "video") throw new Error("Audio can only be added to video compositions.");
  const id = uniqueId(project, `${comp.composition_id}-${assetId}`);
  const timing = mediaTiming(comp, tick, asset.duration);
  const guessed: AudioRole = role ?? (/music|bed|song|track/i.test(assetId) ? "music" : /\b(voice|vo|voiceover|narration|narrator)\b/i.test(assetId) ? "voice" : timing.duration <= secondsToTicks(3) ? "sfx" : "music");
  const fade = guessed === "music" ? Math.min(secondsToTicks(0.5), Math.floor(timing.duration / 4)) : 0;
  const node: AudioNode = {
    node_id: id,
    name: assetId.replace(/[-_]+/g, " "),
    type: "audio",
    timing,
    asset_id: assetId,
    source_start: 0,
    volume: guessed === "music" ? 0.7 : 1,
    role: guessed,
    fade_in: fade,
    fade_out: fade,
    provenance: authored,
  };
  return { ops: [{ op: "add_node", composition_id: comp.composition_id, node }], id };
}

function mediaTiming(comp: Composition & { kind: "video" }, tick: number, sourceTicks: number | undefined) {
  const tpf = ticksPerFrame(comp.fps);
  const start = Math.min(Math.floor(tick / tpf) * tpf, comp.duration - tpf);
  let duration = comp.duration - start;
  if (sourceTicks !== undefined) duration = Math.min(duration, sourceTicks);
  duration = Math.max(tpf, duration - (duration % tpf));
  return { start, duration };
}

export type AnimationPreset = "fade-in" | "fade-out" | "slide-up" | "pop" | "none";

export function animationPreset(comp: Composition, node: Node, preset: AnimationPreset): PatchOp[] {
  if (comp.kind !== "video" || !isVisualNode(node)) return [];
  const tpf = ticksPerFrame(comp.fps);
  const duration = node.timing?.duration ?? comp.duration;
  const len = Math.min(Math.round(secondsToTicks(0.5) / tpf) * tpf, duration);
  const others = (node.animations ?? []).filter((a) => {
    if (preset === "none") return false;
    if (preset === "fade-in" || preset === "fade-out") return a.property !== "opacity";
    if (preset === "slide-up") return a.property !== "y" && a.property !== "opacity";
    return a.property !== "scale" && a.property !== "opacity";
  });
  const extra: Animation[] = [];
  if (preset === "fade-in") extra.push({ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: len, value: 1, easing: "linear" }] });
  if (preset === "fade-out" && duration - len < duration) {
    extra.push({ property: "opacity", keys: [{ at: duration - len, value: 1, easing: "ease-in" }, { at: duration, value: 0, easing: "linear" }] });
  }
  if (preset === "slide-up") {
    extra.push({ property: "y", keys: [{ at: 0, value: node.transform.y + Math.round(comp.stage.height * 0.05), easing: "ease-out" }, { at: len, value: node.transform.y, easing: "linear" }] });
    extra.push({ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: len, value: 1, easing: "linear" }] });
  }
  if (preset === "pop") {
    extra.push({ property: "scale", keys: [{ at: 0, value: 0.6, easing: "ease-out" }, { at: len, value: 1, easing: "linear" }] });
    extra.push({ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: Math.max(tpf, Math.round(len / 2 / tpf) * tpf), value: 1, easing: "linear" }] });
  }
  return [{ op: "set_animations", node_id: node.node_id, animations: [...others, ...extra].filter((a) => a.keys.length >= 2) }];
}

export interface FormatPreset {
  label: string;
  width: number;
  height: number;
}

export const FORMAT_PRESETS: FormatPreset[] = [
  { label: "Story / Reel 9:16", width: 1080, height: 1920 },
  { label: "Portrait 4:5", width: 1080, height: 1350 },
  { label: "Square 1:1", width: 1080, height: 1080 },
  { label: "Landscape 16:9", width: 1920, height: 1080 },
];

export function addComposition(project: Project, kind: "image" | "video", preset: FormatPreset): { ops: PatchOp[]; id: string } {
  const id = uniqueId(project, `${kind === "video" ? "video" : "still"}-${preset.width}x${preset.height}`);
  const background = project.tokens["brand.paper"]?.type === "color" ? { token: "brand.paper" } : "#ffffff";
  const base = { composition_id: id, name: `${preset.label.split(" ")[0]} ${kind === "video" ? "video" : "still"}`, stage: { width: preset.width, height: preset.height, background }, nodes: [] };
  const composition: Composition =
    kind === "video" ? { ...base, kind: "video", fps: { num: 30, den: 1 }, duration: secondsToTicks(6) } : { ...base, kind: "image" };
  return { ops: [{ op: "add_composition", composition }], id };
}
