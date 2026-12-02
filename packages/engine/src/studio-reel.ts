/**
 * Studio reel: a finished, editable short video from one small JSON spec, for any topic.
 *
 * The agent writes the spec (title, narration, music, look and a list of segments, each naming a
 * template from studio-templates.ts and filling its slots). LayerStage does the rest, the way the
 * Demo A build did by hand:
 *
 *   narration words from a supplied transcript, the synthesiser's own measured alignment,
 *   or local transcription; never estimated from the text length
 *   -> segments cut one frame before their first spoken word -> subshots on the speech, beat and
 *   picture clocks -> HTML scenes from the templates on motion kit v2 -> native word-timed captions
 *   -> sound effects anchored to what happens on screen (the person's library first, bundled CC0
 *   sounds after) -> music bed -> production package -> importProduction -> audio and visual review
 *   -> optional export with the measured sync of every sound.
 *
 * planReel is pure (no I/O): it turns the spec and what was measured into the whole plan.
 * buildReel does the I/O around it.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Canvas, GlobalFonts } from "@napi-rs/canvas";
import { TICKS_PER_SECOND, findComposition, groupCaptions, type Project, type ProTarget, type SpeechTimeline } from "@layerstage/core";
import { beatClock, detectBeats, findMentions, avoidedSoundCategories, planSoundDesign, planSubshots, speechEvents, type LexiconEntry, type ShotSpan, type SoundAsset, type SoundEvent, type SoundPlan, type SubshotKind, type SubshotPlan } from "@layerstage/edits";
import { findLibraryFont } from "@layerstage/fonts";
import { exportVideo } from "./export.ts";
import { fitCaptionText } from "./caption-fit.ts";
import { withReelBuildLock } from "./reel-build-lock.ts";
import { bindReelAssetPlan } from "./reel-asset-plan.ts";
import { validBeatFocus } from "./beat-asset-plan.ts";
import { assertProductionMediaSource, referenceOnlyAssetIds } from "./reference-assets.ts";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { fontsDir } from "./fonts.ts";
import { decodeAudioMono, probeMedia } from "./media.ts";
import { MOTION_KIT_DIR, copyKitFonts, copyMotionKit } from "./motion-kit.ts";
import { writeMusicBed } from "./music-bed.ts";
import { resolveInside } from "./paths.ts";
import { ProJobs, type AudioReview } from "./pro.ts";
import { importProduction, productionWorkspace, type ImportProductionOptions } from "./production.ts";
import { detectExtras, speakLocal } from "./python-extras.ts";
import { detectWindowsSpeech, speakWindows } from "./windows-speech.ts";
import { measureReelSpeech, REEL_SPEECH_LANGUAGE } from "./reel-speech.ts";
import { measureReelMusicGain } from "./reel-audio.ts";
import { masterReelAudio } from "./reel-mastering.ts";
import { bundledSoundLibrary, indexSoundFolder, readSoundIndex, verifyRenderedSync, type SyncReport } from "./sound-library.ts";
import { importSpeechJson, saveSpeechTimeline, validateSpeechTimeline } from "./speech.ts";
import type { ProjectStore } from "./store.ts";
import { SOUND_DENSITY_ORDER, STUDIO_TEMPLATES, STUDIO_TEMPLATE_IDS, studioTemplate, type CueInput, type Cues, type SoundDensity, type Span, type StudioTemplateId } from "./studio-templates.ts";
import { visualReview, type VisualReview } from "./visual-review.ts";

// ------------------------------------------------------------------ spec

export const REEL_THEMES = ["midnight", "paper", "neon", "warm"] as const;
export const REEL_GRADES = ["none", "warm-film", "cool-tech", "mono", "vivid"] as const;
export const REEL_MOODS = ["tech-house", "lofi", "cinematic", "trap", "upbeat"] as const;
export const CAPTION_STYLES = ["pop", "bold", "clean"] as const;
export type ReelTheme = (typeof REEL_THEMES)[number];
export type ReelGrade = (typeof REEL_GRADES)[number];
export type ReelMood = (typeof REEL_MOODS)[number];
export type CaptionStyle = (typeof CAPTION_STYLES)[number];
/** [x, y, width, height] in percent of the picture. */
export type FocusBox = [number, number, number, number];

export type ReelImageRef = { asset_id: string; focus?: FocusBox } | { file: string; license: string; author?: string; source_url?: string; focus?: FocusBox };
export interface ReelStat {
  value: number;
  prefix?: string;
  suffix?: string;
  label: string;
}
export interface ReelSegment {
  /** Lowercase id (letters, digits, - and _), unique in the reel. */
  id: string;
  template: StudioTemplateId;
  /** The narration phrase where this segment starts; the cut is one frame before its first word. */
  at?: string;
  title?: string;
  kicker?: string;
  body?: string;
  items?: string[];
  number?: string | number;
  stat?: ReelStat;
  quote?: string;
  images?: ReelImageRef[];
  /** Editorial-frame source treatment; overview preserves the original inset composition. */
  framing?: "overview" | "detail";
  /** Spoken words to hit on their spoken time. */
  emphasis?: string[];
}
export type ReelNarration = { asset_id: string } | { file: string; license?: string; origin?: string } | { text: string; voice?: string; speed?: number };
export interface ReelGridInput {
  bpm: number;
  beats: number[];
  downbeats?: number[];
  drop?: number;
  stinger?: number;
}
export type ReelMusic =
  | { asset_id: string; grid?: string | ReelGridInput }
  | { file: string; grid?: string | ReelGridInput; license?: string; origin?: string }
  | { mood: ReelMood; bpm?: number; seed?: number }
  | { none: true };
export interface ReelLook {
  accent?: string;
  theme?: ReelTheme;
  /** Library font file or id, for example "space-grotesk-bold.ttf". */
  display_font?: string;
  body_font?: string;
  /** One CSS grade on every picture, so all shots share a look. */
  grade?: ReelGrade;
  /** Full-frame texture amount. Zero keeps real product/UI imagery clean; omitted uses the theme. */
  grain?: number;
}
export interface ReelSpec {
  title: string;
  /** Imported narration transcription language; default en. auto needs a multilingual provider/model. Does not select a TTS voice. */
  language?: string;
  /** Seconds; default the narration plus 1.2 s. Inside a running Pro job it must equal the job's length. */
  duration?: number;
  stage?: { width: number; height: number; fps: number };
  narration: ReelNarration;
  /** Raw transcript JSON (any shape importSpeechJson reads) with word times measured from this narration. */
  transcript?: unknown;
  music?: ReelMusic;
  look?: ReelLook;
  segments: ReelSegment[];
  captions?: { style: CaptionStyle; skip?: string[] } | false;
  sfx?: { library_dir?: string; density: SoundDensity } | false;
}

export interface ReelProblem {
  severity: "error" | "warning";
  kind: "spec" | "unmatched_at" | "too_short" | "too_long" | "hold_over_limit" | "missing_slot" | "emphasis_not_spoken" | "no_timing" | "narration_too_long" | "invalid_timing" | "caption_layout" | "target";
  segment?: string;
  message: string;
}

