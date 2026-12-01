/** Music balance measured with the same exported stems and speech gate as audioReview. */
import { execFile } from "node:child_process";
import { TICKS_PER_SECOND, type AudioClip } from "@layerstage/core";
import { planAudioMix } from "./export.ts";

export interface ReelMusicGain {
  method: "export-stems-voiced-rms-v1";
  volume: number;
  desired_volume: number;
  target_under_voice_db: number;
  predicted_under_voice_db?: number;
  voice_active_dbfs?: number;
  music_active_dbfs?: number;
  voiced_windows: number;
  predicted_sample_peak_dbfs: number;
  base_sample_peak_dbfs: number;
  peak_ceiling_dbfs: number;
  peak_basis: "stereo-48k" | "provided-samples";
  limited_by: string[];
  limitations: string[];
}
const db = (value: number) => value > 0 ? 20 * Math.log10(value) : -120;

/**
 * Samples are already placed, trimmed, faded and (if opted in) ducked by planAudioMix.
 * base includes narration and sound effects. It is never boosted or attenuated here.
 */
export function planReelMusicGain(voice: Float32Array, music: Float32Array, base: Float32Array, rate: number, opts: { target_db?: number; max_gain?: number; peak_dbfs?: number; peak_samples?: { base: Float32Array; music: Float32Array } } = {}): ReelMusicGain {
  const target = opts.target_db ?? 10;
  const maximum = opts.max_gain ?? 2;
  const peakDb = opts.peak_dbfs ?? -1.5;
  if (!Number.isFinite(rate) || rate < 1000 || !Number.isFinite(target) || target < 0 || !Number.isFinite(maximum) || maximum < 0 || maximum > 2 || !Number.isFinite(peakDb) || peakDb > -0.1) throw new Error("Invalid music balance limits.");
  const peakBase = opts.peak_samples?.base ?? base, peakMusic = opts.peak_samples?.music ?? music;
  for (const samples of [voice, music, base, peakBase, peakMusic]) for (const sample of samples) if (!Number.isFinite(sample)) throw new Error("Music balance received invalid audio samples.");
  const window = Math.round(rate * 0.05);
  let voicePower = 0, musicPower = 0, count = 0;
  for (let i = 0; i + window <= Math.min(voice.length, music.length); i += window) {
    let v = 0, m = 0;
    for (let j = i; j < i + window; j++) { v += voice[j]! ** 2; m += music[j]! ** 2; }
    v /= window; m /= window;
    if (v < 10 ** (-40 / 10)) continue;
    voicePower += v; musicPower += m; count++;
  }
  let basePeak = 0;
  for (const sample of peakBase) basePeak = Math.max(basePeak, Math.abs(sample));
  // If the untouched voice/effects are already over the ceiling, music must not worsen their peak.
  const ceiling = Math.max(10 ** (peakDb / 20), basePeak);
  let headroomGain = maximum;
  for (let i = 0; i < Math.max(peakBase.length, peakMusic.length); i++) {
    const b = peakBase[i] ?? 0, m = peakMusic[i] ?? 0;
    if (m > 0) headroomGain = Math.min(headroomGain, Math.max(0, (ceiling - b) / m));
    else if (m < 0) headroomGain = Math.min(headroomGain, Math.max(0, (-ceiling - b) / m));
  }
  const desired = count && musicPower > 1e-16 ? Math.sqrt(voicePower / musicPower) * 10 ** (-target / 20) : 0;
  // The exporter writes four decimal places. Round down to preserve the measured upper bound.
  const volume = Math.floor(Math.max(0, Math.min(desired, headroomGain, maximum)) * 10000) / 10000;
  let mixPeak = 0;
  for (let i = 0; i < Math.max(peakBase.length, peakMusic.length); i++) mixPeak = Math.max(mixPeak, Math.abs((peakBase[i] ?? 0) + volume * (peakMusic[i] ?? 0)));
  const limited: string[] = [];
  if (!count) limited.push("No voiced 50 ms windows were found; the music was muted rather than guessing a balance.");
  else if (musicPower <= 1e-16) limited.push("Music is silent in the voiced windows; no gain can establish a speech balance.");
  if (desired > maximum) limited.push(`The required gain exceeds the editable track limit (${maximum}).`);
  if (headroomGain + 1e-4 < Math.min(desired, maximum)) limited.push("Measured voice/effects overlap limits the music gain to preserve sample headroom.");
  if (basePeak > 10 ** (peakDb / 20) + 1e-6) limited.push("The untouched voice/effects already exceed the requested sample ceiling; music cannot repair their mastering, so its gain cannot worsen that peak.");
  return {
    method: "export-stems-voiced-rms-v1", volume, desired_volume: desired, target_under_voice_db: target,
    ...(count ? { voice_active_dbfs: db(Math.sqrt(voicePower / count)), music_active_dbfs: db(Math.sqrt(musicPower / count)) } : {}),
    ...(count && volume > 0 && musicPower > 1e-16 ? { predicted_under_voice_db: db(Math.sqrt(voicePower / musicPower) / volume) } : {}),
    voiced_windows: count, predicted_sample_peak_dbfs: db(mixPeak), base_sample_peak_dbfs: db(basePeak), peak_ceiling_dbfs: peakDb, peak_basis: opts.peak_samples ? "stereo-48k" : "provided-samples", limited_by: limited,
    limitations: ["Balance uses mono 24 kHz, 50 ms windows with voice RMS at least -40 dBFS, matching audioReview. This is not perceptual listening.", `Peak bound uses ${opts.peak_samples ? "decoded stereo 48 kHz" : "the provided"} samples, not an oversampled true-peak or codec guarantee. Run audioReview on the final mix; no global voice boost or mastering limiter was applied.`],
  };
}

