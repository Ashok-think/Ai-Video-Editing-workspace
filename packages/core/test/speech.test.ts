import { describe, expect, it } from "vitest";
import { SPEECH_FORMAT, SpeechTimelineSchema, groupCaptions, segmentPhrases, wordAt, type SpeechTimeline, type SpeechWord } from "../src/speech.ts";

/** Words from [text, start, end] triples, numbered in order. */
const words = (rows: [string, number, number][]): SpeechWord[] => rows.map(([text, start, end], i) => ({ i, text, start, end }));

const script = words([
  ["Three", 0.0, 0.3],
  ["ways", 0.32, 0.6],
  ["to", 0.62, 0.7],
  ["fix", 0.72, 1.0],
  ["it.", 1.02, 1.3],
  ["One:", 1.9, 2.2],
  ["clean", 2.25, 2.5],
  ["the", 2.52, 2.6],
  ["background", 2.62, 3.2],
  ["then", 3.7, 3.9],
  ["export", 3.92, 4.4],
]);

describe("segmentPhrases", () => {
  it("splits on sentence punctuation and on pauses over 0.35 s", () => {
    const phrases = segmentPhrases(script);
    expect(phrases.map((p) => p.text)).toEqual(["Three ways to fix it.", "One: clean the background", "then export"]);
    expect(phrases.map((p) => p.words)).toEqual([[0, 4], [5, 8], [9, 10]]);
    expect(phrases[1]).toMatchObject({ start: 1.9, end: 3.2 });
  });

  it("does not split after an abbreviation", () => {
    expect(segmentPhrases(words([["Ask", 0, 0.2], ["Dr.", 0.22, 0.4], ["Lee", 0.42, 0.7]])).length).toBe(1);
  });
});

describe("groupCaptions", () => {
  const chunks = groupCaptions(script, { emphasis: [0, 5, 8] });

  it("respects word, character, punctuation and pause limits", () => {
    // No chunk ends on "to" or "the"; "clean the background" (20 characters) keeps its phrase up to the pause.
    expect(chunks.map((c) => c.text)).toEqual(["Three ways", "to fix it.", "One:", "clean the background", "then export"]);
    for (const c of chunks) {
      const n = c.text.split(" ").length;
      expect(n).toBeLessThanOrEqual(3 + 1);
      expect(c.text.length).toBeLessThanOrEqual(n > 3 ? 18 + 6 : 18 + 4);
    }
  });

  it("times chunks from their words without overlaps", () => {
    // "Three ways" bridges the 0.02 s gap to "to".
    expect(chunks[0]).toMatchObject({ start: 0, end: 0.62, words: [0, 1] });
    // "to fix it." is followed by a 0.6 s pause: it stays 0.15 s after its last word.
    expect(chunks[1]).toMatchObject({ start: 0.62, end: 1.45 });
    // "clean the background" ends 0.5 s before "then": under 0.6 s, so it stays until "then".
    expect(chunks[3]).toMatchObject({ start: 2.25, end: 3.7 });
    for (let k = 1; k < chunks.length; k++) expect(chunks[k]!.start).toBeGreaterThanOrEqual(chunks[k - 1]!.end);
  });

  it("keeps each chunk on screen for the minimum time when there is room", () => {
    const short = groupCaptions(words([["Go", 0, 0.1], ["now.", 1, 1.1]]));
    expect(short[0]).toMatchObject({ start: 0, end: 0.35 });
    // A full stop always breaks; after a comma "go" would be an orphan, so "Go, go" is one chunk.
    const crowded = groupCaptions(words([["Go.", 0, 0.1], ["go", 0.2, 0.3]]));
    expect(crowded[0]!.end).toBe(0.2);
  });

  it("carries the emphasised words of each chunk", () => {
    expect(chunks.map((c) => c.emphasis)).toEqual([[0], [], [5], [8], []]);
  });

  it("closes a chunk before its spoken span passes maxDuration", () => {
    const slow = groupCaptions(words([["a", 0, 0.8], ["b", 0.85, 1.5], ["c", 1.55, 2.2]]), { maxWords: 6, maxChars: 40 });
    expect(slow.map((c) => c.text)).toEqual(["a b", "c"]);
  });

  it("gives every word a chunk of its own with maxWords 1", () => {
    expect(groupCaptions(script, { maxWords: 1 }).map((c) => c.text)).toEqual(script.map((w) => w.text));
  });

  it("keeps a quick comma introduction with the phrase when the requested reading time fits", () => {
    const timed = words([["Today,", 0, .1], ["captions", .14, .45], ["stay", .45, .6], ["readable.", .6, .9]]);
    const captions = groupCaptions(timed, { maxWords: 4, maxChars: 40, minDuration: .8 });
    expect(captions).toHaveLength(1);
    expect(captions[0]).toMatchObject({ text: "Today, captions stay readable.", start: 0, words: [0, 3] });
    expect(groupCaptions(timed.map((word) => word.i === 0 ? { ...word, text: "Today." } : word), { maxWords: 4, maxChars: 40, minDuration: .8 }).map((caption) => caption.text)).toEqual(["Today.", "captions stay readable."]);
  });

  it("keeps an auxiliary with its verb instead of ending on should", () => {
    const timed = "Your workflow should become more efficient.".split(" ").map((text, i) => ({ i, text, start: i * .2, end: i * .2 + .19 }));
    const captions = groupCaptions(timed, { maxWords: 4, maxChars: 24, minDuration: .8 });
    expect(captions.map((caption) => caption.text)).toEqual(["Your workflow should become", "more efficient."]);
    expect(captions.flatMap((caption) => timed.slice(caption.words[0], caption.words[1] + 1))).toEqual(timed);
  });
});

