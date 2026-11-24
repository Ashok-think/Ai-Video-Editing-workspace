/**
 * Speech timeline (layerstage.speech v1): every spoken word of one audio file
 * with its time, where the timing came from, and how well it matches the sound.
 * Captions, emphasis and cut points are derived from it.
 *
 *   timing "measured"   word times from a transcriber or a text-to-speech
 *                       alignment (single words may still be "interpolated"
 *                       inside a measured segment; each word says so)
 *   timing "estimated"  words spread over the voiced audio by their length;
 *                       captions made from such a timeline must be labelled
 *                       as estimated
 *
 * Times are seconds from the start of the audio file. Pure: no I/O.
 */
import { z } from "zod";

export const SPEECH_FORMAT = "layerstage.speech";
export const SPEECH_PROVIDERS = ["elevenlabs-scribe", "elevenlabs-alignment", "tts-alignment", "whisper-cpp", "faster-whisper", "openai-whisper", "imported", "energy-estimate"] as const;

const Sec = z.number().min(0).max(36000);
// Word and phrase times are not range-checked here: a transcript that runs past
// its audio is still a timeline, and validation reports those words.
const Time = z.number().min(-36000).max(36000);
const Index = z.number().int().min(0);
const Span = z.tuple([Index, Index]);

export const SpeechProviderSchema = z.enum(SPEECH_PROVIDERS);
export const SpeechWordSchema = z.strictObject({
  i: Index,
  text: z.string().min(1).max(200),
  start: Time,
  end: Time,
  /** 0 to 1, when the provider gives one. */
  confidence: z.number().min(0).max(1).optional(),
  speaker: z.string().max(80).optional(),
  /** "interpolated": placed inside a measured segment against the voiced energy, not measured itself. */
  timing: z.enum(["measured", "interpolated"]).optional(),
});
export const SpeechPhraseSchema = z.strictObject({
  i: Index,
  text: z.string().max(4000),
  start: Time,
  end: Time,
  /** First and last word index (SpeechWord.i). */
  words: Span,
});
export const SpeechValidationSchema = z.strictObject({
  ok: z.boolean(),
  /** Share of the voiced audio that has words over it, 0 to 1. */
  coverage: z.number().min(0).max(1),
  /** Words that lie wholly in silence. */
  words_in_silence: z.array(Index),
  /** Voiced stretches longer than 0.4 s with no word on them, [start, end] seconds. */
  voiced_without_words: z.array(z.tuple([Sec, Sec])),
  /** Words that start before 0 or end after the audio. */
  out_of_range: z.array(Index),
  /** Words that start before the previous word, overlap it, or end before they start. */
  non_monotonic: z.array(Index),
  /** Median of word start minus the nearest energy onset, ms. Positive: words start late. */
  median_onset_offset_ms: z.number().optional(),
  notes: z.array(z.string().max(400)),
});
export const SpeechTimelineSchema = z.strictObject({
  format: z.literal(SPEECH_FORMAT),
  version: z.literal(1),
  audio: z.strictObject({ path: z.string().min(1).max(1000), duration: Sec, sha256: z.string().regex(/^[a-f0-9]{64}$/).optional() }),
  language: z.string().min(1).max(40).optional(),
  provider: SpeechProviderSchema,
  timing: z.enum(["measured", "estimated"]),
  words: z.array(SpeechWordSchema).max(100000),
  phrases: z.array(SpeechPhraseSchema).max(20000),
  notes: z.array(z.string().max(400)).max(100).optional(),
  validation: SpeechValidationSchema.optional(),
});

export type SpeechProvider = z.infer<typeof SpeechProviderSchema>;
export type SpeechWord = z.infer<typeof SpeechWordSchema>;
export type SpeechPhrase = z.infer<typeof SpeechPhraseSchema>;
export type SpeechValidation = z.infer<typeof SpeechValidationSchema>;
export type SpeechTimeline = z.infer<typeof SpeechTimelineSchema>;

/** The parts of a word the helpers below need. */
export type TimedSpeechWord = Pick<SpeechWord, "i" | "text" | "start" | "end">;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const finite = (w: TimedSpeechWord) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.text.trim() !== "";

/** A word that ends a sentence: . ! ? or …, optionally followed by closing quotes or brackets. */
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;
/** Abbreviations whose full stop does not end a sentence. */
const ABBREVIATION = /^(mr|mrs|ms|dr|prof|st|vs|etc|e\.g|i\.e|approx|no)\.$/i;
const endsSentence = (text: string) => SENTENCE_END.test(text) && !ABBREVIATION.test(text.trim());

/**
 * Splits words into phrases: after a word that ends a sentence (. ! ?), and
 * where the silence between two words is longer than `pause` seconds (0.35).
 */
