import { describe, expect, it } from "vitest";
import { POSTER_LAYOUTS, POSTER_TYPE_PAIRS, posterColorTokens, contrastRatio, POSTER_TEMPLATES, posterTemplate, templateSpec, planPoster, type Measure, type PosterSamplePhoto } from "../src/index.ts";

const measure: Measure = (text, _font, size, spacing) => text.length * size * 0.55 + Math.max(0, text.length - 1) * spacing;
const photo = (id: PosterSamplePhoto) => ({ id, asset_id: `sample-${id}`, width: id === "fog-valley" ? 1200 : 1600, height: id === "fog-valley" ? 1600 : 1066, credit: "Photo: someone, CC0" });

describe("poster templates", () => {
  it("are unique, use real layouts and pairings, and give each photo layout its photos", () => {
    expect(new Set(POSTER_TEMPLATES.map((t) => t.id)).size).toBe(POSTER_TEMPLATES.length);
    for (const t of POSTER_TEMPLATES) {
      const layout = POSTER_LAYOUTS.find((l) => l.id === t.layout)!;
      expect(layout).toBeDefined();
      expect(POSTER_TYPE_PAIRS[t.type_pair]).toBeDefined();
      if (layout.needs_image) expect(t.photos.length).toBeGreaterThanOrEqual(t.layout === "collage" ? 2 : 1);
      expect(t.words.headline.split(/\s+/).length).toBeLessThanOrEqual(8);
    }
    expect(posterTemplate("magazine-cover")?.layout).toBe("magazine");
    expect(posterTemplate("nope")).toBeUndefined();
  });

  it("lays out every template in every format without warnings", () => {
    for (const t of POSTER_TEMPLATES) {
      for (const format of ["4:5", "9:16", "1:1", "16:9"] as const) {
        const spec = templateSpec(t, format, t.photos.map(photo));
        expect(spec.type_pair).toBe(t.type_pair);
        const plan = planPoster(spec, "poster", measure);
        expect(plan.warnings, `${t.id} ${format}`).toEqual([]);
        expect(plan.ops.some((o) => o.op === "add_node" && (o as { node: { node_id: string } }).node.node_id === "poster-headline")).toBe(true);
      }
    }
  });

  it("puts photo layouts beside the words on wide formats", () => {
    const t = posterTemplate("landscape-hero")!;
    expect(planPoster(templateSpec(t, "16:9", t.photos.map(photo)), "poster", measure).layout).toBe("split");
    expect(planPoster(templateSpec(t, "4:5", t.photos.map(photo)), "poster", measure).layout).toBe("hero-top");
  });

  it("derives readable accent text and button colours from any brand colours", () => {
    for (const colors of [{ ink: "#111111", paper: "#FFFFFF", accent: "#FFD400" }, { ink: "#FFFFFF", paper: "#0A0A0A", accent: "#2244FF" }, { ink: "#2B1D14", paper: "#F6E7D2", accent: "#D9480F" }]) {
      const t = posterColorTokens(colors);
      expect(contrastRatio(t["brand.accent-text"]!, t["brand.paper"]!)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t["brand.cta-text"]!, t["brand.cta"]!)).toBeGreaterThanOrEqual(4.5);
      expect(t["brand.accent"]).toBe(colors.accent);
    }
  });
});
