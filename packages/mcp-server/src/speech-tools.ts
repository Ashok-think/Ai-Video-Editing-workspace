/**
 * MCP tools for the semantic speech timeline.
 *
 *   speech_timeline_import  a transcript or alignment (ElevenLabs, whisper.cpp, OpenAI, a word list) for an audio asset or file, checked against the sound and saved
 *   speech_setup            status or explicitly approved installation of the optional English transcription package
 *   speech_transcribe       local transcription with the verified package, existing Python extras, or configured whisper.cpp; never downloads a model
 *   speech_captions         caption chunks from a saved timeline, with emphasis, and a captions_add-ready word list
 *   speech_semantic         lexicon mentions, words to emphasise and speech events to cut on
 *   subshot_plan            subshots inside shots on the speech, music and picture clocks
 *
 * Timelines are saved in the project's creative/speech/<id>.json. Local paths
 * are read only from the folders media_import may read from (the project,
 * Downloads, Desktop, Music, the temp folder and LAYERSTAGE_IMPORT_DIRS).
 */
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { Id, TICKS_PER_SECOND } from "@layerstage/core";
import { planSubshots } from "@layerstage/edits";
import { AUDIO_EXTENSIONS, VIDEO_EXTENSIONS, probeMedia, type ProjectStore } from "@layerstage/engine";
import { SPEECH_PROVIDERS, groupCaptions, type SpeechProvider, type SpeechTimeline } from "@layerstage/core";
import { emphasisWords, findMentions, speechEvents, type LexiconEntry } from "@layerstage/edits";
import { sha256File } from "@layerstage/engine";
import { WhisperUnavailableError, detectExtras, resourceStatus, installManagedSpeech, transcribeLocal, importSpeechJson, loadSpeechTimeline, saveSpeechTimeline, transcribeWithWhisper, validateSpeechTimeline, type SpeechAudio } from "@layerstage/engine";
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

export const SPEECH_INSTRUCTIONS = `
Speech timeline: words with their times for a voice-over or dialogue, saved in creative/speech/<id>.json and checked against the sound.
- speech_timeline_import takes a measured transcript or alignment another tool made (ElevenLabs speech-to-text or text-to-speech with timestamps, whisper.cpp -ojf, OpenAI verbose_json with word timestamps, or a list of {text, start, end} in seconds) for an audio asset (or a local file), checks it against the audio and saves it. Preserve usable TTS alignment: installed Windows narration already provides native word timing and needs no transcription download.
- speech_setup with operation="status" reports the optional Windows x64 English transcription package, exact download size and pinned sources. Only after the person approves this download, call operation="install" with confirmed_download=true. It needs no Python, API key or extra subscription. speech_transcribe uses it for English, or an existing configured model/Python speech package for other supported languages. It never downloads implicitly. tiny.en is English-only; never describe it as multilingual or auto-detection. Report the validation: words in silence, voiced audio without words, coverage. If it is not ok, fix the cause (wrong file, an offset, missing words) before cutting on it.
- speech_captions groups the words into readable caption chunks (targets 5 words, 30 characters, 0.8 s minimum and 2.8 s maximum spoken span, with pauses, punctuation and grammatical phrase boundaries) with emphasised words, and returns words for captions_add. These are layout targets, not a reason to split a phrase into flashes. Inspect captions with the actual font and frame size; avoid showing a competing headline over the same words. Captions from a timeline whose timing is "estimated" must be labelled as estimated to the person.
- speech_semantic finds the lexicon's mentions (what the video is about: entities, numbers, actions, concepts) and lists speech events. subshot_plan splits shots into subshots on those events, music beats and hold limits; its visual_events go straight into sound_plan.`;

export interface SpeechToolContext {
  current: () => Promise<ProjectStore>;
  /** Folders the tools may read audio, transcripts and models from (default: importFolders(project), as media_import). */
  folders?: (projectDir: string) => string[];
}

const AbsolutePath = z.string().min(3).max(1000);
const TimelineId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/).describe("Letters, digits, - and _; the file is creative/speech/<id>.json");
const Provider = z.enum(SPEECH_PROVIDERS as unknown as [SpeechProvider, ...SpeechProvider[]]);
const Lexicon = z
  .array(
    z.object({
      id: z.string().min(1).max(80),
      kind: z.enum(["entity", "number", "action", "concept"]),
      phrases: z.array(z.string().min(1).max(120)).min(1).max(20).describe("Ways it is said, e.g. [\"green screen\", \"chroma key\"]"),
    }),
  )
  .max(200);
