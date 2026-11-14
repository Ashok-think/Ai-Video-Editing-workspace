import { describe, expect, it } from "vitest";
import {
  applyPatch,
  contentHash,
  evaluateComposition,
  secondsToTicks,
  type DisplayText,
  type Project,
} from "../src/index.ts";
import { exampleProject } from "./fixture.ts";

function nodeHashes(project: Project) {
  return new Map(project.compositions.flatMap((c) => c.nodes.map((n) => [n.node_id, contentHash(n)] as const)));
}

function textOf(project: Project, compositionId: string, nodeId: string, tick = 0) {
  const item = evaluateComposition(project, compositionId, tick).items.find((i) => i.node_id === nodeId) as DisplayText | undefined;
  return item?.content;
}

function mustApply(project: Project, patch: unknown) {
  const result = applyPatch(project, patch);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result;
}

describe("cross-media edits (audit section 5 pass criteria)", () => {
  it("one headline change updates both the poster and the reel", () => {
    const before = exampleProject();
    const result = mustApply(before, {
      base_revision: 0,
      ops: [{ op: "set_variable", name: "headline", variable: { type: "text", value: "Launch day" } }],
    });
    const late = secondsToTicks(6); // inside the reel headline's timing
    expect(textOf(result.project, "poster", "poster-headline")).toBe("Launch day");
    expect(textOf(result.project, "reel", "reel-headline", late)).toBe("Launch day");
    expect(result.diff.variables).toEqual(["headline"]);
    expect(result.diff.affected_compositions).toEqual(["poster", "reel"]);
    // The variable changed, but no node definition did.
    expect(result.diff.nodes.changed).toEqual([]);
    expect([...nodeHashes(result.project)]).toEqual([...nodeHashes(before)]);
  });

  it("one brand colour change updates both outputs", () => {
    const before = exampleProject();
    const result = mustApply(before, {
      base_revision: 0,
      ops: [{ op: "set_token", name: "brand.primary", token: { type: "color", value: "#2255ff" } }],
    });
    const posterBand = evaluateComposition(result.project, "poster").items.find((i) => i.node_id === "poster-band");
    const reelAccent = evaluateComposition(result.project, "reel", secondsToTicks(2)).items.find((i) => i.node_id === "reel-accent");
    expect(posterBand && "fill" in posterBand && posterBand.fill).toBe("#2255ff");
    expect(reelAccent && "fill" in reelAccent && reelAccent.fill).toBe("#2255ff");
    expect(result.diff.affected_compositions).toEqual(["poster", "reel"]);
  });

  it("changing the poster layout does not touch the reel", () => {
    const before = exampleProject();
    const result = mustApply(before, {
      base_revision: 0,
      ops: [{ op: "update_node", node_id: "poster-headline", set: { transform: { x: 120, y: 600 }, style: { size: 140 } } }],
    });
    expect(result.diff.nodes.changed).toEqual(["poster-headline"]);
    expect(result.diff.affected_compositions).toEqual(["poster"]);
    const hb = nodeHashes(before);
    const ha = nodeHashes(result.project);
    for (const [id, hash] of hb) if (id !== "poster-headline") expect(ha.get(id), id).toBe(hash);
    const reelBefore = before.compositions.find((c) => c.composition_id === "reel");
    const reelAfter = result.project.compositions.find((c) => c.composition_id === "reel");
    expect(contentHash(reelAfter)).toBe(contentHash(reelBefore));
  });
});

