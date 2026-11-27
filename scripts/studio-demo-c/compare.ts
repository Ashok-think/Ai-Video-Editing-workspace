/**
 * Demo C comparison: the export measured with the same measurer as the reference (measure.ts), then compared
 * number by number, and a side-by-side sheet (reference left, output right, same relative times).
 *
 *   pnpm exec tsx scripts/studio-demo-c/compare.ts --reference-dir <dir with profile.json, palette.json>
 *        --export <mp4> --out <dir for the export's measurements> --sheet <side-by-side.jpg>
 */
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { ReferenceStyleProfile } from "@layerstage/core";
import type { PaletteColor } from "@layerstage/engine";
import { measureVideo } from "./measure.ts";

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Two-sample Kolmogorov-Smirnov statistic D and its asymptotic p-value (rough for samples this small). */
export function ks2(a: number[], b: number[]): { d: number; p: number } {
  const x = [...a].sort((p, q) => p - q);
  const y = [...b].sort((p, q) => p - q);
  let i = 0;
  let j = 0;
  let d = 0;
  while (i < x.length && j < y.length) {
    const v = Math.min(x[i]!, y[j]!);
    while (i < x.length && x[i]! <= v) i++;
    while (j < y.length && y[j]! <= v) j++;
    d = Math.max(d, Math.abs(i / x.length - j / y.length));
  }
  const ne = (x.length * y.length) / (x.length + y.length);
  const lambda = (Math.sqrt(ne) + 0.12 + 0.11 / Math.sqrt(ne)) * d;
  let p = 0;
  for (let k = 1; k <= 100; k++) p += 2 * (k % 2 ? 1 : -1) * Math.exp(-2 * k * k * lambda * lambda);
  return { d: r3(d), p: r3(Math.max(0, Math.min(1, p))) };
}

export function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  const ma = a.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const mb = b.slice(0, n).reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return da && db ? r3(num / Math.sqrt(da * db)) : 0;
}

/** sRGB hex to CIE L*a*b* (D65). */
export function hexToLab(hex: string): [number, number, number] {
  const v = parseInt(hex.replace("#", ""), 16);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const r = lin(((v >> 16) & 255) / 255);
  const g = lin(((v >> 8) & 255) / 255);
  const b = lin((v & 255) / 255);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

/** CIEDE2000 colour difference. */
export function deltaE2000(p: [number, number, number], q: [number, number, number]): number {
  const [L1, a1, b1] = p;
  const [L2, a2, b2] = q;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1 = hue(a1p, b1);
  const h2 = hue(a2p, b2);
  const dL = L2 - L1;
  const dC = C2p - C1p;
  let dh = 0;
  if (C1p * C2p !== 0) dh = Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 - h1 > 180 ? h2 - h1 - 360 : h2 - h1 + 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2;
  const Cmp = (C1p + C2p) / 2;
  let hm = h1 + h2;
  if (C1p * C2p !== 0) hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const Sc = 1 + 0.045 * Cmp;
  const Sh = 1 + 0.015 * Cmp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

/** For each main colour of `from`, the nearest main colour of `to` and their CIEDE2000 distance. */
export function paletteDistance(from: PaletteColor[], to: PaletteColor[]): { mean: number; weighted: number; pairs: { from: string; share: number; nearest: string; de: number }[] } {
  const pairs = from.map((c) => {
    const lab = hexToLab(c.hex);
    let best = { hex: to[0]!.hex, de: Infinity };
    for (const o of to) {
      const de = deltaE2000(lab, hexToLab(o.hex));
      if (de < best.de) best = { hex: o.hex, de };
    }
    return { from: c.hex, share: c.share, nearest: best.hex, de: r2(best.de) };
  });
  const total = pairs.reduce((s, p) => s + p.share, 0) || 1;
  return { mean: r2(pairs.reduce((s, p) => s + p.de, 0) / pairs.length), weighted: r2(pairs.reduce((s, p) => s + p.de * p.share, 0) / total), pairs };
}

const stats = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const q = (k: number) => s[Math.min(s.length - 1, Math.floor(k * s.length))]!;
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return { n: s.length, median: r2(s[Math.floor(s.length / 2)]!), p25: r2(q(0.25)), p75: r2(q(0.75)), iqr: r2(q(0.75) - q(0.25)), mean: r2(mean), sd: r2(Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length)), min: r2(s[0]!), max: r2(s.at(-1)!) };
};

