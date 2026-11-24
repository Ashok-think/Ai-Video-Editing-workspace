/**
 * Speech timelines from files (layerstage.speech, see @layerstage/core):
 *
 *   importSpeechJson        transcripts and alignments from other tools: ElevenLabs
 *                           Scribe, ElevenLabs text-to-speech alignment, whisper.cpp
 *                           full JSON, OpenAI verbose_json, plain word lists
 *   transcribeWithWhisper   local transcription with FFmpeg's whisper filter, or the
 *                           whisper.cpp command line when LAYERSTAGE_WHISPER_CLI is set;
 *                           never downloads a model
 *   voicedRegions           where someone is audible, from the energy of the sound
 *   validateSpeechTimeline  whether the words sit on the voiced audio
 *   estimateSpeechTimeline  a script spread over the voiced audio when nothing measured
 *                           the timing (labelled "estimated")
 *   save/loadSpeechTimeline creative/speech/<id>.json inside the project
 *
 * Voice activity: RMS of 10 ms windows every 5 ms, in dBFS. The threshold sits
 * 35% of the way from the noise floor (10th percentile) to the loud level (95th
 * percentile), kept between 40 and 15 dB below the loud level. Gaps shorter than
 * 0.15 s are joined; bursts shorter than 0.06 s are dropped. Nothing here uploads
 * anything.
 */
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TICKS_PER_SECOND } from "@layerstage/core";
import { wordsFromAlignment } from "@layerstage/edits";
// Source path until @layerstage/core exports speech.ts from its index.
import { SPEECH_FORMAT, SpeechTimelineSchema, segmentPhrases, type SpeechProvider, type SpeechTimeline, type SpeechValidation, type SpeechWord } from "../../core/src/speech.ts";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { decodeAudioMono, probeMedia } from "./media.ts";
import { resolveInside } from "./paths.ts";
import { writeAtomic } from "./store.ts";

const RATE = 16000;
const HOP = 0.005;
const WIN = 0.01;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);

export interface SpeechAudio {
  /** The audio file: a project-relative asset path or a full path. */
  path: string;
  /** Seconds. */
  duration: number;
  sha256?: string;
}

interface RawWord {
  text: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: string;
  timing?: "measured" | "interpolated";
}

/** Numbers the words in their source order (validation reports order problems) and adds phrases. */
function buildTimeline(audio: SpeechAudio, provider: SpeechProvider, words: RawWord[], extra: { language?: string | undefined; notes?: string[]; timing?: SpeechTimeline["timing"] } = {}): SpeechTimeline {
  const clean = words.map((w) => ({ ...w, text: w.text.trim() })).filter((w) => w.text && Number.isFinite(w.start) && Number.isFinite(w.end));
  if (!clean.length) throw new Error("The transcript has no timed words.");
  const numbered: SpeechWord[] = clean.map((w, i) => ({
    i,
    text: w.text.slice(0, 200),
    start: r3(w.start),
    end: r3(w.end),
    ...(w.confidence !== undefined && Number.isFinite(w.confidence) ? { confidence: Math.round(Math.max(0, Math.min(1, w.confidence)) * 1000) / 1000 } : {}),
    ...(w.speaker ? { speaker: w.speaker.slice(0, 80) } : {}),
    ...(w.timing ? { timing: w.timing } : {}),
  }));
  const notes = (extra.notes ?? []).filter(Boolean).map((n) => n.slice(0, 400));
  const language = extra.language?.trim();
  return {
    format: SPEECH_FORMAT,
    version: 1,
    audio: { path: audio.path, duration: r3(Math.max(0, audio.duration)), ...(audio.sha256 ? { sha256: audio.sha256 } : {}) },
    ...(language ? { language: language.slice(0, 40) } : {}),
    provider,
    timing: extra.timing ?? "measured",
    words: numbered,
    phrases: segmentPhrases(numbered),
    ...(notes.length ? { notes } : {}),
  };
}

// ------------------------------------------------------------------ importing

export interface SpeechImportOptions {
  /** Who made the timing, when the shape does not say: "tts-alignment" for word boundaries from a text-to-speech service. */
  provider?: SpeechProvider;
  language?: string;
}

type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
const isAlignment = (v: unknown): v is Alignment => isObject(v) && Array.isArray(v.characters) && Array.isArray(v.character_start_times_seconds) && Array.isArray(v.character_end_times_seconds);

/** Whisper's special tokens: [_BEG_], [_TT_150], [_SOT_], <|endoftext|>, ... */
const SPECIAL_TOKEN = /^\s*(\[_[A-Z]+_?\d*\]|\[_TT_\d+\]|<\|[^|]*\|>)\s*$/;

