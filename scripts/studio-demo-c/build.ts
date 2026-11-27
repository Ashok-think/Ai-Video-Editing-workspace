/**
 * Demo C: "far from home" (20 s, 1080x1920, 30 fps), a reference style transfer with measured proof.
 *
 *   reference reel -> measured profile (measure.ts: shots, camera, energy, flashes, main colours) + an interpretation
 *   judged from its frames (interpretation.ts) -> shot lengths from rhythmFor, each shot's camera move from the
 *   reference shot at the same position, the measured palette, the interpreted type and transitions -> nine HTML
 *   scenes on motion kit v2 (scenes.ts, common.js) with NASA images treated in images.ts -> an original music bed
 *   and bundled CC0 effects on cuts -> LayerStage's MCP production tools (reference_interpret, production_workspace,
 *   production_import, audio_review, visual_review, export_composition) -> the export measured with the same
 *   measurer and compared (compare.ts), plus a side-by-side sheet. Nothing of the reference goes into the video.
 *
 * Run (desktop app built for its scene renderer, MCP server built):
 *   pnpm exec tsx scripts/studio-demo-c/build.ts --out C:/LayerStage/Studio-Proof/demo-c-v1
 *   pnpm exec tsx scripts/studio-demo-c/build.ts --out C:/LayerStage/Studio-Proof/demo-c-preview --preview
 *     (preview: renders the scenes straight with the Electron scene renderer, no project, for looking at them)
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { parseProject, rhythmFor, type Asset, type MeasuredShot, type ReferenceStyleProfile } from "@layerstage/core";
import { newProject, planSoundDesign, type SoundAsset, type SoundEvent } from "@layerstage/edits";
import { ProjectStore, bundledSoundLibrary, copyKitFonts, copyMotionKit, verifyRenderedSync, writeMusicBed, type PaletteColor } from "@layerstage/engine";
import { compareProfiles, sideBySide } from "./compare.ts";
import { drawIcons, prepareImages, type Prepared } from "./images.ts";
import { INTERPRETATION } from "./interpretation.ts";
import { measureVideo } from "./measure.ts";
import { SCENES, sceneHtml, type ShotData, type ShotSpec } from "./scenes.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverJs = path.join(root, "packages/mcp-server/dist/server.js");
const desktop = path.join(root, "apps/desktop");
const electron = path.join(desktop, "node_modules/electron/dist", process.platform === "win32" ? "electron.exe" : "electron");
const log = (s: string) => process.stdout.write(`- ${s}\n`);
const LONG = { timeout: 30 * 60_000 };
const FPS = 30;
const TOTAL = 20;
const MIN_FRAMES = 8;
const REF_ID = "ref-dekzk-znbun";
const BPM = 117.07;
const FONTS = ["poppins-bold.ttf", "barlow-condensed-extrabold.ttf", "press-start-2p.ttf", "caveat-bold.ttf"];
const RIGHTS = "User-supplied style reference (Instagram reel DeKZK_ZNbUN, research/refs/editorial): analysis only, no reuse licence, never placed in a video";

const { values: args } = parseArgs({ options: { research: { type: "string" }, out: { type: "string" }, reference: { type: "string" }, analysis: { type: "string" }, preview: { type: "boolean" } } });
if (!args.out) throw new Error("--out is required");
const RESEARCH = path.resolve(args.research ?? "C:/LayerStage/research");
const REFERENCE = path.resolve(args.reference ?? path.join(RESEARCH, "refs/editorial/videos/DeKZK_ZNbUN.mp4"));
const ANALYSIS = path.resolve(args.analysis ?? "C:/LayerStage/Studio-Proof/demo-c-reference");

type ToolResult = { content: { type: string; text?: string }[]; isError?: boolean };
const body = (r: unknown) => JSON.parse((r as ToolResult).content.find((c) => c.type === "text")!.text!);
const run = (cmd: string, a: string[], env?: NodeJS.ProcessEnv) =>
  new Promise<string>((res, rej) => execFile(cmd, a, { windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...(env ? { env } : {}) }, (e, so, se) => (e ? rej(new Error(`${path.basename(cmd)}: ${se || e.message}`)) : res(`${so}${se}`))));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Camera move for a new shot from the reference shot at the same position: its direction, its rate clamped to a usable range. */
