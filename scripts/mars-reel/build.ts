/**
 * Builds the reference-informed Mars rovers reel as an editable LayerStage project,
 * through LayerStage's own MCP production tools (the same path an agent uses):
 *
 *   1. new project (the desktop's New video scaffold), the reference's Style Profile saved in
 *      creative/references/ (measured half from the file, interpretation half from a vision model);
 *   2. production_workspace, then the package: eleven source-backed HTML/Canvas scenes
 *      (scenes.ts + kit.js, NASA images inside each scene folder), narration, music and two
 *      sound effects, native text layers for every word on screen, provenance for every file;
 *   3. production_import (LayerStage renders each scene in its sandboxed renderer and keeps the
 *      source, so scene parameters stay editable), a typography patch (glow, spacing), audio_review,
 *      export_composition.
 *
 * Inputs (not in the repository; their rights are recorded, see nasa-provenance.json):
 *   --images  folder with the NASA JPEGs named <nasa_id>.jpg
 *   --audio   folder with narration.mp3 and music.mp3 (generated with the person's ElevenLabs account)
 *   --profile folder with the reference's profile.json (measureReferenceProfile) and frames/
 *   --interpretation  JSON file with the vision model's interpretation (optional)
 *   --out     project folder to create (must not exist)
 *
 * Run (needs the desktop app built, for its scene renderer):
 *   pnpm build && tsx scripts/mars-reel/build.ts --images ... --audio ... --profile ... --out ...
 */
import { copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Interpretation, ReferenceStyleProfile, parseProject, type Asset } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore } from "@layerstage/engine";
import { FONTS, SCENES, paceMarsScenes, sceneHtml } from "./scenes.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverJs = path.join(root, "packages/mcp-server/dist/server.js");
const desktop = path.join(root, "apps/desktop");
const electron = path.join(desktop, "node_modules/electron/dist", process.platform === "win32" ? "electron.exe" : "electron");
const log = (s: string) => process.stdout.write(`- ${s}\n`);
const LONG = { timeout: 30 * 60_000 };

const { values: args } = parseArgs({ options: { images: { type: "string" }, audio: { type: "string" }, profile: { type: "string" }, interpretation: { type: "string" }, out: { type: "string" }, "original-cut": { type: "boolean" } } });
for (const k of ["images", "audio", "profile", "out"] as const) if (!args[k]) throw new Error(`--${k} is required`);

type Content = { type: string; text?: string; data?: string };
type ToolResult = { content: Content[]; isError?: boolean };
const body = (r: unknown) => JSON.parse((r as ToolResult).content.find((c) => c.type === "text")!.text!);

interface Prov { id: string; title: string; secondary_creator: string | null; page: string; date: string }

