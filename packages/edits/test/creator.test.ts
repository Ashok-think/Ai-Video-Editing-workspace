import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, isFrameAligned, parseProject, secondsToTicks, validateProject, type PatchOp, type Project } from "@layerstage/core";
import { MOTION_PRESETS, STYLES, applyMotion, applyStyleToText, buildCaptions, buildStoryboard, captionChunks, motionKeys, wordsFromAlignment } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));
const s = secondsToTicks;

function apply(project: Project, ops: PatchOp[]) {
  const r = applyPatch(project, { base_revision: project.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r;
}
const node = (p: Project, id: string) => p.compositions.flatMap((c) => c.nodes).find((n) => n.node_id === id)!;

describe("captions", () => {
  it("splits a script into short chunks and ends a chunk at the end of a sentence", () => {
    expect(captionChunks("Stop scrolling. This changes   everything you know", 2)).toEqual(["Stop scrolling.", "This changes", "everything you", "know"]);
    expect(captionChunks("One. Two three four", 3)).toEqual(["One.", "Two three four"]);
  });

  it("builds frame-aligned caption clips that tile the time, one on screen at a time", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    const { ops, ids } = buildCaptions(p, reel, { text: "Stop scrolling. Edit every layer of your video, with AI.", start_seconds: 1, duration_seconds: 6, style: "bold" });
    const r = apply(p, ops);
    expect(validateProject(r.project).ok).toBe(true);
    const clips = ids.map((id) => node(r.project, id));
    expect(clips[0]!.timing!.start).toBe(s(1));
    for (let i = 1; i < clips.length; i++) expect(clips[i]!.timing!.start).toBe(clips[i - 1]!.timing!.start + clips[i - 1]!.timing!.duration);
    const last = clips.at(-1)!;
    expect(last.timing!.start + last.timing!.duration).toBe(s(7));
    for (const c of clips) expect(isFrameAligned(c.timing!.duration, reel.kind === "video" ? reel.fps : { num: 30, den: 1 })).toBe(true);
    // Bold style: capitals shown, outline, pop entrance.
    const at = evaluateComposition(r.project, "reel", s(1.3)).items.find((i) => i.node_id === ids[0]);
    expect(at?.type === "text" && [at.content, Boolean(at.outline)]).toEqual(["STOP SCROLLING.", true]);
    expect(clips[0]!.type === "text" && clips[0]!.text).toEqual({ literal: "Stop scrolling." });
    expect(evaluateComposition(r.project, "reel", s(1.3)).items.filter((i) => ids.includes(i.node_id))).toHaveLength(1);
  });

  it("refuses captions in a still or with too little time", () => {
    const p = example();
    expect(() => buildCaptions(p, findComposition(p, "poster")!, { text: "hi" })).toThrow(/video compositions/);
    expect(() => buildCaptions(p, findComposition(p, "reel")!, { text: Array(40).fill("word.").join(" "), duration_seconds: 1 })).toThrow(/frames/);
  });

  it("joins text-to-speech character timing into words", () => {
    const text = "Hi there. Go";
    const chars = [...text];
    const starts = chars.map((_, i) => i * 0.1);
    const ends = chars.map((_, i) => i * 0.1 + 0.08);
    expect(wordsFromAlignment({ characters: chars, character_start_times_seconds: starts, character_end_times_seconds: ends }).map((w) => [w.text, +w.start.toFixed(2), +w.end.toFixed(2)])).toEqual([
      ["Hi", 0, 0.18],
      ["there.", 0.3, 0.88],
      ["Go", 1, 1.18],
    ]);
  });

  it("times captions exactly to spoken words and leaves long pauses empty", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    const words = [
      { text: "Stop", start: 0.0, end: 0.3 },
      { text: "scrolling.", start: 0.35, end: 0.9 },
      { text: "Edit", start: 1.0, end: 1.2 },
      { text: "every", start: 1.25, end: 1.5 },
      // a 1.5 s pause
      { text: "layer.", start: 3.0, end: 3.4 },
    ];
    const { ops, ids } = buildCaptions(p, reel, { words, start_seconds: 1, words_per_caption: 2 });
    const r = apply(p, ops);
    expect(validateProject(r.project).ok).toBe(true);
    const clips = ids.map((id) => node(r.project, id));
    expect(clips.map((c) => c.type === "text" && "literal" in c.text && c.text.literal)).toEqual(["Stop scrolling.", "Edit every", "layer."]);
    // Starts when the first word is spoken (offset by start_seconds), on a frame.
    expect(clips.map((c) => c.timing!.start)).toEqual([s(1), s(2), s(4)]);
    // The first caption stays until the next one (0.1 s gap); the second leaves 0.2 s after "every" (long pause).
    expect(clips[0]!.timing!.duration).toBe(s(1));
    expect(clips[1]!.timing!.start + clips[1]!.timing!.duration).toBe(s(1 + 1.5) + s(0.2));
    expect(evaluateComposition(r.project, "reel", s(3.5)).items.filter((i) => ids.includes(i.node_id))).toHaveLength(0);
    for (const c of clips) expect(isFrameAligned(c.timing!.start, reel.kind === "video" ? reel.fps : { num: 30, den: 1 })).toBe(true);
  });
});