describe("atomic, revision-checked patches", () => {
  it("increments the revision by exactly one", () => {
    const result = mustApply(exampleProject(), { base_revision: 0, ops: [{ op: "update_node", node_id: "poster-band", set: { hidden: true } }] });
    expect(result.revision).toBe(1);
    expect(result.project.revision).toBe(1);
  });

  it("renames the project and undoes the rename", () => {
    const before = exampleProject();
    const r = mustApply(before, { base_revision: 0, ops: [{ op: "set_project_name", name: "  Summer sale  " }] });
    expect(r.project.name).toBe("Summer sale");
    expect(mustApply(r.project, r.inverse).project.name).toBe(before.name);
    expect(applyPatch(before, { base_revision: 0, ops: [{ op: "set_project_name", name: "   " }] }).ok).toBe(false);
  });

  it("rejects a stale base revision without changing anything", () => {
    const p = exampleProject();
    const result = applyPatch(p, { base_revision: 3, ops: [{ op: "update_node", node_id: "poster-band", set: { hidden: true } }] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("conflict");
    expect(result.current_revision).toBe(0);
    expect(contentHash(p)).toBe(contentHash(exampleProject()));
  });

  it("applies all operations or none", () => {
    const p = exampleProject();
    const result = applyPatch(p, {
      base_revision: 0,
      ops: [
        { op: "set_variable", name: "headline", variable: { type: "text", value: "Changed" } },
        { op: "update_node", node_id: "does-not-exist", set: { hidden: true } },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("op_failed");
    expect(result.issues[0]).toMatchObject({ code: "unknown_node", path: ["ops", 1] });
    expect(p.variables.headline?.value).toBe("Edit every layer");
  });

  it("rejects an edit that would leave the project invalid", () => {
    const result = applyPatch(exampleProject(), { base_revision: 0, ops: [{ op: "remove_token", name: "brand.primary" }] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("invalid_result");
    expect(result.issues.every((i) => i.code === "unknown_token")).toBe(true);
  });

  it("rejects properties that do not apply to the node type", () => {
    const result = applyPatch(exampleProject(), { base_revision: 0, ops: [{ op: "update_node", node_id: "poster-band", set: { text: { literal: "x" } } }] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.code).toBe("property_not_applicable");
  });

  it("rejects malformed patches with structured errors", () => {
    const result = applyPatch(exampleProject(), { base_revision: 0, ops: [{ op: "delete_everything" }] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("invalid_patch");
  });
});

describe("undo through inverse patches", () => {
  const cases: [string, unknown[]][] = [
    ["variable", [{ op: "set_variable", name: "headline", variable: { type: "text", value: "X" } }]],
    ["new variable", [{ op: "set_variable", name: "footer", variable: { type: "text", value: "Y" } }]],
    ["token", [{ op: "set_token", name: "brand.ink", token: { type: "color", value: "#000000" } }]],
    ["font swap", [{ op: "set_token", name: "font.heading", token: { type: "font", asset_id: "font-archivo-black" } }]],
    ["transform and style", [{ op: "update_node", node_id: "poster-headline", set: { transform: { x: 1, rotation: 5 }, style: { size: 99 } } }]],
    ["set and unset", [{ op: "update_node", node_id: "reel-headline", set: { hidden: true }, unset: ["timing"] }]],
    ["remove node", [{ op: "remove_node", node_id: "poster-subhead" }]],
    ["reorder", [{ op: "reorder_node", node_id: "poster-band", index: 4 }]],
    ["animations", [{ op: "set_animations", node_id: "reel-logo", animations: [] }]],
    ["composition", [{ op: "update_composition", composition_id: "reel", set: { name: "Story", stage: { background: "#123456" } } }]],
    ["remove composition", [{ op: "remove_composition", composition_id: "poster" }]],
    [
      "add composition",
      [
        {
          op: "add_composition",
          composition: { composition_id: "square", name: "Square", kind: "image", stage: { width: 1080, height: 1080, background: { token: "brand.paper" } }, nodes: [] },
        },
      ],
    ],
    [
      "several",
      [
        { op: "set_variable", name: "cta", variable: { type: "text", value: "Join" } },
        { op: "update_node", node_id: "poster-cta-bg", set: { radius: 0 } },
        { op: "remove_node", node_id: "reel-cta" },
      ],
    ],
  ];

  for (const [label, ops] of cases) {
    it(`restores the exact project content: ${label}`, () => {
      const original = exampleProject();
      const forward = mustApply(original, { base_revision: 0, ops });
      const back = mustApply(forward.project, forward.inverse);
      expect(back.revision).toBe(2);
      const strip = (p: Project) => ({ ...p, revision: 0 });
      expect(contentHash(strip(back.project))).toBe(contentHash(strip(original)));
    });
  }
});
