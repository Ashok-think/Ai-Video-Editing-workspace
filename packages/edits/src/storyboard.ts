/**
 * Storyboard generator: turns structured copy (a title, a few key points and
 * a call to action) into a complete, fully editable video composition that
 * uses the project's brand kit.
 *
 * The split of work is deliberate. An AI agent decides WHAT to say (the copy,
 * the order, the pacing); this function decides HOW it is built, so every
 * generated video is native and editable: real text layers bound to brand
 * fonts and colours, shapes, frame-aligned timing and keyframe animations
 * that show up as clips on the timeline. Nothing is rendered to pixels.
 */
import { secondsToTicks, ticksPerFrame, type Animation, type Composition, type Node, type PatchOp, type Project, type TextNode } from "@layerstage/core";
import { STYLES, motionKeys, styleById, type StyleId } from "./creator.ts";
import { FORMAT_PRESETS, uniqueId } from "./operations.ts";

export interface StoryboardInput {
  /** Composition name shown in the editor. */
  name?: string;
  title: string;
  points?: string[];
  cta?: string;
  /** "9:16", "4:5", "1:1" or "16:9". Default 9:16. */
  format?: "9:16" | "4:5" | "1:1" | "16:9";
  /** Total length in seconds. Default: about 2 s per scene, 4 to 30 s. */
  seconds?: number;
  /** Bind the title to the shared "headline" copy so it stays in sync with other compositions. */
  link_headline?: boolean;
  /**
   * Music bed: an audio asset id, or false for none. By default the first
   * audio asset whose id mentions music is used, if the project has one.
   */
  music?: string | false;
  /** Look for the title and points: bold captions, neon, explainer, minimal, retro, news or highlight. */
  style?: StyleId;
}

export interface StoryboardResult {
  ops: PatchOp[];
  composition_id: string;
  scenes: { label: string; start_seconds: number; end_seconds: number; node_ids: string[] }[];
}

const FORMAT_INDEX: Record<NonNullable<StoryboardInput["format"]>, number> = { "9:16": 0, "4:5": 1, "1:1": 2, "16:9": 3 };

function color(project: Project, names: string[], fallback: string) {
  for (const n of names) if (project.tokens[n]?.type === "color") return { token: n };
  return fallback;
}

function font(project: Project, names: string[]): TextNode["style"]["font"] {
  for (const n of names) if (project.tokens[n]?.type === "font") return { token: n };
  const any = Object.entries(project.tokens).find(([, t]) => t.type === "font");
  if (any) return { token: any[0] };
  const asset = Object.entries(project.assets).find(([, a]) => a.kind === "font");
  if (!asset) throw new Error("The project has no font. Import a font first.");
  return { asset_id: asset[0] };
}

const clean = (s: string, max = 160) => s.replace(/\s+/g, " ").trim().slice(0, max);

