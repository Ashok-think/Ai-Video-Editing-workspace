/**
 * Directed video: an agent writes a shot list (scenes, each with layers,
 * motion and a transition into it) and this module builds it as one video
 * composition of ordinary, editable layers.
 *
 * The agent decides WHAT is on screen and HOW it moves, in plain terms:
 * boxes in percent of the frame, roles (title, kicker, stat...), CapCut In /
 * Out / Loop presets, transitions and sound cues. This module does the exact
 * work models get wrong: frame-aligned timing, keyframes, staggered starts,
 * text that fits its box, layer order, transition overlays, music and fades.
 * Every layer keeps its In/Out/Loop choice in `node.motion`, so the editor's
 * Animation tab shows it and the person can change it.
 */
import { secondsToTicks, ticksPerFrame, type Composition, type FontRef, type Motion, type Node, type Paint, type PatchOp, type Project, type TextNode } from "@layerstage/core";
import { STYLES, styleById, type StyleId } from "./creator.ts";
import { lookAdjust, lookById } from "./looks.ts";
import { IN_PRESETS, LOOP_PRESETS, OUT_PRESETS, motionAnimations } from "./motion.ts";
import { FORMAT_PRESETS } from "./operations.ts";

export const TEXT_ROLES = ["title", "kicker", "subtitle", "body", "stat", "caption", "cta", "label", "quote"] as const;
export const SHAPES = ["panel", "bar", "line", "circle", "frame", "block", "glow"] as const;
export const TRANSITIONS = ["cut", "fade", "flash", "dip", "whip", "zoom", "slide-up"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];
export type ShapeKind = (typeof SHAPES)[number];
export type Transition = (typeof TRANSITIONS)[number];

export interface DirectedLayer {
  type: "text" | "shape" | "image" | "video";
  /** Text layers: the words. Keep them short; a video frame is read in a second or two. */
  text?: string;
  role?: TextRole;
  shape?: ShapeKind;
  asset_id?: string;
  /** [x, y, width, height] in percent of the frame. Defaults depend on the role or shape. */
  box?: [number, number, number, number];
  /** A library font name ("Bebas Neue"), a font token or a font asset id; resolved before building. */
  font?: string;
  /** Text size in pixels of the frame. Shrunk if the text would not fit its box. */
  size?: number;
  /** Text colour or shape fill: #rrggbb or a colour token name. */
  color?: string;
  opacity?: number;
  align?: "left" | "center" | "right";
  style?: StyleId;
  text_case?: "upper" | "lower";
  letter_spacing?: number;
  /** Corner radius of a shape in pixels; outline width for a frame. */
  radius?: number;
  enter?: string;
  enter_seconds?: number;
  /** Seconds after the scene starts that this layer appears. Default: staggered by layer order. */
  at?: number;
  exit?: string;
  exit_seconds?: number;
  loop?: string;
  loop_seconds?: number;
  /** "end" keeps the layer on screen until the end of the video (a logo, a frame); a number keeps it over that many following scenes. */
  until?: "scene" | "end" | number;
}

export interface DirectedScene {
  seconds: number;
  /** Frame colour behind everything in this scene: #rrggbb or a colour token. */
  background?: string;
  /** Full-frame footage or picture behind the layers, with a camera move. */
  media?: { asset_id: string; move?: "push-in" | "pull-out" | "drift" | "none"; source_start?: number; dim?: number };
  /** How this scene arrives from the one before it. */
  transition?: Transition;
  layers: DirectedLayer[];
  sfx?: { sound: string; at?: number; volume?: number }[];
}

export interface DirectedVideoInput {
  name?: string;
  format?: "9:16" | "4:5" | "1:1" | "16:9";
  scenes: DirectedScene[];
  /** Audio asset id, or false for none. Default: the project's music asset, if any. */
  music?: string | false;
  music_volume?: number;
  /** Filter for the whole video (cinematic, moody, ...). */
  look?: string;
  letterbox?: boolean;
  /** Fade from black at the start and to black at the end. Default true. */
  fade?: boolean;
  /** Add whooshes and hits for every whip/zoom transition and big entrance. Default false: sound effects go only where a scene asks for one (scene.sfx), each for a reason. */
  auto_sfx?: boolean;
}