function whisperCppWords(data: Record<string, unknown>): { words: RawWord[]; notes: string[]; language?: string } {
  const words: RawWord[] = [];
  const notes: string[] = [];
  let interpolated = 0;
  for (const seg of data.transcription as unknown[]) {
    if (!isObject(seg)) continue;
    const offsets = isObject(seg.offsets) ? seg.offsets : {};
    const tokens = Array.isArray(seg.tokens) ? seg.tokens.filter(isObject) : [];
    if (!tokens.length) {
      // Segment times only: spread its words evenly by length.
      const from = (num(offsets.from) ?? 0) / 1000;
      const to = (num(offsets.to) ?? 0) / 1000;
      const spread = spreadWords(String(seg.text ?? "").split(/\s+/).filter(Boolean), [[from, Math.max(from, to)]]);
      interpolated += spread.length;
      words.push(...spread.map((w) => ({ ...w, timing: "interpolated" as const })));
      continue;
    }
    let current: (RawWord & { p: number[] }) | undefined;
    const flush = () => {
      if (current?.text.trim()) {
        const { p, ...w } = current;
        words.push({ ...w, timing: "measured", ...(p.length ? { confidence: p.reduce((a, b) => a + b, 0) / p.length } : {}) });
      }
      current = undefined;
    };
    for (const tok of tokens) {
      const text = String(tok.text ?? "");
      if (!text || SPECIAL_TOKEN.test(text)) continue;
      const o = isObject(tok.offsets) ? tok.offsets : {};
      const from = (num(o.from) ?? 0) / 1000;
      const to = (num(o.to) ?? 0) / 1000;
      const p = num(tok.p);
      // A token that begins with a space starts a word; others continue it ("ing", ",", "'s").
      if (!current || /^\s/.test(text)) {
        flush();
        if (!text.trim()) continue;
        current = { text: text.trim(), start: from, end: Math.max(from, to), p: [] };
      } else {
        current.text += text;
        current.end = Math.max(current.end, to);
      }
      if (p !== undefined) current.p.push(p);
    }
    flush();
  }
  if (interpolated) notes.push(`${interpolated} words came without token times and were spread evenly over their segment (timing "interpolated").`);
  const result = isObject(data.result) ? data.result : {};
  const params = isObject(data.params) ? data.params : {};
  const language = typeof result.language === "string" ? result.language : typeof params.language === "string" && params.language !== "auto" ? params.language : undefined;
  return { words, notes, ...(language ? { language } : {}) };
}

function openAiWords(data: Record<string, unknown>): { words: RawWord[]; notes: string[] } {
  const asWords = (list: unknown[]): RawWord[] => list.filter(isObject).map((w) => ({ text: String(w.word ?? w.text ?? ""), start: num(w.start) ?? NaN, end: num(w.end) ?? NaN, timing: "measured" as const }));
  if (Array.isArray(data.words) && data.words.length) return { words: asWords(data.words), notes: [] };
  const segments = Array.isArray(data.segments) ? data.segments.filter(isObject) : [];
  const words: RawWord[] = [];
  let interpolated = 0;
  for (const seg of segments) {
    if (Array.isArray(seg.words) && seg.words.length) words.push(...asWords(seg.words));
    else {
      const start = num(seg.start) ?? 0;
      const spread = spreadWords(String(seg.text ?? "").split(/\s+/).filter(Boolean), [[start, Math.max(start, num(seg.end) ?? start)]]);
      interpolated += spread.length;
      words.push(...spread.map((w) => ({ ...w, timing: "interpolated" as const })));
    }
  }
  return { words, notes: interpolated ? [`${interpolated} words had only segment times and were spread evenly over their segment (timing "interpolated"). Ask for timestamp_granularities ["word"] for measured word times.`] : [] };
}

function describeShape(data: unknown): string {
  if (Array.isArray(data)) return `a list of ${data.length} items${isObject(data[0]) ? ` with keys ${Object.keys(data[0]).slice(0, 8).join(", ")}` : ""}`;
  if (isObject(data)) return `an object with keys ${Object.keys(data).slice(0, 12).join(", ") || "(none)"}`;
  return typeof data;
}

/**
 * Turns a transcript or alignment from another tool into a speech timeline.
 * The shape is detected:
 * - layerstage.speech (this format; the audio is replaced by `audio`)
 * - ElevenLabs Scribe: { words: [{ text, start, end, type: "word" | "spacing" | "audio_event", speaker_id, logprob }] }; spacing is dropped
 * - ElevenLabs text-to-speech with timestamps: { alignment | normalized_alignment: { characters, character_start_times_seconds, character_end_times_seconds } }
 * - whisper.cpp full JSON (-ojf): { transcription: [{ offsets, tokens: [{ text, offsets: { from, to } (ms), p }] }] }
 * - OpenAI verbose_json: { words: [{ word, start, end }] } or { segments: [{ words }] }
 * - a word list: [{ text, start, end }] or { words: [...] } (provider "imported", or opts.provider)
 */
