import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, findNode, parseProject, secondsToTicks, validateProject, type PatchOp, type Project } from "@layerstage/core";
import { MOTION_PRESETS, animateComposition, applyMotion, textStyleOps, textTargets } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));
function run(p: Project, ops: PatchOp[]) {
  const r = applyPatch(p, { base_revision: p.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r;
}

describe("text style for many layers", () => {
  it("turns every text layer of a composition blue, in one patch", () => {
    const p = example();
    const { nodes, problems } = textTargets(p, { composition_ids: ["reel"] });
    expect(problems).toEqual([]);
    expect(nodes.map((n) => n.node_id).sort()).toEqual(["reel-cta", "reel-headline", "reel-subhead"]);
    const r = run(p, textStyleOps(p, nodes, { color: "#1e5bff", size_scale: 1.1, text_case: "upper" }));
    const items = evaluateComposition(r.project, "reel", secondsToTicks(7)).items.filter((i) => i.type === "text");
    expect(items.every((i) => i.type === "text" && i.color === "#1e5bff")).toBe(true);
    // The poster is untouched.
    expect(findNode(r.project, "poster-headline")!.node).toEqual(findNode(p, "poster-headline")!.node);
  });

  it("reports layers that are not text", () => {
    expect(textTargets(example(), { node_ids: ["reel-logo", "nope"] }).problems).toEqual(['"reel-logo" is an image layer, not text', 'Unknown layer "nope"']);
  });
});

describe("animation", () => {
  it("types text out letter by letter", () => {
    const p = example();
    const reel = findComposition(p, "reel")!;
    const node = findNode(p, "reel-headline")!.node;
    expect(MOTION_PRESETS.map((m) => m.id)).toContain("typewriter");
    const r = run(p, applyMotion(reel, node as never, "typewriter"));
    const start = node.timing!.start;
    const at = (s: number) => evaluateComposition(r.project, "reel", start + secondsToTicks(s)).items.find((i) => i.node_id === "reel-headline");
    const early = at(0.3);
    expect(early?.type === "text" && early.reveal).toBeGreaterThan(0);
    expect(early?.type === "text" && early.reveal).toBeLessThan(1);
    const late = at(1.6);
    expect(late?.type === "text" && late.reveal).toBeUndefined();
    // Not text: a fade instead.
    const logo = findNode(p, "reel-logo")!.node;
    expect(JSON.stringify(applyMotion(reel, logo as never, "typewriter"))).toContain('"opacity"');
  });

  it("turns a still poster into an editable animated video, layers entering one after another", () => {
    const p = example();
    const { ops, composition_id, created } = animateComposition(p, "poster", { seconds: 5 });
    expect(created).toBe(true);
    const r = run(p, ops);
    expect(validateProject(r.project).ok).toBe(true);
    const video = findComposition(r.project, composition_id)!;
    expect(video.kind).toBe("video");
    expect(video.stage.width).toBe(1080);
    expect(video.nodes.length).toBe(findComposition(p, "poster")!.nodes.length);
    const starts = video.nodes.map((n) => n.timing!.start);
    expect(starts[0]).toBe(0); // the backdrop band is there from the start
    expect(Math.max(...starts)).toBeGreaterThan(0);
    expect(video.nodes.filter((n) => "animations" in n && n.animations?.length).length).toBeGreaterThanOrEqual(5);
    // Shared copy and brand tokens stay linked, so editing the headline still updates every output.
    const headline = video.nodes.find((n) => n.name === findNode(p, "poster-headline")!.node.name)!;
    expect(headline.type === "text" && "variable" in headline.text).toBe(true);
    // At the end everything is fully shown.
    const end = evaluateComposition(r.project, composition_id, video.kind === "video" ? video.duration - 1 : 0);
    expect(end.items.every((i) => i.opacity > 0.99)).toBe(true);
  });

  it("gives every layer of a video an entrance, keeping its timing", () => {
    const p = example();
    const stripped = run(p, findComposition(p, "reel")!.nodes.filter((n) => "animations" in n && n.animations).map((n) => ({ op: "set_animations" as const, node_id: n.node_id, animations: [] }))).project;
    const { ops, created } = animateComposition(stripped, "reel");
    expect(created).toBe(false);
    expect(ops.length).toBeGreaterThanOrEqual(5);
    run(stripped, ops);
  });
});
