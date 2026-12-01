/**
 * A source-backed product proof through the actual Studio reel pipeline.
 * No network, model download, new synthesis, user-project replacement or installed-app changes.
 *
 * pnpm exec tsx scripts/studio-next-proof/build.ts --studio-image <current Studio PNG>
 *   [--out C:/LayerStage/research/studio-next-2026-11-30/product-proof]
 *   [--speech-dir C:/LayerStage/research/studio-next-2026-11-29] [--plan]
 *   --resume-proof preserves previous documents/frames and reuses this proof's
 *   existing scene cache while keeping all prior MP4 exports.
 *   --master-existing additionally reuses the previous imported composition:
 *   only its native audio is mastered and exported; no HTML scene renders.
 *
 * The reused speech is the real Windows SAPI proof, with its measured source-word
 * onsets. The screenshot is selected through the same saved asset-plan function
 * used by studio_asset_plan, then consumed by buildReel without explicit images.
 */
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { copyFile, cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { findComposition, parseProject, TICKS_PER_SECOND, type Asset } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore, exportVideo, importMediaFile, resolveFfmpeg, verifyRenderedSync } from "@layerstage/engine";
import { extractFramePng, probeMedia } from "../../packages/engine/src/media.ts";
import { qualityReview } from "../../packages/engine/src/quality-director.ts";
import { masterReelAudio } from "../../packages/engine/src/reel-mastering.ts";
import { bindReelAssetPlan } from "../../packages/engine/src/reel-asset-plan.ts";
import { buildReel, checkReelSpec, planReel, punctuateWords, summarizeReelPlan, type BuildReelResult, type ReelSpec } from "../../packages/engine/src/studio-reel.ts";
import { planProjectBeatAssets } from "../../packages/mcp-server/src/beat-asset-tools.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({ options: {
  "studio-image": { type: "string" },
  "speech-dir": { type: "string", default: "C:/LayerStage/research/studio-next-2026-11-29" },
  out: { type: "string", default: "C:/LayerStage/research/studio-next-2026-11-30/product-proof" },
  plan: { type: "boolean", default: false },
  "resume-proof": { type: "boolean", default: false },
  "master-existing": { type: "boolean", default: false },
} });
if (!args["studio-image"]) throw new Error("--studio-image must name a screenshot of the current Studio creation screen.");
if (args["master-existing"] && !args["resume-proof"]) throw new Error("--master-existing requires --resume-proof and a completed proof.");
const image = path.resolve(args["studio-image"]);
const speechDir = path.resolve(args["speech-dir"]!);
const out = path.resolve(args.out!);
const reportDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const displayDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(new Date());
const native = JSON.parse(await readFile(path.join(speechDir, "local-speech-native-timing.json"), "utf8")) as {
  text: string; seconds: number; words: { text: string; start: number; end: number }[];
  provider: string; voice: string; timing: string; timing_source: string; license: string;
};
if (native.provider !== "windows-sapi" || native.timing !== "measured" || native.timing_source !== "sapi-word-events") throw new Error("This proof requires the existing measured Windows narration.");
const words = punctuateWords(native.words, native.text);
const spec: ReelSpec = {
  title: "LayerStage — your idea, your edit",
  duration: 12,
  stage: { width: 1080, height: 1920, fps: 30 },
  narration: { file: path.join(speechDir, "local-speech-proof.wav"), origin: `Existing local Windows speech proof (${native.voice}); native SAPI word events, without time scaling`, license: native.license },
  transcript: { words },
  music: { mood: "lofi", bpm: 100, seed: 30 },
  look: { theme: "midnight", accent: "#bba7ff", display_font: "space-grotesk-bold.ttf", body_font: "dm-sans-bold.ttf", grade: "none" },
  captions: { style: "clean", skip: ["native"] },
  sfx: { density: "mid" },
  segments: [
    { id: "idea", template: "editorial-frame", kicker: "LAYERSTAGE / AI CREATIVE STUDIO", title: "From a clear idea.", items: ["A real Studio screen. An editable brief."], emphasis: ["idea"] },
    { id: "native", template: "diagram-flow", at: "Native layers", kicker: "SOURCE-BACKED EDITING", title: "Built to stay editable.", items: ["Native layers", "Every scene", "Adjustable"], images: [] },
    { id: "local", template: "voice-wave", at: "keeps narration", kicker: "ON THIS COMPUTER", title: "Speech stays local.", items: ["Local narration", "Measured timing"], emphasis: ["narration"], images: [] },
  ],
};
const checked = checkReelSpec(spec);
if (!checked.ok) throw new Error(JSON.stringify(checked.problems));
if (args.plan) {
  const plan = planReel(spec, { words, timing: "tts", narration_seconds: native.seconds });
  process.stdout.write(JSON.stringify(summarizeReelPlan(plan), null, 2) + "\n");
  process.exit(0);
}
if (existsSync(out) && !args["resume-proof"]) throw new Error(`${out} already exists; choose a new --out folder or explicitly resume this proof.`);
if (!args["resume-proof"] && !existsSync(image)) throw new Error(`Studio screenshot not found: ${image}`);

