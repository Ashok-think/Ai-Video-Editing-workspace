/**
 * Measures a reference video into the deterministic half of a Reference Style
 * Profile (see @layerstage/core reference-profile.ts). CPU only, FFmpeg decode.
 *
 * Per sampled frame (128 px wide): brightness, saturation, warmth, change from the
 * previous frame (existing measureFrame), edge energy on an 8x8 grid, and global
 * motion between consecutive frames estimated by block matching the luma image
 * over shifts of up to 6 px and scales of 0.96..1.04.
 *
 * Per shot: camera movement from the median shift and scale rates (static,
 * push-in, pull-out, pan, tilt, handheld when the shift keeps changing sign,
 * subject-motion when pixels change but the frame does not move), where the
 * detail sits, how much of the frame is empty, black-and-white or colour.
 *
 * Also: flashes and black frames, energy per quarter, the hook (first 3 s) and
 * the ending, audio beats and level, one frame per shot and a contact sheet.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  REFERENCE_PROFILE_FORMAT,
  ReferenceStyleProfile,
  TICKS_PER_SECOND,
  nowIso,
  type CameraMove,
  type MeasuredShot,
} from "@layerstage/core";
import { analyzeAudioFile, detectCuts, measureFrame, type FrameStats } from "./analyze.ts";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { probeMedia } from "./media.ts";

const W = 128;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const median = (v: number[]) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};
const quantile = (v: number[], q: number) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

interface Sample {
  t: number;
  stats: FrameStats;
  luma: Float32Array;
  /** Edge energy per cell of an 8x8 grid, row-major. */
  edges: Float32Array;
  /** Global motion from the previous frame: shift in px of this 128-wide image, scale, and residual after alignment. */
  dx: number;
  dy: number;
  scale: number;
  residual: number;
}

function edgeGrid(luma: Float32Array, w: number, h: number): Float32Array {
  const g = new Float32Array(64);
  const counts = new Float32Array(64);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = luma[i + 1]! - luma[i - 1]!;
      const gy = luma[i + w]! - luma[i - w]!;
      const cell = Math.min(7, Math.floor((y / h) * 8)) * 8 + Math.min(7, Math.floor((x / w) * 8));
      g[cell]! += Math.abs(gx) + Math.abs(gy);
      counts[cell]! += 1;
    }
  for (let c = 0; c < 64; c++) g[c] = counts[c] ? g[c]! / counts[c]! : 0;
  return g;
}

/** Mean absolute difference between `cur` and `prev` warped by a shift and a scale about the centre (inner 80% only). */
function alignedDiff(prev: Float32Array, cur: Float32Array, w: number, h: number, dx: number, dy: number, s: number, step = 2): number {
  const cx = w / 2;
  const cy = h / 2;
  let sum = 0;
  let n = 0;
  const x0 = Math.floor(w * 0.1);
  const y0 = Math.floor(h * 0.1);
  for (let y = y0; y < h - y0; y += step)
    for (let x = x0; x < w - x0; x += step) {
      // A point in cur came from (x - dx, y - dy) scaled back about the centre in prev; sampled
      // bilinearly, so sub-pixel shifts and small zooms change the difference smoothly.
      const fx = (x - dx - cx) / s + cx;
      const fy = (y - dy - cy) / s + cy;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) continue;
      const ax = fx - x0;
      const ay = fy - y0;
      const i = y0 * w + x0;
      const v = (prev[i]! * (1 - ax) + prev[i + 1]! * ax) * (1 - ay) + (prev[i + w]! * (1 - ax) + prev[i + w + 1]! * ax) * ay;
      sum += Math.abs(cur[y * w + x]! - v);
      n++;
    }
  return n ? sum / n : 1;
}

/**
 * Global motion between two frames: coarse-to-fine search over shift (px of the 128-wide image,
 * fractional steps) and scale about the centre, minimising the mean absolute luma difference over
 * the inner 80% of the frame. Returns the best alignment and the difference without moving.
 */
