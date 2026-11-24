import { describe, expect, it } from "vitest";
import { segmentPhrases, type SpeechWord } from "../../core/src/speech.ts";
import { emphasisWords, findMentions, speechEvents, type LexiconEntry } from "../src/semantic.ts";

const words = (rows: [string, number, number][]): SpeechWord[] => rows.map(([text, start, end], i) => ({ i, text, start, end }));

const script = words([
  ["Three", 0.0, 0.3], //  0
  ["ways", 0.32, 0.6], //  1
  ["to", 0.62, 0.7], //  2
  ["fix", 0.72, 1.0], //  3
  ["your", 1.02, 1.2], //  4
  ["Backgrounds.", 1.22, 1.8], //  5
  ["One:", 2.4, 2.7], //  6
  ["remove", 2.75, 3.1], //  7
  ["the", 3.12, 3.2], //  8
  ["green", 3.22, 3.5], //  9
  ["screen,", 3.52, 3.9], // 10
  ["it", 3.95, 4.0], // 11
  ["saves", 4.02, 4.3], // 12
  ["40%", 4.32, 4.8], // 13
  ["of", 4.82, 4.9], // 14
  ["the", 4.92, 5.0], // 15
  ["time.", 5.02, 5.4], // 16
  ["So", 6.0, 6.1], // 17
  ["export", 6.12, 6.5], // 18
  ["it", 6.52, 6.6], // 19
  ["in", 6.62, 6.7], // 20
  ["one", 6.72, 6.9], // 21
  ["click.", 6.92, 7.3], // 22
]);

const lexicon: LexiconEntry[] = [
  { id: "bg", kind: "entity", phrases: ["background"] },
  { id: "greenscreen", kind: "entity", phrases: ["green screen", "chroma key"] },
  { id: "green", kind: "concept", phrases: ["green"] },
  { id: "remove", kind: "action", phrases: ["remove"] },
  { id: "stat", kind: "number", phrases: ["40 percent"] },
  { id: "count", kind: "number", phrases: ["3 ways"] },
];

describe("findMentions", () => {
  const mentions = findMentions(script, lexicon);

  it("matches case-, punctuation- and plural-insensitively, multi-word and spelled numbers", () => {
    expect(mentions.map((m) => [m.id, m.text, m.words])).toEqual([
      ["count", "Three ways", [0, 1]],
      ["bg", "Backgrounds", [5, 5]],
      ["remove", "remove", [7, 7]],
      ["greenscreen", "green screen", [9, 10]],
      ["stat", "40%", [13, 13]],
    ]);
    expect(mentions[3]).toMatchObject({ kind: "entity", start: 3.22, end: 3.9 });
  });

  it("does not match inside a longer word", () => {
    expect(findMentions(words([["OpenAI", 0, 0.5], ["ships", 0.6, 0.9]]), [{ id: "ai", kind: "entity", phrases: ["ai"] }])).toEqual([]);
    expect(findMentions(words([["AI-powered", 0, 0.5]]), [{ id: "ai", kind: "entity", phrases: ["ai"] }]).map((m) => m.id)).toEqual(["ai"]);
  });
});

describe("emphasisWords", () => {
  it("picks numbers, list markers, mentions and the first content word after a pause", () => {
    const mentions = findMentions(script, lexicon);
    // 0-1 "Three ways", 5 "Backgrounds", 6 "One:" (marker, and after a pause), 7 remove, 9-10 green screen,
    // 13 "40%", 18 "export" (after the pause, "So" is a function word). "one" in "in one click" is not a marker.
    expect(emphasisWords(script, mentions)).toEqual([0, 1, 5, 6, 7, 9, 10, 13, 18]);
  });
});

describe("speechEvents", () => {
  const phrases = segmentPhrases(script);
  const mentions = findMentions(script, lexicon);
  const events = speechEvents(script, phrases, mentions);

  it("is sorted by time and covers phrases, mentions, numbers, sentence ends and pauses", () => {
    for (let k = 1; k < events.length; k++) expect(events[k]!.t).toBeGreaterThanOrEqual(events[k - 1]!.t);
    const kinds = new Set(events.map((e) => e.kind));
    expect([...kinds].sort()).toEqual(["mention", "number", "pause", "phrase-start", "sentence-end"]);
  });

  it("gives mentions their lexicon id and turns number mentions and list markers into number events", () => {
    expect(events.find((e) => e.ref === "green screen")).toMatchObject({ kind: "mention", t: 3.22, strength: 0.9, mention: { id: "greenscreen", kind: "entity" } });
    expect(events.filter((e) => e.kind === "number").map((e) => e.ref)).toEqual(["Three ways", "One", "40%"]);
    expect(events.find((e) => e.kind === "pause" && e.t === 1.8)).toMatchObject({ ref: "0.60 s pause", strength: 0.54 });
  });

  it("marks sentence starts stronger than other phrase starts", () => {
    const starts = events.filter((e) => e.kind === "phrase-start");
    expect(starts.map((e) => [e.t, e.strength])).toEqual([[0, 0.7], [2.4, 0.7], [6, 0.7]]);
    // "Wait ... for it." is one sentence split by a pause: its second phrase is weaker.
    const paused = words([["Wait", 0, 0.3], ["for", 1, 1.2], ["it.", 1.25, 1.5]]);
    expect(speechEvents(paused, segmentPhrases(paused), []).filter((e) => e.kind === "phrase-start").map((e) => e.strength)).toEqual([0.7, 0.55]);
  });
});
