import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, findNode, parseProject, type PatchOp, type Project } from "@layerstage/core";
import { alignNodes, deleteNodes, duplicateNodes } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));
const box = (p: Project, id: string) => {
  const n = findNode(p, id)!.node;
  return "transform" in n ? [n.transform.x, n.transform.y, n.transform.width, n.transform.height] : [];
};
function run(p: Project, ops: PatchOp[]) {
  const r = applyPatch(p, { base_revision: p.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r;
}

describe("editing several layers", () => {
  it("duplicates several layers in one patch with unique ids, and undoes it in one step", () => {
    const p = example();
    const { ops, ids } = duplicateNodes(p, ["poster-cta-bg", "poster-cta", "poster-cta-bg"]);
    expect(ids).toEqual(["poster-cta-bg-copy", "poster-cta-copy", "poster-cta-bg-copy-2"]);
    const r = run(p, ops);
    expect(box(r.project, "poster-cta-copy")).toEqual([104, 1184, 440, 110]);
    expect(run(r.project, r.inverse.ops).project.compositions[0]!.nodes.length).toBe(p.compositions[0]!.nodes.length);
  });

  it("deletes several layers at once", () => {
    const p = example();
    const r = run(p, deleteNodes(p, ["poster-cta", "poster-cta-bg", "poster-cta"]));
    expect(findNode(r.project, "poster-cta")).toBeUndefined();
    expect(findNode(r.project, "poster-cta-bg")).toBeUndefined();
  });

  it("aligns several layers to the box around them, and one layer to the stage", () => {
    const p = example();
    const ids = ["poster-logo", "poster-cta-bg"];
    expect(box(run(p, alignNodes(p, ids, "right")).project, "poster-logo")).toEqual([370, 80, 150, 150]);
    expect(box(run(p, alignNodes(p, ids, "bottom")).project, "poster-logo")).toEqual([80, 1120, 150, 150]);
    const centred = run(p, alignNodes(p, ["poster-logo"], "center")).project;
    expect(box(centred, "poster-logo")).toEqual([465, 80, 150, 150]);
    // Already aligned: nothing to do.
    expect(alignNodes(p, ids, "left")).toEqual([]);
  });

  it("distributes three or more layers evenly and leaves audio and locked layers alone", () => {
    const p = example();
    const ops = alignNodes(p, ["poster-logo", "poster-subhead", "poster-cta-bg"], "distribute-y");
    const r = run(p, ops).project;
    // Logo 80–230 and button 1160–1270 stay; the subhead moves to the middle of the gap.
    const gapTop = box(r, "poster-subhead")[1]! - 230;
    const gapBottom = 1160 - (box(r, "poster-subhead")[1]! + 130);
    expect(Math.abs(gapTop - gapBottom)).toBeLessThanOrEqual(1);
    expect(alignNodes(p, ["poster-logo", "poster-cta-bg"], "distribute-x")).toEqual([]);
    expect(alignNodes(p, ["reel-music"], "left")).toEqual([]);
    const locked = run(p, [{ op: "update_node", node_id: "poster-logo", set: { locked: true } }]).project;
    expect(alignNodes(locked, ["poster-logo"], "center")).toEqual([]);
  });
});

describe("timeline keyframes", () => {
  it("moves and deletes all keys at one time", async () => {
    const { keyTimes, moveKeyframe, deleteKeyframe } = await import("../src/index.ts");
    const p = example();
    const n = findNode(p, "reel-headline")!.node;
    const times = keyTimes("animations" in n ? n.animations : undefined);
    expect(times.length).toBeGreaterThanOrEqual(2);
    const moved = run(p, moveKeyframe(p, "reel-headline", times[0]!, times[0]! + 1_000_000)).project;
    expect(keyTimes((findNode(moved, "reel-headline")!.node as unknown as { animations: never }).animations)).toContain(times[0]! + 1_000_000);
    const gone = run(p, deleteKeyframe(p, "reel-headline", times[0]!)).project;
    expect(keyTimes((findNode(gone, "reel-headline")!.node as unknown as { animations: never }).animations)).not.toContain(times[0]!);
    // Onto another key of the same property: refused.
    expect(moveKeyframe(p, "reel-headline", times[0]!, times[1]!)).toEqual([]);
  });

  it("inspector keys: one key holds a value, later edits of a keyed property set a key at the playhead", async () => {
    const { setKeyAt, removeKeyAt, neighbourKey, keyedTransformOps, transformAt } = await import("../src/index.ts");
    let p = example();
    const id = "reel-headline";
    const node = () => findNode(p, id)!.node as Extract<ReturnType<typeof findNode>, object>["node"] & { animations?: never[]; transform: { x: number; y: number } };
    // Start from no x animation.
    const start = (node() as unknown as { animations?: { property: string }[] }).animations?.filter((a) => a.property !== "x");
    p = run(p, [{ op: "set_animations", node_id: id, animations: (start ?? []) as never }]).project;
    p = run(p, [{ op: "set_animations", node_id: id, animations: setKeyAt(node().animations, "x", 0, 100) }]).project;
    expect(transformAt(node() as never, 5_000_000_000).x).toBe(100);
    // x now has keys: a change at 1 s adds a key there; width can't be keyed, so it changes the layer.
    const at = 705_600_000;
    const ops = keyedTransformOps(node() as never, at, { x: 300, width: 500 });
    expect(ops.map((o) => o.op).sort()).toEqual(["set_animations", "update_node"]);
    p = run(p, ops).project;
    expect((node().transform as unknown as { width: number }).width).toBe(500);
    expect(transformAt(node() as never, at).x).toBe(300);
    expect(transformAt(node() as never, at / 2).x).toBeGreaterThan(100);
    expect(neighbourKey(node().animations, "x", at, -1)).toBe(0);
    expect(neighbourKey(node().animations, "x", 0, 1)).toBe(at);
    const left = removeKeyAt(removeKeyAt(node().animations, "x", 0), "x", at);
    expect(left.some((a) => a.property === "x")).toBe(false);
  });
});