function cameraFor(s: MeasuredShot): ShotSpec["cam"] {
  const z = Math.abs(s.camera_rate.zoom);
  const x = s.camera_rate.x;
  if (s.camera === "push-in" || s.camera === "pull-out") return { kind: s.camera, zoom: r3(clamp(z, 0.04, 1.2)), pan: 0, drift: Math.abs(x) >= 0.1 ? r3(clamp(x, -0.3, 0.3)) : 0 };
  if (s.camera === "pan-left" || s.camera === "pan-right") return { kind: s.camera, zoom: 0, pan: r3(clamp(Math.abs(x), 0.06, 0.18)), drift: 0 };
  // static, subject motion, handheld, unknown: the camera holds; the scene's own motion does the rest.
  return { kind: "static", zoom: 0, pan: 0, drift: 0 };
}

interface Plan {
  lengths: number[];
  frames: number[];
  shots: { i: number; start: number; end: number; cam: ShotSpec["cam"]; reference: { start: number; seconds: number; camera: string; rate: MeasuredShot["camera_rate"] } }[];
  scenes: { id: string; name: string; start: number; end: number; data: ShotData }[];
}

/** Shot lengths from rhythmFor, rounded to frames (at least MIN_FRAMES each), grouped into the scenes. */
function plan(profile: ReferenceStyleProfile): Plan {
  const ref = profile.measured.shots;
  const count = SCENES.reduce((a, s) => a + s.shots, 0);
  if (count !== ref.length) throw new Error(`The scenes hold ${count} shots; the reference has ${ref.length}`);
  const lengths = rhythmFor(profile.measured, TOTAL, count, 0.25);
  const frames = [0];
  let acc = 0;
  for (const l of lengths) frames.push(Math.round((acc += l) * FPS));
  frames[frames.length - 1] = TOTAL * FPS;
  for (let k = 1; k < frames.length; k++) if (frames[k]! - frames[k - 1]! < MIN_FRAMES) frames[k] = frames[k - 1]! + MIN_FRAMES;
  if (frames.at(-1)! !== TOTAL * FPS) throw new Error("Frame rounding changed the length");
  const shots = ref.map((s, i) => ({ i, start: frames[i]! / FPS, end: frames[i + 1]! / FPS, cam: cameraFor(s), reference: { start: s.start, seconds: s.seconds, camera: s.camera, rate: s.camera_rate } }));
  let k = 0;
  const scenes = SCENES.map((def) => {
    const mine = shots.slice(k, k + def.shots);
    k += def.shots;
    const start = mine[0]!.start;
    const end = mine.at(-1)!.end;
    const data: ShotData = { id: def.id, start, duration: r3(end - start), total: TOTAL, shots: mine.map((s) => ({ i: s.i, t0: r3(s.start - start), t1: r3(s.end - start), cam: s.cam })) };
    return { id: def.id, name: def.name, start, end, data };
  });
  return { lengths, frames, shots, scenes };
}

/** One scene folder: kit, fonts, shared js/css, its images, index.html with its timing. */
async function writeScene(sd: string, id: string, data: ShotData, imgDir: string, force = false): Promise<void> {
  const def = SCENES.find((s) => s.id === id)!;
  await mkdir(path.join(sd, "img"), { recursive: true });
  await copyMotionKit(sd, { force });
  await copyKitFonts(sd, FONTS);
  await copyFile(path.join(here, "common.js"), path.join(sd, "common.js"));
  await copyFile(path.join(here, "common.css"), path.join(sd, "common.css"));
  for (const img of def.images) await copyFile(path.join(imgDir, path.basename(img)), path.join(sd, img));
  await writeFile(path.join(sd, "index.html"), sceneHtml(def, data));
}

async function treatedImages(dir: string): Promise<Prepared[]> {
  return [...(await prepareImages(path.join(RESEARCH, "nasa"), dir)), ...(await drawIcons(dir))];
}

