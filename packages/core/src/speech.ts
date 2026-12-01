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
  /** Most words on screen at once (default 3). To keep a phrase together a chunk may take one word more; with 1, every word is its own chunk. */
  maxWords?: number;
  /**
   * Most characters in a chunk, spaces included (default 18). To keep a phrase
   * together a chunk may go up to 4 over, or up to 6 over when it also takes
   * the extra word; never more. A single longer word gets a chunk of its own.
   */
  maxChars?: number;
  /** A silence of at least this long between two words is a preferred break, and the word after it may stand alone (default 220 ms). */
  breakOnPauseMs?: number;
  /** Prefer groups that can stay on screen this long, then extend the display when the next one leaves room (default 0.35 s). */
  minDuration?: number;
  /** Longest spoken span of a chunk, first word's start to last word's end (default 1.6 s). A single longer word still gets a chunk. */
  maxDuration?: number;
  /** Word indices (SpeechWord.i) to emphasise, for example from emphasisWords in @layerstage/edits. An emphasised word may stand alone. */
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

/** A word after which a caption chunk prefers to break: . ! ? : , ; or …, optionally followed by closing quotes or brackets. */
const CAPTION_BREAK = /[.!?:,;…]["'”’)\]]*$/;
/** Words a caption chunk does not end on, because the phrase continues past them. */
const CAPTION_FUNCTION_WORDS: ReadonlySet<string> = new Set([
  "a", "an", "the", "to", "of", "for", "by", "in", "on", "at", "with", "from", "into", "and", "or", "but", "that", "which",
  "any", "every", "my", "your", "our", "its", "is", "are", "was", "were", "be", "can", "will", "just", "so", "very", "not", "no",
  "this", "these", "those",
  "as", "than", "while", "because", "if", "when", "unless", "although", "until", "whether", "who", "whose",
  "has", "have", "had", "been", "being", "could", "would", "should", "must", "may", "might", "do", "does", "did",
  "really", "seriously", "highly", "fully", "quite", "even", "only", "more", "less", "most", "least",
]);
/** Number words that may make a chunk of their own before a colon or comma, as in "One:". */
const NUMBER_WORD = /^(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)$/;
/** Gap to the next chunk that the current one bridges by staying on screen, seconds. */
const BRIDGE = 0.6;
/** Time a chunk stays after its last word when it does not bridge to the next. */
const TAIL = 0.15;
/**
 * Costs of a caption split; the split with the lowest total wins. Each chunk
 * also adds (characters / maxChars)², so of two splits into the same number
 * of chunks the more even one wins.
 */
const SPLIT_COST = {
  /** A chunk that ends on a function word without punctuation, before the last word. */
  functionWordEnd: 1000,
  /** Avoid breaking immediately after a short article-led phrase when the next content word fits. */
  articleContinuation: 4,
  /** A single-word chunk whose word is not emphasised, does not follow a pause and is not a number marker like "One:". */
  orphan: 100,
  /** A chunk displayed for less than minDuration before the next spoken word. */
  shortDisplay: 80,
  /** Each punctuation mark or pause inside a chunk. */
  spannedBreak: 30,
  /** Each chunk: fewer chunks stay on screen longer. */
  chunk: 10,
  /** A chunk over maxWords or maxChars. Less than a chunk, so a phrase that fits a stretched chunk is not split further. */
  stretch: 6,
} as const;

/** The word in lower case, without the punctuation and quotes around it. */
const bareWord = (text: string) => text.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
/** A function word that leaves its phrase open: a chunk should not end on it. */
const opensPhrase = (text: string) => !CAPTION_BREAK.test(text) && CAPTION_FUNCTION_WORDS.has(bareWord(text));
/** A list marker such as "One:" or "Two,". */
const numberMarker = (text: string) => /[:,]["'”’)\]]*$/.test(text) && NUMBER_WORD.test(bareWord(text));

interface CaptionLimits {
  maxWords: number;
  maxChars: number;
  pauseMs: number;
  maxDuration: number;
  minDuration: number;
  emphasis: ReadonlySet<number>;
}

/**
 * Where the caption chunks of `ws` begin and end, as [first, last] positions in
 * `ws`: the split with the lowest SPLIT_COST, found by a dynamic program over
 * the gaps between words. A chunk of two or more words never spans a sentence
 * end (. ! ? …), and never holds more than maxWords + 1 words, maxChars + 4
 * characters (maxChars + 6 with maxWords + 1 words) or a spoken span over
 * maxDuration. A single word always fits, so a split always exists.
 */
function splitCaptions(ws: readonly TimedSpeechWord[], o: CaptionLimits): [number, number][] {
  const n = ws.length;
  // One word per chunk was asked for: the phrase rules do not apply.
  if (o.maxWords === 1) return ws.map((_, k): [number, number] => [k, k]);
  // A pause before each word, in whole milliseconds; the first word counts as following one.
  const paused = ws.map((w, k) => {
    const gap = k === 0 ? Infinity : Math.round((w.start - ws[k - 1]!.end) * 1000);
    return gap > 0 && gap >= o.pauseMs;
  });
  const best: number[] = [0, ...ws.map(() => Infinity)];
  const first: number[] = ws.map(() => 0);
  for (let j = 0; j < n; j++) {
    // Chunks ws[i..j] for i from j down; best[i] is the cheapest split of the words before i.
    let chars = -1;
    let spoken = -Infinity;
    let spanned = 0;
    for (let i = j; i >= 0 && j - i <= o.maxWords; i--) {
      const w = ws[i]!;
      if (i < j) {
        if (endsSentence(w.text)) break;
        if (CAPTION_BREAK.test(w.text) && !ABBREVIATION.test(w.text)) spanned++;
        if (paused[i + 1]) spanned++;
      }
      chars += w.text.length + 1;
      spoken = Math.max(spoken, w.end);
      const count = j - i + 1;
      if (count > 1 && (chars > o.maxChars + (count > o.maxWords ? 6 : 4) || spoken - w.start > o.maxDuration + 1e-9)) continue;
      const orphan = count === 1 && !paused[i] && !o.emphasis.has(w.i) && !numberMarker(w.text);
      const available = ws[j + 1] ? Math.max(0, ws[j + 1]!.start - w.start) : Infinity;
      const intentionalWord = count === 1 && (o.emphasis.has(w.i) || numberMarker(w.text));
      const shortfall = !intentionalWord && o.minDuration > 0 ? Math.max(0, 1 - available / o.minDuration) : 0;
      const articleContinuation = j > i && j < n - 1 && !CAPTION_BREAK.test(ws[j]!.text) && !paused[j + 1] && /^(a|an|the)$/.test(bareWord(ws[j - 1]!.text)) && !opensPhrase(ws[j + 1]!.text);
      const cost =
        best[i]! +
        SPLIT_COST.chunk +
        (count > o.maxWords || chars > o.maxChars ? SPLIT_COST.stretch : 0) +
        spanned * SPLIT_COST.spannedBreak +
        (orphan ? SPLIT_COST.orphan : 0) +
        shortfall * SPLIT_COST.shortDisplay +
        (j < n - 1 && opensPhrase(ws[j]!.text) ? SPLIT_COST.functionWordEnd : 0) +
        (articleContinuation ? SPLIT_COST.articleContinuation : 0) +
        (chars / o.maxChars) ** 2;
      if (cost < best[j + 1]!) {
        best[j + 1] = cost;
        first[j] = i;
      }
    }
  }
  const spans: [number, number][] = [];
  for (let j = n - 1; j >= 0; j = first[j]! - 1) spans.push([first[j]!, j]);
  return spans.reverse();
}

/**
 * Groups timed words into caption chunks, choosing all breaks together
 * (splitCaptions):
 *   - a chunk does not end on a function word ("the", "for", "any" ...)
 *     unless the word carries punctuation or is the last one;
 *   - it always breaks at a sentence end, and at other punctuation and at
 *     pauses of breakOnPauseMs or more where it can;
 *   - a single-word chunk is avoided unless its word is emphasised, follows a
 *     pause, or is a number word with a colon or comma ("One:");
 *   - to keep a phrase together a chunk may take one word or a few characters
 *     more than maxWords and maxChars;
 *   - groups that would disappear before minDuration are avoided when a
 *     longer phrase fits; otherwise fewer and more even chunks win.
 * A chunk starts at its first word. It ends at the next chunk's start when the
 * gap is under 0.6 s, else 0.15 s after its last word; it stays at least
 * minDuration when there is room and never runs past the next chunk's start.
 */
export function groupCaptions(words: readonly TimedSpeechWord[], opts: CaptionOptions = {}): CaptionChunk[] {
  const maxWords = Math.max(1, Math.round(opts.maxWords ?? 3));
  const maxChars = Math.max(1, opts.maxChars ?? 18);
  const pauseMs = Math.max(0, opts.breakOnPauseMs ?? 220);
  const minDuration = Math.max(0, opts.minDuration ?? 0.35);
  const maxDuration = Math.max(0.05, opts.maxDuration ?? 1.6);
  const emphasis = new Set(opts.emphasis ?? []);
  const clean = words.filter(finite).map((w) => ({ ...w, text: w.text.trim(), end: Math.max(w.start, w.end) }));
  const groups = splitCaptions(clean, { maxWords, maxChars, pauseMs, maxDuration, minDuration, emphasis }).map(([a, b]) => clean.slice(a, b + 1));

  const out: CaptionChunk[] = [];
  groups.forEach((g, k) => {
    const start = r3(Math.max(g[0]!.start, out.at(-1)?.end ?? -Infinity));
    const spoken = g.reduce((m, w) => Math.max(m, w.end), g[0]!.end);
    const next = groups[k + 1]?.[0]!.start;
    // The gap is compared in whole milliseconds, so 1.9 - 1.3 counts as 0.6 s.
    let end = next !== undefined && r3(next - spoken) < BRIDGE ? next : spoken + TAIL;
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
