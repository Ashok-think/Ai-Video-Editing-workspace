/**
 * Talking-head cuts on hand-timed transcripts: a retake, fillers and long
 * pauses in one take, false starts, fillers that depend on context, a voiced
 * "uh" that is missing from the text, and the time maps captions follow.
 */
import { describe, expect, it } from "vitest";
import { findCuts, mapTime, remapWords, type SpeechCut } from "../src/cut.ts";

type W = { i: number; text: string; start: number; end: number };
const words = (list: [string, number, number][]): W[] => list.map(([text, start, end], i) => ({ i, text, start, end }));

/** "So today I want to show you... Today I want to show you three ways to finish edits faster. Um, the first one is, uh, captions." */
const TAKE = words([
  ["So", 0.2, 0.38], ["today", 0.42, 0.8], ["I", 0.84, 0.92], ["want", 0.95, 1.15], ["to", 1.18, 1.26], ["show", 1.3, 1.55], ["you...", 1.58, 1.8],
  ["Today", 2.5, 2.88], ["I", 2.92, 3.0], ["want", 3.03, 3.23], ["to", 3.26, 3.34], ["show", 3.38, 3.62], ["you", 3.65, 3.78], ["three", 3.82, 4.05], ["ways", 4.09, 4.35], ["to", 4.38, 4.46], ["finish", 4.5, 4.82], ["edits", 4.86, 5.15], ["faster.", 5.19, 5.65],
  ["Um,", 6.65, 6.95], ["the", 7.25, 7.35], ["first", 7.38, 7.7], ["one", 7.73, 7.9], ["is,", 7.94, 8.1], ["uh,", 8.4, 8.62], ["captions.", 8.95, 9.55],
]);

const applied = (cuts: SpeechCut[]) => cuts.filter((c) => c.applied);
/** Kept words never overlap an applied cut. */
function expectWordsIntact(list: W[], cuts: SpeechCut[], removed: Set<number>) {
  for (const w of list) {
    if (removed.has(w.i)) continue;
    for (const c of applied(cuts)) expect(c.end <= w.start + 1e-9 || c.start >= w.end - 1e-9, `"${w.text}" cut by ${c.kind} ${c.start}-${c.end}`).toBe(true);
  }
}

