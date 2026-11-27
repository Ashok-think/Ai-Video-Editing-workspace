/**
 * One colour look across shots: measure each clip's picture, then find the
 * colour adjustments that bring every clip to one target, a preset look or a
 * reference clip. Corrections use only the Adjust fields of the project
 * schema (what adjust_set and filter_apply store: whole numbers, -100 to 100,
 * fade and vignette 0 to 100, `look` naming the preset), and are predicted
 * with the same colour model the renderer draws (CSS brightness, contrast and
 * saturate filters, then the soft-light casts and the fade overlay).
 *
 *   measureLook(file, opts)        mean luma, contrast, saturation, warmth and tint of sampled frames
 *   LOOK_PRESETS                   neutral, warm-film, cool-tech, mono, vivid
 *   matchLook(measured, target)    per-clip corrections and what they are predicted to give
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { TICKS_PER_SECOND, type Adjust } from "@layerstage/core";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { probeMedia } from "./media.ts";

export interface LookStats {
  /** Mean luma (Rec. 709 weights on the sRGB values), 0 to 1. */
  luma: number;
  /** Standard deviation of luma within a frame, 0 to 0.5. */
  contrast: number;
  /** Mean chroma (largest minus smallest of R, G and B), 0 to 1. */
  saturation: number;
  /** Mean R minus B, -1 to 1: positive is warm, negative cool. */
  warmth: number;
  /** Mean G minus the average of R and B, -1 to 1: positive is green, negative magenta. */
  tint: number;
}

export interface LookMeasurement extends LookStats {
  file?: string;
  /** Seconds of the frames measured. */
  times: number[];
  /** A sample of pixels (r, g, b, 0 to 255, one after the other) that matchLook predicts its corrections on. */
  pixels: number[];
}

const STAT_KEYS = ["luma", "contrast", "saturation", "warmth", "tint"] as const;
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const IMAGE = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const SAMPLE_PIXELS = 900;

function statsOf(rgb: ArrayLike<number>, scale = 255): LookStats {
  const n = Math.floor(rgb.length / 3);
  let sy = 0, syy = 0, sc = 0, sw = 0, st = 0;
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3]! / scale, g = rgb[i * 3 + 1]! / scale, b = rgb[i * 3 + 2]! / scale;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sy += y;
    syy += y * y;
    sc += Math.max(r, g, b) - Math.min(r, g, b);
    sw += r - b;
    st += g - (r + b) / 2;
  }
  if (!n) return { luma: 0, contrast: 0, saturation: 0, warmth: 0, tint: 0 };
  const luma = sy / n;
  return { luma, contrast: Math.sqrt(Math.max(0, syy / n - luma * luma)), saturation: sc / n, warmth: sw / n, tint: st / n };
}

function frameAt(ffmpegPath: string, file: string, t: number, width: number, height: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-an", "-sn", "-vf", `scale=${width}:${height}:flags=area,format=rgb24`, "-f", "rawvideo", "pipe:1"];
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const chunks: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`Could not read a frame of ${path.basename(file)} at ${t.toFixed(2)} s: ${err.trim()}`))));
  });
}

/**
 * Measures the look of a video (frames sampled evenly between start and end,
 * seconds of the file) or a picture: mean luma, contrast, saturation, warmth
 * and tint, averaged over the frames, plus a pixel sample for matchLook.
 */