const desktop = path.join(root, "apps/desktop");
process.env.LAYERSTAGE_SCENE_RENDERER = JSON.stringify([path.join(desktop, "node_modules/electron/dist/electron.exe"), desktop]);
const ffmpeg = (await resolveFfmpeg()).path;
const exampleDir = path.join(root, "examples/launch-kit");
const example = parseProject(JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")));
const font = (id: string): [string, Asset] => [id, example.assets[id]!];
const fonts = { heading: font("font-anton"), body: font("font-inter") };
let store: ProjectStore, screenshotId: string, previousExport: string | undefined;
if (args["resume-proof"]) {
  const previous = JSON.parse(await readFile(path.join(out, "proof-report.json"), "utf8")) as { project?: string; export?: string; asset_plan?: { actual_screenshot_asset?: string } };
  if (!previous.project || path.resolve(previous.project) !== out || !previous.asset_plan?.actual_screenshot_asset) throw new Error("Only a completed product proof made by this script can be resumed.");
  store = await ProjectStore.open(out);
  screenshotId = previous.asset_plan.actual_screenshot_asset;
  previousExport = previous.export;
  if (store.project.assets[screenshotId]?.kind !== "image") throw new Error("This proof's original screenshot asset is missing.");
  const backup = path.join(out, "proof-history", new Date().toISOString().replace(/[:.]/g, "-"));
  await mkdir(backup, { recursive: true });
  for (const name of ["project.json", "input-spec.json", "bound-spec.json", "build-result.json", "quality-result.json", "proof-report.json", "native-editability.json", "mastering-result.json", "encoded-audio.json", "video-only-identity.json", "index.html"]) if (existsSync(path.join(out, name))) await copyFile(path.join(out, name), path.join(backup, name));
  await cp(path.join(out, "proof"), path.join(backup, "proof"), { recursive: true });
  process.stdout.write(`Previous proof documents and frames preserved in ${backup}; existing exports remain.\n`);
} else {
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, asset] of [fonts.heading, fonts.body]) for (const rel of [asset.path, asset.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(exampleDir, rel), path.join(out, rel));
  store = await ProjectStore.create(out, newProject({ kind: "video", format: "9:16", name: spec.title, seconds: 12, fonts }));
  const imported = await importMediaFile(store, image, { name: "current-studio", actor: "proof", license: { name: "Original LayerStage browser-preview UI screenshot from this source build; project-owner authorized" } });
  if (!imported.result.ok) throw new Error("Could not import the Studio screenshot.");
  screenshotId = imported.asset_id;
}
const assetPlan = await planProjectBeatAssets(store, {
  beats: [{ beat_id: "idea", purpose: "proof", role: "evidence", terms: ["LayerStage", "Studio", "brief"], duration: 4.0667, target_aspect: 1.5, choice: { asset_id: screenshotId, focus: [24, 22, 60, 60], protected: true } }],
  assets: [{ asset_id: screenshotId, roles: ["evidence"], purposes: ["proof", "context"], tags: ["LayerStage", "Studio", "brief"], description: "Current Studio creation screen captured from the browser preview of this source build. It demonstrates the UI, not a live provider request." }],
});
if (!assetPlan.decisions[0]?.binding || assetPlan.decisions[0].issues.length) throw new Error("The screenshot's saved beat binding is unresolved.");
const bound = await bindReelAssetPlan(store, spec);
if (!bound.segments[0]?.images?.some((im) => "asset_id" in im && im.asset_id === screenshotId)) throw new Error("buildReel's saved asset binding did not select the imported screenshot.");
await writeFile(path.join(out, "input-spec.json"), JSON.stringify(spec, null, 2));
await writeFile(path.join(out, "bound-spec.json"), JSON.stringify(bound, null, 2));
const began = performance.now();
const result: BuildReelResult = args["master-existing"]
  ? JSON.parse(await readFile(path.join(out, "build-result.json"), "utf8")) as BuildReelResult
  : await buildReel(store, spec, { actor: "proof", target: null, export: false, reviews: false, ffmpegPath: ffmpeg, onProgress: (detail) => process.stdout.write(detail + "\n") });