/**
 * Demo A's narration as faster-whisper measured it (research/demo-a/narration.transcript.json),
 * with "b" + "-roll" joined into "b-roll" as the Demo A build does.
 */
const narration = words([
  ["Editing", 0, 0.52], ["used", 0.52, 0.78], ["to", 0.78, 0.96], ["take", 0.96, 1.12], ["hours.", 1.12, 1.36],
  ["These", 2.08, 2.08], ["seven", 2.08, 2.46], ["AI", 2.46, 2.72], ["tools", 2.72, 3.1], ["make", 3.1, 3.42], ["it", 3.42, 3.56], ["minutes.", 3.56, 3.72],
  ["One,", 4.52, 4.56], ["auto", 4.84, 5.04], ["captions,", 5.04, 5.6], ["timed", 5.78, 5.9], ["to", 5.9, 6.12], ["every", 6.12, 6.34], ["word.", 6.34, 6.7],
  ["Two,", 7.14, 7.24], ["edit", 7.5, 7.7], ["video", 7.7, 7.98], ["by", 7.98, 8.26], ["editing", 8.26, 8.54], ["the", 8.54, 8.74], ["text.", 8.74, 8.92],
  ["Three,", 9.66, 9.78], ["remove", 9.98, 10.34], ["any", 10.34, 10.58], ["background.", 10.58, 10.88],
  ["Four,", 11.56, 11.68], ["an", 11.88, 12], ["AI", 12, 12.22], ["voice", 12.22, 12.54], ["in", 12.54, 12.8], ["any", 12.8, 12.88], ["language.", 12.88, 13.26],
  ["Five,", 13.96, 14.14], ["auto", 14.18, 14.58], ["reframe", 14.58, 14.96], ["for", 14.96, 15.18], ["vertical.", 15.18, 15.36],
  ["Six,", 16.22, 16.3], ["b-roll", 16.82, 17.04], ["that", 17.04, 17.26], ["finds", 17.26, 17.5], ["itself.", 17.5, 17.7],
  ["Seven,", 18.76, 18.76], ["cuts", 19.08, 19.32], ["that", 19.32, 19.58], ["land", 19.58, 19.8], ["on", 19.8, 20], ["the", 20, 20.1], ["beat.", 20.1, 20.24],
  ["Now", 20.78, 20.84], ["you", 20.84, 21.02], ["just", 21.02, 21.18], ["direct.", 21.18, 21.4],
]);