const ID = /^[a-z][a-z0-9_-]{0,47}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** Structural and semantic checks of a spec (the MCP tool validates the same shape with zod first). */
export function checkReelSpec(raw: unknown): { ok: boolean; spec?: ReelSpec; problems: ReelProblem[] } {
  const problems: ReelProblem[] = [];
  const bad = (message: string, segment?: string) => problems.push({ severity: "error", kind: "spec", message, ...(segment ? { segment } : {}) });
  if (!isObj(raw)) return { ok: false, problems: [{ severity: "error", kind: "spec", message: "The spec must be a JSON object." }] };
  const s = raw as Partial<ReelSpec> & Record<string, unknown>;
  if (!str(s.title, 120)) bad("title: 1 to 120 characters.");
  if (s.language !== undefined && !(typeof s.language === "string" && s.language.length <= 12 && REEL_SPEECH_LANGUAGE.test(s.language))) bad("language: a language code such as en, hi, de, en-US, or auto (at most 12 characters).");
  if (s.duration !== undefined && !(typeof s.duration === "number" && s.duration >= 3 && s.duration <= 180)) bad("duration: 3 to 180 seconds.");
  if (s.stage !== undefined && !(isObj(s.stage) && [s.stage.width, s.stage.height].every((n) => Number.isInteger(n) && (n as number) >= 240 && (n as number) <= 4096) && Number.isInteger(s.stage.fps) && s.stage.fps >= 12 && s.stage.fps <= 60)) bad("stage: { width, height (240-4096), fps (12-60) }.");
  const n = s.narration as Record<string, unknown> | undefined;
  if (!isObj(n) || [n.asset_id, n.file, n.text].filter((x) => x !== undefined).length !== 1) bad("narration: exactly one of { asset_id }, { file } or { text, voice?, speed? }.");
  else if (n.text !== undefined && !str(n.text, 6000)) bad("narration.text: 1 to 6000 characters.");
  else if (n.asset_id !== undefined && !str(n.asset_id, 64)) bad("narration.asset_id: a non-empty asset id (at most 64 characters).");
  else if (n.file !== undefined && !str(n.file, 1000)) bad("narration.file: a non-empty file path (at most 1000 characters).");
  else if (n.voice !== undefined && (!str(n.voice, 180) || /[\u0000-\u001f\u007f]/.test(String(n.voice)))) bad("narration.voice: an installed voice name, windows:<name>, or Kokoro voice id (at most 180 characters).");
  else if (n.speed !== undefined && !(typeof n.speed === "number" && n.speed >= 0.6 && n.speed <= 1.6)) bad("narration.speed: 0.6 to 1.6.");
  const m = s.music as Record<string, unknown> | undefined;
  if (m !== undefined) {
    const kinds = ["asset_id", "file", "mood", "none"].filter((k) => m && m[k] !== undefined);
    if (!isObj(m) || kinds.length !== 1) bad("music: exactly one of { asset_id }, { file, grid? }, { mood, bpm?, seed? } or { none: true }.");
    else if (m.mood !== undefined && !(REEL_MOODS as readonly unknown[]).includes(m.mood)) bad(`music.mood: one of ${REEL_MOODS.join(", ")}.`);
    else if (m.bpm !== undefined && !(typeof m.bpm === "number" && m.bpm >= 60 && m.bpm <= 180)) bad("music.bpm: 60 to 180.");
  }
  const look = s.look as Record<string, unknown> | undefined;
  if (look !== undefined) {
    if (!isObj(look)) bad("look must be an object.");
    else {
      if (look.accent !== undefined && !(typeof look.accent === "string" && HEX.test(look.accent))) bad("look.accent: a colour like #c6ff3d.");
      if (look.theme !== undefined && !(REEL_THEMES as readonly unknown[]).includes(look.theme)) bad(`look.theme: one of ${REEL_THEMES.join(", ")}.`);
      if (look.grade !== undefined && !(REEL_GRADES as readonly unknown[]).includes(look.grade)) bad(`look.grade: one of ${REEL_GRADES.join(", ")}.`);
      if (look.grain !== undefined && !(typeof look.grain === "number" && Number.isFinite(look.grain) && look.grain >= 0 && look.grain <= 0.08)) bad("look.grain: a finite number from 0 to 0.08; use 0 for clean product/UI proof.");
      for (const k of ["display_font", "body_font"] as const) if (look[k] !== undefined && !(typeof look[k] === "string" && findLibraryFont(String(look[k]).replace(/\.(ttf|otf)$/i, "")))) bad(`look.${k}: "${String(look[k])}" is not a library font (fonts_list lists them).`);
    }
  }
  const c = s.captions as unknown;
  if (c !== undefined && c !== false && !(isObj(c) && (CAPTION_STYLES as readonly unknown[]).includes(c.style))) bad(`captions: { style: ${CAPTION_STYLES.join("|")}, skip? } or false.`);
  const x = s.sfx as unknown;
  if (x !== undefined && x !== false && !(isObj(x) && ["low", "mid", "high"].includes(String(x.density)))) bad("sfx: { library_dir?, density: low|mid|high } or false.");
  const segs = Array.isArray(s.segments) ? (s.segments as unknown[]) : undefined;
  if (!segs || segs.length < 1 || segs.length > 40) bad("segments: 1 to 40 segments.");
  const ids = new Set<string>();
  for (const [i, g] of (segs ?? []).entries()) {
    if (!isObj(g)) {
      bad(`segments[${i}] must be an object.`);
      continue;
    }
    const id = typeof g.id === "string" ? g.id : `#${i}`;
    if (!ID.test(String(g.id))) bad(`segments[${i}].id "${String(g.id)}": lowercase letters, digits, - and _, starting with a letter.`, id);
    if (ids.has(id)) bad(`segment id "${id}" is used twice.`, id);
    ids.add(id);
    const t = studioTemplate(String(g.template));
    if (!t) {
      bad(`segment "${id}": unknown template "${String(g.template)}". Templates: ${STUDIO_TEMPLATE_IDS.join(", ")}.`, id);
      continue;
    }
    for (const k of ["at", "title", "kicker", "body", "quote"] as const) if (g[k] !== undefined && !str(g[k], k === "quote" || k === "body" ? 300 : 160)) bad(`segment "${id}": ${k} must be non-empty text (at most ${k === "quote" || k === "body" ? 300 : 160} characters).`, id);
    if (g.items !== undefined && !(Array.isArray(g.items) && g.items.length <= 8 && g.items.every((v) => str(v, 80)))) bad(`segment "${id}": items is a list of up to 8 short texts.`, id);
    if (g.template === "diagram-flow" && (!Array.isArray(g.items) || g.items.length < 2 || g.items.length > 5)) bad(`segment "${id}": diagram-flow needs 2 to 5 supplied labels.`, id);
    if (g.framing !== undefined && (g.template !== "editorial-frame" || typeof g.framing !== "string" || !["overview", "detail"].includes(g.framing))) bad(`segment "${id}": framing is overview or detail for editorial-frame only.`, id);
    if (g.emphasis !== undefined && !(Array.isArray(g.emphasis) && g.emphasis.length <= 8 && g.emphasis.every((v) => str(v, 60)))) bad(`segment "${id}": emphasis is a list of up to 8 spoken words.`, id);
    if (g.number !== undefined && !(typeof g.number === "number" || str(g.number, 6))) bad(`segment "${id}": number is a number or up to 6 characters.`, id);
    if (g.stat !== undefined && !(isObj(g.stat) && typeof g.stat.value === "number" && Number.isFinite(g.stat.value) && str(g.stat.label, 80))) bad(`segment "${id}": stat is { value: number, prefix?, suffix?, label }.`, id);
    if (g.images !== undefined) {
      if (!Array.isArray(g.images) || g.images.length > 6) bad(`segment "${id}": images is a list of up to 6.`, id);
      else
        for (const im of g.images) {
          if (!isObj(im) || (im.asset_id === undefined) === (im.file === undefined)) bad(`segment "${id}": each image is { asset_id } or { file, license, author?, source_url? }.`, id);
          else if (im.file !== undefined && !str(im.license, 200)) bad(`segment "${id}": image ${String(im.file)} needs its licence (license).`, id);
          if (isObj(im) && im.focus !== undefined && !(Array.isArray(im.focus) && validBeatFocus(im.focus))) bad(`segment "${id}": image focus is a positive [x, y, width, height] box inside the source in percent.`, id);
        }
    }
    for (const u of t.slots) {
      if (!u.required) continue;
      const v = g[u.slot];
      if (v === undefined || (Array.isArray(v) && !v.length)) problems.push({ severity: "error", kind: "missing_slot", segment: id, message: `segment "${id}" (${t.id}) needs ${u.slot}: ${u.use}.` });
    }
  }
  const ok = !problems.some((p) => p.severity === "error");
  return { ok, ...(ok ? { spec: raw as unknown as ReelSpec } : {}), problems };
}

// ------------------------------------------------------------------ look

export interface ReelPalette {
  bg: string;
  surface: string;
  line: string;
  fg: string;
  muted: string;
  tint: string;
  grain: number;
}
const PALETTES: Record<ReelTheme, ReelPalette & { accent: string }> = {
  midnight: { bg: "#07080c", surface: "#10131b", line: "rgba(255,255,255,0.14)", fg: "#f4f6fa", muted: "rgba(244,246,250,0.62)", tint: "#1b2030", grain: 0.035, accent: "#c6ff3d" },
  paper: { bg: "#f2ede4", surface: "#e7e0d3", line: "rgba(20,22,28,0.14)", fg: "#15171c", muted: "rgba(21,23,28,0.6)", tint: "#ddd2c1", grain: 0.02, accent: "#ff5b2e" },
  neon: { bg: "#06030f", surface: "#120a26", line: "rgba(255,255,255,0.16)", fg: "#f7f3ff", muted: "rgba(247,243,255,0.64)", tint: "#1c1040", grain: 0.035, accent: "#3df5ff" },
  warm: { bg: "#120c08", surface: "#21170f", line: "rgba(255,240,220,0.15)", fg: "#fff6ec", muted: "rgba(255,246,236,0.64)", tint: "#2c1c11", grain: 0.04, accent: "#ffb547" },
};
export const REEL_GRADE_FILTERS: Readonly<Record<ReelGrade, string>> = {
  none: "none",
  "warm-film": "sepia(0.22) saturate(1.12) contrast(1.06) brightness(1.03)",
  "cool-tech": "saturate(0.8) contrast(1.12) brightness(0.98) hue-rotate(-10deg)",
  mono: "grayscale(1) contrast(1.12) brightness(1.02)",
  vivid: "saturate(1.32) contrast(1.08)",
};

export function resolveLook(look: ReelLook = {}) {
  if (look.grain !== undefined && (!Number.isFinite(look.grain) || look.grain < 0 || look.grain > 0.08)) throw new Error("look.grain must be a finite number from 0 to 0.08.");
  const theme = look.theme ?? "midnight";
  const p = PALETTES[theme];
  const font = (q: string | undefined, fallback: string) => {
    const f = findLibraryFont((q ?? fallback).replace(/\.(ttf|otf)$/i, "")) ?? findLibraryFont(fallback)!;
    return { file: path.basename(f.file), family: f.family, name: f.name, weight: f.weight };
  };
  const { accent: themeAccent, ...palette } = p;
  return { theme, accent: (look.accent ?? themeAccent).toLowerCase(), grade: look.grade ?? "none", grade_filter: REEL_GRADE_FILTERS[look.grade ?? "none"], display: font(look.display_font, "space-grotesk-bold"), body: font(look.body_font, "dm-sans-bold"), palette: { ...palette, grain: look.grain ?? palette.grain } };
}
export type ResolvedLook = ReturnType<typeof resolveLook>;

// ------------------------------------------------------------------ words and matching

export interface ReelWord {
  text: string;
  start: number;
  end: number;
}

const SPELLED = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
/** Lower-case tokens without accents or punctuation; spelled numbers up to twenty become digits; "40%" is "40 percent". */
export function reelTokens(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/(\d)[,_](?=\d{3}\b)/g, "$1")
    .replace(/%/g, " percent ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((t) => {
      const k = SPELLED.indexOf(t);
      return k >= 0 ? String(k) : t;
    });
}
const sameTok = (a: string, b: string) => {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 3 && (l === `${s}s` || l === `${s}es`);
};

interface Tok {
  tok: string;
  w: number;
}
function flatTokens(words: readonly ReelWord[]): Tok[] {
  const out: Tok[] = [];
  words.forEach((w, i) => {
    for (const tok of reelTokens(w.text)) out.push({ tok, w: i });
  });
  return out;
}

/** Finds a phrase in the words, at or after word `from`: [first word, last word], or undefined. */
export function findPhrase(words: readonly ReelWord[], phrase: string, from = 0, flat = flatTokens(words)): [number, number] | undefined {
  const want = reelTokens(phrase);
  if (!want.length) return undefined;
  const tries = [want, ...(want.length > 3 ? [want.slice(0, Math.max(2, Math.ceil(want.length * 0.6)))] : []), ...(want.length > 1 && want.length <= 3 ? [want.slice(0, 2)] : [])];
  for (const seq of tries) {
    for (let s = 0; s + seq.length <= flat.length; s++) {
      if (flat[s]!.w < from) continue;
      if (s > 0 && flat[s - 1]!.w === flat[s]!.w && seq.length === want.length && want.length === 1) continue;
      if (seq.every((t, k) => sameTok(t, flat[s + k]!.tok))) {
        const lastTok = s + Math.min(want.length, flat.length - s) - 1;
        const end = seq.length === want.length ? flat[s + seq.length - 1]!.w : Math.min(words.length - 1, flat[lastTok]!.w);
        return [flat[s]!.w, end];
      }
    }
  }
  // Recognizers can split a name into two words (Remotion / re motion).
  const wanted = want.join("");
  for (let i = 0; i < flat.length; i++) {
    const first = flat[i]!;
    if (first.w < from || (i > 0 && flat[i - 1]!.w === first.w)) continue;
    let joined = "";
    for (let j = i; j < Math.min(flat.length, i + want.length + 1); j++) {
      const part = flat[j]!;
      if (j > i && part.w !== flat[j - 1]!.w && words[part.w]!.start - words[flat[j - 1]!.w]!.end > 0.22) break;
      joined += part.tok;
      if (!wanted.startsWith(joined)) break;
      if (joined === wanted && (flat[j + 1]?.w !== part.w)) return [first.w, part.w];
    }
  }
  return undefined;
}

