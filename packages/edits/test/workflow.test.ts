import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, parseProject, secondsToTicks, validateProject, type PatchOp, type Project } from "@layerstage/core";
import { addImage, addText, newProject, pasteNode, trimToPlayhead } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));
const s = secondsToTicks;

function apply(project: Project, ops: PatchOp[]) {
  const r = applyPatch(project, { base_revision: project.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}
const reelNode = (p: Project, id: string) => findComposition(p, "reel")!.nodes.find((n) => n.node_id === id)!;

describe("trim to playhead (Q and W)", () => {
  it("deletes the left part and keeps the picture and motion of the rest", () => {
    const p = example();
    const at = s(1); // inside the headline's fade (it starts at 0.5 s)
    const next = apply(p, trimToPlayhead(p, "reel-headline", at, "left")!);
    expect(reelNode(next, "reel-headline").timing).toEqual({ start: at, duration: s(7) });
    for (const t of [s(1), s(1.5), s(4)]) {
      const was = evaluateComposition(p, "reel", t).items.find((i) => i.node_id === "reel-headline")!;
      const now = evaluateComposition(next, "reel", t).items.find((i) => i.node_id === "reel-headline")!;
      expect(now.opacity).toBeCloseTo(was.opacity, 6);
      expect(now.y).toBeCloseTo(was.y, 6);
    }
  });

  it("moves a media clip's in-point and trims audio fades to fit", () => {
    const p = example();
    const v = apply(p, trimToPlayhead(p, "reel-background", s(3), "left")!);
    const video = reelNode(v, "reel-background");
    expect(video.type === "video" && [video.source_start, video.timing]).toEqual([s(3), { start: s(3), duration: s(5) }]);
    const a = apply(p, trimToPlayhead(p, "reel-music", s(1), "right")!);
    const music = reelNode(a, "reel-music");
    expect(music.type === "audio" && [music.timing!.duration, music.fade_in, music.fade_out]).toEqual([s(1), s(0.5), s(0.5)]);
    expect(validateProject(a).ok).toBe(true);
  });

  it("does nothing when the playhead is outside the clip", () => {
    expect(trimToPlayhead(example(), "reel-cta", s(1), "left")).toBeUndefined();
  });
});

describe("copy and paste", () => {
  it("pastes a layer at the playhead with a new id, and into a still without timing", () => {
    const p = example();
    const copied = reelNode(p, "reel-cta");
    const r = pasteNode(p, findComposition(p, "reel")!, copied, s(1));
    const next = apply(p, r.ops);
    const pasted = reelNode(next, r.id);
    expect(pasted.timing).toEqual({ start: s(1), duration: s(3.5) });
    expect(pasted.provenance.source).toBe("authored");
    const toPoster = pasteNode(next, findComposition(next, "poster")!, copied, 0);
    const poster = apply(next, toPoster.ops);
    const still = findComposition(poster, "poster")!.nodes.find((n) => n.node_id === toPoster.id)!;
    expect(still.timing).toBeUndefined();
    expect("animations" in still).toBe(false);
    expect(() => pasteNode(p, findComposition(p, "poster")!, reelNode(p, "reel-music"), 0)).toThrow(/video compositions/);
  });
});

describe("new projects and drops", () => {
  it("creates an empty video or poster that text can be added to at once", () => {
    const fontsFrom = example();
    const fonts = { heading: ["font-anton", fontsFrom.assets["font-anton"]!] as [string, typeof fontsFrom.assets[string]], body: ["font-inter", fontsFrom.assets["font-inter"]!] as [string, typeof fontsFrom.assets[string]] };
    const video = newProject({ kind: "video", format: "16:9", name: "My Trip", fonts, seconds: 15 });
    const comp = video.compositions[0]!;
    expect([video.project_id, comp.kind, comp.stage.width, comp.stage.height, comp.kind === "video" && comp.duration]).toEqual(["my-trip", "video", 1920, 1080, s(15)]);
    const withText = apply(video, addText(video, comp, "heading", 0).ops);
    expect(evaluateComposition(withText, comp.composition_id, s(1)).items).toHaveLength(1);
    const poster = newProject({ kind: "image", format: "4:5", name: "", fonts });
    expect([poster.name, poster.compositions[0]!.kind]).toEqual(["Untitled poster", "image"]);
  });

  it("keeps a dropped image on the stage even when dropped beside it", () => {
    const p = example();
    const poster = findComposition(p, "poster")!;
    const op = addImage(p, poster, "logo-mark", 0, { x: -300, y: 5000 }).ops[0]!;
    if (op.op !== "add_node" || op.node.type !== "image") throw new Error("expected image");
    const t = op.node.transform;
    expect(t.x).toBeGreaterThanOrEqual(0);
    expect(t.y + t.height).toBeLessThanOrEqual(poster.stage.height);
  });
});
