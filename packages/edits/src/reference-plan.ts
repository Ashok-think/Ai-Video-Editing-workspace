/**
 * Reference-informed shot list.
 *
 * Turns the measured style of a reference video (shot lengths, cut rate,
 * motion, colour numbers and its main colours) plus the person's copy into a
 * DirectedVideoInput that video_build turns into ordinary editable layers.
 * Only numbers come from the reference: no frame, sound or text of it is used.
 *
 * Variety is designed in, not left to chance: every scene uses a different
 * layout recipe from its neighbours, entrances and transitions do not repeat
 * back to back, and `auditVariety` checks the result (repeated layouts,
 * repeated entrances, text on screen too briefly to read, long stretches with
 * nothing moving). Each choice is returned with the measurement behind it.
 */
import type { DirectedLayer, DirectedScene, DirectedVideoInput, Transition } from "./direct.ts";

export interface ReferenceStyle {
  /** Real shot lengths in seconds, in order. */
  shot_seconds: number[];
  cuts_per_minute: number;
  /** 0 still .. 1 busy. */
  motion: number;
  brightness: number;
  contrast: number;
  saturation: number;
  /** -1 cool .. 1 warm. */
  warmth: number;
  starts_dark?: boolean;
  ends_dark?: boolean;
  /** Main colours, largest share first. */
  palette: { hex: string; share: number; luma: number; saturation: number }[];
}

export interface ReferenceBrief {
  name?: string;
  kicker?: string;
  title: string;
  points: string[];
  /** A number to land hard, for example { value: "3x", label: "faster reviews" }. */
  stat?: { value: string; label: string };
  cta: string;
  format?: DirectedVideoInput["format"];
  /** Total length to aim for. Default: the reference's length, within 8..30 s. */
  target_seconds?: number;
  display_font?: string;
  body_font?: string;
  music?: string | false;
  /** Music level, 0..2. Lower it under narration. */
  music_volume?: number;
}

export interface PaletteRoles {
  ground: string;
  ink: string;
  accent: string;
  accent_ink: string;
  alt: string;
  alt_ink: string;
}

export interface PlanChoice {
  choice: string;
  because: string;
}

export interface VarietyFinding {
  code: "repeated_layout" | "repeated_transition" | "repeated_entrance" | "text_unread" | "dead_stretch";
  scene: number;
  detail: string;
}

