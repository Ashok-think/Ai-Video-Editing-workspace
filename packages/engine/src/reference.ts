/**
 * Reference fingerprint: the editing style of a reel the person likes,
 * measured from its frames and sound. Only numbers about rhythm, colour and
 * motion are kept. No frame, sound or text of the reference is copied into
 * the project; the reference file itself stays an analysis input.
 */
import { spawn } from "node:child_process";
import { TICKS_PER_SECOND, nowIso, ticksToSeconds, type MediaAnalysis, type ReferenceFingerprint } from "@layerstage/core";
import { resolveFfmpeg } from "./ffmpeg.ts";

const r2 = (v: number) => Math.round(v * 100) / 100;

export interface PaletteColor {
  hex: string;
  /** Share of sampled pixels near this colour, 0..1. */
  share: number;
  /** Rec.709 luma 0..1. */
  luma: number;
  /** (max - min) / max, 0..1. */
  saturation: number;
}

const hex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");

/**
 * The main colours of a video: frames sampled over the whole file at 48 px
 * wide, pixels binned at 4 bits per channel, bins merged when closer than
 * `merge` in RGB, largest first. Only these numbers are kept, never a frame.
 */
export async function extractPalette(file: string, options: { seconds: number; frames?: number; colors?: number; merge?: number; ffmpegPath?: string }): Promise<PaletteColor[]> {
  const ffmpeg = await resolveFfmpeg(options.ffmpegPath);
  const n = Math.max(4, Math.min(120, options.frames ?? 40));
  const fps = n / Math.max(0.5, options.seconds);
  const W = 48;
  const H = 48;
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", file, "-an", "-sn", "-vf", `fps=${fps.toFixed(4)},scale=${W}:${H}:flags=area,format=rgb24`, "-f", "rawvideo", "pipe:1"];
  const child = spawn(ffmpeg.path, args, { stdio: ["ignore", "pipe", "pipe"] });
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    for (let i = 0; i + 2 < chunk.length; i += 3) {
      const r = chunk[i]!;
      const g = chunk[i + 1]!;
      const b = chunk[i + 2]!;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bin.n++;
      bin.r += r;
      bin.g += g;
      bin.b += b;
      bins.set(key, bin);
      total++;
    }
  });
  let err = "";
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-1000)));
  const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? 1)));
  if (code !== 0 && !total) throw new Error(`Could not sample colours of ${file}: ${err.trim()}`);
  const merge = options.merge ?? 56;
  const clusters: { n: number; r: number; g: number; b: number }[] = [];
  for (const bin of [...bins.values()].sort((x, y) => y.n - x.n)) {
    const c = { r: bin.r / bin.n, g: bin.g / bin.n, b: bin.b / bin.n };
    const near = clusters.find((k) => Math.hypot(k.r / k.n - c.r, k.g / k.n - c.g, k.b / k.n - c.b) < merge);
    if (near) {
      near.n += bin.n;
      near.r += bin.r;
      near.g += bin.g;
      near.b += bin.b;
    } else clusters.push({ ...bin });
  }
  return clusters
    .sort((x, y) => y.n - x.n)
    .slice(0, options.colors ?? 6)
    .map((k) => {
      const r = k.r / k.n;
      const g = k.g / k.n;
      const b = k.b / k.n;
      const max = Math.max(r, g, b);
      return {
        hex: `#${hex2(r)}${hex2(g)}${hex2(b)}`,
        share: Math.round((k.n / Math.max(1, total)) * 1000) / 1000,
        luma: Math.round(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * 1000) / 1000,
        saturation: Math.round((max > 0 ? (max - Math.min(r, g, b)) / max : 0) * 1000) / 1000,
      };
    });
}

/** Real shots (windows of one shot merged) with start and end in seconds. */
export function realShots(a: MediaAnalysis): { start: number; end: number; brightness: number; motion: number }[] {
  const out: { start: number; end: number; brightness: number[]; motion: number[] }[] = [];
  for (const s of a.shots) {
    if (!out.length || s.cut_strength > 0) out.push({ start: ticksToSeconds(s.start), end: ticksToSeconds(s.end), brightness: [s.brightness], motion: [s.motion] });
    else {
      const last = out.at(-1)!;
      last.end = ticksToSeconds(s.end);
      last.brightness.push(s.brightness);
      last.motion.push(s.motion);
    }
  }
  const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);
  return out.map((s) => ({ start: s.start, end: s.end, brightness: mean(s.brightness), motion: mean(s.motion) }));
}

