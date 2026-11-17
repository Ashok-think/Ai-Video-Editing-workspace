/**
 * Media analysis for the AI Director: measures the person's real footage and
 * music with FFmpeg, on the CPU, without any model.
 *
 * Video: frames are sampled at a low rate and size (96 px wide), and for each
 * frame we measure brightness, contrast, saturation, warmth, sharpness (mean
 * Laplacian) and change from the previous frame (pixel and histogram
 * difference). Peaks of change are cuts; the stretches between them are
 * shots. Long shots are split into windows so the editor can pick moments.
 * Audio: beats and their strength, peak and RMS level, clipped samples,
 * silences and a loudness envelope.
 *
 * Nothing here says what a shot shows. Descriptions come only from the person
 * (tags) or, later, from a vision model, and are labelled with their source.
 */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { TICKS_PER_SECOND, nowIso, secondsToTicks, type AudioAnalysis, type MediaAnalysis, type ShotCandidate } from "@layerstage/core";
import { detectBeats } from "@layerstage/edits";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { MediaProbeError, decodeAudioMono, extractFramePng, probeMedia } from "./media.ts";

export interface FrameStats {
  t: number;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  sharpness: number;
  /** Mean absolute luma change from the previous frame, 0–1. */
  diff: number;
  /** Half the L1 distance between this and the previous frame's luma histogram, 0–1. */
  hist: number;
}

const W = 96;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** Measures one RGB frame. Exported for tests. */
export function measureFrame(rgb: Uint8Array, width: number, height: number, prev?: { luma: Float32Array; hist: Float32Array }): { stats: Omit<FrameStats, "t">; luma: Float32Array; hist: Float32Array } {
  const n = width * height;
  const luma = new Float32Array(n);
  const hist = new Float32Array(16);
  let sum = 0;
  let sat = 0;
  let warm = 0;
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3]! / 255;
    const g = rgb[i * 3 + 1]! / 255;
    const b = rgb[i * 3 + 2]! / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = y;
    sum += y;
    const max = Math.max(r, g, b);
    sat += max > 0.02 ? (max - Math.min(r, g, b)) / max : 0;
    warm += r - b;
    hist[Math.min(15, Math.floor(y * 16))]! += 1 / n;
  }
  const mean = sum / n;
  let variance = 0;
  for (let i = 0; i < n; i++) variance += (luma[i]! - mean) ** 2;
  let lap = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      lap += Math.abs(4 * luma[i]! - luma[i - 1]! - luma[i + 1]! - luma[i - width]! - luma[i + width]!);
      count++;
    }
  let diff = 0;
  let hd = 0;
  if (prev) {
    for (let i = 0; i < n; i++) diff += Math.abs(luma[i]! - prev.luma[i]!);
    diff /= n;
    for (let b = 0; b < 16; b++) hd += Math.abs(hist[b]! - prev.hist[b]!);
    hd /= 2;
  }
  return {
    stats: {
      brightness: mean,
      contrast: clamp01(Math.sqrt(variance / n) / 0.3),
      saturation: sat / n,
      warmth: Math.max(-1, Math.min(1, (warm / n) * 3)),
      // Mean Laplacian of a 96 px frame: about 0.02 for soft footage, 0.12+ for crisp detail.
      sharpness: clamp01(count ? lap / count / 0.15 : 0),
      diff,
      hist: hd,
    },
    luma,
    hist,
  };
}

/** Samples frames of a video and measures each. At most `maxFrames`, spread over the file. */
export async function sampleFrames(file: string, seconds: number, aspect: number, options: { fps?: number; maxFrames?: number; ffmpegPath?: string; signal?: AbortSignal } = {}): Promise<{ fps: number; frames: FrameStats[] }> {
  const ffmpeg = await resolveFfmpeg(options.ffmpegPath);
  const fps = Math.max(0.5, Math.min(options.fps ?? 6, (options.maxFrames ?? 900) / Math.max(0.5, seconds)));
  const h = Math.max(8, Math.round(W / Math.max(0.2, aspect) / 2) * 2);
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", file, "-an", "-sn", "-vf", `fps=${fps.toFixed(4)},scale=${W}:${h}:flags=area,format=rgb24`, "-f", "rawvideo", "pipe:1"];
  const child = spawn(ffmpeg.path, args, { stdio: ["ignore", "pipe", "pipe"] });
  const abort = () => child.kill("SIGKILL");
  options.signal?.addEventListener("abort", abort, { once: true });
  const size = W * h * 3;
  const frames: FrameStats[] = [];
  let pending: Buffer = Buffer.alloc(0);
  let prev: { luma: Float32Array; hist: Float32Array } | undefined;
  let err = "";
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
  child.stdout.on("data", (chunk: Buffer) => {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= size) {
      const m = measureFrame(pending.subarray(0, size), W, h, prev);
      frames.push({ t: frames.length / fps, ...m.stats });
      prev = { luma: m.luma, hist: m.hist };
      pending = pending.subarray(size);
    }
  });
  const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? 1)));
  options.signal?.removeEventListener("abort", abort);
  if (options.signal?.aborted) throw new Error("Analysis cancelled");
  if (code !== 0 && !frames.length) throw new MediaProbeError(`Could not decode frames of ${path.basename(file)}${err.trim() ? `: ${err.trim()}` : ""}`);
  return { fps, frames };
}