export interface ComparisonRow {
  metric: string;
  reference: string | number;
  output: string | number;
  note: string;
}

export function compareProfiles(ref: ReferenceStyleProfile, out: ReferenceStyleProfile, refPalette: PaletteColor[], outPalette: PaletteColor[]) {
  const a = ref.measured;
  const b = out.measured;
  const la = a.shots.map((s) => s.seconds);
  const lb = b.shots.map((s) => s.seconds);
  const sa = stats(la);
  const sb = stats(lb);
  const ks = ks2(la, lb);
  const qa = a.energy.map((e) => e.cuts_per_minute);
  const qb = b.energy.map((e) => e.cuts_per_minute);
  const ma = a.energy.map((e) => e.motion);
  const mb = b.energy.map((e) => e.motion);
  const moves = [...new Set([...Object.keys(a.camera_mix), ...Object.keys(b.camera_mix)])] as (keyof typeof a.camera_mix)[];
  const mixA = Object.fromEntries(moves.map((m) => [m, a.camera_mix[m] ?? 0]));
  const mixB = Object.fromEntries(moves.map((m) => [m, b.camera_mix[m] ?? 0]));
  const tvd = r3(moves.reduce((s, m) => s + Math.abs((mixA[m] ?? 0) - (mixB[m] ?? 0)), 0) / 2);
  const flashes = (p: ReferenceStyleProfile) => p.measured.events.filter((e) => e.kind === "flash");
  const pal = paletteDistance(refPalette, outPalette);
  const back = paletteDistance(outPalette, refPalette);
  const fmtMix = (m: Record<string, number>) => Object.entries(m).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(", ");
  const rows: ComparisonRow[] = [
    { metric: "shots", reference: a.shots.length, output: b.shots.length, note: "cuts detected by the measurer, not the plan" },
    { metric: "cuts per minute", reference: a.cuts_per_minute, output: b.cuts_per_minute, note: `difference ${r2(b.cuts_per_minute - a.cuts_per_minute)}` },
    { metric: "median shot (s)", reference: sa.median, output: sb.median, note: "" },
    { metric: "shot spread p25-p75 (s)", reference: `${sa.p25}-${sa.p75}`, output: `${sb.p25}-${sb.p75}`, note: `IQR ${sa.iqr} vs ${sb.iqr}; sd ${sa.sd} vs ${sb.sd}` },
    { metric: "KS statistic, shot lengths", reference: "-", output: ks.d, note: `two-sample D; asymptotic p ${ks.p} (n ${la.length} and ${lb.length})` },
    { metric: "cuts/min by quarter", reference: qa.map(Math.round).join(" / "), output: qb.map(Math.round).join(" / "), note: `Pearson r ${pearson(qa, qb)}` },
    { metric: "motion by quarter (0-1)", reference: ma.map((v) => r2(v)).join(" / "), output: mb.map((v) => r2(v)).join(" / "), note: `Pearson r ${pearson(ma, mb)}` },
    { metric: "camera mix (share of time)", reference: fmtMix(mixA), output: fmtMix(mixB), note: `total variation distance ${tvd}` },
    { metric: "flashes", reference: flashes(ref).length, output: flashes(out).length, note: `at ${flashes(ref).map((e) => e.at).join(", ") || "-"} s vs ${flashes(out).map((e) => e.at).join(", ") || "-"} s` },
    { metric: "palette, mean CIEDE2000", reference: "-", output: pal.mean, note: `each of the reference's 6 main colours to the nearest of the output's (share-weighted ${pal.weighted}; output to reference ${back.mean})` },
    { metric: "black-and-white share of time", reference: a.black_and_white_share, output: b.black_and_white_share, note: "mean saturation under 0.08 per shot" },
    { metric: "first cut (s)", reference: a.hook.first_cut ?? "-", output: b.hook.first_cut ?? "-", note: `cuts in the first 3 s: ${a.hook.cuts_in_first_3s} vs ${b.hook.cuts_in_first_3s}` },
    { metric: "last shot (s)", reference: a.ending.last_shot_seconds, output: b.ending.last_shot_seconds, note: `${a.ending.last_shot_camera} vs ${b.ending.last_shot_camera}` },
  ];
  return {
    rows,
    shot_lengths: { reference: la, output: lb, reference_stats: sa, output_stats: sb, ks },
    energy: { reference: a.energy, output: b.energy, r_cuts: pearson(qa, qb), r_motion: pearson(ma, mb) },
    camera_mix: { reference: mixA, output: mixB, total_variation: tvd, per_shot: { reference: a.shots.map((s) => s.camera), output: b.shots.map((s) => s.camera) } },
    flashes: { reference: flashes(ref), output: flashes(out) },
    palette: { reference: refPalette, output: outPalette, reference_to_output: pal, output_to_reference: back },
  };
}

