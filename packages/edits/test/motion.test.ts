import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, findNode, parseProject, secondsToTicks, validateProject, type PatchOp, type Project } from "@layerstage/core";
import { IN_PRESETS, LOOP_PRESETS, OUT_PRESETS, refreshMotion, setMotion } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));
function run(p: Project, ops: PatchOp[]) {
  const r = applyPatch(p, { base_revision: p.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}
const s = secondsToTicks;

describe("In, Out and Loop animations", () => {
  it("plays an In at the start, a Loop in the middle and an Out at the end, and rests between", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    const node = findNode(p, "reel-cta-bg")!.node as Exclude<ReturnType<typeof findNode>, undefined>["node"] & { type: "rect" };
    const start = node.timing!.start;
    const end = start + node.timing!.duration;
    const q = run(p, setMotion(reel, node, { in: { preset: "slide-up", seconds: 0.5 }, out: { preset: "fade", seconds: 0.5 }, loop: { preset: "pulse", seconds: 1 } }));
    expect(validateProject(q).ok).toBe(true);
    const at = (t: number) => evaluateComposition(q, "reel", t).items.find((i) => i.node_id === "reel-cta-bg");
    // Fully transparent on the first frame (so not drawn at all), then sliding up into place.
    expect(at(start)).toBeUndefined();
    const early = at(start + s(0.1))!;
    expect(early.opacity).toBeLessThan(0.5);
    expect(early.y).toBeGreaterThan(node.transform.y);
    expect(at(start + s(0.5))!.y).toBeCloseTo(node.transform.y, 0);
    expect(at(start + s(1))!.width).not.toBe(node.transform.width); // pulsing
    // The Out fade eases in, so it is mostly gone near the end and gone on the last frame.
    expect(at(end - s(0.05))?.opacity ?? 0).toBeLessThan(0.35);
    expect(at(end - 1)?.opacity ?? 0).toBeLessThan(0.02);
    expect((findNode(q, "reel-cta-bg")!.node as { motion?: unknown }).motion).toEqual({ in: { preset: "slide-up", seconds: 0.5 }, out: { preset: "fade", seconds: 0.5 }, loop: { preset: "pulse", seconds: 1 } });
  });

  it("changes one slot without losing the others, and removes all of it again", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    let node = findNode(p, "reel-logo")!.node as never as Parameters<typeof setMotion>[1];
    let q = run(p, setMotion(reel, node, { in: { preset: "pop", seconds: 0.4 }, out: { preset: "shrink", seconds: 0.4 } }));
    node = findNode(q, "reel-logo")!.node as unknown as typeof node;
    q = run(q, setMotion(findComposition(q, "reel")!, node, { in: { preset: "spin", seconds: 0.6 } }));
    node = findNode(q, "reel-logo")!.node as unknown as typeof node;
    expect(node.motion).toEqual({ in: { preset: "spin", seconds: 0.6 }, out: { preset: "shrink", seconds: 0.4 } });
    expect(node.animations!.some((a) => a.property === "rotation")).toBe(true);
    q = run(q, setMotion(findComposition(q, "reel")!, node, { in: null, out: null }));
    node = findNode(q, "reel-logo")!.node as unknown as typeof node;
    expect(node.motion).toBeUndefined();
    expect(node.animations ?? []).toEqual([]);
  });

  it("every preset makes valid keyframes on every layer type, also on very short clips", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    for (const id of ["reel-headline", "reel-logo", "reel-cta-bg", "reel-background"]) {
      const node = findNode(p, id)!.node as never as Parameters<typeof setMotion>[1];
      for (const short of [false, true]) {
        const n = short ? ({ ...node, timing: { start: 0, duration: s(0.2) } } as typeof node) : node;
        for (const preset of IN_PRESETS) run(p, setMotion(reel, n, { in: { preset: preset.id, seconds: 1 } }));
        for (const preset of OUT_PRESETS) run(p, setMotion(reel, n, { out: { preset: preset.id, seconds: 1 } }));
        for (const preset of LOOP_PRESETS) run(p, setMotion(reel, n, { loop: { preset: preset.id, seconds: 0.8 } }));
      }
    }
  });

  it("moves the Out to the new end when a clip is trimmed", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    const node = findNode(p, "reel-cta-bg")!.node as never as Parameters<typeof setMotion>[1];
    const q = run(p, setMotion(reel, node, { out: { preset: "fade", seconds: 0.5 } }));
    const n = findNode(q, "reel-cta-bg")!.node as never as Parameters<typeof setMotion>[1];
    const shorter = n.timing!.duration - s(1);
    const r = run(q, [{ op: "update_node", node_id: n.node_id, set: { timing: { start: n.timing!.start, duration: shorter } } }, ...refreshMotion(findComposition(q, "reel")!, n, shorter)]);
    const last = Math.max(...(findNode(r, "reel-cta-bg")!.node as never as typeof n).animations!.flatMap((a) => a.keys.map((k) => k.at)));
    expect(last).toBe(shorter);
  });
});