type FileClip = AudioClip & { file: string };
async function decodeStem(ffmpeg: string, clips: FileClip[], duration: number, rate: number, channels = 1): Promise<Float32Array> {
  const plan = planAudioMix(clips, Math.round(duration * TICKS_PER_SECOND));
  if (!plan) return new Float32Array(Math.round(duration * rate * channels));
  const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-t", "0.01", "-i", "anullsrc=r=48000:cl=stereo", ...plan.inputs, "-filter_complex", plan.filter, "-map", "[aout]", "-ar", String(rate), "-ac", String(channels), "-c:a", "pcm_f32le", "-f", "f32le", "pipe:1"];
  const data = await new Promise<Buffer>((resolve, reject) => execFile(ffmpeg, args, { windowsHide: true, encoding: "buffer", maxBuffer: Math.ceil(duration * rate * channels * 4) + 1024 * 1024, timeout: 120_000 }, (error, stdout, stderr) => error ? reject(new Error(`Could not measure Studio music balance: ${stderr.toString().slice(-1200) || error.message}`, { cause: error })) : resolve(stdout)));
  const output = new Float32Array(Math.floor(data.length / 4));
  for (let i = 0; i < output.length; i++) output[i] = data.readFloatLE(i * 4);
  return output;
}

export async function measureReelMusicGain(ffmpeg: string, voice: FileClip, music: FileClip, effects: FileClip[], duration: number): Promise<ReelMusicGain> {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 180) throw new Error("Studio music balance supports up to 180 seconds per reel.");
  const rate = 24000;
  const unity = { ...music, volume: 1 };
  const [v, m] = await Promise.all([decodeStem(ffmpeg, [voice], duration, rate), decodeStem(ffmpeg, [unity], duration, rate)]);
  // Physical peaks need the stereo export channels: a mono downmix can add 3 dB
  // to correlated channels and must not falsely suppress an otherwise safe bed.
  const base = await decodeStem(ffmpeg, [voice, ...effects], duration, 48000, 2);
  const bed = await decodeStem(ffmpeg, [unity], duration, 48000, 2);
  return planReelMusicGain(v, m, v, rate, { peak_samples: { base, music: bed } });
}
