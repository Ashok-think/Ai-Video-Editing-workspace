/**
 * What is said, as events an edit can use: mentions of the things a video is
 * about (from the person's lexicon), words worth emphasising in captions, and
 * moments to cut on (phrase starts, mentions, numbers, sentence ends, pauses).
 *
 * Works on the words of a speech timeline (layerstage.speech). Matching
 * ignores case, accents and punctuation; spelled numbers zero to twenty match
 * their digits ("three steps" = "3 steps"). Pure: no I/O.
 */
// Source path until @layerstage/core exports speech.ts from its index.
import type { SpeechPhrase, TimedSpeechWord } from "../../core/src/speech.ts";

export type LexiconKind = "entity" | "number" | "action" | "concept";

export interface LexiconEntry {
  id: string;
  kind: LexiconKind;
  /** Ways it is said: "background", "the backdrop", "40 percent". */
  phrases: string[];
}

export interface Mention {
  /** LexiconEntry id. */
  id: string;
  kind: LexiconKind;
  /** The words as spoken, without leading and trailing punctuation. */
  text: string;
  start: number;
  end: number;
  /** First and last word index (SpeechWord.i). */
  words: [number, number];
}

export type SpeechEventKind = "phrase-start" | "mention" | "number" | "sentence-end" | "pause";

export interface SpeechEvent {
  /** Seconds from the start of the audio. */
  t: number;
  kind: SpeechEventKind;
  /** What is said there: the mention, the number, the first words of the phrase. */
  ref?: string;
  /** 0 to 1. */
  strength: number;
  /** For mentions and numbers from the lexicon. */
  mention?: { id: string; kind: LexiconKind };
}

const SPELLED = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const ORDINAL = ["zeroth", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
const suffix = (n: number) => (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

/** Spelled numbers become digits, ordinals become 1st, 2nd, ...; everything else stays. */
function canonical(token: string): string {
  const n = SPELLED.indexOf(token);
  if (n >= 0) return String(n);
  const o = ORDINAL.indexOf(token);
  if (o >= 0) return `${o}${suffix(o)}`;
  return token;
}

/** Lower-case tokens without accents or punctuation. "1,000" stays one token, "40%" is "40 percent", "AI-powered" is two tokens. */
function tokenize(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/(\d)[,_](?=\d{3}\b)/g, "$1")
    .replace(/(\d)\.(?=\d)/g, "$1p")
    .replace(/%/g, " percent ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(canonical);
}

/** Equal, or the same word with a plural s / es ("background" and "backgrounds"). */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && (long === `${short}s` || long === `${short}es`);
}

const trimPunctuation = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, "");
const spoken = (words: readonly TimedSpeechWord[], a: number, b: number) => trimPunctuation(words.slice(a, b + 1).map((w) => w.text.trim()).join(" "));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Finds where lexicon phrases are said. Multi-word phrases match consecutive
 * words. When matches overlap, the longest phrase wins, then the earlier one,
 * then the entry listed first. No word belongs to two mentions.
 */
export function findMentions(words: readonly TimedSpeechWord[], lexicon: readonly LexiconEntry[]): Mention[] {
  // Every token remembers the position of its word in `words`.
  const flat: { tok: string; pos: number }[] = [];
  words.forEach((w, pos) => {
    for (const tok of tokenize(w.text)) flat.push({ tok, pos });
  });
  const found: { entry: number; size: number; a: number; b: number }[] = [];
  lexicon.forEach((entry, e) => {
    for (const phrase of entry.phrases) {
      const want = tokenize(phrase);
      if (!want.length) continue;
      for (let s = 0; s + want.length <= flat.length; s++) {
        // A phrase starts at the first token of a word, so "ai" does not match inside "openai".
        if (s > 0 && flat[s - 1]!.pos === flat[s]!.pos) continue;
        if (!want.every((tok, k) => same(tok, flat[s + k]!.tok))) continue;
        found.push({ entry: e, size: want.length, a: flat[s]!.pos, b: flat[s + want.length - 1]!.pos });
      }
    }
  });
  found.sort((x, y) => y.size - x.size || x.a - y.a || x.entry - y.entry);
  const taken = new Set<number>();
  const out: Mention[] = [];
  for (const f of found) {
    let free = true;
    for (let p = f.a; p <= f.b; p++) if (taken.has(p)) free = false;
    if (!free) continue;
    for (let p = f.a; p <= f.b; p++) taken.add(p);
    const entry = lexicon[f.entry]!;
    const first = words[f.a]!;
    const last = words[f.b]!;
    out.push({ id: entry.id, kind: entry.kind, text: spoken(words, f.a, f.b), start: first.start, end: Math.max(last.end, first.end), words: [first.i, last.i] });
  }
  return out.sort((x, y) => x.start - y.start || x.words[0] - y.words[0]);
}

/** Words that are also ordinary words ("no one", "at first", "a second") count as numbers only as list markers: "One:", "First,". */
const MARKER_ONLY = new Set(["1", "1st", "2nd"]);

