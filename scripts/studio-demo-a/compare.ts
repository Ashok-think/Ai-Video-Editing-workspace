/**
 * Measures two vertical videos side by side for docs/studio/COMPARISON.md: Demo A and another clip (here the
 * person's own HyperFrames render, analysed only). Nothing of either file goes into a project or the repository;
 * profiles, per-shot frames and the sheet are written to --out.
 *
 *   Picture  measureReferenceProfile (LayerStage's Reference Style Profile measurer): cuts per minute, shot lengths
 *            (median, p25-p75, coefficient of variation), camera-move mix by time, flashes and black stretches per
 *            minute, energy (motion and cuts per minute) by quarter, first cut, colour per shot.
 *   Sound    FFmpeg ebur128 (integrated LUFS, LRA, true peak); onsets per minute from spectral flux on a mono
 *            22.05 kHz decode, a rough proxy for sound-effect density (speech syllables and music hits count too),
 *            and the share of onsets on the measured tempo's eighth-note grid (high when a music pulse dominates).
 *   File     resolution, fps and bitrates (ffprobe next to the FFmpeg LayerStage uses).
 *   Sheet    the same number of evenly spaced frames from each, side by side, time-stamped.
 *
 *   pnpm exec tsx scripts/studio-demo-a/compare.ts --a <a.mp4> --b <b.mp4> --out <folder>
 *     [--a-label "Demo A"] [--b-label B] [--b-parts 3] [--frames 16] [--sheet side-by-side.jpg]
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { Canvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import type { ReferenceStyleProfile } from "@layerstage/core";
import { decodeAudioMono, extractFramePng, fontsDir, measureReferenceProfile, resolveFfmpeg, saveReferenceProfile } from "@layerstage/engine";

const { values: args } = parseArgs({
  options: {
    a: { type: "string" },
    b: { type: "string" },
    out: { type: "string" },
    "a-label": { type: "string", default: "Demo A" },
    "b-label": { type: "string", default: "B" },
    "b-parts": { type: "string", default: "1" },
    frames: { type: "string", default: "16" },
    sheet: { type: "string", default: "side-by-side.jpg" },
  },
});
if (!args.a || !args.b || !args.out) throw new Error("--a, --b and --out are required");
const log = (s: string) => process.stdout.write(`- ${s}\n`);
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const quantile = (v: number[], q: number) => {
  const s = [...v].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0;
};

function capture(bin: string, a: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(bin, a, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    c.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    c.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-200_000)));
    c.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

/** Resolution, frame rate and bitrates. */
async function fileInfo(ff: string, file: string) {
  const bytes = (await stat(file)).size;
  const probe = path.join(path.dirname(ff), process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
  if (!existsSync(probe)) throw new Error(`No ffprobe next to ${ff}`);
  const r = await capture(probe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  const j = JSON.parse(r.stdout) as { format: { duration: string; bit_rate: string }; streams: Record<string, string | number>[] };
  const v = j.streams.find((s) => s.codec_type === "video")!;
  const a = j.streams.find((s) => s.codec_type === "audio");
  const [n, d] = String(v.avg_frame_rate).split("/").map(Number);
  const kbps = (x: unknown) => (x === undefined ? null : Math.round(Number(x) / 1000));
  return {
    width: Number(v.width),
    height: Number(v.height),
    fps: r2(d ? n! / d : n!),
    video_codec: String(v.codec_name),
    seconds: r2(Number(j.format.duration)),
    bytes,
    total_kbps: kbps(j.format.bit_rate),
    video_kbps: kbps(v.bit_rate),
    audio_kbps: a ? kbps(a.bit_rate) : null,
    audio: a ? `${a.codec_name} ${a.sample_rate} Hz, ${a.channels} ch` : null,
  };
}

/** Integrated loudness, loudness range and true peak (FFmpeg ebur128). */
async function loudness(ff: string, file: string) {
  const r = await capture(ff, ["-hide_banner", "-nostats", "-nostdin", "-i", file, "-vn", "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"]);
  const summary = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const num = (re: RegExp) => {
    const m = summary.match(re);
    return m ? Number(m[1]) : null;
  };
  return { integrated_lufs: num(/I:\s*(-?[\d.]+) LUFS/), lra_lu: num(/LRA:\s*(-?[\d.]+) LU/), true_peak_dbtp: num(/Peak:\s*(-?[\d.]+) dBFS/) };
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k;
        const q = p + len / 2;
        const br = re[q]! * cr - im[q]! * ci;
        const bi = re[q]! * ci + im[q]! * cr;
        re[q] = re[p]! - br;
        im[q] = im[p]! - bi;
        re[p] = re[p]! + br;
        im[p] = im[p]! + bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const ONSET_METHOD =
  "Onsets: mono 22.05 kHz; 1024-sample Hann frames every 256 samples (11.6 ms); spectral flux of log(1 + 100|X|) (rises only, mean over bins); local mean over +-0.1 s subtracted; normalised to the 99th percentile; a peak counts when it is the maximum within +-46 ms, at least 0.15, 60 ms after the previous one, and the frame is above -50 dBFS. Strong onsets: at least 0.5.";

/** Onsets per minute from spectral flux: every new sound counts (effects, hits, syllables). */
function onsets(samples: Float32Array, rate: number) {
  const N = 1024;
  const HOP = 256;
  const frames = Math.max(0, Math.floor((samples.length - N) / HOP) + 1);
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let prev = new Float64Array(N / 2);
  const flux = new Float64Array(frames);
  const level = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let sq = 0;
    for (let i = 0; i < N; i++) {
      const s = samples[f * HOP + i]!;
      sq += s * s;
      re[i] = s * win[i]!;
      im[i] = 0;
    }
    level[f] = 10 * Math.log10(sq / N + 1e-12);
    fft(re, im);
    const cur = new Float64Array(N / 2);
    let sum = 0;
    for (let k = 1; k < N / 2; k++) {
      cur[k] = Math.log1p(100 * Math.hypot(re[k]!, im[k]!));
      if (f) sum += Math.max(0, cur[k]! - prev[k]!);
    }
    flux[f] = sum / (N / 2 - 1);
    prev = cur;
  }
  const hop = HOP / rate;
  const w = Math.max(1, Math.round(0.1 / hop));
  const prefix = new Float64Array(frames + 1);
  for (let f = 0; f < frames; f++) prefix[f + 1] = prefix[f]! + flux[f]!;
  const novelty = Float64Array.from({ length: frames }, (_, f) => {
    const a = Math.max(0, f - w);
    const b = Math.min(frames, f + w + 1);
    return Math.max(0, flux[f]! - (prefix[b]! - prefix[a]!) / (b - a));
  });
  const scale = quantile([...novelty], 0.99) || 1;
  const reach = Math.round(0.046 / hop);
  const gap = Math.round(0.06 / hop);
  const times: number[] = [];
  let strong = 0;
  let last = -Infinity;
  for (let f = 1; f < frames - 1; f++) {
    const v = novelty[f]! / scale;
    if (v < 0.15 || level[f]! < -50 || f - last < gap) continue;
    let peak = true;
    for (let k = Math.max(0, f - reach); k <= Math.min(frames - 1, f + reach) && peak; k++) if (novelty[k]! > novelty[f]!) peak = false;
    if (!peak) continue;
    times.push(r2(f * hop));
    if (v >= 0.5) strong++;
    last = f;
  }
  const minutes = samples.length / rate / 60;
  return { count: times.length, per_minute: r1(times.length / minutes), strong_per_minute: r1(strong / minutes), times };
}

const GRID_METHOD = "Beat grid share: onsets within 30 ms of a steady eighth-note grid at the measured tempo (best phase in 5 ms steps); chance is the share a random onset would get (60 ms of each grid step).";

/** Share of onsets on a steady eighth-note grid at `bpm`: high when a music pulse makes most of the onsets. */
function gridShare(times: number[], bpm: number | null) {
  if (!bpm || !times.length) return null;
  const step = 60 / bpm / 2;
  let best = 0;
  for (let phase = 0; phase < step; phase += 0.005) {
    let n = 0;
    for (const t of times) {
      const d = (((t - phase) % step) + step) % step;
      if (d < 0.03 || step - d < 0.03) n++;
    }
    best = Math.max(best, n);
  }
  return { bpm, share: r2(best / times.length), chance: r2(Math.min(1, 0.06 / step)) };
}

function summarize(p: ReferenceStyleProfile, parts: number) {
  const m = p.measured;
  const seconds = p.source.duration;
  const minutes = seconds / 60;
  const lengths = m.shots.map((s) => s.seconds);
  const mean = lengths.reduce((t, v) => t + v, 0) / Math.max(1, lengths.length);
  const sd = Math.sqrt(lengths.reduce((t, v) => t + (v - mean) ** 2, 0) / Math.max(1, lengths.length));
  const flashes = m.events.filter((e) => e.kind === "flash");
  const black = m.events.filter((e) => e.kind === "black");
  const median = (v: number[]) => quantile(v, 0.5);
  const per = Array.from({ length: parts }, (_, k) => {
    const from = (seconds * k) / parts;
    const to = (seconds * (k + 1)) / parts;
    const cuts = m.cut_times.filter((t) => t > from + 0.1 && t < to - 0.1).length;
    const inside = m.shots.map((s) => ({ s, overlap: Math.max(0, Math.min(to, s.end) - Math.max(from, s.start)) })).filter((x) => x.overlap > 0.05);
    const motion = inside.reduce((t, x) => t + x.s.motion * x.overlap, 0) / Math.max(1e-6, inside.reduce((t, x) => t + x.overlap, 0));
    return { from: r2(from), to: r2(to), cuts, cuts_per_minute: r1((cuts / (to - from)) * 60), median_shot: r2(median(inside.map((x) => x.overlap))), motion: r2(motion) };
  });
  return {
    seconds,
    shots: m.shots.length,
    cuts_per_minute: m.cuts_per_minute,
    shot_seconds: m.shot_seconds,
    shot_iqr: r2(m.shot_seconds.p75 - m.shot_seconds.p25),
    shot_cv: r2(sd / Math.max(1e-6, mean)),
    camera_mix: m.camera_mix,
    flashes: flashes.length,
    flashes_per_minute: r1(flashes.length / minutes),
    black_stretches: black.length,
    black_seconds: r2(black.reduce((t, e) => t + e.seconds, 0)),
    energy_by_quarter: m.energy,
    first_cut: m.hook.first_cut,
    cuts_in_first_3s: m.hook.cuts_in_first_3s,
    last_shot_seconds: m.ending.last_shot_seconds,
    colour: {
      brightness_median: r2(median(m.shots.map((s) => s.brightness))),
      brightness_range: r2(Math.max(...m.shots.map((s) => s.brightness)) - Math.min(...m.shots.map((s) => s.brightness))),
      saturation_median: r2(median(m.shots.map((s) => s.saturation))),
      warmth_median: r2(median(m.shots.map((s) => s.warmth))),
      negative_space_median: r2(median(m.shots.map((s) => s.negative_space))),
    },
    audio_profile: m.audio,
    ...(parts > 1 ? { parts: per } : {}),
  };
}

async function measure(label: string, file: string, outDir: string, parts: number, ff: string) {
  log(`${label}: measuring ${path.basename(file)}`);
  const profile = await measureReferenceProfile(file, { outDir, rights: "Analysis only; nothing is copied into a project or the repository", ffmpegPath: ff });
  await saveReferenceProfile(profile, outDir);
  const samples = await decodeAudioMono(file, 22050, 600, ff);
  const o = onsets(samples, 22050);
  const grid = gridShare(o.times, profile.measured.audio.present ? profile.measured.audio.bpm : null);
  return { label, file, info: await fileInfo(ff, file), picture: summarize(profile, parts), loudness: await loudness(ff, file), onsets: { ...o, beat_grid: grid }, profile: path.join(outDir, "profile.json") };
}

type Measured = Awaited<ReturnType<typeof measure>>;

function table(a: Measured, b: Measured): string {
  const mix = (m: Record<string, number>) => Object.entries(m).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(", ");
  const q = (x: Measured) => x.picture.energy_by_quarter.map((e) => e.motion.toFixed(2)).join(" / ");
  const qc = (x: Measured) => x.picture.energy_by_quarter.map((e) => Math.round(e.cuts_per_minute)).join(" / ");
  const rows: [string, (x: Measured) => string][] = [
    ["Resolution, fps", (x) => `${x.info.width}x${x.info.height}, ${x.info.fps}`],
    ["Length (s)", (x) => `${x.info.seconds}`],
    ["Bitrate total / video / audio (kb/s)", (x) => `${x.info.total_kbps} / ${x.info.video_kbps} / ${x.info.audio_kbps}`],
    ["Shots; cuts per minute", (x) => `${x.picture.shots}; ${x.picture.cuts_per_minute}`],
    ["Shot seconds median (p25-p75)", (x) => `${x.picture.shot_seconds.median} (${x.picture.shot_seconds.p25}-${x.picture.shot_seconds.p75})`],
    ["Shot spread: min-max; CV", (x) => `${x.picture.shot_seconds.min}-${x.picture.shot_seconds.max}; ${x.picture.shot_cv}`],
    ["Camera-move mix (share of time)", (x) => mix(x.picture.camera_mix)],
    ["Flashes per minute; black stretches", (x) => `${x.picture.flashes_per_minute}; ${x.picture.black_stretches} (${x.picture.black_seconds} s)`],
    ["Motion by quarter", q],
    ["Cuts per minute by quarter", qc],
    ["First cut (s); cuts in first 3 s", (x) => `${x.picture.first_cut}; ${x.picture.cuts_in_first_3s}`],
    ["Brightness median (range); saturation", (x) => `${x.picture.colour.brightness_median} (${x.picture.colour.brightness_range}); ${x.picture.colour.saturation_median}`],
    ["Integrated loudness; LRA; true peak", (x) => `${x.loudness.integrated_lufs} LUFS; ${x.loudness.lra_lu} LU; ${x.loudness.true_peak_dbtp} dBTP`],
    ["Onsets per minute; strong", (x) => `${x.onsets.per_minute}; ${x.onsets.strong_per_minute}`],
    ["Measured tempo; onsets on its eighth-note grid (chance)", (x) => (x.onsets.beat_grid ? `${x.onsets.beat_grid.bpm} BPM; ${Math.round(x.onsets.beat_grid.share * 100)}% (${Math.round(x.onsets.beat_grid.chance * 100)}%)` : "no tempo")],
    ["Cuts within 80 ms of a beat", (x) => (x.picture.audio_profile.present && x.picture.audio_profile.beat_sync !== null ? `${Math.round(x.picture.audio_profile.beat_sync * 100)}%` : "-")],
    ["Cuts inside each part", (x) => (x.picture.parts ? x.picture.parts.map((p) => p.cuts).join(" / ") : "-")],
  ];
  return [`| Measure | ${a.label} | ${b.label} |`, "|---|---|---|", ...rows.map(([name, f]) => `| ${name} | ${f(a)} | ${f(b)} |`)].join("\n");
}

async function sheet(a: Measured, b: Measured, count: number, file: string, ff: string) {
  const cols = 4;
  const rows = Math.ceil(count / cols);
  const CW = 240;
  const CH = Math.round((CW * a.info.height) / a.info.width);
  const LABEL = 22;
  const GAP = 6;
  const HEADER = 56;
  const block = cols * CW + (cols - 1) * GAP;
  const canvas = new Canvas(2 * block + 3 * 24, HEADER + rows * (CH + LABEL + GAP) + 18);
  const g = canvas.getContext("2d");
  const dirFonts = fontsDir();
  const fontFile = dirFonts ? path.join(dirFonts, "files", "dm-sans-bold.ttf") : undefined;
  const family = fontFile && existsSync(fontFile) && GlobalFonts.registerFromPath(fontFile, "SheetLabel") ? "SheetLabel" : "sans-serif";
  g.fillStyle = "#101014";
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (const [side, x] of [[a, 24], [b, 48 + block]] as const) {
    g.fillStyle = "#ffffff";
    g.font = `26px "${family}"`;
    g.fillText(`${side.label}: ${count} frames, every ${(side.info.seconds / count).toFixed(2)} s of ${side.info.seconds} s`, x, 36);
    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) * side.info.seconds) / count;
      const cx = x + (i % cols) * (CW + GAP);
      const cy = HEADER + Math.floor(i / cols) * (CH + LABEL + GAP);
      g.fillStyle = "#b8b8c0";
      g.font = `16px "${family}"`;
      g.fillText(`${t.toFixed(2)} s`, cx + 2, cy + 16);
      g.drawImage(await loadImage(await extractFramePng(side.file, t, CW, ff)), cx, cy + LABEL, CW, CH);
    }
  }
  await writeFile(file, await canvas.encode("jpeg", 90));
}

async function main() {
  const out = path.resolve(args.out!);
  await mkdir(out, { recursive: true });
  const ff = (await resolveFfmpeg()).path;
  const a = await measure(args["a-label"]!, path.resolve(args.a!), path.join(out, "profile-a"), 1, ff);
  const b = await measure(args["b-label"]!, path.resolve(args.b!), path.join(out, "profile-b"), Math.max(1, Number(args["b-parts"])), ff);
  const md = table(a, b);
  await writeFile(path.join(out, "comparison.json"), JSON.stringify({ a, b, methods: { picture: "measureReferenceProfile (packages/engine/src/reference-profile.ts)", loudness: "FFmpeg ebur128=peak=true: integrated loudness, loudness range, true peak", onsets: ONSET_METHOD, beat_grid: GRID_METHOD, file: "ffprobe format and stream bit_rate" } }, null, 2));
  await writeFile(path.join(out, "comparison-table.md"), `${md}\n`);
  process.stdout.write(`${md}\n`);
  const sheetFile = path.join(out, args.sheet!);
  await sheet(a, b, Math.max(4, Number(args.frames)), sheetFile, ff);
  log(`Sheet: ${sheetFile}`);
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