/** Preview: render each scene with the Electron scene renderer and make a sheet of every shot's middle frame. */
async function preview(out: string) {
  const ffmpeg = process.env.LAYERSTAGE_FFMPEG ?? "ffmpeg";
  const profile = JSON.parse(await readFile(path.join(ANALYSIS, "profile.json"), "utf8")) as ReferenceStyleProfile;
  const p = plan(profile);
  const imgDir = path.join(out, "img");
  await treatedImages(imgDir);
  const only = process.env.DEMO_C_SCENES ? new Set(process.env.DEMO_C_SCENES.split(",")) : undefined;
  await mkdir(path.join(out, "renders"), { recursive: true });
  for (const s of p.scenes) {
    if (only && !only.has(s.id)) continue;
    const sd = path.join(out, "scenes", s.id);
    await writeScene(sd, s.id, s.data, imgDir, true);
    const req = path.join(out, "renders", `${s.id}.request.json`);
    const mp4 = path.join(out, "renders", `${s.id}.mp4`);
    await writeFile(req, JSON.stringify({ root: sd, entry: "index.html", params: {}, width: 1080, height: 1920, fps: FPS, duration: s.data.duration, out: mp4 }));
    const t0 = Date.now();
    await run(electron, [desktop, "--render-scene", req]).catch(() => undefined);
    const res = JSON.parse(await readFile(`${req}.result.json`, "utf8")) as { ok: boolean; frames: number; error?: string; blocked: string[] };
    log(`${s.id}: ${res.ok ? `${res.frames} frames in ${Math.round((Date.now() - t0) / 1000)} s` : `FAILED ${res.error}`}${res.blocked.length ? `, blocked ${res.blocked.join(" ")}` : ""}`);
  }
  // Sheet: the middle of every shot.
  const tiles = path.join(out, "tiles");
  await mkdir(tiles, { recursive: true });
  let n = 0;
  for (const s of p.scenes) {
    const mp4 = path.join(out, "renders", `${s.id}.mp4`);
    if (!existsSync(mp4)) continue;
    for (const sh of s.data.shots) {
      const at = (sh.t0 + sh.t1) / 2;
      await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-ss", at.toFixed(3), "-i", mp4, "-frames:v", "1", "-vf", `scale=270:480,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='${sh.i} ${(s.start + at).toFixed(2)}s':x=6:y=6:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.6`, path.join(tiles, `${String(n++).padStart(2, "0")}.png`)]);
    }
  }
  await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-framerate", "1", "-start_number", "0", "-i", path.join(tiles, "%02d.png"), "-vf", "tile=7x3:padding=4:margin=4", "-frames:v", "1", "-update", "1", path.join(out, "preview-sheet.png")]);
  for (const f of await readdir(tiles)) await rm(path.join(tiles, f));
  log(`Sheet ${path.join(out, "preview-sheet.png")}`);
}

/** Original synthesized music and its beat grid. */
async function makeMusic(dir: string, stinger: number) {
  await mkdir(dir, { recursive: true });
  const wav = path.join(dir, "music.wav");
  const grid = await writeMusicBed(wav, { seconds: TOTAL, mood: "cinematic", bpm: BPM, stinger, seed: 11 });
  await writeFile(path.join(dir, "music.grid.json"), JSON.stringify(grid, null, 2));
  return { wav, grid, origin: `Original LayerStage cinematic music bed (${BPM} BPM, seed 11). No samples.` };
}