/** Joins split tokens ("b" "-roll" becomes "b-roll") and drops empty words. */
export function prepareWords(words: readonly ReelWord[]): ReelWord[] {
  const out: ReelWord[] = [];
  for (const w of [...words].filter((x) => x.text.trim() && Number.isFinite(x.start) && Number.isFinite(x.end)).sort((a, b) => a.start - b.start)) {
    const prev = out.at(-1);
    const text = w.text.trim();
    if (prev && /^-/.test(text)) Object.assign(prev, { text: `${prev.text}${text}`, end: Math.max(prev.end, w.end) });
    else out.push({ text, start: w.start, end: Math.max(w.start, w.end) });
  }
  return out;
}

/** Puts the script's punctuation back on word times that come without it (a synthesiser's), matched in order. */
export function punctuateWords(words: readonly ReelWord[], script: string): ReelWord[] {
  const parts = script.split(/\s+/).filter(Boolean);
  let k = 0;
  return words.map((w) => {
    const want = reelTokens(w.text).join(" ");
    for (let j = k; j < Math.min(parts.length, k + 6); j++) {
      if (reelTokens(parts[j]!).join(" ") === want) {
        k = j + 1;
        const tail = /[.!?,;:…]+["'”’)\]]*$/.exec(parts[j]!)?.[0] ?? "";
        return tail && !/[.!?,;:…]$/.test(w.text) ? { ...w, text: `${w.text}${tail}` } : w;
      }
    }
    return w;
  });
}

const SENTENCE_END = /[.!?…]["'”’)\]]*$/;

// ------------------------------------------------------------------ plan

export interface ReelMusicClock {
  bpm: number;
  beats: number[];
  downbeats: number[];
  drop?: number;
  stinger?: number;
}

export interface ResolvedImage {
  /** Path inside the scene folder ("img/x.jpg"). */
  src: string;
  focus?: FocusBox;
  credit?: string;
}

export interface ReelContext {
  /** Word times of the narration (seconds from its start); absent when nothing measured them. */
  words?: ReelWord[];
  /** "measured" (transcript or speech-to-text) or "tts" (the synthesiser's own times). */
  timing?: "measured" | "tts";
  narration_seconds: number;
  music?: ReelMusicClock;
  /** Sounds to place (user library first, bundled after). Without it only the events are planned. */
  library?: SoundAsset[];
  /** Narration level envelope (any unit) at `rate` values per second, for the waveform template. */
  envelope?: { rate: number; values: number[] };
  images?: Record<string, ResolvedImage[]>;
  fonts?: { display: { family: string; url: string; weight: number }; body: { family: string; url: string; weight: number } };
  /** The running Pro job's target. */
  target?: Pick<ProTarget, "width" | "height" | "fps" | "duration_seconds">;
}

export interface PlannedSegment {
  id: string;
  template: StudioTemplateId;
  start: number;
  end: number;
  duration: number;
  energy: ShotSpan["energy"];
  at?: { phrase: string; matched: boolean; word?: string; spoken_at?: number };
  words: number;
  captions: boolean;
}

export interface CaptionText {
  id: string;
  role: "caption";
  text: string;
  start: number;
  duration: number;
  box: [number, number, number, number];
  size: number;
  font: string;
  color: string;
  align: "center";
  enter: string;
  style?: "bold" | "minimal";
}

export interface SceneData {
  id: string;
  template: StudioTemplateId;
  framing?: "overview" | "detail";
  name: string;
  index: number;
  of: number;
  start: number;
  duration: number;
  total: number;
  stage: { width: number; height: number; fps: number };
  cuts: { t: number; kind: SubshotKind }[];
  beats: number[];
  downbeats: number[];
  words: ReelWord[];
  marks: Record<string, number>;
  slots: { title?: string; kicker?: string; body?: string; items?: string[]; number?: string; stat?: ReelStat; quote?: string; emphasis?: string[] };
  spans: Record<string, Span | (Span | null)[] | null>;
  emphasis: { word: string; t: number | null }[];
  cues: Cues;
  chunks: { text: string; start: number; end: number; words: ReelWord[] }[];
  images: ResolvedImage[];
  credit: string;
  amps: number[];
  look: { accent: string; theme: ReelTheme; grade: ReelGrade; grade_filter: string; palette: ReelPalette; fonts: { display: { family: string; url: string; weight: number }; body: { family: string; url: string; weight: number } } };
  hud: { brand: string; index: string };
  seed: number;
}

export interface ReelPlan {
  title: string;
  stage: { width: number; height: number; fps: number };
  duration: number;
  speech: { words: number; timing: "measured" | "tts" | "none"; captions: boolean };
  segments: PlannedSegment[];
  shots: ShotSpan[];
  subshots: SubshotPlan;
  captions: CaptionText[];
  sound: { density: SoundDensity | "off"; events: SoundEvent[]; plan?: SoundPlan };
  music?: ReelMusicClock;
  scenes: SceneData[];
  stats: { cuts_per_minute: number; median_shot: number; max_hold: number; captions: number; sfx: number; holds_over_limit: string[] };
  problems: ReelProblem[];
  notes: string[];
}

/** Subshot holds for a reel: faster than the defaults for calm templates too. */
export const REEL_MAX_HOLD = { low: 2.2, mid: 1.3, high: 1.1 } as const;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** The HUD label: the title up to its first linking word, at most 26 characters ("7 AI tools that ..." -> "7 AI TOOLS"). */
export function hudBrand(title: string): string {
  const stop = new Set(["that", "which", "who", "for", "to", "of", "the", "and", "with", "in", "on", "by", "from", "about", "you", "your", "will", "can", "is", "are", "-", "–", "—", ":"]);
  const out: string[] = [];
  for (const w of title.trim().split(/\s+/)) {
    if (out.length && stop.has(w.toLowerCase())) break;
    if ([...out, w].join(" ").length > 26) break;
    out.push(w.replace(/[:,.;!?]+$/, ""));
    if (/[:,.;!?]$/.test(w)) break;
  }
  return (out.join(" ") || title.slice(0, 26)).toUpperCase();
}

/** Splits word indices [a, b) into `count` runs at sentence starts (else phrase starts, else evenly). Returns the first word of each run after the first. */
function splitAtSentences(words: readonly ReelWord[], a: number, b: number, count: number): number[] {
  if (count <= 1 || b - a < 2) return [];
  const starts: number[] = [];
  for (let k = a + 1; k < b; k++) if (SENTENCE_END.test(words[k - 1]!.text)) starts.push(k);
  const pauses: number[] = [];
  for (let k = a + 1; k < b; k++) if (!starts.includes(k) && (words[k]!.start - words[k - 1]!.end > 0.3 || /[,;:]$/.test(words[k - 1]!.text))) pauses.push(k);
  const pool = starts.length >= count - 1 ? starts : [...starts, ...pauses].sort((x, y) => x - y);
  const need = count - 1;
  if (pool.length >= need) {
    const out: number[] = [];
    for (let j = 1; j <= need; j++) {
      const target = a + ((b - a) * j) / count;
      let best = -1;
      for (const k of pool) if (!out.includes(k) && k > (out.at(-1) ?? a) && (best < 0 || Math.abs(k - target) < Math.abs(best - target))) best = k;
      if (best < 0) break;
      out.push(best);
    }
    if (out.length === need) return out;
  }
  return Array.from({ length: need }, (_, j) => Math.min(b - 1, Math.max(a + 1, Math.round(a + ((b - a) * (j + 1)) / count))));
}

function median(v: number[]): number {
  const s = [...v].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : 0;
}

/**
 * The whole reel from the spec and what was measured: segment times, shots and subshots,
 * captions, sound events (and placements when a library is given), the music grid and
 * the data every scene is drawn from. Pure.
 */
export function planReel(spec: ReelSpec, ctx: ReelContext): ReelPlan {
  const problems: ReelProblem[] = [];
  const notes: string[] = [];
  const target = ctx.target;
  const stage = target ? { width: target.width, height: target.height, fps: target.fps } : (spec.stage ?? { width: 1080, height: 1920, fps: 30 });
  if (target && spec.stage && (spec.stage.width !== target.width || spec.stage.height !== target.height || spec.stage.fps !== target.fps)) problems.push({ severity: "error", kind: "target", message: `The Pro job wants ${target.width}x${target.height} at ${target.fps} fps; the spec asks for ${spec.stage.width}x${spec.stage.height} at ${spec.stage.fps} fps. Leave stage out inside a Pro job.` });
  const fps = stage.fps;
  const q = (t: number) => Math.round(t * fps) / fps;
  const narration = Math.max(0, ctx.narration_seconds);
  let total = spec.duration !== undefined ? q(spec.duration) : q(narration + 1.2);
  if (target) {
    if (spec.duration !== undefined && Math.abs(spec.duration - target.duration_seconds) > 0.05) problems.push({ severity: "error", kind: "target", message: `The running Pro job is ${target.duration_seconds} s long; the spec's duration is ${spec.duration} s. Leave duration out or set it to ${target.duration_seconds}.` });
    total = q(target.duration_seconds);
  }
  if (narration > total + 0.01) problems.push({ severity: "error", kind: "narration_too_long", message: `The narration is ${narration.toFixed(2)} s, longer than the ${total} s video. Shorten the narration and measure it again to keep every word.` });
  const look = resolveLook(spec.look);
  const words = prepareWords(ctx.words ?? []);
  const timing: ReelPlan["speech"]["timing"] = words.length ? (ctx.timing ?? "measured") : "none";
  if (!words.length) problems.push({ severity: "warning", kind: "no_timing", message: "No measured word times: segments are split evenly, nothing is timed to words and there are no captions. Pass measured alignment or a transcript, or set up local transcription with speech_setup." });
  const flat = flatTokens(words);
  const segs = spec.segments;
  const n = segs.length;

  // 1. Where each segment starts: its `at` phrase, cut one frame before the first word.
  const anchor: (number | undefined)[] = segs.map(() => undefined);
  const atInfo: PlannedSegment["at"][] = segs.map(() => undefined);
  let cursor = 0;
  segs.forEach((s, i) => {
    if (!s.at) return;
    if (!words.length) {
      atInfo[i] = { phrase: s.at, matched: false };
      return;
    }
    const hit = findPhrase(words, s.at, cursor, flat);
    if (!hit) {
      atInfo[i] = { phrase: s.at, matched: false };
      problems.push({ severity: "warning", kind: "unmatched_at", segment: s.id, message: `segment "${s.id}": "${s.at}" is not in the narration after the previous segment's phrase; it was placed by sentences instead.` });
      return;
    }
    anchor[i] = hit[0];
    cursor = hit[0] + 1;
    atInfo[i] = { phrase: s.at, matched: true, word: words[hit[0]]!.text, spoken_at: words[hit[0]]!.start };
  });
  if (anchor[0] !== undefined && anchor[0] > 0) notes.push(`The first segment always starts at 0 s; its "at" phrase is said at ${words[anchor[0]]!.start.toFixed(2)} s.`);
  const firstWord: (number | undefined)[] = [...anchor];
  firstWord[0] = words.length ? 0 : undefined;
  if (words.length) {
    // Runs without an anchor share the sentences between their neighbours.
    let i = 0;
    while (i < n) {
      if (firstWord[i] !== undefined) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && firstWord[j] === undefined) j++;
      const a = firstWord[i - 1]!;
      const b = j < n ? firstWord[j]! : words.length;
      const cuts = splitAtSentences(words, a, b, j - i + 1);
      for (let k = i; k < j; k++) firstWord[k] = cuts[k - i] ?? Math.min(words.length - 1, a + (k - i + 1));
      i = j;
    }
  }
  const starts: number[] = segs.map((_, i) => {
    if (i === 0) return 0;
    if (words.length) return Math.max(0, q(words[firstWord[i]!]!.start - 1 / fps));
    return q((i * (narration || total)) / n);
  });
  for (let i = 1; i < n; i++) if (starts[i]! <= starts[i - 1]! + 1 / fps) starts[i] = q(starts[i - 1]! + 0.4);
  const ends = starts.map((_, i) => (i + 1 < n ? starts[i + 1]! : total));

  // 2. Shots, speech events and subshots.
  const shots: ShotSpan[] = segs.map((s, i) => ({ id: s.id, start: starts[i]!, end: ends[i]!, energy: STUDIO_TEMPLATES[s.template].energy }));
  const lexicon: LexiconEntry[] = [];
  for (const s of segs) {
    const kind = s.template === "cta-lockup" ? "action" : "concept";
    (s.emphasis ?? []).forEach((e, k) => lexicon.push({ id: `${s.id}-em${k}`, kind, phrases: [e] }));
    // A title or item is a cut point only when no emphasis words are given (a longer phrase would swallow them).
    if (!s.emphasis?.length) {
      if (s.title && reelTokens(s.title).length <= 4) lexicon.push({ id: `${s.id}-title`, kind: "concept", phrases: [s.title] });
      (s.items ?? []).forEach((it, k) => reelTokens(it).length <= 3 && lexicon.push({ id: `${s.id}-item${k}`, kind: "concept", phrases: [it] }));
    }
  }
  const timed = words.map((w, i) => ({ ...w, i }));
  const mentions = words.length ? findMentions(timed, lexicon) : [];
  const phrases = words.length ? phrasesOf(timed) : [];
  const events = words.length ? speechEvents(timed, phrases, mentions) : [];
  const music = ctx.music;
  const subshots = planSubshots(shots, events, music ? { bpm: music.bpm, beats: music.beats, downbeats: music.downbeats } : null, { fps, maxHold: REEL_MAX_HOLD, minShot: 0.34, beatSnap: 0.08 });
  for (const h of subshots.stats.holds_over_limit) problems.push({ severity: "warning", kind: "hold_over_limit", segment: h.split("#")[0], message: `subshot ${h} holds longer than its limit: no word or beat leaves both parts long enough.` });

  // 3. Per segment: words, slot spans, cues, scene data.
  // List positions for the HUD ("03 / 07"): numbers shown as an index badge, not a hook's or a stat's big number.
  const noIndex = new Set<StudioTemplateId>(["hook-title", "stat-counter", "cta-lockup", "quote"]);
  const numbered = segs.map((s) => (!noIndex.has(s.template) && s.number !== undefined && /^\d+$/.test(String(s.number).trim()) ? Number(s.number) : 0));
  const of = Math.max(0, ...numbered);
  const brand = hudBrand(spec.title);
  const captionSkip = new Set(spec.captions && spec.captions.skip ? spec.captions.skip : []);
  const captionsOn = spec.captions !== false && timing !== "none";
  const segments: PlannedSegment[] = [];
  const scenes: SceneData[] = [];
  const fonts = ctx.fonts ?? { display: { family: look.display.family, url: `fonts/${look.display.file}`, weight: look.display.weight }, body: { family: look.body.family, url: `fonts/${look.body.file}`, weight: look.body.weight } };
  segs.forEach((s, i) => {
    const t = STUDIO_TEMPLATES[s.template];
    const start = starts[i]!;
    const end = ends[i]!;
    const duration = q(end - start);
    const local = (v: number) => r3(v - start);
    const inWords = words.map((w, k) => ({ w, k })).filter(({ w }) => w.start >= start - 0.02 && w.start < end - 0.02);
    const localWords = inWords.map(({ w }) => ({ text: w.text.replace(/[,.:;!?]+$/, ""), start: local(w.start), end: local(Math.min(w.end, end)) }));
    const from = inWords[0]?.k ?? 0;
    const to = (inWords.at(-1)?.k ?? -1) + 1;
    const segWords = words.slice(from, to);
    const segFlat = flatTokens(segWords);
    const span = (text: string | undefined): Span | undefined => {
      if (!text || !segWords.length) return undefined;
      const hit = findPhrase(segWords, text, 0, segFlat);
      return hit ? [local(segWords[hit[0]]!.start), local(segWords[hit[1]]!.end)] : undefined;
    };
    let ec = 0;
    const emphasis = (s.emphasis ?? []).map((word) => {
      const hit = findPhrase(segWords, word, ec, segFlat) ?? findPhrase(segWords, word, 0, segFlat);
      if (hit) ec = hit[0] + 1;
      else if (segWords.length) problems.push({ severity: "warning", kind: "emphasis_not_spoken", segment: s.id, message: `segment "${s.id}": the emphasis "${word}" is not said in this segment.` });
      return { word, t: hit ? local(segWords[hit[0]]!.start) : null };
    });
    const number = s.number !== undefined ? String(s.number) : undefined;
    const statText = s.stat ? `${s.stat.prefix ?? ""}${s.stat.value}${s.stat.suffix ?? ""}` : undefined;
    const spans = {
      title: span(s.title),
      kicker: span(s.kicker),
      body: span(s.body),
      quote: span(s.quote),
      number: number !== undefined ? span(number) : undefined,
      stat: statText ? (span(statText) ?? span(String(s.stat!.value))) : undefined,
      stat_label: s.stat ? span(s.stat.label) : undefined,
      items: (s.items ?? []).map((it) => span(it)),
    };
    const sceneBeats = (music?.beats ?? []).filter((b) => b >= start && b < end).map(local);
    const sceneDown = (music?.downbeats ?? []).filter((b) => b >= start && b < end).map(local);
    const stinger = music?.stinger !== undefined && music.stinger > start && music.stinger < end ? local(music.stinger) : undefined;
    const cueIn: CueInput = {
      duration,
      emphasis: emphasis.map((e) => e.t ?? undefined),
      spans,
      words: localWords,
      beats: sceneBeats,
      downbeats: sceneDown,
      ...(stinger !== undefined ? { stinger } : {}),
      slots: { ...(s.title ? { title: s.title } : {}), ...(s.body ? { body: s.body } : {}), ...(s.items ? { items: s.items } : {}), ...(number !== undefined ? { number } : {}), ...(s.quote ? { quote: s.quote } : {}), ...(s.emphasis ? { emphasis: s.emphasis } : {}) },
    };
    const cues = t.cues(cueIn);
    if (duration < 0.4) problems.push({ severity: "error", kind: "too_short", segment: s.id, message: `segment "${s.id}" is only ${duration.toFixed(2)} s long.` });
    else if (duration < t.min_seconds) problems.push({ severity: "warning", kind: "too_short", segment: s.id, message: `segment "${s.id}" is ${duration.toFixed(2)} s; ${t.id} needs at least ${t.min_seconds} s for its moves.` });
    if (duration > t.max_seconds) problems.push({ severity: "warning", kind: "too_long", segment: s.id, message: `segment "${s.id}" is ${duration.toFixed(2)} s; ${t.id} holds attention for at most about ${t.max_seconds} s. Split it.` });
    const marks: Record<string, number> = {};
    for (const w of localWords) for (const tok of reelTokens(w.text)) marks[tok] ??= w.start;
    // Only the device template paints these chunks. Native caption revisions
    // must not invalidate cached renders of unrelated scene artwork.
    const chunks = s.template === "device-captions" && localWords.length
      ? groupCaptions(localWords.map((w, k) => ({ ...w, i: k })), { maxWords: 4, maxChars: 22 }).map((c) => ({ text: c.text, start: c.start, end: c.end, words: localWords.slice(c.words[0], c.words[1] + 1) }))
      : [];
    const amps = s.template === "voice-wave" && ctx.envelope ? envelopeBars(ctx.envelope, start, end, 44) : [];
    const images = ctx.images?.[s.id] ?? [];
    const credits = [...new Set(images.map((im) => im.credit).filter((c): c is string => Boolean(c)))];
    const shown = captionsOn && !t.shows_spoken_words && !captionSkip.has(s.id);
    segments.push({ id: s.id, template: s.template, start, end, duration, energy: t.energy, ...(atInfo[i] ? { at: atInfo[i] } : {}), words: localWords.length, captions: shown });
    scenes.push({
      id: s.id,
      template: s.template,
      name: `${t.name}${s.title ? `: ${s.title}` : ""}`.slice(0, 80),
      index: numbered[i]!,
      of,
      start,
      duration,
      total,
      stage,
      // Frame-exact, so a camera cut never lands between two frames.
      cuts: subshots.subshots.filter((x) => x.shot === s.id).map((x) => ({ t: Math.round((x.start - start) * fps) / fps, kind: x.kind })),
      beats: sceneBeats,
      downbeats: sceneDown,
      words: localWords,
      marks,
      slots: { ...(s.title ? { title: s.title } : {}), ...(s.kicker ? { kicker: s.kicker } : {}), ...(s.body ? { body: s.body } : {}), ...(s.items ? { items: s.items } : {}), ...(number !== undefined ? { number } : {}), ...(s.stat ? { stat: s.stat } : {}), ...(s.quote ? { quote: s.quote } : {}), ...(s.emphasis ? { emphasis: s.emphasis } : {}) },
      ...(s.template === "editorial-frame" ? { framing: s.framing ?? "overview" } : {}),
      spans: { title: spans.title ?? null, kicker: spans.kicker ?? null, body: spans.body ?? null, quote: spans.quote ?? null, number: spans.number ?? null, stat: spans.stat ?? null, stat_label: spans.stat_label ?? null, items: spans.items.map((x) => x ?? null) },
      emphasis,
      cues,
      chunks,
      images,
      credit: credits.length ? `${credits.length > 1 ? "Images" : "Image"}: ${credits.join(" · ")}`.slice(0, 120) : "",
      amps,
      look: { accent: look.accent, theme: look.theme, grade: look.grade, grade_filter: look.grade_filter, palette: look.palette, fonts },
      hud: { brand, index: numbered[i]! && of ? `${String(numbered[i]).padStart(2, "0")} / ${String(of).padStart(2, "0")}` : "" },
      seed: i * 7 + 3,
    });
  });

  // 4. Native word-timed captions over the segments that do not show the words themselves.
  const captions: CaptionText[] = [];
  if (captionsOn) {
    const style = spec.captions ? spec.captions.style : "pop";
    const numberTok = (w: string) => reelTokens(w).some((t) => /^\d/.test(t));
    const emph = new Set(segs.flatMap((s) => (s.emphasis ?? []).flatMap((e) => reelTokens(e))));
    // A picture cut does not end a spoken phrase. Keep captions continuous
    // across adjacent scenes unless a scene deliberately carries the words.
    const captionRuns: { start: number; end: number }[] = [];
    for (const segment of segments) {
      if (!segment.captions) continue;
      const previous = captionRuns.at(-1);
      if (previous && Math.abs(previous.end - segment.start) < 0.02) previous.end = segment.end;
      else captionRuns.push({ start: segment.start, end: segment.end });
    }
    for (const seg of captionRuns) {
      const ws = words.map((w, k) => ({ ...w, i: k })).filter((w) => w.start >= seg.start - 0.02 && w.start < seg.end - 0.02);
      // Native captions can wrap to two lines. Give a spoken clause enough
      // room before splitting it into fragments such as "One seriously".
      // Native onset alignment can include a sentence's breathing space in
      // its final word boundary. Allow a readable clause to include that tail.
      const chunks = groupCaptions(ws, { maxWords: 5, maxChars: 30, minDuration: 0.8, maxDuration: 2.8 });
      chunks.forEach((c, k) => {
        const next = chunks[k + 1];
        const raw = c.text.replace(/[,.:;!?…]+$/g, "").replace(/[,:;]/g, "").trim();
        if (!raw) return;
        const start = Math.max(seg.start, q(c.start));
        const limit = Math.min(seg.end, next ? q(next.start) : seg.end);
        const readingEnd = q(start + Math.max(0.8, raw.length / 16));
        const end = Math.min(limit, Math.max(q(c.end), readingEnd, start + 1 / fps));
        if (end <= start) return;
        const text = style === "bold" ? raw.toUpperCase() : raw.charAt(0).toUpperCase() + raw.slice(1);
        const hot = c.text.split(/\s+/).some((w) => numberTok(w) || reelTokens(w).some((t) => emph.has(t)));
        captions.push({
          id: `cap-${captions.length}`,
          role: "caption",
          text,
          start: r3(start),
          duration: r3(end - start),
          box: [8, 82, 84, 10],
          size: Math.round(Math.min(stage.height * 0.055, stage.width / 1080 * (style === "bold" ? 80 : style === "clean" ? 60 : 72))),
          font: style === "clean" ? look.body.name : look.display.name,
          color: hot ? look.accent.toUpperCase() : look.theme === "paper" && style === "clean" ? "#15171C" : "#FFFFFF",
          align: "center",
          enter: style === "clean" ? "fade" : "pop",
          ...(style === "clean" ? {} : { style: "bold" as const }),
        });
      });
    }
  }
  if (spec.captions !== false && timing === "none") notes.push("Built without captions: nothing measured the word times (captions are never estimated from the text).");

  // 5. Sound events: a whoosh on every cut between segments, then what each template does on screen.
  const density: SoundDensity | "off" = spec.sfx === false ? "off" : (spec.sfx?.density ?? "mid");
  const sfxEvents: SoundEvent[] = [];
  if (density !== "off") {
    const level = SOUND_DENSITY_ORDER[density];
    shots.slice(1).forEach((s) => sfxEvents.push({ t: s.start, kind: "whoosh", strength: 0.65, ref: `cut to ${s.id}` }));
    scenes.forEach((sc) => {
      const t = STUDIO_TEMPLATES[sc.template];
      for (const snd of t.sounds) {
        if (SOUND_DENSITY_ORDER[snd.density] > level) continue;
        const v = sc.cues[snd.cue];
        const times = Array.isArray(v) ? v : typeof v === "number" ? [v] : [];
        for (const lt of times) if (lt >= 0.05 && lt <= sc.duration - 0.05) sfxEvents.push({ t: r3(sc.start + lt), kind: snd.kind, strength: snd.strength, ref: `${sc.id}: ${snd.what}` });
      }
    });
    if (level >= 2) for (const v of subshots.visualEvents) if (v.kind === "tick" || v.kind === "hit") sfxEvents.push({ t: r3(v.t), kind: "tick", strength: 0.3, ref: `camera ${v.ref}` });
    sfxEvents.sort((a, b) => a.t - b.t);
  }
  const plan = density !== "off" && ctx.library ? planSoundDesign(sfxEvents, ctx.library, { minGap: density === "high" ? 0.15 : density === "mid" ? 0.2 : 0.45, maxPerSecond: density === "high" ? 3 : density === "mid" ? 2 : 1, gain: { min_db: -22, max_db: -9 }, normalizeTo_db: -12, avoidCategories: avoidedSoundCategories(process.env.LAYERSTAGE_AVOID_SOUNDS) }) : undefined;

  const lengths = subshots.subshots.map((x) => x.end - x.start);
  return {
    title: spec.title,
    stage,
    duration: total,
    speech: { words: words.length, timing, captions: captions.length > 0 },
    segments,
    shots,
    subshots,
    captions,
    sound: { density, events: sfxEvents, ...(plan ? { plan } : {}) },
    ...(music ? { music } : {}),
    scenes,
    stats: { cuts_per_minute: subshots.stats.cuts_per_minute, median_shot: r3(median(lengths)), max_hold: subshots.stats.max_hold, captions: captions.length, sfx: plan ? plan.placements.length : sfxEvents.length, holds_over_limit: subshots.stats.holds_over_limit },
    problems,
    notes,
  };
}

/** Phrases from words: after sentence ends and pauses over 0.35 s (as segmentPhrases does). */
function phrasesOf(words: { i: number; text: string; start: number; end: number }[]) {
  const out: { i: number; text: string; start: number; end: number; words: [number, number] }[] = [];
  let group: typeof words = [];
  const flush = () => {
    if (!group.length) return;
    out.push({ i: out.length, text: group.map((w) => w.text).join(" "), start: group[0]!.start, end: group.reduce((m, w) => Math.max(m, w.end), 0), words: [group[0]!.i, group.at(-1)!.i] });
    group = [];
  };
  for (const w of words) {
    const prev = group.at(-1);
    if (prev && w.start - prev.end > 0.35) flush();
    group.push(w);
    if (SENTENCE_END.test(w.text)) flush();
  }
  flush();
  return out;
}

/** `bars` levels in 0.06..1 for [a, b) seconds of an envelope (square-root scaled like a meter). */
export function envelopeBars(env: { rate: number; values: number[] }, a: number, b: number, bars: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const s = Math.floor((a + ((b - a) * i) / bars) * env.rate);
    const e = Math.max(s + 1, Math.floor((a + ((b - a) * (i + 1)) / bars) * env.rate));
    let sum = 0;
    let n = 0;
    for (let j = s; j < e && j < env.values.length; j++) (sum += env.values[j]! * env.values[j]!), n++;
    out.push(Math.sqrt(sum / Math.max(1, n)));
  }
  const max = Math.max(1e-9, ...out);
  return out.map((v) => Math.round(Math.min(1, Math.max(0.06, Math.sqrt(v / max))) * 1000) / 1000);
}