export function importSpeechJson(raw: unknown, audio: SpeechAudio, opts: SpeechImportOptions = {}): SpeechTimeline {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw.replace(/^\uFEFF/, ""));
    } catch (error) {
      throw new Error(`The transcript is not valid JSON: ${(error as Error).message}`);
    }
  }
  const language = opts.language;
  if (isObject(data) && data.format === SPEECH_FORMAT) {
    const { validation: _old, ...own } = SpeechTimelineSchema.parse(data);
    return { ...own, audio: { path: audio.path, duration: r3(audio.duration), ...(audio.sha256 ? { sha256: audio.sha256 } : {}) }, ...(opts.provider ? { provider: opts.provider } : {}) };
  }
  if (isObject(data) && Array.isArray(data.transcription)) {
    const w = whisperCppWords(data);
    return buildTimeline(audio, opts.provider ?? "whisper-cpp", w.words, { language: language ?? w.language, notes: w.notes });
  }
  const alignment = isObject(data) ? (isAlignment(data.alignment) ? data.alignment : isAlignment(data.normalized_alignment) ? data.normalized_alignment : isAlignment(data) ? data : undefined) : undefined;
  if (alignment) {
    const words = wordsFromAlignment(alignment).map((w) => ({ ...w, timing: "measured" as const }));
    const which = isObject(data) && !isAlignment(data.alignment) && isAlignment(data.normalized_alignment) ? "normalized_alignment (numbers and symbols spelled out)" : "alignment";
    return buildTimeline(audio, opts.provider ?? "elevenlabs-alignment", words, { language, notes: [`Word times joined from the ${which} character times.`] });
  }
  // ElevenLabs Scribe; multichannel results put one transcript per channel in `transcripts`.
  const scribe = isObject(data) && Array.isArray(data.transcripts) ? data.transcripts.filter(isObject) : isObject(data) ? [data] : [];
  if (scribe.length && scribe.every((t) => Array.isArray(t.words)) && scribe.some((t) => (t.words as unknown[]).some((w) => isObject(w) && typeof w.type === "string"))) {
    const words: RawWord[] = [];
    let events = 0;
    for (const t of scribe) {
      for (const w of (t.words as unknown[]).filter(isObject)) {
        if (w.type === "spacing") continue;
        if (w.type === "audio_event") events++;
        const logprob = num(w.logprob);
        words.push({ text: String(w.text ?? ""), start: num(w.start) ?? NaN, end: num(w.end) ?? NaN, timing: "measured", ...(logprob !== undefined ? { confidence: Math.exp(Math.min(0, logprob)) } : {}), ...(typeof w.speaker_id === "string" ? { speaker: w.speaker_id } : {}) });
      }
    }
    if (scribe.length > 1) words.sort((a, b) => a.start - b.start);
    const code = scribe.map((t) => t.language_code).find((c): c is string => typeof c === "string");
    return buildTimeline(audio, opts.provider ?? "elevenlabs-scribe", words, { language: language ?? code, notes: events ? [`${events} audio events (for example laughter) are kept as words in brackets.`] : [] });
  }
  if (isObject(data) && ((Array.isArray(data.words) && data.words.some((w) => isObject(w) && "word" in w)) || (Array.isArray(data.segments) && data.segments.some((s) => isObject(s) && ("words" in s || "text" in s))))) {
    const w = openAiWords(data);
    return buildTimeline(audio, opts.provider ?? "openai-whisper", w.words, { language: language ?? (typeof data.language === "string" ? data.language : undefined), notes: w.notes });
  }
  const list = Array.isArray(data) ? data : isObject(data) && Array.isArray(data.words) ? data.words : undefined;
  if (list && list.length && list.every((w) => isObject(w) && (typeof w.text === "string" || typeof w.word === "string") && num(w.start) !== undefined && num(w.end) !== undefined)) {
    const words = list.filter(isObject).map((w) => ({ text: String(w.text ?? w.word), start: num(w.start)!, end: num(w.end)!, timing: "measured" as const, ...(num(w.confidence) !== undefined ? { confidence: num(w.confidence)! } : {}), ...(typeof w.speaker === "string" ? { speaker: w.speaker } : {}) }));
    return buildTimeline(audio, opts.provider ?? "imported", words, { language });
  }
  throw new Error(
    `Unrecognised transcript (${describeShape(data)}). Expected ElevenLabs Scribe { words: [{ text, start, end, type }] }, an ElevenLabs alignment { alignment: { characters, character_start_times_seconds, character_end_times_seconds } }, whisper.cpp full JSON (-ojf) { transcription: [{ tokens }] }, OpenAI verbose_json { words: [{ word, start, end }] }, a list of { text, start, end } in seconds, or a layerstage.speech file.`,
  );
}

// ------------------------------------------------------------------ voice activity

export interface VoiceActivityOptions {
  /** Fixed threshold in dBFS instead of the adaptive one. */
  thresholdDb?: number;
  /** Quiet gaps shorter than this are part of the speech (default 0.15 s). */
  minSilence?: number;
  /** Voiced bursts shorter than this are dropped (default 0.06 s). */
  minVoiced?: number;
}