/** Builds the patch that adds the storyboard as a new video composition. */
export function buildStoryboard(project: Project, input: StoryboardInput): StoryboardResult {
  const title = clean(input.title, 120);
  if (!title) throw new Error("A storyboard needs a title");
  const points = (input.points ?? []).map((p) => clean(p)).filter(Boolean).slice(0, 5);
  const cta = input.cta ? clean(input.cta, 40) : undefined;
  const preset = FORMAT_PRESETS[FORMAT_INDEX[input.format ?? "9:16"]]!;
  const W = preset.width;
  const H = preset.height;
  const fps = { num: 30, den: 1 };
  const tpf = ticksPerFrame(fps);
  const frames = (s: number) => Math.max(1, Math.round((s * 30)));
  const sceneCount = 1 + points.length + (cta ? 1 : 0);
  const totalSeconds = Math.min(30, Math.max(4, input.seconds ?? sceneCount * 2.2));
  const totalFrames = frames(totalSeconds);
  const duration = totalFrames * tpf;
  const s = (sec: number) => frames(sec) * tpf;
  const u = W / 1080; // scale factor for sizes
  const landscape = W > H;

  const compId = uniqueId(project, `story-${title.split(" ").slice(0, 3).join("-")}`);
  const taken = new Set([compId, ...project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)])]);
  const id = (base: string) => {
    let candidate = `${compId}-${base}`.slice(0, 60);
    for (let i = 2; taken.has(candidate); i++) candidate = `${compId}-${base}-${i}`.slice(0, 64);
    taken.add(candidate);
    return candidate;
  };

  const authored = { source: "agent" as const, tool: "storyboard_create" };
  const fadeUp = (len: number, dy: number, y: number): Animation[] => [
    { property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: len, value: 1, easing: "linear" }] },
    { property: "y", keys: [{ at: 0, value: y + dy, easing: "ease-out" }, { at: len, value: y, easing: "linear" }] },
  ];
  const nodes: Node[] = [];
  const scenes: StoryboardResult["scenes"] = [];

  // Scene timing: equal shares, frame aligned, the last scene runs to the end.
  const boundaries: number[] = [];
  for (let i = 0; i <= sceneCount; i++) boundaries.push(i === sceneCount ? duration : Math.round((duration * i) / sceneCount / tpf) * tpf);

  // Background accent that slides in once and stays.
  const accentH = Math.round(H * (landscape ? 0.18 : 0.12));
  nodes.push({
    node_id: id("accent"),
    name: "Accent bar",
    type: "rect",
    transform: { x: 0, y: H - accentH, width: W, height: accentH, rotation: 0, opacity: 1 },
    fill: color(project, ["brand.primary"], "#8b7bff"),
    radius: 0,
    animations: [{ property: "y", keys: [{ at: 0, value: H, easing: "ease-out" }, { at: s(0.6), value: H - accentH, easing: "linear" }] }],
    provenance: authored,
  });

  const margin = Math.round(80 * u);
  const textW = W - margin * 2;
  const heading = font(project, ["font.heading"]);
  const body = font(project, ["font.body", "font.heading"]);
  const ink = color(project, ["brand.paper", "brand.ink"], "#ffffff");

  // Scene 1: title.
  const t0 = boundaries[0]!;
  const t1 = boundaries[1]!;
  const titleSize = Math.round((title.length > 40 ? 120 : 160) * u * (landscape ? 0.8 : 1));
  const titleH = Math.round(titleSize * 3.2);
  const titleY = Math.round((H - titleH) / 2 - H * 0.04);
  const bindHeadline = input.link_headline && project.variables.headline;
  const titleId = id("title");
  nodes.push({
    node_id: titleId,
    name: "Title",
    type: "text",
    transform: { x: margin, y: titleY, width: textW, height: titleH, rotation: 0, opacity: 1 },
    timing: { start: t0, duration: t1 - t0 },
    text: bindHeadline ? { variable: "headline" } : { literal: title },
    style: { font: heading, size: titleSize, color: ink, align: "center", vertical_align: "middle", line_height: 0.95, letter_spacing: 0 },
    animations: fadeUp(Math.min(s(0.5), t1 - t0), Math.round(40 * u), titleY),
    provenance: authored,
  });
  scenes.push({ label: "Title", start_seconds: t0 / (tpf * 30), end_seconds: t1 / (tpf * 30), node_ids: [titleId] });

  // Scenes 2..n: one key point each, numbered.
  points.forEach((point, i) => {
    const start = boundaries[1 + i]!;
    const end = boundaries[2 + i]!;
    const size = Math.round((point.length > 60 ? 64 : 84) * u * (landscape ? 0.85 : 1));
    const h = Math.round(size * 4.2);
    const y = Math.round((H - h) / 2 - H * 0.03);
    const numberId = id(`point-${i + 1}-number`);
    const textId = id(`point-${i + 1}`);
    nodes.push({
      node_id: numberId,
      name: `Point ${i + 1} number`,
      type: "text",
      transform: { x: margin, y: y - Math.round(150 * u), width: textW, height: Math.round(140 * u), rotation: 0, opacity: 1 },
      timing: { start, duration: end - start },
      text: { literal: String(i + 1).padStart(2, "0") },
      style: { font: heading, size: Math.round(110 * u), color: color(project, ["brand.primary"], "#8b7bff"), align: "center", vertical_align: "bottom", line_height: 1, letter_spacing: 0 },
      animations: [{ property: "scale", keys: [{ at: 0, value: 0.7, easing: "ease-out" }, { at: Math.min(s(0.35), end - start), value: 1, easing: "linear" }] }],
      provenance: authored,
    });
    nodes.push({
      node_id: textId,
      name: `Point ${i + 1}`,
      type: "text",
      transform: { x: margin, y, width: textW, height: h, rotation: 0, opacity: 1 },
      timing: { start, duration: end - start },
      text: { literal: point },
      style: { font: body, size, color: ink, align: "center", vertical_align: "middle", line_height: 1.15, letter_spacing: 0 },
      animations: fadeUp(Math.min(s(0.4), end - start), Math.round(30 * u), y),
      provenance: authored,
    });
    scenes.push({ label: `Point ${i + 1}`, start_seconds: start / (tpf * 30), end_seconds: end / (tpf * 30), node_ids: [numberId, textId] });
  });

  // Last scene: call to action button.
  if (cta) {
    const start = boundaries[sceneCount - 1]!;
    const bw = Math.round(Math.min(W * 0.7, (cta.length * 34 + 160) * u));
    const bh = Math.round(140 * u);
    const bx = Math.round((W - bw) / 2);
    const by = Math.round(H / 2 - bh / 2);
    const bgId = id("cta-button");
    const labelId = id("cta");
    const pop: Animation[] = [{ property: "scale", keys: [{ at: 0, value: 0.6, easing: "ease-out" }, { at: Math.min(s(0.4), duration - start), value: 1, easing: "linear" }] }];
    nodes.push({
      node_id: bgId,
      name: "CTA button",
      type: "rect",
      transform: { x: bx, y: by, width: bw, height: bh, rotation: 0, opacity: 1 },
      timing: { start, duration: duration - start },
      fill: color(project, ["brand.primary"], "#8b7bff"),
      radius: Math.round(bh / 2),
      animations: pop,
      provenance: authored,
    });
    nodes.push({
      node_id: labelId,
      name: "CTA label",
      type: "text",
      transform: { x: bx, y: by, width: bw, height: bh, rotation: 0, opacity: 1 },
      timing: { start, duration: duration - start },
      text: project.variables.cta && cta === project.variables.cta.value ? { variable: "cta" } : { literal: cta },
      style: { font: heading, size: Math.round(64 * u), color: color(project, ["brand.ink"], "#111111"), align: "center", vertical_align: "middle", line_height: 1, letter_spacing: Math.round(u) },
      animations: pop,
      provenance: authored,
    });
    scenes.push({ label: "Call to action", start_seconds: start / (tpf * 30), end_seconds: duration / (tpf * 30), node_ids: [bgId, labelId] });
  }

  // Brand logo, if the project has one, stays on screen the whole time.
  const logo = Object.entries(project.assets).find(([aid, a]) => a.kind === "image" && /logo/i.test(aid));
  if (logo) {
    const [assetId, asset] = logo;
    const size = Math.round(150 * u);
    const ratio = (asset.width ?? 1) / (asset.height ?? 1);
    nodes.push({
      node_id: id("logo"),
      name: "Logo",
      type: "image",
      transform: { x: Math.round((W - size * ratio) / 2), y: Math.round(H * 0.07), width: Math.round(size * ratio), height: size, rotation: 0, opacity: 1 },
      asset_id: assetId,
      fit: "contain",
      animations: [{ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: s(0.5), value: 1, easing: "linear" }] }],
      provenance: authored,
    });
  }

  // Music bed under the whole video, faded in and out.
  const musicId =
    input.music === false
      ? undefined
      : input.music ?? Object.entries(project.assets).find(([aid, a]) => a.kind === "audio" && /music|bed|song/i.test(aid))?.[0];
  if (musicId) {
    const asset = project.assets[musicId];
    if (!asset || asset.kind !== "audio") throw new Error(`"${musicId}" is not an audio asset`);
    const length = Math.min(duration, asset.duration !== undefined ? Math.floor(asset.duration / tpf) * tpf : duration);
    if (length > 0) {
      nodes.push({
        node_id: id("music"),
        name: "Music",
        type: "audio",
        timing: { start: 0, duration: length },
        asset_id: musicId,
        source_start: 0,
        volume: 0.7,
        role: "music",
        fade_in: Math.min(s(0.5), Math.floor(length / 4 / tpf) * tpf),
        fade_out: Math.min(s(1.5), Math.floor(length / 3 / tpf) * tpf),
        provenance: authored,
      });
    }
  }

  // A creator style: its text effects and entrance on the title and the points.
  const style = input.style ? styleById(input.style) : undefined;
  if (input.style && !style) throw new Error(`Unknown style "${input.style}". Use one of: ${STYLES.map((x) => x.id).join(", ")}`);
  if (style) {
    for (const n of nodes) {
      if (n.type !== "text" || !(n.name === "Title" || /^Point \d+$/.test(n.name))) continue;
      const e = style.effects(project, n.style.size);
      n.style = { ...n.style, ...e };
      const len = n.timing?.duration ?? duration;
      const anim = motionKeys(style.entrance, n.transform, len, fps, { width: W, height: H }).filter((a) => a.keys.length >= 2);
      if (anim.length) n.animations = anim;
    }
  }

  const composition: Composition = {
    composition_id: compId,
    name: input.name ? clean(input.name, 80) : `${clean(title, 28)} · video`,
    kind: "video",
    fps,
    duration,
    stage: { width: W, height: H, background: color(project, ["brand.ink"], "#111111") },
    nodes,
  };
  return { ops: [{ op: "add_composition", composition }], composition_id: compId, scenes };
}
