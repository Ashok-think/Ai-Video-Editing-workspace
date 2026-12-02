/**
 * MCP tools for event-synced sound design.
 *
 *   sound_library_index   index a folder or zip of sounds: impact, category, provenance, blocked files
 *   sound_plan            place sounds so each one's hit lands on its event (person's library first, bundled CC0 sounds as fallback)
 *   sound_ducking         a gain envelope that lowers music under speech
 *   sound_verify_sync     measure a rendered mix or stem: how far each hit is from its event
 *   earshot_status        whether the optional Earshot generator can run here (never installs it)
 *
 * Local paths are read only from the folders media_import may read from (the
 * project, Downloads, Desktop, Music, the temp folder and LAYERSTAGE_IMPORT_DIRS).
 * A zip is extracted into the project's creative/sound-library/ folder.
 */
import { mkdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { AUDIO_EXTENSIONS, VIDEO_EXTENSIONS, type ProjectStore } from "@layerstage/engine";
// Source paths until @layerstage/edits and @layerstage/engine export these modules from their index.
import { DEFAULT_SOURCE_PRIORITY, EVENT_CATEGORIES, avoidedSoundCategories, checkPlacementSync, soundsLikeWhoosh, duckingEnvelope, duckingPlan, planSoundDesign, type SoundAsset, type SoundEventKind, type SoundSource } from "@layerstage/edits";
import { EARSHOT_LICENSE, EARSHOT_REPO, detectEarshot, earshotRender } from "@layerstage/engine";
import { bundledSoundLibrary, importSoundArchive, indexSoundFolder, readSoundIndex, verifyRenderedSync } from "@layerstage/engine";
import { importFolders } from "./media-import.ts";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

export const SOUND_INSTRUCTIONS = `
Sound design synced to events: a sound effect goes only where something happens (a cut, a word that lands, a reveal), and its hit, not the start of its file, lands on that moment.
- sound_library_index measures a folder or zip of the person's sounds once (where each one hits, its category, sha256, licence) and blocks music-length files until the person confirms the rights. sound_plan takes events {t, kind, strength 0-1, ref} and places sounds: the person's library first, LayerStage's bundled CC0 sounds after. Each placement has start (= event - impact), source_start, duration, volume and a cue saying why; place it with media_import (the file) and media_add (start_seconds, source_start_seconds, duration_seconds, volume, role "sfx"), or sfx_add for a bundled sound. Report skipped events and why.
- sound_ducking turns speech phrases into a music gain envelope. After exporting, sound_verify_sync measures the render and reports how many ms each hit is from its event; more than one frame off is a problem to fix.
- earshot_status says whether the optional Earshot generator is installed; when it is, earshot_make renders a clean, free sound from words ("a camera shutter", "a deep bass impact") into a library folder for sound_plan. Never install Earshot yourself: it needs Python and about 350 MB, and the person's permission.
- Never use whoosh, swoosh or sweep sounds when the person avoids them (LAYERSTAGE_AVOID_SOUNDS), and never synthesise your own effects with waveform code: use the person's library, earshot_make, or the bundled sounds.`;

export interface SoundToolContext {
  current: () => Promise<ProjectStore>;
  /** Folders the tools may read sounds, archives and renders from (default: importFolders(project), as media_import). */
  folders?: (projectDir: string) => string[];
}

const SOURCES = DEFAULT_SOURCE_PRIORITY as unknown as [SoundSource, ...SoundSource[]];
const KINDS = Object.keys(EVENT_CATEGORIES) as [SoundEventKind, ...SoundEventKind[]];
const AbsolutePath = z.string().min(3).max(1000);
const SoundEventInput = z.object({
  t: z.number().min(0).max(36000).describe("Seconds on the composition's timeline"),
  kind: z.enum(KINDS),
  strength: z.number().min(0).max(1).describe("1: the biggest moment; sets level and wins when events crowd"),
  ref: z.string().max(120).optional().describe("What happens there, for the cue: the word, shot or layer"),
});

/** Windows and macOS file systems ignore case by default. */
const fold = (p: string) => (process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p);
const within = (file: string, dir: string) => {
  const rel = path.relative(fold(dir), fold(file));
  return !rel.startsWith("..") && !path.isAbsolute(rel);
};

/** The real path of a file or folder an agent named, when it is inside one of the allowed folders. */
async function allowedPath(p: string, folders: string[], want: "file" | "dir", extensions?: string[]): Promise<string> {
  if (!path.isAbsolute(p)) throw new Error("Give the full path");
  let real: string;
  try {
    real = await realpath(p);
  } catch {
    throw new Error(`Not found: ${p}`);
  }
  const info = await stat(real);
  if (want === "dir" ? !info.isDirectory() : !info.isFile()) throw new Error(`${p} is not a ${want === "dir" ? "folder" : "file"}`);
  if (extensions && !extensions.includes(path.extname(real).toLowerCase())) throw new Error(`Expected one of ${extensions.join(" ")}`);
  const real_folders = await Promise.all(folders.map((d) => realpath(d).catch(() => path.resolve(d))));
  if (!real_folders.some((d) => within(real, d))) throw new Error(`Sound tools read only from these folders: ${folders.join(", ")}. Move the sounds there, or add the folder to LAYERSTAGE_IMPORT_DIRS.`);
  return real;
}

function librarySummary(sounds: SoundAsset[]) {
  const by_category: Record<string, number> = {};
  for (const s of sounds) by_category[s.category] = (by_category[s.category] ?? 0) + 1;
  return {
    sounds: sounds.length,
    usable: sounds.filter((s) => s.usable).length,
    by_category,
    blocked: sounds.filter((s) => !s.usable).map((s) => ({ id: s.id, label: s.label, reason: s.blocked_reason })),
    list: sounds.slice(0, 300).map((s) => ({ id: s.id, label: s.label, category: s.category, seconds: s.seconds, impact: s.impact, usable: s.usable })),
  };
}

export function registerSoundTools(server: McpServer, ctx: SoundToolContext): void {
  const { current } = ctx;
  const folders = async () => {
    const store = await current();
    return { store, folders: (ctx.folders ?? importFolders)(store.dir) };
  };

  server.registerTool(
    "sound_library_index",
    {
      title: "Index a sound library",
      description:
        "Measures every sound in a folder or a .zip archive (extracted into the project's creative/sound-library/): where it hits (the loudest 10 ms; a riser's late peak), attack, peak and loudness, a category (hit, whoosh, riser, click, shutter, glitch, pop, tonal, ambience, music, other) from the file name or the envelope, and its sha256. Writes index.json next to the sounds. Licence: what the person says, else the archive's licence or readme file, else unknown. Files longer than 20 s or named like a type beat are blocked until the person confirms the rights.",
      inputSchema: z.object({
        path: AbsolutePath.describe("Full path of a folder of sounds or a .zip"),
        source: z.enum(SOURCES).optional().describe("Default user-library"),
        origin: z.string().max(300).optional().describe("Where the sounds come from, as the person said"),
        license: z.string().max(300).optional().describe("Only what the person said or the licence file states"),
      }),
    },
    (input) =>
      guard(async () => {
        const { store, folders: allowed } = await folders();
        const source = input.source ?? "user-library";
        if (/\.zip$/i.test(input.path)) {
          const zip = await allowedPath(input.path, allowed, "file", [".zip"]);
          const name = path.basename(zip, path.extname(zip)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "archive";
          const dest = path.join(store.dir, "creative", "sound-library", name);
          const r = await importSoundArchive(zip, dest, { source, origin: input.origin ?? `archive ${path.basename(zip)}`, ...(input.license ? { license: input.license } : {}) });
          return json({ ok: true, dir: r.dir, index_file: r.index_file, provenance: { source, origin: input.origin ?? `archive ${path.basename(zip)}`, license: r.license, licence_files: r.licence_files, archive_sha256: r.archive.sha256 }, renamed: r.renamed, failed: r.failed, ...librarySummary(r.sounds) });
        }
        const dir = await allowedPath(input.path, allowed, "dir");
        const origin = input.origin ?? `folder ${dir}`;
        const license = input.license ?? "unknown (not stated)";
        const sounds = await indexSoundFolder(dir, { source, origin, license });
        return json({ ok: true, dir, index_file: path.join(dir, "index.json"), provenance: { source, origin, license }, ...librarySummary(sounds) });
      }),
  );

  server.registerTool(
    "sound_plan",
    {
      title: "Plan sound effects on events",
      description:
        "Places a sound on each event so that its hit lands exactly on the event: start = event time - the sound's impact (a whoosh peaks on the cut, a riser's peak on the drop). Event kinds: cut, hit, whoosh, tick, riser-to, shutter, pop, glitch, click; each looks in related categories when its own has nothing. Sounds come from the indexed library_dir first, then LayerStage's bundled CC0 sounds; blocked files are never used. Variants rotate and the same sound never plays twice in a row when another exists. Events closer than min_gap (0.12 s) or more than max_per_second (3) in a second: the weakest are skipped, with the reason. Gain follows strength (-18 dB at 0.2 to -6 dB at 1). Returns placements with start, source_start, duration, gain, volume and cue, the skipped events, and a sync check.",
      inputSchema: z.object({
        events: z.array(SoundEventInput).min(1).max(500),
        library_dir: AbsolutePath.optional().describe("A folder indexed with sound_library_index (or any folder of sounds)"),
        include_bundled: z.boolean().optional().describe("Default true"),
        source_priority: z.array(z.enum(SOURCES)).min(1).max(6).optional(),
        min_gap: z.number().min(0).max(2).optional(),
        max_per_second: z.number().int().min(1).max(20).optional(),
        gain: z.object({ min_db: z.number().min(-60).max(6).optional(), max_db: z.number().min(-60).max(6).optional(), min_strength: z.number().min(0).max(1).optional(), max_strength: z.number().min(0).max(1).optional() }).optional(),
        normalize_to_db: z.number().min(-60).max(0).optional().describe("Bring every sound to this loudness first (dBFS of its active part)"),
        fps: z.number().min(1).max(240).optional().describe("For the sync check; default 30"),
      }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      guard(async () => {
        const { folders: allowed } = await folders();
        const user: SoundAsset[] = [];
        if (input.library_dir) {
          const dir = await allowedPath(input.library_dir, allowed, "dir");
          user.push(...((await readSoundIndex(dir)) ?? (await indexSoundFolder(dir, { source: "user-library", origin: `folder ${dir}`, license: "unknown (not indexed with a licence; run sound_library_index)", write: false }))));
        }
        const bundled = input.include_bundled === false ? [] : await bundledSoundLibrary();
        const ids = new Set<string>();
        const library = [...user, ...bundled].map((s) => {
          let id = s.id;
          if (ids.has(id)) id = `${s.source}-${s.id}`;
          ids.add(id);
          return id === s.id ? s : { ...s, id };
        });
        const plan = planSoundDesign(input.events, library, {
          ...(input.source_priority ? { sourcePriority: input.source_priority } : {}),
          ...(input.min_gap !== undefined ? { minGap: input.min_gap } : {}),
          ...(input.max_per_second !== undefined ? { maxPerSecond: input.max_per_second } : {}),
          ...(input.gain ? { gain: input.gain } : {}),
          ...(input.normalize_to_db !== undefined ? { normalizeTo_db: input.normalize_to_db } : {}),
          avoidCategories: avoidedSoundCategories(process.env.LAYERSTAGE_AVOID_SOUNDS),
        });
        const sync = checkPlacementSync(plan.placements, input.fps ?? 30);
        const used = new Map(library.map((s) => [s.id, s]));
        return json({
          ok: true,
          placements: plan.placements.map((p) => ({ ...p, license: used.get(p.sound)?.provenance.license, ...(p.source === "bundled" ? { sfx_add_sound: p.sound.replace(/^sound-/, "") } : {}) })),
          skipped: plan.skipped,
          sync: { fps: sync.fps, max_error_ms: sync.max_error_ms, flagged: sync.flagged },
          library: { user_library: user.length, bundled: bundled.length, blocked: library.filter((s) => !s.usable).map((s) => ({ id: s.id, label: s.label, reason: s.blocked_reason })) },
          how_to_place: "Bundled: sfx_add (sound = sfx_add_sound) at start, or media_add with the project asset. Library files: media_import the file, then media_add with start_seconds = start, source_start_seconds = source_start, duration_seconds = duration, volume, role sfx. Keep each cue with the sound. After export, check with sound_verify_sync.",
        });
      }),
  );

  server.registerTool(
    "sound_ducking",
    {
      title: "Duck music under speech",
      description: "Gain segments that lower music while someone speaks: gain_db (default -10) from each phrase's start to its end, fading down over attack (0.08 s) before it and back up over release (0.25 s) after it. Phrases closer than merge_gap (0.3 s), or too close for a full release and attack, become one segment. Also returns the envelope as breakpoints for volume automation.",
      inputSchema: z.object({
        phrases: z.array(z.object({ start: z.number().min(0).max(36000), end: z.number().min(0).max(36000) })).min(1).max(2000),
        gain_db: z.number().min(-40).max(0).optional(),
        attack: z.number().min(0).max(2).optional(),
        release: z.number().min(0).max(5).optional(),
        merge_gap: z.number().min(0).max(5).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      guard(async () => {
        const segments = duckingPlan(input.phrases, {
          ...(input.gain_db !== undefined ? { gain_db: input.gain_db } : {}),
          ...(input.attack !== undefined ? { attack: input.attack } : {}),
          ...(input.release !== undefined ? { release: input.release } : {}),
          ...(input.merge_gap !== undefined ? { mergeGap: input.merge_gap } : {}),
        });
        return json({ ok: true, segments, envelope: duckingEnvelope(segments) });
      }),
  );

  server.registerTool(
    "sound_verify_sync",
    {
      title: "Check sound sync in a render",
      description: "Measures a rendered video or audio file (a mix or a sound-effects stem) near each placement's anchor (±window_ms, default 120): the loudest 10 ms nearest the anchor, the same measure sound_plan uses for a sound's impact. Reports each placement's offset in ms (negative: early), and a summary: median and largest offset, how many land within half a frame and within one frame at fps (default 30). Measured, not listened to.",
      inputSchema: z.object({
        file: AbsolutePath.describe("Full path of the rendered file, e.g. in the project's exports/"),
        placements: z.array(z.object({ id: z.string().min(1).max(120), anchor_t: z.number().min(0).max(36000), sound: z.string().max(120).optional() })).min(1).max(500),
        fps: z.number().min(1).max(240).optional(),
        window_ms: z.number().min(10).max(500).optional(),
        offset: z.number().min(0).max(3600).optional().describe("Where the composition's 0 is in the file, seconds"),
      }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      guard(async () => {
        const { folders: allowed } = await folders();
        const file = await allowedPath(input.file, allowed, "file", [...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS]);
        const report = await verifyRenderedSync(file, input.placements, {
          ...(input.fps !== undefined ? { fps: input.fps } : {}),
          ...(input.window_ms !== undefined ? { window_ms: input.window_ms } : {}),
          ...(input.offset !== undefined ? { offset: input.offset } : {}),
        });
        return json({ ok: true, ...report });
      }),
  );

  server.registerTool(
    "earshot_make",
    {
      title: "Make a sound effect with Earshot",
      description:
        "Renders one sound effect from words with Earshot (free for any use, commercial too, no credit needed) into the project's creative/sound-library/earshot/ folder and adds it to that folder's index, measured like any library sound (where it hits, category, loudness). " +
        'Ask for what happens on screen: "a typewriter key", "a deep bass impact", "a camera shutter", "a rocket engine rumble, 3 s", "a soft paper slide". Then pass library_dir from the answer to sound_plan, or media_import the file. ' +
        "Sounds in the person's never-use categories (LAYERSTAGE_AVOID_SOUNDS, for example whoosh) are refused and deleted. Earshot must be installed (earshot_status).",
      inputSchema: z.object({
        request: z.string().min(2).max(200).describe("The sound in plain words, with a length or count if it matters"),
        name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/).optional().describe("File name without extension (default from the request)"),
        seconds: z.number().min(0.05).max(30).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const { store } = await folders();
        const dir = path.join(store.dir, "creative", "sound-library", "earshot");
        await mkdir(dir, { recursive: true });
        const name = input.name ?? (input.request.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "earshot");
        const file = path.join(dir, `${name}.wav`);
        const r = await earshotRender({ request: input.request, ...(input.seconds !== undefined ? { seconds: input.seconds } : {}) }, file);
        const avoid = avoidedSoundCategories(process.env.LAYERSTAGE_AVOID_SOUNDS);
        // Judge by what Earshot made (its design family) and what was asked, not by the envelope alone: a rocket
        // rumble swells like a whoosh but is not one.
        const avoided = avoid.some((c) => r.reported.design?.startsWith(`${c}/`)) || (avoid.includes("whoosh") && soundsLikeWhoosh({ ...r.asset, label: `${r.reported.design ?? ""} ${input.request}` }));
        if (avoided) {
          await rm(file, { force: true });
          return json({ ok: false, error: `Earshot made ${r.reported.design ?? r.asset.category}, which sounds like a whoosh (it builds over ${r.asset.attack_ms ?? "?"} ms and lasts ${r.asset.seconds.toFixed(1)} s); the person never wants those. Ask for something short that starts at once: "a short punchy thump", "a camera shutter click", "a rubber stamp hitting paper", "a short digital glitch".` }, true);
        }
        const existing = ((await readSoundIndex(dir).catch(() => undefined)) ?? []).filter((s) => s.id !== r.asset.id);
        const sounds = [...existing, r.asset];
        await writeFile(
          path.join(dir, "index.json"),
          `${JSON.stringify({ format: "layerstage.sound-index", version: 1, indexed_at: new Date().toISOString(), source: "earshot", origin: "Sounds rendered with Earshot for this project", license: EARSHOT_LICENSE, method: "Earshot render, measured with LayerStage's sound measurer", sounds: sounds.map((s) => ({ ...s, file: path.relative(dir, s.file).split(path.sep).join("/") })) }, null, 2)}\n`,
        );
        return json({ ok: true, file, library_dir: dir, sound: { id: r.asset.id, category: r.asset.category, seconds: r.asset.seconds, impact: r.asset.impact, loudness_db: r.asset.loudness_db }, earshot: r.reported, license: EARSHOT_LICENSE, next: "sound_plan with library_dir (the hit lands on the event), or media_import the file and media_add it so its impact lands on the event." });
      }),
  );

  server.registerTool(
    "earshot_status",
    {
      title: "Earshot sound generator status",
      description: "Whether the optional Earshot sound-effect generator (Python, MIT licence; rendered sounds are free for any use) is installed and runnable here. Only looks; never installs. If it is missing, tell the person they can install it in LayerStage under Settings → Better results (about 350 MB), and let them decide.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(async () => {
        const status = await detectEarshot();
        return json({ ok: true, ...status, repo: EARSHOT_REPO, rendered_sounds: EARSHOT_LICENSE, note: "Agents never install Earshot. The person can install it in LayerStage under Settings → Better results (Python 3.10 to 3.13 plus about 350 MB of packages)." });
      }),
  );
}
