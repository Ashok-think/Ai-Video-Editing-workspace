import { describe, expect, it } from "vitest";
import {
  applyPatch,
  buildEditRequest,
  checkPatchScope,
  evaluateComposition,
  markContains,
  pickTargets,
  privateVariables,
  resolveMarkTargets,
  secondsToTicks,
  type DisplayItem,
  type ReviewComment,
  type ReviewMark,
} from "../src/index.ts";
import { exampleProject } from "./fixture.ts";

/** A hand-drawn loop around a box: an ellipse with some wobble, like a mouse circle. */
function circleAround(item: Pick<DisplayItem, "x" | "y" | "width" | "height">, pad = 30): ReviewMark {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const rx = item.width / 2 + pad;
  const ry = item.height / 2 + pad;
  const points: [number, number][] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const wobble = 1 + 0.04 * Math.sin(a * 5);
    points.push([cx + Math.cos(a) * rx * wobble, cy + Math.sin(a) * ry * wobble]);
  }
  return { kind: "circle", points };
}

describe("frame review marks", () => {
  it("tests points against a closed loop and a box", () => {
    const loop: ReviewMark = { kind: "circle", points: [[0, 0], [100, 0], [100, 100], [0, 100]] };
    expect(markContains(loop, 50, 50)).toBe(true);
    expect(markContains(loop, 150, 50)).toBe(false);
    const box: ReviewMark = { kind: "box", points: [[10, 10], [20, 30]] };
    expect(markContains(box, 15, 25)).toBe(true);
    expect(markContains(box, 25, 25)).toBe(false);
  });

  it("resolves a circle to the layer it surrounds, not the background", () => {
    const project = exampleProject();
    const tick = secondsToTicks(2);
    const list = evaluateComposition(project, "reel", tick);
    const text = list.items.filter((i) => i.type === "text" && i.opacity > 0.5).at(-1)!;
    expect(text).toBeDefined();
    const candidates = resolveMarkTargets(project, "reel", tick, circleAround(text));
    expect(candidates[0]!.node_id).toBe(text.node_id);
    expect(candidates[0]!.coverage).toBeGreaterThan(0.9);
    expect(pickTargets(candidates)).toContain(text.node_id);
    // A full-frame background under the circle never wins.
    const bg = list.items.find((i) => i.width >= list.width && i.height >= list.height);
    if (bg) expect(pickTargets(candidates)[0]).not.toBe(bg.node_id);
  });

  it("ignores layers that are not on screen at that frame", () => {
    const project = exampleProject();
    const list = evaluateComposition(project, "reel", 0);
    const shown = new Set(list.items.map((i) => i.node_id));
    const offscreen = project.compositions.find((c) => c.composition_id === "reel")!.nodes.find((n) => n.type !== "audio" && !shown.has(n.node_id));
    if (!offscreen || offscreen.type === "audio") return;
    const candidates = resolveMarkTargets(project, "reel", 0, circleAround(offscreen.transform));
    expect(candidates.map((c) => c.node_id)).not.toContain(offscreen.node_id);
  });
});

describe("edit scope", () => {
  const scope = { node_ids: ["a"], variables: ["only-a"] };
  it("allows changes to the target and its private copy", () => {
    expect(checkPatchScope([{ op: "update_node", node_id: "a", set: { name: "A" } }, { op: "set_variable", name: "only-a", variable: { type: "text", value: "x" } }], scope)).toEqual([]);
  });
  it("rejects other layers, shared copy, tokens and composition settings", () => {
    const v = checkPatchScope(
      [
        { op: "update_node", node_id: "b", set: { name: "B" } },
        { op: "set_variable", name: "headline", variable: { type: "text", value: "x" } },
        { op: "set_token", name: "brand.primary", token: { type: "color", value: "#ff0000" } },
        { op: "update_composition", composition_id: "reel", set: { name: "x" } },
        { op: "remove_node", node_id: "c" },
      ],
      scope,
    );
    expect(v.map((x) => x.op_index)).toEqual([0, 1, 2, 3, 4]);
  });
  it("rejects an update_node with nothing to set, and says what shape to use", () => {
    const v = checkPatchScope([{ op: "update_node", node_id: "a" }], scope);
    expect(v).toHaveLength(1);
    expect(v[0]!.reason).toContain('"set"');
  });
  it("treats a variable as private only when every user is a target", () => {
    const project = exampleProject();
    const users = project.compositions.flatMap((c) => c.nodes).filter((n) => n.type === "text" && "variable" in n.text && n.text.variable === "headline");
    expect(users.length).toBeGreaterThan(1);
    expect(privateVariables(project, [users[0]!.node_id])).not.toContain("headline");
    expect(privateVariables(project, users.map((u) => u.node_id))).toContain("headline");
  });
});

describe("edit request", () => {
  it("describes the frame, the target, what else is on screen and the scope", () => {
    const project = exampleProject();
    const tick = secondsToTicks(2);
    const list = evaluateComposition(project, "reel", tick);
    const text = list.items.filter((i) => i.type === "text" && i.opacity > 0.5).at(-1)!;
    const mark = circleAround(text);
    const targets = pickTargets(resolveMarkTargets(project, "reel", tick, mark));
    const comment: ReviewComment = { comment_id: "c-test", composition_id: "reel", tick, mark, text: "Make this yellow", author: { kind: "person", name: "You" }, created_at: new Date(0).toISOString(), base_revision: project.revision, targets, status: "open" };
    const req = buildEditRequest(project, comment);
    expect(req.format).toBe("layerstage.edit-request");
    expect(req.at.seconds).toBe(2);
    // formatTimecode is minutes:seconds:frames.
    expect(req.at.timecode).toBe("00:02:00");
    expect(req.at.frame).toBe(60);
    expect(req.targets[0]!.node_id).toBe(text.node_id);
    expect(req.targets[0]!.bounds_at_frame).toBeDefined();
    expect(req.on_screen.map((o) => o.node_id)).not.toContain(text.node_id);
    expect(req.scope.node_ids).toEqual(targets);
    expect(req.prompt).toContain("Make this yellow");
    expect(req.prompt).toContain(text.node_id);
    // The exact op shape, filled with current values, applies as-is (and changes nothing yet).
    expect(req.example_ops[0]).toMatchObject({ op: "update_node", node_id: text.node_id, set: { style: {} } });
    expect(req.prompt).toContain('"op":"update_node"');
    const r = applyPatch(project, { base_revision: project.revision, ops: req.example_ops });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.diff.nodes.changed).toEqual([]);
  });

  it("an in-scope patch built from the request applies cleanly", () => {
    const project = exampleProject();
    const tick = secondsToTicks(2);
    const text = evaluateComposition(project, "reel", tick).items.filter((i) => i.type === "text" && i.opacity > 0.5).at(-1)!;
    const ops = [{ op: "update_node" as const, node_id: text.node_id, set: { style: { color: "#ffd400" } } }];
    expect(checkPatchScope(ops, { node_ids: [text.node_id], variables: [] })).toEqual([]);
    const r = applyPatch(project, { base_revision: project.revision, ops });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.diff.nodes.changed).toEqual([text.node_id]);
  });
});
