import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { secondsToTicks, type Project } from "@layerstage/core";
import { copySceneTextEvidence, readSceneTextEvidence, reviewSceneTextEvidence, type SceneTextReport } from "../src/scene-text-evidence.ts";
import { qualityReview } from "../src/quality-director.ts";
import { ProjectStore } from "../src/store.ts";
import { tempProject } from "./helpers.ts";

const dirs: string[] = [];
const T = secondsToTicks;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
afterAll(async () => { for (const dir of dirs) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

function inspection(): SceneTextReport {
  const bounds = { x: 10, y: 20, width: 80, height: 30 };
  const findings: SceneTextReport["findings"] = [
    { kind: "clipped_text", basis: "technical", severity: "fix", frame: 60, time: 2, element_id: "headline", message: "Text is clipped.", method: "Character ranges intersect rectangular clip bounds.", values: { clipped_glyphs: 1 } },
    { kind: "small_text", basis: "heuristic", severity: "review", frame: 60, time: 2, element_id: "credit", message: "Text may be small.", method: "Median character-layout height.", values: { rendered_text_px: 8 } },
    { kind: "font_load_failure", basis: "technical", severity: "fix", frame: 60, time: 2, element_id: "headline", message: "Font failed.", method: "FontFace.status is error for a used family.", values: { family: "Missing" } },
  ];
  return { schema_version: 1, stage: { width: 100, height: 100, fps: 30 }, sampled_frames: [{ frame: 60, time: 2, elements: [{ element_id: "headline", identity: "declared", text: "HELLO WORLD!", font_family: "Arial", font_px: 32, rendered_text_px: 32, bounds, glyph_boxes: [bounds], visible_glyph_boxes: [bounds], visible_glyphs: 1, clipped_glyphs: 0 }], font_failures: ["Missing"], findings, truncated: false }], findings, limitations: ["DOM/SVG layout boxes; canvas text and contrast need pixel review."] };
}

async function fixture() {
  const dir = await tempProject(); dirs.push(dir);
  const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8")) as Project;
  await writeFile(path.join(dir, "assets", "source.mp4"), "rendered-video");
  project.assets["source"] = { kind: "video", path: "assets/source.mp4", mime: "video/mp4", sha256: digest("rendered-video"), bytes: 14, width: 100, height: 100, duration: T(5), has_audio: false };
  project.compositions = [{ composition_id: "source-proof", name: "Source proof", kind: "video", fps: { num: 30, den: 1 }, duration: T(12), stage: { width: 100, height: 100, background: "#000000" }, nodes: [{ node_id: "scene", name: "Source scene", type: "video", asset_id: "source", source_start: T(1), volume: 0, fit: "cover", transform: { x: 0, y: 0, width: 100, height: 100, rotation: 0, opacity: 1 }, timing: { start: T(5), duration: T(3) }, provenance: { source: "authored" } }] }];
  const file = path.join(dir, "assets", "source.mp4");
  const save = async (value: unknown) => { await writeFile(file + ".text-review.json", JSON.stringify(value)); await copySceneTextEvidence(file, file, { width: 100, height: 100 }); };
  return { dir, project, file, save, stamp: { sha256: project.assets.source!.sha256, width: 100, height: 100 } };
}

describe("asset-bound source text evidence", () => {
  it("stamps evidence across copies and refuses mismatched media or dimensions", async () => {
    const f = await fixture(); await f.save(inspection());
    const cache = path.join(f.dir, "cached.mp4"); await cp(f.file, cache);
    await copySceneTextEvidence(f.file, cache, { width: 100, height: 100 });
    expect((await readSceneTextEvidence(cache, f.stamp)).status).toBe("complete");
    expect((await readSceneTextEvidence(cache, { ...f.stamp, width: 200 })).status).toBe("stale");
    await writeFile(cache, "different-media");
    expect((await readSceneTextEvidence(cache, f.stamp)).status).toBe("stale");
    await copySceneTextEvidence(f.file, cache, { width: 100, height: 100 });
    expect((await readSceneTextEvidence(cache, { ...f.stamp, sha256: digest("different-media") })).status).toBe("stale");
  });

  it("never treats absent, malformed, empty, failed or truncated inspection as complete", async () => {
    const f = await fixture();
    expect((await readSceneTextEvidence(f.file, f.stamp)).status).toBe("missing");
    await f.save({ schema_version: 1, sampled_frames: [] });
    expect((await readSceneTextEvidence(f.file, f.stamp)).status).toBe("malformed");
    const failed = inspection(); failed.sampled_frames[0]!.error = "DOM inspection failed";
    await f.save(failed); expect((await readSceneTextEvidence(f.file, f.stamp)).status).toBe("partial");
    const truncated = inspection(); truncated.sampled_frames[0]!.truncated = true;
    await f.save(truncated);
    const quality = await reviewSceneTextEvidence(f.dir, f.project, "source-proof", ["scene"]);
    expect(quality.requests).toContainEqual(expect.objectContaining({ check: "scene_text_incomplete", severity: "fix", node_id: "scene" }));
    await f.save({ ...inspection(), sampled_frames: Array(13).fill(inspection().sampled_frames[0]) });
    const invalid = await reviewSceneTextEvidence(f.dir, f.project, "source-proof", ["scene"]);
    expect(invalid.requests).toContainEqual(expect.objectContaining({ check: "scene_text_unavailable", severity: "fix" }));
  });

  it("maps scene-local time through trims, retains source IDs and separates heuristics", async () => {
    const f = await fixture(); await f.save(inspection());
    const quality = await reviewSceneTextEvidence(f.dir, f.project, "source-proof", ["scene"], () => [{ node_id: "caption", text: "Hello world", caption: true, x: 20, y: 25, width: 50, height: 20 }]);
    expect(quality.requests).toContainEqual(expect.objectContaining({ at: 6, node_id: "scene", check: "scene_clipped_text", severity: "fix", evidence: expect.objectContaining({ values: expect.objectContaining({ element_id: "headline", source_time: 2, container_node_id: "scene" }) }) }));
    expect(quality.requests).toContainEqual(expect.objectContaining({ at: 6, check: "scene_font_load_failure", severity: "fix" }));
    expect(quality.requests).toContainEqual(expect.objectContaining({ at: 6, check: "scene_small_text", severity: "improve" }));
    expect(quality.requests).toContainEqual(expect.objectContaining({ at: 6, check: "scene_native_text_overlap", severity: "improve", node_id: "scene", evidence: expect.objectContaining({ values: expect.objectContaining({ native_node_id: "caption", same_normalized_words: true }) }) }));
    const trimmed = structuredClone(f.project); const node = trimmed.compositions[0]!.nodes[0]!;
    if (node.type === "video") node.source_start = T(3);
    const uncovered = await reviewSceneTextEvidence(f.dir, trimmed, "source-proof", ["scene"]);
    expect(uncovered.requests).toEqual([expect.objectContaining({ check: "scene_text_incomplete", severity: "fix", node_id: "scene" })]);
    expect(uncovered.measured).toMatchObject({ complete: 0, partial: 1, sampled_frames: 0 });
  });

  it("honors explicit native overlap allowances and compares only visible glyph boxes", async () => {
    const f = await fixture(); const report = inspection();
    report.sampled_frames[0]!.elements[0]!.allow_overlap = ["native:caption"];
    await f.save(report);
    const boxes = () => [{ node_id: "caption", text: "Hello world", caption: true, x: 20, y: 25, width: 50, height: 20 }];
    expect((await reviewSceneTextEvidence(f.dir, f.project, "source-proof", ["scene"], boxes)).requests.some((r) => r.check === "scene_native_text_overlap")).toBe(false);
    report.sampled_frames[0]!.elements[0]!.allow_overlap = [];
    report.sampled_frames[0]!.elements[0]!.visible_glyph_boxes = [{ x: 10, y: 20, width: 5, height: 30 }];
    await f.save(report);
    expect((await reviewSceneTextEvidence(f.dir, f.project, "source-proof", ["scene"], boxes)).requests.some((r) => r.check === "scene_native_text_overlap")).toBe(false);
  });

  it("notes unsupported geometry and respects the Quality Director visual skip", async () => {
    const f = await fixture(); await f.save(inspection());
    const node = f.project.compositions[0]!.nodes[0]!;
    if (node.type === "video") node.transform.rotation = 10;
    const quality = await reviewSceneTextEvidence(f.dir, f.project, "source-proof", ["scene"], () => [{ node_id: "caption", text: "Hello world", caption: true, x: 20, y: 25, width: 50, height: 20 }]);
    expect(quality.notes.some((note) => note.includes("transformed scene"))).toBe(true);
    expect(quality.requests.some((request) => request.check === "scene_native_text_overlap")).toBe(false);
    await writeFile(path.join(f.dir, "project.json"), JSON.stringify(f.project));
    const store = await ProjectStore.open(f.dir);
    const skipped = await qualityReview(store, "source-proof", { skip: ["visual", "audio"], save: false });
    expect(skipped.measured.scene_text).toBeUndefined();
    expect(skipped.requests.some((request) => request.check.startsWith("scene_"))).toBe(false);
  });
});