await writeFile(path.join(out, "build-result.json"), JSON.stringify(result, null, 2));
if (!result.ok || !result.composition_id || !result.production_id) throw new Error(JSON.stringify({ issues: result.issues, problems: result.problems }));
// Run the same mastering helper as the normal reviewed Studio build, then make
// one export. Full Quality Director below performs the picture review once.
process.stdout.write("Measuring and mastering this production's native audio tracks\n");
const mastering = await masterReelAudio(store, result.composition_id, { production_id: result.production_id, actor: "proof-mastering", ffmpegPath: ffmpeg });
await writeFile(path.join(out, "mastering-result.json"), JSON.stringify(mastering, null, 2));
await writeFile(path.join(result.workspace, "audio-mastering.json"), JSON.stringify(mastering, null, 2));
if (mastering.verification_error) throw new Error(mastering.verification_error);
process.stdout.write(JSON.stringify({ event: "native_master_measured", composition_id: result.composition_id, production_id: result.production_id, applied: mastering.applied, verified: mastering.verified, gain: mastering.plan.gain, gain_db: mastering.plan.gain_db, after_lufs: mastering.after?.integrated_lufs, after_true_peak_dbfs: mastering.after?.true_peak_dbfs, evidence_file: path.join(out, "mastering-result.json"), source_workspace: result.workspace }) + "\n");
result.reviews.audio = mastering.after;
result.notes.push(...mastering.limitations);
process.stdout.write("Exporting the mastered native composition\n");
const masteredProject = await store.reload();
const exportPath = await store.exportPath(`${result.composition_id}-r${masteredProject.revision}.mp4`);
const exported = await exportVideo(store.dir, masteredProject, result.composition_id, exportPath, { format: "mp4", label: "ai", ffmpegPath: ffmpeg });
const soundPlan = JSON.parse(await readFile(path.join(out, "creative/sound-plan.json"), "utf8")) as { placements: Parameters<typeof verifyRenderedSync>[1] };
const sync = await verifyRenderedSync(exported.output, soundPlan.placements, { fps: 30, ffmpegPath: ffmpeg });
result.export = { file: exported.output, sync: sync.summary };
await writeFile(path.join(out, "creative/studio-reel-sync.json"), JSON.stringify(sync, null, 2));
const builtRecord = JSON.parse(await readFile(path.join(out, "creative/studio-reel.json"), "utf8")) as Record<string, unknown>;
await writeFile(path.join(out, "creative/studio-reel.json"), JSON.stringify({ ...builtRecord, export: result.export, reviews: result.reviews, mastering: "audio-mastering.json", notes: result.notes }, null, 2));
await writeFile(path.join(out, "build-result.json"), JSON.stringify(result, null, 2));
const buildMs = Math.round(performance.now() - began);
// Exercise every new native audio clip through the real revisioned patch store.
// The inverse restores the exact exported composition; the exported media is
// retained, and no temporary edit is left in the finished project.
const exportedRevision = store.project.revision;
const exportedComposition = findComposition(store.project, result.composition_id)!;
const beforeEdit = JSON.stringify(exportedComposition);
const audioNodes = exportedComposition.nodes.filter((node) => node.type === "audio");
if (!audioNodes.length) throw new Error("The proof has no native audio tracks to edit.");
const editedVolumes = new Map(audioNodes.map((node) => [node.node_id, node.volume > 0 ? node.volume * 0.9 : 0.05]));
const edit = await store.update(() => audioNodes.map((node) => ({ op: "update_node" as const, node_id: node.node_id, set: { volume: editedVolumes.get(node.node_id)! } })), { actor: "proof-native-editor", message: "Verify every native audio track remains editable" });
if (!edit.ok) throw new Error("Native audio track editing failed.");
const editedComposition = findComposition(store.project, result.composition_id)!;
const allEdited = audioNodes.every((node) => editedComposition.nodes.some((edited) => edited.type === "audio" && edited.node_id === node.node_id && edited.volume === editedVolumes.get(node.node_id)));
const undone = await store.apply(edit.inverse);
if (!undone.ok) throw new Error("The native audio edit inverse failed.");
const reopened = await ProjectStore.open(out);
const restored = JSON.stringify(findComposition(reopened.project, result.composition_id)) === beforeEdit;
if (!allEdited || !restored) throw new Error("Native audio editing, inverse restoration or reopening did not preserve the exported composition.");
await store.reload();
const nativeEditability = { tested: true, exported_revision: exportedRevision, edited_revision: edit.revision, restored_revision: reopened.project.revision, operation: "update_node.volume, then the engine's inverse patch, then ProjectStore.open", all_native_audio_edited: allEdited, exact_exported_composition_restored: restored, saved_and_reopened: true,
  tracks: audioNodes.map((node) => ({ node_id: node.node_id, role: node.role, asset_id: node.asset_id, volume_before: node.volume, volume_during_test: editedVolumes.get(node.node_id), volume_after: node.volume })) };
