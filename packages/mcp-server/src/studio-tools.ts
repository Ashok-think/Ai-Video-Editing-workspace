/**
 * MCP tools for the studio reel: a finished, editable short video for any topic from one short spec.
 *
 *   studio_templates   the scene templates: what each shows, its slots, timing, energy and sounds
 *   studio_reel_plan   dry run: segments, subshots, captions, sounds and the problems to fix first
 *   studio_reel_build  builds the package, imports it as an editable timeline (LayerStage renders every
 *                      scene, a running Pro job's target is enforced), reviews it and can export it
 *
 * The spec's shape is the zod schema below (the engine checks the same rules in checkReelSpec).
 * Local paths in the spec are read only from the folders media_import may read from.
 */
import { realpath, stat, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { MUSIC_MOODS, ProJobs, bundledSoundLibrary, decodeAudioMono, importSpeechJson, readSoundIndex, resolveInside, type ProjectStore } from "@layerstage/engine";
import { beatClock, detectBeats } from "@layerstage/edits";
// New modules of @layerstage/engine, by source path until its index exports them.
import { STUDIO_TEMPLATE_IDS, studioTemplateCatalog } from "../../engine/src/studio-templates.ts";
import { CAPTION_STYLES, REEL_GRADES, REEL_MOODS, REEL_THEMES, buildReel, checkReelSpec, eventSound, planReel, summarizeReelPlan, type ReelContext, type ReelSpec } from "../../engine/src/studio-reel.ts";
import { measureReelSpeech, REEL_SPEECH_LANGUAGE } from "../../engine/src/reel-speech.ts";
import { checkLocalFile, importFolders } from "./media-import.ts";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

export const STUDIO_INSTRUCTIONS = `
Studio reel: when its visual vocabulary fits the actual story, call studio_templates, write the spec, check it with studio_reel_plan, then studio_reel_build. Use custom source scenes or native footage for other compositions. LayerStage measures narration timing, cuts each segment one frame before its phrase, plans speech-led subshots with optional music guidance, renders scenes, adds native captions and separate audio, imports, reviews and exports.
- Spec: { title, language?, narration: {asset_id}|{file}|{text, voice?}, transcript?, music: {mood}|{file, grid?}|{asset_id}|{none:true}, look: {accent, theme, grade}, segments: [{ id, template, at: "phrase where it starts", title, kicker, body, items, number, stat, quote, images, emphasis: [spoken words] }], captions: {style}, sfx: {density} }.
- Imported narration transcription defaults to English for existing specs. Set language to its actual language code, or auto with a suitable multilingual model/provider. The optional tiny.en package handles English only. A configured whisper model takes priority; provider failures and fallbacks are reported. Supplied measured transcript/TTS alignment is preserved without retranscription. language does not select a TTS voice: choose a matching installed Windows voice by name (or windows:<name>) or supported Kokoro id.
- One template per segment; fill only its slots with supplied or verified content. Inspect real assets, then use studio_asset_plan with matching beat/segment ids, purpose, subject role and focal crop. Saved image bindings fill omitted images; explicit images take precedence. Keep reference media analysis-only. Some visual purposes require real imagery; never fabricate evidence or diagram facts.
- For real product/UI proof use look.grain: 0 and editorial-frame framing: "detail" with a verified image.focus box. The full focus region fits in the dominant source panel on its spoken cue. Omitted grain preserves the theme; omitted framing preserves the overview/inset composition. Both remain editable scene parameters.
- Narration: make it with a connected voice provider (ElevenLabs), media_import it, and pass narration: { asset_id } with its word alignment as transcript (or let LayerStage transcribe it with Whisper). The person's own recording goes in the same way. Use narration: { text } (a local Windows or Kokoro voice) only when the person asks for a local voice: their quality is too low for a finished video.
- Fix what studio_reel_plan reports (unmatched "at" phrases, segments too short for their template, holds over the limit) before building. Inside a Pro job the reel takes the job's size and length.`;

export interface StudioToolContext {
  current: () => Promise<ProjectStore>;
  /** Folders the spec's local paths may be in (default: importFolders(project), as media_import). */
  folders?: (projectDir: string) => string[];
  /** Who is building, for the project history (default: the MCP client's name). */
  actor?: () => string;
}

const Text = (max: number) => z.string().trim().min(1).max(max);
const LocalPath = z.string().min(3).max(1000);
const Pct = z.number().min(0).max(100);
const Focus = z.tuple([Pct, Pct, Pct, Pct]).refine(([x, y, w, h]) => w > 0 && h > 0 && x + w <= 100 && y + h <= 100, "Focus must have positive size and stay inside the source picture").describe("Subject box [x, y, width, height] in percent of the picture");
const Grid = z.object({ bpm: z.number().min(40).max(240), beats: z.array(z.number().min(0).max(3600)).max(4000), downbeats: z.array(z.number().min(0).max(3600)).max(1000).optional(), drop: z.number().min(0).optional(), stinger: z.number().min(0).optional() });
const Image = z.union([
  z.strictObject({ asset_id: z.string().max(64), focus: Focus.optional() }),
  z.strictObject({ file: LocalPath, license: Text(200).describe("The picture's licence (required)"), author: Text(200).optional(), source_url: z.string().max(1000).optional(), focus: Focus.optional() }),
]);
export const ReelSegmentSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/).describe("Lowercase id, unique in the reel"),
  template: z.enum(STUDIO_TEMPLATE_IDS),
  at: Text(160).optional().describe("The narration phrase where this segment starts (matched in order); the cut lands one frame before its first word. Without it, segments split the sentences evenly."),
  title: Text(160).optional(),
  kicker: Text(160).optional(),
  body: Text(300).optional(),
  items: z.array(Text(80)).max(8).optional(),
  number: z.union([z.number(), Text(6)]).optional(),
  stat: z.strictObject({ value: z.number(), prefix: z.string().max(8).optional(), suffix: z.string().max(24).optional(), label: Text(80) }).optional(),
  quote: Text(300).optional(),
  images: z.array(Image).max(6).optional(),
  framing: z.enum(["overview", "detail"]).optional().describe("editorial-frame only: overview keeps the contextual inset; detail magnifies the supplied focus box in the dominant source panel"),
  emphasis: z.array(Text(60)).max(8).optional().describe("Spoken words to hit on their spoken time, in the order they are said"),
}).refine((segment) => segment.framing === undefined || segment.template === "editorial-frame", { path: ["framing"], message: "framing applies to editorial-frame only" });
export const ReelSpecSchema = z.strictObject({
  title: Text(120),
  language: z.string().max(12).regex(REEL_SPEECH_LANGUAGE).optional().describe("Imported narration transcription language, e.g. en, hi, de, en-US or auto. Default en; auto needs a multilingual provider/model. Does not select a TTS voice"),
  duration: z.number().min(3).max(180).optional().describe("Seconds; default the narration + 1.2 s; inside a Pro job leave it out (it is the job's length)"),
  stage: z.strictObject({ width: z.number().int().min(240).max(4096), height: z.number().int().min(240).max(4096), fps: z.number().int().min(12).max(60) }).optional().describe("Default 1080x1920 at 30 fps, or the Pro job's target"),
  narration: z.union([
    z.strictObject({ asset_id: Text(64) }),
    z.strictObject({ file: LocalPath, license: Text(200).optional(), origin: Text(400).optional() }),
    z.strictObject({ text: Text(6000), voice: Text(180).regex(/^[^\u0000-\u001f\u007f]+$/).optional().describe("Installed Windows voice name, windows:<name>, or supported Kokoro id"), speed: z.number().min(0.6).max(1.6).optional() }),
  ]),
  transcript: z.unknown().optional().describe("Raw transcript or alignment JSON with word times measured from this narration (ElevenLabs, whisper, a word list)"),
  music: z
    .union([
      z.strictObject({ asset_id: z.string().max(64), grid: z.union([LocalPath, Grid]).optional() }),
      z.strictObject({ file: LocalPath, grid: z.union([LocalPath, Grid]).optional(), license: Text(200).optional(), origin: Text(400).optional() }),
      z.strictObject({ mood: z.enum(REEL_MOODS), bpm: z.number().min(60).max(180).optional(), seed: z.number().int().min(0).max(1_000_000).optional() }),
      z.strictObject({ none: z.literal(true) }),
    ])
    .optional(),
  look: z.strictObject({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), theme: z.enum(REEL_THEMES).optional(), display_font: z.string().max(80).optional(), body_font: z.string().max(80).optional(), grade: z.enum(REEL_GRADES).optional(), grain: z.number().min(0).max(0.08).optional().describe("Texture amount; use 0 for clean real UI/product proof. Omitted preserves the chosen theme.") }).optional(),
  segments: z.array(ReelSegmentSchema).min(1).max(40),
  captions: z.union([z.strictObject({ style: z.enum(CAPTION_STYLES), skip: z.array(z.string().max(48)).max(40).optional() }), z.literal(false)]).optional(),
  sfx: z.union([z.strictObject({ library_dir: LocalPath.optional(), density: z.enum(["low", "mid", "high"]) }), z.literal(false)]).optional(),
});