function globalMotion(prev: Float32Array, cur: Float32Array, w: number, h: number): { dx: number; dy: number; scale: number; residual: number; still: number } {
  const still = alignedDiff(prev, cur, w, h, 0, 0, 1);
  // Translation of one region, coarse to fine, bilinear.
  const shiftIn = (x0: number, x1: number, y0: number, y1: number) => {
    const diff = (dx: number, dy: number, step: number) => {
      let sum = 0;
      let n = 0;
      for (let y = Math.floor(y0); y < y1; y += step)
        for (let x = Math.floor(x0); x < x1; x += step) {
          const fx = x - dx;
          const fy = y - dy;
          const xi = Math.floor(fx);
          const yi = Math.floor(fy);
          if (xi < 0 || yi < 0 || xi + 1 >= w || yi + 1 >= h) continue;
          const ax = fx - xi;
          const ay = fy - yi;
          const i = yi * w + xi;
          const v = (prev[i]! * (1 - ax) + prev[i + 1]! * ax) * (1 - ay) + (prev[i + w]! * (1 - ax) + prev[i + w + 1]! * ax) * ay;
          sum += Math.abs(cur[y * w + x]! - v);
          n++;
        }
      return n ? sum / n : 1;
    };
    let best = { dx: 0, dy: 0, d: diff(0, 0, 2) };
    for (let dy = -6; dy <= 6; dy += 1) for (let dx = -6; dx <= 6; dx += 1) {
      const d = diff(dx, dy, 2);
      if (d < best.d - 1e-7) best = { dx, dy, d };
    }
    for (const dd of [0.5, 0.25, 0.125]) {
      const c = { ...best };
      for (const dy of [c.dy - dd, c.dy, c.dy + dd]) for (const dx of [c.dx - dd, c.dx, c.dx + dd]) {
        const d = diff(dx, dy, 1);
        if (d < best.d - 1e-7) best = { dx, dy, d };
      }
    }
    return best;
  };
  // A zoom moves opposite halves apart (or together); a pan moves them the same way.
  const L = shiftIn(w * 0.1, w * 0.45, h * 0.1, h * 0.9);
  const R = shiftIn(w * 0.55, w * 0.9, h * 0.1, h * 0.9);
  const Tp = shiftIn(w * 0.1, w * 0.9, h * 0.1, h * 0.45);
  const B = shiftIn(w * 0.1, w * 0.9, h * 0.55, h * 0.9);
  const zx = (R.dx - L.dx) / (w * 0.45);
  const zy = (B.dy - Tp.dy) / (h * 0.45);
  const scale = 1 + (zx + zy) / 2;
  const dx = (L.dx + R.dx) / 2;
  const dy = (Tp.dy + B.dy) / 2;
  return { dx, dy, scale, residual: alignedDiff(prev, cur, w, h, dx, dy, scale), still };
}

async function sampleReference(file: string, ffmpeg: string, fps: number, width: number, height: number): Promise<Sample[]> {
  const h = Math.max(8, Math.round((W * height) / width / 2) * 2);
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", file, "-an", "-sn", "-vf", `fps=${fps},scale=${W}:${h}:flags=area,format=rgb24`, "-f", "rawvideo", "pipe:1"];
  const child = spawn(ffmpeg, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const size = W * h * 3;
  const out: Sample[] = [];
  let pending: Buffer = Buffer.alloc(0);
  let prev: Sample | undefined;
  child.stdout.on("data", (chunk: Buffer) => {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= size) {
      const frame = pending.subarray(0, size);
      const m = measureFrame(frame, W, h, prev ? { luma: prev.luma, hist: histOf(prev.luma) } : undefined);
      const motion = prev ? globalMotion(prev.luma, m.luma, W, h) : { dx: 0, dy: 0, scale: 1, residual: 0, still: 0 };
      const s: Sample = { t: out.length / fps, stats: { t: out.length / fps, ...m.stats }, luma: m.luma, edges: edgeGrid(m.luma, W, h), dx: motion.dx, dy: motion.dy, scale: motion.scale, residual: motion.residual };
      out.push(s);
      prev = s;
      pending = pending.subarray(size);
    }
  });
  let err = "";
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-1000)));
  const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? 1)));
  if (code !== 0 && !out.length) throw new Error(`Could not decode ${path.basename(file)}: ${err.trim()}`);
  return out;
}
function histOf(luma: Float32Array): Float32Array {
  const hist = new Float32Array(16);
  for (let i = 0; i < luma.length; i++) hist[Math.min(15, Math.floor(luma[i]! * 16))]! += 1 / luma.length;
  return hist;
}