/** Every word on screen, timed to the narration (onsets measured with FFmpeg silencedetect on narration.mp3). */
const TEXTS = [
  { id: "t-since", role: "subtitle", text: "Since 1997", start: 0.4, duration: 1.9, box: [8, 12, 84, 7], size: 96, font: "DM Serif Display", enter: "fade" },
  { id: "t-five", role: "subtitle", text: "five rovers", start: 2.32, duration: 1.14, box: [8, 21, 84, 7], size: 104, font: "DM Serif Display", enter: "rise" },
  { id: "t-crossed", role: "subtitle", text: "have crossed Mars.", start: 3.47, duration: 1.22, box: [8, 75, 84, 7], size: 88, font: "DM Serif Display", enter: "fade" },
  { id: "t-sojourner", role: "title", text: "Sojourner", start: 4.69, duration: 0.94, box: [6, 69, 88, 10], size: 168, font: "DM Serif Display", enter: "rise" },
  { id: "t-spirit", role: "title", text: "Spirit", start: 5.63, duration: 0.95, box: [6, 9, 88, 11], size: 190, font: "DM Serif Display", color: "#2b2118", enter: "drop" },
  { id: "t-opportunity", role: "title", text: "Opportunity", start: 6.58, duration: 1.11, box: [9, 78, 82, 8], size: 131, font: "DM Serif Display", color: "#2b2118", enter: "fade" },
  { id: "t-curiosity", role: "title", text: "Curiosity · 2012", start: 7.69, duration: 1.08, box: [9, 14, 82, 10], size: 118, font: "DM Serif Display", enter: "zoom-out" },
  { id: "t-perseverance", role: "title", text: "Perseverance", start: 8.77, duration: 2.03, box: [9, 14, 82, 9], size: 128, font: "DM Serif Display", enter: "rise" },
  { id: "t-planned", role: "subtitle", text: "Every track was planned", start: 10.83, duration: 2.73, box: [7, 13, 86, 6], size: 76, font: "DM Serif Display", align: "left", enter: "fade" },
  { id: "t-away", role: "subtitle", text: "from a world away.", start: 12.05, duration: 1.51, box: [7, 19, 86, 6], size: 76, font: "DM Serif Display", align: "left", enter: "fade" },
  { id: "t-upthere", role: "subtitle", text: "And from up there…", start: 13.59, duration: 1.1, box: [8, 72, 84, 7], size: 84, font: "DM Serif Display", enter: "fade" },
  // Words placed around Earth's point of light (x 540, y 677), one after another, as the reference places words around its subject.
  { id: "t-home", role: "subtitle", text: "home", start: 14.72, duration: 3.2, box: [12, 26, 30, 5], size: 78, font: "DM Serif Display", enter: "fade" },
  { id: "t-isjust", role: "subtitle", text: "is just", start: 15.08, duration: 2.84, box: [58, 27, 30, 5], size: 64, font: "DM Serif Display", enter: "fade" },
  { id: "t-apoint", role: "subtitle", text: "a point", start: 15.5, duration: 2.42, box: [10, 39, 32, 5], size: 64, font: "DM Serif Display", enter: "fade" },
  { id: "t-oflight", role: "subtitle", text: "of light.", start: 15.92, duration: 2.0, box: [58, 39, 32, 5], size: 78, font: "DM Serif Display", enter: "fade" },
  { id: "t-end", role: "title", text: "Mars, by rover", start: 18.0, duration: 2.0, box: [8, 55, 84, 7], size: 112, font: "DM Serif Display", enter: "fade" },
  { id: "t-years", role: "kicker", text: "Five rovers · 1997 – 2021", start: 18.25, duration: 1.75, box: [8, 63, 84, 3], size: 34, font: "Space Grotesk Bold", enter: "fade" },
  { id: "t-credit", role: "label", text: "Images: NASA/JPL-Caltech · MSSS · Cornell · USGS · Univ. of Arizona · TAMU", start: 16.4, duration: 3.6, box: [10, 79, 80, 8], size: 35, font: "Space Grotesk Bold", align: "center", enter: "fade" },
];

const SFX = [
  { id: "sfx-drop", file: "swoosh-down.wav", start: 4.62, volume: 0.22, cue: "the Sojourner print drops onto the desk" },
  { id: "sfx-flash", file: "whoosh-fast.wav", start: 7.6, volume: 0.2, cue: "two-frame flash cut into Curiosity" },
];

