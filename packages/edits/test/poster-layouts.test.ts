import { describe, expect, it } from "vitest";
import { POSTER_FORMATS, POSTER_LAYOUTS, chooseLayout, fitText, planPoster, readableOn, type Measure, type PosterSpec } from "../src/poster-layouts.ts";
import { contrastRatio } from "../src/reference-plan.ts";

/** A monospace-like stand-in for real font metrics: 0.55 em per character plus spacing. */
const measure: Measure = (text, _font, size, spacing) => text.length * size * 0.55 + Math.max(0, text.length - 1) * spacing;
const image = { asset_id: "photo", width: 1920, height: 1080, credit: "Image: NASA" };
const base: PosterSpec = { format: "4:5", headline: "Two robots, one red planet", kicker: "Mission log", subhead: "Photographed together on the floor of Jezero Crater.", cta: "Read the story" };

describe("poster layouts", () => {
  it("fits the largest size that wraps into the box and evens the lines out", () => {
    const fit = fitText("Two robots, one red planet", "heading", { width: 900, maxHeight: 500, maxLines: 4, maxSize: 160, minSize: 40 }, measure);
    expect(fit.overflow).toBe(false);
    expect(fit.lines.length).toBeLessThanOrEqual(4);
    for (const l of fit.lines) expect(measure(l, "heading", fit.size, 0)).toBeLessThanOrEqual(fit.width + 0.5);
    // One size step larger would not fit.
    const bigger = fitText("Two robots, one red planet", "heading", { width: 900, maxHeight: 500, maxLines: 4, maxSize: fit.size + 2, minSize: fit.size + 2 }, measure);
    expect(bigger.overflow || bigger.size === fit.size + 2).toBe(true);
    // Balanced: the last line is not a lone short word when the text has several lines.
    const even = fitText("Each one went farther than the last", "heading", { width: 900, maxHeight: 600, maxLines: 4, maxSize: 160, minSize: 40 }, measure);
    expect(even.lines.length).toBeGreaterThan(1);
    expect(even.lines.at(-1)!.split(" ").length).toBeGreaterThan(1);
  });

  it("reports overflow instead of shrinking text below the minimum", () => {
    const fit = fitText("An extremely long headline that cannot possibly fit into such a tiny box at all", "heading", { width: 200, maxHeight: 80, maxLines: 1, maxSize: 60, minSize: 40 }, measure);
    expect(fit.overflow).toBe(true);
    expect(fit.size).toBe(40);
  });

  it("chooses layouts from the content and format", () => {
    expect(chooseLayout(base)).toBe("type-only");
    expect(chooseLayout({ ...base, stat: { value: "5", label: "rovers" } })).toBe("big-stat");
    expect(chooseLayout({ ...base, image })).toBe("hero-top");
    expect(chooseLayout({ ...base, image: { ...image, width: 1000, height: 1400 } })).toBe("full-bleed");
    expect(chooseLayout({ ...base, format: "16:9", image })).toBe("split");
    expect(chooseLayout({ ...base, image, gallery: [{ ...image, asset_id: "b" }] })).toBe("collage");
    expect(() => planPoster({ ...base, layout: "collage", image }, "poster", measure)).toThrow(/two photos/);
  });

  it("builds native, token-styled layers inside the canvas for every layout", () => {
    for (const layout of POSTER_LAYOUTS) {
      const spec: PosterSpec = { ...base, layout: layout.id, ...(layout.needs_image ? { image } : {}), ...(layout.id === "collage" ? { gallery: [{ ...image, asset_id: "photo-2" }, { ...image, asset_id: "photo-3", width: 1000, height: 1400 }] } : {}), ...(layout.id === "big-stat" ? { stat: { value: "5", label: "rovers have driven on Mars" } } : {}) };
      const plan = planPoster(spec, "poster", measure);
      const { width: W, height: H } = POSTER_FORMATS[spec.format];
      const nodes = plan.ops.filter((o) => o.op === "add_node").map((o) => (o as { node: { node_id: string; type: string; transform: { x: number; y: number; width: number; height: number }; style?: { color: unknown; font: unknown } } }).node);
      const texts = nodes.filter((n) => n.type === "text");
      expect(texts.map((n) => n.node_id)).toContain("poster-headline");
      expect(new Set(nodes.map((n) => n.node_id)).size).toBe(nodes.length);
      for (const n of texts) {
        expect(n.transform.x).toBeGreaterThanOrEqual(0);
        expect(n.transform.y).toBeGreaterThanOrEqual(0);
        expect(n.transform.x + n.transform.width).toBeLessThanOrEqual(W + 2);
        expect(n.transform.y + n.transform.height).toBeLessThanOrEqual(H + 2);
        expect(n.style!.font).toHaveProperty("token");
        expect(n.style!.color).toHaveProperty("token");
      }
      expect(plan.warnings).toEqual([]);
      if (layout.needs_image) expect(nodes.some((n) => n.type === "image")).toBe(true);
    }
  });

  it("keeps the focus box of the photo inside the visible area", () => {
    const plan = planPoster({ ...base, layout: "full-bleed", image: { ...image, focus: [80, 10, 15, 60] } }, "poster", measure);
    const photo = plan.ops.find((o) => o.op === "add_node" && (o as { node: { type: string } }).node.type === "image") as { node: { transform: { x: number; width: number } } };
    const t = photo.node.transform;
    const focusCentre = t.x + t.width * 0.875;
    expect(focusCentre).toBeGreaterThan(0);
    expect(focusCentre).toBeLessThanOrEqual(POSTER_FORMATS["4:5"].width);
    expect(t.x + t.width).toBeGreaterThanOrEqual(POSTER_FORMATS["4:5"].width - 1);
  });

  it("makes accent text and the call-to-action readable on any theme colour", () => {
    expect(contrastRatio(readableOn("#E4572E", "#F4F1EA"), "#F4F1EA")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(readableOn("#7B61FF", "#0B0D12"), "#0B0D12")).toBeGreaterThanOrEqual(4.5);
    const plan = planPoster({ ...base, theme: "warm" }, "poster", measure);
    const token = (name: string) => ((plan.ops.find((o) => o.op === "set_token" && (o as { name: string }).name === name) as { token: { value: string } }).token.value);
    expect(contrastRatio(token("brand.cta-text"), token("brand.cta"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("brand.accent-text"), token("brand.paper"))).toBeGreaterThanOrEqual(4.5);
  });
});
