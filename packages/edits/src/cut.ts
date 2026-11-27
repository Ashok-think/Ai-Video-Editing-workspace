/**
 * Talking-head cuts from a speech timeline, as an editor makes them: fillers,
 * retakes, false starts and long pauses, each with a reason and a confidence.
 * Pure: no I/O. Times are seconds of the speech audio.
 *
 *   findCuts(words, voiced?, opts)  what to cut and what to keep
 *   mapTime(keep)                   source time to edited time and back
 *   remapWords(words, keep)         word times after the cut, so captions follow the edit
 *
 * Rules:
 * - Fillers: um, uh, erm and hmm always; "you know", "I mean", "sort of" and
 *   "kind of" when set off by punctuation or a pause ("this kind of edit" is
 *   not one). "like", "basically", "actually" and a sentence-initial "so" only
 *   by context and with low confidence, so they are listed but not cut at the
 *   default minConfidence.
 * - Retakes: a phrase of 3 or more words said again within 10 s, where the
 *   first take is abandoned (it stops within 3 words, without finishing a
 *   sentence). The first take is cut, from the start of its phrase.
 * - False starts: a cut-off word ("fir-", or a prefix of the word after the
 *   restart) with the words it restarts, and a word or two said twice in a row.
 * - Voiced sound between two words with no word on it is a probable filler
 *   (Whisper often leaves "um" out of the text), with lower confidence.
 * - Pauses longer than maxPause (0.45 s) are shortened to keepPause (0.18 s),
 *   never removed. The silence left around a removed word counts as a pause.
 * - Padding: 40 ms is kept before a word and 60 ms after it. A cut never
 *   starts or ends inside a kept word.
 */
import type { TimedSpeechWord } from "@layerstage/core";

export type CutKind = "filler" | "retake" | "false-start" | "pause";
export const CUT_KINDS: readonly CutKind[] = ["filler", "retake", "false-start", "pause"];

export interface SpeechCut {
  /** Seconds of the audio; the span [start, end] is removed. */
  start: number;
  end: number;
  kind: CutKind;
  /** The words removed, when the cut removes words. */
  text?: string;
  reason: string;
  /** 0 to 1. */
  confidence: number;
  /** Counted in keep and saved_seconds: confidence at least minConfidence and the kind enabled. */
  applied: boolean;
  /** First and last word index (SpeechWord.i) removed. */
  words?: [number, number];
}

export interface CutPlan {
  /** Every cut found, in time order, applied or not. */
  cuts: SpeechCut[];
  /** What stays, [start, end] seconds, in order. */
  keep: [number, number][];
  /** Seconds removed by the applied cuts. */
  saved_seconds: number;
  /** Seconds of audio the plan covers. */
  duration: number;
  /** Length after the applied cuts. */
  edited_seconds: number;
}

export interface CutOptions {
  /** Length of the audio in seconds. Default: the last word's end plus keepPause. */
  duration?: number;
  /** Pauses longer than this are shortened (default 0.45 s). */
  maxPause?: number;
  /** What a shortened pause keeps (default 0.18 s). */
  keepPause?: number;
  /** Kept before a word (default 0.04 s). */
  padBefore?: number;
  /** Kept after a word (default 0.06 s). */
  padAfter?: number;
  /** Cuts below this confidence are listed but not applied (default 0.5). */
  minConfidence?: number;
  /** A retake repeats a phrase within this many seconds (default 10). */
  retakeWindow?: number;
  /** Shortest repeated phrase that makes a retake (default 3 words). */
  minRetakeWords?: number;
  /** Kinds to apply (default all). Other kinds are still listed. */
  kinds?: readonly CutKind[];
  /** Words never cut as fillers, for example ["like"] in a video about likes. */
  keepWords?: readonly string[];
}

