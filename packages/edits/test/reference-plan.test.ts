import { describe, expect, it } from "vitest";
import { validateProject } from "@layerstage/core";
import { auditVariety, buildDirectedVideo, contrastRatio, paletteRoles, planFromReference, readingSeconds, type ReferenceStyle } from "../src/index.ts";
import { exampleProject } from "../../core/test/fixture.ts";

const style: ReferenceStyle = {
  shot_seconds: [1.2, 0.8, 1.6, 0.9, 1.5, 1.0],
  cuts_per_minute: 50,
  motion: 0.4,
  brightness: 0.35,
  contrast: 0.3,
  saturation: 0.6,
  warmth: 0.05,
  palette: [
    { hex: "#0f1b2d", share: 0.46, luma: 0.1, saturation: 0.67 },
    { hex: "#ff6a2b", share: 0.22, luma: 0.55, saturation: 0.83 },
    { hex: "#f4efe6", share: 0.18, luma: 0.94, saturation: 0.06 },
    { hex: "#1fb5a6", share: 0.09, luma: 0.55, saturation: 0.83 },
  ],
};
const brief = { name: "Frameline", kicker: "New", title: "Circle it. Fix it.", points: ["Comment on any frame", "The agent edits only that layer", "Everything else stays put"], stat: { value: "1", label: "layer changed" }, cta: "Try Frameline" };

describe("reference-informed plan", () => {
  it("assigns readable palette roles from the reference colours", () => {
    const r = paletteRoles(style.palette);
    expect(r.ground).toBe("#0f1b2d");
    expect(r.accent).toBe("#ff6a2b");
    expect(contrastRatio(r.ink, r.ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(r.accent_ink, r.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("follows the reference rhythm, varies every scene and passes its own audit", () => {
    const plan = planFromReference(style, brief);
    expect(plan.layouts).toEqual(["hero", "split", "card", "stripes", "ring", "cta"]);
    for (let i = 1; i < plan.layouts.length; i++) expect(plan.layouts[i]).not.toBe(plan.layouts[i - 1]);
    const transitions = plan.input.scenes.slice(1).map((s) => s.transition);
    for (let i = 1; i < transitions.length; i++) expect(transitions[i]).not.toBe(transitions[i - 1]);
    // Fast reference (50 cuts/min): hard-cut family, no dissolves.
    expect(transitions.every((t) => ["cut", "whip", "flash", "zoom"].includes(t!))).toBe(true);
    expect(plan.audit).toEqual([]);
    // Every text layer stays up long enough to read.
    for (const s of plan.input.scenes) for (const l of s.layers) if (l.type === "text") expect(s.seconds).toBeGreaterThanOrEqual(readingSeconds(l.text!));
    expect(plan.choices.map((c) => c.because).join(" ")).toContain("50 cuts/min");
  });

  it("dissolves for a slow reference and keeps a still one calm", () => {
    const plan = planFromReference({ ...style, cuts_per_minute: 8, motion: 0.05 }, brief);
    expect(plan.input.scenes.slice(1).every((s) => ["fade", "dip", "slide-up"].includes(s.transition!))).toBe(true);
    for (const s of plan.input.scenes) for (const l of s.layers) if (l.loop) {
      expect(l.loop).toBe("breathe");
      expect(s.seconds).toBeGreaterThan(3);
    }
    expect(plan.audit.filter((f) => f.code === "dead_stretch")).toEqual([]);
  });

  it("builds into a valid project of editable layers", () => {
    const project = exampleProject();
    const plan = planFromReference(style, { ...brief, music: false });
    const font = Object.keys(project.tokens).find((t) => project.tokens[t]!.type === "font")!;
    const built = buildDirectedVideo(project, plan.input, { fonts: { [font]: { token: font } }, sounds: {} });
    const comp = (built.ops[0] as { composition: { nodes: { type: string }[] } }).composition;
    expect(comp.nodes.filter((n) => n.type === "text").length).toBeGreaterThanOrEqual(8);
    expect(comp.nodes.filter((n) => n.type === "rect").length).toBeGreaterThanOrEqual(12);
    const next = { ...project, compositions: [...project.compositions, comp] } as typeof project;
    expect(validateProject(next).issues).toEqual([]);
  });

  it("flags repeated layouts, transitions and entrances", () => {
    const scene = { seconds: 2, transition: "cut" as const, layers: [{ type: "text" as const, role: "title" as const, text: "Same", enter: "rise" }] };
    const codes = auditVariety({ scenes: [scene, scene, scene] }).map((f) => f.code);
    expect(codes).toContain("repeated_layout");
    expect(codes).toContain("repeated_transition");
    expect(codes).toContain("repeated_entrance");
  });
});
