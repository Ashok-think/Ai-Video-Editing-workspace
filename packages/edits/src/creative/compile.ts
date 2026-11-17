/**
 * Plan compiler: turns an approved CreativePlan into the shot list of the
 * directed-video builder (direct.ts), which makes ordinary editable layers:
 * footage clips trimmed to the chosen source ranges with camera moves, text
 * layers with In/Out/Loop motion, transition overlays, sound cues, music and
 * the colour grade. Nothing is rendered to pixels.
 *
 * Typography is placed for footage: words sit in the lower or upper third
 * with an accent, not as a full-screen title card, unless there is no
 * footage for that moment.
 */
import { ticksToSeconds, type CreativeBrief, type CreativePlan } from "@layerstage/core";
import type { DirectedLayer, DirectedScene, DirectedVideoInput, Transition } from "../direct.ts";
import { formatSpec } from "./formats.ts";

/** Fonts from the bundled library per format: [title, body]. */
export const FORMAT_FONTS: Record<CreativeBrief["format"], [string, string]> = {
  reel_short: ["Montserrat ExtraBold", "DM Sans Bold"],
  cinematic_montage: ["Playfair Display ExtraBold", "Outfit SemiBold"],
  kinetic_typography: ["Bebas Neue", "Montserrat ExtraBold"],
  talking_head: ["Poppins Black", "DM Sans Bold"],
  faceless_explainer: ["Space Grotesk Bold", "DM Sans Bold"],
  youtube_long: ["Outfit SemiBold", "DM Sans Bold"],
  product_ad: ["Poppins Black", "Outfit SemiBold"],
  edit_from_reference: ["Bebas Neue", "DM Sans Bold"],
  blank_manual: ["Montserrat ExtraBold", "DM Sans Bold"],
};

const TRANSITIONS = new Set(["cut", "fade", "flash", "dip", "whip", "zoom", "slide-up"]);

export interface CompileOptions {
  name?: string;
  /** Accent colour (token name or #rrggbb). */
  accent?: string;
  /** Light colour for words over footage. */
  text?: string;
  /** Dark colour behind type when a moment has no footage. */
  background?: string;
}