/** A short summary of a plan for agents (studio_reel_plan). */
export function summarizeReelPlan(plan: ReelPlan) {
  return {
    title: plan.title,
    stage: plan.stage,
    duration: plan.duration,
    speech: plan.speech,
    segments: plan.segments.map((s) => ({ id: s.id, template: s.template, start: s.start, end: s.end, duration: s.duration, ...(s.at ? { at: s.at } : {}), captions: s.captions, subshots: plan.subshots.subshots.filter((x) => x.shot === s.id).map((x) => `${x.start.toFixed(2)} ${x.kind}`) })),
    stats: plan.stats,
    captions: plan.captions.map((c) => `${c.start.toFixed(2)} ${c.text}`),
    sound: { density: plan.sound.density, events: plan.sound.events.map((e) => `${e.t.toFixed(2)} ${e.kind} (${e.ref ?? ""})`), ...(plan.sound.plan ? { placed: plan.sound.plan.placements.length, skipped: plan.sound.plan.skipped.map((x) => `${x.event.t.toFixed(2)} ${x.event.kind}: ${x.reason}`) } : {}) },
    ...(plan.music ? { music: { bpm: plan.music.bpm, beats: plan.music.beats.length, stinger: plan.music.stinger ?? null } } : {}),
    problems: plan.problems,
    notes: plan.notes,
  };
}

