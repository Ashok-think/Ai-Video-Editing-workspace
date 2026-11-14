import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { loadImage, Canvas } from "@napi-rs/canvas";
import { secondsToTicks } from "@layerstage/core";
import { decodeVideoFrames, exportPng, exportVideo, licenseFromConfiguration, MissingMediaError, ProjectStore, resolveFfmpeg } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

async function pixel(file: string, x: number, y: number): Promise<string> {
  const img = await loadImage(await readFile(file));
  const canvas = new Canvas(img.width, img.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
  return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`;
}

describe("PNG export", () => {
  it("renders the poster at full size with the brand colour", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const out = await store.exportPath("poster.png");
    const report = await exportPng(dir, store.project, "poster", out);
    expect([report.width, report.height]).toEqual([1080, 1350]);
    expect(await pixel(out, 1000, 300)).toBe("#ff5a36");
    expect(await pixel(out, 1000, 1300)).toBe("#f6f1e7");
    const sidecar = JSON.parse(await readFile(`${out}.report.json`, "utf8"));
    expect(sidecar.project_revision).toBe(0);
  });

  it("one brand colour edit changes both the still and a video frame", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const r = await store.apply({ base_revision: 0, ops: [{ op: "set_token", name: "brand.primary", token: { type: "color", value: "#2255ff" } }] });
    expect(r.ok).toBe(true);
    const poster = await store.exportPath("poster.png");
    const reelFrame = await store.exportPath("reel-2s.png");
    await exportPng(dir, store.project, "poster", poster);
    await exportPng(dir, store.project, "reel", reelFrame, secondsToTicks(2));
    expect(await pixel(poster, 1000, 300)).toBe("#2255ff");
    expect(await pixel(reelFrame, 40, 1880)).toBe("#2255ff");
  });

  it("paints text effects: a highlight box behind the headline in the brand colour", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const before = await store.exportPath("plain.png");
    await exportPng(dir, store.project, "poster", before);
    // Just left of the headline (x 80), inside the box padding (0.18 × 168 px ≈ 30 px).
    expect(await pixel(before, 65, 620)).toBe("#f6f1e7");
    const r = await store.apply({ base_revision: 0, ops: [{ op: "update_node", node_id: "poster-headline", set: { style: { box: { paint: { token: "brand.primary" }, padding: 30, radius: 12 }, outline: { paint: "#000000", width: 4 } } } }] });
    expect(r.ok).toBe(true);
    const after = await store.exportPath("boxed.png");
    await exportPng(dir, store.project, "poster", after);
    expect(await pixel(after, 65, 620)).toBe("#ff5a36");
  });

  it("fails loudly when media is missing instead of rendering without it", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const project = structuredClone(store.project);
    project.assets["logo-mark"]!.path = "assets/does-not-exist.png";
    await expect(exportPng(dir, project, "poster", await store.exportPath("x.png"))).rejects.toThrow();
  });

  it("refuses to render an image node whose asset was not prepared", async () => {
    const { LocalRenderer } = await import("../src/renderer.ts");
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const renderer = new LocalRenderer(dir);
    await expect(renderer.renderFrame(store.project, "poster", 0)).rejects.toThrow(MissingMediaError);
  });
});

describe("video export", () => {
  it("knows the licence of the FFmpeg build it uses (C4)", async () => {
    const info = await resolveFfmpeg();
    expect(info.version).toBeTruthy();
    expect(["GPL-3.0-or-later", "GPL-2.0-or-later", "LGPL-2.1-or-later", "LGPL-3.0-or-later", "nonfree"]).toContain(info.license);
    expect(licenseFromConfiguration(["--enable-gpl", "--enable-version3"])).toBe("GPL-3.0-or-later");
    expect(licenseFromConfiguration(["--enable-shared"])).toBe("LGPL-2.1-or-later");
    expect(licenseFromConfiguration(["--enable-gpl", "--enable-nonfree"])).toBe("nonfree");
  });

  it("exports an H.264 MP4 of exactly 240 frames that decodes, and re-exports identically", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const a = await store.exportPath("reel-a.mp4");
    const b = await store.exportPath("reel-b.mp4");
    const report = await exportVideo(dir, store.project, "reel", a, { format: "mp4" });
    await exportVideo(dir, store.project, "reel", b, { format: "mp4" });
    expect(report.frames).toBe(240);
    expect(report.encoder).toBe("libx264");
    // Every export states the licence of the exact FFmpeg build. The ffmpeg-static
    // macOS build is configured with --enable-nonfree, so "non-free" is a valid result.
    expect(report.licensing_note).toMatch(/GPL|LGPL|non-free/);
    expect(report.ffmpeg?.configuration.length).toBeGreaterThan(0);
    const da = await decodeVideoFrames(a);
    const db = await decodeVideoFrames(b);
    expect(da.frames).toBe(240);
    // Determinism is checked on decoded frames, not container bytes (C6).
    expect(da.frameHashes).toEqual(db.frameHashes);
    // Animation is real: the first frame differs from a later one.
    expect(da.frameHashes[0]).not.toBe(da.frameHashes[120]);
  }, 120000);

  it("exports VP9 WebM as an alternative codec", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const out = await store.exportPath("reel.webm");
    const report = await exportVideo(dir, store.project, "reel", out, { format: "webm" });
    expect(report.encoder).toBe("libvpx-vp9");
    expect((await decodeVideoFrames(out)).frames).toBe(240);
  }, 180000);

  it("refuses to export a still composition as video", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    await expect(exportVideo(dir, store.project, "poster", await store.exportPath("p.mp4"))).rejects.toThrow(/image/);
  });

  it("can be cancelled", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const controller = new AbortController();
    const promise = exportVideo(dir, store.project, "reel", await store.exportPath("c.mp4"), {
      signal: controller.signal,
      onProgress: (f) => {
        if (f === 10) controller.abort();
      },
    });
    await expect(promise).rejects.toThrow(/cancelled/);
  });
});