interface Energy {
  db: Float32Array;
  threshold: number;
  /** Seconds of audio measured. */
  seconds: number;
}

/** RMS of 10 ms windows every 5 ms, in dBFS (silence is -100), and the voice threshold. */
function energy(samples: Float32Array, rate: number, thresholdDb?: number): Energy {
  const hop = Math.max(1, Math.round(rate * HOP));
  const win = Math.max(hop, Math.round(rate * WIN));
  const frames = samples.length >= win ? Math.floor((samples.length - win) / hop) + 1 : 0;
  const db = new Float32Array(frames);
  for (let k = 0; k < frames; k++) {
    let s = 0;
    const o = k * hop;
    for (let i = 0; i < win; i++) s += samples[o + i]! * samples[o + i]!;
    const rms = Math.sqrt(s / win);
    db[k] = rms > 1e-5 ? 20 * Math.log10(rms) : -100;
  }
  const sorted = Float32Array.from(db).sort();
  const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? -100;
  const noise = pct(0.1);
  const loud = pct(0.95);
  const threshold = thresholdDb ?? Math.max(loud - 40, Math.min(loud - 15, noise + 0.35 * (loud - noise)));
  return { db, threshold: loud < -70 && thresholdDb === undefined ? Infinity : threshold, seconds: samples.length / rate };
}

function regionsFromEnergy(e: Energy, opts: VoiceActivityOptions): [number, number][] {
  const minSilence = opts.minSilence ?? 0.15;
  const minVoiced = opts.minVoiced ?? 0.06;
  const runs: [number, number][] = [];
  let start = -1;
  for (let k = 0; k <= e.db.length; k++) {
    const on = k < e.db.length && e.db[k]! >= e.threshold;
    if (on && start < 0) start = k;
    if (!on && start >= 0) {
      runs.push([start * HOP, Math.min(e.seconds, (k - 1) * HOP + WIN)]);
      start = -1;
    }
  }
  const merged: [number, number][] = [];
  for (const r of runs) {
    const prev = merged.at(-1);
    if (prev && r[0] - prev[1] < minSilence) prev[1] = r[1];
    else merged.push([r[0], r[1]]);
  }
  return merged.filter(([a, b]) => b - a >= minVoiced).map(([a, b]) => [r3(a), r3(b)]);
}

/** Voiced stretches of mono samples, [start, end] in seconds. */
export function voicedRegionsFromSamples(samples: Float32Array, rate: number, opts: VoiceActivityOptions = {}): [number, number][] {
  return regionsFromEnergy(energy(samples, rate, opts.thresholdDb), opts);
}

/** Voiced stretches of an audio or video file, [start, end] in seconds (the first maxSeconds, default 1800). */
export async function voicedRegions(file: string, opts: VoiceActivityOptions & { ffmpegPath?: string; maxSeconds?: number } = {}): Promise<[number, number][]> {
  const samples = await decodeAudioMono(file, RATE, opts.maxSeconds ?? 1800, opts.ffmpegPath);
  return voicedRegionsFromSamples(samples, RATE, opts);
}

/** Times where the energy jumps: the start of each voiced run and rises of 9 dB or more within 20 ms. */
function onsets(e: Energy): number[] {
  const out: number[] = [];
  const lag = 4;
  let last = -Infinity;
  for (let k = 0; k < e.db.length; k++) {
    if (e.db[k]! < e.threshold) continue;
    const startsRun = k === 0 || e.db[k - 1]! < e.threshold;
    const rise = e.db[k]! - (e.db[k - lag] ?? -100);
    const peakRise = rise >= 9 && rise >= e.db[k + 1]! - (e.db[k + 1 - lag] ?? -100);
    if ((startsRun || peakRise) && k * HOP - last > 0.05) {
      out.push(k * HOP);
      last = k * HOP;
    }
  }
  return out;
}

// ------------------------------------------------------------------ validation

export interface SpeechValidationOptions extends VoiceActivityOptions {
  ffmpegPath?: string;
}