/**
 * Cut points from frame changes: a frame whose change is a local peak and
 * clearly above the clip's usual change. At least `minShot` seconds apart.
 * Returns frame indices where a new shot starts (always including 0).
 */
export function detectCuts(frames: FrameStats[], fps: number, minShot = 0.4): { starts: number[]; strength: number[] } {
  const score = frames.map((f) => Math.max(f.hist, f.diff * 2.2));
  const sorted = [...score].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const limit = Math.max(0.28, median * 4);
  const starts = [0];
  const strength = [1];
  for (let i = 1; i < frames.length; i++) {
    const s = score[i]!;
    if (s < limit) continue;
    if (s < (score[i - 1] ?? 0) || s < (score[i + 1] ?? 0)) continue;
    if ((i - starts.at(-1)!) / fps < minShot) {
      // Keep the stronger of two close peaks.
      if (s > strength.at(-1)! && starts.length > 1) {
        starts[starts.length - 1] = i;
        strength[strength.length - 1] = clamp01(s);
      }
      continue;
    }
    starts.push(i);
    strength.push(clamp01(s));
  }
  return { starts, strength };
}

function average(frames: FrameStats[], key: keyof FrameStats): number {
  return frames.length ? frames.reduce((a, f) => a + (f[key] as number), 0) / frames.length : 0;
}

export interface AnalyzeOptions {
  ffmpegPath?: string;
  /** Folder for thumbnails (creative/thumbs). No thumbnails when absent. */
  thumbsDir?: string;
  /** The person's tags for the asset. */
  tags?: string[];
  /** Longest window a shot candidate may be before it is split, in seconds. */
  maxWindow?: number;
  signal?: AbortSignal;
  onProgress?: (detail: string) => void;
}

/** Analyses one video file into shot candidates with measurements and thumbnails. */
export async function analyzeVideo(file: string, asset: { asset_id: string; sha256: string }, options: AnalyzeOptions = {}): Promise<MediaAnalysis> {
  const info = await probeMedia(file, options.ffmpegPath);
  if (!info.video) throw new MediaProbeError(`${path.basename(file)} has no video stream`);
  const seconds = info.duration / TICKS_PER_SECOND;
  const { fps, frames } = await sampleFrames(file, seconds, info.video.width / info.video.height, options);
  if (!frames.length) throw new MediaProbeError(`No frames could be read from ${path.basename(file)}`);
  options.onProgress?.(`${frames.length} frames measured at ${fps.toFixed(1)} fps`);
  const { starts, strength } = detectCuts(frames, fps);
  const maxWindow = options.maxWindow ?? 3.2;
  const shots: ShotCandidate[] = [];
  for (let s = 0; s < starts.length; s++) {
    const a = starts[s]!;
    const b = s + 1 < starts.length ? starts[s + 1]! : frames.length;
    const t0 = a / fps;
    const t1 = s + 1 < starts.length ? b / fps : seconds;
    // Split long shots into windows of about maxWindow seconds, so moments inside them can be chosen.
    const pieces = Math.max(1, Math.round((t1 - t0) / maxWindow));
    for (let p = 0; p < pieces; p++) {
      const w0 = t0 + ((t1 - t0) * p) / pieces;
      const w1 = t0 + ((t1 - t0) * (p + 1)) / pieces;
      if (w1 - w0 < 0.3) continue;
      const part = frames.filter((f) => f.t >= w0 && f.t < w1);
      const inner = part.filter((f, i) => i > 0 || p > 0);
      const id = `${asset.asset_id}-s${s + 1}${pieces > 1 ? String.fromCharCode(97 + Math.min(25, p)) : ""}`.slice(0, 80);
      shots.push({
        shot_id: id.replace(/[^a-z0-9_-]/g, "-"),
        asset_id: asset.asset_id,
        start: secondsToTicks(w0),
        end: Math.min(info.duration, secondsToTicks(w1)),
        brightness: round3(clamp01(average(part, "brightness"))),
        contrast: round3(clamp01(average(part, "contrast"))),
        sharpness: round3(clamp01(average(part, "sharpness"))),
        saturation: round3(clamp01(average(part, "saturation"))),
        warmth: round3(Math.max(-1, Math.min(1, average(part, "warmth")))),
        // Square root of the mean in-shot change, so slow drifts and busy flicker both stay distinguishable; 0.1 change reads as 1.
        motion: round3(clamp01(Math.sqrt(average(inner.length ? inner : part, "diff") / 0.1))),
        dark_share: round3(part.length ? part.filter((f) => f.brightness < 0.04).length / part.length : 0),
        cut_strength: round3(p === 0 ? strength[s]! : 0),
        tags: [...(options.tags ?? [])].slice(0, 20),
      });
    }
  }
  if (options.thumbsDir) {
    await mkdir(options.thumbsDir, { recursive: true });
    for (const shot of shots.slice(0, 80)) {
      if (options.signal?.aborted) throw new Error("Analysis cancelled");
      const mid = (shot.start + shot.end) / 2 / TICKS_PER_SECOND;
      try {
        const png = await extractFramePng(file, Math.min(seconds - 0.05, mid), 320, options.ffmpegPath);
        const img = await loadImage(png);
        const c = new Canvas(img.width, img.height);
        c.getContext("2d").drawImage(img, 0, 0);
        const name = `${shot.shot_id}.jpg`;
        await writeFile(path.join(options.thumbsDir, name), await c.encode("jpeg", 72));
        shot.thumb = `thumbs/${name}`;
      } catch {
        // A thumbnail is a convenience; the measurements stand without it.
      }
    }
  }
  return {
    schema_version: 1,
    asset_id: asset.asset_id,
    sha256: asset.sha256,
    kind: "video",
    duration: info.duration,
    width: info.video.width,
    height: info.video.height,
    sample_fps: round3(fps),
    frames_inspected: frames.length,
    shots,
    ...(info.audio ? { audio: await analyzeAudioFile(file, info.duration, options).catch(() => undefined) } : {}),
    methods: [
      `Frames sampled at ${fps.toFixed(2)} fps, ${W} px wide, decoded with FFmpeg`,
      "Brightness: mean Rec.709 luma; contrast: luma standard deviation; saturation: mean (max−min)/max; warmth: mean red minus blue",
      "Sharpness: mean absolute Laplacian of luma; motion: mean frame-to-frame luma change inside the shot",
      "Cuts: local peaks of histogram and pixel change above 4× the clip median (at least 0.28), 0.4 s apart",
      `Shots longer than ${maxWindow} s are split into equal windows`,
    ],
    analyzed_at: nowIso(),
  };
}

