/**
 * Tools for content creators: looks ("styles") for text and generated
 * videos, word-by-word captions, and motion presets. Everything is built from
 * native layers: captions are real text clips on the timeline, a style is
 * text effects plus animation, and every colour stays a brand token.
 *
 * The styles are LayerStage's own. They follow common short-form conventions
 * (bold outlined captions, neon glow, boxed labels) without copying any
 * other product's templates.
 */
import { secondsToTicks, ticksPerFrame, type Animation, type Composition, type Keyframe, type Paint, type PatchOp, type Project, type TextNode, type TextStyle } from "@layerstage/core";
import { uniqueId } from "./operations.ts";

export type StyleId = "bold" | "neon" | "explainer" | "minimal" | "retro" | "news" | "highlight";

export interface CreatorStyle {
  id: StyleId;
  name: string;
  description: string;
  /** Text effects for titles and captions. Colours are brand tokens where possible. */
  effects(project: Project, size: number): Pick<TextStyle, "outline" | "shadow" | "box" | "text_case"> & { color: Paint };
  /** How a caption or title enters. */
  entrance: MotionPreset;
}

const token = (project: Project, names: string[], fallback: string): Paint => {
  for (const n of names) if (project.tokens[n]?.type === "color") return { token: n };
  return fallback;
};

export const STYLES: CreatorStyle[] = [
  {
    id: "bold",
    name: "Bold captions",
    description: "Big white capitals with a thick black outline. Reads on any background.",
    effects: (_p, size) => ({ color: "#ffffff", outline: { paint: "#000000", width: Math.max(2, Math.round(size * 0.07)) }, shadow: { paint: "#00000099", blur: Math.round(size * 0.1), x: 0, y: Math.round(size * 0.05) }, text_case: "upper" }),
    entrance: "pop",
  },
  {
    id: "highlight",
    name: "Highlight box",
    description: "Dark text on a bright brand-colour box, one phrase at a time.",
    effects: (p, size) => ({ color: token(p, ["brand.ink"], "#111111"), box: { paint: token(p, ["brand.primary"], "#ffd23f"), padding: Math.round(size * 0.18), radius: Math.round(size * 0.18) }, text_case: "upper" }),
    entrance: "zoom-punch",
  },
  {
    id: "neon",
    name: "Neon glow",
    description: "Light text with a glow in the brand colour. For night, gaming and music.",
    effects: (p, size) => ({ color: "#ffffff", shadow: { paint: token(p, ["brand.primary"], "#3cf0ff"), blur: Math.round(size * 0.45), x: 0, y: 0 }, outline: { paint: token(p, ["brand.primary"], "#3cf0ff"), width: Math.max(1, Math.round(size * 0.02)) } }),
    entrance: "fade-in",
  },
  {
    id: "explainer",
    name: "Explainer",
    description: "Clean labels that slide in, for how-it-works and motion graphics.",
    effects: (p) => ({ color: token(p, ["brand.paper", "brand.ink"], "#ffffff") }),
    entrance: "slide-up",
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "Plain type, soft fades. For quotes, products and calm stories.",
    effects: (p) => ({ color: token(p, ["brand.paper", "brand.ink"], "#ffffff") }),
    entrance: "fade-in",
  },
  {
    id: "retro",
    name: "Retro",
    description: "Warm colours with a hard offset shadow, like a poster print.",
    effects: (p, size) => ({ color: token(p, ["brand.paper"], "#fff3d6"), shadow: { paint: token(p, ["brand.primary"], "#ff5a36"), blur: 0, x: Math.round(size * 0.06), y: Math.round(size * 0.06) }, text_case: "upper" }),
    entrance: "drop",
  },
  {
    id: "news",
    name: "News label",
    description: "Text on a solid band, like a lower third. For facts, names and updates.",
    effects: (p, size) => ({ color: "#ffffff", box: { paint: token(p, ["brand.ink"], "#111111"), padding: Math.round(size * 0.3), radius: 0 } }),
    entrance: "slide-left",
  },
];

export function styleById(id: string | undefined): CreatorStyle | undefined {
  return STYLES.find((s) => s.id === id);
}

// ------------------------------------------------------------------ motion

export type MotionPreset = "fade-in" | "fade-out" | "slide-up" | "pop" | "zoom-punch" | "slide-left" | "drop" | "spin-in" | "bounce" | "shake" | "typewriter" | "pulse" | "float" | "none";