/** Windows and macOS file systems ignore case by default. */
const fold = (p: string) => (process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p);
const within = (file: string, dir: string) => {
  const rel = path.relative(fold(dir), fold(file));
  return !rel.startsWith("..") && !path.isAbsolute(rel);
};
async function allowed(p: string, folders: string[], want: "file" | "dir"): Promise<string> {
  if (!path.isAbsolute(p)) throw new Error(`Give the full path: ${p}`);
  const real = await realpath(p).catch(() => {
    throw new Error(`Not found: ${p}`);
  });
  const info = await stat(real);
  if (want === "dir" ? !info.isDirectory() : !info.isFile()) throw new Error(`${p} is not a ${want === "dir" ? "folder" : "file"}`);
  const roots = await Promise.all(folders.map((d) => realpath(d).catch(() => path.resolve(d))));
  if (!roots.some((d) => within(real, d))) throw new Error(`${p} is outside the folders LayerStage may read (${folders.join(", ")}). Move it there or add the folder to LAYERSTAGE_IMPORT_DIRS.`);
  return real;
}

/** Every local path in the spec, checked and replaced by its real path. */
async function checkPaths(spec: ReelSpec, folders: string[]): Promise<ReelSpec> {
  const s = structuredClone(spec);
  if ("file" in s.narration) s.narration.file = await checkLocalFile(s.narration.file, folders);
  if (s.music && "file" in s.music) s.music.file = await checkLocalFile(s.music.file, folders);
  if (s.music && "grid" in s.music && typeof s.music.grid === "string") s.music.grid = await allowed(s.music.grid, folders, "file");
  for (const g of s.segments) for (const im of g.images ?? []) if ("file" in im) im.file = await checkLocalFile(im.file, folders);
  if (s.sfx && s.sfx.library_dir) s.sfx.library_dir = await allowed(s.sfx.library_dir, folders, "dir");
  return s;
}