export function segmentPhrases(words: readonly TimedSpeechWord[], opts: { pause?: number } = {}): SpeechPhrase[] {
  const pause = opts.pause ?? 0.35;
  const phrases: SpeechPhrase[] = [];
  let group: TimedSpeechWord[] = [];
  const flush = () => {
    if (!group.length) return;
    phrases.push({
      i: phrases.length,
      text: group.map((w) => w.text.trim()).join(" "),
      start: group[0]!.start,
      end: group.reduce((m, w) => Math.max(m, w.end), group[0]!.end),
      words: [group[0]!.i, group.at(-1)!.i],
    });
    group = [];
  };
  for (const w of words.filter(finite)) {
    const prev = group.at(-1);
    if (prev && w.start - prev.end > pause) flush();
    group.push(w);
    if (endsSentence(w.text)) flush();
  }
  flush();
  return phrases;
}

export interface CaptionOptions {
  /** Most words on screen at once (default 3). */
  maxWords?: number;
  /** Most characters in a chunk, spaces included (default 18). A single longer word gets a chunk of its own. */
  maxChars?: number;
  /** A silence longer than this between two words starts a new chunk (default 220 ms). */
  breakOnPauseMs?: number;
  /** Shortest time a chunk stays on screen when the next one leaves room (default 0.35 s). */
  minDuration?: number;
  /** A chunk is closed before a word that would make its spoken span longer than this (default 1.6 s). */
  maxDuration?: number;
  /** Word indices (SpeechWord.i) to emphasise, for example from emphasisWords in @layerstage/edits. */
  emphasis?: readonly number[];
}

export interface CaptionChunk {
  i: number;
  text: string;
  start: number;
  end: number;
  /** First and last word index (SpeechWord.i). */
  words: [number, number];
  /** Emphasised word indices in this chunk. */
  emphasis: number[];
}

/** A word after which a caption chunk ends: . ! ? : , ; or …, optionally followed by closing quotes or brackets. */
const CAPTION_BREAK = /[.!?:,;…]["'”’)\]]*$/;
/** Gap to the next chunk that the current one bridges by staying on screen. */
const BRIDGE = 0.25;
/** Time a chunk stays after its last word when it does not bridge to the next. */
const TAIL = 0.15;

/**
 * Groups timed words into caption chunks. A chunk starts at its first word.
 * It ends at the next chunk's start when the gap is under 0.25 s, else 0.15 s
 * after its last word, never after the next chunk starts. Chunks never overlap.
 */
export function groupCaptions(words: readonly TimedSpeechWord[], opts: CaptionOptions = {}): CaptionChunk[] {
  const maxWords = Math.max(1, Math.round(opts.maxWords ?? 3));
  const maxChars = Math.max(1, opts.maxChars ?? 18);
  const pause = Math.max(0, opts.breakOnPauseMs ?? 220) / 1000;
  const minDuration = Math.max(0, opts.minDuration ?? 0.35);
  const maxDuration = Math.max(0.05, opts.maxDuration ?? 1.6);
  const emphasis = new Set(opts.emphasis ?? []);
  const clean = words.filter(finite).map((w) => ({ ...w, text: w.text.trim(), end: Math.max(w.start, w.end) }));

  const groups: (typeof clean)[] = [];
  let current: typeof clean = [];
  for (const w of clean) {
    const prev = current.at(-1);
    if (prev) {
      const chars = current.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
      if (current.length >= maxWords || chars > maxChars || w.start - prev.end > pause || w.end - current[0]!.start > maxDuration) {
        groups.push(current);
        current = [];
      }
    }
    current.push(w);
    if (CAPTION_BREAK.test(w.text)) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);

  const out: CaptionChunk[] = [];
  groups.forEach((g, k) => {
    const start = r3(Math.max(g[0]!.start, out.at(-1)?.end ?? -Infinity));
    const spoken = g.reduce((m, w) => Math.max(m, w.end), g[0]!.end);
    const next = groups[k + 1]?.[0]!.start;
    let end = next !== undefined && next - spoken < BRIDGE ? next : spoken + TAIL;
    if (end - start < minDuration) end = start + minDuration;
    if (next !== undefined) end = Math.min(end, next);
    end = r3(end);
    if (end <= start) end = r3(start + 0.01);
    const ids = new Set(g.map((w) => w.i));
    out.push({
      i: out.length,
      text: g.map((w) => w.text).join(" "),
      start,
      end,
      words: [g[0]!.i, g.at(-1)!.i],
      emphasis: [...emphasis].filter((i) => ids.has(i)).sort((a, b) => a - b),
    });
  });
  return out;
}

/** The word being spoken at `t` seconds (start <= t < end), or undefined in a pause. Words are expected in time order. */
export function wordAt(timeline: Pick<SpeechTimeline, "words">, t: number): SpeechWord | undefined {
  const words = timeline.words;
  let lo = 0;
  let hi = words.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid]!.start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const w = words[found];
  return w && t < Math.max(w.end, w.start + 0.001) ? w : undefined;
}