const AudioInput = {
  audio_asset_id: Id.optional().describe("An audio or video asset of the project"),
  audio_path: AbsolutePath.optional().describe("Or the full path of an audio or video file in an allowed folder"),
};

/** Windows and macOS file systems ignore case by default. */
const fold = (p: string) => (process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p);
const within = (file: string, dir: string) => {
  const rel = path.relative(fold(dir), fold(file));
  return !rel.startsWith("..") && !path.isAbsolute(rel);
};

/** The real path of a file an agent named, when it is inside one of the allowed folders. */
async function allowedFile(p: string, folders: string[], extensions: string[]): Promise<string> {
  if (!path.isAbsolute(p)) throw new Error("Give the full path");
  const real = await realpath(p).catch(() => {
    throw new Error(`Not found: ${p}`);
  });
  if (!(await stat(real)).isFile()) throw new Error(`${p} is not a file`);
  if (!extensions.includes(path.extname(real).toLowerCase())) throw new Error(`Expected one of ${extensions.join(" ")}`);
  const allowed = await Promise.all(folders.map((d) => realpath(d).catch(() => path.resolve(d))));
  if (!allowed.some((d) => within(real, d))) throw new Error(`Speech tools read only from these folders: ${folders.join(", ")}. Move the file there, or add the folder to LAYERSTAGE_IMPORT_DIRS.`);
  return real;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56) || "speech";

/** The audio file of an asset (as other tools resolve it, inside the project) or of an allowed local file. */
async function audioSource(store: ProjectStore, folders: string[], input: { audio_asset_id?: string | undefined; audio_path?: string | undefined }): Promise<{ file: string; audio: SpeechAudio; id: string }> {
  if (input.audio_asset_id) {
    const project = await store.reload();
    const asset = project.assets[input.audio_asset_id];
    if (!asset || (asset.kind !== "audio" && asset.kind !== "video")) throw new Error(`"${input.audio_asset_id}" is not an audio or video asset`);
    const file = await store.assetPath(input.audio_asset_id);
    const ticks = asset.duration ?? (await probeMedia(file)).duration;
    return { file, audio: { path: asset.path, duration: ticks / TICKS_PER_SECOND, sha256: asset.sha256 }, id: slug(input.audio_asset_id) };
  }
  if (input.audio_path) {
    const file = await checkLocalFile(input.audio_path, folders);
    if (![...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS].includes(path.extname(file).toLowerCase())) throw new Error("Give an audio or video file");
    const info = await probeMedia(file);
    return { file, audio: { path: file, duration: info.duration / TICKS_PER_SECOND, sha256: await sha256File(file) }, id: slug(path.basename(file, path.extname(file))) };
  }
  throw new Error("Give audio_asset_id (an audio or video asset) or audio_path (the full path of a file)");
}

function summary(t: SpeechTimeline) {
  return {
    provider: t.provider,
    timing: t.timing,
    ...(t.language ? { language: t.language } : {}),
    audio: t.audio,
    words: t.words.length,
    interpolated_words: t.words.filter((w) => w.timing === "interpolated").length,
    phrases: t.phrases.length,
    first_words: t.words.slice(0, 16).map((w) => w.text).join(" "),
    notes: t.notes ?? [],
  };
}

async function validateAndSave(store: ProjectStore, file: string, id: string, timeline: SpeechTimeline) {
  const validation = await validateSpeechTimeline(timeline, file);
  const saved = await saveSpeechTimeline(store.dir, id, { ...timeline, validation });
  return json({
    ok: true,
    timeline_id: id,
    saved,
    ...summary(timeline),
    validation,
    ...(validation.ok ? {} : { warning: "The words do not match the audio well (see validation.notes). Check that the transcript belongs to this file and has no offset before cutting or captioning on it." }),
  });
}