describe("groupCaptions on the Demo A narration", () => {
  const chunks = groupCaptions(narration, { maxWords: 3, maxChars: 18 });
  const texts = chunks.map((c) => c.text);
  /** Position of word `a` when word `b` follows it. */
  const pair = (a: string, b: string) => narration.findIndex((w, k) => w.text === a && narration[k + 1]?.text === b);

  it("keeps together the phrases the old grouping split", () => {
    expect(texts).toEqual([
      "Editing used", "to take hours.",
      "These seven AI tools", "make it minutes.",
      "One,", "auto captions,", "timed to every word.",
      "Two,", "edit video", "by editing the text.",
      "Three,", "remove any background.",
      "Four,", "an AI voice", "in any language.",
      "Five,", "auto reframe", "for vertical.",
      "Six,", "b-roll", "that finds itself.",
      "Seven,", "cuts that land", "on the beat.",
      "Now you just direct.",
    ]);
    // Old splits: "remove any | background.", "auto reframe for | vertical.", "b-roll that finds | itself.", "edit video by | editing the text."
    for (const [a, b] of [["any", "background."], ["for", "vertical."], ["finds", "itself."], ["by", "editing"]] as const) {
      const k = pair(a, b);
      expect(k).toBeGreaterThan(0);
      expect(chunks.some((c) => c.words[1] === k), `${a} | ${b}`).toBe(false);
    }
    // "cuts that land | on the beat." stays: "that" cannot end a chunk and "that land on the beat." is 5 words.
    expect(chunks.some((c) => c.words[1] === pair("land", "on"))).toBe(true);
  });

  it("ends no chunk on a function word and stays within maxChars + 6", () => {
    const FUNCTION_WORDS = new Set(
      "a an the to of for by in on at with from into and or but that which any every my your our its is are was were be can will just so very not no this these those".split(" "),
    );
    for (const c of chunks) {
      const last = c.text.split(" ").at(-1)!.toLowerCase().replace(/[^a-z-]/g, "");
      expect(FUNCTION_WORDS.has(last), c.text).toBe(false);
      expect(c.text.length, c.text).toBeLessThanOrEqual(18 + 6);
    }
  });

  it("starts each chunk on its first word without overlaps, and holds it across gaps under 0.6 s", () => {
    for (const [k, c] of chunks.entries()) {
      expect(c.start).toBe(narration[c.words[0]]!.start);
      expect(c.end).toBeGreaterThan(c.start);
      if (k > 0) expect(c.start).toBeGreaterThanOrEqual(chunks[k - 1]!.end);
    }
    // "Six," ends 0.52 s before "b-roll" and stays until it starts; "remove any background." is 0.68 s before "Four,".
    expect(chunks.find((c) => c.text === "Six,")).toMatchObject({ start: 16.22, end: 16.82 });
    expect(chunks.find((c) => c.text === "remove any background.")).toMatchObject({ start: 9.98, end: 11.03 });
  });
});

describe("timeline", () => {
  const timeline: SpeechTimeline = {
    format: SPEECH_FORMAT,
    version: 1,
    audio: { path: "assets/voice.wav", duration: 5 },
    provider: "imported",
    timing: "measured",
    words: script,
    phrases: segmentPhrases(script),
  };

  it("validates with the schema", () => {
    expect(SpeechTimelineSchema.parse(timeline)).toEqual(timeline);
    expect(() => SpeechTimelineSchema.parse({ ...timeline, provider: "someone" })).toThrow();
  });

  it("finds the word at a time", () => {
    expect(wordAt(timeline, 2.7)?.text).toBe("background");
    expect(wordAt(timeline, 3.5)).toBeUndefined();
    expect(wordAt(timeline, -1)).toBeUndefined();
    expect(wordAt(timeline, 0)?.text).toBe("Three");
  });
});