/** What the caller resolved first: fonts by the names used, and sound effect assets. */
export interface DirectedResources {
  fonts: Record<string, FontRef>;
  sounds: Record<string, string>;
  /** Measures a line with a font, size and letter spacing, so text is fitted with the real font. */
  measure?: (line: string, font: FontRef, size: number, letterSpacing: number) => number | undefined;
}

export interface DirectedVideoResult {
  ops: PatchOp[];
  composition_id: string;
  seconds: number;
  scenes: { scene: number; start_seconds: number; end_seconds: number; node_ids: string[] }[];
  notes: string[];
  /** Sound effect ids the video uses (available or not). */
  sounds_wanted: string[];
}

/** Sounds the builder may add by itself. */
export const AUTO_SOUNDS = ["impact", "pop", "click", "riser"] as const;

const IN_IDS = new Set(IN_PRESETS.map((p) => p.id));
const OUT_IDS = new Set(OUT_PRESETS.map((p) => p.id));
const LOOP_IDS = new Set(LOOP_PRESETS.map((p) => p.id));

/** Default box per text role, in percent: [x, y, w, h]. Portrait and landscape differ. */
function roleBox(role: TextRole, landscape: boolean): [number, number, number, number] {
  const p: Record<TextRole, [number, number, number, number]> = landscape
    ? { kicker: [8, 24, 84, 7], title: [8, 32, 84, 26], subtitle: [8, 60, 84, 10], body: [8, 58, 84, 22], stat: [8, 20, 84, 40], caption: [10, 78, 80, 12], cta: [25, 66, 50, 12], label: [5, 6, 50, 6], quote: [10, 26, 80, 44] }
    : { kicker: [8, 30, 84, 4], title: [8, 35, 84, 20], subtitle: [8, 57, 84, 9], body: [8, 57, 84, 16], stat: [8, 28, 84, 22], caption: [8, 74, 84, 9], cta: [15, 70, 70, 7], label: [6, 5, 60, 3.5], quote: [10, 30, 80, 34] };
  return p[role];
}

function shapeBox(shape: ShapeKind, landscape: boolean): [number, number, number, number] {
  switch (shape) {
    case "panel":
      return landscape ? [6, 14, 88, 72] : [6, 24, 88, 52];
    case "bar":
      return landscape ? [8, 30, 10, 1.2] : [8, 33.5, 18, 0.7];
    case "line":
      return landscape ? [8, 62, 84, 0.4] : [8, 63, 84, 0.25];
    case "circle":
      return landscape ? [35, 20, 30, 60] : [20, 30, 60, 34];
    case "frame":
      return [4, 4, 92, 92];
    case "block":
      return landscape ? [0, 0, 45, 100] : [0, 0, 100, 40];
    case "glow":
      return landscape ? [25, 10, 50, 80] : [5, 28, 90, 44];
  }
}

const ROLE_SIZE: Record<TextRole, number> = { title: 140, kicker: 40, subtitle: 54, body: 46, stat: 260, caption: 52, cta: 60, label: 34, quote: 80 };
const ROLE_LINE: Record<TextRole, number> = { title: 1.0, kicker: 1.2, subtitle: 1.2, body: 1.3, stat: 0.95, caption: 1.15, cta: 1.1, label: 1.2, quote: 1.15 };

/** Entrances by role, varied by scene so two scenes never open the same way. */
const ROLE_ENTER: Record<TextRole, string[]> = {
  title: ["rise", "zoom-out", "slide-right", "pop", "drop", "slide-up"],
  kicker: ["fade", "slide-right", "slide-down"],
  subtitle: ["slide-up", "fade", "slide-left"],
  body: ["fade", "slide-up"],
  stat: ["zoom-in", "bounce", "pop"],
  caption: ["pop", "slide-up"],
  cta: ["pop", "bounce"],
  label: ["fade", "typewriter"],
  quote: ["typewriter", "fade"],
};
const ROLE_IN_SECONDS: Record<TextRole, number> = { title: 0.65, kicker: 0.4, subtitle: 0.45, body: 0.5, stat: 0.55, caption: 0.3, cta: 0.45, label: 0.4, quote: 1.4 };

