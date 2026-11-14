import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, parseProject, secondsToTicks, type Project } from "@layerstage/core";
import { addComposition, addShape, addText, animationPreset, duplicateNode, FORMAT_PRESETS, splitNode } from "../src/index.ts";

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
      for (const n of findComposition(p, "reel")!.nodes) p = apply(p, animationPreset(findComposition(p, "reel")!, findComposition(p, "reel")!.nodes.find((x) => x.node_id === n.node_id)!, preset));
    }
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
