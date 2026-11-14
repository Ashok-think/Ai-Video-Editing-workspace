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