/** Union of word spans padded by `pad`, joining gaps shorter than `bridge`. */
function wordCover(words: readonly SpeechWord[], pad: number, bridge: number): [number, number][] {
  const spans = words.map((w) => [w.start - pad, Math.max(w.start, w.end) + pad] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const s of spans) {
    const prev = out.at(-1);
    if (prev && s[0] - prev[1] < bridge) prev[1] = Math.max(prev[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

const overlap = (a: [number, number], b: [number, number]) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));

/** Checks a timeline against decoded mono samples of its audio. */
export function validateSpeechSamples(timeline: Pick<SpeechTimeline, "words" | "audio" | "timing">, samples: Float32Array, rate: number, opts: VoiceActivityOptions = {}): SpeechValidation {
  const e = energy(samples, rate, opts.thresholdDb);
  const voiced = regionsFromEnergy(e, opts);
  const duration = samples.length ? samples.length / rate : timeline.audio.duration;
  const words = timeline.words;
  const notes: string[] = [];

  const out_of_range = words.filter((w) => w.start < -0.001 || w.end > duration + 0.05).map((w) => w.i);
  const non_monotonic: number[] = [];
  words.forEach((w, k) => {
    const prev = words[k - 1];
    if (w.end < w.start - 0.001 || (prev && (w.start < prev.start - 0.001 || w.start < prev.end - 0.02))) non_monotonic.push(w.i);
  });
  const PAD = 0.03;
  const words_in_silence = words.filter((w) => !voiced.some((v) => overlap([w.start - PAD, Math.max(w.start, w.end) + PAD], v) > 0)).map((w) => w.i);
  const cover = wordCover(words, 0.05, 0.25);
  const voiced_without_words = voiced.filter((v) => v[1] - v[0] > 0.4 && !words.some((w) => overlap([w.start - PAD, Math.max(w.start, w.end) + PAD], v) > 0));
  const voicedTotal = voiced.reduce((t, v) => t + v[1] - v[0], 0);
  const covered = voiced.reduce((t, v) => t + cover.reduce((s, c) => s + overlap(v, c), 0), 0);
  const coverage = voicedTotal > 0 ? Math.min(1, covered / voicedTotal) : words.length ? 0 : 1;

  // Signed offset from each word start to the nearest energy onset within 150 ms.
  const marks = onsets(e);
  const silent = new Set(words_in_silence);
  const offsets: number[] = [];
  for (const w of words) {
    if (silent.has(w.i) || !marks.length) continue;
    let lo = 0;
    let hi = marks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (marks[mid]! < w.start) lo = mid + 1;
      else hi = mid;
    }
    const near = [marks[lo - 1], marks[lo]].filter((m): m is number => m !== undefined).sort((a, b) => Math.abs(a - w.start) - Math.abs(b - w.start))[0]!;
    if (Math.abs(near - w.start) <= 0.15) offsets.push((w.start - near) * 1000);
  }
  offsets.sort((a, b) => a - b);
  const median_onset_offset_ms = offsets.length ? Math.round((offsets.length % 2 ? offsets[(offsets.length - 1) / 2]! : (offsets[offsets.length / 2 - 1]! + offsets[offsets.length / 2]!) / 2) * 10) / 10 : undefined;

  const s2 = (v: number) => v.toFixed(2);
  const byIndex = new Map(words.map((w) => [w.i, w]));
  notes.push(`Words cover ${Math.round(coverage * 100)}% of the ${s2(voicedTotal)} s of voiced audio.`);
  if (words_in_silence.length) {
    const w = byIndex.get(words_in_silence[0]!)!;
    notes.push(`${words_in_silence.length} of ${words.length} words lie in silence (first: "${w.text}" at ${s2(w.start)} s).`);
  }
  if (voiced_without_words.length) {
    const longest = [...voiced_without_words].sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]!;
    notes.push(`${voiced_without_words.length} voiced stretches longer than 0.4 s have no words (longest ${s2(longest[0])}–${s2(longest[1])} s): missing words, music or noise.`);
  }
  if (out_of_range.length) notes.push(`${out_of_range.length} words lie outside the ${s2(duration)} s of audio: the transcript belongs to another file or has an offset.`);
  if (non_monotonic.length) notes.push(`${non_monotonic.length} words start before the previous word or overlap it.`);
  if (median_onset_offset_ms !== undefined && Math.abs(median_onset_offset_ms) > 40) notes.push(`Word starts are a median ${Math.abs(median_onset_offset_ms)} ms ${median_onset_offset_ms > 0 ? "after" : "before"} the nearest rise in energy: the timing may be shifted.`);
  if (timeline.timing === "estimated") notes.push("The timing is estimated, not measured: captions made from it must be labelled estimated.");
  return {
    ok: coverage >= 0.8 && !out_of_range.length && !non_monotonic.length,
    coverage: r3(coverage),
    words_in_silence,
    voiced_without_words,
    out_of_range,
    non_monotonic,
    ...(median_onset_offset_ms !== undefined ? { median_onset_offset_ms } : {}),
    notes,
  };
}

/** Checks a timeline against its audio file: words in silence, voiced audio without words, range, order, coverage and onset offset. */
export async function validateSpeechTimeline(timeline: Pick<SpeechTimeline, "words" | "audio" | "timing">, file: string, opts: SpeechValidationOptions = {}): Promise<SpeechValidation> {
  const last = timeline.words.reduce((m, w) => Math.max(m, Number.isFinite(w.end) ? w.end : 0), 0);
  const seconds = Math.min(3600, Math.ceil(Math.max(timeline.audio.duration, last) + 1));
  const samples = await decodeAudioMono(file, RATE, seconds, opts.ffmpegPath);
  return validateSpeechSamples(timeline, samples, RATE, opts);
}

