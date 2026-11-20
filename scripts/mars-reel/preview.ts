/**
 * Renders posters of every Mars reel scene (or the scenes named) with LayerStage's sandboxed
 * scene renderer, at chosen moments, for a quick look before a full build.
 *   tsx scripts/mars-reel/preview.ts --images <nasa jpgs> --out <folder> [--at 0.3,0.7] [scene ids...]
 */
import { execFile } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { FONTS, SCENES, sceneHtml } from "./scenes.ts";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const desktop = path.join(root, "apps/desktop");
const electron = path.join(desktop, "node_modules/electron/dist", process.platform === "win32" ? "electron.exe" : "electron");
const { values, positionals } = parseArgs({ options: { images: { type: "string" }, out: { type: "string" }, at: { type: "string", default: "0.6" } }, allowPositionals: true });
const out = path.resolve(values.out!);
const fractions = values.at!.split(",").map(Number);

for (const s of SCENES.filter((x) => !positionals.length || positionals.includes(x.id))) {
  const sd = path.join(out, "src", s.id);
  await mkdir(sd, { recursive: true });
  await writeFile(path.join(sd, "index.html"), sceneHtml(s));
  await copyFile(path.join(here, "kit.js"), path.join(sd, "kit.js"));
  for (const f of Object.values(FONTS)) await copyFile(path.join(root, "packages/fonts/files", f), path.join(sd, f));
  for (const f of Object.values(s.files)) await copyFile(path.join(values.images!, f), path.join(sd, f));
  for (const fr of fractions) {
    const at = Math.min(s.duration - 0.02, s.duration * fr);
    const req = path.join(out, `${s.id}-${fr}.json`);
    const poster = path.join(out, `${s.id}-${fr.toFixed(2)}.png`);
    // A one-frame render around the moment: the renderer writes the poster at `at`.
    await writeFile(req, JSON.stringify({ root: sd, entry: "index.html", params: {}, width: 1080, height: 1920, fps: 30, duration: s.duration, out: path.join(out, `${s.id}.mp4`), poster: { at, file: poster } }));
    await run(electron, [desktop, "--render-scene", req], { timeout: 300_000 });
    const res = JSON.parse(await readFile(`${req}.result.json`, "utf8"));
    process.stdout.write(`${s.id} @${at.toFixed(2)}s: ${res.ok ? "ok" : res.error} ${res.ms}ms${res.blocked?.length ? ` blocked ${res.blocked.join(",")}` : ""}\n`);
  }
}
