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
    expect(chunks.map((c) => c.text)).toEqual(["Three ways to", "fix it.", "One:", "clean the", "background", "then export"]);
    for (const c of chunks) {
      expect(c.text.split(" ").length).toBeLessThanOrEqual(3);
      expect(c.text.length <= 18 || !c.text.includes(" ")).toBe(true);
    }
  });

  it("times chunks from their words without overlaps", () => {
    // "Three ways to" bridges the 0.02 s gap to "fix".
    expect(chunks[0]).toMatchObject({ start: 0, end: 0.72, words: [0, 2] });
    // "fix it." is followed by a 0.6 s pause: it stays 0.15 s after its last word.
    expect(chunks[1]).toMatchObject({ start: 0.72, end: 1.45 });
    // "background" ends 0.5 s before "then".
    expect(chunks[4]).toMatchObject({ start: 2.62, end: 3.35 });
    for (let k = 1; k < chunks.length; k++) expect(chunks[k]!.start).toBeGreaterThanOrEqual(chunks[k - 1]!.end);
  });

  it("keeps each chunk on screen for the minimum time when there is room", () => {
    const short = groupCaptions(words([["Go", 0, 0.1], ["now.", 1, 1.1]]));
    expect(short[0]).toMatchObject({ start: 0, end: 0.35 });
    const crowded = groupCaptions(words([["Go,", 0, 0.1], ["go", 0.2, 0.3]]));
    expect(crowded[0]!.end).toBe(0.2);
  });

  it("carries the emphasised words of each chunk", () => {
    expect(chunks.map((c) => c.emphasis)).toEqual([[0], [], [5], [], [8], []]);
  });

  it("closes a chunk before its spoken span passes maxDuration", () => {
    const slow = groupCaptions(words([["a", 0, 0.8], ["b", 0.85, 1.5], ["c", 1.55, 2.2]]), { maxWords: 6, maxChars: 40 });
    expect(slow.map((c) => c.text)).toEqual(["a b", "c"]);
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
