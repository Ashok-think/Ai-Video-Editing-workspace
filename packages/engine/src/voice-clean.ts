/**
 * Voice cleanup for a speech recording, measured before and after.
 *
 *   cleanVoice(input, output, opts)
 *       FFmpeg highpass at 70 Hz, afftdn with its noise floor set from the
 *       measured level of the pauses (and its noise profile sampled in the
 *       longest pause), a gentle de-esser and compressor, then loudnorm to
 *       -16 LUFS in two passes (one fixed gain when the true peak allows).
 *       Writes a mono 48 kHz WAV (16-bit) or FLAC.
 *
 * Levels are the RMS of 10 ms windows at 48 kHz, in dBFS. The noise floor is
 * measured in the pauses of the speech timeline when one is given (the gaps
 * between words, minus any sound voicedRegions finds in them), else in the
 * quiet regions between voicedRegions, else in the quietest tenth of the
 * audio. The speech level is measured in the voiced regions of the original.
 * The cleaned file is measured over the same spans, so before and after
 * compare like with like.
 *
 * The cleaned file is rejected, and the original kept (nothing is written to
 * output), when
 * - the repair filters (highpass, afftdn, de-esser; measured before the
 *   compressor and loudnorm change the level on purpose) lower the energy in
 *   the voiced regions by more than 3 dB beyond what the noise they removed
 *   accounts for, or
 * - the timeline's coverage (validateSpeechTimeline: the share of the voiced
 *   audio that has words on it) drops.
 */
import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TICKS_PER_SECOND, type SpeechTimeline } from "@layerstage/core";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { probeMedia } from "./media.ts";
import { validateSpeechTimeline, voicedRegions } from "./speech.ts";

const RATE = 48000;
/** Seconds per level window. */
const WIN = 0.01;
const HIGHPASS_HZ = 70;
const MAX_MEASURE_SECONDS = 1800;
/** Least pause time that makes a noise estimate, seconds. */
const MIN_NOISE_SECONDS = 0.25;
/** afftdn takes away its full noise_reduction when its noise floor is about this far above the measured RMS of the noise (white noise at 48 kHz). */
const FLOOR_OFFSET_DB = 4;
/** Coverage is rounded to 3 decimals; a drop smaller than this is rounding, not lost words. */
const COVERAGE_EPSILON = 0.002;
const DEESSER = "deesser=i=0.4:m=0.4:f=0.5:s=o";

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const db = (power: number) => (power > 1e-12 ? 10 * Math.log10(power) : -120);

