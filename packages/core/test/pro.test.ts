import { describe, expect, it } from "vitest";
import { aspectOf, normalizeManifest, proTarget, summarizeTrace, targetMismatches, validateManifest } from "../src/index.ts";

describe("Pro target", () => {
  it("derives the size from the aspect ratio and reports every mismatch", () => {
    const t = proTarget({ composition_id: "reel", aspect: "9:16", duration_seconds: 20, category: "reel_short" });
    expect(t).toMatchObject({ width: 1080, height: 1920, fps: 30, output: "instagram_reel" });
    expect(proTarget({ composition_id: "p", aspect: "4:5", duration_seconds: 10, category: "product_ad" })).toMatchObject({ width: 1080, height: 1350 });
    expect(targetMismatches(t, { width: 1920, height: 1080, fps: 25, duration_seconds: 15 })).toHaveLength(3);
    expect(targetMismatches(t, { width: 1080, height: 1920, fps: 30, duration_seconds: 20.03 })).toEqual([]);
    expect(aspectOf(1920, 1080)).toBe("16:9");
    expect(aspectOf(1000, 700)).toBeUndefined();
  });

  it("summarises a trace", () => {
    const s = summarizeTrace([
      { at: "", tool: "video_build", ok: false, ms: 0 },
      { at: "", tool: "production_render_scene", ok: true, ms: 1 },
      { at: "", tool: "production_import", ok: false, ms: 1, detail: "bad box" },
    ]);
    expect(s).toMatchObject({ native_builders_tried: ["video_build"], pro_tools_used: ["production_render_scene"], scenes_rendered: 1, last_error: "bad box" });
    expect(s.imported).toBeUndefined();
  });
});

describe("manifest normalising", () => {
  it("fixes unambiguous slips and leaves the rest to validation", () => {
    const m = {
      format: "layerstage.production", version: 1, title: "x", stage: { width: 100, height: 100, fps: 30 }, duration: "2", producer: { agent: "a", tools: [] }, sources: [],
      scenes: [{ id: "s", name: "s", type: "creative", renderer: "html", source_dir: "scenes/s", technique: "canvas", start: 0, duration: 2, params: [{ key: "c", label: "C", type: "color", default: "#fff" }] }],
      texts: [{ id: "t", role: "title", text: "Hi", start: "0", duration: 1, box: ["10%", "20", 80, "10"], color: "#ffffffcc" }],
      audio: [],
    };
    const n = normalizeManifest(m) as typeof m;
    expect(n.texts[0]!.box).toEqual([10, 20, 80, 10]);
    expect(n.texts[0]!.color).toBe("#ffffff");
    expect((n.scenes[0] as { entry?: string }).entry).toBe("index.html");
    expect(validateManifest(m).ok).toBe(true);
    expect(validateManifest({ ...m, texts: [{ ...m.texts[0], color: "white" }] }).ok).toBe(false);
  });
});