function classifyCamera(samples: Sample[], fps: number): { camera: CameraMove; confidence: number; rate: { x: number; y: number; zoom: number } } {
  const inner = samples.slice(1);
  if (inner.length < 3) return { camera: "unknown", confidence: 0.2, rate: { x: 0, y: 0, zoom: 0 } };
  const xs = inner.map((s) => s.dx / W);
  const ys = inner.map((s) => s.dy / W);
  const zs = inner.map((s) => s.scale - 1);
  // Rates per second: shift as a share of the frame width, zoom as scale change.
  const rate = { x: r3(median(xs) * fps), y: r3(median(ys) * fps), zoom: r3(median(zs) * fps) };
  const change = median(inner.map((s) => s.stats.diff));
  const aligned = median(inner.map((s) => s.residual));
  const consistency = (v: number[], m: number) => (m === 0 ? 0 : v.filter((x) => Math.sign(x) === Math.sign(m)).length / v.length);
  const flips = (v: number[]) => v.slice(1).filter((x, i) => x !== 0 && v[i]! !== 0 && Math.sign(x) !== Math.sign(v[i]!)).length / Math.max(1, v.length - 1);
  const az = Math.abs(rate.zoom);
  const pan = Math.max(Math.abs(rate.x), Math.abs(rate.y));
  // A zoom of 3%/s moves the frame edge by 1.5%/s of the width: compare like with like.
  if (az >= 0.025 && az / 2 >= pan * 0.6) return { camera: rate.zoom > 0 ? "push-in" : "pull-out", confidence: r2(0.45 + 0.5 * consistency(zs, rate.zoom)), rate };
  if (pan >= 0.02) {
    const horizontal = Math.abs(rate.x) >= Math.abs(rate.y);
    const m = horizontal ? median(xs) : median(ys);
    // Content moving left (negative shift) means the camera pans right.
    const camera: CameraMove = horizontal ? (rate.x < 0 ? "pan-right" : "pan-left") : rate.y < 0 ? "tilt-down" : "tilt-up";
    return { camera, confidence: r2(0.4 + 0.5 * consistency(horizontal ? xs : ys, m)), rate };
  }
  const jitter = Math.max(flips(xs), flips(ys));
  const moved = median(inner.map((s) => Math.hypot(s.dx, s.dy)));
  if (moved >= 0.5 && jitter > 0.35) return { camera: "handheld", confidence: r2(0.4 + 0.4 * jitter), rate };
  // Pixels change but aligning the frames does not explain it: something moves inside the frame.
  if (change > 0.02 && aligned > change * 0.6) return { camera: "subject-motion", confidence: 0.5, rate };
  return { camera: "static", confidence: r2(change < 0.006 ? 0.85 : 0.6), rate };
}
async function sha256File(file: string): Promise<string> {
  const h = createHash("sha256");
  await new Promise<void>((resolve, reject) => createReadStream(file).on("data", (d) => h.update(d)).on("end", () => resolve()).on("error", reject));
  return h.digest("hex");
}

function run(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const c = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let err = "";
    c.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-800)));
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `${path.basename(bin)} failed`))));
  });
}

export interface ProfileOptions {
  /** Folder for frames and the contact sheet. No pictures when absent. */
  outDir?: string;
  /** Sampling rate for measurements (default 12 fps, at most the file's rate). */
  fps?: number;
  /** Rights statement for the record (who may use the file, for what). */
  rights?: string;
  ffmpegPath?: string;
}

