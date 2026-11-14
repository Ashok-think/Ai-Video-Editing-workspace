import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { exportPng, exportVideo, ProjectStore, readPngText, resolveFfmpeg, withPngText } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

const run = promisify(execFile);

/** Average brightness of the bottom-right corner, where the label goes. */
async function cornerLuma(file: string): Promise<number> {
  const img = await loadImage(await readFile(file));
  const c = new Canvas(img.width, img.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(img.width - 140, img.height - 70, 100, 30).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
  return sum / (d.length / 4);
}

describe("history and AI disclosure", () => {
  it("records who made each change", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    await store.apply({ base_revision: 0, ops: [{ op: "set_variable", name: "headline", variable: { type: "text", value: "By a person" } }], actor: "desktop-editor" });
    await store.update(() => [{ op: "update_node", node_id: "reel-subhead", set: { transform: { x: 100 } } }], { actor: "mcp:claude-code", message: "Move" });
    const h = await store.history();
    expect(h.map((e) => [e.revision, e.actor])).toEqual([
      [1, "desktop-editor"],
      [2, "mcp:claude-code"],
    ]);
    expect(h[0]!.compositions.sort()).toEqual(["poster", "reel"]);
    expect(h[1]!.nodes).toEqual(["reel-subhead"]);
  });

  it("writes PNG text chunks and keeps the image readable", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const out = await store.exportPath("p.png");
    const report = await exportPng(dir, store.project, "poster", out);
    const png = await readFile(out);
    expect(readPngText(png)).toEqual({ Software: "LayerStage", Comment: "Created with LayerStage." });
    expect(report.credits.ai_involved).toBe(false);
    expect((await loadImage(png)).width).toBe(1080);
    expect(readPngText(withPngText(png, { Note: "ü ✓" })).Note).toBe("ü ✓");
  });

  it("an agent edit is disclosed in the PNG and gets a visible label", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const plain = await store.exportPath("plain.png");
    await exportPng(dir, store.project, "poster", plain, 0, undefined, { label: "ai" });
    await store.update(() => [{ op: "set_variable", name: "cta", variable: { type: "text", value: "Join now" } }], { actor: "mcp:claude-code" });
    const labelled = await store.exportPath("labelled.png");
    const report = await exportPng(dir, store.project, "poster", labelled, 0, undefined, { label: "ai" });
    expect(report.credits.text).toBe("Created with LayerStage. AI-assisted by Claude Code.");
    expect(report.credits.label).toBe("Made with AI · LayerStage");
    const text = readPngText(await readFile(labelled));
    expect(text["AI-Assisted"]).toBe("Claude Code");
    // Without AI the "ai" mode adds no label; with AI the corner gets the dark label.
    expect(await cornerLuma(plain)).toBeGreaterThan(200);
    expect(await cornerLuma(labelled)).toBeLessThan(170);
    const off = await store.exportPath("off.png");
    expect((await exportPng(dir, store.project, "poster", off, 0, undefined, { label: "never" })).credits.label).toBeUndefined();
  });

  it("writes the credits into MP4 and WebM metadata", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    await store.update(() => [{ op: "update_node", node_id: "reel-headline", set: { transform: { y: 500 } } }], { actor: "mcp:codex" });
    const ffmpeg = (await resolveFfmpeg()).path;
    const tags = async (file: string) => (await run(ffmpeg, ["-hide_banner", "-i", file, "-f", "ffmetadata", "-"], { maxBuffer: 1 << 20 })).stdout;
    const mp4 = await store.exportPath("r.mp4");
    await exportVideo(dir, store.project, "reel", mp4, { format: "mp4" });
    const m = await tags(mp4);
    expect(m).toContain("title=Reel 9:16");
    expect(m).toContain("comment=Created with LayerStage. AI-assisted by Codex (1 edited).");
    const webm = await store.exportPath("r.webm");
    await exportVideo(dir, store.project, "reel", webm, { format: "webm" });
    const w = (await tags(webm)).toLowerCase();
    expect(w).toContain("ai_assisted=codex");
    expect(w).toContain("software=layerstage");
  }, 180000);
});
