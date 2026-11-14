import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, computeEditability, evaluateComposition, findComposition, isFrameAligned, parseProject, secondsToTicks } from "@layerstage/core";
import { buildStoryboard } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));

describe("storyboard generation", () => {
  it("builds a valid, native, editable video composition with one scene per point", () => {
    const p = example();
    const built = buildStoryboard(p, { title: "Summer sale", points: ["Up to 50% off", "Free shipping", "Ends Sunday"], cta: "Shop now" });
    const r = applyPatch(p, { base_revision: 0, ops: built.ops });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    const comp = findComposition(r.project, built.composition_id)!;
    expect(comp.kind).toBe("video");
    expect([comp.stage.width, comp.stage.height]).toEqual([1080, 1920]);
    expect(built.scenes.map((s) => s.label)).toEqual(["Title", "Point 1", "Point 2", "Point 3", "Call to action"]);
    // Scenes tile the timeline with no gaps.
    for (let i = 1; i < built.scenes.length; i++) expect(built.scenes[i]!.start_seconds).toBeCloseTo(built.scenes[i - 1]!.end_seconds, 6);
    expect(built.scenes.at(-1)!.end_seconds).toBeCloseTo(comp.kind === "video" ? comp.duration / 705_600_000 : 0, 6);
    for (const n of comp.nodes) {
      expect(computeEditability(n).container).toBe("native");
      expect(n.provenance.source).toBe("agent");
      if (n.timing && comp.kind === "video") {
        expect(isFrameAligned(n.timing.start, comp.fps)).toBe(true);
        expect(isFrameAligned(n.timing.duration, comp.fps)).toBe(true);
      }
    }
    // The brand kit is referenced, not copied: a token change restyles the generated video.
    expect(comp.nodes.some((n) => n.type === "rect" && typeof n.fill === "object" && "token" in n.fill && n.fill.token === "brand.primary")).toBe(true);
    // The title scene shows the title; the CTA scene shows the CTA.
    const atTitle = evaluateComposition(r.project, comp.composition_id, secondsToTicks(1)).items.map((i) => ("content" in i ? i.content : ""));
    expect(atTitle).toContain("Summer sale");
    const atEnd = evaluateComposition(r.project, comp.composition_id, secondsToTicks(built.scenes.at(-1)!.end_seconds - 0.2)).items.map((i) => ("content" in i ? i.content : ""));
    expect(atEnd).toContain("Shop now");
  });

  it("supports every format and links the title to shared copy on request", () => {
    for (const format of ["9:16", "4:5", "1:1", "16:9"] as const) {
      const p = example();
      const built = buildStoryboard(p, { title: "Edit every layer", format, link_headline: true, seconds: 6 });
      const r = applyPatch(p, { base_revision: 0, ops: built.ops });
      expect(r.ok, format).toBe(true);
      if (!r.ok) continue;
      const comp = findComposition(r.project, built.composition_id)!;
      const title = comp.nodes.find((n) => n.name === "Title")!;
      expect(title.type === "text" && title.text).toEqual({ variable: "headline" });
    }
  });

  it("generates unique ids when called twice", () => {
    let p = example();
    const a = buildStoryboard(p, { title: "Launch" });
    const ra = applyPatch(p, { base_revision: 0, ops: a.ops });
    if (!ra.ok) throw new Error("first");
    p = ra.project;
    const b = buildStoryboard(p, { title: "Launch" });
    expect(applyPatch(p, { base_revision: 1, ops: b.ops }).ok).toBe(true);
    expect(a.composition_id).not.toBe(b.composition_id);
  });

  it("adds the project's music bed with fades, or none on request", () => {
    const p = example();
    const built = buildStoryboard(p, { title: "Summer sale", points: ["Up to 50% off"], seconds: 6 });
    const op = built.ops[0]!;
    if (op.op !== "add_composition") throw new Error("expected add_composition");
    const music = op.composition.nodes.find((n) => n.type === "audio");
    if (!music || music.type !== "audio") throw new Error("expected a music node");
    expect([music.asset_id, music.role, music.timing]).toEqual(["music-bed", "music", { start: 0, duration: secondsToTicks(6) }]);
    expect(music.fade_in).toBe(secondsToTicks(0.5));
    expect(music.fade_out).toBe(secondsToTicks(1.5));
    expect(applyPatch(p, { base_revision: 0, ops: built.ops }).ok).toBe(true);

    const silent = buildStoryboard(p, { title: "Quiet", music: false }).ops[0]!;
    expect(silent.op === "add_composition" && silent.composition.nodes.some((n) => n.type === "audio")).toBe(false);
    expect(() => buildStoryboard(p, { title: "Wrong", music: "logo-mark" })).toThrow(/not an audio/);
  });

  it("rejects an empty title", () => {
    expect(() => buildStoryboard(example(), { title: "   " })).toThrow();
  });
});