// ------------------------------------------------------------------ estimating

/** Spreads words over voiced regions in proportion to their length (letters + 1), each word inside one region. */
function spreadWords(tokens: string[], regions: [number, number][]): RawWord[] {
  const spans = regions.filter(([a, b]) => b > a);
  if (!tokens.length || !spans.length) return [];
  const weights = tokens.map((t) => t.length + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const voiced = spans.reduce((t, [a, b]) => t + b - a, 0);
  const ends: number[] = [];
  let acc = 0;
  for (const [a, b] of spans) ends.push((acc += b - a) / voiced);
  const assigned: number[][] = spans.map(() => []);
  let w = 0;
  tokens.forEach((_, k) => {
    const mid = (w + weights[k]! / 2) / total;
    w += weights[k]!;
    assigned[Math.max(0, ends.findIndex((e) => e >= mid - 1e-9))]!.push(k);
  });
  const out: RawWord[] = [];
  spans.forEach(([a, b], r) => {
    const ks = assigned[r]!;
    const sum = ks.reduce((s, k) => s + weights[k]!, 0);
    let t = a;
    ks.forEach((k, n) => {
      const d = ((b - a) * weights[k]!) / sum;
      const end = n === ks.length - 1 ? b : t + d - Math.min(0.03, d * 0.1);
      out.push({ text: tokens[k]!, start: t, end });
      t += d;
    });
  });
  return out;
}

/**
 * A speech timeline for a script when nothing measured its timing: the words
 * are spread over the voiced audio in proportion to their length. Provider
 * "energy-estimate", timing "estimated". Captions made from it must be
 * labelled as estimated; prefer a transcript or a text-to-speech alignment.
 */
export async function estimateSpeechTimeline(text: string, file: string, opts: VoiceActivityOptions & { ffmpegPath?: string; audioPath?: string; sha256?: string } = {}): Promise<SpeechTimeline> {
  const tokens = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).slice(0, 20000);
  if (!tokens.length) throw new Error("Write the words of the script first.");
  const info = await probeMedia(file, opts.ffmpegPath);
  const duration = info.duration / TICKS_PER_SECOND;
  const samples = await decodeAudioMono(file, RATE, Math.min(3600, Math.ceil(duration + 1)), opts.ffmpegPath);
  const regions = voicedRegionsFromSamples(samples, RATE, opts);
  const notes = ["Estimated timing: the words were spread over the voiced audio in proportion to their length. Captions made from it must be labelled estimated."];
  if (!regions.length) notes.push("No voiced audio was found, so the words were spread over the whole file.");
  const words = spreadWords(tokens, regions.length ? regions : [[0, duration]]).map((w) => ({ ...w, timing: "interpolated" as const }));
  return buildTimeline({ path: opts.audioPath ?? file, duration, ...(opts.sha256 ? { sha256: opts.sha256 } : {}) }, "energy-estimate", words, { timing: "estimated", notes });
}

// ------------------------------------------------------------------ whisper

export const NO_WHISPER_MODEL = "No whisper model: set LAYERSTAGE_WHISPER_MODEL to a ggml model file (for example ggml-base.en.bin, about 142 MB). LayerStage does not download models automatically.";

export class WhisperUnavailableError extends Error {
  override name = "WhisperUnavailableError";
}

export interface WhisperOptions {
  /** ggml model file; default LAYERSTAGE_WHISPER_MODEL. */
  model?: string;
  /** "en", "de", ... or "auto" (default). */
  language?: string;
  ffmpegPath?: string;
  /** whisper.cpp's whisper-cli; default LAYERSTAGE_WHISPER_CLI. When set, it is used instead of the FFmpeg filter. */
  cli?: string;
  /** Seconds of audio per whisper run with the FFmpeg filter (default 30). */
  queueSeconds?: number;
  /** Default true; whisper.cpp falls back to the CPU without a GPU backend. */
  useGpu?: boolean;
  /** Where the audio is recorded in the timeline (default the file path). */
  audioPath?: string;
  sha256?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function runProcess(cmd: string, args: string[], opts: { cwd?: string; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout = (stdout + d.toString()).slice(-256 * 1024)));
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-16 * 1024)));
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, opts.timeoutMs ?? 30 * 60 * 1000);
    opts.signal?.addEventListener("abort", kill, { once: true });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      if (opts.signal?.aborted) reject(new Error("Transcription cancelled"));
      else resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

/**
 * A value inside an FFmpeg filter graph: ':' and quotes escaped for the
 * option, then '\' and '[],;' escaped for the graph. Backslashes in Windows
 * paths become forward slashes first.
 */