export interface ReferencePlan {
  input: DirectedVideoInput;
  roles: PaletteRoles;
  layouts: string[];
  choices: PlanChoice[];
  audit: VarietyFinding[];
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(lin) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio, 1..21. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
const distance = (a: string, b: string) => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 255;
};
function mix(hex: string, toward: string, t: number): string {
  const [a, b] = [rgb(hex), rgb(toward)];
  return `#${a.map((v, i) => Math.round((v + (b[i]! - v) * t) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** The text colour that reads best on a ground: a palette colour if one passes 4.5:1, else near white or near black. */
function inkFor(ground: string, palette: string[]): string {
  const best = palette.filter((p) => contrastRatio(p, ground) >= 4.5).sort((p, q) => contrastRatio(q, ground) - contrastRatio(p, ground))[0];
  if (best) return best;
  return contrastRatio("#fafafa", ground) >= contrastRatio("#111111", ground) ? "#fafafa" : "#111111";
}

/** Assigns palette roles: the biggest colour is the ground, the most saturated distinct one the accent. */
export function paletteRoles(palette: ReferenceStyle["palette"]): PaletteRoles {
  const colors = palette.filter((p) => /^#[0-9a-f]{6}$/i.test(p.hex)).map((p) => ({ ...p, hex: p.hex.toLowerCase() }));
  const ground = colors[0]?.hex ?? "#101014";
  const accentPick = colors.filter((c) => c.hex !== ground && c.share >= 0.02 && distance(c.hex, ground) > 80).sort((a, b) => b.saturation - a.saturation)[0];
  const accent = accentPick?.hex ?? (luminance(ground) > 0.4 ? "#1f4fff" : "#ffcc33");
  const altPick = colors.find((c) => c.hex !== ground && c.hex !== accent && distance(c.hex, ground) > 60 && distance(c.hex, accent) > 60);
  const alt = altPick?.hex ?? mix(ground, luminance(ground) > 0.4 ? "#000000" : "#ffffff", 0.18);
  const hexes = colors.map((c) => c.hex);
  return { ground, ink: inkFor(ground, hexes), accent, accent_ink: inkFor(accent, hexes), alt, alt_ink: inkFor(alt, hexes) };
}

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
/** Seconds a line needs on screen: half a second to find it, then 0.3 s per word. */
export const readingSeconds = (t: string) => 0.5 + 0.3 * words(t);

type Recipe = (ctx: RecipeContext) => { layers: DirectedLayer[]; background: string };
interface RecipeContext {
  text: string;
  sub?: string;
  index: number;
  roles: PaletteRoles;
  fonts: { display?: string; body?: string };
  enter: string;
  calm: boolean;
  /** Scene length in seconds. */
  seconds: number;
}

const f = (ctx: RecipeContext, display: boolean) => {
  const font = display ? ctx.fonts.display : ctx.fonts.body;
  return font ? { font } : {};
};
/** A busy reference gets lively loops; a calm one only a slow breath on scenes long enough to go dead. */
const loop = (ctx: RecipeContext, id: string) => (!ctx.calm ? { loop: id } : ctx.seconds > 3 ? { loop: "breathe", loop_seconds: 3 } : {});

/**
 * Layout recipes. Each is a different arrangement of the frame, so a video
 * made from them does not read as a run of title cards.
 */
const RECIPES: Record<string, Recipe> = {
  hero: (c) => ({
    background: c.roles.ground,
    layers: [
      { type: "shape", shape: "glow", color: c.roles.accent, box: [10, 22, 80, 46], enter: "zoom-in", ...loop(c, "breathe") },
      ...(c.sub ? [{ type: "text" as const, role: "kicker" as const, text: c.sub, color: c.roles.accent, box: [8, 27, 84, 4] as [number, number, number, number], enter: "fade", ...f(c, false) }] : []),
      { type: "text", role: "title", text: c.text, color: c.roles.ink, box: [8, 32, 84, 24], enter: c.enter, ...f(c, true) },
      { type: "shape", shape: "bar", color: c.roles.accent, box: [8, 58, 22, 0.8], enter: "slide-right" },
    ],
  }),
  split: (c) => ({
    background: c.roles.ground,
    layers: [
      { type: "shape", shape: "block", color: c.roles.accent, box: [0, 0, 100, 42], enter: "slide-down" },
      { type: "text", role: "stat", text: String(c.index).padStart(2, "0"), color: c.roles.accent_ink, box: [8, 10, 50, 24], align: "left", enter: "drop", ...f(c, true) },
      { type: "text", role: "body", text: c.text, color: c.roles.ink, box: [8, 48, 84, 24], size: 96, align: "left", enter: c.enter, ...f(c, false) },
      { type: "shape", shape: "line", color: c.roles.accent, box: [8, 75, 84, 0.3], enter: "slide-right", ...loop(c, "breathe") },
    ],
  }),
  card: (c) => ({
    background: c.roles.alt,
    layers: [
      { type: "shape", shape: "panel", color: c.roles.ground, box: [8, 30, 84, 40], radius: 36, enter: "rise", ...loop(c, "float") },
      { type: "shape", shape: "circle", color: c.roles.accent, box: [12, 24, 16, 9], enter: "pop" },
      { type: "text", role: "label", text: String(c.index), color: c.roles.accent_ink, box: [12, 25, 16, 7], size: 72, align: "center", enter: "fade", ...f(c, true) },
      { type: "text", role: "subtitle", text: c.text, color: c.roles.ink, box: [14, 38, 72, 24], size: 80, enter: c.enter, ...f(c, false) },
    ],
  }),
  stripes: (c) => ({
    background: c.roles.ground,
    layers: [
      { type: "shape", shape: "bar", color: c.roles.accent, box: [0, 34, 70, 2.2], enter: "slide-right" },
      { type: "shape", shape: "bar", color: c.roles.alt, box: [30, 64, 70, 2.2], enter: "slide-left", ...loop(c, "float") },
      { type: "text", role: "title", text: c.text, color: c.roles.ink, box: [8, 39, 84, 22], align: "left", enter: c.enter, ...f(c, true) },
    ],
  }),
  ring: (c) => ({
    background: c.roles.ground,
    layers: [
      { type: "shape", shape: "frame", color: c.roles.accent, box: [4, 4, 92, 92], radius: 6, enter: "fade" },
      { type: "shape", shape: "circle", color: c.roles.accent, box: [18, 24, 64, 36], enter: "zoom-in", ...loop(c, "pulse") },
      { type: "text", role: "stat", text: c.text, color: c.roles.accent_ink, box: [18, 31, 64, 22], enter: c.enter, ...f(c, true) },
      ...(c.sub ? [{ type: "text" as const, role: "subtitle" as const, text: c.sub, color: c.roles.ink, box: [10, 64, 80, 8] as [number, number, number, number], enter: "slide-up", ...f(c, false) }] : []),
    ],
  }),
  cta: (c) => ({
    background: c.roles.accent,
    layers: [
      { type: "shape", shape: "frame", color: c.roles.accent_ink, box: [6, 6, 88, 88], radius: 4, enter: "fade" },
      { type: "text", role: "cta", text: c.text, color: c.roles.accent_ink, box: [10, 38, 80, 18], size: 132, enter: c.enter, ...loop(c, "pulse"), ...f(c, true) },
      ...(c.sub ? [{ type: "text" as const, role: "label" as const, text: c.sub, color: c.roles.accent_ink, box: [10, 59, 80, 4] as [number, number, number, number], size: 40, align: "center" as const, enter: "fade", ...f(c, false) }] : []),
    ],
  }),
};

const POINT_LAYOUTS = ["split", "card", "stripes"];
const TITLE_ENTERS = ["rise", "slide-right", "zoom-out", "drop", "pop", "slide-up", "swing"];

/** Transitions that match the reference's cut rate. Fast references cut hard; slow ones dissolve. */
function transitionPool(cpm: number): Transition[] {
  if (cpm > 40) return ["cut", "whip", "flash", "zoom"];
  if (cpm > 15) return ["cut", "zoom", "flash", "slide-up"];
  return ["fade", "dip", "slide-up"];
}

/** Builds a reference-informed, varied shot list for the copy in `brief`. */
export function planFromReference(style: ReferenceStyle, brief: ReferenceBrief): ReferencePlan {
  if (!brief.title.trim() || !brief.cta.trim()) throw new Error("A reference plan needs a title and a call to action");
  const points = brief.points.map((p) => p.trim()).filter(Boolean).slice(0, 5);
  const roles = paletteRoles(style.palette);
  const choices: PlanChoice[] = [];
  const fmt = (v: number) => Math.round(v * 100) / 100;

  // Scene list: hook, points, optional stat, call to action.
  const beats: { layout: string; text: string; sub?: string; index: number }[] = [{ layout: "hero", text: brief.title.trim(), ...(brief.kicker ? { sub: brief.kicker } : {}), index: 0 }];
  points.forEach((p, i) => beats.push({ layout: POINT_LAYOUTS[i % POINT_LAYOUTS.length]!, text: p, index: i + 1 }));
  if (brief.stat) beats.push({ layout: "ring", text: brief.stat.value, sub: brief.stat.label, index: points.length + 1 });
  beats.push({ layout: "cta", text: brief.cta.trim(), ...(brief.name ? { sub: brief.name } : {}), index: beats.length });

  // Rhythm: the reference's own shot lengths in order, scaled to the target length,
  // never shorter than the copy needs to be read.
  const refShots = style.shot_seconds.filter((s) => s > 0.1);
  const refTotal = refShots.reduce((a, b) => a + b, 0);
  const target = brief.target_seconds ?? Math.min(30, Math.max(8, refTotal || 12));
  const pattern = beats.map((_, i) => refShots.length ? refShots[i % refShots.length]! : target / beats.length);
  const k = target / pattern.reduce((a, b) => a + b, 0);
  const seconds = beats.map((b, i) => {
    const need = readingSeconds(b.text) + readingSeconds(b.sub ?? "") * 0.5 + 0.6;
    return fmt(Math.min(6, Math.max(1.6, need, pattern[i]! * k)));
  });
  choices.push({ choice: `Scene lengths ${seconds.join(", ")} s`, because: `the reference's shots run ${refShots.slice(0, 8).map(fmt).join(", ")} s in order (${fmt(style.cuts_per_minute)} cuts/min); scaled by ${fmt(k)} to about ${fmt(target)} s and held long enough to read` });

  const pool = transitionPool(style.cuts_per_minute);
  choices.push({ choice: `Transitions from ${pool.join(", ")}`, because: `${fmt(style.cuts_per_minute)} cuts per minute in the reference` });
  choices.push({ choice: `Ground ${roles.ground}, accent ${roles.accent}, alternate ${roles.alt}; text ${roles.ink} (${fmt(contrastRatio(roles.ink, roles.ground))}:1)`, because: `the reference's main colours ${style.palette.slice(0, 5).map((p) => `${p.hex} ${Math.round(p.share * 100)}%`).join(", ")}` });
  const calm = style.motion < 0.15;
  choices.push({ choice: calm ? "Only a slow breathe loop, on scenes longer than 3 s" : "Loops (breathe, float, pulse) keep held frames alive", because: `reference motion energy ${fmt(style.motion)} (0 still - 1 busy)` });
  const look = style.saturation < 0.12 ? "noir" : style.warmth > 0.15 ? "warm-film" : style.warmth < -0.12 ? "cool-blue" : undefined;
  choices.push({ choice: look ? `Look "${look}"` : "No colour grade", because: `saturation ${fmt(style.saturation)}, warmth ${fmt(style.warmth)}` });
  const fade = Boolean(style.starts_dark || style.ends_dark);
  choices.push({ choice: fade ? "Fade from and to black" : "No fade to black", because: style.starts_dark || style.ends_dark ? "the reference opens or ends on black" : "the reference starts and ends on picture" });

  const scenes: DirectedScene[] = [];
  let lastTransition: Transition | undefined;
  beats.forEach((b, i) => {
    let transition: Transition = pool[i % pool.length]!;
    if (transition === lastTransition) transition = pool[(i + 1) % pool.length]!;
    lastTransition = transition;
    const enter = TITLE_ENTERS[i % TITLE_ENTERS.length]!;
    const recipe = RECIPES[b.layout]!;
    const built = recipe({ text: b.text, ...(b.sub ? { sub: b.sub } : {}), index: b.index, seconds: seconds[i]!, roles, fonts: { ...(brief.display_font ? { display: brief.display_font } : {}), ...(brief.body_font ? { body: brief.body_font } : {}) }, enter, calm });
    scenes.push({ seconds: seconds[i]!, background: built.background, ...(i > 0 ? { transition } : {}), layers: built.layers });
  });

  const input: DirectedVideoInput = {
    name: brief.name ? `${brief.name} reel` : "Reference-informed reel",
    format: brief.format ?? "9:16",
    scenes,
    fade,
    auto_sfx: true,
    ...(look ? { look } : {}),
    ...(brief.music !== undefined ? { music: brief.music } : {}),
    ...(brief.music_volume !== undefined ? { music_volume: brief.music_volume } : {}),
  };
  return { input, roles, layouts: beats.map((b) => b.layout), choices, audit: auditVariety(input) };
}