export interface VoiceCleanOptions {
  /** The input's speech timeline: its pauses give the noise estimate, and its coverage must not drop. */
  timeline?: Pick<SpeechTimeline, "words" | "audio" | "timing">;
  /** Integrated loudness of the result, LUFS (default -16). */
  targetLufs?: number;
  /** True-peak ceiling, dBTP (default -1.5). */
  truePeakDb?: number;
  /** How much afftdn lowers the noise, dB (default 12). */
  noiseReductionDb?: number;
  /** afftdn's noise floor in dBFS instead of the one set from the measured pauses. */
  noiseFloorDb?: number;
  /** Most speech energy the repair may take beyond the removed noise, dB (default 3). */
  maxSpeechLossDb?: number;
  ffmpegPath?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface VoiceLevels {
  /** RMS of the pauses, dBFS. */
  noise_floor_db: number;
  /** RMS of the voiced regions, dBFS. */
  speech_level_db: number;
  /** speech_level_db - noise_floor_db: how far the voice stands above the noise. */
  gap_db: number;
}

export interface VoiceCleanResult {
  /** False: the cleanup would hurt the speech, so nothing was written and the original stays as it is. */
  accepted: boolean;
  input: string;
  /** The cleaned file, when accepted. */
  output?: string;
  /** Why the cleaned file was rejected. */
  rejected?: string[];
  before: VoiceLevels;
  /** The cleaned file, measured over the same spans (also when rejected). */
  after: VoiceLevels;
  /** after.gap_db - before.gap_db. */
  gap_gain_db: number;
  /** What highpass, afftdn and the de-esser did, before any level change. */
  repair: {
    /** How much the pauses got quieter, dB. */
    noise_drop_db: number;
    /** How much the voiced regions got quieter, dB (negative: louder). */
    speech_drop_db: number;
    /** The speech drop beyond what removing the measured noise explains, dB: the speech the filters took. */
    speech_loss_db: number;
  };
  /** validateSpeechTimeline coverage of the original and the cleaned file, when a timeline was given. */
  coverage?: { before: number; after: number };
  noise: {
    /** Where the noise was measured. */
    source: "timeline-pauses" | "quiet-regions" | "quietest-windows";
    seconds: number;
    /** The span afftdn sampled its noise profile from, seconds. */
    profile?: [number, number];
  };
  voiced_seconds: number;
  /** Seconds measured (the first 30 minutes at most); the whole file is cleaned. */
  measured_seconds: number;
  loudness: { target_lufs: number; integrated_lufs: number; true_peak_dbtp: number; normalization: string };
  settings: { highpass_hz: number; noise_floor_db: number; noise_reduction_db: number; deesser: string; compressor: string };
  /** The FFmpeg filters, in order. */
  filters: string[];
  seconds: number;
  ms: number;
}

// ------------------------------------------------------------------ FFmpeg

interface Run {
  ffmpeg: string;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
}

/** Runs FFmpeg; resolves with stderr (where loudnorm prints its JSON). */
function ffmpegRun(run: Run, args: string[], loglevel = "error"): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(run.ffmpeg, ["-hide_banner", "-nostdin", "-nostats", "-loglevel", loglevel, ...args], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-64000)));
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, run.timeoutMs ?? 30 * 60_000);
    run.signal?.addEventListener("abort", kill, { once: true });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      run.signal?.removeEventListener("abort", kill);
      if (run.signal?.aborted) reject(new Error("Cancelled"));
      else if (code !== 0) reject(new Error(`FFmpeg failed (${code}): ${err.trim().split("\n").slice(-3).join(" ")}`));
      else resolve(err);
    });
  });
}

/** Mean square of each 10 ms window of a file's sound, mono at 48 kHz, read as a stream. */
function windowPowers(run: Run, file: string, maxSeconds: number): Promise<Float64Array> {
  const per = Math.round(RATE * WIN);
  return new Promise((resolve, reject) => {
    const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-i", file, "-map", "0:a:0", "-vn", "-sn", "-t", String(maxSeconds), "-ac", "1", "-ar", String(RATE), "-f", "f32le", "pipe:1"];
    const child = spawn(run.ffmpeg, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const out: number[] = [];
    let sum = 0;
    let count = 0;
    let carry: Buffer = Buffer.alloc(0);
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => {
      const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const n = Math.floor(buf.length / 4);
      for (let i = 0; i < n; i++) {
        const v = buf.readFloatLE(i * 4);
        sum += v * v;
        if (++count === per) {
          out.push(sum / per);
          sum = 0;
          count = 0;
        }
      }
      carry = Buffer.from(buf.subarray(n * 4));
    });
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`Could not read the sound of ${path.basename(file)}: ${err.trim()}`));
      if (count > per / 2) out.push(sum / count);
      resolve(Float64Array.from(out));
    });
  });
}

const delays = new Map<string, Promise<number>>();

/**
 * Samples afftdn delays its output by at 48 kHz (half its FFT window: 1200
 * with FFmpeg 7 to 9), measured once per FFmpeg binary with an impulse, so
 * the cleaned voice can be put back in sync with the picture.
 */
function afftdnDelay(run: Run): Promise<number> {
  let found = delays.get(run.ffmpeg);
  if (!found) {
    found = new Promise<number>((resolve, reject) => {
      const at = RATE / 2;
      const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", `aevalsrc=if(eq(n\\,${at})\\,0.5\\,0):s=${RATE}:d=1`, "-af", "afftdn=nr=12:nf=-80", "-f", "f32le", "pipe:1"];
      const child = spawn(run.ffmpeg, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
      const chunks: Buffer[] = [];
      child.stdout.on("data", (c: Buffer) => chunks.push(c));
      child.on("error", reject);
      child.on("close", (code) => {
        const buf = Buffer.concat(chunks);
        let peak = -1;
        let best = 0;
        for (let i = 0; i + 4 <= buf.length; i += 4) {
          const v = Math.abs(buf.readFloatLE(i));
          if (v > best) [best, peak] = [v, i / 4];
        }
        if (code !== 0 || peak < at) return reject(new Error("Could not measure afftdn's delay"));
        resolve(peak - at);
      });
    });
    found.catch(() => delays.delete(run.ffmpeg));
    delays.set(run.ffmpeg, found);
  }
  return found;
}

/** The last JSON object FFmpeg's loudnorm printed. */
function loudnormJson(stderr: string): Record<string, string> {
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("loudnorm printed no measurements");
  return JSON.parse(stderr.slice(start, end + 1)) as Record<string, string>;
}

// ------------------------------------------------------------------ spans

type Span = [number, number];

function merge(spans: Span[]): Span[] {
  const sorted = spans.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: Span[] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** [from, to] minus the spans. */
function complement(spans: Span[], from: number, to: number): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const [a, b] of merge(spans)) {
    if (a > at) out.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
    if (at >= to) break;
  }
  if (at < to) out.push([at, to]);
  return out.filter(([a, b]) => b > a);
}