export function registerSpeechTools(server: McpServer, ctx: SpeechToolContext): void {
  const { current } = ctx;
  const folders = async () => {
    const store = await current();
    return { store, folders: (ctx.folders ?? importFolders)(store.dir) };
  };

  server.registerTool(
    "speech_setup",
    {
      title: "Local speech package",
      description: "Reports the optional local English transcription package, its size and pinned sources. operation=install requires the person's explicit approval and confirmed_download=true. Downloads about 83 MiB of verified whisper.cpp CPU files and tiny.en; no Python, API key or subscription. Installation never runs the binary. Existing narration/TTS alignment does not need this download. Other languages need an appropriate user-supplied model or connected provider.",
      inputSchema: z.object({ operation: z.enum(["status", "install"]).default("status"), confirmed_download: z.boolean().default(false).describe("True only after the person explicitly approves this package download") }),
    },
    (input) => guard(async () => json(input.operation === "install" ? await installManagedSpeech({ confirmed_download: input.confirmed_download }) : await resourceStatus())),
  );

  server.registerTool(
    "speech_timeline_import",
    {
      title: "Import a speech timeline",
      description:
        "Turns a transcript or alignment into a speech timeline for an audio or video asset (or an allowed local file), checks it against the sound and saves it as creative/speech/<timeline_id>.json. Shapes: ElevenLabs speech-to-text (words with type word/spacing/audio_event), ElevenLabs text-to-speech with timestamps (alignment or normalized_alignment), whisper.cpp full JSON (-ojf), OpenAI verbose_json (words, or segments[].words), a list of {text, start, end} in seconds from the start of the audio (say provider \"tts-alignment\" for word boundaries from a text-to-speech service), or a layerstage.speech file. Returns a summary and the validation: words in silence, voiced audio longer than 0.4 s without words, words outside the audio or out of order, coverage, and the median offset from word starts to energy onsets.",
      inputSchema: z.object({
        ...AudioInput,
        transcript: z.union([z.string().min(2).max(8_000_000), z.record(z.string(), z.unknown()), z.array(z.unknown()).max(200_000)]).optional().describe("The JSON, as text or as an object"),
        transcript_path: AbsolutePath.optional().describe("Or the full path of a .json file in an allowed folder"),
        timeline_id: TimelineId.optional().describe("Default: the asset id or file name"),
        provider: Provider.optional().describe("Who made the timing, when the JSON does not say"),
        language: z.string().min(1).max(40).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const { store, folders: allowed } = await folders();
        const src = await audioSource(store, allowed, input);
        let raw: unknown = input.transcript;
        if (raw === undefined) {
          if (!input.transcript_path) throw new Error("Give transcript (the JSON) or transcript_path");
          const file = await allowedFile(input.transcript_path, allowed, [".json"]);
          if ((await stat(file)).size > 50 * 1024 * 1024) throw new Error("The transcript file is larger than 50 MB");
          raw = await readFile(file, "utf8");
        }
        const timeline = importSpeechJson(raw, src.audio, { ...(input.provider ? { provider: input.provider } : {}), ...(input.language ? { language: input.language } : {}) });
        return validateAndSave(store, src.file, input.timeline_id ?? src.id, timeline);
      }),
  );

  server.registerTool(
    "speech_transcribe",
    {
      title: "Transcribe speech locally",
      description:
        "Transcribes an audio or video asset (or an allowed local file) locally, without downloading. For English, uses the verified optional whisper.cpp tiny.en package installed with speech_setup. Other supported languages can use existing Python speech extras or a suitable configured GGML model. An explicit model (or LAYERSTAGE_WHISPER_MODEL) takes priority and uses the FFmpeg whisper filter or whisper-cli. If no route is configured, review speech_setup status or import measured timing with speech_timeline_import. Words only known within a longer segment are marked interpolated. The timeline is validated and saved.",
      inputSchema: z.object({
        ...AudioInput,
        language: z.string().min(2).max(12).optional().describe("e.g. en, de; managed tiny.en always uses English. Other models/providers may auto-detect when omitted"),
        model: AbsolutePath.optional().describe("Full path of a ggml model file in an allowed folder; default LAYERSTAGE_WHISPER_MODEL"),
        timeline_id: TimelineId.optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const { store, folders: allowed } = await folders();
        const src = await audioSource(store, allowed, input);
        const model = input.model ? await allowedFile(input.model, allowed, [".bin", ".gguf", ".ggml"]) : undefined;
        const externalModel = Boolean(model || process.env.LAYERSTAGE_WHISPER_MODEL?.trim());
        const managed = !externalModel ? await resourceStatus() : undefined;
        const english = !input.language || /^en(?:-|$)/i.test(input.language) || /^auto$/i.test(input.language);
        if (managed?.available && english) {
          const timeline = await transcribeWithWhisper(src.file, { model: managed.model!, cli: managed.whisperCli!, language: "en", audioPath: src.audio.path, ...(src.audio.sha256 ? { sha256: src.audio.sha256 } : {}) });
          return validateAndSave(store, src.file, input.timeline_id ?? src.id, timeline);
        }
        // Existing multilingual Python extras remain usable when the English-only package is installed.
        if (!externalModel && (await detectExtras()).speech_to_text) {
          const timeline = await transcribeLocal(src.file, { ...(input.language ? { language: input.language } : {}), audioPath: src.audio.path, ...(src.audio.sha256 ? { sha256: src.audio.sha256 } : {}) });
          return await validateAndSave(store, src.file, input.timeline_id ?? src.id, timeline);
        }
        if (managed?.available && !english) throw new Error("The installed tiny.en package supports English. Supply a suitable multilingual model or use a connected transcription provider for this language.");
        try {
          const timeline = await transcribeWithWhisper(src.file, { ...(model ? { model } : {}), ...(input.language ? { language: input.language } : {}), audioPath: src.audio.path, ...(src.audio.sha256 ? { sha256: src.audio.sha256 } : {}) });
          return await validateAndSave(store, src.file, input.timeline_id ?? src.id, timeline);
        } catch (error) {
          if (!(error instanceof WhisperUnavailableError)) throw error;
          return json({ ok: false, error: error.message, alternatives: ["speech_setup with operation=status to review the optional Windows x64 English package; install only after explicit download approval", "speech_timeline_import with a transcript from a connected transcription provider or whisper.cpp", "speech_timeline_import with the measured alignment of a text-to-speech voice-over", "captions_add with text only (estimated timing, labelled as such)"] }, true);
        }
      }),
  );

  server.registerTool(
    "speech_captions",
    {
      title: "Caption chunks from a speech timeline",
      description:
        "Groups saved speech into readable grammatical caption chunks. Defaults target 5 words, 30 characters, minimum 0.8 s when space permits, maximum 2.8 s spoken span, and pauses over 220 ms. Limits may stretch slightly to keep a phrase intact; chunks never overlap. Emphasis includes numbers, lexicon mentions and content words after pauses. Inspect font fit and competing headlines in the actual frame. Also returns words for captions_add; pass start_seconds where the audio begins. For exact chunk boundaries create native text clips from chunks.",
      inputSchema: z.object({
        timeline_id: TimelineId,
        max_words: z.number().int().min(1).max(8).optional(),
        max_chars: z.number().int().min(4).max(80).optional(),
        break_on_pause_ms: z.number().min(0).max(3000).optional(),
        min_duration: z.number().min(0).max(5).optional(),
        max_duration: z.number().min(0.2).max(10).optional(),
        lexicon: Lexicon.optional().describe("Terms to emphasise"),
      }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const t = await loadSpeechTimeline(store.dir, input.timeline_id);
        const mentions = findMentions(t.words, (input.lexicon ?? []) as LexiconEntry[]);
        const emphasis = emphasisWords(t.words, mentions);
        const chunks = groupCaptions(t.words, {
          emphasis,
          maxWords: input.max_words ?? 5,
          maxChars: input.max_chars ?? 30,
          ...(input.break_on_pause_ms !== undefined ? { breakOnPauseMs: input.break_on_pause_ms } : {}),
          minDuration: input.min_duration ?? 0.8,
          maxDuration: input.max_duration ?? 2.8,
        });
        const text = new Map(t.words.map((w) => [w.i, w.text]));
        const estimated = t.timing === "estimated";
        return json({
          ok: true,
          timing: t.timing,
          ...(estimated ? { label: "Estimated timing: these captions were not timed from measured speech. Tell the person." } : {}),
          ...(t.validation && !t.validation.ok ? { warning: `The timeline did not pass validation: ${t.validation.notes.join(" ")}` } : {}),
          chunks: chunks.map((c) => ({ ...c, emphasis_words: c.emphasis.map((i) => text.get(i)) })),
          words: t.words.filter((w) => w.start >= 0 && w.end <= 3600).slice(0, 3000).map((w) => ({ text: w.text.slice(0, 100), start: w.start, end: Math.max(w.start, w.end) })),
          how_to_use: `captions_add with words (and start_seconds = where the audio starts on the timeline) and words_per_caption ${Math.min(6, input.max_words ?? 5)}; for exact grouping build native text clips from chunks, styling emphasis_words.`,
        });
      }),
  );

  server.registerTool(
    "speech_semantic",
    {
      title: "Mentions, emphasis and speech events",
      description:
        "Finds where a saved timeline says the lexicon's terms (case, accents and punctuation ignored; multi-word phrases; plurals; one to twenty match 1 to 20), which words to emphasise, and speech events sorted by time: phrase-start, mention, number, sentence-end, pause (each with a strength 0-1). Times are seconds from the start of the audio.",
      inputSchema: z.object({ timeline_id: TimelineId, lexicon: Lexicon }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const t = await loadSpeechTimeline(store.dir, input.timeline_id);
        const mentions = findMentions(t.words, input.lexicon as LexiconEntry[]);
        const emphasis = emphasisWords(t.words, mentions);
        const text = new Map(t.words.map((w) => [w.i, w.text]));
        return json({ ok: true, timing: t.timing, mentions, emphasis: emphasis.map((i) => ({ i, text: text.get(i) })), events: speechEvents(t.words, t.phrases, mentions).slice(0, 5000) });
      }),
  );

  server.registerTool(
    "subshot_plan",
    {
      title: "Plan subshots on speech, music and picture",
      description:
        "Splits shots (seconds on the composition's timeline) into subshots. Mentions and numbers from the timeline become cuts (insert for entities and concepts, cut-in for actions, text-hit for numbers); pieces longer than the hold limit (low 3.2 s, mid 2.2 s, high 1.4 s by shot energy) are split at the best phrase start, pause or beat in reach (speech first; beats alternate punch-in and reframe); no piece is shorter than min_shot (0.4 s); a speech cut within beat_snap (0.12 s) of a beat moves onto it; everything lands on frames. Returns subshots with a reason and anchor each, visual_events (cut, hit, whoosh, tick) for sound_plan, and stats (cuts per minute, median and longest hold).",
      inputSchema: z.object({
        shots: z.array(z.object({ id: z.string().min(1).max(120), start: z.number().min(0).max(36000), end: z.number().min(0).max(36000), energy: z.enum(["low", "mid", "high"]).optional() })).min(1).max(500),
        timeline_id: TimelineId.optional().describe("Speech timeline for speech cuts"),
        speech_offset_seconds: z.number().min(-3600).max(36000).optional().describe("Where the timeline's audio starts on the composition's timeline (default 0)"),
        lexicon: Lexicon.optional(),
        music: z.object({ bpm: z.number().min(20).max(400).optional(), beats: z.array(z.number().min(0).max(36000)).max(20000), downbeats: z.array(z.number().min(0).max(36000)).max(10000).optional() }).optional().describe("Beat times in seconds on the composition's timeline"),
        fps: z.number().min(1).max(240).optional(),
        min_shot: z.number().min(0.04).max(10).optional(),
        max_hold: z.object({ low: z.number().min(0.2).max(60).optional(), mid: z.number().min(0.2).max(60).optional(), high: z.number().min(0.2).max(60).optional() }).optional(),
        beat_snap: z.number().min(0).max(1).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      guard(async () => {
        const store = await current();
        let events: ReturnType<typeof speechEvents> = [];
        let timing: SpeechTimeline["timing"] | undefined;
        if (input.timeline_id) {
          const t = await loadSpeechTimeline(store.dir, input.timeline_id);
          const offset = input.speech_offset_seconds ?? 0;
          timing = t.timing;
          events = speechEvents(t.words, t.phrases, findMentions(t.words, (input.lexicon ?? []) as LexiconEntry[])).map((e) => ({ ...e, t: Math.round((e.t + offset) * 1000) / 1000 }));
        }
        const plan = planSubshots(input.shots, events, input.music ?? null, {
          ...(input.fps !== undefined ? { fps: input.fps } : {}),
          ...(input.min_shot !== undefined ? { minShot: input.min_shot } : {}),
          ...(input.max_hold ? { maxHold: input.max_hold } : {}),
          ...(input.beat_snap !== undefined ? { beatSnap: input.beat_snap } : {}),
        });
        return json({
          ok: true,
          subshots: plan.subshots,
          visual_events: plan.visualEvents,
          stats: plan.stats,
          ...(timing === "estimated" ? { note: "The speech timing is estimated, so speech cuts may be off by a few frames." } : {}),
          how_to_use: "Make each subshot with the edit tools (split, crop or scale for punch-in and reframe, an insert or text layer for insert and text-hit), keep its reason with it, and pass visual_events to sound_plan as events.",
        });
      }),
  );
}