export const MOTION_PRESETS: { id: MotionPreset; label: string }[] = [
  { id: "fade-in", label: "Fade in" },
  { id: "fade-out", label: "Fade out" },
  { id: "slide-up", label: "Slide up" },
  { id: "slide-left", label: "Slide in" },
  { id: "pop", label: "Pop" },
  { id: "zoom-punch", label: "Zoom punch" },
  { id: "drop", label: "Drop" },
  { id: "spin-in", label: "Spin in" },
  { id: "bounce", label: "Bounce" },
  { id: "shake", label: "Shake" },
  { id: "typewriter", label: "Typewriter" },
  { id: "pulse", label: "Pulse" },
  { id: "float", label: "Float" },
  { id: "none", label: "None" },
];

/**
 * Keyframes for a motion preset on a layer of the given box and length, in
 * ticks relative to the layer start. Positions are absolute stage pixels,
 * like the layer's own transform.
 */
/** Keyframes in time order, dropping keys that a short clip squeezes onto the same tick. */
const K = (...keys: Keyframe[]): Keyframe[] => keys.filter((k, i, a) => i === 0 || k.at > a[i - 1]!.at);

export function motionKeys(preset: MotionPreset, box: { x: number; y: number; width: number; height: number }, duration: number, fps: { num: number; den: number }, stage: { width: number; height: number }): Animation[] {
  // On clips shorter than the motion, keys are clamped to the clip end and merged.
  return rawMotion(preset, box, duration, fps, stage)
    .map((a) => ({ ...a, keys: K(...a.keys.map((k) => ({ ...k, at: Math.min(k.at, duration) }))) }))
    .filter((a) => a.keys.length >= 2);
}

function rawMotion(preset: MotionPreset, box: { x: number; y: number; width: number; height: number }, duration: number, fps: { num: number; den: number }, stage: { width: number; height: number }): Animation[] {
  const tpf = ticksPerFrame(fps);
  const f = (n: number) => Math.min(duration, n * tpf);
  const len = f(Math.round(0.4 * (fps.num / fps.den)));
  const short = f(Math.max(3, Math.round(0.2 * (fps.num / fps.den))));
  const fadeIn: Animation = { property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: short, value: 1, easing: "linear" }] };
  switch (preset) {
    case "fade-in":
      return [{ property: "opacity", keys: [{ at: 0, value: 0, easing: "ease-out" }, { at: len, value: 1, easing: "linear" }] }];
    case "fade-out":
      return duration > len ? [{ property: "opacity", keys: [{ at: duration - len, value: 1, easing: "ease-in" }, { at: duration, value: 0, easing: "linear" }] }] : [];
    case "slide-up":
      return [fadeIn, { property: "y", keys: [{ at: 0, value: box.y + Math.round(stage.height * 0.04), easing: "ease-out" }, { at: len, value: box.y, easing: "linear" }] }];
    case "slide-left":
      return [fadeIn, { property: "x", keys: [{ at: 0, value: box.x + Math.round(stage.width * 0.12), easing: "ease-out" }, { at: len, value: box.x, easing: "linear" }] }];
    case "pop":
      return [fadeIn, { property: "scale", keys: K({ at: 0, value: 0.6, easing: "ease-out" }, { at: short, value: 1.08, easing: "ease-in-out" }, { at: Math.max(short + tpf, len), value: 1, easing: "linear" }) }];
    case "zoom-punch":
      return [{ property: "scale", keys: [{ at: 0, value: 1.35, easing: "ease-out" }, { at: short, value: 1, easing: "linear" }] }, fadeIn];
    case "drop":
      return [fadeIn, { property: "y", keys: K({ at: 0, value: box.y - Math.round(stage.height * 0.08), easing: "ease-in" }, { at: short, value: box.y + Math.round(stage.height * 0.01), easing: "ease-out" }, { at: Math.max(short + tpf, len), value: box.y, easing: "linear" }) }];
    case "spin-in":
      return [fadeIn, { property: "rotation", keys: [{ at: 0, value: -90, easing: "ease-out" }, { at: len, value: 0, easing: "linear" }] }, { property: "scale", keys: [{ at: 0, value: 0.3, easing: "ease-out" }, { at: len, value: 1, easing: "linear" }] }];
    case "bounce": {
      const keys = [0, 1, 2, 3, 4].map((i) => ({ at: f(i * 3), value: [0.4, 1.15, 0.94, 1.03, 1][i]!, easing: "ease-in-out" as const }));
      return [fadeIn, { property: "scale", keys: K(...keys) }];
    }
    case "shake": {
      const amp = Math.max(2, Math.round(stage.width * 0.008));
      const keys = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: f(i * 2), value: box.x + [0, -amp, amp, -amp, amp, -amp / 2, 0][i]!, easing: "linear" as const }));
      return [{ property: "x", keys: K(...keys) }];
    }
    case "typewriter": {
      // Letters appear one after another over about a second (at most 60% of the clip).
      const typing = Math.max(tpf * 2, Math.min(Math.round((duration * 0.6) / tpf) * tpf, f(Math.round(1.2 * (fps.num / fps.den)))));
      return [{ property: "reveal", keys: [{ at: 0, value: 0, easing: "linear" }, { at: typing, value: 1, easing: "linear" }] }];
    }
    case "pulse": {
      // Gentle beat for buttons and stickers, for the whole clip (a beat every 0.8 s).
      const beat = f(Math.max(4, Math.round(0.8 * (fps.num / fps.den))));
      const keys: Keyframe[] = [];
      for (let at = 0, i = 0; at <= duration && keys.length < 199; at += beat / 2, i++) keys.push({ at, value: i % 2 ? 1.06 : 1, easing: "ease-in-out" });
      return [{ property: "scale", keys: K(...keys) }];
    }
    case "float": {
      const amp = Math.max(4, Math.round(stage.height * 0.008));
      const period = f(Math.max(8, Math.round(1.6 * (fps.num / fps.den))));
      const keys: Keyframe[] = [];
      for (let at = 0, i = 0; at <= duration && keys.length < 199; at += period / 2, i++) keys.push({ at, value: box.y + (i % 2 ? -amp : 0), easing: "ease-in-out" });
      return [{ property: "y", keys: K(...keys) }];
    }
    case "none":
      return [];
  }
}

