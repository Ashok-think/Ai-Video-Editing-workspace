import { describe, expect, it } from "vitest";
import { secondsToTicks, type Node, type Project } from "@layerstage/core";
import { ProjectStore, visualReview } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

const s = secondsToTicks;
const prov = { source: "authored" as const };

/** A 6 s video on the example project's fonts: scenes given by `nodes`. */
async function video(nodes: Node[]): Promise<{ dir: string; project: Project }> {
  const dir = await tempProject();
  const store = await ProjectStore.open(dir);
  const r = await store.update(() => [{ op: "add_composition", composition: { composition_id: "v", name: "V", kind: "video", fps: { num: 30, den: 1 }, duration: s(6), stage: { width: 540, height: 960, background: "#000000" }, nodes } }]);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return { dir, project: r.project };
}
const rect = (id: string, start: number, dur: number, fill: string, box = { x: 0, y: 0, width: 540, height: 960 }): Node => ({ node_id: id, name: id, type: "rect", fill, radius: 0, transform: { ...box, rotation: 0, opacity: 1 }, timing: { start: s(start), duration: s(dur) }, provenance: prov });
const text = (id: string, start: number, dur: number, words: string, color: string, y = 400): Node => ({ node_id: id, name: id, type: "text", text: { literal: words }, style: { font: { token: "font.heading" }, size: 48, color, align: "center", vertical_align: "middle", line_height: 1.1, letter_spacing: 0 }, transform: { x: 60, y, width: 420, height: 80, rotation: 0, opacity: 1 }, timing: { start: s(start), duration: s(dur) }, provenance: prov });

describe("visual review", () => {
  it("reports black stretches, repeated compositions and low-contrast text, and separates suggestions", async () => {
    const { dir, project } = await video([
      rect("a", 0, 2, "#3366cc"),
      rect("a-box", 0, 2, "#ffcc00", { x: 120, y: 300, width: 300, height: 300 }),
      // 2..3 s: nothing drawn, black.
      rect("b", 3, 3, "#3366cc"),
      rect("b-box", 3, 3, "#ffcc00", { x: 120, y: 300, width: 300, height: 300 }),
      text("dim", 3.5, 2, "Hard to read", "#1e3a73", 700),
    ]);
    const r = await visualReview(dir, project, "v", { scenes: [{ id: "one", start: 0, end: 2 }, { id: "gap", start: 2, end: 3 }, { id: "two", start: 3, end: 6 }] });
    expect(r.technical.find((f) => f.check === "blank_frame")?.at).toBeGreaterThanOrEqual(2);
    expect(r.repeated_compositions).toContainEqual(expect.objectContaining({ a: "one", b: "two" }));
    expect(r.technical.find((f) => f.check === "text_low_contrast")?.node_id).toBe("dim");
    expect(r.editorial.some((e) => /same composition/.test(e.note))).toBe(true);
    // No scores of any kind.
    expect(JSON.stringify(r)).not.toMatch(/score/i);
  }, 60_000);

  it("reports nothing technical for a clean video and compares it with a reference profile", async () => {
    const { dir, project } = await video([rect("a", 0, 3, "#202020"), rect("b", 3, 3, "#d0d0d0", { x: 0, y: 0, width: 540, height: 960 }), text("ok", 0.5, 2, "Readable words", "#ffffff"), text("ok2", 3.5, 2, "Also readable", "#000000")]);
    const profile = {
      format: "layerstage.reference-profile" as const,
      version: 1 as const,
      source: { name: "ref.mp4", sha256: "0".repeat(64), duration: 60, width: 960, height: 540, fps: 30, has_audio: false, rights: "test" },
      measured: { shots: [], cut_times: [], cuts_per_minute: 60, shot_seconds: { min: 0.3, median: 0.6, mean: 1, max: 3, p25: 0.4, p75: 0.9 }, energy: [0, 1, 2, 3].map((q) => ({ from: q * 15, to: (q + 1) * 15, cuts_per_minute: 50 + q * 10, motion: 0.5, brightness: 0.4 })), camera_mix: { static: 0.3 }, black_and_white_share: 0, events: [], hook: { first_cut: 1, cuts_in_first_3s: 2, opens_dark: false, first_shot_camera: "static" as const }, ending: { last_shot_seconds: 1, ends_dark: false, last_shot_camera: "static" as const }, audio: { present: false as const }, methods: [] },
      created_at: new Date(0).toISOString(),
    };
    const r = await visualReview(dir, project, "v", { scenes: [{ id: "dark", start: 0, end: 3 }, { id: "light", start: 3, end: 6 }], profile });
    expect(r.technical.filter((f) => f.severity === "error")).toEqual([]);
    const cpm = r.reference!.find((c) => c.metric === "cuts per minute")!;
    expect(cpm.reference).toBe(60);
    expect(cpm.video).toBe(10);
    expect(cpm.note).toMatch(/slower/);
  }, 60_000);
});