function filterValue(v: string): string {
  const plain = process.platform === "win32" ? v.replace(/\\/g, "/") : v;
  return plain.replace(/[\\':]/g, (c) => `\\${c}`).replace(/[\\'[\],;]/g, (c) => `\\${c}`);
}

/** One line per segment, as the filter writes it: {"start":ms,"end":ms,"text":"...","language":"en"}. The text is not escaped, so a regex is the fallback. */
function parseFilterLines(text: string): { start: number; end: number; text: string; language?: string }[] {
  const out: { start: number; end: number; text: string; language?: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const j = JSON.parse(line) as Record<string, unknown>;
      const start = num(j.start);
      const end = num(j.end);
      if (start !== undefined && end !== undefined) out.push({ start, end, text: String(j.text ?? ""), ...(typeof j.language === "string" ? { language: j.language } : {}) });
      continue;
    } catch {
      // Fall through to the regex.
    }
    const m = /^\{"start":(-?\d+),"end":(-?\d+),"text":"(.*?)"(?:,"language":"([^"]*)")?\}\s*$/.exec(line.trim());
    if (m) out.push({ start: Number(m[1]), end: Number(m[2]), text: m[3]!.replace(/\\"/g, '"'), ...(m[4] ? { language: m[4] } : {}) });
  }
  return out;
}

async function whisperFilter(file: string, model: string, audio: SpeechAudio, tmp: string, opts: WhisperOptions): Promise<SpeechTimeline> {
  const ff = await resolveFfmpeg(opts.ffmpegPath);
  const help = await runProcess(ff.path, ["-hide_banner", "-h", "filter=whisper"], { timeoutMs: 15000 });
  if (!/whisper AVOptions/.test(help.stdout + help.stderr)) {
    throw new WhisperUnavailableError(`This FFmpeg (${ff.path}) has no whisper filter: it needs FFmpeg 8.0 or later built with whisper.cpp. Set LAYERSTAGE_FFMPEG to such a build, or LAYERSTAGE_WHISPER_CLI to whisper.cpp's whisper-cli.`);
  }
  const language = opts.language?.trim() || "auto";
  const queue = Math.max(1, Math.min(600, opts.queueSeconds ?? 30));
  // max_len=1 turns on whisper.cpp's token timestamps and split_on_word: one segment per word.
  const whisper = [`model=${filterValue(model)}`, `language=${filterValue(language)}`, `queue=${queue}`, `use_gpu=${opts.useGpu === false ? 0 : 1}`, "destination=whisper.jsonl", "format=json", "max_len=1"].join(":");
  const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-i", file, "-vn", "-af", `aresample=16000,aformat=sample_fmts=flt:channel_layouts=mono,whisper=${whisper}`, "-f", "null", "-"];
  const r = await runProcess(ff.path, args, { cwd: tmp, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}), ...(opts.signal ? { signal: opts.signal } : {}) });
  if (r.code !== 0) throw new Error(`FFmpeg's whisper filter failed${r.stderr.trim() ? `: ${r.stderr.trim().split("\n").slice(-4).join(" ")}` : ""}`);
  const segments = parseFilterLines(await readFile(path.join(tmp, "whisper.jsonl"), "utf8").catch(() => ""));
  if (!segments.length) throw new Error("Whisper found no speech in the audio.");

  let voiced: [number, number][] | undefined;
  const words: RawWord[] = [];
  let interpolated = 0;
  for (const seg of segments) {
    const s0 = seg.start / 1000;
    const s1 = Math.max(s0, seg.end / 1000);
    const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    // Punctuation on its own belongs to the word before it.
    if (tokens.length === 1 && !/[\p{L}\p{N}]/u.test(tokens[0]!) && words.length) {
      words.at(-1)!.text += tokens[0];
      continue;
    }
    if (tokens.length === 1) {
      words.push({ text: tokens[0]!, start: s0, end: s1, timing: "measured" });
      continue;
    }
    // Segment times only: place its words on the voiced audio inside it.
    voiced ??= await voicedRegions(file, { ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}), maxSeconds: Math.ceil(audio.duration + 1) });
    const inside = voiced.map(([a, b]) => [Math.max(a, s0), Math.min(b, s1)] as [number, number]).filter(([a, b]) => b - a > 0.02);
    const placed = spreadWords(tokens, inside.length ? inside : [[s0, s1]]);
    interpolated += placed.length;
    words.push(...placed.map((w) => ({ ...w, timing: "interpolated" as const })));
  }
  const detected = segments.map((s) => s.language).find((l) => l && l !== "unknown" && l !== "auto");
  const notes = [`Transcribed on this computer with FFmpeg's whisper filter (whisper.cpp) and the model ${path.basename(model)}. Word times are whisper's token timestamps; check the validation.`];
  if (interpolated) notes.push(`${interpolated} words came as part of a longer segment and were placed inside it against the voiced energy (timing "interpolated"), not measured.`);
  return buildTimeline(audio, "whisper-cpp", words, { language: detected ?? (language !== "auto" ? language : undefined), notes });
}