/** Patch ops that apply a motion preset to a layer, keeping animations of other properties. */
export function applyMotion(comp: Composition, node: Exclude<Project["compositions"][number]["nodes"][number], { type: "audio" }>, preset: MotionPreset): PatchOp[] {
  if (comp.kind !== "video") return [];
  const duration = node.timing?.duration ?? comp.duration;
  // Only text can type itself out; other layers fade in instead.
  const effective = preset === "typewriter" && node.type !== "text" ? "fade-in" : preset;
  const added = motionKeys(effective, node.transform, duration, comp.fps, comp.stage).filter((a) => a.keys.length >= 2);
  const replaced = new Set(added.map((a) => a.property));
  // fade-out keeps an existing fade in, and the reverse.
  const others = (node.animations ?? []).filter((a) => preset !== "none" && !replaced.has(a.property));
  return [{ op: "set_animations", node_id: node.node_id, animations: [...others, ...added].slice(0, 5) }];
}

/** Patch ops that give a text layer a style's look (effects only; size, font and position stay). */
export function applyStyleToText(project: Project, node: TextNode, styleId: StyleId): PatchOp[] {
  const style = styleById(styleId);
  if (!style) throw new Error(`Unknown style "${styleId}"`);
  const e = style.effects(project, node.style.size);
  const unset = (["outline", "shadow", "box", "text_case"] as const).filter((k) => node.style[k] !== undefined && e[k] === undefined).map((k) => `style.${k}` as const);
  const set: Partial<TextStyle> = { color: e.color, ...(e.outline ? { outline: e.outline } : {}), ...(e.shadow ? { shadow: e.shadow } : {}), ...(e.box ? { box: e.box } : {}), ...(e.text_case ? { text_case: e.text_case } : {}) };
  return [{ op: "update_node", node_id: node.node_id, set: { style: set }, ...(unset.length ? { unset } : {}) }];
}

// ------------------------------------------------------------------ captions