describe("findCuts", () => {
  it("cuts the abandoned first take, the fillers and the long pauses of one take", () => {
    const plan = findCuts(TAKE, null, { duration: 10.2 });
    const cuts = applied(plan.cuts);
    expect(cuts.map((c) => [c.kind, c.text])).toEqual([
      ["retake", "So today I want to show you..."],
      ["filler", "Um,"],
      ["filler", "uh,"],
      ["pause", undefined],
    ]);
    const [retake, um, uh, tail] = cuts as [SpeechCut, SpeechCut, SpeechCut, SpeechCut];
    // The retake and the pause after it go; 0.18 s of silence stays before the second take.
    expect([retake.start, retake.end]).toEqual([0, 2.32]);
    expect(retake.confidence).toBeGreaterThanOrEqual(0.85);
    expect(retake.words).toEqual([0, 6]);
    // A removed filler leaves the silence around it, shortened to 0.18 s when it is longer than 0.45 s.
    expect(um.start - 5.65 + (7.25 - um.end)).toBeCloseTo(0.18, 2);
    expect(um.reason).toMatch(/shortened to 0.18 s/);
    expect(uh.start - 8.1 + (8.95 - uh.end)).toBeCloseTo(0.18, 2);
    // Padding: at least 60 ms after a kept word and 40 ms before one.
    for (const c of [um, uh]) {
      const before = TAKE.filter((w) => w.end <= c.start).at(-1)!;
      const after = TAKE.find((w) => w.start >= c.end)!;
      expect(c.start - before.end).toBeGreaterThanOrEqual(0.06 - 1e-9);
      expect(after.start - c.end).toBeGreaterThanOrEqual(0.04 - 1e-9);
    }
    expect([tail.start, tail.end]).toEqual([9.73, 10.2]);
    expect(plan.keep).toEqual([[2.32, um.start], [um.end, uh.start], [uh.end, 9.73]]);
    expect(plan.saved_seconds).toBeCloseTo(cuts.reduce((s, c) => s + c.end - c.start, 0), 3);
    expect(plan.edited_seconds).toBeCloseTo(10.2 - plan.saved_seconds, 3);
    expectWordsIntact(TAKE, plan.cuts, new Set([0, 1, 2, 3, 4, 5, 6, 19, 24]));
    // The sentence-initial "So" is inside the retake, so it is not listed on its own.
    expect(plan.cuts.filter((c) => !c.applied)).toEqual([]);
  });

  it("finds false starts and repeated words", () => {
    const plan = findCuts(words([["and", 0, 0.2], ["the", 0.25, 0.35], ["fir-", 0.37, 0.55], ["the", 0.7, 0.8], ["first", 0.82, 1.1], ["one", 1.13, 1.3], ["is", 1.34, 1.45], ["I", 1.5, 1.58], ["I", 1.7, 1.78], ["think", 1.8, 2.0]]), null, { duration: 2.1 });
    const cuts = applied(plan.cuts);
    expect(cuts.map((c) => [c.kind, c.text])).toEqual([
      ["false-start", "the fir-"],
      ["false-start", "I"],
    ]);
    // Only the removed words go, and "and" keeps its 60 ms: the cut starts 10 ms into "the"; the 150 ms after "fir-" stay.
    expect([cuts[0]!.start, cuts[0]!.end]).toEqual([0.26, 0.55]);
    expect(cuts[0]!.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it("judges fillers by context", () => {
    const list = words([
      ["This", 0, 0.2], ["kind", 0.22, 0.4], ["of", 0.42, 0.5], ["edit", 0.52, 0.8], ["is,", 0.82, 1.0], ["like,", 1.1, 1.3], ["really", 1.4, 1.7], ["fast.", 1.72, 2.0],
      ["You", 2.1, 2.2], ["know,", 2.22, 2.45], ["it's", 2.6, 2.75], ["kind", 2.77, 2.95], ["of", 2.97, 3.05], ["hard.", 3.07, 3.4],
      ["So", 3.9, 4.05], ["I", 4.08, 4.15], ["mean", 4.18, 4.4], ["it.", 4.42, 4.6],
    ]);
    const plan = findCuts(list, null, { duration: 4.7 });
    const byText = (t: string) => plan.cuts.find((c) => c.text === t);
    // "This kind of edit" is not a filler; "You know," at the start of a sentence is.
    expect(plan.cuts.some((c) => c.words?.[0] === 1)).toBe(false);
    expect(byText("You know,")).toMatchObject({ kind: "filler", applied: true });
    // Low confidence: listed, not cut.
    expect(byText("like,")).toMatchObject({ applied: false });
    expect(byText("like,")!.confidence).toBeLessThan(0.5);
    expect(byText("kind of")).toMatchObject({ applied: false });
    expect(byText("So")).toMatchObject({ applied: false, confidence: 0.3 });
    // "I mean it." means it.
    expect(plan.cuts.some((c) => c.text?.startsWith("I mean"))).toBe(false);
    // With minConfidence 0 the low-confidence ones are cut too.
    const all = findCuts(list, null, { duration: 4.7, minConfidence: 0 });
    expect(applied(all.cuts).map((c) => c.text)).toEqual(["like,", "You know,", "kind of", "So"]);
    expect(all.saved_seconds).toBeGreaterThan(plan.saved_seconds);
  });

  it("does not take a finished sentence for a retake", () => {
    const plan = findCuts(words([["I", 0, 0.1], ["want", 0.12, 0.3], ["to", 0.32, 0.4], ["show", 0.42, 0.6], ["you", 0.62, 0.75], ["this.", 0.77, 1.0], ["I", 1.3, 1.4], ["want", 1.42, 1.6], ["to", 1.62, 1.7], ["tell", 1.72, 1.9], ["you", 1.92, 2.0], ["why.", 2.02, 2.3]]), null, { duration: 2.4 });
    expect(plan.cuts).toEqual([]);
    expect(plan.keep).toEqual([[0, 2.4]]);
  });

  it("treats voiced sound with no word on it as a probable filler", () => {
    const list = TAKE.filter((w) => w.text !== "uh,").map((w, i) => ({ ...w, i }));
    const plan = findCuts(list, [[7.25, 8.1], [8.4, 8.62], [8.95, 9.55]], { duration: 9.7 });
    const voiced = plan.cuts.find((c) => c.start > 8.1 && c.end < 8.95)!;
    expect(voiced).toMatchObject({ kind: "filler", applied: true, confidence: 0.5 });
    expect(voiced.text).toBeUndefined();
    expect(voiced.reason).toMatch(/untranscribed/);
    expect(voiced.start).toBeLessThanOrEqual(8.37);
    expect(voiced.end).toBeGreaterThanOrEqual(8.65);
    // Sound that runs on from a word (and stops before the next one) is that word's tail: kept with it.
    const tail = findCuts(list, [[7.94, 8.45]], { duration: 9.7 }).cuts.filter((c) => c.end > 8.1 && c.start < 8.95);
    expect(tail.map((c) => c.kind)).toEqual(["pause"]);
    expect(tail[0]!.start).toBeGreaterThanOrEqual(8.45 + 0.06 - 1e-9);
    // Sound between two words that runs into both may be either word: listed, not cut, and kept.
    const between = findCuts(list, [[7.94, 8.97]], { duration: 9.7 });
    expect(between.cuts.find((c) => c.kind === "filler" && c.start > 8.1)).toMatchObject({ applied: false, confidence: 0.35 });
    expect(applied(between.cuts).some((c) => c.end > 8.1 && c.start < 8.95)).toBe(false);
  });

  it("moves word edges to the sound when the transcriber placed them loosely", () => {
    // Whisper starts "Today" 0.4 s before its sound after a pause, and ends "faster." early.
    const list = words([["you.", 1.42, 1.64], ["Today,", 2.82, 3.26], ["I", 3.62, 3.8], ["faster.", 3.9, 4.2], ["The", 5.6, 5.8]]);
    const plan = findCuts(list, [[1.4, 1.62], [3.205, 4.45], [5.62, 5.8]], { duration: 6 });
    const cuts = applied(plan.cuts);
    const first = cuts.find((c) => c.start > 1.6 && c.end < 3.3);
    const second = cuts.find((c) => c.start > 4.2 && c.end < 5.62);
    // 0.18 s of silence stays around the sound of "Today", not around where Whisper put it.
    expect(r(3.205 - first!.end + (first!.start - 1.62))).toBe(0.18);
    expect(first!.end).toBeGreaterThan(2.9);
    // The tail of "faster." (to 4.45 s) is kept.
    expect(second!.start).toBeGreaterThanOrEqual(4.45 + 0.06 - 1e-9);
  });

  it("shortens long pauses and keeps short ones", () => {
    const plan = findCuts(words([["one", 0.5, 0.8], ["two", 0.95, 1.2], ["three", 2.4, 2.8]]), null, { duration: 3 });
    expect(applied(plan.cuts).map((c) => c.kind)).toEqual(["pause", "pause"]);
    const mid = plan.cuts[1]!;
    expect(r(mid.start - 1.2 + (2.4 - mid.end))).toBe(0.18);
    expect(mid.start - 1.2).toBeGreaterThanOrEqual(0.06);
    expect(2.4 - mid.end).toBeGreaterThanOrEqual(0.04);
    // Silence before the first word is shortened too; 0.18 s stays before it.
    expect(plan.cuts[0]).toMatchObject({ start: 0, end: 0.32 });
    // Turning pauses off keeps them; only kinds that are on are cut.
    expect(applied(findCuts(words([["one", 0.5, 0.8], ["two", 0.95, 1.2], ["three", 2.4, 2.8]]), null, { duration: 3, kinds: ["filler"] }).cuts)).toEqual([]);
  });
});

const r = (v: number) => Math.round(v * 1000) / 1000;

describe("mapTime and remapWords", () => {
  it("maps source time to edited time and back", () => {
    const map = mapTime([[2, 3], [0, 1]]);
    expect(map.duration).toBe(2);
    expect([map.toEdited(0.5), map.toEdited(1.5), map.toEdited(2.5), map.toEdited(9)]).toEqual([0.5, 1, 1.5, 2]);
    expect([map.toSource(0.5), map.toSource(1), map.toSource(1.5), map.toSource(5)]).toEqual([0.5, 2, 2.5, 3]);
    expect([map.isKept(0.5), map.isKept(1.5), map.isKept(2)]).toEqual([true, false, true]);
  });

  it("moves words with the edit and drops the cut ones", () => {
    const plan = findCuts(TAKE, null, { duration: 10.2 });
    const moved = remapWords(TAKE, plan.keep);
    expect(moved.map((w) => w.text).join(" ")).toBe("Today I want to show you three ways to finish edits faster. the first one is, captions.");
    expect(moved[0]).toMatchObject({ i: 7, start: 0.18 });
    for (let k = 1; k < moved.length; k++) expect(moved[k]!.start).toBeGreaterThanOrEqual(moved[k - 1]!.end);
    // Every kept word keeps its length.
    for (const w of moved) {
      const src = TAKE.find((x) => x.i === w.i)!;
      expect(r(w.end - w.start)).toBe(r(src.end - src.start));
    }
    expect(moved.at(-1)!.end).toBeLessThanOrEqual(plan.edited_seconds);
  });
});