export async function measureLook(file: string, opts: { samples?: number; start?: number; end?: number; ffmpegPath?: string; width?: number } = {}): Promise<LookMeasurement> {
  const width = Math.max(16, Math.min(320, opts.width ?? 96));
  const frames: { t: number; rgb: ArrayLike<number> }[] = [];
  if (IMAGE.has(path.extname(file).toLowerCase())) {
    const image = await loadImage(await readFile(file));
    const w = Math.min(width, image.width);
    const h = Math.max(1, Math.round((image.height * w) / image.width));
    const canvas = new Canvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) rgb.set([rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!], i * 3);
    frames.push({ t: 0, rgb });
  } else {
    const info = await probeMedia(file, opts.ffmpegPath);
    if (!info.video) throw new Error(`${path.basename(file)} has no picture`);
    const ff = await resolveFfmpeg(opts.ffmpegPath);
    const seconds = info.duration / TICKS_PER_SECOND;
    const start = Math.max(0, Math.min(seconds, opts.start ?? 0));
    const end = Math.max(start, Math.min(seconds, opts.end ?? seconds));
    const n = Math.max(1, Math.min(48, Math.round(opts.samples ?? 6)));
    const w = Math.max(2, Math.round(Math.min(width, info.video.width) / 2) * 2);
    const h = Math.max(2, Math.round((info.video.height * w) / info.video.width / 2) * 2);
    for (let k = 0; k < n; k++) {
      const t = start + ((end - start) * (k + 0.5)) / n;
      const rgb = await frameAt(ff.path, file, Math.min(t, Math.max(0, seconds - 0.05)), w, h);
      if (rgb.length >= w * h * 3) frames.push({ t: Math.round(t * 1000) / 1000, rgb: rgb.subarray(0, w * h * 3) });
    }
    if (!frames.length) throw new Error(`Could not read frames of ${path.basename(file)}`);
  }
  const per = frames.map((f) => statsOf(f.rgb));
  const mean = Object.fromEntries(STAT_KEYS.map((k) => [k, r4(per.reduce((s, x) => s + x[k], 0) / per.length)])) as unknown as LookStats;
  const pixelsTotal = frames.reduce((s, f) => s + Math.floor(f.rgb.length / 3), 0);
  const stride = Math.max(1, Math.floor(pixelsTotal / SAMPLE_PIXELS));
  const pixels: number[] = [];
  let k = 0;
  for (const f of frames) for (let i = 0; i < f.rgb.length / 3; i++, k++) if (k % stride === 0) pixels.push(f.rgb[i * 3]!, f.rgb[i * 3 + 1]!, f.rgb[i * 3 + 2]!);
  return { ...mean, file, times: frames.map((f) => f.t), pixels };
}

// ------------------------------------------------------------------ presets

export type LookPresetId = "neutral" | "warm-film" | "cool-tech" | "mono" | "vivid";

export interface LookPreset {
  id: LookPresetId;
  label: string;
  description: string;
  /**
   * What every clip is brought to. luma, warmth, tint and saturation are
   * absolute; contrastScale and saturationScale multiply the clips' common
   * (mean) value. A missing target is the clips' mean, so the shots still agree.
   */
  target: { luma?: number; warmth?: number; tint?: number; saturation?: number; contrastScale?: number; saturationScale?: number };
  /** Fixed finishing settings added to every clip. */
  finish: Pick<Adjust, "fade" | "vignette">;
}

export const LOOK_PRESETS: readonly LookPreset[] = [
  { id: "neutral", label: "Neutral", description: "Balanced exposure, white balance with no cast, the shots' own contrast and colour.", target: { luma: 0.45, warmth: 0, tint: 0 }, finish: {} },
  { id: "warm-film", label: "Warm film", description: "Warm skin, softer contrast, a little less colour, lifted blacks and a light vignette.", target: { luma: 0.44, warmth: 0.07, tint: 0, contrastScale: 0.9, saturationScale: 0.85 }, finish: { fade: 14, vignette: 20 } },
  { id: "cool-tech", label: "Cool tech", description: "Clean cool light, crisp contrast and restrained colour, for tech and product talk.", target: { luma: 0.43, warmth: -0.05, tint: 0, contrastScale: 1.1, saturationScale: 0.9 }, finish: { vignette: 10 } },
  { id: "mono", label: "Mono", description: "Black and white with firm contrast.", target: { luma: 0.44, saturation: 0, contrastScale: 1.15 }, finish: { vignette: 18 } },
  { id: "vivid", label: "Vivid", description: "Brighter, punchier colour and contrast, still natural skin.", target: { luma: 0.47, warmth: 0.015, tint: 0, contrastScale: 1.12, saturationScale: 1.3 }, finish: {} },
];

export function lookPreset(id: string): LookPreset | undefined {
  return LOOK_PRESETS.find((p) => p.id === id);
}

// ------------------------------------------------------------------ the renderer's colour model

const softLight = (cb: number, cs: number) => (cs <= 0.5 ? cb - (1 - 2 * cs) * cb * (1 - cb) : cb + (2 * cs - 1) * ((cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.sqrt(cb)) - cb));
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const WARM = [0xff, 0x8a, 0x1e].map((v) => v / 255) as [number, number, number];
const COOL = [0x1e, 0x78, 0xff].map((v) => v / 255) as [number, number, number];
const MAGENTA = [0xff, 0x2d, 0xc8].map((v) => v / 255) as [number, number, number];
const GREEN = [0x2d, 0xff, 0x7a].map((v) => v / 255) as [number, number, number];
const FADE = 0x4a / 255;

