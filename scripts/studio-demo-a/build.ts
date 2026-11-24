/**
 * Demo A: "7 AI tools that transform video editing" (25 s, 1080x1920, 30 fps), built through the AI Creative
 * Studio engines and LayerStage's own MCP production tools (the path an agent uses):
 *
 *   speech timeline measured from the narration audio (faster-whisper) and validated against its energy
 *   -> caption chunks (native caption layers) -> mentions and speech events -> shots cut one frame before each
 *   number word -> multi-clock subshot plan (speech, beat grid, visual) -> HTML scenes on motion kit v2
 *   -> event-anchored sound design from the person's library and LayerStage's CC0 sounds
 *   -> production_import -> audio_review, visual_review, export -> measured SFX sync on the export.
 *
 * Inputs (outside the repository; provenance is recorded in the manifest):
 *   --research  folder with demo-a/{narration.wav, narration.transcript.json, narration.words.json, music.wav,
 *               music.grid.json}, nasa/<id>.jpg and sfx-library/ (indexed with sound_library_index)
 *   --out       project folder to create (must not exist)
 * Run (desktop app built for its scene renderer, MCP server built):
 *   pnpm --filter @layerstage/mcp-server build; pnpm exec tsx scripts/studio-demo-a/build.ts --research C:/LayerStage/research --out <dir>
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { groupCaptions, parseProject, segmentPhrases, type Asset, type SpeechWord } from "@layerstage/core";
import { findMentions, newProject, planSoundDesign, planSubshots, speechEvents, type SoundAsset, type SoundEvent } from "@layerstage/edits";
import { ProjectStore, bundledSoundLibrary, copyKitFonts, copyMotionKit, decodeAudioMono, importSpeechJson, readSoundIndex, saveSpeechTimeline, validateSpeechTimeline, verifyRenderedSync } from "@layerstage/engine";
import { SCENES, sceneHtml, type ShotData } from "./scenes.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverJs = path.join(root, "packages/mcp-server/dist/server.js");
const desktop = path.join(root, "apps/desktop");
const electron = path.join(desktop, "node_modules/electron/dist", process.platform === "win32" ? "electron.exe" : "electron");
const log = (s: string) => process.stdout.write(`- ${s}\n`);
const LONG = { timeout: 30 * 60_000 };
const FPS = 30;
const TOTAL = 25;
const q = (t: number) => Math.round(t * FPS) / FPS;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven"];

const { values: args } = parseArgs({ options: { research: { type: "string" }, out: { type: "string" } } });
if (!args.research || !args.out) throw new Error("--research and --out are required");
const R = path.resolve(args.research);
const A = path.join(R, "demo-a");

type ToolResult = { content: { type: string; text?: string }[]; isError?: boolean };
const body = (r: unknown) => JSON.parse((r as ToolResult).content.find((c) => c.type === "text")!.text!);
const run = (cmd: string, a: string[]) => new Promise<string>((res, rej) => execFile(cmd, a, { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (e, so, se) => (e ? rej(new Error(`${cmd}: ${se || e.message}`)) : res(`${so}${se}`))));

async function main() {
  const out = path.resolve(args.out!);
  if (existsSync(out)) throw new Error(`${out} exists; choose a new folder`);
  const ffmpeg = process.env.LAYERSTAGE_FFMPEG ?? "ffmpeg";
  const narrationFile = path.join(A, "narration.wav");

  // 1. Speech timeline from the narration audio (not from the script), validated against its energy.
  const raw = JSON.parse(await readFile(path.join(A, "narration.transcript.json"), "utf8")) as { duration: number };
  const imported = importSpeechJson(raw, { path: "media/narration.wav", duration: raw.duration }, { provider: "faster-whisper", language: "en" });
  const merged: SpeechWord[] = [];
  for (const w of imported.words) {
    const prev = merged.at(-1);
    if (prev && /^-/.test(w.text)) Object.assign(prev, { text: `${prev.text}${w.text}`, end: w.end });
    else merged.push({ ...w });
  }
  const words = merged.map((w, i) => ({ ...w, i }));
  const timeline = { ...imported, words, phrases: segmentPhrases(words) };
  timeline.validation = await validateSpeechTimeline(timeline, narrationFile);
  log(`Speech: ${words.length} words from ${timeline.provider}, coverage ${timeline.validation.coverage.toFixed(2)}, ok ${timeline.validation.ok}, median onset offset ${timeline.validation.median_onset_offset_ms ?? "?"} ms`);
  // Cross-check against the synthesizer's own word times (Kokoro), matched in order by text.
  const synth = (JSON.parse(await readFile(path.join(A, "narration.words.json"), "utf8")) as { words: { text: string; start: number }[] }).words;
  const diffs: number[] = [];
  let k = 0;
  for (const w of words) {
    const j = synth.findIndex((s, idx) => idx >= k && norm(s.text) === norm(w.text));
    if (j >= 0) (diffs.push(Math.abs(synth[j]!.start - w.start) * 1000), (k = j + 1));
  }
  diffs.sort((a, b) => a - b);
  const crossCheck = { matched: diffs.length, of: words.length, median_ms: Math.round(diffs[Math.floor(diffs.length / 2)] ?? 0), p90_ms: Math.round(diffs[Math.floor(diffs.length * 0.9)] ?? 0) };
  log(`Cross-check with Kokoro word times: ${crossCheck.matched}/${crossCheck.of} matched, median ${crossCheck.median_ms} ms, p90 ${crossCheck.p90_ms} ms`);

  // 2. Shots: a cut one frame before each number word ("One," ... "Seven,") and before "Now".
  const starts = NUMBERS.map((n) => {
    const w = words.find((x) => norm(x.text) === n && /[,:.]$/.test(x.text.trim()));
    if (!w) throw new Error(`No "${n}" in the transcript`);
    return q(w.start - 1 / FPS);
  });
  const nowWord = words.find((x) => norm(x.text) === "now");
  if (!nowWord) throw new Error(`No "Now" in the transcript`);
  const bounds = [0, ...starts, q(nowWord.start - 1 / FPS), TOTAL];
  const shots = SCENES.map((s, i) => ({ id: s.id, start: bounds[i]!, end: bounds[i + 1]!, energy: (i === SCENES.length - 1 ? "mid" : "high") as "mid" | "high" }));

  // 3. Clocks: speech events, the beat grid of the music bed, the subshot plan.
  const grid = JSON.parse(await readFile(path.join(A, "music.grid.json"), "utf8")) as { bpm: number; beats: number[]; downbeats: number[]; stinger: number; drop: number };
  const lexicon = [
    { id: "numbers", kind: "number" as const, phrases: NUMBERS },
    { id: "captions", kind: "concept" as const, phrases: ["auto captions", "every word"] },
    { id: "text", kind: "concept" as const, phrases: ["editing the text"] },
    { id: "background", kind: "concept" as const, phrases: ["background"] },
    { id: "voice", kind: "concept" as const, phrases: ["voice", "language"] },
    { id: "reframe", kind: "concept" as const, phrases: ["reframe", "vertical"] },
    { id: "broll", kind: "concept" as const, phrases: ["b-roll", "finds itself"] },
    { id: "beat", kind: "concept" as const, phrases: ["beat", "cuts"] },
    { id: "direct", kind: "action" as const, phrases: ["direct"] },
  ];
  const mentions = findMentions(words, lexicon);
  const events = speechEvents(words, timeline.phrases, mentions);
  const plan = planSubshots(shots, events, { bpm: grid.bpm, beats: grid.beats, downbeats: grid.downbeats }, { fps: FPS });
  log(`Subshots: ${plan.subshots.length}, ${plan.stats.cuts_per_minute} cuts/min, median ${plan.stats.median_shot} s, max hold ${plan.stats.max_hold} s${plan.stats.holds_over_limit.length ? `, over limit: ${plan.stats.holds_over_limit.join(", ")}` : ""}`);

  // 4. Per-scene timing data.
  const samples = await decodeAudioMono(narrationFile, 22050, 60, ffmpeg);
  const ampsFor = (a: number, b: number, bars: number) => {
    const out: number[] = [];
    for (let i = 0; i < bars; i++) {
      const s = Math.floor((a + ((b - a) * i) / bars) * 22050), e = Math.floor((a + ((b - a) * (i + 1)) / bars) * 22050);
      let sum = 0;
      for (let j = s; j < e && j < samples.length; j++) sum += samples[j]! * samples[j]!;
      out.push(Math.sqrt(sum / Math.max(1, e - s)));
    }
    const max = Math.max(1e-6, ...out);
    return out.map((v) => Math.round(Math.min(1, Math.max(0.06, Math.sqrt(v / max))) * 1000) / 1000);
  };
  const shotData: ShotData[] = shots.map((s, i) => {
    const local = (t: number) => Math.round((t - s.start) * 1000) / 1000;
    const marks: Record<string, number> = {};
    for (const w of words) if (w.start >= s.start - 0.05 && w.start < s.end) marks[norm(w.text)] ??= local(w.start);
    if (s.id === "cta") marks.stinger = local(grid.stinger);
    return {
      id: s.id,
      index: i >= 1 && i <= 7 ? i : 0,
      start: s.start,
      duration: q(s.end - s.start),
      total: TOTAL,
      cuts: plan.subshots.filter((x) => x.shot === s.id).map((x) => ({ t: local(x.start), kind: x.kind })),
      beats: grid.beats.filter((b) => b >= s.start && b < s.end).map(local),
      words: words.filter((w) => w.end > s.start && w.start < s.end).map((w) => ({ text: w.text.replace(/[,.:]$/, ""), start: local(w.start), end: local(w.end) })),
      marks,
      amps: s.id === "voice" ? ampsFor(s.start, s.end, 44) : [],
    };
  });
  const at = (id: string, key: string, fallback: number) => {
    const d = shotData.find((x) => x.id === id)!;
    return d.start + (d.marks[key] ?? fallback);
  };

  // 5. Captions: native caption layers, word-timed; none over the hook, the in-scene caption demo or the CTA type.
  const captionWords = words.filter((w) => w.start >= shots[2]!.start && w.start < shots[8]!.start);
  const chunks = groupCaptions(captionWords, { maxWords: 3, maxChars: 18 });
  const texts = chunks.map((c, i) => {
    const text = c.text.replace(/[,.:;]+$/g, "").replace(/[,:]/g, "").trim();
    const number = NUMBERS.some((n) => norm(text).startsWith(n));
    return { id: `cap-${i}`, role: "caption", text: text.charAt(0).toUpperCase() + text.slice(1), start: Math.round(c.start * 1000) / 1000, duration: Math.max(0.2, Math.round((c.end - c.start) * 1000) / 1000), box: [8, 72, 84, 7], size: 72, font: "Space Grotesk Bold", color: number ? "#C6FF3D" : "#FFFFFF", align: "center", enter: "pop" };
  });

  // 6. Sound events, each tied to something that happens on screen; the hit of each sound lands on it.
  const sel = at("text-edit", "editing", 1.1) - 0.35;
  const sfxEvents: SoundEvent[] = [
    { t: at("hook", "hours", 1.1), kind: "hit", strength: 0.7, ref: "HOURS lands" },
    { t: at("hook", "minutes", 3.56), kind: "hit", strength: 0.75, ref: "MINUTES lands" },
    ...shots.slice(1).map((s) => ({ t: s.start, kind: "whoosh" as const, strength: 0.65, ref: `cut to ${s.id}` })),
    { t: sel, kind: "click", strength: 0.5, ref: "cursor selects the filler words" },
    { t: at("text-edit", "text", 1.6) - 0.05, kind: "glitch", strength: 0.55, ref: "the line and its clip are deleted" },
    { t: at("cutout", "background", 0.9), kind: "pop", strength: 0.5, ref: "new background appears" },
    { t: at("broll", "itself", 1.3), kind: "shutter", strength: 0.55, ref: "B-roll pick" },
    ...grid.downbeats.filter((b) => b > shots[7]!.start + 0.2 && b < shots[7]!.end - 0.1).map((b) => ({ t: b, kind: "hit" as const, strength: 0.45, ref: "clip snaps to the downbeat" })),
    { t: at("cta", "direct", 0.4), kind: "hit", strength: 0.9, ref: "DIRECT lands" },
  ];
  const sfxDir = path.join(R, "sfx-library");
  const userLib = ((await readSoundIndex(sfxDir)) ?? [])
    .filter((s) => s.usable && !/new impact|click\+sfx/i.test(s.label + s.file))
    .map((s) => ({ ...s, file: path.isAbsolute(s.file) ? s.file : path.join(sfxDir, s.file) }));
  const library: SoundAsset[] = [...userLib, ...(await bundledSoundLibrary())];
  const sound = planSoundDesign(sfxEvents, library, { minGap: 0.2, maxPerSecond: 2, gain: { min_db: -24, max_db: -12 } });
  log(`Sound: ${sound.placements.length} placements, ${sound.skipped.length} skipped (${sound.skipped.map((s) => `${s.event.kind}@${s.event.t.toFixed(2)}: ${s.reason}`).join("; ") || "none"})`);

  // 7. Project, MCP connection, production workspace.
  const exampleDir = path.join(root, "examples/launch-kit");
  const example = parseProject(JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(exampleDir, rel), path.join(out, rel));
  await ProjectStore.create(out, newProject({ kind: "video", format: "9:16", name: "7 AI tools that transform video editing", project_id: "seven-ai-tools", seconds: TOTAL, fonts }));
  await saveSpeechTimeline(out, "narration", timeline);
  await mkdir(path.join(out, "creative"), { recursive: true });
  await writeFile(path.join(out, "creative", "sound-plan.json"), JSON.stringify({ events: sfxEvents, placements: sound.placements, skipped: sound.skipped }, null, 2));
  const env = { ...(process.env as Record<string, string>), LAYERSTAGE_SCENE_RENDERER: JSON.stringify([electron, desktop]) };
  const client = new Client({ name: "layerstage-demo-a", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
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

  // 8. Scenes: kit, fonts, images, timing data.
  const prov = JSON.parse(await readFile(path.join(root, "scripts/mars-reel/nasa-provenance.json"), "utf8")) as { id: string; title: string; secondary_creator: string | null; page: string }[];
  const usedImages = new Set<string>();
  for (const def of SCENES) {
    const sd = path.join(dir, "scenes", def.id);
    await mkdir(path.join(sd, "img"), { recursive: true });
    await copyMotionKit(sd);
    await copyKitFonts(sd, ["space-grotesk-bold.ttf", "dm-sans-bold.ttf"]);
    await copyFile(path.join(here, "common.js"), path.join(sd, "common.js"));
    await copyFile(path.join(here, "common.css"), path.join(sd, "common.css"));
    for (const img of def.images) {
      const id = path.basename(img, ".jpg");
      usedImages.add(id);
      await copyFile(path.join(R, "nasa", `${id}.jpg`), path.join(sd, img));
    }
    await writeFile(path.join(sd, "index.html"), sceneHtml(def, shotData.find((s) => s.id === def.id)!));
  }

  // 9. Media with provenance.
  await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", narrationFile, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", path.join(dir, "media", "narration.wav")]);
  await copyFile(path.join(A, "music.wav"), path.join(dir, "media", "music.wav"));
  const sfxSources = new Map<string, { id: string; path: string; asset: SoundAsset }>();
  for (const p of sound.placements) {
    if (sfxSources.has(p.sound)) continue;
    const asset = library.find((s) => s.id === p.sound)!;
    const id = `sfx-${sfxSources.size + 1}`;
    const rel = `media/${id}${path.extname(asset.file).toLowerCase()}`;
    await copyFile(asset.file, path.join(dir, rel));
    sfxSources.set(p.sound, { id, path: rel, asset });
  }
  for (const id of usedImages) await copyFile(path.join(R, "nasa", `${id}.jpg`), path.join(dir, "media", `${id}.jpg`));
  const narrationSeconds = Math.round(raw.duration * 1000) / 1000;

  const manifest = {
    format: "layerstage.production",
    version: 1,
    title: "7 AI tools that transform video editing",
    stage: { width: 1080, height: 1920, fps: FPS },
    duration: TOTAL,
    category: "reel_short",
    producer: { agent: "LayerStage AI Creative Studio (Demo A build)", tools: ["layerstage-mcp", "motion-kit-v2", "faster-whisper", "kokoro", "beatbed", "ffmpeg"] },
    techniques: ["word-synced-captions", "cut-before-word", "purposeful-sfx", "music-bed-under-voice"],
    sources: [
      { id: "narration", kind: "audio", path: "media/narration.wav", role: "narration", origin: "Generated on this computer with Kokoro-82M (voice af_heart, speed 1.1); loudness normalised to -16 LUFS with FFmpeg", license: "Kokoro-82M weights Apache-2.0; output free to use", usage: "generated" },
      { id: "music", kind: "audio", path: "media/music.wav", role: "music", origin: "Original music bed synthesised by LayerStage (packages/engine/python/beatbed.py, 120 BPM, seed 7); no samples", license: "CC0-1.0", usage: "original" },
      ...[...sfxSources.values()].map((s) => ({ id: s.id, kind: "audio", path: s.path, role: "sfx", origin: `${s.asset.source === "user-library" ? "The person's sound library" : "LayerStage bundled sound"}: ${s.asset.label}`.slice(0, 400), license: s.asset.provenance.license.slice(0, 200), usage: s.asset.source === "user-library" ? "user-supplied" : "original" })),
      ...[...usedImages].map((id) => {
        const p = prov.find((x) => x.id === id);
        if (!p) throw new Error(`No provenance for ${id}`);
        return { id: id.toLowerCase(), kind: "image", path: `media/${id}.jpg`, role: "image", origin: `NASA Image and Video Library ${id}: ${p.title}`.slice(0, 400), license: "NASA imagery: not copyrighted in the US (NASA media usage guidelines); credit given", source_url: p.page, author: p.secondary_creator ?? "NASA", usage: "public-domain" };
      }),
    ],
    scenes: shots.map((s, i) => ({ id: s.id, name: SCENES[i]!.name, start: s.start, duration: q(s.end - s.start), type: "creative", renderer: "html", source_dir: `scenes/${s.id}`, entry: "index.html", params: [{ key: "accent", label: "Accent colour", type: "color", default: "#c6ff3d" }], technique: "html+motion-kit-v2", transition_in: "cut" })),
    texts,
    audio: [
      { id: "vo", source: "narration", role: "narration", start: 0, duration: narrationSeconds, volume: 1 },
      { id: "bed", source: "music", role: "music", start: 0, duration: TOTAL, volume: 0.12, fade_out: 0.8 },
      ...sound.placements.map((p, i) => ({ id: `fx-${i + 1}`, source: sfxSources.get(p.sound)!.id, role: "sfx", cue: p.cue.slice(0, 200), start: Math.round(p.start * 1000) / 1000, duration: Math.round(p.duration * 1000) / 1000, source_start: Math.round((p.source_start ?? 0) * 1000) / 1000, volume: Math.round(Math.min(1, p.volume) * 1000) / 1000 })),
    ],
    soundtrack: {
      narration: "One continuous voice track; cuts land one frame before each number word.",
      music: "Original 120 BPM bed with a drop under 'These seven', ducked to about -10 dB under the voice by level, stinger after 'direct'.",
      sfx: "Only where something happens on screen; each sound's measured hit lands on its event.",
      silences: [{ start: 23.5, duration: 1.5, reason: "The stinger rings out under the end card." }],
    },
    build: "scripts/studio-demo-a/build.ts in the LayerStage repository; scenes are scenes/<id>/index.html on motion kit v2 with timing data from the speech timeline, the subshot plan and the beat grid.",
  };
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  log(`Package: ${manifest.scenes.length} scenes, ${texts.length} captions, ${manifest.audio.length} audio entries, ${usedImages.size} NASA images`);

  // 10. Import (LayerStage renders each scene), reviews, export, measured sync.
  const t0 = Date.now();
  const imp = await call("production_import", { workspace: dir });
  log(`Imported ${imp.composition_id} in ${Math.round((Date.now() - t0) / 1000)} s`);
  if (imp.notes?.length) log(`Notes: ${imp.notes.join(" | ")}`);
  if (imp.warnings?.length) log(`Warnings: ${imp.warnings.join(" | ")}`);
  const comp: string = imp.composition_id;
  const audio = await call("audio_review", { composition_id: comp });
  log(`Audio: ${audio.integrated_lufs} LUFS, true peak ${audio.true_peak_dbfs} dBFS, music under voice ${audio.music_under_voice_db} dB; findings: ${audio.findings.map((f: { severity: string; check: string }) => `${f.severity}/${f.check}`).join(", ") || "none"}`);
  const visual = await call("visual_review", { composition_id: comp });
  log(`Visual review: ${(visual.findings ?? []).length} findings: ${(visual.findings ?? []).slice(0, 8).map((f: { check?: string; kind?: string; at?: number; message?: string }) => `${f.check ?? f.kind}@${f.at ?? "?"}`).join(", ")}`);
  const exported = await call("export_composition", { composition_id: comp, format: "mp4" });
  log(`Exported ${exported.output}`);
  await client.close();
  const sync = await verifyRenderedSync(exported.output, sound.placements, { fps: FPS, ffmpegPath: ffmpeg });
  log(`SFX sync on the export: median ${sync.summary.median_abs_ms} ms, max ${sync.summary.max_abs_ms} ms, within one frame ${sync.summary.within_frame}/${sound.placements.length}`);
  await writeFile(path.join(out, "creative", "demo-a-build.json"), JSON.stringify({ composition_id: comp, workspace: dir, speech: { provider: timeline.provider, words: words.length, validation: timeline.validation, cross_check_kokoro: crossCheck }, shots, subshots: plan, captions: texts.length, sound, sync, audio_review: audio, visual_review: visual, export: exported }, null, 2));
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
