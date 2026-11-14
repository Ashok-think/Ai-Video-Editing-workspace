import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, parseProject, secondsToTicks, type Project } from "@layerstage/core";
import { addAudio, addComposition, addShape, addText, addVideo, animationPreset, duplicateNode, FORMAT_PRESETS, mediaMaxDuration, splitNode } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));

function apply(project: Project, ops: Parameters<typeof applyPatch>[1] extends unknown ? any : never) {
  const r = applyPatch(project, { base_revision: project.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}

describe("editor operations produce valid patches", () => {
  it("split keeps the timeline continuous and the animation visually identical", () => {
    const p = example();
    const at = secondsToTicks(0.8); // inside the headline (0.5 s to 8 s), after its 0.5 s fade
    const before = evaluateComposition(p, "reel", secondsToTicks(0.6)).items.find((i) => i.node_id === "reel-headline")!;
    const r = splitNode(p, "reel-headline", at)!;
    const next = apply(p, r.ops);
    const reel = findComposition(next, "reel")!;
    const a = reel.nodes.find((n) => n.node_id === "reel-headline")!;
    const b = reel.nodes.find((n) => n.node_id === r.id)!;
    expect(a.timing!.start + a.timing!.duration).toBe(b.timing!.start);
    expect(b.timing!.start + b.timing!.duration).toBe(secondsToTicks(8));
    // Both parts render the same as the unsplit layer at every frame (within linear sampling of one frame).
    const tpf = 705_600_000 / 30;
    for (let f = 15; f < 240; f++) {
      const id = f * tpf < at ? "reel-headline" : r.id;
      const was = evaluateComposition(p, "reel", f * tpf).items.find((i) => i.node_id === "reel-headline");
      const now = evaluateComposition(next, "reel", f * tpf).items.find((i) => i.node_id === id);
      expect(Boolean(now), `frame ${f}`).toBe(Boolean(was));
      if (was && now) {
        expect(now.opacity, `opacity frame ${f}`).toBeCloseTo(was.opacity, 6);
        expect(now.y, `y frame ${f}`).toBeCloseTo(was.y, 6);
      }
    }
    expect(before.opacity).toBeGreaterThan(0);
  });

  it("refuses to split outside the clip", () => {
    expect(splitNode(example(), "reel-cta", secondsToTicks(1))).toBeUndefined();
  });

  it("adds text and shapes with unique ids, in the open composition and at the playhead", () => {
    let p = example();
    const reel = findComposition(p, "reel")!;
    const t = addText(p, reel, "heading", secondsToTicks(2));
    p = apply(p, t.ops);
    const s = addShape(p, findComposition(p, "reel")!, "pill", secondsToTicks(2));
    p = apply(p, s.ops);
    const nodes = findComposition(p, "reel")!.nodes;
    expect(nodes.find((n) => n.node_id === t.id)!.timing!.start).toBe(secondsToTicks(2));
    expect(t.id).not.toBe(s.id);
  });

  it("duplicates a layer next to the original", () => {
    const p = example();
    const r = duplicateNode(p, "poster-cta")!;
    const next = apply(p, r.ops);
    const nodes = findComposition(next, "poster")!.nodes;
    expect(nodes.findIndex((n) => n.node_id === r.id)).toBe(nodes.findIndex((n) => n.node_id === "poster-cta") + 1);
  });

  it("animation presets are valid for every layer in the reel", () => {
    for (const preset of ["fade-in", "fade-out", "slide-up", "pop", "none"] as const) {
      let p = example();
      for (const n of findComposition(p, "reel")!.nodes) {
        const ops = animationPreset(findComposition(p, "reel")!, findComposition(p, "reel")!.nodes.find((x) => x.node_id === n.node_id)!, preset);
        // Audio layers have nothing to animate.
        expect(ops.length, n.node_id).toBe(n.type === "audio" ? 0 : 1);
        if (ops.length) p = apply(p, ops);
      }
    }
  });

  it("adds video and audio clips that fit the composition and their source", () => {
    let p = example();
    const reel = findComposition(p, "reel")!;
    const v = addVideo(p, reel, "motion-loop", secondsToTicks(2));
    p = apply(p, v.ops);
    const video = findComposition(p, "reel")!.nodes[0]!;
    expect(video.node_id).toBe(v.id);
    // From 2 s, only 6 s of the 8 s composition remain.
    expect(video.timing).toEqual({ start: secondsToTicks(2), duration: secondsToTicks(6) });
    const a = addAudio(p, findComposition(p, "reel")!, "sfx-whoosh", secondsToTicks(1));
    p = apply(p, a.ops);
    const sfx = findComposition(p, "reel")!.nodes.find((n) => n.node_id === a.id)!;
    expect(sfx.type === "audio" && sfx.role).toBe("sfx");
    // The whoosh is 0.81 s long; the clip is cut to whole frames inside it.
    expect(sfx.timing!.duration).toBe(secondsToTicks(0.8));
    expect(mediaMaxDuration(p, findComposition(p, "reel")!, sfx, 0)).toBe(p.assets["sfx-whoosh"]!.duration);
    const m = addAudio(p, findComposition(p, "reel")!, "music-bed", 0);
    p = apply(p, m.ops);
    const music = findComposition(p, "reel")!.nodes.find((n) => n.node_id === m.id)!;
    expect(music.type === "audio" && [music.role, music.volume, music.fade_in > 0]).toEqual(["music", 0.7, true]);
    expect(() => addVideo(p, findComposition(p, "poster")!, "motion-loop", 0)).toThrow(/video compositions/);
    expect(() => addAudio(p, reel, "motion-loop", 0)).toThrow(/not an audio/);
  });

  it("splits media clips so the second part continues in the source file", () => {
    const p = example();
    const at = secondsToTicks(3);
    const v = splitNode(p, "reel-background", at)!;
    const pv = apply(p, v.ops);
    const second = findComposition(pv, "reel")!.nodes.find((n) => n.node_id === v.id)!;
    expect(second.type === "video" && second.source_start).toBe(at);
    // The picture is identical either side of the cut.
    for (const t of [secondsToTicks(2.9), secondsToTicks(3), secondsToTicks(5)]) {
      const was = evaluateComposition(p, "reel", t).items.find((i) => i.node_id === "reel-background")!;
      const now = evaluateComposition(pv, "reel", t).items.find((i) => i.type === "video")!;
      expect(now.type === "video" && was.type === "video" && now.source_time).toBe(was.type === "video" && was.source_time);
    }

    const m = splitNode(p, "reel-music", secondsToTicks(4))!;
    const pm = apply(p, m.ops);
    const nodes = findComposition(pm, "reel")!.nodes;
    const first = nodes.find((n) => n.node_id === "reel-music")!;
    const rest = nodes.find((n) => n.node_id === m.id)!;
    if (first.type !== "audio" || rest.type !== "audio") throw new Error("expected audio");
    expect([first.fade_in, first.fade_out]).toEqual([secondsToTicks(0.5), 0]);
    expect([rest.fade_in, rest.fade_out, rest.source_start]).toEqual([0, secondsToTicks(1.5), secondsToTicks(4)]);
  });

  it("duplicates audio without a transform", () => {
    const p = example();
    const d = duplicateNode(p, "reel-whoosh")!;
    const next = apply(p, d.ops);
    const copy = findComposition(next, "reel")!.nodes.find((n) => n.node_id === d.id)!;
    expect(copy.type).toBe("audio");
    expect("transform" in copy).toBe(false);
  });

  it("creates new still and video compositions for every format preset", () => {
    let p = example();
    for (const preset of FORMAT_PRESETS) {
      p = apply(p, addComposition(p, "image", preset).ops);
      p = apply(p, addComposition(p, "video", preset).ops);
    }
    expect(p.compositions).toHaveLength(2 + FORMAT_PRESETS.length * 2);
  });
});