/** Pixels (0 to 255) after an adjustment, as the renderer draws it (without the vignette). Exported for tests. */
export function applyAdjustToPixels(pixels: ArrayLike<number>, a: Adjust): Float64Array {
  const bright = (1 + (a.brightness ?? 0) / 200) * (1 + (a.exposure ?? 0) / 125);
  const contrast = Math.max(0, 1 + (a.contrast ?? 0) / 100 - (a.fade ?? 0) / 300);
  const s = Math.max(0, 1 + (a.saturation ?? 0) / 100);
  const t = a.temperature ?? 0;
  const tint = a.tint ?? 0;
  const cast = t ? { color: t > 0 ? WARM : COOL, alpha: Math.min(1, (Math.abs(t) / 100) * 0.7) } : undefined;
  const hue = tint ? { color: tint > 0 ? MAGENTA : GREEN, alpha: Math.min(1, (Math.abs(tint) / 100) * 0.5) } : undefined;
  const fade = a.fade ? Math.min(1, (a.fade / 100) * 0.5) : 0;
  const out = new Float64Array(Math.floor(pixels.length / 3) * 3);
  for (let i = 0; i < out.length; i += 3) {
    let r = clamp((pixels[i]! / 255) * bright), g = clamp((pixels[i + 1]! / 255) * bright), b = clamp((pixels[i + 2]! / 255) * bright);
    r = clamp((r - 0.5) * contrast + 0.5);
    g = clamp((g - 0.5) * contrast + 0.5);
    b = clamp((b - 0.5) * contrast + 0.5);
    if (s !== 1) {
      const [r0, g0, b0] = [r, g, b];
      r = clamp((0.213 + 0.787 * s) * r0 + (0.715 - 0.715 * s) * g0 + (0.072 - 0.072 * s) * b0);
      g = clamp((0.213 - 0.213 * s) * r0 + (0.715 + 0.285 * s) * g0 + (0.072 - 0.072 * s) * b0);
      b = clamp((0.213 - 0.213 * s) * r0 + (0.715 - 0.715 * s) * g0 + (0.072 + 0.928 * s) * b0);
    }
    for (const layer of [cast, hue]) {
      if (!layer) continue;
      r = (1 - layer.alpha) * r + layer.alpha * softLight(r, layer.color[0]);
      g = (1 - layer.alpha) * g + layer.alpha * softLight(g, layer.color[1]);
      b = (1 - layer.alpha) * b + layer.alpha * softLight(b, layer.color[2]);
    }
    if (fade) {
      r = (1 - fade) * r + fade * (r + FADE - r * FADE);
      g = (1 - fade) * g + fade * (g + FADE - g * FADE);
      b = (1 - fade) * b + fade * (b + FADE - b * FADE);
    }
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
  }
  return out;
}

/** Stats of pixels after an adjustment. Exported for tests. */
export function predictLook(pixels: ArrayLike<number>, a: Adjust): LookStats {
  return statsOf(applyAdjustToPixels(pixels, a), 1);
}

// ------------------------------------------------------------------ matching

export interface LookCorrection {
  index: number;
  file?: string;
  /** Set this as the clip's adjust (adjust_set fields; it replaces what the clip had). */
  adjust: Adjust;
  before: LookStats;
  /** Predicted with LayerStage's colour model, not measured from a render. */
  after: LookStats;
  /** Distance to the target (weighted, in the units of the stats) before and after. */
  error: { before: number; after: number };
}

export interface LookMatch {
  target: LookStats;
  preset?: LookPresetId;
  corrections: LookCorrection[];
}

const SCALE: Record<(typeof STAT_KEYS)[number], number> = { luma: 0.02, contrast: 0.015, saturation: 0.02, warmth: 0.01, tint: 0.01 };
const PARAMS = ["brightness", "contrast", "saturation", "temperature", "tint"] as const;
const LIMIT: Record<(typeof PARAMS)[number], number> = { brightness: 60, contrast: 60, saturation: 100, temperature: 60, tint: 60 };

/** A grey-scale spread of pixels with the given stats, for measurements that came without a pixel sample. */
function syntheticPixels(m: LookStats): number[] {
  const out: number[] = [];
  for (let k = 0; k < 64; k++) {
    const z = ((k + 0.5) / 64 - 0.5) * 3.4;
    const y = m.luma + m.contrast * z * 0.85;
    const c = m.saturation * (k % 2 ? 1 : -1) * 0.5;
    out.push(...[y + m.warmth / 2 - m.tint / 3 + c, y + (2 * m.tint) / 3, y - m.warmth / 2 - m.tint / 3 - c].map((v) => Math.round(clamp(v) * 255)));
  }
  return out;
}