const signature = (scene: DirectedScene) => scene.layers.map((l) => (l.type === "text" ? `t:${l.role ?? "body"}` : l.type === "shape" ? `s:${l.shape ?? "panel"}` : l.type)).sort().join(",");

/**
 * Checks a shot list for the defaults that make generated videos look
 * generated: the same layout or entrance twice in a row, the same transition
 * twice in a row, text that leaves before it can be read, and scenes longer
 * than 3 s where nothing moves after the entrances.
 */
export function auditVariety(input: DirectedVideoInput): VarietyFinding[] {
  const out: VarietyFinding[] = [];
  input.scenes.forEach((s, i) => {
    const prev = input.scenes[i - 1];
    if (prev && signature(prev) === signature(s)) out.push({ code: "repeated_layout", scene: i + 1, detail: "same arrangement of layers as the scene before" });
    if (prev && i > 1 && prev.transition && prev.transition === s.transition) out.push({ code: "repeated_transition", scene: i + 1, detail: `"${s.transition}" twice in a row` });
    const lead = (sc: DirectedScene) => sc.layers.find((l) => l.type === "text")?.enter;
    if (prev && lead(prev) && lead(prev) === lead(s)) out.push({ code: "repeated_entrance", scene: i + 1, detail: `main text enters with "${lead(s)}" again` });
    s.layers.forEach((l, li) => {
      if (l.type !== "text" || !l.text) return;
      const shown = s.seconds - (l.at ?? 0.15 + 0.12 * li);
      if (shown < readingSeconds(l.text)) out.push({ code: "text_unread", scene: i + 1, detail: `"${l.text.slice(0, 40)}" is on screen ${shown.toFixed(1)} s but needs ${readingSeconds(l.text).toFixed(1)} s` });
    });
    if (s.seconds > 3 && !s.layers.some((l) => l.loop) && !s.media) out.push({ code: "dead_stretch", scene: i + 1, detail: `${s.seconds} s with nothing moving after the entrances` });
  });
  return out;
}