async function whisperCli(cli: string, file: string, model: string, audio: SpeechAudio, tmp: string, opts: WhisperOptions): Promise<SpeechTimeline> {
  const ff = await resolveFfmpeg(opts.ffmpegPath);
  const wav = path.join(tmp, "audio.wav");
  const convert = await runProcess(ff.path, ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav], { timeoutMs: 10 * 60 * 1000 });
  if (convert.code !== 0) throw new Error(`Could not convert ${path.basename(file)} for whisper-cli: ${convert.stderr.trim().split("\n").at(-1) ?? ""}`);
  const base = path.join(tmp, "transcript");
  const language = opts.language?.trim();
  const r = await runProcess(cli, ["-m", model, "-f", wav, "-ojf", "-of", base, "-np", ...(language ? ["-l", language] : [])], { cwd: tmp, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}), ...(opts.signal ? { signal: opts.signal } : {}) }).catch((error: NodeJS.ErrnoException) => {
    throw new WhisperUnavailableError(`Could not run whisper-cli (${cli}): ${error.code === "ENOENT" ? "not found" : error.message}. Check LAYERSTAGE_WHISPER_CLI.`);
  });
  const raw = await readFile(`${base}.json`, "utf8").catch(() => undefined);
  if (r.code !== 0 || raw === undefined) throw new Error(`whisper-cli failed${r.stderr.trim() ? `: ${r.stderr.trim().split("\n").slice(-4).join(" ")}` : ""}`);
  const timeline = importSpeechJson(raw, audio, { provider: "whisper-cpp", ...(language && language !== "auto" ? { language } : {}) });
  return { ...timeline, notes: [`Transcribed on this computer with whisper.cpp's whisper-cli and the model ${path.basename(model)}; word times from its token timestamps.`, ...(timeline.notes ?? [])] };
}

/**
 * Transcribes speech on this computer with whisper.cpp: through FFmpeg's
 * whisper filter, or whisper-cli when LAYERSTAGE_WHISPER_CLI (or opts.cli) is
 * set. The model comes from opts.model or LAYERSTAGE_WHISPER_MODEL; nothing
 * is downloaded.
 */
export async function transcribeWithWhisper(file: string, opts: WhisperOptions = {}): Promise<SpeechTimeline> {
  const model = (opts.model ?? process.env.LAYERSTAGE_WHISPER_MODEL ?? "").trim();
  if (!model) throw new WhisperUnavailableError(NO_WHISPER_MODEL);
  const modelPath = path.resolve(model);
  if (!(await stat(modelPath).then((s) => s.isFile(), () => false))) {
    throw new WhisperUnavailableError(`The whisper model ${modelPath} was not found. Set LAYERSTAGE_WHISPER_MODEL to a ggml model file (for example ggml-base.en.bin, about 142 MB). LayerStage does not download models automatically.`);
  }
  const info = await probeMedia(file, opts.ffmpegPath);
  const audio: SpeechAudio = { path: opts.audioPath ?? file, duration: info.duration / TICKS_PER_SECOND, ...(opts.sha256 ? { sha256: opts.sha256 } : {}) };
  const cli = (opts.cli ?? process.env.LAYERSTAGE_WHISPER_CLI ?? "").trim();
  const tmp = await mkdtemp(path.join(os.tmpdir(), "layerstage-whisper-"));
  try {
    return cli ? await whisperCli(cli, file, modelPath, audio, tmp, opts) : await whisperFilter(file, modelPath, audio, tmp, opts);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ storing

const SPEECH_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function speechFile(id: string): string {
  if (!SPEECH_ID.test(id)) throw new Error(`Invalid speech timeline id "${id}": use letters, digits, - and _ (at most 64)`);
  return `creative/speech/${id}.json`;
}

/** Writes creative/speech/<id>.json inside the project. Returns the file path. */
export async function saveSpeechTimeline(projectDir: string, id: string, timeline: SpeechTimeline): Promise<string> {
  const rel = speechFile(id);
  const valid = SpeechTimelineSchema.parse(timeline);
  await mkdir(await resolveInside(projectDir, "creative/speech"), { recursive: true });
  const file = await resolveInside(projectDir, rel);
  await writeAtomic(file, `${JSON.stringify(valid, null, 2)}\n`);
  return file;
}

/** Reads creative/speech/<id>.json from the project. */
export async function loadSpeechTimeline(projectDir: string, id: string): Promise<SpeechTimeline> {
  const rel = speechFile(id);
  const file = await resolveInside(projectDir, rel);
  const raw = await readFile(file, "utf8").catch(() => undefined);
  if (raw === undefined) throw new Error(`No speech timeline "${id}" (${rel}). Make one with speech_timeline_import or speech_transcribe.`);
  return SpeechTimelineSchema.parse(JSON.parse(raw.replace(/^\uFEFF/, "")));
}