/** True for a number or ordinal: "3", "40%", "1,000", "three", "Two:", "3rd", "twentieth". */
function isNumberWord(text: string): boolean {
  const raw = text.trim();
  const toks = tokenize(raw);
  if (toks.length !== 1 && !(toks.length === 2 && toks[1] === "percent")) return false;
  const tok = toks[0]!;
  if (!/^\d/.test(tok)) return false;
  // Spelled one, first and second only as list markers; digits always.
  if (MARKER_ONLY.has(tok) && !/\d/.test(raw)) return /[:,.)]$/.test(raw);
  return true;
}

/** Short function words that are not worth emphasising on their own. */
const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "but", "so", "of", "to", "in", "on", "at", "for", "with", "it", "its", "is", "are", "was", "be", "i", "we", "you", "this", "that", "um", "uh", "er", "like", "well", "now", "then", "just"]);

/**
 * Word indices (SpeechWord.i) to emphasise in captions. Heuristics:
 * - numbers and ordinals, including list markers like "One:" (numbers are
 *   what viewers remember and look for);
 * - every word of a lexicon mention (the things the video is about);
 * - the first word after a pause longer than `pause` seconds (0.3): speakers
 *   stress what follows a breath. When that word is a function word ("so",
 *   "the"), the next word of the same breath group is taken instead.
 */
export function emphasisWords(words: readonly TimedSpeechWord[], mentions: readonly Pick<Mention, "words">[], opts: { pause?: number } = {}): number[] {
  const pause = opts.pause ?? 0.3;
  const present = new Set(words.map((w) => w.i));
  const out = new Set<number>();
  for (const w of words) if (isNumberWord(w.text)) out.add(w.i);
  for (const m of mentions) for (let i = m.words[0]; i <= m.words[1]; i++) if (present.has(i)) out.add(i);
  for (let k = 1; k < words.length; k++) {
    if (words[k]!.start - words[k - 1]!.end <= pause) continue;
    const w = words[k]!;
    const content = (x: TimedSpeechWord) => !FUNCTION_WORDS.has(tokenize(x.text).join(" "));
    if (content(w)) out.add(w.i);
    else {
      const next = words[k + 1];
      if (next && next.start - w.end <= pause && content(next)) out.add(next.i);
    }
  }
  return [...out].sort((a, b) => a - b);
}

const KIND_ORDER: Record<SpeechEventKind, number> = { mention: 0, number: 1, "phrase-start": 2, "sentence-end": 3, pause: 4 };
const MENTION_STRENGTH: Record<LexiconKind, number> = { entity: 0.9, concept: 0.85, number: 0.85, action: 0.8 };
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;

/**
 * Moments in the speech to cut or place a sound on, sorted by time:
 * - phrase-start at each phrase (0.7 when it starts a sentence, else 0.55);
 * - mention at each lexicon mention (entity 0.9, concept 0.85, action 0.8),
 *   a "number" event for number mentions and for other spoken numbers (0.75);
 * - sentence-end where a phrase ends with . ! ? (0.45);
 * - pause where the silence between two words is over `pause` seconds (0.3),
 *   at the end of the word before it, stronger the longer it is (0.3 to 0.8).
 */
export function speechEvents(words: readonly TimedSpeechWord[], phrases: readonly SpeechPhrase[], mentions: readonly Mention[], opts: { pause?: number } = {}): SpeechEvent[] {
  const pause = opts.pause ?? 0.3;
  const events: SpeechEvent[] = [];
  phrases.forEach((p, k) => {
    const opensSentence = k === 0 || SENTENCE_END.test(phrases[k - 1]!.text);
    events.push({ t: r3(p.start), kind: "phrase-start", ref: trimPunctuation(p.text.split(/\s+/).slice(0, 4).join(" ")), strength: opensSentence ? 0.7 : 0.55 });
    if (SENTENCE_END.test(p.text)) events.push({ t: r3(p.end), kind: "sentence-end", ref: trimPunctuation(p.text.split(/\s+/).at(-1) ?? ""), strength: 0.45 });
  });
  const inNumberMention = new Set<number>();
  for (const m of mentions) {
    events.push({ t: r3(m.start), kind: m.kind === "number" ? "number" : "mention", ref: m.text, strength: MENTION_STRENGTH[m.kind], mention: { id: m.id, kind: m.kind } });
    if (m.kind === "number") for (let i = m.words[0]; i <= m.words[1]; i++) inNumberMention.add(i);
  }
  for (const w of words) if (isNumberWord(w.text) && !inNumberMention.has(w.i)) events.push({ t: r3(w.start), kind: "number", ref: trimPunctuation(w.text.trim()), strength: 0.75 });
  for (let k = 1; k < words.length; k++) {
    const gap = words[k]!.start - words[k - 1]!.end;
    if (gap > pause) events.push({ t: r3(words[k - 1]!.end), kind: "pause", ref: `${gap.toFixed(2)} s pause`, strength: r2(Math.min(0.8, 0.3 + 0.4 * gap)) });
  }
  return events.sort((a, b) => a.t - b.t || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.ref ?? "").localeCompare(b.ref ?? ""));
}