/** Light text, dark background and accent from a project's colour tokens, by measured lightness. */
export function paletteFor(tokens: Record<string, { type: string; value?: unknown }>): Required<Pick<CompileOptions, "accent" | "text" | "background">> {
  const colours = Object.entries(tokens).filter(([, t]) => t.type === "color" && typeof t.value === "string" && /^#[0-9a-f]{6}/i.test(t.value as string)) as [string, { value: string }][];
  const light = (hex: string) => {
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    return 0.2126 * n(1) + 0.7152 * n(3) + 0.0722 * n(5);
  };
  const sorted = [...colours].sort((a, b) => light(b[1].value) - light(a[1].value));
  const text = sorted.find(([, t]) => light(t.value) > 0.8)?.[0] ?? "#ffffff";
  const background = [...sorted].reverse().find(([, t]) => light(t.value) < 0.12)?.[0] ?? "#0b0b10";
  const accent = colours.find(([n]) => n === "brand.primary")?.[0] ?? colours.find(([, t]) => { const l = light(t.value); return l > 0.12 && l < 0.8; })?.[0] ?? "#8b7bff";
  return { text, background, accent };
}

export function compilePlan(brief: CreativeBrief, plan: CreativePlan, options: CompileOptions = {}): DirectedVideoInput {
  const spec = formatSpec(brief.format);
  const [titleFont, bodyFont] = FORMAT_FONTS[brief.format];
  const landscape = brief.aspect === "16:9";
  const accent = options.accent ?? "brand.primary";
  const ink = options.text ?? "#ffffff";
  const cinematic = plan.look === "cinematic" || plan.look === "moody" || plan.look === "dramatic" || spec.id === "cinematic_montage";
  const board = plan.storyboard;
  /** Shots covered by words from an earlier shot, so their footage is dimmed too. */
  const covered = new Set<number>();
  const scenes: DirectedScene[] = board.map((shot, i) => {
    const hasMedia = Boolean(shot.asset_id);
    const layers: DirectedLayer[] = [];
    // A line of words stays on screen over the quick cuts that follow it, until the next line (at most about 4 s).
    let span = 0;
    let spanSeconds = ticksToSeconds(shot.duration);
    const sameMoment = (b: (typeof board)[number]) => b.beat === shot.beat || (shot.beat === "payoff" && b.beat === "cta");
    const cap = shot.beat === "payoff" ? 6 : 4.2;
    while (shot.text && board[i + 1 + span] && !board[i + 1 + span]!.text && sameMoment(board[i + 1 + span]!) && spanSeconds + ticksToSeconds(board[i + 1 + span]!.duration) <= cap) {
      spanSeconds += ticksToSeconds(board[i + 1 + span]!.duration);
      span++;
    }
    const seconds = spanSeconds;
    const text = shot.text?.trim();
    // Lower third for footage (the subject usually sits in the middle), centred on colour.
    const lower = landscape ? 62 : 60;
    if (text) {
      const words = text.split(/\s+/);
      if (spec.id === "kinetic_typography" && words.length <= 8) {
        // One line per word group, entering one after another: type that moves with the cut.
        const groups: string[] = [];
        for (let w = 0; w < words.length; w += words.length > 5 ? 2 : 1) groups.push(words.slice(w, w + (words.length > 5 ? 2 : 1)).join(" "));
        const rowH = landscape ? 14 : 8;
        const top = 50 - (groups.length * rowH) / 2;
        groups.forEach((g, gi) =>
          layers.push({ type: "text", role: "title", text: g.toUpperCase(), font: titleFont, box: landscape ? [10, top + gi * rowH, 80, rowH] : [8, top + gi * rowH, 84, rowH], enter: gi % 2 ? "slide-left" : "slide-right", enter_seconds: 0.28, at: 0.08 + gi * Math.min(0.18, (seconds * 0.5) / groups.length), color: gi === groups.length - 1 ? accent : ink }),
        );
      } else if (shot.role === "cta") {
        // The call to action lands right on the cut and stays to the end (no exit before the fade).
        layers.push({ type: "text", role: "cta", text, font: titleFont, style: "highlight", box: landscape ? [30, 66, 40, 10] : [14, 66, 72, 7], enter: shot.enter ?? "pop", loop: "pulse", at: 0.1, exit: "none" });
      } else if (shot.beat === "hook" || shot.beat === "payoff") {
        const y = hasMedia ? (shot.beat === "hook" ? lower - 6 : 38) : 38;
        if (cinematic) layers.push({ type: "shape", shape: "glow", color: accent, opacity: 0.28, box: landscape ? [20, y - 20, 60, 70] : [0, y - 12, 100, 40] });
        layers.push({ type: "text", role: "title", text, font: titleFont, box: landscape ? [8, y, 84, 22] : [7, y, 86, 17], enter: shot.enter ?? spec.title_enters[0]!, color: ink, enter_seconds: cinematic ? 0.9 : 0.55, ...(shot.beat === "payoff" ? { loop: "breathe" } : {}), ...(cinematic ? { letter_spacing: 2 } : {}) });
        layers.push({ type: "shape", shape: "bar", color: accent, box: landscape ? [46, y + 24, 8, 0.9] : [42, y + 18.5, 16, 0.55], at: 0.35 });
      } else {
        // Development and context: a lower-third line, left-aligned, with an accent bar and an optional kicker.
        if (shot.kicker) layers.push({ type: "text", role: "kicker", text: shot.kicker, align: "left", color: accent, box: landscape ? [7, lower - 7, 70, 5] : [7, lower - 4.5, 80, 3.5] });
        layers.push({ type: "shape", shape: "bar", color: accent, box: landscape ? [7, lower - 1.5, 6, 0.9] : [7, lower - 0.8, 12, 0.5], enter: "slide-right" });
        layers.push({ type: "text", role: shot.role === "subtitle" ? "subtitle" : "title", text, color: ink, font: shot.role === "subtitle" ? bodyFont : titleFont, align: "left", box: landscape ? [7, lower, 70, 18] : [7, lower, 86, 14], size: shot.role === "subtitle" ? (landscape ? 64 : 70) : landscape ? 92 : 96, enter: shot.enter ?? "slide-up" });
      }
    }
    // Words and their accents stay over the following shots.
    if (span > 0) for (const l of layers) l.until = span;
    for (let k = 1; k <= span; k++) covered.add(i + k);
    const transition = (TRANSITIONS.has(shot.transition) ? shot.transition : "cut") as Transition;
    return {
      seconds: Math.max(0.5, Math.round(ticksToSeconds(shot.duration) * 30) / 30),
      background: options.background ?? "#0b0b10",
      ...(hasMedia ? { media: { asset_id: shot.asset_id!, move: shot.move ?? "push-in", source_start: ticksToSeconds(shot.source_start), dim: text || covered.has(i) ? (cinematic ? 45 : 32) : 0 } } : {}),
      transition,
      layers,
      sfx: shot.sfx.map((s) => ({ sound: s.sound, at: s.at, volume: s.volume })),
    };
  });
  return {
    name: options.name ?? brief.name,
    format: brief.aspect,
    scenes,
    ...(plan.music_asset_id ? { music: plan.music_asset_id, music_volume: 0.8 } : { music: false as const }),
    look: plan.look === "none" ? "none" : plan.look,
    letterbox: plan.letterbox,
    fade: true,
    // Sounds are only the ones the plan motivated; the builder adds none of its own.
    auto_sfx: false,
  };
}

/** Library fonts a compiled plan uses. */
export function compiledFonts(input: DirectedVideoInput): string[] {
  return [...new Set(input.scenes.flatMap((s) => s.layers.map((l) => l.font).filter((f): f is string => Boolean(f))))];
}