/** Rough width of a line of text: good enough to fit text before a real render checks it. */
function estimateWidth(text: string, size: number, letterSpacing: number, upper: boolean): number {
  let w = 0;
  for (const ch of text) {
    const c = upper ? ch.toUpperCase() : ch;
    const k = c === " " ? 0.28 : /[ilI.,:;'!|]/.test(c) ? 0.3 : /[MWmw@%]/.test(c) ? 0.9 : /[A-Z0-9]/.test(c) ? 0.66 : 0.54;
    w += k * size + letterSpacing;
  }
  return w;
}

/** Width of one line of text in pixels, with the font, size and letter spacing it is drawn with. */
export type MeasureText = (line: string, size: number) => number;

function wrap(text: string, size: number, width: number, measure: MeasureText): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/ +/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next, size) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * The largest size up to `size` at which the text fits the box (never below
 * 35% of it). `measure` should use the real font; without one, a rough
 * estimate is used.
 */
export function fitTextSize(text: string, size: number, box: { width: number; height: number }, lineHeight: number, letterSpacing = 0, upper = false, measure?: MeasureText): number {
  const m: MeasureText = measure ?? ((line, s) => estimateWidth(line, s, letterSpacing, upper));
  const shown = upper ? text.toLocaleUpperCase() : text;
  let s = size;
  for (let i = 0; i < 40 && s > size * 0.35; i++) {
    const lines = wrap(shown, s, box.width * 0.97, m);
    const widest = Math.max(...lines.map((l) => m(l, s)));
    if (widest <= box.width * 0.97 && lines.length * s * lineHeight <= box.height * 0.98) return Math.floor(s);
    s *= 0.95;
  }
  return Math.round(Math.max(s, size * 0.35));
}
export function buildDirectedVideo(project: Project, input: DirectedVideoInput, res: DirectedResources): DirectedVideoResult {
  if (!input.scenes?.length) throw new Error("A directed video needs at least one scene");
  if (input.scenes.length > 24) throw new Error("At most 24 scenes");
  const preset = FORMAT_PRESETS[{ "9:16": 0, "4:5": 1, "1:1": 2, "16:9": 3 }[input.format ?? "9:16"]]!;
  const W = preset.width;
  const H = preset.height;
  const landscape = W > H;
  const u = Math.min(W, H) / 1080;
  const fps = { num: 30, den: 1 };
  const tpf = ticksPerFrame(fps);
  const frame = (s: number) => Math.max(0, Math.round(secondsToTicks(s) / tpf) * tpf);
  const notes: string[] = [];

  // Scene boundaries, frame aligned.
  const starts: number[] = [0];
  for (const scene of input.scenes) {
    const len = frame(Math.min(20, Math.max(0.5, scene.seconds)));
    starts.push(starts.at(-1)! + Math.max(tpf * 6, len));
  }
  const duration = starts.at(-1)!;
  if (duration > secondsToTicks(180)) throw new Error("A directed video can be at most 3 minutes long");

  const taken = new Set<string>([...project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)]), ...Object.keys(project.assets)]);
  const fresh = (base: string) => {
    const clean = base.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").replace(/^([^a-z])/, "n-$1").slice(0, 56) || "layer";
    let id = clean;
    for (let i = 2; taken.has(id); i++) id = `${clean}-${i}`;
    taken.add(id);
    return id;
  };
  const compId = fresh(`directed-${(input.name ?? "video").split(/\s+/).slice(0, 3).join("-")}`);
  const provenance = { source: "agent" as const, tool: "video_build" };

  const paint = (value: string | undefined, fallbackTokens: string[], fallback: string): Paint => {
    if (value) {
      if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) return value.toLowerCase();
      if (/^#[0-9a-f]{3}$/i.test(value)) return `#${[...value.slice(1)].map((c) => c + c).join("")}`.toLowerCase();
      if (project.tokens[value]?.type === "color") return { token: value };
      notes.push(`Colour "${value}" is not #rrggbb or a colour token; used a brand colour instead.`);
    }
    for (const t of fallbackTokens) if (project.tokens[t]?.type === "color") return { token: t };
    return fallback;
  };
  const defaultFont = (heading: boolean): FontRef => {
    const names = heading ? ["font.heading", "font.display", "font.body"] : ["font.body", "font.heading"];
    for (const n of names) if (project.tokens[n]?.type === "font") return { token: n };
    const token = Object.entries(project.tokens).find(([, t]) => t.type === "font");
    if (token) return { token: token[0] };
    const asset = Object.entries(project.assets).find(([, a]) => a.kind === "font");
    if (asset) return { asset_id: asset[0] };
    const first = Object.values(res.fonts)[0];
    if (first) return first;
    throw new Error("The project has no font. Pass a library font name in a layer's font field (for example \"Montserrat ExtraBold\").");
  };
  const pct = (b: [number, number, number, number]) => ({ x: Math.round((b[0] / 100) * W), y: Math.round((b[1] / 100) * H), width: Math.max(2, Math.round((b[2] / 100) * W)), height: Math.max(2, Math.round((b[3] / 100) * H)) });

  const backgrounds: Node[] = [];
  const layers: Node[] = [];
  const overlays: Node[] = [];
  const audio: Node[] = [];
  const sceneInfo: DirectedVideoResult["scenes"] = [];
  const sfxCues: { sound: string; at: number; volume: number }[] = [];
  const autoSfx = input.auto_sfx === true;

  const motionFor = (node: Exclude<Node, { type: "audio" }>, motion: Motion, length: number) => {
    const anim = motionAnimations(node, motion, length, fps, { width: W, height: H });
    return anim.length ? { motion, animations: anim } : {};
  };

  input.scenes.forEach((scene, si) => {
    const sceneStart = starts[si]!;
    const sceneEnd = starts[si + 1]!;
    const sceneLen = sceneEnd - sceneStart;
    const next = input.scenes[si + 1];
    const into = si === 0 ? "cut" : (scene.transition ?? "fade");
    const outOf = next ? (next.transition ?? "fade") : "cut";
    const ids: string[] = [];

    // Background colour of the scene.
    const bg: Node = {
      node_id: fresh(`${compId}-s${si + 1}-bg`),
      name: `Scene ${si + 1} background`,
      type: "rect",
      transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 },
      timing: { start: sceneStart, duration: sceneLen },
      fill: paint(scene.background, ["brand.ink", "brand.dark", "brand.background"], "#0b0b10"),
      radius: 0,
      provenance,
    };
    backgrounds.push(bg);
    ids.push(bg.node_id);

    // Footage or a picture filling the frame, with a camera move.
    if (scene.media) {
      const asset = project.assets[scene.media.asset_id];
      if (!asset || (asset.kind !== "video" && asset.kind !== "image")) throw new Error(`Scene ${si + 1}: "${scene.media.asset_id}" is not a video or picture asset. Use asset ids from project_summary.`);
      const sourceStart = frame(scene.media.source_start ?? 0);
      let length = sceneLen;
      if (asset.kind === "video" && asset.duration) {
        const playable = Math.floor((asset.duration - sourceStart) / tpf) * tpf;
        if (playable < tpf) throw new Error(`Scene ${si + 1}: source_start is past the end of "${scene.media.asset_id}"`);
        if (playable < length) {
          length = playable;
          notes.push(`Scene ${si + 1}: "${scene.media.asset_id}" is shorter than the scene, so it ends early and the background shows after it.`);
        }
      }
      const base = {
        node_id: fresh(`${compId}-s${si + 1}-media`),
        name: `Scene ${si + 1} ${asset.kind === "video" ? "footage" : "picture"}`,
        transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 },
        timing: { start: sceneStart, duration: length },
        provenance,
      };
      const move = scene.media.move ?? "push-in";
      const motion: Motion = { ...(into === "fade" || into === "dip" ? { in: { preset: "fade", seconds: 0.4 } } : {}), ...(move !== "none" ? { loop: { preset: move, seconds: Math.max(0.5, length / secondsToTicks(1)) } } : {}) };
      const node: Node = asset.kind === "video" ? { ...base, type: "video", asset_id: scene.media.asset_id, fit: "cover", source_start: sourceStart, volume: 0 } : { ...base, type: "image", asset_id: scene.media.asset_id, fit: "cover" };
      Object.assign(node, motionFor(node as Exclude<Node, { type: "audio" }>, motion, length));
      backgrounds.push(node);
      ids.push(node.node_id);
      if (scene.media.dim && scene.media.dim > 0) {
        const dim: Node = { node_id: fresh(`${compId}-s${si + 1}-dim`), name: `Scene ${si + 1} dim`, type: "rect", transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: Math.min(0.9, scene.media.dim / 100) }, timing: { start: sceneStart, duration: length }, fill: "#000000", radius: 0, provenance };
        backgrounds.push(dim);
        ids.push(dim.node_id);
      }
    }

    // The scene's layers, staggered in the order given (most important first).
    let auto = 0;
    scene.layers.slice(0, 30).forEach((layer, li) => {
      const role: TextRole = layer.role && (TEXT_ROLES as readonly string[]).includes(layer.role) ? layer.role : "body";
      const shape: ShapeKind = layer.shape && (SHAPES as readonly string[]).includes(layer.shape) ? layer.shape : "panel";
      const delay = layer.at !== undefined ? Math.max(0, layer.at) : 0.15 + 0.12 * auto++;
      const start = Math.min(sceneEnd - tpf * 6, sceneStart + frame(delay));
      const end = layer.until === "end" ? duration : typeof layer.until === "number" ? starts[Math.min(input.scenes.length, si + 1 + Math.max(0, Math.floor(layer.until)))]! : sceneEnd;
      const length = Math.max(tpf * 6, end - start);
      const box = pct(layer.box ?? (layer.type === "text" ? roleBox(role, landscape) : layer.type === "shape" ? shapeBox(shape, landscape) : landscape ? [30, 20, 40, 60] : [10, 25, 80, 45]));
      if (layer.type === "shape" && shape === "circle" && !layer.box) box.height = box.width;
      const label = layer.type === "text" ? role : layer.type === "shape" ? shape : layer.type;

      // Motion: what the agent asked for, else a varied default for the role.
      // Layers arriving with a whip, zoom or slide come in the way the old ones left.
      const carried = into === "whip" ? "slide-left" : into === "zoom" ? "zoom-out" : into === "slide-up" ? "slide-up" : undefined;
      const enter = layer.enter && layer.enter !== "none" ? layer.enter : layer.enter === "none" ? undefined : carried && li < 3 ? carried : layer.type === "text" ? ROLE_ENTER[role][(si + li) % ROLE_ENTER[role].length]! : layer.type === "shape" ? (shape === "bar" || shape === "line" ? "slide-right" : shape === "glow" ? "zoom-in" : "fade") : "zoom-out";
      const lastOut = typeof layer.until === "number" && layer.until > 0 ? (input.scenes[si + 1 + Math.floor(layer.until)]?.transition ?? "cut") : outOf;
      const exitDefault = layer.until === "end" ? undefined : lastOut === "whip" ? "slide-left" : lastOut === "zoom" ? "zoom-in" : lastOut === "slide-up" ? "slide-up" : lastOut === "fade" ? "fade" : undefined;
      const exit = layer.exit && layer.exit !== "none" ? layer.exit : layer.exit === "none" ? undefined : exitDefault;
      const loop = layer.loop && layer.loop !== "none" ? layer.loop : undefined;
      for (const [slot, id, set] of [["enter", enter, IN_IDS], ["exit", exit, OUT_IDS], ["loop", loop, LOOP_IDS]] as const) {
        if (id && !set.has(id)) throw new Error(`Scene ${si + 1}, layer ${li + 1}: unknown ${slot} "${id}". Use one of: ${[...set].join(", ")}`);
      }
      const motion: Motion = {
        ...(enter ? { in: { preset: enter, seconds: layer.enter_seconds ?? (layer.type === "text" ? ROLE_IN_SECONDS[role] : 0.5) } } : {}),
        ...(exit ? { out: { preset: exit, seconds: layer.exit_seconds ?? (outOf === "whip" || outOf === "zoom" ? 0.22 : 0.3) } } : {}),
        ...(loop ? { loop: { preset: loop, seconds: layer.loop_seconds ?? (loop === "push-in" || loop === "pull-out" || loop === "drift" ? length / secondsToTicks(1) : 1.2) } } : {}),
      };
      const base = {
        node_id: fresh(`${compId}-s${si + 1}-${label}`),
        timing: { start, duration: length },
        provenance,
      };

      let node: Exclude<Node, { type: "audio" }>;
      if (layer.type === "text") {
        const text = (layer.text ?? "").replace(/\s+\n/g, "\n").trim().slice(0, 600);
        if (!text) throw new Error(`Scene ${si + 1}, layer ${li + 1}: a text layer needs text`);
        const upper = layer.text_case === "upper" || (layer.text_case === undefined && (role === "kicker" || role === "label"));
        const letterSpacing = Math.round((layer.letter_spacing ?? (role === "kicker" || role === "label" ? 6 : role === "title" || role === "stat" ? -1 : 0)) * u);
        const lineHeight = ROLE_LINE[role];
        const wanted = Math.round((layer.size ?? ROLE_SIZE[role] * u) * 1);
        const picked = layer.font ? res.fonts[layer.font] : undefined;
        if (layer.font && !picked) notes.push(`Font "${layer.font}" was not found; used the brand font.`);
        const heading = role === "title" || role === "stat" || role === "cta" || role === "kicker" || role === "quote";
        const font = picked ?? defaultFont(heading);
        const real = res.measure;
        const measure: MeasureText | undefined = real ? (line, s) => real(line, font, s, letterSpacing) ?? estimateWidth(line, s, letterSpacing, false) : undefined;
        const size = fitTextSize(text, wanted, box, lineHeight, letterSpacing, upper, measure);
        if (size < wanted * 0.8) notes.push(`Scene ${si + 1}: "${text.slice(0, 30)}" was made smaller (${wanted}px to ${size}px) to fit its box. Shorter words or a bigger box keep it large.`);
        const color = paint(layer.color, role === "kicker" || role === "label" || role === "stat" ? ["brand.primary", "brand.accent", "brand.paper"] : ["brand.paper", "brand.light", "brand.white"], "#ffffff");
        const textNode: TextNode = {
          ...base,
          name: `${role[0]!.toUpperCase()}${role.slice(1)}: ${text.replace(/\n/g, " ").slice(0, 40)}`,
          type: "text",
          transform: { ...box, rotation: 0, opacity: layer.opacity ?? 1 },
          text: { literal: text },
          style: {
            font,
            size,
            color,
            align: layer.align ?? (role === "label" ? "left" : "center"),
            vertical_align: role === "kicker" || role === "label" ? "bottom" : "middle",
            line_height: lineHeight,
            letter_spacing: letterSpacing,
            ...(upper ? { text_case: "upper" as const } : {}),
          },
        };
        if (layer.style) {
          const style = styleById(layer.style);
          if (!style) throw new Error(`Unknown style "${layer.style}". Styles: ${STYLES.map((s) => s.id).join(", ")}`);
          const e = style.effects(project, size);
          textNode.style = { ...textNode.style, color: layer.color ? color : e.color, ...(e.outline ? { outline: e.outline } : {}), ...(e.shadow ? { shadow: e.shadow } : {}), ...(e.box ? { box: e.box } : {}), ...(e.text_case && !layer.text_case ? { text_case: e.text_case } : {}) };
        }
        node = textNode;
      } else if (layer.type === "shape") {
        const fill = paint(layer.color, shape === "panel" || shape === "block" ? ["brand.surface", "brand.secondary", "brand.primary"] : ["brand.primary", "brand.accent"], shape === "panel" ? "#1a1a24" : "#8b7bff");
        const radius = shape === "circle" || shape === "glow" ? Math.round(Math.min(box.width, box.height) / 2) : shape === "frame" ? 0 : (layer.radius ?? (shape === "panel" ? Math.round(28 * u) : shape === "bar" || shape === "line" ? Math.round(box.height / 2) : 0));
        node = {
          ...base,
          name: `${shape[0]!.toUpperCase()}${shape.slice(1)}`,
          type: "rect",
          transform: { ...box, rotation: 0, opacity: layer.opacity ?? (shape === "panel" ? 0.92 : shape === "glow" ? 0.4 : 1) },
          // A frame is an outline: transparent inside, a stroke in the colour.
          fill: shape === "frame" ? "#00000000" : fill,
          radius,
          ...(shape === "frame" ? { stroke: { paint: fill, width: Math.max(2, layer.radius ?? Math.round(4 * u)) } } : {}),
          // A glow is a soft pool of light behind the content.
          ...(shape === "glow" ? { blur: Math.round(Math.min(box.width, box.height) * 0.22) } : {}),
        };
      } else {
        const asset = layer.asset_id ? project.assets[layer.asset_id] : undefined;
        if (!asset || asset.kind !== layer.type) throw new Error(`Scene ${si + 1}, layer ${li + 1}: "${layer.asset_id ?? ""}" is not a ${layer.type} asset. Use asset ids from project_summary.`);
        let len = length;
        if (asset.kind === "video" && asset.duration && asset.duration < len) len = Math.max(tpf, Math.floor(asset.duration / tpf) * tpf);
        node =
          layer.type === "video"
            ? { ...base, timing: { start, duration: len }, name: `Clip ${layer.asset_id}`, type: "video", transform: { ...box, rotation: 0, opacity: layer.opacity ?? 1 }, asset_id: layer.asset_id!, fit: "cover", source_start: 0, volume: 0 }
            : { ...base, name: `Picture ${layer.asset_id}`, type: "image", transform: { ...box, rotation: 0, opacity: layer.opacity ?? 1 }, asset_id: layer.asset_id!, fit: "contain" };
      }
      Object.assign(node, motionFor(node, motion, node.timing!.duration));
      layers.push(node);
      ids.push(node.node_id);
      // A big entrance gets a sound when the agent did not plan sounds for the scene.
      if (autoSfx && !scene.sfx?.length && layer.type === "text" && (role === "stat" || (role === "cta" && enter === "pop"))) sfxCues.push({ sound: role === "stat" ? "impact" : "pop", at: start / secondsToTicks(1) + 0.05, volume: role === "stat" ? 0.55 : 0.6 });
    });

    // Transition into this scene: overlays and sound.
    const boundary = sceneStart;
    if (si > 0) {
      const sec = boundary / secondsToTicks(1);
      if (into === "flash") {
        const len = frame(0.3);
        const s = Math.max(0, boundary - frame(0.05));
        overlays.push({ node_id: fresh(`${compId}-flash-${si + 1}`), name: `Flash into scene ${si + 1}`, type: "rect", transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 }, timing: { start: s, duration: len }, fill: "#ffffff", radius: 0, animations: [{ property: "opacity", keys: [{ at: 0, value: 0, easing: "linear" }, { at: tpf * 2, value: 0.95, easing: "ease-out" }, { at: len, value: 0, easing: "linear" }] }], provenance });
        if (autoSfx) sfxCues.push({ sound: "impact", at: sec - 0.02, volume: 0.5 });
      } else if (into === "dip") {
        const half = frame(0.25);
        overlays.push({ node_id: fresh(`${compId}-dip-${si + 1}`), name: `Dip to black into scene ${si + 1}`, type: "rect", transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 }, timing: { start: Math.max(0, boundary - half), duration: half * 2 }, fill: "#000000", radius: 0, animations: [{ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-in" }, { at: half, value: 1, easing: "ease-out" }, { at: half * 2, value: 0, easing: "linear" }] }], provenance });
      } else if ((into === "whip" || into === "zoom" || into === "slide-up") && autoSfx) {
        // A short accent on the cut itself (the person never wants whooshes).
        sfxCues.push({ sound: into === "whip" ? "pop" : "impact", at: sec, volume: into === "whip" ? 0.35 : 0.3 });
      }
    }
    for (const cue of scene.sfx ?? []) sfxCues.push({ sound: cue.sound, at: sceneStart / secondsToTicks(1) + (cue.at ?? 0), volume: cue.volume ?? 0.6 });
    sceneInfo.push({ scene: si + 1, start_seconds: sceneStart / secondsToTicks(1), end_seconds: sceneEnd / secondsToTicks(1), node_ids: ids });
  });

  if (input.fade !== false) {
    const black = "#000000";
    const fin = frame(Math.min(0.5, duration / secondsToTicks(1) / 8));
    const fout = frame(Math.min(0.8, duration / secondsToTicks(1) / 6));
    if (fin >= tpf * 2) overlays.push({ node_id: fresh(`${compId}-fade-in`), name: "Fade from black", type: "rect", fill: black, radius: 0, transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 }, timing: { start: 0, duration: fin }, animations: [{ property: "opacity", keys: [{ at: 0, value: 1, easing: "ease-in" }, { at: fin, value: 0, easing: "linear" }] }], provenance });
    if (fout >= tpf * 2) overlays.push({ node_id: fresh(`${compId}-fade-out`), name: "Fade to black", type: "rect", fill: black, radius: 0, transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 }, timing: { start: duration - fout, duration: fout }, animations: [{ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-in" }, { at: fout, value: 1, easing: "linear" }] }], provenance });
  }
  if (input.letterbox) {
    const bar = landscape ? Math.round((H - W / 2.39) / 2) : Math.round(H * 0.06);
    for (const [name, y] of [["Letterbox top", 0], ["Letterbox bottom", H - bar]] as const) overlays.push({ node_id: fresh(`${compId}-${name}`), name, type: "rect", fill: "#000000", radius: 0, transform: { x: 0, y, width: W, height: bar, rotation: 0, opacity: 1 }, timing: { start: 0, duration }, provenance });
  }

  // Music bed under everything, faded at both ends.
  const musicId = input.music === false ? undefined : (input.music ?? Object.entries(project.assets).find(([id, a]) => a.kind === "audio" && /music|song|bed|track|bgm/i.test(id))?.[0]);
  if (musicId) {
    const a = project.assets[musicId];
    if (!a || a.kind !== "audio") throw new Error(`"${musicId}" is not an audio asset`);
    const len = Math.min(duration, a.duration ? Math.floor(a.duration / tpf) * tpf : duration);
    audio.push({ node_id: fresh(`${compId}-music`), name: "Music", type: "audio", asset_id: musicId, source_start: 0, volume: Math.max(0, Math.min(2, input.music_volume ?? 0.8)), role: "music", fade_in: frame(0.3), fade_out: frame(Math.min(1.5, len / secondsToTicks(1) / 4)), timing: { start: 0, duration: len }, provenance });
    if (len < duration) notes.push(`The music (${(len / secondsToTicks(1)).toFixed(1)}s) is shorter than the video.`);
  }
  for (const cue of sfxCues) {
    const asset = res.sounds[cue.sound];
    if (!asset || !project.assets[asset]) {
      notes.push(`Sound "${cue.sound}" is not available; skipped.`);
      continue;
    }
    const start = Math.max(0, Math.min(duration - tpf, frame(cue.at)));
    const fileLen = project.assets[asset]!.duration ?? secondsToTicks(1);
    audio.push({ node_id: fresh(`${compId}-sfx-${cue.sound}`), name: `Sound ${cue.sound}`, type: "audio", asset_id: asset, source_start: 0, volume: Math.max(0, Math.min(2, cue.volume)), role: "sfx", fade_in: 0, fade_out: 0, timing: { start, duration: Math.max(tpf, Math.min(Math.floor(fileLen / tpf) * tpf, duration - start)) }, provenance });
  }

  const look = input.look && input.look !== "none" ? lookById(input.look) : undefined;
  if (input.look && input.look !== "none" && !look) throw new Error(`Unknown look "${input.look}"`);
  const composition: Composition = {
    composition_id: compId,
    name: (input.name ?? "Directed video").slice(0, 120),
    kind: "video",
    fps,
    duration,
    stage: { width: W, height: H, background: "#000000" },
    nodes: [...backgrounds, ...layers, ...overlays, ...audio],
    ...(look ? { grade: lookAdjust(look) } : {}),
  };
  return { ops: [{ op: "add_composition", composition }], composition_id: compId, seconds: duration / secondsToTicks(1), scenes: sceneInfo, notes, sounds_wanted: [...new Set(sfxCues.map((c) => c.sound))] };
}

/** Font names a directed video uses. */
export function directedFonts(input: DirectedVideoInput): string[] {
  return [...new Set((input.scenes ?? []).flatMap((s) => s.layers.map((l) => l.font).filter((f): f is string => Boolean(f))))];
}