async function main() {
  const out = path.resolve(args.out!);
  if (existsSync(out)) throw new Error(`${out} exists; choose a new folder`);
  const images = path.resolve(args.images!);
  const prov: Prov[] = JSON.parse(await readFile(path.join(here, "nasa-provenance.json"), "utf8"));
  const provOf = (id: string) => {
    const p = prov.find((x) => x.id === id);
    if (!p) throw new Error(`No provenance for ${id}`);
    return p;
  };

  // 1. Project: the desktop's New video scaffold.
  const exampleDir = path.join(root, "examples/launch-kit");
  const example = parseProject(JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(exampleDir, rel), path.join(out, rel));
  await ProjectStore.create(out, newProject({ kind: "video", format: "9:16", name: "Mars, by rover", project_id: "mars-by-rover", seconds: 20, fonts }));
  log(`Project ${out}`);

  // Reference Style Profile: measured + interpreted, kept with the project (frames are small thumbnails for review, never placed in the video).
  const profile = ReferenceStyleProfile.parse(JSON.parse(await readFile(path.join(args.profile!, "profile.json"), "utf8")));
  if (args.interpretation) {
    const raw = (await readFile(args.interpretation, "utf8")).trim().replace(/^```(json)?|```$/g, "");
    profile.interpretation = Interpretation.parse(JSON.parse(raw));
  }
  const refDir = path.join(out, "creative", "references", profile.source.name.replace(/\.[^.]+$/, ""));
  await mkdir(refDir, { recursive: true });
  await writeFile(path.join(refDir, "profile.json"), `${JSON.stringify(ReferenceStyleProfile.parse(profile), null, 2)}\n`);
  if (existsSync(path.join(args.profile!, "frames"))) await cp(path.join(args.profile!, "frames"), path.join(refDir, "frames"), { recursive: true });
  if (profile.measured.contact_sheet) await copyFile(path.join(args.profile!, profile.measured.contact_sheet), path.join(refDir, profile.measured.contact_sheet));
  log(`Reference profile: ${profile.measured.shots.length} shots, ${profile.measured.cuts_per_minute} cuts/min${profile.interpretation ? `, ${profile.interpretation.observations.length} interpreted observations` : ", no interpretation"}`);
  const scenes = args["original-cut"] ? SCENES : paceMarsScenes({ cuts_per_minute: profile.measured.cuts_per_minute, shot_seconds: profile.measured.shots.map((shot) => shot.seconds) });

  // 2. MCP connection with LayerStage's sandboxed scene renderer available.
  const env = { ...(process.env as Record<string, string>), LAYERSTAGE_SCENE_RENDERER: JSON.stringify([electron, desktop]) };
  const client = new Client({ name: "layerstage-mars-reel", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", out], env, stderr: "inherit" }));
  const call = async (name: string, a: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: a }, LONG)) as ToolResult;
    const b = body(r);
    if (r.isError) throw new Error(`${name}: ${JSON.stringify(b).slice(0, 1500)}`);
    return b;
  };
  const ws = await call("production_workspace", {});
  const dir: string = ws.workspace;
  if (!ws.renderer_available) throw new Error("The scene renderer is not available");
  log(`Workspace ${dir}`);

  // Scenes: source + kit + fonts + only the images each scene uses.
  const usedImages = new Set<string>();
  for (const s of scenes) {
    const sd = path.join(dir, "scenes", s.id);
    await mkdir(sd, { recursive: true });
    await writeFile(path.join(sd, "index.html"), sceneHtml(s));
    await copyFile(path.join(here, "kit.js"), path.join(sd, "kit.js"));
    for (const f of Object.values(FONTS)) await copyFile(path.join(root, "packages/fonts/files", f), path.join(sd, f));
    const credits: Record<string, unknown> = {};
    for (const f of Object.values(s.files) as string[]) {
      await copyFile(path.join(images, f), path.join(sd, f));
      const id = f.replace(/\.jpg$/, "");
      usedImages.add(id);
      const p = provOf(id);
      credits[f] = { nasa_id: id, title: p.title, credit: p.secondary_creator, page: p.page };
    }
    await writeFile(path.join(sd, "CREDITS.json"), JSON.stringify(credits, null, 2));
  }
  // Media.
  // Prefer the loudness-normalised take (two-pass EBU R128 to -16 LUFS, true peak -1.5 dB) when it is there.
  const voiceFile = existsSync(path.join(args.audio!, "narration-norm.mp3")) ? "narration-norm.mp3" : "narration.mp3";
  await copyFile(path.join(args.audio!, voiceFile), path.join(dir, "media", "narration.mp3"));
  await copyFile(path.join(args.audio!, "music.mp3"), path.join(dir, "media", "music.mp3"));
  for (const s of SFX) await copyFile(path.join(root, "packages/sfx/files", s.file), path.join(dir, "media", s.file));
  for (const id of usedImages) await copyFile(path.join(images, `${id}.jpg`), path.join(dir, "media", `${id}.jpg`));

  const manifest = {
    format: "layerstage.production",
    version: 1,
    title: "Mars, by rover",
    stage: { width: 1080, height: 1920, fps: 30 },
    duration: 20,
    category: "edit_from_reference",
    producer: { agent: "LayerStage Mars reel", tools: ["layerstage-mcp", "html+canvas", "ffmpeg"] },
    techniques: ["reference-pace-match", "cut-before-word", "photo-card-stack", "display-word-tiers", "posterized-type-motion", "flash-cut-hits", "film-grain-bloom", "density-falls-with-meaning", "music-bed-under-voice", "purposeful-sfx", "loudness-master"],
    sources: [
      { id: "narration", kind: "audio", path: "media/narration.mp3", role: "narration", origin: "ElevenLabs eleven_v3, voice Ryan - American Documentary Narrator (GQQpeRnV5mCWTgxKhGo5), generated with the person's account; loudness normalised with FFmpeg loudnorm", license: "ElevenLabs output, generated on the person's plan", usage: "generated" },
      { id: "music", kind: "audio", path: "media/music.mp3", role: "music", origin: "ElevenLabs eleven_music_v2_5, prompt: instrumental cinematic ambient documentary bed, warm analog pad, low piano, 96 BPM", license: "ElevenLabs output, generated on the person's plan", usage: "generated" },
      ...SFX.map((s) => ({ id: `${s.id}-src`, kind: "audio", path: `media/${s.file}`, role: "sfx", origin: "LayerStage bundled sound (synthesised, scripts/make-sfx.mjs)", license: "CC0-1.0", usage: "original" })),
      ...[...usedImages].map((id) => {
        const p = provOf(id);
        return { id: id.toLowerCase(), kind: "image", path: `media/${id}.jpg`, role: "image", origin: `NASA Image and Video Library ${id}: ${p.title}`.slice(0, 400), license: "NASA imagery: not copyrighted in the US (NASA media usage guidelines); credit given", source_url: p.page, author: p.secondary_creator ?? "NASA", usage: "public-domain" };
      }),
    ],
    scenes: scenes.map((s) => ({ id: s.id, name: s.name, start: s.start, duration: s.duration, type: "creative", renderer: "html", source_dir: `scenes/${s.id}`, entry: "index.html", params: s.params, technique: s.technique.slice(0, 80) })),
    texts: TEXTS,
    audio: [
      { id: "voice", source: "narration", role: "narration", start: 0, duration: 16.48, volume: 1 },
      { id: "bed", source: "music", role: "music", start: 0, duration: 20, volume: 0.6, fade_in: 0.6, fade_out: 2.2 },
      ...SFX.map((s) => ({ id: s.id, source: `${s.id}-src`, role: "sfx", start: s.start, duration: 0.8, volume: s.volume, cue: s.cue })),
    ],
    soundtrack: {
      narration: "One continuous, approved voice track. Picture cuts and inserts have their own timing.",
      music: "Ambient bed about 10 dB under the voice, rising toward the end card.",
      sfx: "Only two physical events: the print landing and the flash cut.",
      silences: [{ start: 9.75, duration: 1.05, reason: "Narration pause after the roll call; Perseverance holds before the planning section." }],
    },
    build: "Scenes: scenes/<id>/index.html (kit.js, Canvas 2D, deterministic seek(t)); LayerStage renders them. Source generator: scripts/mars-reel/scenes.ts in the LayerStage repository.",
  };
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  log(`Package: ${scenes.length} scenes, ${TEXTS.length} texts, ${manifest.audio.length} audio entries, ${usedImages.size} NASA images`);

  // 3. Import (LayerStage renders every scene), typography, sound check, export.
  const t0 = Date.now();
  const imported = await call("production_import", { workspace: dir });
  log(`Imported ${imported.composition_id} in ${Math.round((Date.now() - t0) / 1000)} s: ${imported.scenes.map((s: { id: string; rendered_by: string; ms?: number }) => `${s.id}:${s.rendered_by}${s.ms ? `(${s.ms}ms)` : ""}`).join(" ")}`);
  if (imported.notes?.length) log(`Notes: ${imported.notes.join(" | ")}`);
  if (imported.warnings?.length) log(`Warnings: ${imported.warnings.join(" | ")}`);
  const comp: string = imported.composition_id;

  // Soft editorial type: a light glow on type over pictures, none on the ink set on paper; slight tracking on small caps.
  const summary = await call("project_summary", {});
  const texts = summary.compositions.find((c: { composition_id: string }) => c.composition_id === comp).nodes.filter((n: { type: string }) => n.type === "text");
  const ops = texts.map((n: { node_id: string; name: string }) => {
    const ink = /Spirit|Opportunity/.test(n.name);
    const small = /Kicker|Label/.test(n.name);
    return { op: "update_node", node_id: n.node_id, set: { style: { ...(ink ? {} : { shadow: { paint: "#ffffff73", blur: small ? 6 : 22, x: 0, y: 0 } }), ...(small ? { letter_spacing: /Images:/.test(n.name) ? 1 : 4 } : {}) } } };
  });
  const typo = await call("project_apply_patch", { base_revision: summary.revision, ops });
  log(`Typography patch: revision ${typo.revision}, ${ops.length} text layers`);

  const audio = await call("audio_review", { composition_id: comp });
  log(`Audio: ${audio.integrated_lufs} LUFS, true peak ${audio.true_peak_dbfs} dBFS, clipped ${audio.clipped_samples}, music under voice ${audio.music_under_voice_db} dB; findings: ${audio.findings.map((f: { severity: string; check: string; message: string }) => `${f.severity}/${f.check}`).join(", ") || "none"}`);
  const exported = await call("export_composition", { composition_id: comp, format: "mp4" });
  log(`Exported ${exported.output} (${exported.frames} frames, ${exported.seconds} s)`);
  await client.close();

  await writeFile(path.join(out, "creative", "mars-reel-build.json"), JSON.stringify({ composition_id: comp, workspace: dir, imported, typography_revision: typo.revision, audio_review: audio, export: exported }, null, 2));
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