function frameAt(ffmpeg: string, file: string, t: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const c = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const parts: Buffer[] = [];
    let err = "";
    c.stdout.on("data", (d: Buffer) => parts.push(d));
    c.stderr.on("data", (d: Buffer) => (err += d.toString()));
    c.on("close", (code) => (code === 0 && parts.length ? resolve(Buffer.concat(parts)) : reject(new Error(err || `no frame at ${t}`))));
  });
}

/** Reference frames on the left, output frames on the right, at the same relative times. */
export async function sideBySide(refFile: string, refSeconds: number, outFile: string, outSeconds: number, dest: string, rows = 10): Promise<{ file: string; times: { share: number; reference: number; output: number }[] }> {
  const ffmpeg = process.env.LAYERSTAGE_FFMPEG ?? "ffmpeg";
  const rh = 300;
  const rw = 400;
  const ow = Math.round((rh * 9) / 16);
  const pad = 10;
  const head = 44;
  const W = pad * 4 + rw + ow + 150;
  const H = head + rows * (rh + pad) + pad;
  const c = createCanvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = "#101010";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#ffffff";
  g.font = "bold 18px sans-serif";
  g.fillText("reference (analysis only)", pad, 28);
  g.fillText("Demo C output", pad * 2 + rw, 28);
  const times: { share: number; reference: number; output: number }[] = [];
  for (let i = 0; i < rows; i++) {
    const share = (i + 0.5) / rows;
    const tr = Math.min(refSeconds - 0.05, share * refSeconds);
    const to = Math.min(outSeconds - 0.05, share * outSeconds);
    times.push({ share: r3(share), reference: r2(tr), output: r2(to) });
    const y = head + i * (rh + pad);
    const a = await loadImage(await frameAt(ffmpeg, refFile, tr));
    const b = await loadImage(await frameAt(ffmpeg, outFile, to));
    g.drawImage(a, pad, y, rw, rh);
    g.drawImage(b, pad * 2 + rw, y, ow, rh);
    g.fillStyle = "#dddddd";
    g.font = "16px sans-serif";
    g.fillText(`${Math.round(share * 100)}%`, pad * 3 + rw + ow, y + 24);
    g.fillText(`ref ${tr.toFixed(2)} s`, pad * 3 + rw + ow, y + 48);
    g.fillText(`out ${to.toFixed(2)} s`, pad * 3 + rw + ow, y + 70);
  }
  await writeFile(dest, await c.encode("jpeg", 85));
  return { file: dest, times };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const { values } = parseArgs({ options: { "reference-dir": { type: "string" }, export: { type: "string" }, out: { type: "string" }, sheet: { type: "string" }, reference: { type: "string" } } });
  if (!values["reference-dir"] || !values.export || !values.out) throw new Error("--reference-dir, --export and --out are required");
  const refDir = path.resolve(values["reference-dir"]);
  const ref = JSON.parse(await readFile(path.join(refDir, "profile.json"), "utf8")) as ReferenceStyleProfile;
  const refPal = (JSON.parse(await readFile(path.join(refDir, "palette.json"), "utf8")) as { colors: PaletteColor[] }).colors;
  const m = await measureVideo(path.resolve(values.export), path.resolve(values.out), "Demo C export (original work)");
  const result = compareProfiles(ref, m.profile, refPal, m.palette);
  await writeFile(path.join(path.resolve(values.out), "comparison.json"), `${JSON.stringify(result, null, 2)}\n`);
  if (values.sheet && values.reference) await sideBySide(path.resolve(values.reference), ref.source.duration, path.resolve(values.export), m.profile.source.duration, path.resolve(values.sheet));
  for (const r of result.rows) process.stdout.write(`${r.metric}: ${r.reference} | ${r.output} | ${r.note}\n`);
}
