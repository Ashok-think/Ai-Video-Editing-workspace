/**
 * Measures a training folder the way the studio styles were learned (packages/edits/src/style-library.ts).
 *
 *   node_modules/.bin/tsx scripts/study-training.mts [training folder] [output folder]
 *
 * Defaults: C:/LayerStage/training and C:/LayerStage/research/training-study. For every video it writes a
 * reference profile (cuts, shot lengths, camera, colour, energy, hook, audio beats), one frame per shot and a
 * contact sheet; for the pictures it writes one contact sheet. Then an agent (or a person) looks at the sheets
 * and adds or updates styles in style-library.ts. The training media itself never goes into the repository.
 */
import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { measureReferenceProfile, resolveFfmpeg, saveReferenceProfile } from "../packages/engine/src/index.ts";

const root = process.argv[2] ?? "C:/LayerStage/training";
const out = process.argv[3] ?? "C:/LayerStage/research/training-study";
const VIDEO = /\.(mp4|mov|webm|mkv)$/i;
const IMAGE = /\.(jpe?g|png|webp)$/i;

async function files(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await files(full)));
    else found.push(full);
  }
  return found.sort();
}

function run(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const c = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let err = "";
    c.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-800)));
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || "ffmpeg failed"))));
  });
}

const all = await files(root);
for (const file of all.filter((f) => VIDEO.test(f))) {
  const id = path.basename(file).slice(0, 8);
  try {
    const p = await measureReferenceProfile(file, { outDir: path.join(out, id), rights: "Training reference supplied by the person: analysis only" });
    await saveReferenceProfile(p, path.join(out, id));
    const m = p.measured;
    console.log(`${id}  ${p.source.duration.toFixed(1)} s  ${m.shots.length} shots  ${Math.round(m.cuts_per_minute)} cuts/min  median ${m.shot_seconds.median.toFixed(2)} s  ${path.basename(file)}`);
  } catch (error) {
    console.log(`${id}  failed: ${(error as Error).message}`);
  }
}

const pictures = all.filter((f) => IMAGE.test(f));
if (pictures.length) {
  const ff = await resolveFfmpeg();
  const cols = 7;
  const filter = pictures.map((_, i) => `[${i}:v]scale=300:400:force_original_aspect_ratio=decrease,pad=300:400:(ow-iw)/2:(oh-ih)/2:color=0x202020[v${i}];`).join("");
  const layout = pictures.map((_, i) => `${(i % cols) * 300}_${Math.floor(i / cols) * 400}`).join("|");
  const sheet = path.join(out, "images-sheet.jpg");
  await run(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...pictures.flatMap((p) => ["-i", p]), "-filter_complex", `${filter}${pictures.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${pictures.length}:layout=${layout}:fill=0x202020[out]`, "-map", "[out]", "-q:v", "3", sheet]);
  console.log(`${pictures.length} pictures  sheet ${sheet} (${Math.round((await stat(sheet)).size / 1024)} KB), in this order:`);
  pictures.forEach((p, i) => console.log(`  ${i + 1}. ${path.basename(p)}`));
}