const pad = (spans: Span[], by: number): Span[] => merge(spans.map(([a, b]) => [a - by, b + by]));
const total = (spans: Span[]) => spans.reduce((s, [a, b]) => s + b - a, 0);

/** Window k covers [k, k + 1) * WIN seconds; it belongs to a span when it lies wholly inside it. */
function maskOf(spans: Span[], windows: number): Uint8Array {
  const mask = new Uint8Array(windows);
  for (const [a, b] of spans) {
    for (let k = Math.max(0, Math.ceil(a / WIN - 1e-9)); k < windows && (k + 1) * WIN <= b + 1e-9; k++) mask[k] = 1;
  }
  return mask;
}

/** Mean power of the masked windows (windows past the end of `powers` are left out). */
function meanPower(powers: Float64Array, mask: Uint8Array): number {
  let sum = 0;
  let n = 0;
  for (let k = 0; k < mask.length && k < powers.length; k++) {
    if (!mask[k]) continue;
    sum += powers[k]!;
    n++;
  }
  return n ? sum / n : 0;
}

const levels = (noise: number, speech: number): VoiceLevels => ({ noise_floor_db: r2(db(noise)), speech_level_db: r2(db(speech)), gap_db: r2(db(speech) - db(noise)) });

// ------------------------------------------------------------------ cleaning

/**
 * Cleans a voice recording (audio, or the sound of a video) into `output`
 * (.wav or .flac): see the module comment for the filters, the measurements
 * and when the result is rejected. With a rejected result nothing is written
 * to `output`.
 */