/**
 * Per-clip corrections that bring every measured clip to one target: a
 * preset (by id or object) or a reference clip's stats. Searches whole-number
 * brightness, contrast, saturation, temperature and tint (preferring small
 * values), on top of the preset's fade and vignette, by predicting each
 * candidate on the clip's pixel sample.
 */
export function matchLook(measured: readonly (LookStats & { pixels?: number[]; file?: string })[], target: LookPresetId | LookPreset | LookStats): LookMatch {
  if (!measured.length) throw new Error("Measure at least one clip first");
  const preset = typeof target === "string" ? lookPreset(target) : "id" in target ? target : undefined;
  if (typeof target === "string" && !preset) throw new Error(`Unknown look "${target}". Looks: ${LOOK_PRESETS.map((p) => p.id).join(", ")}`);
  const mean = (k: (typeof STAT_KEYS)[number]) => measured.reduce((s, m) => s + m[k], 0) / measured.length;
  const goal: LookStats = preset
    ? {
        luma: preset.target.luma ?? mean("luma"),
        contrast: mean("contrast") * (preset.target.contrastScale ?? 1),
        saturation: preset.target.saturation ?? mean("saturation") * (preset.target.saturationScale ?? 1),
        warmth: preset.target.warmth ?? mean("warmth"),
        tint: preset.target.tint ?? mean("tint"),
      }
    : { luma: (target as LookStats).luma, contrast: (target as LookStats).contrast, saturation: (target as LookStats).saturation, warmth: (target as LookStats).warmth, tint: (target as LookStats).tint };
  // Mono: colour casts mean nothing once the colour is gone.
  const weights: Record<(typeof STAT_KEYS)[number], number> = { luma: 1, contrast: 1, saturation: 1, warmth: goal.saturation < 0.01 ? 0 : 1, tint: goal.saturation < 0.01 ? 0 : 1 };
  const finish = preset?.finish ?? {};
  const distance = (st: LookStats) => Math.sqrt(STAT_KEYS.reduce((sum, k) => sum + weights[k] * ((st[k] - goal[k]) / SCALE[k]) ** 2, 0));

  const corrections = measured.map((m, index): LookCorrection => {
    const pixels = m.pixels?.length ? m.pixels : syntheticPixels(m);
    const p: Record<(typeof PARAMS)[number], number> = { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 };
    const adjustOf = (q: typeof p): Adjust => ({ ...(preset ? { look: preset.id } : {}), ...Object.fromEntries(PARAMS.filter((k) => q[k] !== 0).map((k) => [k, q[k]])), ...finish });
    const cost = (q: typeof p) => distance(predictLook(pixels, adjustOf(q))) ** 2 + 0.02 * PARAMS.reduce((sum, k) => sum + (q[k] / 25) ** 2, 0);
    let best = cost(p);
    for (const step of [32, 16, 8, 4, 2, 1]) {
      for (let pass = 0, moved = true; moved && pass < 30; pass++) {
        moved = false;
        for (const k of PARAMS) {
          for (const dir of [1, -1]) {
            const v = Math.max(-LIMIT[k], Math.min(LIMIT[k], p[k] + dir * step));
            if (v === p[k]) continue;
            const q = { ...p, [k]: v };
            const c = cost(q);
            if (c < best - 1e-9) {
              best = c;
              p[k] = v;
              moved = true;
            }
          }
        }
      }
    }
    const adjust = adjustOf(p);
    const before = Object.fromEntries(STAT_KEYS.map((k) => [k, r4(m[k])])) as unknown as LookStats;
    const after = predictLook(pixels, adjust);
    const roundStats = Object.fromEntries(STAT_KEYS.map((k) => [k, r4(after[k])])) as unknown as LookStats;
    return { index, ...(m.file ? { file: m.file } : {}), adjust, before, after: roundStats, error: { before: Math.round(distance(predictLook(pixels, {})) * 100) / 100, after: Math.round(distance(after) * 100) / 100 } };
  });
  return { target: Object.fromEntries(STAT_KEYS.map((k) => [k, r4(goal[k])])) as unknown as LookStats, ...(preset ? { preset: preset.id } : {}), corrections };
}
