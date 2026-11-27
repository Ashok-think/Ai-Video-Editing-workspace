/**
 * Scene openings of a built reel, measured on its export: how much picture content is on screen in the
 * first frames after every segment cut, and the emptiest frame inside each scene.
 *
 *   pnpm exec tsx scripts/studio-reel-proof/scene-starts.ts <proof folder> [--sheet <file.png>]
 *
 * Content is edge energy: the mean of |luma - local mean| (16 px box) above the grain, inside the content
 * zone (below the HUD, above the caption band), on frames scaled to 270x480. It grows with the opacity of
 * text, pictures and UI and ignores smooth backdrops. Per scene:
 *   open  frame 2 against the frame 0.4 s after the cut (the opening once it has settled); want >= 0.6
 *   fill  frame 2 against the scene's median frame (is the opening nearly empty?); want >= 0.35
 *   min   the emptiest frame against the median, and when; want >= 0.25
 *   jump  how much frame 0 differs from frame 1, against the scene's median frame-to-frame change
 *         (a frame 0 drawn before the scene's first seek shows up as a large jump)
 * --sheet writes frames 0, 1, 2 and +0.4 s of every scene side by side (two scenes per row).
 */
import { spawn, execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { sheet: { type: "string" } } });
const proof = path.resolve(positionals[0] ?? ".");
const ffmpeg = process.env.LAYERSTAGE_FFMPEG || "ffmpeg";
const report = JSON.parse(await readFile(path.join(proof, "creative", "studio-reel.json"), "utf8")) as {
  export: { file: string } | null;
  plan: { stage: { width: number; height: number; fps: number }; segments: { id: string; template: string; start: number; end: number }[] };
};
if (!report.export) throw new Error(`${proof} has no export`);
const { width: W, height: H, fps } = report.plan.stage;
const w = 270;
const h = Math.round((w * H) / W);

/** Every frame of the export as 8-bit luma, w x h. */
async function decode(file: string): Promise<Uint8Array[]> {
  const chunks: Buffer[] = [];
  const p = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", file, "-vf", `scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  p.stdout.on("data", (d: Buffer) => chunks.push(d));
  await new Promise<void>((resolve, reject) => p.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg exited ${c}`)))));
  const all = Buffer.concat(chunks);
  const size = w * h;
  return Array.from({ length: Math.floor(all.length / size) }, (_, i) => new Uint8Array(all.buffer, all.byteOffset + i * size, size));
}

const y0 = Math.round((235 / 1920) * h);
const y1 = Math.round((1560 / 1920) * h);
const r = 2;
/** Edge energy of the content zone (mean |v - box mean| above a grain floor of 3 levels). */
function energy(f: Uint8Array): number {
  let sum = 0;
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = r; x < w - r; x++) {
      let m = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) m += f[(y + dy) * w + x + dx]!;
      m /= (2 * r + 1) ** 2;
      sum += Math.max(0, Math.abs(f[y * w + x]! - m) - 3);
      n++;
    }
  return sum / n;
}
function diff(a: Uint8Array, b: Uint8Array): number {
  let s = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) s += Math.abs(a[y * w + x]! - b[y * w + x]!);
  return s / ((y1 - y0) * w);
}
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const f2 = (v: number) => v.toFixed(2);

const frames = await decode(report.export.file);
const E = frames.map(energy);
const rows: string[] = [];
const picks: number[] = [];
let flagged = 0;
for (const s of report.plan.segments) {
  const a = Math.round(s.start * fps);
  const b = Math.min(frames.length, Math.round(s.end * fps));
  const settled = Math.min(b - 1, a + Math.round(0.4 * fps));
  const med = median(E.slice(a, b));
  const open = E[a + 2]! / Math.max(1e-6, E[settled]!);
  const fill = E[a + 2]! / Math.max(1e-6, med);
  let minAt = a;
  for (let k = a; k < b; k++) if (E[k]! < E[minAt]!) minAt = k;
  const min = E[minAt]! / Math.max(1e-6, med);
  const steps = [];
  for (let k = a + 1; k + 1 < b; k++) steps.push(diff(frames[k]!, frames[k + 1]!));
  const jump = diff(frames[a]!, frames[a + 1]!) / Math.max(0.05, median(steps));
  const bad = [open < 0.6 && "open", fill < 0.35 && "fill", min < 0.25 && "min", jump > 6 && "jump"].filter(Boolean);
  if (bad.length) flagged++;
  rows.push(`${s.id.padEnd(10)} ${s.template.padEnd(16)} ${f2(s.start).padStart(6)}  frames0-2 ${[0, 1, 2].map((k) => f2(E[a + k]! / Math.max(1e-6, med))).join(" ")}  open ${f2(open)}  fill ${f2(fill)}  min ${f2(min)} at +${f2((minAt - a) / fps)} s  jump ${jump.toFixed(1)}${bad.length ? `  << ${bad.join(", ")}` : ""}`);
  picks.push(a, a + 1, a + 2, settled);
}
process.stdout.write(`${path.basename(proof)}: ${report.plan.segments.length} scenes, ${flagged} flagged\n${rows.join("\n")}\n`);

if (args.sheet) {
  const sel = picks.map((n) => `eq(n\\,${n})`).join("+");
  const tiles = Math.ceil(report.plan.segments.length / 2);
  await new Promise<void>((resolve, reject) =>
    execFile(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", report.export!.file, "-vf", `select='${sel}',scale=-2:300,tile=8x${tiles}:padding=4:color=white`, "-frames:v", "1", "-fps_mode", "vfr", path.resolve(args.sheet!)], { windowsHide: true }, (e) => (e ? reject(e) : resolve())),
  );
  process.stdout.write(`sheet ${path.resolve(args.sheet)}\n`);
}