/** Words for the dry run: supplied transcript, requested local measurement, else a clearly labelled script estimate. */
async function dryRunWords(store: ProjectStore, spec: ReelSpec, measure: boolean): Promise<{ ctx: Pick<ReelContext, "words" | "timing" | "narration_seconds">; note?: string }> {
  const n = spec.narration;
  let file: string | undefined;
  if ("asset_id" in n) {
    const a = store.project.assets[n.asset_id];
    if (!a || (a.kind !== "audio" && a.kind !== "video")) throw new Error(`No audio asset "${n.asset_id}".`);
    file = await resolveInside(store.dir, a.path);
  } else if ("file" in n) file = n.file;
  const seconds = file ? await decodeAudioMono(file, 8000, 600).then((s) => s.length / 8000) : 0;
  if (spec.transcript !== undefined) {
    const t = importSpeechJson(spec.transcript, { path: "narration", duration: seconds || 600 });
    return { ctx: { words: t.words, timing: "measured", narration_seconds: seconds || (t.words.at(-1)?.end ?? 0) } };
  }
  if (file && measure) {
    const measured = await measureReelSpeech(file, { ...(spec.language ? { language: spec.language } : {}) });
    return { ctx: { words: measured.timeline.words, timing: "measured", narration_seconds: seconds }, note: measured.notes.join(" ") };
  }
  if ("text" in n) {
    const parts = n.text.split(/\s+/).filter(Boolean);
    const rate = 2.6 * (n.speed ?? 1.1);
    const words = parts.map((text, i) => ({ text, start: 0.25 + i / rate, end: 0.25 + (i + 0.85) / rate }));
    return { ctx: { words, timing: "tts", narration_seconds: 0.5 + parts.length / rate }, note: `Timing ESTIMATED from the script (${rate.toFixed(1)} words/s) for this dry run only; the build measures the spoken words and never captions from an estimate.` };
  }
  return { ctx: { narration_seconds: seconds }, note: "The dry run has no word times: pass a measured transcript or measure: true with an installed local transcription route. It never downloads one implicitly." };
}