/** One spoken word with its time in seconds, from the start of the voice-over. */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** Character timing as text-to-speech services return it (for example ElevenLabs' "alignment"). */
export interface CharacterAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/** Joins timed characters into timed words. */
export function wordsFromAlignment(a: CharacterAlignment): TimedWord[] {
  const n = Math.min(a.characters.length, a.character_start_times_seconds.length, a.character_end_times_seconds.length);
  const words: TimedWord[] = [];
  let text = "";
  let start = 0;
  let end = 0;
  const flush = () => {
    if (text.trim()) words.push({ text: text.trim(), start, end });
    text = "";
  };
  for (let i = 0; i < n; i++) {
    const c = a.characters[i]!;
    if (/\s/.test(c)) {
      flush();
      continue;
    }
    if (!text) start = a.character_start_times_seconds[i]!;
    text += c;
    end = a.character_end_times_seconds[i]!;
  }
  flush();
  return words;
}

export interface CaptionsInput {
  /** The words to show, for example the script of the voice-over. Ignored when words are given. */
  text?: string;
  /** Exact word timing from a transcript or text-to-speech, in seconds from start_seconds. */
  words?: TimedWord[];
  start_seconds?: number;
  /** How long all captions take together. Default: the rest of the composition. */
  duration_seconds?: number;
  /** Words on screen at once (1 to 6). Default 2. */
  words_per_caption?: number;
  style?: StyleId;
  position?: "top" | "middle" | "bottom";
  /** Provenance of the created layers. */
  provenance?: TextNode["provenance"];
}

/** Splits a script into short caption chunks without breaking after a word that ends a sentence. */
export function captionChunks(text: string, perCaption: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const chunks: string[] = [];
  let current: string[] = [];
  for (const w of words) {
    current.push(w);
    if (current.length >= perCaption || /[.!?;:]$/.test(w)) {
      chunks.push(current.join(" "));
      current = [];
    }
  }
  if (current.length) chunks.push(current.join(" "));
  return chunks;
}

/**
 * Word-by-word captions as text clips, frame-aligned, each with the style's
 * entrance. With `words` (from a transcript or text-to-speech) each caption
 * shows exactly while it is spoken. Without them, captions are timed in
 * proportion to their length (punctuation adds a pause), which is an
 * estimate. Every clip can be moved and trimmed.
 */
export function buildCaptions(project: Project, comp: Composition, input: CaptionsInput): { ops: PatchOp[]; ids: string[] } {
  if (comp.kind !== "video") throw new Error("Captions belong in video compositions.");
  const per = Math.min(6, Math.max(1, Math.round(input.words_per_caption ?? 2)));
  const tpf = ticksPerFrame(comp.fps);
  const start = Math.min(Math.round(secondsToTicks(input.start_seconds ?? 0) / tpf) * tpf, comp.duration - tpf);
  const timed = input.words?.length ? timedCaptions(input.words, per, start, comp.duration, tpf) : estimatedCaptions(input, per, start, comp.duration, tpf);
  if (timed.length > 300) throw new Error("That is more than 300 captions. Split the script over several compositions.");
  const style = styleById(input.style ?? "bold") ?? STYLES[0]!;
  const W = comp.stage.width;
  const H = comp.stage.height;
  const size = Math.round(W * (per <= 2 ? 0.085 : 0.065));
  const boxH = Math.round(size * 2.6);
  const y = input.position === "top" ? Math.round(H * 0.12) : input.position === "middle" ? Math.round((H - boxH) / 2) : Math.round(H * 0.72 - boxH / 2);
  const margin = Math.round(W * 0.07);
  const e = style.effects(project, size);
  const font = (["font.heading", "font.body"].find((n) => project.tokens[n]?.type === "font") ?? Object.keys(project.tokens).find((n) => project.tokens[n]?.type === "font")) as string | undefined;
  const fontRef: TextStyle["font"] = font ? { token: font } : { asset_id: Object.entries(project.assets).find(([, a]) => a.kind === "font")?.[0] ?? "" };
  if (!font && !("asset_id" in fontRef && fontRef.asset_id)) throw new Error("The project has no font. Import a font first.");
  const provenance = input.provenance ?? { source: "authored" as const, actor: "editor" };
  const ops: PatchOp[] = [];
  const ids: string[] = [];
  const taken: Project = structuredClone(project);
  timed.forEach(({ text: chunk, at, len }, i) => {
    const id = uniqueId(taken, `${comp.composition_id}-caption-${i + 1}`);
    // Reserve the id for the next caption.
    taken.compositions[0]!.nodes.push({ node_id: id } as never);
    const box = { x: margin, y, width: W - margin * 2, height: boxH };
    const node: TextNode = {
      node_id: id,
      name: `Caption ${i + 1}`,
      type: "text",
      transform: { ...box, rotation: 0, opacity: 1 },
      timing: { start: at, duration: len },
      text: { literal: chunk },
      style: {
        font: fontRef,
        size,
        align: "center",
        vertical_align: "middle",
        line_height: 1.05,
        letter_spacing: 0,
        ...e,
      },
      provenance,
    };
    const anim = motionKeys(style.entrance, box, len, comp.fps, comp.stage).filter((a) => a.keys.length >= 2 && a.keys.every((k) => k.at <= len));
    if (anim.length) node.animations = anim;
    ops.push({ op: "add_node", composition_id: comp.composition_id, node });
    ids.push(id);
  });
  return { ops, ids };
}

interface TimedCaption {
  text: string;
  at: number;
  len: number;
}

/** Without a transcript: one caption after the other, timed in proportion to their length. */
function estimatedCaptions(input: CaptionsInput, per: number, start: number, compDuration: number, tpf: number): TimedCaption[] {
  const chunks = captionChunks((input.text ?? "").slice(0, 4000), per);
  if (chunks.length === 0) throw new Error("Write the words for the captions first.");
  if (chunks.length > 300) throw new Error("That is more than 300 captions. Split the script over several compositions.");
  const available = compDuration - start;
  const total = Math.min(available, input.duration_seconds ? Math.round(secondsToTicks(input.duration_seconds) / tpf) * tpf : available);
  const frames = Math.floor(total / tpf);
  if (frames < chunks.length) throw new Error(`${chunks.length} captions need at least ${chunks.length} frames; make the time longer or put more words in each caption.`);
  // Weight: letters plus a pause for punctuation; every caption gets at least one frame.
  const weights = chunks.map((c) => c.length + 4 + (/[.!?]$/.test(c) ? 8 : /[,;:]$/.test(c) ? 4 : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  const out: TimedCaption[] = [];
  let usedFrames = 0;
  let acc = 0;
  chunks.forEach((text, i) => {
    acc += weights[i]!;
    const endFrame = i === chunks.length - 1 ? frames : Math.max(usedFrames + 1, Math.min(frames - (chunks.length - 1 - i), Math.round((acc / sum) * frames)));
    out.push({ text, at: start + usedFrames * tpf, len: (endFrame - usedFrames) * tpf });
    usedFrames = endFrame;
  });
  return out;
}

/** Longest gap a caption bridges before it is taken off screen. */
const HOLD_SECONDS = 0.6;

/**
 * With word timing: each caption appears when its first word is spoken and
 * stays until the next one starts, unless there is a pause longer than
 * HOLD_SECONDS. Times are frame-aligned and never overlap.
 */
function timedCaptions(words: TimedWord[], per: number, start: number, compDuration: number, tpf: number): TimedCaption[] {
  const clean = words
    .map((w) => ({ text: String(w.text ?? "").trim(), start: Number(w.start), end: Number(w.end) }))
    .filter((w) => w.text && Number.isFinite(w.start) && Number.isFinite(w.end) && w.start >= 0)
    .map((w) => ({ ...w, end: Math.max(w.end, w.start) }))
    .sort((a, b) => a.start - b.start);
  if (!clean.length) throw new Error("The word list has no usable words (each needs text, start and end in seconds).");
  const groups: (typeof clean)[] = [];
  let current: typeof clean = [];
  for (const w of clean) {
    current.push(w);
    if (current.length >= per || /[.!?;:]$/.test(w.text)) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);
  const frame = (seconds: number) => start + Math.round(secondsToTicks(seconds) / tpf) * tpf;
  const out: TimedCaption[] = [];
  groups.forEach((g, i) => {
    const at = Math.max(frame(g[0]!.start), out.length ? out.at(-1)!.at + out.at(-1)!.len : start);
    if (at >= compDuration) return;
    const spokenEnd = frame(g.at(-1)!.end);
    const next = groups[i + 1];
    const nextAt = next ? frame(next[0]!.start) : Infinity;
    const end = nextAt - spokenEnd <= secondsToTicks(HOLD_SECONDS) ? nextAt : spokenEnd + Math.round(secondsToTicks(0.2) / tpf) * tpf;
    const len = Math.max(tpf, Math.min(end, compDuration) - at);
    out.push({ text: g.map((w) => w.text).join(" "), at, len });
  });
  if (!out.length) throw new Error("All the words are after the end of the video.");
  return out;
}