const dbfs = (v: number) => (v > 0 ? Math.round(20 * Math.log10(v) * 10) / 10 : -200);

/** Measures the sound of a file: beats, level, clipping, silences and a loudness envelope. */
export async function analyzeAudioFile(file: string, durationTicks: number, options: AnalyzeOptions = {}): Promise<AudioAnalysis> {
  const rate = 22050;
  const seconds = Math.min(600, durationTicks / TICKS_PER_SECOND);
  const samples = await decodeAudioMono(file, rate, Math.ceil(seconds), options.ffmpegPath);
  const beats = detectBeats(samples, rate);
  const sortedStrength = [...beats.strength].sort((a, b) => a - b);
  const strongLimit = sortedStrength[Math.floor(sortedStrength.length * 0.75)] ?? 1;
  let peak = 0;
  let sq = 0;
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]!);
    if (v > peak) peak = v;
    if (v >= 0.999) clipped++;
    sq += v * v;
  }
  const half = Math.floor(rate / 2);
  const env: number[] = [];
  for (let i = 0; i < samples.length; i += half) {
    let s = 0;
    const end = Math.min(samples.length, i + half);
    for (let j = i; j < end; j++) s += samples[j]! * samples[j]!;
    env.push(Math.sqrt(s / Math.max(1, end - i)));
  }
  const maxEnv = Math.max(1e-9, ...env);
  const silences: { start: number; end: number }[] = [];
  let runStart = -1;
  env.forEach((v, i) => {
    const quiet = dbfs(v) < -45;
    if (quiet && runStart < 0) runStart = i;
    if ((!quiet || i === env.length - 1) && runStart >= 0) {
      const end = quiet ? i + 1 : i;
      if ((end - runStart) * 0.5 >= 1) silences.push({ start: secondsToTicks(runStart * 0.5), end: Math.min(durationTicks, secondsToTicks(end * 0.5)) });
      runStart = -1;
    }
  });
  return {
    bpm: Math.round(beats.bpm * 10) / 10,
    beats: beats.beats.slice(0, 20000).map((t) => secondsToTicks(t)),
    strong_beats: beats.beats.filter((_, i) => (beats.strength[i] ?? 0) >= strongLimit).map((t) => secondsToTicks(t)),
    peak_dbfs: dbfs(peak),
    rms_dbfs: dbfs(Math.sqrt(sq / Math.max(1, samples.length))),
    clipped_samples: clipped,
    silences: silences.slice(0, 2000),
    envelope: env.slice(0, 8000).map((v) => round3(v / maxEnv)),
  };
}

/** Analyses an audio asset. */
export async function analyzeAudio(file: string, asset: { asset_id: string; sha256: string }, options: AnalyzeOptions = {}): Promise<MediaAnalysis> {
  const info = await probeMedia(file, options.ffmpegPath);
  return {
    schema_version: 1,
    asset_id: asset.asset_id,
    sha256: asset.sha256,
    kind: "audio",
    duration: info.duration,
    sample_fps: 1,
    frames_inspected: 0,
    shots: [],
    audio: await analyzeAudioFile(file, info.duration, options),
    methods: ["Mono 22.05 kHz decode with FFmpeg; beats from onset strength autocorrelation (70–180 BPM); levels from samples; silence below −45 dBFS for 1 s or more"],
    analyzed_at: nowIso(),
  };
}