export function registerStudioTools(server: McpServer, ctx: StudioToolContext): void {
  const { current } = ctx;
  const actor = () => {
    if (ctx.actor) return ctx.actor();
    const name = (server as unknown as { server?: { getClientVersion?: () => { name?: string } | undefined } }).server?.getClientVersion?.()?.name?.replace(/[^\w .@/-]/g, "").slice(0, 80);
    return name ? `mcp:${name}` : "mcp:agent";
  };
  const folders = (store: ProjectStore) => (ctx.folders ?? importFolders)(store.dir);

  server.registerTool(
    "studio_templates",
    {
      title: "Studio reel: templates",
      description: "The studio reel's scene templates: what each one shows, the spec slots it reads (required ones marked), what it is good for, the seconds it needs, its energy (sets how long a subshot may hold), whether it shows the spoken words itself (captions skip it) and the sound events it emits. Plus the spec format and an example.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(async () =>
        json({
          ok: true,
          templates: studioTemplateCatalog(),
          spec: "{ title, duration?, narration: {asset_id}|{file}|{text, voice?, speed?}, transcript?, music?: {asset_id}|{file, grid?}|{mood: tech-house|lofi|cinematic|trap|upbeat, bpm?, seed?}|{none:true}, look?: {accent, theme: midnight|paper|neon|warm, display_font, body_font, grade: none|warm-film|cool-tech|mono|vivid}, segments: [{ id, template, at?, title?, kicker?, body?, items?, number?, stat?: {value, prefix?, suffix?, label}, quote?, images?: [{asset_id}|{file, license, author?, source_url?}] (focus? [x,y,w,h] %), emphasis? }], captions?: {style: pop|bold|clean, skip?}|false, sfx?: {library_dir?, density: low|mid|high}|false }",
          example: {
            title: "3 habits of editors who finish fast",
            narration: { asset_id: "voiceover" },
            music: { mood: "upbeat" },
            look: { theme: "midnight", accent: "#ffb547" },
            segments: [
              { id: "hook", template: "hook-title", title: "Editors who finish fast", number: 3, body: "habits. Steal them.", emphasis: ["fast"] },
              { id: "one", template: "list-badge", at: "One: cut the first draft long", number: 1, title: "Cut the first draft long", emphasis: ["long"] },
              { id: "cta", template: "cta-lockup", at: "Ship it", body: "Ship it, then make it better.", title: "Finish fast", emphasis: ["better"] },
            ],
            captions: { style: "pop" },
            sfx: { density: "mid" },
          },
        }),
      ),
  );

  server.registerTool(
    "studio_reel_plan",
    {
      title: "Studio reel: dry run",
      description: "Plans a reel without building it: segment times (each cut one frame before its 'at' phrase), subshots on the speech and beat clocks with cuts per minute, median and longest hold, caption chunks, sound events and placements, the music grid, and the problems to fix first: unmatched 'at' phrases, segments too short or long for their template, holds over the limit, emphasis words that are not said, missing slots. Word times come from the transcript, else faster-whisper (measure: true), else an estimate from the script that is used for this dry run only.",
      inputSchema: z.object({ spec: ReelSpecSchema, measure: z.boolean().optional().describe("Measure the word times with faster-whisper when there is no transcript (slower)") }),
      annotations: { readOnlyHint: true },
    },
    ({ spec, measure }) =>
      guard(async () => {
        const store = await current();
        await store.reload();
        const s = await checkPaths(spec as ReelSpec, folders(store));
        const check = checkReelSpec(s);
        if (!check.ok) return json({ ok: false, problems: check.problems }, true);
        const words = await dryRunWords(store, s, measure === true);
        let music: ReelContext["music"];
        const m = s.music;
        if (m && "grid" in m && m.grid) {
          const g = (typeof m.grid === "string" ? JSON.parse((await readFile(m.grid, "utf8")).replace(/^\uFEFF/, "")) : m.grid) as { bpm: number; beats: number[]; downbeats?: number[]; stinger?: number; drop?: number };
          music = { bpm: g.bpm, beats: g.beats, downbeats: g.downbeats ?? g.beats.filter((_, i) => i % 4 === 0), ...(g.stinger !== undefined ? { stinger: g.stinger } : {}), ...(g.drop !== undefined ? { drop: g.drop } : {}) };
        } else if (m && ("file" in m || "asset_id" in m)) {
          const file = "file" in m ? m.file : await resolveInside(store.dir, store.project.assets[m.asset_id]?.path ?? "");
          const c = beatClock(detectBeats(await decodeAudioMono(file, 22050, 120), 22050));
          music = { bpm: c.bpm, beats: c.beats, downbeats: c.downbeats };
        } else if (m && "mood" in m) {
          const bpm = m.bpm ?? MUSIC_MOODS.find((mood) => mood.id === m.mood)!.bpm;
          const beats = Array.from({ length: Math.ceil(((s.duration ?? 90) * bpm) / 60) }, (_, i) => Math.round(((i * 60) / bpm) * 1000) / 1000);
          music = { bpm, beats, downbeats: beats.filter((_, i) => i % 4 === 0) };
        }
        let library;
        if (s.sfx !== false) {
          const user = s.sfx?.library_dir ? ((await readSoundIndex(s.sfx.library_dir)) ?? []).filter(eventSound) : [];
          library = [...user, ...(await bundledSoundLibrary())];
        }
        const job = await new ProJobs(store.dir).active().catch(() => undefined);
        const plan = planReel(s, { ...words.ctx, ...(music ? { music } : {}), ...(library ? { library } : {}), ...(job ? { target: job.target } : {}) });
        const sum = summarizeReelPlan(plan);
        return json({ ok: !plan.problems.some((p) => p.severity === "error"), ...sum, notes: [...(words.note ? [words.note] : []), ...(music && m && "mood" in m ? ["The beat grid of a mood bed is the generator's tempo grid; the build uses its real grid."] : []), ...sum.notes], ...(check.problems.length ? { spec_warnings: check.problems } : {}) });
      }),
  );

  server.registerTool(
    "studio_reel_build",
    {
      title: "Studio reel: build",
      description: "Builds the reel from the spec and imports it as an editable timeline: narration (loudness-normalised; spoken with an installed Windows voice or optional existing local provider when narration is text), word times measured from it, template scenes rendered by LayerStage (source-backed: the person can change their accent and headline), native word-timed captions, sound effects anchored to what happens on screen (the person's library first, bundled CC0 sounds after), the music bed, provenance for every file; then audio_review and visual_review. With export: true it also exports an MP4 and measures where every sound lands in it. Inside a running Pro job the package uses the job's size, frame rate, length and composition. Takes a few minutes.",
      inputSchema: z.object({ spec: ReelSpecSchema, export: z.boolean().optional() }),
    },
    ({ spec, export: doExport }) =>
      guard(async () => {
        const store = await current();
        await store.reload();
        const job = await new ProJobs(store.dir).active().catch(() => undefined);
        if (job?.collaboration?.stage === "planning") return json({ ok: false, error: "Present the storyboard and wait for approval in LayerStage before producing scenes." }, true);
        const s = await checkPaths(spec as ReelSpec, folders(store));
        // buildReel finds the running Pro job itself: its workspace is named after the job and its target is enforced, as production_workspace and production_import do.
        const r = await buildReel(store, s, { actor: actor(), export: doExport === true });
        const v = r.reviews.visual;
        const a = r.reviews.audio;
        return json(
          {
            ok: r.ok,
            ...(r.composition_id ? { composition_id: r.composition_id } : {}),
            ...(r.production_id ? { production_id: r.production_id, creative_scenes: r.creative_scenes, techniques: r.techniques } : {}),
            workspace: r.workspace,
            stats: r.stats,
            reviews: {
              ...(a ? { audio: { integrated_lufs: a.integrated_lufs, true_peak_dbfs: a.true_peak_dbfs, music_under_voice_db: a.music_under_voice_db, findings: a.findings } } : {}),
              ...(v ? { visual: { technical: v.technical, repeated_compositions: v.repeated_compositions, editorial: v.editorial, contact_sheet: v.contact_sheet } } : {}),
            },
            ...(r.export ? { export: r.export } : {}),
            problems: r.problems,
            ...(r.issues.length ? { issues: r.issues } : {}),
            notes: r.notes,
            ...(r.ok ? { next: `Look at the contact sheet (visual_review / preview_sheet with composition_id "${r.composition_id}"), fix what the reviews report by changing the spec, and build again. The person edits captions, scene parameters and audio on the timeline.` } : {}),
          },
          !r.ok,
        );
      }),
  );
}