async function build(out: string) {
  if (existsSync(out)) throw new Error(`${out} exists; choose a new folder`);
  const ffmpeg = process.env.LAYERSTAGE_FFMPEG ?? "ffmpeg";

  // 1. Project, then the reference measured into it (the folder layout reference_profile uses).
  const exampleDir = path.join(root, "examples/launch-kit");
  const example = parseProject(JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(exampleDir, rel), path.join(out, rel));
  await ProjectStore.create(out, newProject({ kind: "video", format: "9:16", name: "far from home (Demo C)", project_id: "far-from-home", seconds: TOTAL, fonts }));
  const refDir = path.join(out, "creative", "references", REF_ID);
  const t0 = Date.now();
  const refM = await measureVideo(REFERENCE, refDir, RIGHTS);
  log(`Reference: ${refM.profile.measured.shots.length} shots, ${refM.profile.measured.cuts_per_minute} cuts/min, measured in ${Math.round((Date.now() - t0) / 1000)} s`);
  // The frame sheets the interpretation was judged from (analysis only).
  const sheets = path.join(refDir, "interpretation-sheets");
  await mkdir(sheets, { recursive: true });
  for (const f of ["dense-first3s.jpg", "dense-00-10s.jpg", "dense-10-20s.jpg", "keyframes.png"]) if (existsSync(path.join(ANALYSIS, f))) await copyFile(path.join(ANALYSIS, f), path.join(sheets, f));

  // 2. Plan.
  const p = plan(refM.profile);
  log(`Rhythm: ${p.shots.map((s) => (s.end - s.start).toFixed(2)).join(" ")} s`);
  const shotAt = (i: number) => p.shots[i]!;

  // 3. Images, music, sound plan.
  const imgDir = path.join(out, "creative", "demo-c-images");
  const prepared = await treatedImages(imgDir);
  const music = await makeMusic(path.join(out, "creative", "music"), shotAt(18).start);
  log(`Music: ${music.grid.bpm} BPM, ${music.grid.beats.length} beats, stinger ${music.grid.stinger} s`);
  const ev = (t: number, kind: SoundEvent["kind"], strength: number, ref: string): SoundEvent => ({ t: r3(t), kind, strength, ref });
  const sfxEvents: SoundEvent[] = [
    ev(shotAt(1).start, "whoosh", 0.5, "bar wipes across the giant words"),
    ev(shotAt(3).start, "hit", 0.8, "flash into the held question"),
    ev(shotAt(7).start + 0.05, "click", 0.45, "wheels. types on"),
    ev(shotAt(8).start, "whoosh", 0.55, "close-ups slide past"),
    ev(shotAt(9).start + 0.05, "click", 0.45, "patience. types on"),
    ev(shotAt(10).start, "whoosh", 0.55, "close-ups slide past"),
    ev(shotAt(11).start + 0.05, "click", 0.45, "light. types on"),
    ...[14, 15, 16, 17].map((i, k) => ev(shotAt(i).start, "pop", 0.5 + k * 0.08, `letter ${k + 1} of the word`)),
  ];
  const library: SoundAsset[] = await bundledSoundLibrary();
  const sound = planSoundDesign(sfxEvents, library, { minGap: 0.2, maxPerSecond: 4, gain: { min_db: -20, max_db: -9 } });
  log(`Sound: ${sound.placements.length} placements, ${sound.skipped.length} skipped${sound.skipped.length ? ` (${sound.skipped.map((s) => `${s.event.kind}@${s.event.t}: ${s.reason}`).join("; ")})` : ""}`);
  await mkdir(path.join(out, "creative"), { recursive: true });
  await writeFile(path.join(out, "creative", "sound-plan.json"), JSON.stringify({ events: sfxEvents, placements: sound.placements, skipped: sound.skipped }, null, 2));

  // 4. MCP: the interpretation, then the production workspace.
  const env = { ...(process.env as Record<string, string>), LAYERSTAGE_SCENE_RENDERER: JSON.stringify([electron, desktop]) };
  const client = new Client({ name: "layerstage-demo-c", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", out], env, stderr: "inherit" }));
  const call = async (name: string, a: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: a }, LONG)) as ToolResult;
    const b = body(r);
    if (r.isError) throw new Error(`${name}: ${JSON.stringify(b).slice(0, 1500)}`);
    return b;
  };
  const interp = await call("reference_interpret", { asset_id: REF_ID, interpretation: INTERPRETATION });
  log(`Interpretation saved: ${interp.observations} observations, ${interp.devices} devices`);
  const ws = await call("production_workspace", {});
  const dir: string = ws.workspace;
  if (!ws.renderer_available) throw new Error("The scene renderer is not available");
  log(`Workspace ${dir}`);

  // 5. Scenes and media.
  for (const s of p.scenes) await writeScene(path.join(dir, "scenes", s.id), s.id, s.data, imgDir);
  await mkdir(path.join(dir, "media"), { recursive: true });
  await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", music.wav, "-af", "loudnorm=I=-15:TP=-2:LRA=9", "-ar", "48000", path.join(dir, "media", "music.wav")]);
  const sfxSources = new Map<string, { id: string; path: string; asset: SoundAsset }>();
  for (const pl of sound.placements) {
    if (sfxSources.has(pl.sound)) continue;
    const asset = library.find((s) => s.id === pl.sound)!;
    const id = `sfx-${sfxSources.size + 1}`;
    const rel = `media/${id}${path.extname(asset.file).toLowerCase()}`;
    await copyFile(asset.file, path.join(dir, rel));
    sfxSources.set(pl.sound, { id, path: rel, asset });
  }
  const prov = JSON.parse(await readFile(path.join(root, "scripts/mars-reel/nasa-provenance.json"), "utf8")) as { id: string; title: string; secondary_creator: string | null; page: string }[];
  const usedIds = [...new Set(prepared.filter((x) => x.from !== "original").map((x) => x.from))];
  for (const id of usedIds) await copyFile(path.join(RESEARCH, "nasa", `${id}.jpg`), path.join(dir, "media", `${id}.jpg`));

  const textsCredit = { id: "credit", role: "body", text: "Images: NASA/JPL-Caltech and partners", start: r3(shotAt(18).start + 0.5), duration: r3(TOTAL - shotAt(18).start - 0.5), box: [8, 86, 84, 4], size: 30, font: "Poppins Bold", color: "#5a4e50", align: "center" };
  const manifest = {
    format: "layerstage.production",
    version: 1,
    title: "far from home (Demo C)",
    stage: { width: 1080, height: 1920, fps: FPS },
    duration: TOTAL,
    category: "reel_short",
    producer: { agent: "LayerStage AI Creative Studio (Demo C build)", tools: ["layerstage-mcp", "motion-kit-v2", "reference-profile", "napi-rs-canvas", "beatbed", "ffmpeg"] },
    techniques: ["reference-style-transfer", "kinetic-typography", "purposeful-sfx"],
    sources: [
      { id: "music", kind: "audio", path: "media/music.wav", role: "music", origin: `${music.origin}; loudness normalised with FFmpeg`.slice(0, 400), license: "CC0-1.0", usage: "original" },
      ...[...sfxSources.values()].map((s) => ({ id: s.id, kind: "audio", path: s.path, role: "sfx", origin: `LayerStage bundled sound: ${s.asset.label}`.slice(0, 400), license: s.asset.provenance.license.slice(0, 200), usage: "original" })),
      ...usedIds.map((id) => {
        const pr = prov.find((x) => x.id === id);
        if (!pr) throw new Error(`No provenance for ${id}`);
        return { id: id.toLowerCase(), kind: "image", path: `media/${id}.jpg`, role: "image", origin: `NASA Image and Video Library ${id}: ${pr.title}; shown heat-mapped, posterised or pixelated (scripts/studio-demo-c/images.ts)`.slice(0, 400), license: "NASA imagery: not copyrighted in the US (NASA media usage guidelines); credit given", source_url: pr.page, author: pr.secondary_creator ?? "NASA", usage: "public-domain" };
      }),
    ],
    scenes: p.scenes.map((s) => {
      const def = SCENES.find((d) => d.id === s.id)!;
      return { id: s.id, name: s.name, start: s.start, duration: r3(s.end - s.start), type: "creative", renderer: "html", source_dir: `scenes/${s.id}`, entry: "index.html", params: def.params.map((x) => ({ key: x.key, label: x.label, type: "text", default: x.default, ...(x.max_length ? { max_length: x.max_length } : {}) })), technique: "html+motion-kit-v2", transition_in: "cut" };
    }),
    texts: [textsCredit],
    audio: [
      { id: "bed", source: "music", role: "music", start: 0, duration: TOTAL, volume: 1, fade_out: 0.6 },
      ...sound.placements.map((pl, i) => ({ id: `fx-${i + 1}`, source: sfxSources.get(pl.sound)!.id, role: "sfx", cue: pl.cue.slice(0, 200), start: r3(pl.start), duration: r3(pl.duration), source_start: r3(pl.source_start ?? 0), volume: r3(Math.min(1, pl.volume)) })),
    ],
    soundtrack: {
      music: "Original beat bed; its drop lands on the flash into the held question and its stinger on the cut to the last shot.",
      sfx: "Only on cuts and entrances: the bar wipe, the flash, the typed words, the slides and each letter of the final word.",
    },
    build: "scripts/studio-demo-c/build.ts in the LayerStage repository: shot lengths from rhythmFor on the reference profile, camera per shot from the reference shot at the same position, scenes/<id>/index.html on motion kit v2.",
  };
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  log(`Package: ${manifest.scenes.length} scenes, ${manifest.audio.length} audio entries, ${usedIds.length} NASA images`);

  // 6. Import (LayerStage renders each scene), reviews, export.
  const t1 = Date.now();
  const imp = await call("production_import", { workspace: dir });
  log(`Imported ${imp.composition_id} in ${Math.round((Date.now() - t1) / 1000)} s`);
  if (imp.notes?.length) log(`Notes: ${imp.notes.join(" | ")}`);
  if (imp.warnings?.length) log(`Warnings: ${imp.warnings.join(" | ")}`);
  const comp: string = imp.composition_id;
  const audio = await call("audio_review", { composition_id: comp });
  log(`Audio: ${audio.integrated_lufs} LUFS, true peak ${audio.true_peak_dbfs} dBFS; findings: ${audio.findings.map((f: { severity: string; check: string }) => `${f.severity}/${f.check}`).join(", ") || "none"}`);
  const visual = await call("visual_review", { composition_id: comp, reference_asset_id: REF_ID });
  log(`Visual review: ${(visual.technical ?? []).length} technical findings, ${(visual.repeated_compositions ?? []).length} repeated compositions, ${(visual.editorial ?? []).length} editorial notes`);
  for (const r of visual.reference ?? []) log(`  vs reference: ${r.note}`);
  const exported = await call("export_composition", { composition_id: comp, format: "mp4" });
  log(`Exported ${exported.output}`);
  await client.close();

  // 7. Measured proof: the export with the same measurer, the comparison, the side-by-side sheet, effect sync.
  const outM = await measureVideo(exported.output, path.join(out, "creative", "measure-export"), "Demo C export (original work)");
  const cmp = compareProfiles(refM.profile, outM.profile, refM.palette as PaletteColor[], outM.palette);
  await writeFile(path.join(out, "creative", "demo-c-comparison.json"), `${JSON.stringify(cmp, null, 2)}\n`);
  for (const r of cmp.rows) log(`  ${r.metric}: ${r.reference} | ${r.output} | ${r.note}`);
  const sheet = await sideBySide(REFERENCE, refM.profile.source.duration, exported.output, outM.profile.source.duration, path.join(out, "side-by-side.jpg"));
  log(`Side by side ${sheet.file}`);
  const sync = await verifyRenderedSync(exported.output, sound.placements, { fps: FPS, ffmpegPath: ffmpeg }).catch((e) => ({ error: String(e) }));
  await writeFile(
    path.join(out, "creative", "demo-c-build.json"),
    JSON.stringify({ composition_id: comp, workspace: dir, reference: { file: REFERENCE, profile: path.join(refDir, "profile.json"), rights: RIGHTS }, plan: p, images: prepared, music: { origin: music.origin, grid: music.grid }, sound, sync, audio_review: audio, visual_review: visual, export: exported, comparison_rows: cmp.rows, side_by_side: sheet }, null, 2),
  );
}

const out = path.resolve(args.out);
(args.preview ? preview(out) : build(out)).catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