// ------------------------------------------------------------------ scene files

export const STUDIO_TEMPLATES_DIR: string = path.join(MOTION_KIT_DIR, "templates");

/** Copies studio.js, studio.css and the template's script into a scene folder. */
export async function copyStudioTemplate(sceneDir: string, template: StudioTemplateId): Promise<void> {
  await mkdir(sceneDir, { recursive: true });
  for (const f of ["studio.js", "studio.css", `${template}.js`]) await copyFile(path.join(STUDIO_TEMPLATES_DIR, f), path.join(sceneDir, f));
}

const htmlEscape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** JSON that is safe inside a <script> element. */
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export function sceneHtml(scene: SceneData): string {
  const defaults: Record<string, string | number | boolean> = { accent: scene.look.accent, grain: scene.look.palette.grain, ...(scene.template === "editorial-frame" ? { framing: scene.framing ?? "overview" } : {}), ...(scene.slots.title && scene.slots.title.length <= 200 ? { title: scene.slots.title } : {}) };
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${htmlEscape(scene.name)}</title>
    <link rel="stylesheet" href="motion.css" />
    <link rel="stylesheet" href="studio.css" />
  </head>
  <body>
    <div class="lsm-stage" id="stage"></div>
    <script>window.STUDIO = ${scriptJson(scene)}; window.LSM_DEFAULTS = ${scriptJson(defaults)};</script>
    <script src="motion.js"></script>
    <script src="studio.js"></script>
    <script src="${scene.template}.js"></script>
    <script>STUDIO_RUN();</script>
  </body>
</html>
`;
}

// ------------------------------------------------------------------ build

export interface BuildReelOptions {
  /** Recorded as the actor of the import (default "studio-reel"). */
  actor?: string;
  /** Export an MP4 and measure where every sound effect lands in it. */
  export?: boolean;
  ffmpegPath?: string;
  fontsDir?: string;
  /** Scene renderer (default: LayerStage's sandboxed renderer, as production_import). */
  render?: ImportProductionOptions["render"];
  /** The Pro job target; default the running job's (null: ignore any job). */
  target?: ProTarget | null;
  /** Run audio_review and visual_review (default true). */
  reviews?: boolean;
  onProgress?: (detail: string) => void;
}

export interface BuildReelResult {
  ok: boolean;
  composition_id?: string;
  production_id?: string;
  creative_scenes?: number;
  techniques?: string[];
  workspace: string;
  stats: { cuts_per_minute: number; median_shot: number; max_hold: number; captions: number; sfx: number };
  reviews: { audio?: AudioReview; visual?: VisualReview };
  export?: { file: string; sync: SyncReport["summary"] };
  problems: ReelProblem[];
  issues: string[];
  notes: string[];
}

interface Media {
  file: string;
  origin: string;
  license: string;
  usage: "user-supplied" | "original" | "generated" | "licensed" | "public-domain";
  author?: string;
  source_url?: string;
}

const run = (cmd: string, args: string[], env?: NodeJS.ProcessEnv) =>
  new Promise<string>((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 20 * 60_000, ...(env ? { env } : {}) }, (e, so, se) => (e ? reject(new Error(`${path.basename(cmd)}: ${(se || e.message).trim().split(/\r?\n/).slice(-3).join(" ")}`)) : resolve(`${so}${se}`))),
  );

/** A sound fit for an event: a short file whose hit is near its start (long files with a late hit are sequences). */
export function eventSound(s: SoundAsset): boolean {
  if (!s.usable || !(s.seconds > 0) || !Number.isFinite(s.impact)) return false;
  if (s.category === "music" || s.category === "ambience" || s.category === "tonal") return false;
  if (s.category === "riser") return s.seconds <= 8;
  return s.seconds <= 5 && s.impact <= 1.6;
}

async function projectAsset(store: ProjectStore, id: string, kinds: string[]): Promise<{ file: string; license?: string; source_url?: string }> {
  const a = store.project.assets[id];
  if (!a || !kinds.includes(a.kind)) throw new Error(`No ${kinds.join(" or ")} asset "${id}" in the project.`);
  if ((await referenceOnlyAssetIds(store)).has(id)) throw new Error(`Reference-only asset "${id}" cannot be used as production media.`);
  return { file: await resolveInside(store.dir, a.path), ...(a.license?.name ? { license: a.license.name } : {}), ...(a.license?.source_url ? { source_url: a.license.source_url } : {}) };
}

function gridFrom(raw: unknown, where: string): ReelMusicClock {
  const g = raw as Partial<ReelGridInput>;
  if (!g || typeof g.bpm !== "number" || !Array.isArray(g.beats)) throw new Error(`${where}: a beat grid needs bpm and beats.`);
  const beats = g.beats.filter((b) => typeof b === "number" && Number.isFinite(b)).sort((a, b) => a - b);
  const downbeats = Array.isArray(g.downbeats) && g.downbeats.length ? g.downbeats.filter((b) => Number.isFinite(b)) : beats.filter((_, i) => i % 4 === 0);
  return { bpm: g.bpm, beats, downbeats, ...(typeof g.drop === "number" ? { drop: g.drop } : {}), ...(typeof g.stinger === "number" ? { stinger: g.stinger } : {}) };
}

/** Builds the reel into the project: package, import, reviews and (optionally) export. */
export async function buildReel(store: ProjectStore, specInput: ReelSpec, opts: BuildReelOptions = {}): Promise<BuildReelResult> {
  const notes: string[] = [];
  const empty = { cuts_per_minute: 0, median_shot: 0, max_hold: 0, captions: 0, sfx: 0 };
  await store.reload();
  const checked = checkReelSpec(await bindReelAssetPlan(store, specInput));
  if (!checked.ok || !checked.spec) return { ok: false, workspace: "", stats: empty, reviews: {}, problems: checked.problems, issues: checked.problems.filter((p) => p.severity === "error").map((p) => p.message), notes };
  const spec = checked.spec;
  const ffmpeg = (await resolveFfmpeg(opts.ffmpegPath)).path;
  await store.reload();
  const job = opts.target === null ? undefined : opts.target ? undefined : await new ProJobs(store.dir).active().catch(() => undefined);
  const target = opts.target ?? job?.target;
  const ws = await productionWorkspace(store.dir, job?.job_id);
  return withReelBuildLock(ws, () => buildReelInWorkspace(store, spec, opts, ffmpeg, ws, target));
}

async function buildReelInWorkspace(store: ProjectStore, spec: ReelSpec, opts: BuildReelOptions, ffmpeg: string, ws: string, target: ProTarget | undefined): Promise<BuildReelResult> {
  const progress = (s: string) => opts.onProgress?.(s);
  const notes: string[] = [];
  const empty = { cuts_per_minute: 0, median_shot: 0, max_hold: 0, captions: 0, sfx: 0 };
  const media = path.join(ws, "media");
  const references = await referenceOnlyAssetIds(store);
  progress(`Workspace ${ws}`);

  // Narration.
  let narr: Media;
  let ttsWords: ReelWord[] | undefined;
  let narrationRate = 1;
  const narrationRaw = path.join(media, "narration-source.wav");
  const n = spec.narration;
  if ("text" in n) {
    const [extras, windows] = await Promise.all([detectExtras(), detectWindowsSpeech()]);
    const requestedWindowsVoice = n.voice?.replace(/^windows:/i, "");
    const windowsVoice = windows.voices.find((voice) => voice.name.toLowerCase() === requestedWindowsVoice?.toLowerCase());
    let voice: { seconds: number; words: ReelWord[]; voice: string } | undefined;
    let voiceOrigin = "";
    let voiceLicense = "";
    if (extras.local_voice && !windowsVoice && !n.voice?.startsWith("windows:")) {
      progress("Speaking the narration on this computer (Kokoro)");
      try {
        voice = await speakLocal(n.text, narrationRaw, { voice: n.voice ?? "af_heart", speed: n.speed ?? 1.1 });
        voiceOrigin = `Kokoro-82M (voice ${voice.voice}, speed ${n.speed ?? 1.1})`;
        voiceLicense = "Kokoro-82M weights Apache-2.0; output free to use";
      } catch (error) {
        notes.push(`Optional Kokoro voice unavailable: ${(error as Error).message.slice(0, 180)}.`);
      }
    }
    if (!voice && windows.available) {
      progress("Speaking with an installed Windows voice and native word timing");
      const native = await speakWindows(n.text, narrationRaw, { ...(windowsVoice ? { voice: windowsVoice.name } : n.voice?.startsWith("windows:") ? { voice: requestedWindowsVoice } : {}), rate: Math.max(-10, Math.min(10, Math.round(Math.log2(n.speed ?? 1) * 5))) });
      voice = native;
      voiceOrigin = `Windows speech (voice ${native.voice}; word onsets from native speech events)`;
      voiceLicense = native.license;
    }
    if (!voice) throw new Error("No local narration voice is available. On Windows enable an installed desktop speech voice, or provide your own narration file or connected TTS alignment.");
    ttsWords = punctuateWords(voice.words, n.text);
    const limit = target?.duration_seconds ?? spec.duration;
    if (spec.transcript === undefined && limit !== undefined && voice.seconds > limit) {
      // Keep a short musical finish. Preserve the voice's pitch and measure text on the fitted audio.
      const fittedRate = voice.seconds / Math.max(limit * 0.98, limit - 0.35);
      if (fittedRate <= 1.12) {
        narrationRate = fittedRate;
        ttsWords = ttsWords.map((word) => ({ ...word, start: word.start / narrationRate, end: word.end / narrationRate }));
        notes.push(`Generated narration fitted at ${narrationRate.toFixed(3)}× without trimming speech.`);
      }
    }
    narr = { file: narrationRaw, origin: `Generated on this computer with ${voiceOrigin}; loudness normalised to -16 LUFS with FFmpeg`, license: voiceLicense, usage: "generated" };
  } else if ("asset_id" in n) {
    const a = await projectAsset(store, n.asset_id, ["audio", "video"]);
    narr = { file: a.file, origin: `Project asset ${n.asset_id}; loudness normalised to -16 LUFS with FFmpeg`, license: a.license ?? "the person's file (licence not recorded)", usage: "user-supplied", ...(a.source_url ? { source_url: a.source_url } : {}) };
  } else {
    narr = { file: path.resolve(n.file), origin: n.origin ?? `The person's file ${path.basename(n.file)}; loudness normalised to -16 LUFS with FFmpeg`, license: n.license ?? "supplied by the person (licence not stated)", usage: n.license && /generated|apache|cc0|free/i.test(n.license) ? "generated" : "user-supplied" };
  }
  const narrationFile = path.join(media, "narration.wav");
  await assertProductionMediaSource(store, narr.file, references);
  const voiceFilters = [narrationRate === 1 ? "" : `atempo=${narrationRate.toFixed(6)}`, "loudnorm=I=-16:TP=-1.5:LRA=11"].filter(Boolean).join(",");
  await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", narr.file, "-vn", "-af", voiceFilters, "-ar", "48000", narrationFile]);
  const narrationSeconds = r3((await probeMedia(narrationFile, ffmpeg)).duration / 705_600_000);

  // Use the voice generator's real alignment before running another model.
  let timeline: SpeechTimeline | undefined;
  const audio = { path: "media/narration.wav", duration: narrationSeconds };
  if (spec.transcript !== undefined) {
    timeline = importSpeechJson(spec.transcript, audio);
    notes.push(`Word times from the given transcript (${timeline.provider}).`);
  } else if (ttsWords?.length) {
    timeline = importSpeechJson({ words: ttsWords }, audio, { provider: "tts-alignment" });
    notes.push("Word onsets from the voice generator; end boundaries are the next onset or the final audio boundary.");
  } else {
    const measured = await measureReelSpeech(narrationFile, { ...(spec.language ? { language: spec.language } : {}), audioPath: audio.path, ffmpegPath: ffmpeg, onProgress: progress });
    timeline = { ...measured.timeline, audio };
    notes.push(...measured.notes);
  }
  let words: ReelWord[] | undefined;
  if (timeline) {
    timeline.validation = await validateSpeechTimeline(timeline, narrationFile, { ffmpegPath: ffmpeg });
    if (!timeline.validation.ok || timeline.timing === "estimated") {
      const message = timeline.timing === "estimated"
        ? "The supplied word timing is estimated. Measure this narration or supply its TTS alignment before building speech-timed cuts and captions."
        : `The word timing failed validation against this narration. ${timeline.validation.notes.slice(0, 3).join(" ")} Re-measure the same audio or supply a corrected alignment.`;
      return { ok: false, workspace: ws, stats: empty, reviews: {}, problems: [{ severity: "error", kind: "invalid_timing", message }], issues: [message], notes };
    }
    words = timeline.words.map((w) => ({ text: w.text, start: w.start, end: w.end }));
  }

  // Music and its beat grid.
  let music: Media | undefined;
  let clock: ReelMusicClock | undefined;
  const m = spec.music ?? { none: true as const };
  const lastWord = words?.at(-1)?.end ?? narrationSeconds;
  const fps0 = target?.fps ?? spec.stage?.fps ?? 30;
  const total0 = target ? target.duration_seconds : (spec.duration ?? Math.round((narrationSeconds + 1.2) * fps0) / fps0);
  if ("mood" in m) {
    const file = path.join(media, "music.wav");
    const stinger = Math.min(total0 - 1, Math.max(1, lastWord + 0.5));
    const seed = m.seed ?? 7;
    const grid = await writeMusicBed(file, { seconds: total0, mood: m.mood, ...(m.bpm ? { bpm: m.bpm } : {}), stinger, seed });
    clock = gridFrom(grid, "music-bed");
    music = { file, origin: `Original music bed synthesised by LayerStage (music-bed.ts, mood ${m.mood}, ${grid.bpm} BPM, seed ${grid.seed}); no samples`, license: "CC0-1.0", usage: "original" };
  } else if ("file" in m || "asset_id" in m) {
    const src = "file" in m ? { file: path.resolve(m.file) } : await projectAsset(store, m.asset_id, ["audio"]);
    await assertProductionMediaSource(store, src.file, references);
    const file = path.join(media, `music${path.extname(src.file).toLowerCase() || ".wav"}`);
    await copyFile(src.file, file);
    const lic = "file" in m ? m.license : (src as { license?: string }).license;
    music = { file, origin: ("file" in m ? m.origin : undefined) ?? `${"file" in m ? `The person's file ${path.basename(m.file)}` : `Project asset ${m.asset_id}`}`, license: lic ?? "supplied by the person (licence not stated)", usage: lic && /cc0|original|public domain/i.test(lic) ? "original" : "user-supplied" };
    if (m.grid !== undefined) clock = gridFrom(typeof m.grid === "string" ? JSON.parse((await readFile(path.resolve(m.grid), "utf8")).replace(/^\uFEFF/, "")) : m.grid, "music grid");
    else {
      const samples = await decodeAudioMono(file, 22050, Math.ceil(total0 + 1), ffmpeg);
      const c = beatClock(detectBeats(samples, 22050));
      clock = { bpm: c.bpm, beats: c.beats, downbeats: c.downbeats };
      notes.push(`Beat grid measured from the music: ${c.bpm} BPM, ${c.beats.length} beats.`);
    }
  }

  // Pictures, copied per scene with their provenance.
  const images: Record<string, ResolvedImage[]> = {};
  const pictures: { id: string; src: string; name: string; media: Media }[] = [];
  for (const s of spec.segments) {
    const list: ResolvedImage[] = [];
    for (const [k, im] of (s.images ?? []).slice(0, STUDIO_TEMPLATES[s.template].images.max).entries()) {
      let pm: Media;
      if ("asset_id" in im) {
        const a = await projectAsset(store, im.asset_id, ["image"]);
        pm = { file: a.file, origin: `Project asset ${im.asset_id}`, license: a.license ?? "the person's picture (licence not recorded)", usage: "user-supplied", ...(a.source_url ? { source_url: a.source_url } : {}) };
      } else pm = { file: path.resolve(im.file), origin: im.source_url ? `Downloaded from ${im.source_url}` : `The person's file ${path.basename(im.file)}`, license: im.license, usage: /public|nasa|cc0|not copyrighted/i.test(im.license) ? "public-domain" : "licensed", ...(im.author ? { author: im.author } : {}), ...(im.source_url ? { source_url: im.source_url } : {}) };
      const ext = path.extname(pm.file).toLowerCase() || ".jpg";
      await assertProductionMediaSource(store, pm.file, references);
      const name = `${s.id}-${k + 1}${ext}`;
      pictures.push({ id: `img-${s.id}-${k + 1}`.slice(0, 48), src: pm.file, name, media: pm });
      list.push({ src: `img/${name}`, ...(im.focus ? { focus: im.focus } : {}), ...(pm.author ? { credit: pm.author } : {}) });
    }
    images[s.id] = list;
  }

  // Sounds.
  let library: SoundAsset[] | undefined;
  if (spec.sfx !== false) {
    const user: SoundAsset[] = [];
    if (spec.sfx?.library_dir) {
      const dir = path.resolve(spec.sfx.library_dir);
      user.push(...((await readSoundIndex(dir)) ?? (await indexSoundFolder(dir, { source: "user-library", origin: `folder ${dir}`, license: "unknown (not indexed with a licence)", write: false, ffmpegPath: ffmpeg }))));
    }
    const ids = new Set<string>();
    library = [...user.filter(eventSound), ...(await bundledSoundLibrary({ ffmpegPath: ffmpeg }))].map((s) => {
      const id = ids.has(s.id) ? `${s.source}-${s.id}` : s.id;
      ids.add(id);
      return id === s.id ? s : { ...s, id };
    });
  }

  // Narration envelope for the waveform template.
  const rate = 50;
  const samples = await decodeAudioMono(narrationFile, 22050, Math.ceil(narrationSeconds + 1), ffmpeg);
  const hop = 22050 / rate;
  const values: number[] = [];
  for (let i = 0; i * hop < samples.length; i++) {
    let sum = 0;
    const a = Math.floor(i * hop);
    const b = Math.min(samples.length, Math.floor((i + 1) * hop));
    for (let j = a; j < b; j++) sum += samples[j]! * samples[j]!;
    values.push(Math.sqrt(sum / Math.max(1, b - a)));
  }

  const look = resolveLook(spec.look);
  const plan = planReel(spec, { ...(words ? { words, timing: timeline?.provider === "tts-alignment" ? "tts" : "measured" } : {}), narration_seconds: narrationSeconds, ...(clock ? { music: clock } : {}), ...(library ? { library } : {}), envelope: { rate, values }, images, ...(target ? { target } : {}) });
  notes.push(...plan.notes);
  const errors = plan.problems.filter((p) => p.severity === "error");
  if (errors.length) return { ok: false, workspace: ws, stats: { ...empty, ...plan.stats }, reviews: {}, problems: plan.problems, issues: errors.map((e) => e.message), notes };
  // Measure native captions with the very same font files and text layout as
  // export. A longer grammatical phrase must not introduce clipped text.
  if (plan.captions.length) {
    const lib = opts.fontsDir ?? fontsDir();
    if (!lib) throw new Error("The bundled fonts are required to fit the reel's captions.");
    const canvas = new Canvas(1, 1);
    let fitted = 0;
    for (const caption of plan.captions) {
      const font = findLibraryFont(caption.font);
      if (!font) throw new Error(`The caption font "${caption.font}" was not found.`);
      const file = path.join(lib, font.file);
      const family = `ls-caption-${createHash("sha256").update(file).digest("hex").slice(0, 16)}`;
      if (!GlobalFonts.has(family) && !GlobalFonts.registerFromPath(file, family)) throw new Error(`The caption font "${caption.font}" could not be loaded.`);
      const fit = fitCaptionText(canvas.getContext("2d"), { text: caption.text, fontFamily: family, width: plan.stage.width * caption.box[2] / 100, height: plan.stage.height * caption.box[3] / 100, maxSize: caption.size });
      if (!fit.fits) {
        const message = `Caption "${caption.text}" cannot fit its box at a readable size. Shorten the caption or use a larger box.`;
        return { ok: false, workspace: ws, stats: { ...empty, ...plan.stats }, reviews: {}, problems: [...plan.problems, { severity: "error", kind: "caption_layout", message }], issues: [message], notes };
      }
      if (fit.size !== caption.size) { caption.size = fit.size; fitted++; }
    }
    if (fitted) notes.push(`Fitted ${fitted} native captions using their bundled font metrics; word timing is unchanged.`);
  }
  progress(`Plan: ${plan.segments.length} segments, ${plan.subshots.subshots.length} subshots, ${plan.stats.cuts_per_minute} cuts/min, ${plan.captions.length} captions, ${plan.sound.plan?.placements.length ?? 0} sounds`);

  // Scenes.
  for (const sc of plan.scenes) {
    const dir = path.join(ws, "scenes", sc.id);
    await mkdir(path.join(dir, "img"), { recursive: true });
    await copyMotionKit(dir, { force: true });
    await copyStudioTemplate(dir, sc.template);
    const kit = await copyKitFonts(dir, [...new Set([look.display.file, look.body.file])], opts.fontsDir ? { dir: opts.fontsDir } : {});
    const fontOf = (file: string) => kit.find((f) => f.url === `fonts/${file}`)!;
    sc.look.fonts = { display: fontOf(look.display.file), body: fontOf(look.body.file) };
    for (const p of pictures.filter((x) => sc.images.some((im) => im.src === `img/${x.name}`))) await copyFile(p.src, path.join(dir, "img", p.name));
    await writeFile(path.join(dir, "index.html"), sceneHtml(sc));
  }
  if (music) {
    const dest = path.join(media, path.basename(music.file));
    if (path.resolve(music.file) !== path.resolve(dest)) await copyFile(music.file, dest);
    music.file = dest;
  }
  const placements = plan.sound.plan?.placements ?? [];
  const sfxFiles = new Map<string, { id: string; path: string; asset: SoundAsset }>();
  for (const p of placements) {
    if (sfxFiles.has(p.sound)) continue;
    const asset = library!.find((s) => s.id === p.sound)!;
    const id = `sfx-${sfxFiles.size + 1}`;
    const rel = `media/${id}${path.extname(asset.file).toLowerCase()}`;
    await copyFile(asset.file, path.join(ws, rel));
    sfxFiles.set(p.sound, { id, path: rel, asset });
  }
  for (const p of pictures) await copyFile(p.src, path.join(media, p.name));

  // Manifest with provenance for every file.
  const total = plan.duration;
  const lastSpoken = words?.at(-1)?.end ?? narrationSeconds;
  const musicSeconds = music ? r3((await probeMedia(music.file, ffmpeg)).duration / 705_600_000) : 0;
  const bedDuration = r3(Math.min(total, musicSeconds || total));
  // Measure the exporter stems with the same frame-quantized placements/fades
  // production_import will use. A quiet or loud source bed must not receive an arbitrary constant.
  const tpf = TICKS_PER_SECOND / plan.stage.fps;
  const audioTicks = (seconds: number) => Math.round(seconds * plan.stage.fps) * tpf;
  const measuredClip = (id: string, file: string, start: number, seconds: number, sourceStart = 0, volume = 1, fadeOut = 0) => {
    const duration = Math.max(tpf, Math.min(audioTicks(total) - audioTicks(start), audioTicks(seconds)));
    return { node_id: id, asset_id: id, kind: "audio" as const, file, start: audioTicks(start), duration, source_start: audioTicks(sourceStart), volume, fade_in: 0, fade_out: Math.min(audioTicks(fadeOut), Math.floor(duration / 2 / tpf) * tpf) };
  };
  const musicGain = music ? await measureReelMusicGain(ffmpeg,
    measuredClip("vo", narrationFile, 0, Math.min(total, narrationSeconds)),
    measuredClip("bed", music.file, 0, bedDuration, 0, 1, 0.8),
    placements.map((p, i) => measuredClip(`fx-${i + 1}`, path.join(ws, sfxFiles.get(p.sound)!.path), r3(p.start), r3(Math.min(p.duration, total - p.start)), r3(p.source_start ?? 0), r3(Math.min(1, p.volume)))), total) : undefined;
  if (musicGain) {
    await writeFile(path.join(ws, "music-balance.json"), JSON.stringify(musicGain, null, 2));
    notes.push(`Measured music gain ${musicGain.volume.toFixed(4)}; ${musicGain.predicted_under_voice_db !== undefined ? `${musicGain.predicted_under_voice_db.toFixed(2)} dB under speech in voiced windows` : "no measurable speech/music balance"}.`, ...musicGain.limited_by);
  }
  const src = (id: string, kind: "audio" | "image", rel: string, role: string, x: Media) => ({ id, kind, path: rel, role, origin: x.origin.slice(0, 400), license: x.license.slice(0, 200), usage: x.usage, ...(x.author ? { author: x.author.slice(0, 200) } : {}), ...(x.source_url ? { source_url: x.source_url.slice(0, 1000) } : {}) });
  const used = new Set(plan.scenes.map((s) => s.template));
  const manifest = {
    format: "layerstage.production",
    version: 1,
    title: spec.title.slice(0, 120),
    stage: plan.stage,
    duration: total,
    category: target?.category ?? "reel_short",
    producer: { agent: "LayerStage AI Creative Studio (studio reel)", tools: ["layerstage-studio-reel", "motion-kit-v2", ...(timeline ? [timeline.provider] : []), ...("text" in n ? [narr.origin.includes("Windows speech") ? "windows-sapi" : "kokoro"] : []), "ffmpeg"] },
    techniques: [
      ...(plan.captions.length ? ["word-synced-captions"] : []),
      ...(words ? ["cut-before-word"] : []),
      ...(placements.length ? ["purposeful-sfx"] : []),
      ...(music ? ["music-bed-under-voice", "beat-aware-cuts"] : []),
      "kinetic-word-choreography",
      ...([...used].some((t) => ["device-captions", "transcript-edit", "search-grid", "beat-timeline"].includes(t)) ? ["ui-demo-mock"] : []),
      ...(used.has("stat-counter") ? ["data-count-up"] : []),
      ...(look.grade !== "none" ? ["look-grades"] : []),
      ...(look.palette.grain > 0 ? ["film-grain-bloom"] : []),
    ],
    sources: [
      src("narration", "audio", "media/narration.wav", "narration", narr),
      ...(music ? [src("music", "audio", `media/${path.basename(music.file)}`, "music", music)] : []),
      ...[...sfxFiles.values()].map((s) => ({ id: s.id, kind: "audio", path: s.path, role: "sfx", origin: `${s.asset.source === "user-library" ? "The person's sound library" : "LayerStage bundled sound"}: ${s.asset.label} (${s.asset.provenance.origin})`.slice(0, 400), license: s.asset.provenance.license.slice(0, 200), usage: s.asset.source === "user-library" ? "user-supplied" : "original" })),
      ...pictures.map((p) => src(p.id, "image", `media/${p.name}`, "image", p.media)),
    ],
    scenes: plan.scenes.map((sc) => ({
      id: sc.id,
      name: sc.name,
      start: sc.start,
      duration: sc.duration,
      type: "creative",
      renderer: "html",
      source_dir: `scenes/${sc.id}`,
      entry: "index.html",
      params: [{ key: "accent", label: "Accent colour", type: "color", default: sc.look.accent }, { key: "grain", label: "Film grain", type: "number", default: sc.look.palette.grain, min: 0, max: 0.08, step: 0.005 }, ...(sc.template === "editorial-frame" ? [{ key: "framing", label: "Source framing", type: "select", default: sc.framing ?? "overview", options: ["overview", "detail"] }] : []), ...(sc.slots.title && sc.slots.title.length <= 200 ? [{ key: "title", label: "Headline", type: "text", default: sc.slots.title }] : [])],
      technique: `html+motion-kit-v2 studio template ${sc.template}`,
      transition_in: "cut",
    })),
    texts: plan.captions,
    audio: [
      { id: "vo", source: "narration", role: "narration", start: 0, duration: Math.min(total, narrationSeconds), volume: 1 },
      ...(music ? [{ id: "bed", source: "music", role: "music", start: 0, duration: bedDuration, volume: musicGain!.volume, fade_out: 0.8 }] : []),
      ...placements.map((p, i) => ({ id: `fx-${i + 1}`, source: sfxFiles.get(p.sound)!.id, role: "sfx", cue: p.cue.slice(0, 200), start: r3(p.start), duration: r3(Math.min(p.duration, total - p.start)), source_start: r3(p.source_start ?? 0), volume: r3(Math.min(1, p.volume)) })),
    ],
    soundtrack: {
      narration: "One continuous voice track; every segment cuts one frame before its first spoken word.",
      ...(music ? { music: `${clock ? `${clock.bpm} BPM bed` : "Music bed"}; gain ${musicGain!.volume.toFixed(4)}, ${musicGain!.predicted_under_voice_db !== undefined ? `${musicGain!.predicted_under_voice_db!.toFixed(2)} dB under speech in measured voiced windows` : "balance unavailable"} (10 dB target, sample headroom constrained; music-balance.json records method and limits)${clock?.stinger !== undefined ? `, stinger at ${clock.stinger.toFixed(2)} s` : ""}.` } : {}),
      ...(placements.length ? { sfx: "Only where something happens on screen; each sound's measured hit lands on its event." } : {}),
      ...(total - lastSpoken > 1 ? { silences: [{ start: r3(lastSpoken), duration: r3(total - lastSpoken), reason: music ? "The voice ends; the music rings out under the end card." : "The voice ends; the end card holds." }] } : {}),
    },
    build: "packages/engine/src/studio-reel.ts (buildReel) from a reel spec; scenes are motion kit v2 studio templates (motion-kit/templates) with timing data from the speech timeline, the subshot plan and the beat grid.",
  };
  await writeFile(path.join(ws, "manifest.json"), JSON.stringify(manifest, null, 2));
  await writeFile(path.join(ws, "reel-spec.json"), JSON.stringify(spec, null, 2));
  if (timeline) await saveSpeechTimeline(store.dir, "narration", timeline);
  await mkdir(path.join(store.dir, "creative"), { recursive: true });
  await writeFile(path.join(store.dir, "creative", "sound-plan.json"), JSON.stringify({ events: plan.sound.events, placements, skipped: plan.sound.plan?.skipped ?? [] }, null, 2));

  // Import, as production_import does (LayerStage renders each scene; a running Pro job's target is enforced).
  progress("Importing (LayerStage renders every scene)");
  const fdir = opts.fontsDir ?? fontsDir();
  const imp = await importProduction(store, ws, { actor: opts.actor ?? "studio-reel", ...(fdir ? { fontsDir: fdir } : {}), ...(target ? { target } : {}), ...(opts.render ? { render: opts.render } : {}), onProgress: progress });
  const stats = { cuts_per_minute: plan.stats.cuts_per_minute, median_shot: plan.stats.median_shot, max_hold: plan.stats.max_hold, captions: plan.captions.length, sfx: placements.length };
  notes.push(...imp.notes, ...(imp.warnings ?? []));
  if (!imp.ok || !imp.composition_id) return { ok: false, workspace: ws, stats, reviews: {}, problems: plan.problems, issues: imp.issues, notes };
  const comp = imp.composition_id;
  const reviews: BuildReelResult["reviews"] = {};
  if (opts.reviews !== false) {
    progress("Measuring and mastering the imported native audio tracks");
    const mastering = await masterReelAudio(store, comp, { production_id: imp.production_id ?? "", actor: opts.actor ?? "studio-reel", ffmpegPath: ffmpeg });
    await writeFile(path.join(ws, "audio-mastering.json"), JSON.stringify(mastering, null, 2));
    notes.push(...mastering.limitations);
    if (mastering.applied) notes.push(`Applied a measured common gain of +${mastering.plan.gain_db.toFixed(2)} dB to this production's native audio tracks; source files, speech timing and relative track balance are unchanged.`);
    if (mastering.verification_error) throw new Error(`${mastering.verification_error} The saved audio change remains undoable; audio-mastering.json contains its inverse patch.`);
    reviews.audio = mastering.after;
    progress("Reviewing the pictures");
    await store.reload();
    const project: Project = await store.reload();
    const c = findComposition(project, comp);
    const scenes = (c?.kind === "video" ? c.nodes : []).filter((x) => x.type === "video" && x.timing && x.transform.width >= plan.stage.width * 0.9).map((x) => ({ id: x.node_id, start: x.timing!.start / 705_600_000, end: (x.timing!.start + x.timing!.duration) / 705_600_000, name: x.name }));
    reviews.visual = await visualReview(store.dir, project, comp, { scenes, outDir: path.join(store.dir, "creative", "reviews", comp), ffmpegPath: ffmpeg });
  }
  let exported: BuildReelResult["export"];
  if (opts.export) {
    progress("Exporting");
    const project = await store.reload();
    const out = await store.exportPath(`${comp}-r${project.revision}.mp4`);
    const report = await exportVideo(store.dir, project, comp, out, { format: "mp4", label: "ai", ffmpegPath: ffmpeg });
    const sync = await verifyRenderedSync(report.output, placements, { fps: plan.stage.fps, ffmpegPath: ffmpeg });
    exported = { file: report.output, sync: sync.summary };
    await writeFile(path.join(store.dir, "creative", "studio-reel-sync.json"), JSON.stringify(sync, null, 2));
  }
  await writeFile(path.join(store.dir, "creative", "studio-reel.json"), JSON.stringify({ composition_id: comp, workspace: ws, stats, speech: timeline ? { provider: timeline.provider, words: timeline.words.length, validation: timeline.validation } : null, plan: summarizeReelPlan(plan), import: imp, reviews: { audio: reviews.audio, visual: reviews.visual ? { technical: reviews.visual.technical, repeated_compositions: reviews.visual.repeated_compositions, editorial: reviews.visual.editorial, contact_sheet: reviews.visual.contact_sheet } : undefined }, export: exported ?? null, notes }, null, 2));
  return { ok: true, composition_id: comp, ...(imp.production_id ? { production_id: imp.production_id } : {}), creative_scenes: imp.creative_scenes ?? 0, techniques: imp.techniques ?? [], workspace: ws, stats, reviews, ...(exported ? { export: exported } : {}), problems: plan.problems, issues: [], notes };
}