describe("styles and text effects", () => {
  it("every style gives a valid, undoable look to a text layer", () => {
    for (const style of STYLES) {
      const p = example();
      const headline = node(p, "reel-headline");
      if (headline.type !== "text") throw new Error("text");
      const r = apply(p, applyStyleToText(p, headline, style.id));
      expect(validateProject(r.project).ok, style.id).toBe(true);
      const back = applyPatch(r.project, r.inverse);
      if (!back.ok) throw new Error(JSON.stringify(back.issues));
      expect(node(back.project, "reel-headline"), style.id).toEqual(headline);
    }
  });

  it("switching from a boxed style to a plain one removes the box", () => {
    const p = example();
    const headline = node(p, "reel-headline");
    if (headline.type !== "text") throw new Error("text");
    const boxed = apply(p, applyStyleToText(p, headline, "news")).project;
    const h2 = node(boxed, "reel-headline");
    if (h2.type !== "text") throw new Error("text");
    expect(h2.style.box).toBeDefined();
    const plain = apply(boxed, applyStyleToText(boxed, h2, "minimal")).project;
    const h3 = node(plain, "reel-headline");
    expect(h3.type === "text" && h3.style.box).toBeUndefined();
  });

  it("a storyboard in a style uses its effects and entrance", () => {
    const p = example();
    const built = buildStoryboard(p, { title: "Five facts about the ocean", points: ["It covers 71% of Earth"], style: "neon", seconds: 6 });
    const r = apply(p, built.ops);
    const comp = findComposition(r.project, built.composition_id)!;
    const title = comp.nodes.find((n) => n.name === "Title")!;
    expect(title.type === "text" && title.style.shadow?.blur).toBeGreaterThan(0);
    expect(() => buildStoryboard(p, { title: "x", style: "nope" as never })).toThrow(/Unknown style/);
  });
});

describe("motion presets", () => {
  it("every preset gives valid keyframes on short and long clips", () => {
    for (const len of [s(0.2), s(3)]) {
      for (const m of MOTION_PRESETS) {
        const p = example();
        const reel = findComposition(p, "reel")!;
        const cta = node(p, "reel-cta");
        if (cta.type === "audio") throw new Error("visual");
        const trimmed = apply(p, [
          { op: "set_animations", node_id: "reel-cta", animations: [] },
          { op: "update_node", node_id: "reel-cta", set: { timing: { start: s(4.5), duration: len } } },
        ]).project;
        const c2 = node(trimmed, "reel-cta");
        if (c2.type === "audio") throw new Error("visual");
        const r = applyPatch(trimmed, { base_revision: trimmed.revision, ops: applyMotion(findComposition(trimmed, "reel")!, c2, m.id) });
        expect(r.ok, `${m.id} on ${len}`).toBe(true);
        expect(motionKeys(m.id, cta.transform, len, reel.kind === "video" ? reel.fps : { num: 30, den: 1 }, reel.stage).every((a) => a.keys.every((k) => k.at <= len))).toBe(true);
      }
    }
  });
});
