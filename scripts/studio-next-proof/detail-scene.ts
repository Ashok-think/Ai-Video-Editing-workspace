/** Targeted first-scene proof. Preserves the full r23 project and all prior exports.
 * pnpm exec tsx scripts/studio-next-proof/detail-scene.ts [--out <new folder>]
 * Only the 4.067-second editorial scene renders. Before/after previews use the
 * same already-mastered r23 audio excerpt; no new synthesis or audio gain.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { findComposition, type Project } from "@layerstage/core";
import { copyMotionKit, resolveFfmpeg } from "@layerstage/engine";
import { extractFramePng, probeMedia } from "../../packages/engine/src/media.ts";
import { renderSceneProcess, type ProductionBindings } from "../../packages/engine/src/production.ts";
import { copyStudioTemplate, sceneHtml, type SceneData } from "../../packages/engine/src/studio-reel.ts";
import { sceneTextReviewScript } from "../../apps/desktop/src/main/scene-text-review.ts";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baseline = "C:/LayerStage/research/studio-next-2026-11-30/product-proof";
const { values: args } = parseArgs({ options: { out: { type: "string", default: "C:/LayerStage/research/studio-next-2026-12-01/product-proof-detail" }, focus: { type: "string" }, "reuse-render": { type: "boolean", default: false } } });
const out = path.resolve(args.out!);
if (existsSync(out) && !args["reuse-render"]) throw new Error(`${out} exists; choose a new --out folder or explicitly reuse its completed render.`);
const ffmpeg = (await resolveFfmpeg()).path;
const run = (argv: string[]) => new Promise<string>((resolve, reject) => execFile(ffmpeg, argv, { windowsHide: true, timeout: 120_000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => error ? reject(new Error(stderr || error.message)) : resolve(stdout.trim())));
const baselineReport = JSON.parse(await readFile(path.join(baseline, "proof-report.json"), "utf8")) as { composition_id: string; export: string; audio_mastering: { gain_db: number } };
const project = JSON.parse(await readFile(path.join(baseline, "project.json"), "utf8")) as Project;
const bindingPath = path.join(baseline, "creative/productions/layerstage-your-idea-your-edit-mx3bi7un/bindings.json");
const bindings = JSON.parse(await readFile(bindingPath, "utf8")) as ProductionBindings;
const binding = bindings.scenes.find((scene) => scene.scene_id === "idea" && scene.composition_id === baselineReport.composition_id);
if (!binding) throw new Error("The exact r23 first-scene binding is unavailable.");
const node = findComposition(project, baselineReport.composition_id)?.nodes.find((item) => item.node_id === binding.node_id);
if (!node || node.type !== "video") throw new Error("The original source-backed scene clip is unavailable.");
const source = path.join(baseline, binding.root);
const originalHtml = await readFile(path.join(source, "index.html"), "utf8");
const json = /window\.STUDIO\s*=\s*(\{[\s\S]*?\});\s*window\.LSM_DEFAULTS/.exec(originalHtml)?.[1];
if (!json) throw new Error("The retained scene has no readable STUDIO data.");
const before = JSON.parse(json) as SceneData;
if (before.template !== "editorial-frame" || !before.images[0]?.focus) throw new Error("Expected the exact original editorial image and focus metadata.");
const after = structuredClone(before);
after.framing = "detail";
after.look.palette.grain = 0;
after.chunks = []; // This template uses native captions, so source HTML has no caption dependency.
if (args.focus) {
  const box = args.focus.split(",").map(Number);
  if (box.length !== 4 || box.some((value) => !Number.isFinite(value) || value < 0 || value > 100) || box[2]! <= 0 || box[3]! <= 0 || box[0]! + box[2]! > 100 || box[1]! + box[3]! > 100) throw new Error("--focus requires x,y,width,height percentages inside the source.");
  after.images[0]!.focus = box as [number, number, number, number];
}
const focusChanged = JSON.stringify(before.images[0]!.focus) !== JSON.stringify(after.images[0]!.focus);
await mkdir(out, { recursive: true });
const afterDir = path.join(out, "after-source");
if (args["reuse-render"]) {
  if (await readFile(path.join(afterDir, "index.html"), "utf8") !== sceneHtml(after)) throw new Error("The existing render's scene data changed; use a fresh output folder.");
} else {
  await cp(source, afterDir, { recursive: true });
  await copyMotionKit(afterDir, { force: true });
  await copyStudioTemplate(afterDir, "editorial-frame");
  await writeFile(path.join(afterDir, "index.html"), sceneHtml(after));
}
await writeFile(path.join(out, "before-scene-data.json"), JSON.stringify(before, null, 2));
await writeFile(path.join(out, "after-scene-data.json"), JSON.stringify(after, null, 2));
const imageHash = async (file: string) => createHash("sha256").update(await readFile(file)).digest("hex");
const originalImage = path.join(source, before.images[0].src);
const copiedImage = path.join(afterDir, after.images[0]!.src);
const sourceHash = await imageHash(originalImage), copiedHash = await imageHash(copiedImage);
if (sourceHash !== copiedHash || before.images[0]!.src !== after.images[0]!.src) throw new Error("The source image identity changed.");
const beforeVideo = path.join(out, "before-scene.mp4"), afterVideo = path.join(out, "after-scene.mp4");
await copyFile(path.join(baseline, project.assets[node.asset_id]!.path), beforeVideo);
const desktop = path.join(repo, "apps/desktop");
process.env.LAYERSTAGE_SCENE_RENDERER = JSON.stringify([path.join(desktop, "node_modules/electron/dist/electron.exe"), desktop]);
const request = { root: afterDir, entry: "index.html", params: { grain: 0, framing: "detail", accent: after.look.accent, title: after.slots.title }, width: after.stage.width, height: after.stage.height, fps: after.stage.fps, duration: after.duration, out: afterVideo, poster: { at: 3.8, file: path.join(out, "after-poster.png") } };
await writeFile(path.join(out, "render-request.json"), JSON.stringify(request, null, 2));
process.stdout.write(args["reuse-render"] ? "Reusing the completed scene render for focal/frame analysis\n" : "Rendering the isolated editorial scene with grain=0, framing=detail\n");
const rendered = args["reuse-render"] ? JSON.parse(await readFile(path.join(out, "render-result.json"), "utf8")) as Awaited<ReturnType<typeof renderSceneProcess>> : await renderSceneProcess(request);
await writeFile(path.join(out, "render-result.json"), JSON.stringify(rendered, null, 2));
if (!rendered.ok) throw new Error(rendered.error ?? "Scene render failed.");
const textReview = JSON.parse(await readFile(afterVideo + ".text-review.json", "utf8")) as { sampled_frames: { truncated: boolean; error?: string }[]; findings: unknown[] };
if (textReview.findings.length || textReview.sampled_frames.some((frame) => frame.error || frame.truncated)) throw new Error("The actual renderer reported incomplete or problematic DOM text evidence; inspect after-scene.mp4.text-review.json.");

// The same mastered AAC packets accompany both caption-free scene previews.
for (const [file, dest] of [[beforeVideo, "before-preview.mp4"], [afterVideo, "after-preview.mp4"]]) await run(["-hide_banner", "-loglevel", "error", "-y", "-i", file!, "-i", baselineReport.export, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-t", String(after.duration), path.join(out, dest!)]);
const audioHash = (file: string) => run(["-hide_banner", "-loglevel", "error", "-i", file, "-map", "0:a:0", "-vn", "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-"]);
const beforeAudioHash = await audioHash(path.join(out, "before-preview.mp4")), afterAudioHash = await audioHash(path.join(out, "after-preview.mp4"));
if (beforeAudioHash !== afterAudioHash) throw new Error("The compared previews do not contain identical mastered audio packets.");

// Inspect the actual final crop geometry and random-access seeks in an isolated
// local Chromium instance. This does not use or modify a person's browser session.
const mime: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".ttf": "font/ttf", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const file = path.resolve(out, "." + decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname));
    const relative = path.relative(out, file);
    if (relative.startsWith("..") || path.isAbsolute(relative)) { res.writeHead(403).end(); return; }
    res.setHeader("content-type", mime[path.extname(file)] ?? "application/octet-stream");
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const desktopRequire = createRequire(path.join(desktop, "package.json"));
interface LocalPage {
  on(event: "pageerror", handler: (error: Error) => void): void;
  goto(url: string): Promise<unknown>;
  evaluate<T = unknown>(script: string): Promise<T>;
  screenshot(options?: { path?: string }): Promise<Buffer>;
}
interface LocalBrowser { newPage(options: { viewport: { width: number; height: number }; deviceScaleFactor: number }): Promise<LocalPage>; close(): Promise<void> }
const { chromium } = desktopRequire("@playwright/test") as { chromium: { launch(options: { headless: boolean; args?: string[] }): Promise<LocalBrowser> } };
let browser: LocalBrowser | undefined;
let geometry: unknown[] = [], deterministic = false;
try {
  browser = await chromium.launch({ headless: true, args: ["--disable-gpu", "--disable-lcd-text"] });
  const page = await browser.newPage({ viewport: { width: after.stage.width, height: after.stage.height }, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/after-source/index.html`);
  await page.evaluate("Promise.resolve(window.layerstage.ready)");
  const seek = async (time: number) => page.evaluate<void>(`(async () => { await window.layerstage.seek(${time}); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); })()`);
  for (const time of [0, 1.5, 1.8, 2.2, 3.8]) {
    await seek(time);
    const measured = await page.evaluate<{ focus_in_panel: boolean; grain_layers: number } & Record<string, unknown>>(String.raw`(() => {
      const image = document.querySelector('[data-layerstage-id="editorial-primary-image"]');
      const card = document.querySelector('[data-layerstage-id="editorial-source"]');
      if (!image || !card || !image.complete || !image.naturalWidth) throw new Error("The primary source image is not ready.");
      const f = image.dataset.layerstageFocus.split(",").map(Number), r = image.getBoundingClientRect(), c = card.getBoundingClientRect();
      const focus = { x: r.x + r.width * f[0] / 100, y: r.y + r.height * f[1] / 100, width: r.width * f[2] / 100, height: r.height * f[3] / 100 };
      const rect = b => ({ x: b.x, y: b.y, width: b.width, height: b.height });
      return { natural: { width: image.naturalWidth, height: image.naturalHeight }, image: rect(r), card: rect(c), focus, focus_in_panel: focus.x >= c.x - 2 && focus.y >= c.y - 2 && focus.x + focus.width <= c.right + 2 && focus.y + focus.height <= c.bottom + 2, grain_layers: document.querySelectorAll(".lsm-grain").length, focus_metadata: f };
    })()`);
    const dom = await page.evaluate(sceneTextReviewScript(Math.round(time * after.stage.fps), time, after.stage.width, after.stage.height, 28)) as { findings: unknown[]; truncated: boolean; error?: string };
    geometry.push({ time, ...measured, text_findings: dom.findings.length, truncated: dom.truncated, error: dom.error });
    if (!measured.focus_in_panel || measured.grain_layers || dom.findings.length || dom.error || dom.truncated) throw new Error(`Focal/text/texture inspection failed at ${time}s.`);
  }
  const styles = () => page.evaluate<string>("JSON.stringify(Array.from(document.querySelectorAll('[style]'),e=>[e.tagName,e.getAttribute('data-layerstage-id'),e.getAttribute('style')]))");
  const beforeStyles = await styles();
  const first = await page.screenshot(); await seek(0); await seek(3.8); const again = await page.screenshot();
  const afterStyles = await styles();
  const diffCanvas = new Canvas(after.stage.width, after.stage.height), dc = diffCanvas.getContext("2d");
  dc.drawImage(await loadImage(first), 0, 0); const firstPixels = dc.getImageData(0, 0, diffCanvas.width, diffCanvas.height).data;
  dc.clearRect(0, 0, diffCanvas.width, diffCanvas.height); dc.drawImage(await loadImage(again), 0, 0); const againPixels = dc.getImageData(0, 0, diffCanvas.width, diffCanvas.height).data;
  let changedPixels = 0, maximumChannelDifference = 0, absoluteDifference = 0;
  let minX = diffCanvas.width, minY = diffCanvas.height, maxX = -1, maxY = -1;
  for (let at = 0; at < firstPixels.length; at += 4) {
    let changed = false;
    for (let channel = 0; channel < 3; channel++) { const delta = Math.abs(firstPixels[at + channel]! - againPixels[at + channel]!); absoluteDifference += delta; maximumChannelDifference = Math.max(maximumChannelDifference, delta); if (delta) changed = true; }
    if (changed) { changedPixels++; const x = at / 4 % diffCanvas.width, y = Math.floor(at / 4 / diffCanvas.width); minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  }
  const rasterDifference = { changed_pixels: changedPixels, maximum_channel_difference: maximumChannelDifference, mean_absolute_channel_difference: absoluteDifference / (diffCanvas.width * diffCanvas.height * 3), bounds: changedPixels ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : null };
  await writeFile(path.join(out, "seek-first.png"), first); await writeFile(path.join(out, "seek-again.png"), again);
  await writeFile(path.join(out, "focal-geometry.json"), JSON.stringify(geometry, null, 2));
  await writeFile(path.join(out, "seek-debug.json"), JSON.stringify({ same_png: first.equals(again), same_styles: beforeStyles === afterStyles, raster_difference: rasterDifference, before_styles: JSON.parse(beforeStyles), after_styles: JSON.parse(afterStyles), errors }, null, 2));
  deterministic = first.equals(again);
  if (!deterministic || errors.length) throw new Error(`Random-access scene seek was not deterministic or had errors: ${errors.join("; ")}`);
  await page.screenshot({ path: path.join(out, "dom-after-3.8.png") });
} finally { await browser?.close(); await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }

const sheet = new Canvas(1120, 4 * 1010), ctx = sheet.getContext("2d");
ctx.fillStyle = "#111216"; ctx.fillRect(0, 0, sheet.width, sheet.height);
for (const [row, time] of [0, 1.5, 2.2, 3.8].entries()) for (const [column, video] of [beforeVideo, afterVideo].entries()) {
  const bytes = await extractFramePng(video, time, 1080, ffmpeg);
  await writeFile(path.join(out, `${column ? "after" : "before"}-${time.toFixed(1)}.png`), bytes);
  const frame = await loadImage(bytes), x = column * 560, y = row * 1010;
  ctx.drawImage(frame, x + 10, y + 34, 540, 960); ctx.fillStyle = "#eeeef5"; ctx.font = "18px sans-serif"; ctx.fillText(`${column ? "Detail / grain 0" : "Original overview / grain 0.035"} · ${time.toFixed(1)} s`, x + 10, y + 24);
}
await writeFile(path.join(out, "before-after-frames.png"), await sheet.encode("png"));
const beforeInfo = await probeMedia(beforeVideo, ffmpeg), afterInfo = await probeMedia(afterVideo, ffmpeg);
const beforeBytes = (await stat(beforeVideo)).size, afterBytes = (await stat(afterVideo)).size;
const sameSettings = JSON.stringify(beforeInfo.video) === JSON.stringify(afterInfo.video) && beforeInfo.duration === afterInfo.duration;
if (!sameSettings) throw new Error("The compared scene files have unmatched dimensions, codec, fps or duration.");
const report = { date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()), scope: "One 4.067-second source scene only; complete r23 project and comparison baselines were not edited", comparison_kind: focusChanged ? "Separate corrected-focus usability variant; not the same-focus control" : "Controlled same-focus comparison", before: { file: beforeVideo, bytes: beforeBytes, media: beforeInfo }, after: { file: afterVideo, bytes: afterBytes, media: afterInfo, render: rendered }, matched_media_settings: sameSettings, byte_change_percent: (afterBytes / beforeBytes - 1) * 100, image: { sha256: sourceHash, copied_sha256: copiedHash, unchanged: true, before_focus: before.images[0]!.focus, after_focus: after.images[0]!.focus, focus_changed: focusChanged }, audio: { reused_full_reel: baselineReport.export, common_gain_db_already_applied: baselineReport.audio_mastering.gain_db, new_gain: false, before_packets_sha256: beforeAudioHash, after_packets_sha256: afterAudioHash, identical: true }, DOM: { actual_renderer_sampled_frames: textReview.sampled_frames.length, actual_renderer_findings: textReview.findings.length, focal_geometry: geometry, deterministic_seek: deterministic, seek_conditions: "Isolated headless Chromium with --disable-gpu and --disable-lcd-text; 3.8s -> 0 -> 3.8s screenshots are byte-identical." }, limitations: ["File sizes reflect these different visual choices at matched scene settings; this is not an encoder-efficiency or competitor-superiority claim.", ...(focusChanged ? ["The focal box changed deliberately to retain the complete brief heading and prompt lines; do not reuse the original same-focus percentage as a claim for this crop."] : ["The preserved focal box excludes part of the raster UI label and first prompt word. Its geometry is preserved faithfully; the source selection still needs editorial correction."]), "Both previews are source-scene comparisons without native caption layers. They reuse the same mastered r23 audio excerpt.", "Focal integrity checks source identity, declared geometry and rendered placement, not semantic recognition or raster-text legibility.", "No source image, original project, complete movie or previous benchmark output was overwritten."] };
await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
await writeFile(path.join(out, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LayerStage source detail proof</title><style>body{margin:0;background:#111216;color:#eeeef5;font:16px/1.6 system-ui}main{max-width:1120px;margin:auto;padding:32px}h1{font-size:40px;line-height:1.1}.pair{display:flex;flex-wrap:wrap;gap:24px}figure{margin:0;max-width:440px}video{width:100%;max-height:700px}a{color:#cabdff}img{max-width:100%}p{max-width:80ch}</style><main><h1>Show the detail that matters.</h1><p>A targeted first-scene comparison using the exact same source screenshot${focusChanged ? ", with a deliberately corrected focal box to retain the complete brief heading and prompt" : " and focal box"}. The detail framing moves the actual source region into the dominant image; film grain is disabled. No other scene was rendered.</p><div class="pair"><figure><video controls preload="metadata" src="before-preview.mp4"></video><figcaption>Preserved overview, grain 0.035</figcaption></figure><figure><video controls preload="metadata" src="after-preview.mp4"></video><figcaption>${focusChanged ? "Corrected focus / " : ""}Detail framing, grain 0</figcaption></figure></div><p>Raw scene files: ${(beforeBytes / 1048576).toFixed(2)} MiB → ${(afterBytes / 1048576).toFixed(2)} MiB (${report.byte_change_percent.toFixed(1)}%). Codec, dimensions, frame rate and duration match. The visual content changed; this does not measure encoder efficiency${focusChanged ? " or repeat the original same-focus control" : ""}.</p><p><a href="report.json">Measurements and focal geometry</a> · <a href="after-scene.mp4.text-review.json">Actual renderer text evidence</a> · <a href="after-source/index.html">Editable source scene</a></p><img src="before-after-frames.png" alt="Actual before and after frames at four times"><ul>${report.limitations.map((note) => `<li>${esc(note)}</li>`).join("")}</ul></main></html>`);
process.stdout.write(JSON.stringify({ ready: true, out, matched_settings: sameSettings, before_bytes: beforeBytes, after_bytes: afterBytes, byte_change_percent: report.byte_change_percent, renderer_frames: rendered.frames, DOM_findings: textReview.findings.length, focal_samples: geometry.length, deterministic_seek: deterministic, image_unchanged: true, audio_packets_identical: true }, null, 2) + "\n");