export function fingerprintFrom(a: MediaAnalysis): ReferenceFingerprint {
  const shots = realShots(a);
  const lengths = shots.map((s) => s.end - s.start);
  const sorted = [...lengths].sort((x, y) => x - y);
  const seconds = a.duration / TICKS_PER_SECOND;
  const mean = lengths.reduce((x, y) => x + y, 0) / Math.max(1, lengths.length);
  // Least-squares slope of shot length over shot number.
  let trend = 0;
  if (lengths.length >= 3) {
    const n = lengths.length;
    const mx = (n - 1) / 2;
    let num = 0;
    let den = 0;
    lengths.forEach((l, i) => ((num += (i - mx) * (l - mean)), (den += (i - mx) ** 2)));
    trend = den ? num / den : 0;
  }
  const avg = (key: "brightness" | "contrast" | "saturation" | "warmth" | "motion") => a.shots.reduce((x, s) => x + s[key] * (s.end - s.start), 0) / Math.max(1, a.shots.reduce((x, s) => x + (s.end - s.start), 0));
  const beats = (a.audio?.beats ?? []).map(ticksToSeconds);
  const cuts = shots.slice(1).map((s) => s.start);
  const synced = beats.length && cuts.length ? cuts.filter((c) => beats.some((b) => Math.abs(b - c) <= 0.08)).length / cuts.length : null;
  const m = {
    shots: shots.length,
    cuts_per_minute: r2(seconds > 0 ? (Math.max(0, shots.length - 1) / seconds) * 60 : 0),
    shot_seconds: { min: r2(sorted[0] ?? 0), median: r2(sorted[Math.floor(sorted.length / 2)] ?? 0), mean: r2(mean), max: r2(sorted.at(-1) ?? 0) },
    first_shot_seconds: r2(lengths[0] ?? 0),
    last_shot_seconds: r2(lengths.at(-1) ?? 0),
    pace_trend: r2(trend),
    motion: r2(avg("motion")),
    brightness: r2(avg("brightness")),
    contrast: r2(avg("contrast")),
    saturation: r2(avg("saturation")),
    warmth: r2(Math.max(-1, Math.min(1, avg("warmth")))),
    starts_dark: (shots[0]?.brightness ?? 1) < 0.08,
    ends_dark: (shots.at(-1)?.brightness ?? 1) < 0.08,
    bpm: a.audio ? a.audio.bpm : null,
    beat_sync: synced === null ? null : r2(synced),
  };
  const colour = m.saturation < 0.12 ? "near black and white" : m.warmth > 0.12 ? "warm" : m.warmth < -0.08 ? "cool" : "neutral";
  const features = [
    { id: "pacing", label: "Pacing", value: `${m.cuts_per_minute} cuts/min, shots ${m.shot_seconds.min}–${m.shot_seconds.max} s (median ${m.shot_seconds.median} s)${Math.abs(m.pace_trend) > 0.05 ? `, getting ${m.pace_trend < 0 ? "faster" : "slower"}` : ""}`, enabled: m.shots >= 3 },
    { id: "hook", label: "Opening", value: `first shot ${m.first_shot_seconds} s${m.starts_dark ? ", opens from black" : ""}`, enabled: m.shots >= 2 },
    { id: "color", label: "Colour", value: `${colour}, brightness ${m.brightness}, contrast ${m.contrast}, saturation ${m.saturation}`, enabled: true },
    { id: "energy", label: "Motion energy", value: `${m.motion} (0 still – 1 busy)`, enabled: true },
    { id: "ending", label: "Ending", value: `last shot ${m.last_shot_seconds} s${m.ends_dark ? ", ends on black" : ""}`, enabled: m.shots >= 2 },
    ...(synced !== null ? [{ id: "music_sync", label: "Cuts on the beat", value: `${Math.round(synced * 100)}% of cuts within 80 ms of a beat at ${m.bpm} BPM`, enabled: synced >= 0.3 }] : []),
    { id: "transitions", label: "Cut style", value: m.cuts_per_minute > 40 ? "hard cuts, rapid" : m.cuts_per_minute > 15 ? "mostly hard cuts" : "slow, room for dissolves", enabled: m.shots >= 3 },
  ];
  return {
    schema_version: 1,
    asset_id: a.asset_id,
    sha256: a.sha256,
    duration: a.duration,
    measured: m,
    features,
    not_measured: [
      "Text on screen, its font and placement (no text detection in this build)",
      "Letterbox bars and framing of people (no subject detection in this build)",
      "Transition types other than hard cuts (dissolves and wipes look like slow change)",
    ],
    analyzed_at: nowIso(),
  };
}