/** Measures a reference into a profile with no interpretation yet. */
export async function measureReferenceProfile(file: string, options: ProfileOptions = {}): Promise<ReferenceStyleProfile> {
  const ff = await resolveFfmpeg(options.ffmpegPath);
  const info = await probeMedia(file, ff.path);
  if (!info.video) throw new Error("The reference has no video stream");
  const seconds = info.duration / TICKS_PER_SECOND;
  const nativeFps = info.video.fps ?? null;
  const fps = Math.max(4, Math.min(options.fps ?? 12, nativeFps ?? 12, 900 / Math.max(1, seconds) + 4));
  const samples = await sampleReference(file, ff.path, fps, info.video.width, info.video.height);
  if (samples.length < 2) throw new Error("Too few frames could be read from the reference");
  const { starts, strength } = detectCuts(samples.map((s) => s.stats), fps, 0.25);
  const shots: MeasuredShot[] = [];
  for (let k = 0; k < starts.length; k++) {
    const a = starts[k]!;
    const b = k + 1 < starts.length ? starts[k + 1]! : samples.length;
    const part = samples.slice(a, b);
    const start = a / fps;
    const end = k + 1 < starts.length ? b / fps : seconds;
    const avg = (f: (s: Sample) => number) => part.reduce((t, s) => t + f(s), 0) / Math.max(1, part.length);
    const cam = classifyCamera(part, fps);
    const edges = new Float32Array(64);
    for (const s of part) for (let c = 0; c < 64; c++) edges[c]! += s.edges[c]! / part.length;
    const total = edges.reduce((t, v) => t + v, 0) || 1;
    let cx = 0;
    let cy = 0;
    for (let c = 0; c < 64; c++) {
      cx += ((c % 8) + 0.5) / 8 * edges[c]!;
      cy += (Math.floor(c / 8) + 0.5) / 8 * edges[c]!;
    }
    const quiet = [...edges].filter((v) => v < total / 64 * 0.35).length / 64;
    const saturation = avg((s) => s.stats.saturation);
    shots.push({
      index: k,
      start: r3(start),
      end: r3(end),
      seconds: r3(end - start),
      brightness: r3(avg((s) => s.stats.brightness)),
      saturation: r3(saturation),
      warmth: r3(Math.max(-1, Math.min(1, avg((s) => s.stats.warmth)))),
      motion: r3(Math.min(1, Math.sqrt(avg((s) => s.stats.diff) / 0.1))),
      camera: cam.camera,
      camera_confidence: cam.confidence,
      camera_rate: cam.rate,
      detail_center: { x: r3(cx / total), y: r3(cy / total) },
      negative_space: r3(quiet),
      black_and_white: saturation < 0.08,
    });
  }
  void strength;
  // Events: flashes (a jump up in brightness that falls back within 3 frames) and black stretches.
  const events: ReferenceStyleProfile["measured"]["events"] = [];
  for (let i = 1; i < samples.length - 1; i++) {
    const b = samples[i]!.stats.brightness;
    const before = samples[i - 1]!.stats.brightness;
    const after = samples[Math.min(samples.length - 1, i + 2)]!.stats.brightness;
    if (b - before > 0.3 && b - after > 0.2) events.push({ at: r3(samples[i]!.t), kind: "flash", seconds: r3(1 / fps), confidence: 0.7 });
  }
  for (let i = 0; i < samples.length; ) {
    if (samples[i]!.stats.brightness >= 0.035) {
      i++;
      continue;
    }
    let j = i;
    while (j < samples.length && samples[j]!.stats.brightness < 0.035) j++;
    events.push({ at: r3(samples[i]!.t), kind: "black", seconds: r3((j - i) / fps), confidence: 0.85 });
    i = j;
  }
  for (const s of shots.slice(1)) events.push({ at: s.start, kind: "hard-cut", seconds: 0, confidence: 0.75 });
  events.sort((x, y) => x.at - y.at);
  const lengths = shots.map((s) => s.seconds);
  const quarters = Array.from({ length: 4 }, (_, q) => {
    const from = (seconds * q) / 4;
    const to = (seconds * (q + 1)) / 4;
    const cuts = shots.slice(1).filter((s) => s.start >= from && s.start < to).length;
    const inside = samples.filter((s) => s.t >= from && s.t < to);
    return { from: r2(from), to: r2(to), cuts_per_minute: r2((cuts / Math.max(0.1, to - from)) * 60), motion: r3(Math.min(1, Math.sqrt((inside.reduce((t, s) => t + s.stats.diff, 0) / Math.max(1, inside.length)) / 0.1))), brightness: r3(inside.reduce((t, s) => t + s.stats.brightness, 0) / Math.max(1, inside.length)) };
  });
  const totalSec = shots.reduce((t, s) => t + s.seconds, 0) || 1;
  const cameraSeconds = new Map<CameraMove, number>();
  for (const shot of shots) cameraSeconds.set(shot.camera, (cameraSeconds.get(shot.camera) ?? 0) + shot.seconds);
  const camera_mix = Object.fromEntries([...cameraSeconds].map(([camera, duration]) => [camera, r3(duration / totalSec)]));
  const audio = info.audio ? await analyzeAudioFile(file, info.duration, { ffmpegPath: ff.path }).catch(() => undefined) : undefined;
  const cutTimes = shots.slice(1).map((s) => s.start);
  const beatTimes = (audio?.beats ?? []).map((b) => b / TICKS_PER_SECOND);
  const beatSync = beatTimes.length && cutTimes.length ? r3(cutTimes.filter((c) => beatTimes.some((b) => Math.abs(b - c) <= 0.08)).length / cutTimes.length) : null;

  let contact: string | undefined;
  if (options.outDir) {
    const framesDir = path.join(options.outDir, "frames");
    await mkdir(framesDir, { recursive: true });
    const every = Math.max(1, Math.ceil(shots.length / 40));
    for (const s of shots.filter((_, i) => i % every === 0)) {
      const name = `shot-${String(s.index).padStart(3, "0")}-${s.start.toFixed(2)}s.jpg`;
      const at = Math.min(seconds - 0.05, (s.start + s.end) / 2);
      try {
        await run(ff.path, ["-hide_banner", "-loglevel", "error", "-y", "-ss", at.toFixed(3), "-i", file, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", path.join(framesDir, name)]);
        s.frame = `frames/${name}`;
      } catch {
        // A missing picture leaves the numbers standing.
      }
    }
    const cols = 6;
    const n = Math.min(36, Math.ceil(seconds));
    const rows = Math.ceil(n / cols);
    contact = "contact-sheet.jpg";
    try {
      await run(ff.path, ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `fps=${(n / seconds).toFixed(4)},scale=240:-2,drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=14:fontcolor=white:box=1:boxcolor=black@0.5,tile=${cols}x${rows}:padding=4:margin=4`, "-frames:v", "1", "-q:v", "4", path.join(options.outDir, contact)]);
    } catch {
      // drawtext needs a font on some builds: retry without time stamps.
      try {
        await run(ff.path, ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `fps=${(n / seconds).toFixed(4)},scale=240:-2,tile=${cols}x${rows}:padding=4:margin=4`, "-frames:v", "1", "-q:v", "4", path.join(options.outDir, contact)]);
      } catch {
        contact = undefined;
      }
    }
  }

  const first3 = shots.filter((s) => s.start > 0 && s.start < 3).length;
  const profile: ReferenceStyleProfile = {
    format: REFERENCE_PROFILE_FORMAT,
    version: 1,
    source: { name: path.basename(file), sha256: await sha256File(file), duration: r3(seconds), width: info.video.width, height: info.video.height, fps: nativeFps, has_audio: Boolean(info.audio), rights: options.rights ?? "Not stated" },
    measured: {
      shots,
      cut_times: cutTimes,
      cuts_per_minute: r2(((shots.length - 1) / Math.max(0.1, seconds)) * 60),
      shot_seconds: { min: r2(Math.min(...lengths)), median: r2(median(lengths)), mean: r2(totalSec / shots.length), max: r2(Math.max(...lengths)), p25: r2(quantile(lengths, 0.25)), p75: r2(quantile(lengths, 0.75)) },
      energy: quarters,
      camera_mix,
      black_and_white_share: r3(shots.filter((s) => s.black_and_white).reduce((t, s) => t + s.seconds, 0) / totalSec),
      events,
      hook: { first_cut: shots[1]?.start ?? null, cuts_in_first_3s: first3, opens_dark: (samples[0]?.stats.brightness ?? 1) < 0.06, first_shot_camera: shots[0]!.camera },
      ending: { last_shot_seconds: shots.at(-1)!.seconds, ends_dark: (samples.at(-1)?.stats.brightness ?? 1) < 0.06, last_shot_camera: shots.at(-1)!.camera },
      audio: audio ? { present: true, bpm: audio.bpm || null, beats: audio.beats.length, rms_dbfs: audio.rms_dbfs, peak_dbfs: audio.peak_dbfs, silences: audio.silences.length, beat_sync: beatSync } : { present: false },
      ...(contact ? { contact_sheet: contact } : {}),
      methods: [
        `Decoded with FFmpeg at ${r2(fps)} fps, ${W} px wide; ${samples.length} frames measured`,
        "Cuts: local peaks of luma-histogram and pixel change above 4x the median (at least 0.28), 0.25 s apart",
        "Camera: block matching of consecutive frames over shifts of +-6 px and scales 0.96-1.04 (inner 80% of the frame); median rate per shot",
        "Detail centre and negative space: Sobel-style edge energy on an 8x8 grid; a cell under 35% of the mean is empty",
        "Black and white: mean saturation under 0.08. Flash: brightness jump over 0.3 that falls back within 3 frames. Black: brightness under 0.035",
        ...(audio ? ["Audio: beats, level and silences from the decoded mono track"] : ["Audio: the file has no audio stream"]),
      ],
    },
    created_at: nowIso(),
  };
  return ReferenceStyleProfile.parse(profile);
}

/** Writes the profile next to its frames. */
export async function saveReferenceProfile(profile: ReferenceStyleProfile, outDir: string): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const file = path.join(outDir, "profile.json");
  await writeFile(file, `${JSON.stringify(ReferenceStyleProfile.parse(profile), null, 2)}\n`);
  return file;
}
