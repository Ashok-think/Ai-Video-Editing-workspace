import { describe, expect, it } from "vitest";
import { computeEditability, evaluateComposition, findNode, secondsToTicks, summarizeProject } from "../src/index.ts";
import { exampleProject } from "./fixture.ts";

describe("evaluation", () => {
  it("is deterministic", () => {
    const p = exampleProject();
    const a = evaluateComposition(p, "reel", secondsToTicks(0.25));
    const b = evaluateComposition(p, "reel", secondsToTicks(0.25));
    expect(a).toEqual(b);
  });

  it("samples keyframes and respects timing", () => {
    const p = exampleProject();
    const at = (s: number) => evaluateComposition(p, "reel", secondsToTicks(s)).items;
    // The headline starts at 0.5 s.
    expect(at(0.4).some((i) => i.node_id === "reel-headline")).toBe(false);
    // Logo fades in from opacity 0 over 0.5 s, so it is absent at t=0 and fully visible later.
    expect(at(0).some((i) => i.node_id === "reel-logo")).toBe(false);
    expect(at(1).find((i) => i.node_id === "reel-logo")?.opacity).toBe(1);
    const mid = at(0.25).find((i) => i.node_id === "reel-logo")!.opacity;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    // The accent block slides up from y=1920 to y=1260.
    expect(at(0.3).find((i) => i.node_id === "reel-accent")!.y).toBeGreaterThan(1260);
    expect(at(2).find((i) => i.node_id === "reel-accent")!.y).toBe(1260);
    // Scale animation scales around the centre.
    const cta = at(4.5).find((i) => i.node_id === "reel-cta-bg")!;
    expect(cta.width).toBeCloseTo(300);
    expect(cta.x + cta.width / 2).toBeCloseTo(290 + 250);
  });
});

describe("editability levels are reported per axis (C2)", () => {
  it("a mirrored layer is drawn flipped; others are not marked", () => {
    const p = exampleProject();
    const node = findNode(p, "reel-cta-bg")!.node as { transform: { flip_x?: boolean } };
    node.transform.flip_x = true;
    const items = evaluateComposition(p, "reel", secondsToTicks(5)).items;
    expect(items.find((i) => i.node_id === "reel-cta-bg")?.flip_x).toBe(true);
    expect(items.find((i) => i.node_id === "reel-background")?.flip_x).toBeUndefined();
  });

  it("native text is native on every axis", () => {
    const e = computeEditability(findNode(exampleProject(), "poster-headline")!.node);
    expect([e.container, e.inner_content]).toEqual(["native", "native"]);
  });

  it("a raster image is a native container with flattened pixels", () => {
    const e = computeEditability(findNode(exampleProject(), "poster-logo")!.node);
    expect(e.container).toBe("native");
    expect(e.inner_content).toBe("flattened");
    expect(e.properties.pixels).toBe("flattened");
    expect(e.properties.transform).toBe("native");
  });

  it("recognised text is real text with an approximate style", () => {
    const node = structuredClone(findNode(exampleProject(), "poster-headline")!.node);
    node.provenance = { source: "ai_reconstructed", tool: "ocr", confidence: 0.8 };
    const e = computeEditability(node);
    expect(e.properties.text).toBe("native");
    expect(e.properties["style.font"]).toBe("ai_reconstructed");
  });

  it("the summary tells agents where shared values are used", () => {
    const s = summarizeProject(exampleProject());
    expect(s.variables.find((v) => v.name === "headline")?.used_in).toEqual(["poster", "reel"]);
    expect(s.tokens.find((t) => t.name === "brand.primary")?.used_in).toEqual(["poster", "reel"]);
  });
});