type Word = TimedSpeechWord & { confidence?: number };

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Lower case, curly apostrophes made straight, punctuation around the word removed. */
function norm(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^\p{L}\p{N}']+/u, "")
    .replace(/[^\p{L}\p{N}']+$/u, "");
}

/** um, umm, uhm, uh, uhh, erm, hmm, hm, mm (not mhm or uh-huh, which mean yes). */
const HESITATION = /^(u+h*m+|u+h+|e+r+m+|h+m+|m{2,})$/;
const WEAK_HESITATION: Record<string, number> = { er: 0.75, ah: 0.5, eh: 0.5 };
/** Punctuation after a word that ends a phrase. */
const BREAK_AFTER = /([.!?…,;:]|[-–—])["'”’)\]]*$/;
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;
/** A finished sentence: one full stop, ! or ?, not an ellipsis. */
const FINISHED = /(^|[^.])[.!?]["'”’)\]]*$/;
const TRAILING_OFF = /(\.\.\.|…|[-–—])["'”’)\]]*$/;
/** Words that open a sentence without adding meaning; a retake's first take may start with them. */
const DISCOURSE = new Set(["so", "and", "but", "okay", "ok", "well", "now", "alright", "right", "then", "like", "yeah", "yes", "oh", "um", "uh", "erm", "hmm"]);
/** Words said twice on purpose. */
const DOUBLES = new Set(["that", "had", "is", "very", "really", "so", "no", "yes", "yeah", "bye", "ha", "hey", "ok", "okay", "well", "now", "go", "again", "more", "many", "much"]);
const DETERMINERS = new Set(["this", "that", "these", "those", "what", "which", "a", "an", "the", "any", "some", "every", "no", "one", "all", "same", "different", "other", "another", "my", "your", "our", "their", "his", "her", "its", "each", "many", "what's", "whatever", "right", "wrong", "new", "first", "last"]);
const LIKE_HEADS = new Set(["i", "you", "we", "they", "he", "she", "it", "would", "i'd", "you'd", "we'd", "they'd", "looks", "look", "looked", "looking", "feel", "feels", "felt", "seem", "seems", "seemed", "sound", "sounds", "sounded", "just", "something", "anything", "nothing", "more", "much", "things", "stuff", "exactly", "is", "was", "be", "are", "were", "it's", "don't", "didn't", "doesn't", "really", "not"]);
const YOU_KNOW_HEADS = new Set(["as", "do", "did", "don't", "dont", "didn't", "does", "doesn't", "if", "would", "will", "what", "how", "who", "where", "when", "why", "that", "you", "cause", "because", "to", "i", "we", "they", "let", "let's", "lets"]);
const I_MEAN_HEADS = new Set(["what", "which", "that", "do", "did", "don't", "dont", "didn't", "if", "you", "i", "really"]);
const OBJECT_START = new Set(["it", "that", "this", "what", "how", "why", "who", "where", "when", "the", "a", "an", "to", "him", "her", "them", "me", "us", "about", "nothing", "everything", "something", "anything", "business", "well"]);
const SO_PHRASES = new Set(["much", "many", "far", "long", "few", "little", "that", "as", "called", "what", "good", "bad", "cool", "great", "sorry"]);

interface Removal {
  /** Word positions (in time order), inclusive. */
  from: number;
  to: number;
  kind: CutKind;
  confidence: number;
  reason: string;
}

/** Voiced sound with no word on it, between two word positions (`after` = -1 before the first word). */
interface Sound {
  start: number;
  end: number;
  after: number;
  /** A probable filler (removed) or other sound (kept). */
  filler: boolean;
  confidence: number;
  reason: string;
}

interface Token {
  start: number;
  end: number;
  /** Word position, or undefined for a sound. */
  pos?: number;
  sound?: Sound;
}

const PRIORITY: Record<CutKind, number> = { retake: 3, "false-start": 2, filler: 1, pause: 0 };

/** Longest stretch a word's start or end moves to reach the sound around it. */
const MAX_FIT = 0.4;

/**
 * Transcribers place word edges loosely (Whisper often starts a word after a
 * pause too early and ends a sentence's last word too soon). With the voiced
 * regions, a word edge in silence moves in to where its sound starts or stops,
 * and an edge inside voicing that runs on (but not into the next word) moves
 * out to the end of that sound, by at most 0.4 s. Words are changed in place.
 */
function fitToSound(words: { start: number; end: number }[], regions: [number, number][]): void {
  /** The region containing t, if any. */
  const at = (t: number) => {
    let lo = 0;
    let hi = regions.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      const [a, b] = regions[m]!;
      if (t < a) hi = m - 1;
      else if (t > b) lo = m + 1;
      else return regions[m];
    }
    return undefined;
  };
  const orig = words.map((w) => [w.start, w.end] as const);
  orig.forEach(([s, e], p) => {
    const over = regions.filter(([a, b]) => b > s && a < e);
    if (!over.length) return;
    const prevEnd = p > 0 ? orig[p - 1]![1] : -Infinity;
    const nextStart = p + 1 < orig.length ? orig[p + 1]![0] : Infinity;
    let start = s;
    let end = e;
    const rs = at(s);
    if (!rs) start = Math.min(e, Math.max(s, over[0]![0]), s + MAX_FIT);
    else if (rs[0] >= prevEnd) start = Math.max(rs[0], s - MAX_FIT);
    const re = at(e);
    if (!re) end = Math.max(s, Math.min(e, over.at(-1)![1]), e - MAX_FIT);
    else if (re[1] <= nextStart) end = Math.min(re[1], e + MAX_FIT);
    if (end > start) {
      words[p]!.start = start;
      words[p]!.end = end;
    }
  });
}

/** What to cut from a talking-head recording and what to keep. See the module comment for the rules. */
export function findCuts(wordsIn: readonly Word[], voiced?: readonly (readonly [number, number])[] | null, opts: CutOptions = {}): CutPlan {
  const maxPause = opts.maxPause ?? 0.45;
  const keepPause = Math.min(opts.keepPause ?? 0.18, maxPause);
  const padBefore = Math.max(0, opts.padBefore ?? 0.04);
  const padAfter = Math.max(0, opts.padAfter ?? 0.06);
  const minConfidence = opts.minConfidence ?? 0.5;
  const kinds = new Set(opts.kinds ?? CUT_KINDS);
  const keepWords = new Set((opts.keepWords ?? []).map(norm));

  const words = wordsIn
    .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.text.trim() !== "")
    .map((w) => ({ ...w, end: Math.max(w.start, w.end) }))
    .sort((a, b) => a.start - b.start || a.i - b.i);
  const n = words.length;
  const regions = normalizeRanges(voiced ?? []);
  if (regions.length) fitToSound(words, regions);
  const lastEnd = words.reduce((m, w) => Math.max(m, w.end), 0);
  const duration = r3(Math.max(opts.duration ?? lastEnd + keepPause, lastEnd));
  if (!n) return { cuts: [], keep: duration > 0 ? [[0, duration]] : [], saved_seconds: 0, duration, edited_seconds: duration };

  const toks = words.map((w) => norm(w.text));
  const gapAfter = (p: number) => (p + 1 < n ? words[p + 1]!.start - words[p]!.end : Infinity);
  /** Words p and p + 1 belong to the same phrase: no punctuation break and no pause between them. */
  const samePhrase = (p: number) => p >= 0 && p + 1 < n && !BREAK_AFTER.test(words[p]!.text.trim()) && gapAfter(p) <= 0.35;
  const delimitedBefore = (p: number) => p === 0 || BREAK_AFTER.test(words[p - 1]!.text.trim()) || words[p]!.start - words[p - 1]!.end > 0.25;
  const delimitedAfter = (p: number) => p === n - 1 || BREAK_AFTER.test(words[p]!.text.trim()) || gapAfter(p) > 0.25;
  const sentenceStart = (p: number) => p === 0 || SENTENCE_END.test(words[p - 1]!.text.trim()) || words[p]!.start - words[p - 1]!.end > 0.35;
  const quote = (a: number, b: number) => words.slice(a, b + 1).map((w) => w.text.trim()).join(" ");

  const removals: Removal[] = [];
  const add = (from: number, to: number, kind: CutKind, confidence: number, reason: string) => removals.push({ from, to, kind, confidence: Math.round(clamp01(confidence) * 100) / 100, reason });

  // ---- fillers
  for (let p = 0; p < n; p++) {
    const t = toks[p]!;
    if (!t || keepWords.has(t)) continue;
    const next = toks[p + 1];
    // The word before, when nothing (punctuation, a pause) separates it from this one.
    const prev = p > 0 && !delimitedBefore(p) ? toks[p - 1] : undefined;
    if (HESITATION.test(t)) add(p, p, "filler", 0.95, `filler "${words[p]!.text.trim()}"`);
    else if (WEAK_HESITATION[t] !== undefined) add(p, p, "filler", WEAK_HESITATION[t]!, `filler "${words[p]!.text.trim()}" (may be an exclamation)`);
    else if ((t === "you" && next === "know") || (t === "i" && next === "mean")) {
      const phrase = `${t === "i" ? "I" : "you"} ${next}`;
      if (keepWords.has(next!) || (prev && (t === "you" ? YOU_KNOW_HEADS : I_MEAN_HEADS).has(prev))) continue;
      const before = delimitedBefore(p);
      const after = delimitedAfter(p + 1);
      if (!after && OBJECT_START.has(toks[p + 2] ?? "")) continue;
      const c = before && after ? 0.7 : after ? 0.55 : before ? 0.45 : 0;
      if (c) add(p, p + 1, "filler", c, `filler "${phrase}"${before && after ? " set off by pauses or commas" : ""}`);
    } else if ((t === "sort" || t === "kind") && next === "of") {
      if (prev && (DETERMINERS.has(prev) || prev === "of")) continue;
      const before = delimitedBefore(p);
      const after = delimitedAfter(p + 1);
      add(p, p + 1, "filler", before && after ? 0.6 : before || after ? 0.5 : 0.42, `hedge "${t} of"${before || after ? "" : " (mid-sentence: check the meaning)"}`);
    } else if (t === "like") {
      if (prev && LIKE_HEADS.has(prev)) continue;
      const before = delimitedBefore(p);
      const after = delimitedAfter(p);
      if (before || after) add(p, p, "filler", before && after ? 0.45 : 0.35, `"like" used as a filler (by context, low confidence)`);
    } else if (t === "basically" || t === "actually" || t === "literally") {
      const before = delimitedBefore(p);
      const after = delimitedAfter(p);
      if (before || after) add(p, p, "filler", before && after ? 0.4 : 0.35, `"${t}" used as a filler (by context, low confidence)`);
    } else if (t === "so" && sentenceStart(p) && next && !SO_PHRASES.has(next) && !SENTENCE_END.test(words[p]!.text.trim())) {
      add(p, p, "filler", BREAK_AFTER.test(words[p]!.text.trim()) ? 0.35 : 0.3, `sentence-initial "so" (low confidence)`);
    }
  }

  // ---- false starts: a cut-off word and the words it restarts; a word or two said twice
  for (let p = 0; p < n; p++) {
    const t = toks[p]!;
    if (!t || HESITATION.test(t)) continue;
    const raw = words[p]!.text.trim();
    const cutOff = /[-–—]$/.test(raw.replace(/[.,!?…;:"'”’)\]]+$/, "")) && !/^[-–—]+$/.test(raw);
    let m = 0;
    for (let k = 3; k >= 1 && !m; k--) {
      if (p - k < 0 || p + k >= n) continue;
      let same = true;
      for (let q = 0; q < k && same; q++) same = toks[p - k + q] === toks[p + 1 + q] && toks[p - k + q] !== "";
      if (same && !SENTENCE_END.test(words[p - 1]!.text.trim())) m = k;
    }
    const target = toks[p + 1 + m] ?? "";
    const stem = t.replace(/-+$/, "");
    const prefix = stem.length >= 1 && target.length > stem.length && target.startsWith(stem);
    if (cutOff && (m > 0 || prefix)) add(p - m, p, "false-start", prefix ? 0.85 : 0.8, `false start: "${quote(p - m, p)}" cut off and restarted`);
    else if (cutOff) add(p, p, "false-start", 0.65, `cut-off word "${raw}"`);
    else if (m > 0 && prefix && stem.length >= 2) add(p - m, p, "false-start", 0.7, `false start: "${quote(p - m, p)}" restarted as "${quote(p + 1, p + 1 + m)}"`);
    else if (t === toks[p + 1] && !DOUBLES.has(t) && !SENTENCE_END.test(raw) && gapAfter(p) < 1) add(p, p, "false-start", 0.6, `repeated word "${raw}"`);
    else if (p + 3 < n && t === toks[p + 2] && toks[p + 1] && toks[p + 1] === toks[p + 3] && !SENTENCE_END.test(words[p + 1]!.text.trim()) && !(DOUBLES.has(t) && DOUBLES.has(toks[p + 1]!))) {
      add(p, p + 1, "false-start", 0.65, `repeated words "${quote(p, p + 1)}"`);
    }
  }

  // ---- retakes: a phrase of minRetakeWords+ said again within the window, the first take abandoned
  const window = opts.retakeWindow ?? 10;
  const minWords = Math.max(2, opts.minRetakeWords ?? 3);
  const content = toks.map((t, p) => (t && !HESITATION.test(t) ? p : -1)).filter((p) => p >= 0);
  const contentBetween = (a: number, b: number) => content.filter((p) => p > a && p < b).length;
  for (let jj = 1; jj < content.length; jj++) {
    const j = content[jj]!;
    let best: { ii: number; len: number } | undefined;
    for (let ii = 0; ii < jj; ii++) {
      const i = content[ii]!;
      if (words[j]!.start - words[i]!.start > window || toks[i] !== toks[j]) continue;
      // Only the leftmost start of a match counts.
      if (ii > 0 && toks[content[ii - 1]!] === toks[content[jj - 1]!] && words[j]!.start - words[content[ii - 1]!]!.start <= window) continue;
      let len = 0;
      while (ii + len < jj && jj + len < content.length && toks[content[ii + len]!] === toks[content[jj + len]!]) len++;
      if (len >= minWords && (!best || len > best.len)) best = { ii, len };
    }
    if (!best) continue;
    const i = content[best.ii]!;
    const matchEnd = content[best.ii + best.len - 1]!;
    // Where the second take starts: back from j over its own phrase, never into the first take.
    let s2 = j;
    while (s2 - 1 > matchEnd && samePhrase(s2 - 1) && contentBetween(s2 - 2, j) < 4) s2--;
    const tail = contentBetween(matchEnd, s2);
    const lastOfTake1 = words[s2 - 1]!.text.trim();
    const pauseBefore = words[s2]!.start - words[s2 - 1]!.end;
    const marked = pauseBefore >= 0.25 || TRAILING_OFF.test(lastOfTake1);
    // Abandoned: the first take stops within 3 words after the phrase, without finishing a sentence.
    if (tail > 3 || (tail > 0 && (FINISHED.test(lastOfTake1) || !marked))) {
      continue;
    }
    // Where the first take starts: back over discourse words ("so", "and"), or as many words as the second take has before the match.
    const lead2 = contentBetween(s2 - 1, j);
    const allowance = lead2 > 0 ? lead2 + 1 : 0;
    let s1 = i;
    let count = 0;
    // A discourse word may be followed by a comma ("So, today I want...").
    const commaJoin = (p: number) => /,["'”’)\]]*$/.test(words[p]!.text.trim()) && gapAfter(p) <= 0.35;
    while (s1 > 0 && count < 4 && ((samePhrase(s1 - 1) && (count < allowance || DISCOURSE.has(toks[s1 - 1]!))) || (DISCOURSE.has(toks[s1 - 1]!) && commaJoin(s1 - 1)))) {
      s1--;
      if (toks[s1] && !HESITATION.test(toks[s1]!)) count++;
    }
    const after = content[jj + best.len];
    const continues = after !== undefined && samePhrase(content[jj + best.len - 1]!) && after === content[jj + best.len - 1]! + 1;
    let c = 0.75 + (marked ? 0.1 : 0) + (best.len >= 5 ? 0.05 : 0) - (continues ? 0 : 0.2) - (FINISHED.test(lastOfTake1) ? 0.1 : 0) - 0.05 * tail;
    c = Math.max(0.3, Math.min(0.95, c));
    add(s1, s2 - 1, "retake", c, `retake: "${quote(s1, s2 - 1)}" is said again as "${quote(s2, content[jj + best.len - 1]!)}"; the first take is cut`);
    jj += best.len - 1;
  }

  // ---- voiced sound with no word on it
  const sounds: Sound[] = [];
  if (regions.length) {
    const EDGE = 0.08;
    for (let p = -1; p < n; p++) {
      const g0 = p >= 0 ? words[p]!.end : 0;
      const g1 = p + 1 < n ? words[p + 1]!.start : duration;
      if (g1 - g0 < 0.25) continue;
      const w0 = p >= 0 ? g0 + EDGE : g0;
      const w1 = p + 1 < n ? g1 - EDGE : g1;
      const parts = regions.map(([a, b]) => [Math.max(a, w0), Math.min(b, w1)] as [number, number]).filter(([a, b]) => b - a >= 0.03);
      // Parts closer than 0.3 s are one sound.
      const clusters: [number, number, number][] = [];
      for (const [a, b] of parts) {
        const last = clusters.at(-1);
        if (last && a - last[1] < 0.3) {
          last[1] = b;
          last[2] += b - a;
        } else clusters.push([a, b, b - a]);
      }
      for (const [a, b, total] of clusters) {
        if (total < 0.12) continue;
        const touches = (p >= 0 && a - w0 < 0.02) || (p + 1 < n && w1 - b < 0.02);
        if (b - a <= 1.0) {
          sounds.push({ start: r3(Math.max(g0, a - 0.03)), end: r3(Math.min(g1, b + 0.03)), after: p, filler: true, confidence: touches ? 0.35 : 0.5, reason: `voiced sound with no transcribed word: probably an untranscribed "um" or "uh"${touches ? ", or the tail of the word next to it" : ""} (could also be a breath or a noise)` });
        } else {
          sounds.push({ start: r3(a), end: r3(b), after: p, filler: false, confidence: 0, reason: "voiced sound longer than 1 s with no words: kept (missing words, laughter or noise)" });
        }
      }
    }
  }

  // ---- which words and sounds are removed
  const applies = (kind: CutKind, confidence: number) => kinds.has(kind) && confidence >= minConfidence;
  const removedBy: (Removal | undefined)[] = new Array(n).fill(undefined);
  const coverOf: Removal[][] = words.map(() => []);
  for (const r of removals) {
    for (let p = r.from; p <= r.to; p++) {
      coverOf[p]!.push(r);
      if (!applies(r.kind, r.confidence)) continue;
      const cur = removedBy[p];
      if (!cur || PRIORITY[r.kind] > PRIORITY[cur.kind] || (PRIORITY[r.kind] === PRIORITY[cur.kind] && r.confidence > cur.confidence)) removedBy[p] = r;
    }
  }
  const tokens: Token[] = [...words.map((w, pos): Token => ({ start: w.start, end: w.end, pos })), ...sounds.map((s): Token => ({ start: s.start, end: s.end, sound: s }))].sort((a, b) => a.start - b.start || (a.pos ?? -1) - (b.pos ?? -1));
  const isRemoved = (t: Token) => (t.sound ? t.sound.filler && applies("filler", t.sound.confidence) : removedBy[t.pos!] !== undefined);

  /**
   * The span to cut between kept tokens A and B (A undefined: the start; B
   * undefined: the end) when `removed` go, and whether the silence left is a
   * shortened pause.
   */
  const region = (A: Token | undefined, B: Token | undefined, removed: Token[], shortenPause: boolean): { span: [number, number]; pause: boolean; silence: number } | undefined => {
    const aEnd = A ? A.end : 0;
    const bStart = B ? B.start : duration;
    if (bStart <= aEnd) return undefined;
    let before: number;
    let after: number;
    if (removed.length) {
      before = Math.max(0, removed[0]!.start - aEnd);
      after = Math.max(0, bStart - removed.reduce((m, t) => Math.max(m, t.end), 0));
    } else {
      before = after = (bStart - aEnd) / 2;
    }
    const silence = before + after;
    const pause = shortenPause && silence > maxPause;
    if (!removed.length && !pause) return undefined;
    const keepSilence = pause ? keepPause : silence;
    let a: number;
    let b: number;
    if (!A) {
      a = 0;
      b = Math.min(keepSilence, removed.length ? after : before + after);
    } else if (!B) {
      b = 0;
      a = Math.min(keepSilence, removed.length ? before : before + after);
    } else {
      const a0 = Math.min(before, padAfter);
      const b0 = Math.min(after, padBefore);
      if (keepSilence <= a0 + b0) {
        a = a0 + b0 > 0 ? (keepSilence * a0) / (a0 + b0) : 0;
      } else {
        const capA = before - a0;
        const capB = after - b0;
        a = a0 + (capA + capB > 0 ? ((keepSilence - a0 - b0) * capA) / (capA + capB) : 0);
      }
      b = keepSilence - a;
    }
    if (removed.length) {
      // A kept word keeps its padding even when the removed word starts right at it
      // (transcribers place such edges loosely): the cut gives up the first and last bit of what it removes.
      const span = removed.reduce((m, t) => Math.max(m, t.end), 0) - removed[0]!.start;
      if (A) a = Math.max(a, Math.min(padAfter, before + span * 0.4));
      if (B) b = Math.max(b, Math.min(padBefore, after + span * 0.4));
    }
    const start = aEnd + a;
    const end = bStart - b;
    return end - start >= 0.02 ? { span: [r3(start), r3(end)], pause, silence } : undefined;
  };

  const describe = (removed: Token[]) => {
    const ws = removed.filter((t) => t.pos !== undefined).map((t) => t.pos!);
    const rs = [...new Set(ws.map((p) => removedBy[p]!))];
    const ss = removed.filter((t) => t.sound).map((t) => t.sound!);
    const kind: CutKind = rs.length ? rs.reduce((k, r) => (PRIORITY[r.kind] > PRIORITY[k] ? r.kind : k), "filler" as CutKind) : "filler";
    const confidence = Math.min(...rs.map((r) => r.confidence), ...ss.map((s) => s.confidence));
    const reasons = [...rs.map((r) => r.reason), ...ss.map((s) => s.reason)];
    return { kind, confidence, reasons, ...(ws.length ? { text: ws.map((p) => words[p]!.text.trim()).join(" "), words: [words[ws[0]!]!.i, words[ws.at(-1)!]!.i] as [number, number] } : {}) };
  };

  const cuts: SpeechCut[] = [];
  const shorten = kinds.has("pause");
  let prev: Token | undefined;
  let pending: Token[] = [];
  const close = (next: Token | undefined) => {
    const found = region(prev, next, pending, shorten);
    if (found) {
      const [start, end] = found.span;
      if (pending.length) {
        const d = describe(pending);
        const pause = found.pause ? `; the ${found.silence.toFixed(2)} s of silence around it is shortened to ${keepPause} s` : "";
        cuts.push({ start, end, kind: d.kind, ...(d.text ? { text: d.text } : {}), reason: d.reasons.join("; ") + pause, confidence: d.confidence, applied: true, ...(d.words ? { words: d.words } : {}) });
      } else {
        const where = !prev ? " before the first word" : !next ? " after the last word" : "";
        cuts.push({ start, end, kind: "pause", reason: `pause of ${found.silence.toFixed(2)} s${where} shortened to ${keepPause} s`, confidence: 0.9, applied: true });
      }
    }
    pending = [];
  };
  for (const t of tokens) {
    if (isRemoved(t)) {
      pending.push(t);
      continue;
    }
    close(t);
    prev = t;
  }
  close(undefined);

  // ---- what was found but not applied: shown with the span it would cut on its own
  const wordToken = (p: number): Token | undefined => (p >= 0 && p < n ? { start: words[p]!.start, end: words[p]!.end, pos: p } : undefined);
  const why = (kind: CutKind, confidence: number) => (kinds.has(kind) ? `; not cut: confidence ${confidence} is below ${minConfidence}` : `; not cut: ${kind} cuts are off`);
  for (const r of removals) {
    if (applies(r.kind, r.confidence)) continue;
    let covered = true;
    for (let p = r.from; p <= r.to; p++) if (!removedBy[p]) covered = false;
    if (covered) continue;
    const found = region(wordToken(r.from - 1), wordToken(r.to + 1), words.slice(r.from, r.to + 1).map((w, k) => ({ start: w.start, end: w.end, pos: r.from + k })), false);
    if (found) cuts.push({ start: found.span[0], end: found.span[1], kind: r.kind, text: quote(r.from, r.to), reason: r.reason + why(r.kind, r.confidence), confidence: r.confidence, applied: false, words: [words[r.from]!.i, words[r.to]!.i] });
  }
  for (const s of sounds) {
    if (!s.filler || applies("filler", s.confidence)) continue;
    const found = region(wordToken(s.after), wordToken(s.after + 1), [{ start: s.start, end: s.end, sound: s }], false);
    if (found) cuts.push({ start: found.span[0], end: found.span[1], kind: "filler", reason: s.reason + why("filler", s.confidence), confidence: s.confidence, applied: false });
  }
  cuts.sort((a, b) => a.start - b.start || Number(b.applied) - Number(a.applied));

  const applied = cuts.filter((c) => c.applied);
  const keep: [number, number][] = [];
  let at = 0;
  for (const c of applied) {
    if (c.start > at) keep.push([r3(at), r3(c.start)]);
    at = Math.max(at, c.end);
  }
  if (duration > at) keep.push([r3(at), duration]);
  const saved = r3(applied.reduce((s, c) => s + (c.end - c.start), 0));
  return { cuts, keep, saved_seconds: saved, duration, edited_seconds: r3(duration - saved) };
}

// ------------------------------------------------------------------ time after the cut

export interface TimeMap {
  /** The kept ranges, sorted and merged. */
  readonly keep: readonly [number, number][];
  /** Length after the cut, seconds. */
  readonly duration: number;
  /** Source time to edited time. A time inside a cut maps to the join where the cut was. */
  toEdited(t: number): number;
  /** Edited time to source time; at a join, the start of the next kept piece. */
  toSource(t: number): number;
  /** Whether a source time is kept. */
  isKept(t: number): boolean;
}

/** Sorted, merged ranges with positive length. */
function normalizeRanges(ranges: readonly (readonly [number, number])[]): [number, number][] {
  const sorted = ranges.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).map(([a, b]) => [a, b] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** Maps times between the source and the edit made of `keep` placed back to back. */
export function mapTime(keep: readonly (readonly [number, number])[]): TimeMap {
  const ranges = normalizeRanges(keep);
  const offsets: number[] = [];
  let total = 0;
  for (const [a, b] of ranges) {
    offsets.push(total);
    total += b - a;
  }
  /** Index of the last range starting at or before t, or -1. */
  const rangeAt = (t: number) => {
    let lo = 0;
    let hi = ranges.length - 1;
    let k = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ranges[mid]![0] <= t) {
        k = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return k;
  };
  return {
    keep: ranges,
    duration: total,
    toEdited(t) {
      const k = rangeAt(t);
      if (k < 0) return 0;
      const [a, b] = ranges[k]!;
      return offsets[k]! + Math.min(t, b) - a;
    },
    toSource(e) {
      if (!ranges.length) return 0;
      let lo = 0;
      let hi = ranges.length - 1;
      let k = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (offsets[mid]! <= e) {
          k = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      const [a, b] = ranges[k]!;
      return Math.min(b, a + Math.max(0, e - offsets[k]!));
    },
    isKept(t) {
      const k = rangeAt(t);
      return k >= 0 && t < ranges[k]![1];
    },
  };
}

/**
 * Word times after the cut: words in the kept ranges move to their edited
 * time, words that were cut are left out. Other fields (i, text, confidence)
 * are kept, so captions built from the result follow the edit.
 */
export function remapWords<T extends { start: number; end: number }>(words: readonly T[], keep: readonly (readonly [number, number])[]): T[] {
  const map = mapTime(keep);
  return words
    .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && map.isKept((w.start + Math.max(w.start, w.end)) / 2))
    .map((w) => ({ ...w, start: r3(map.toEdited(w.start)), end: r3(map.toEdited(Math.max(w.start, w.end))) }));
}