export async function cleanVoice(input: string, output: string, opts: VoiceCleanOptions = {}): Promise<VoiceCleanResult> {
  const t0 = Date.now();
  const ext = path.extname(output).toLowerCase();
  if (ext !== ".wav" && ext !== ".flac") throw new Error("The cleaned voice is written as WAV or FLAC: give an output path ending in .wav or .flac");
  if (path.resolve(output).toLowerCase() === path.resolve(input).toLowerCase()) throw new Error("Write the cleaned voice to a new file; the original is kept");
  const ff = await resolveFfmpeg(opts.ffmpegPath);
  const run: Run = { ffmpeg: ff.path, signal: opts.signal, timeoutMs: opts.timeoutMs };
  const info = await probeMedia(input, opts.ffmpegPath);
  if (!info.audio) throw new Error(`${path.basename(input)} has no sound`);
  const seconds = info.duration / TICKS_PER_SECOND;
  const measured = Math.min(seconds, MAX_MEASURE_SECONDS);
  const target = Math.max(-40, Math.min(-8, opts.targetLufs ?? -16));
  const truePeak = Math.max(-9, Math.min(0, opts.truePeakDb ?? -1.5));
  const maxLoss = opts.maxSpeechLossDb ?? 3;

  // Where the voice is, and where only the noise is.
  const voiced: Span[] = (await voicedRegions(input, { ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}), maxSeconds: Math.ceil(measured) + 1 })).map(([a, b]) => [a, b]);
  const powers0 = await windowPowers(run, input, Math.ceil(measured) + 1);
  const windows = powers0.length;
  let source: VoiceCleanResult["noise"]["source"] = "quiet-regions";
  let quiet: Span[] = [];
  const words = (opts.timeline?.words ?? []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.text.trim());
  if (words.length) {
    const gaps = complement(pad(words.map((w) => [w.start, Math.max(w.start, w.end)]), 0.06), 0, measured);
    // Breaths and untranscribed sounds in the gaps are not the noise floor.
    const clear = complement(pad(voiced, 0.03), 0, measured).flatMap(([a, b]) => gaps.map(([c, d]): Span => [Math.max(a, c), Math.min(b, d)])).filter(([a, b]) => b - a >= 0.08);
    quiet = total(clear) >= MIN_NOISE_SECONDS ? clear : gaps.filter(([a, b]) => b - a >= 0.08);
    source = "timeline-pauses";
  }
  if (total(quiet) < MIN_NOISE_SECONDS) {
    quiet = complement(pad(voiced, 0.05), 0, measured).filter(([a, b]) => b - a >= 0.08);
    source = "quiet-regions";
  }
  const speechMask = maskOf(voiced, windows);
  let noiseMask = maskOf(quiet, windows);
  if (total(quiet) < MIN_NOISE_SECONDS || !noiseMask.some(Boolean)) {
    // No pauses: the quietest tenth of the windows outside the voice (or of all of them).
    const pool = [...powers0.keys()].filter((k) => !speechMask[k]);
    const from = pool.length >= 25 ? pool : [...powers0.keys()];
    const quietest = from.sort((a, b) => powers0[a]! - powers0[b]!).slice(0, Math.max(1, Math.round(from.length / 10)));
    noiseMask = new Uint8Array(windows);
    for (const k of quietest) noiseMask[k] = 1;
    quiet = [];
    source = "quietest-windows";
  }
  const voicedSeconds = speechMask.reduce((s, v) => s + v, 0) * WIN;
  if (voicedSeconds < 0.2) throw new Error(`No speech found in ${path.basename(input)}: nothing to clean`);
  const n0 = meanPower(powers0, noiseMask);
  const s0 = meanPower(powers0, speechMask);
  const before = levels(n0, s0);

  // The filters.
  const noiseFloor = Math.round(Math.max(-80, Math.min(-20, opts.noiseFloorDb ?? before.noise_floor_db + FLOOR_OFFSET_DB)));
  const reduction = Math.max(1, Math.min(40, opts.noiseReductionDb ?? 12));
  const longest = [...quiet].sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
  const profile: Span | undefined = longest && longest[1] - longest[0] >= 0.3 ? [r3(longest[0] + 0.02), r3(Math.min(longest[1] - 0.02, longest[0] + 3))] : undefined;
  const threshold = Math.round(Math.max(-50, Math.min(-6, before.speech_level_db + 4)));
  const compressor = `acompressor=threshold=${threshold}dB:ratio=2:attack=15:release=150:knee=4:detection=rms`;
  // afftdn answers late by half its window: pad the end, then trim the start, so the voice stays in sync and keeps its last syllable.
  const delay = await afftdnDelay(run);
  const denoise = [
    ...(delay ? [`apad=pad_len=${delay}`] : []),
    ...(profile ? [`asendcmd=c='${profile[0]} afftdn@voice sn start; ${profile[1]} afftdn@voice sn stop'`] : []),
    `afftdn@voice=nf=${noiseFloor}:nr=${reduction}`,
    ...(delay ? [`atrim=start_sample=${delay}`, "asetpts=PTS-STARTPTS"] : []),
  ];
  const repair = ["aformat=channel_layouts=mono", `aresample=${RATE}`, "asetpts=PTS-STARTPTS", `highpass=f=${HIGHPASS_HZ}`, ...denoise, DEESSER];

  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-voice-"));
  try {
    const repaired = path.join(dir, "repaired.wav");
    const cleaned = path.join(dir, `cleaned${ext}`);
    await ffmpegRun(run, ["-y", "-i", input, "-map", "0:a:0", "-vn", "-sn", "-af", repair.join(","), "-c:a", "pcm_f32le", repaired]);
    const powers1 = await windowPowers(run, repaired, Math.ceil(measured) + 1);
    const n1 = meanPower(powers1, noiseMask);
    const s1 = meanPower(powers1, speechMask);
    // With the speech untouched, the voiced windows lose only the noise that was in them.
    const expected = Math.max(s0 - n0, s0 * 1e-3) + n1;
    const speechLoss = r2(db(expected) - db(s1));

    // Level: the compressor, then loudnorm measured in a first pass and applied as one gain in a second.
    // When that gain would push the true peak over the ceiling, a limiter (delay compensated) takes the few
    // peaks off first, so loudnorm can still use one gain instead of riding it.
    const norm = `loudnorm=I=${target}:TP=${truePeak}:LRA=11`;
    const measure = async (chain: string[]) => loudnormJson(await ffmpegRun(run, ["-i", repaired, "-af", [...chain, `${norm}:print_format=json`].join(","), "-f", "null", "-"], "info"));
    let leveler = [compressor];
    let first = await measure(leveler);
    // The peaks may stand this far above the loudness. Limiting lowers the loudness a little, so each try sets the ceiling from the last measurement.
    const headroom = truePeak - target;
    for (let tries = 0; tries < 3 && Number(first.input_tp) - Number(first.input_i) > headroom - 0.1; tries++) {
      const limitDb = Number(first.input_i) + headroom - 0.5;
      if (!(limitDb > -24 && limitDb < 0)) break;
      leveler = [compressor, `alimiter=limit=${(10 ** (limitDb / 20)).toFixed(4)}:attack=5:release=50:level=false:latency=true`];
      first = await measure(leveler);
    }
    const measuredArgs = `measured_I=${first.input_i}:measured_TP=${first.input_tp}:measured_LRA=${first.input_lra}:measured_thresh=${first.input_thresh}:offset=${first.target_offset}:linear=true`;
    const second = loudnormJson(
      await ffmpegRun(run, ["-y", "-i", repaired, "-af", [...leveler, `${norm}:${measuredArgs}:print_format=json`].join(","), "-ar", String(RATE), "-ac", "1", "-c:a", ext === ".flac" ? "flac" : "pcm_s16le", "-metadata", "comment=Voice cleaned in LayerStage", cleaned], "info"),
    );
    const powers2 = await windowPowers(run, cleaned, Math.ceil(measured) + 1);
    const after = levels(meanPower(powers2, noiseMask), meanPower(powers2, speechMask));

    const rejected: string[] = [];
    if (speechLoss > maxLoss) rejected.push(`The filters took ${speechLoss} dB of speech energy in the voiced regions beyond the noise they removed (at most ${maxLoss} dB is accepted).`);
    let coverage: VoiceCleanResult["coverage"];
    if (opts.timeline?.words.length) {
      const vopts = opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {};
      const v0 = await validateSpeechTimeline(opts.timeline, input, vopts);
      const v1 = await validateSpeechTimeline(opts.timeline, cleaned, vopts);
      coverage = { before: v0.coverage, after: v1.coverage };
      if (v1.coverage < v0.coverage - COVERAGE_EPSILON) rejected.push(`The words cover less of the voiced audio after cleaning (${Math.round(v1.coverage * 1000) / 10}% instead of ${Math.round(v0.coverage * 1000) / 10}%): the cleanup changed what sounds like speech.`);
    }
    const accepted = rejected.length === 0;
    if (accepted) {
      await mkdir(path.dirname(path.resolve(output)), { recursive: true });
      await rename(cleaned, output).catch(async () => {
        await copyFile(cleaned, output);
      });
    }
    return {
      accepted,
      input,
      ...(accepted ? { output } : { rejected }),
      before,
      after,
      gap_gain_db: r2(after.gap_db - before.gap_db),
      repair: { noise_drop_db: r2(db(n0) - db(n1)), speech_drop_db: r2(db(s0) - db(s1)), speech_loss_db: speechLoss },
      ...(coverage ? { coverage } : {}),
      noise: { source, seconds: r2(noiseMask.reduce((s, v) => s + v, 0) * WIN), ...(profile ? { profile } : {}) },
      voiced_seconds: r2(voicedSeconds),
      measured_seconds: r2(measured),
      loudness: { target_lufs: target, integrated_lufs: Number(second.output_i), true_peak_dbtp: Number(second.output_tp), normalization: String(second.normalization_type ?? "unknown") },
      settings: { highpass_hz: HIGHPASS_HZ, noise_floor_db: noiseFloor, noise_reduction_db: reduction, deesser: DEESSER, compressor },
      filters: [...repair.slice(3), ...leveler, norm],
      seconds: r3(seconds),
      ms: Date.now() - t0,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