await writeFile(path.join(out, "native-editability.json"), JSON.stringify(nativeEditability, null, 2));
const reviewBegan = performance.now();
const quality = await qualityReview(store, result.composition_id, { max_passes: 1, ffmpegPath: ffmpeg });
await writeFile(path.join(out, "quality-result.json"), JSON.stringify(quality, null, 2));
const reviewMs = Math.round(performance.now() - reviewBegan);
const encodedMeter = await new Promise<string>((resolve, reject) => execFile(ffmpeg, ["-hide_banner", "-nostdin", "-i", result.export!.file, "-vn", "-sn", "-af", "ebur128=peak=true", "-f", "null", "-"], { windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (error, _stdout, stderr) => error ? reject(error) : resolve(stderr)));
const encodedSummary = encodedMeter.slice(encodedMeter.lastIndexOf("Summary:"));
const encodedLufs = Number(/I:\s+(-?[\d.]+)\s+LUFS/.exec(encodedSummary)?.[1]);
const encodedTruePeak = Number(/Peak:\s+(-?[\d.]+)\s+dBFS/.exec(encodedSummary)?.[1]);
if (!Number.isFinite(encodedLufs) || !Number.isFinite(encodedTruePeak)) throw new Error("The encoded MP4 audio meter did not return finite loudness and true peak.");
const encodedAudio = { integrated_lufs: encodedLufs, true_peak_dbfs: encodedTruePeak, method: "FFmpeg EBU R128, peak=true, measured from the encoded MP4 audio stream; this includes AAC encoding effects." };
await writeFile(path.join(out, "encoded-audio.json"), JSON.stringify(encodedAudio, null, 2));
const hashVideo = (file: string) => new Promise<string>((resolve, reject) => execFile(ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", file, "-map", "0:v:0", "-an", "-c:v", "copy", "-f", "hash", "-hash", "sha256", "-"], { windowsHide: true, timeout: 60_000, maxBuffer: 1024 * 1024 }, (error, stdout) => error ? reject(error) : resolve(stdout.trim())));
const videoIdentity = previousExport ? { previous: previousExport, final: result.export.file, previous_h264_payload_sha256: await hashVideo(previousExport), final_h264_payload_sha256: await hashVideo(result.export.file), identical_video_payload: false, method: "FFmpeg stream-copy SHA-256 hash muxer on the H.264 video packets; no decoding, filtering or rendering" } : undefined;
if (videoIdentity) { videoIdentity.identical_video_payload = videoIdentity.previous_h264_payload_sha256 === videoIdentity.final_h264_payload_sha256; await writeFile(path.join(out, "video-only-identity.json"), JSON.stringify(videoIdentity, null, 2)); }
const proof = path.join(out, "proof");
await mkdir(proof, { recursive: true });
const times = [0, 0.7, 1.7, 3.5, 4.0333, 4.0667, 4.5, 5.7, 6.5, 7.9333, 7.9667, 8.5, 9.5, 10.5, 11.5];
const sheet = new Canvas(4 * 294, 4 * 553);
const ctx = sheet.getContext("2d");
ctx.fillStyle = "#101114"; ctx.fillRect(0, 0, sheet.width, sheet.height);
for (const [i, at] of times.entries()) {
  const bytes = await extractFramePng(result.export.file, at, 540, ffmpeg);
  await writeFile(path.join(proof, `frame-${i.toString().padStart(2, "0")}-${at.toFixed(3)}.png`), bytes);
  const frame = await loadImage(bytes), x = i % 4 * 294, y = Math.floor(i / 4) * 553;
  ctx.drawImage(frame, x + 8, y + 30, 278, 494);
  ctx.font = "16px sans-serif"; ctx.fillStyle = "#ececf2"; ctx.fillText(`${at.toFixed(3)} s`, x + 8, y + 22);
}
await writeFile(path.join(proof, "contact-sheet.png"), await sheet.encode("png"));
const project = await store.reload(), composition = findComposition(project, result.composition_id)!;
const media = await probeMedia(result.export.file, ffmpeg);
const reelRecord = JSON.parse(await readFile(path.join(out, "creative/studio-reel.json"), "utf8")) as { import: { scenes: { id: string; rendered_by: string; ms?: number }[] } };
const preservedExports = (await readdir(path.join(out, "exports"))).filter((file) => file.endsWith(".mp4")).sort();
if (previousExport && !preservedExports.includes(path.basename(previousExport))) throw new Error("The preceding proof export was not preserved.");
const report = {
  date: reportDate, project: out, export: result.export.file, composition_id: result.composition_id,
  dimensions: media.video, seconds: media.duration / TICKS_PER_SECOND, has_audio: Boolean(media.audio),
  build_ms: buildMs, review_ms: reviewMs,
  preserved_exports: preservedExports,
  build_route: args["master-existing"] ? "Existing source scenes preserved; native-track mastering and one new export" : "Studio reel build, native-track mastering and one export",
  scene_render_work: reelRecord.import.scenes.map((scene) => args["master-existing"] ? { id: scene.id, rendered_by: scene.rendered_by, renderer_ms: 0, reused_existing_scene_asset: true } : { id: scene.id, rendered_by: scene.rendered_by, renderer_ms: scene.ms, cache_reused: scene.ms === 0 }),
  speech: { provider: native.provider, voice: native.voice, timing_source: native.timing_source, source_seconds: native.seconds, new_synthesis: false },
  asset_plan: { saved: "creative/asset-plan.json", actual_screenshot_asset: screenshotId, consumed_without_explicit_images: true },
  native_layers: composition.nodes.reduce<Record<string, number>>((counts, n) => { counts[n.type] = (counts[n.type] ?? 0) + 1; return counts; }, {}),
  native_editability: nativeEditability,
  audio_mastering: { applied: mastering.applied, verified: mastering.verified, gain_db: mastering.plan.gain_db, tracks: mastering.plan.tracks, before_lufs: mastering.before.integrated_lufs, after_lufs: mastering.after?.integrated_lufs, after_true_peak_dbfs: mastering.after?.true_peak_dbfs, limitations: mastering.limitations, evidence: "mastering-result.json" },
  encoded_audio: encodedAudio,
  video_identity: videoIdentity,
  quality: { passed: quality.passed, requests: quality.requests.map((r) => ({ check: r.check, severity: r.severity, at: r.at, issue: r.issue })), scene_text: quality.measured.scene_text },
  limitations: ["Product demonstration, not a controlled competitor benchmark.", "The speech is a reused Windows synthetic narration proof; no human voice quality claim.", "The illustrated process is supplied editorial copy; the screenshot shows the real current browser-preview UI, not a live connected model request.", "Measured checks are not watching or listening; inspect the exported motion and sound separately.", "Uses the current built desktop renderer, not a newly installed release."],
};
await writeFile(path.join(out, "proof-report.json"), JSON.stringify(report, null, 2));
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const videoPath = (file: string) => `exports/${encodeURIComponent(path.basename(file))}`;
await writeFile(path.join(out, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LayerStage Studio proof — ${displayDate}</title>
<style>body{margin:0;background:#101114;color:#ececf2;font:16px/1.55 system-ui,sans-serif}main{max-width:1120px;margin:auto;padding:40px 24px}h1{font-size:clamp(30px,5vw,52px);line-height:1.08;max-width:800px}h2{font-size:23px}a{color:#c7b8ff}p{max-width:78ch;color:#b4b5c0}.eyebrow{letter-spacing:.12em;font-size:12px}.videos{display:flex;gap:28px;flex-wrap:wrap}figure{margin:0;max-width:360px}video{width:100%;max-height:640px;background:#08090b;border:1px solid #383a45;border-radius:12px}figcaption{padding:10px 0;color:#b4b5c0}.facts{display:flex;gap:12px;flex-wrap:wrap;margin:24px 0}.facts span{border:1px solid #383a45;padding:8px 12px;border-radius:8px}.sheet{max-width:100%;height:auto;border:1px solid #383a45}li{margin:8px 0}code{font-size:.9em}</style>
<main><p class="eyebrow">LAYERSTAGE / SOURCE BUILD / ${displayDate.toUpperCase()}</p><h1>Your idea. Your edit.</h1><p>A real 12-second Studio reel with a source-backed screenshot scene, a supplied-label diagram, measured speech waveform, native captions and separate audio tracks. Every native audio track was edited, restored through its inverse patch and reopened with the exported composition intact.</p>
<div class="facts"><span>1080 × 1920 · 30 fps</span><span>Windows local narration · measured timing</span><span>${report.native_layers.video ?? 0} source-backed scenes · ${report.native_layers.text ?? 0} native captions · ${report.native_layers.audio ?? 0} audio tracks</span></div>
<div class="videos"><figure><video controls preload="metadata" src="${videoPath(result.export.file)}"></video><figcaption>Current proof. ${quality.requests.length} measured review request(s) remain.</figcaption></figure>${previousExport ? `<figure><video controls preload="metadata" src="${videoPath(previousExport)}"></video><figcaption>Preserved preceding proof, before the final native-track mastering pass. Earlier exports are also retained in exports/.</figcaption></figure>` : ""}</div>
<h2>Review findings</h2>${quality.requests.length ? `<ul>${quality.requests.map((r) => `<li><strong>${escape(r.check)}</strong> · ${r.at.toFixed(2)} s · ${escape(r.issue)}</li>`).join("")}</ul>` : "<p>No findings in the checks that ran. Sampling is bounded; this is not a creative-quality score.</p>"}
<h2>Actual exported frames</h2><a href="proof/contact-sheet.png"><img class="sheet" src="proof/contact-sheet.png" alt="Fifteen actual exported frames, including both scene handovers"></a>
<p><a href="proof-report.json">Measured proof report</a> · <a href="quality-result.json">Full Quality Director results</a> · <a href="mastering-result.json">Native mastering evidence and inverse patch</a> · <a href="native-editability.json">Native editing and undo evidence</a> · <a href="encoded-audio.json">Encoded MP4 audio measurement</a>${videoIdentity ? ' · <a href="video-only-identity.json">Video payload identity</a>' : ""} · <a href="creative/asset-plan.json">Saved source-asset plan</a> · <a href="project.json">Editable project data</a></p>
<p>All preserved exports: ${preservedExports.map((file) => `<a href="exports/${encodeURIComponent(file)}">${escape(file)}</a>`).join(" · ")}</p>
<h2>Scope and limits</h2><ul>${report.limitations.map((note) => `<li>${escape(note)}</li>`).join("")}</ul></main></html>`);
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
