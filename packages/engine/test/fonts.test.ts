import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalRenderer, ProjectStore, extractFramePng, fontsDir, importLibraryFont } from "../src/index.ts";

const example = path.resolve(import.meta.dirname, "../../../examples/launch-kit");
const dirs: string[] = [];
afterEach(async () => {
  // A just-killed FFmpeg decoder can hold the video file for a moment on Windows.
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
async function project() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-fonts-"));
  dirs.push(dir);
  await cp(example, dir, { recursive: true, filter: (s) => !s.includes(`${path.sep}exports`) });
  return ProjectStore.open(dir);
}

describe("font library in projects", () => {
  it("finds the library and adds a font with its licence, once", async () => {
    expect(fontsDir()).toMatch(/packages[\\/]fonts$/);
    const store = await project();
    const added = await importLibraryFont(store, "Bebas Neue", { actor: "mcp:test" });
    expect(added).toMatchObject({ asset_id: "font-bebas-neue", existing: false });
    const asset = store.project.assets["font-bebas-neue"]!;
    expect(asset.license?.name).toBe("SIL Open Font License 1.1");
    expect(await readFile(path.join(store.dir, asset.license!.notice_path!), "utf8")).toMatch(/SIL OPEN FONT LICENSE/i);
    expect((await store.verifyAssets()).length).toBe(0);
    expect((await importLibraryFont(store, "bebas-neue")).existing).toBe(true);
    await expect(importLibraryFont(store, "Comic Sans")).rejects.toThrow(/not in the font library/);

    // A text layer in the new font renders with it.
    const r = await store.update(() => [{ op: "update_node", node_id: "poster-headline", set: { style: { font: { asset_id: "font-bebas-neue" } } } }]);
    expect(r.ok).toBe(true);
    const renderer = new LocalRenderer(store.dir);
    try {
      await renderer.prepare(store.project);
      const frame = await renderer.renderFrame(store.project, "poster", 0);
      expect(frame.width).toBe(1080);
    } finally {
      renderer.dispose();
    }
  });

  it("paints a typewriter text with only the letters shown so far", async () => {
    const store = await project();
    const node = store.project.compositions.find((c) => c.composition_id === "reel")!.nodes.find((n) => n.node_id === "reel-headline")!;
    const start = node.timing!.start;
    const r = await store.update(() => [{ op: "set_animations", node_id: "reel-headline", animations: [{ property: "reveal", keys: [{ at: 0, value: 0, easing: "linear" }, { at: 705_600_000, value: 1, easing: "linear" }] }] }]);
    expect(r.ok).toBe(true);
    const renderer = new LocalRenderer(store.dir);
    try {
      await renderer.prepare(store.project);
      const ink = async (tick: number) => {
        const frame = await renderer.renderFrame(store.project, "reel", tick);
        const t = (node as { transform: { x: number; y: number; width: number; height: number } }).transform;
        const data = frame.getContext("2d").getImageData(t.x, t.y, t.width, t.height).data;
        let light = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i]! + data[i + 1]! + data[i + 2]! > 600) light++;
        return light;
      };
      const none = await ink(start);
      const half = await ink(start + 352_800_000);
      const full = await ink(start + 705_600_000);
      expect(half).toBeGreaterThan(none);
      expect(full).toBeGreaterThan(half);
    } finally {
      renderer.dispose();
    }
  });

  it("extracts a frame of a video as a PNG", async () => {
    const png = await extractFramePng(path.join(example, "assets", "motion-loop.webm"), 0.5, 320);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBeLessThanOrEqual(320);
  });
});

describe("sound effects and music", () => {
  it("adds a bundled sound and finds the beat of the example's music", async () => {
    const { importLibrarySound, decodeAudioMono } = await import("../src/index.ts");
    const { detectBeats } = await import("@layerstage/edits");
    const store = await project();
    const r = await importLibrarySound(store, "impact");
    expect(r).toMatchObject({ asset_id: "sound-impact", existing: false });
    expect(store.project.assets["sound-impact"]!.duration).toBeGreaterThan(0);
    expect((await store.verifyAssets()).length).toBe(0);
    const samples = await decodeAudioMono(path.join(example, "assets", "music-bed.ogg"));
    const beats = detectBeats(samples, 22050);
    expect(beats.bpm).toBeGreaterThanOrEqual(70);
    expect(beats.bpm).toBeLessThanOrEqual(180);
    expect(beats.beats.length).toBeGreaterThan(4);
  });
});
