/**
 * Production packages: validation, import into an editable timeline, and
 * rerendering one source-backed scene with new parameters (cached, undoable,
 * nothing else touched). The scene renderer is replaced by FFmpeg here, which
 * writes a solid frame in the scene's colour parameter; the real sandboxed
 * Chromium renderer is covered by the Electron test.
 */
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findComposition, validateManifest, type Project } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore, importProduction, rerenderScene, resolveFfmpeg, sceneInfo, type SceneRenderJob } from "../src/index.ts";
import { exampleDir } from "./helpers.ts";
import { readSceneTextEvidence, type SceneTextReport } from "../src/scene-text-evidence.ts";

const dirs: string[] = [];
let pkg: string;

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

const renders: SceneRenderJob[] = [];
const fakeRender = async (job: SceneRenderJob) => {
  renders.push(job);
  const colour = String(job.params.accent ?? "#ff0000").replace("#", "0x");
  await ffmpeg(["-f", "lavfi", "-i", `color=c=${colour}:size=${job.width}x${job.height}:rate=${job.fps}:duration=${job.duration}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", job.out]);
  return { ok: true, frames: Math.round(job.duration * job.fps), ms: 1, blocked: [] };
};

const manifest = {
  format: "layerstage.production",
  version: 1,
  title: "Test reel",
  stage: { width: 180, height: 320, fps: 30 },
  duration: 6,
  producer: { agent: "test-agent", tools: ["html+canvas", "ffmpeg"] },
  sources: [
    { id: "clip", kind: "video", path: "media/clip.mp4", role: "footage" },
    { id: "song", kind: "audio", path: "media/song.mp3", role: "music" },
    { id: "hit", kind: "audio", path: "media/hit.wav", role: "sfx" },
  ],
  scenes: [
    { id: "open", name: "Opening shot", type: "footage", start: 0, duration: 3, source: "clip", source_start: 1, move: "push-in" },
    { id: "field", name: "Particle field", type: "creative", start: 3, duration: 3, renderer: "html", source_dir: "scenes/field", entry: "index.html", technique: "html+canvas", transition_in: "fade", params: [
      { key: "accent", label: "Accent colour", type: "color", default: "#ff5a36" },
      { key: "count", label: "Particles", type: "number", default: 40, min: 10, max: 200, step: 1 },
      { key: "word", label: "Word", type: "text", default: "EDIT", max_length: 12 },
    ] },
  ],
  texts: [{ id: "title", role: "title", text: "Make it yours", start: 0.2, duration: 2.6, enter: "rise" }],
  audio: [
    { id: "music", source: "song", role: "music", start: 0, duration: 6, volume: 0.7, fade_out: 1 },
    { id: "reveal", source: "hit", role: "sfx", start: 3, duration: 1 },
  ],
};

beforeAll(async () => {
  pkg = await mkdtemp(path.join(os.tmpdir(), "ls-pkg-"));
  dirs.push(pkg);
  await mkdir(path.join(pkg, "media"), { recursive: true });
  await mkdir(path.join(pkg, "scenes", "field"), { recursive: true });
  await ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=180x320:rate=30:duration=5", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(pkg, "media", "clip.mp4")]);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=8", "-c:a", "libmp3lame", path.join(pkg, "media", "song.mp3")]);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=880:duration=1", path.join(pkg, "media", "hit.wav")]);
  await writeFile(path.join(pkg, "scenes", "field", "index.html"), "<!doctype html><canvas></canvas><script>window.layerstage={seek(){}}</script>");
  await writeFile(path.join(pkg, "manifest.json"), JSON.stringify(manifest));
}, 60_000);

afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function newStore(): Promise<ProjectStore> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-pro-"));
  dirs.push(dir);
  const ex = JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")) as Project;
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const id of ["font-anton", "font-inter"]) for (const rel of [ex.assets[id]!.path, ex.assets[id]!.license?.notice_path].filter((p): p is string => Boolean(p))) await cp(path.join(exampleDir, rel), path.join(dir, rel));
  return ProjectStore.create(dir, newProject({ kind: "video", format: "9:16", name: "Pro", fonts: { heading: ["font-anton", ex.assets["font-anton"]!], body: ["font-inter", ex.assets["font-inter"]!] }, project_id: "pro" }));
}

describe("production manifest", () => {
  it("accepts a valid package and names cross-reference problems", () => {
    expect(validateManifest(manifest).ok).toBe(true);
    const bad = validateManifest({ ...manifest, scenes: [{ ...manifest.scenes[0], source: "nope" }, { ...manifest.scenes[1], params: [{ key: "n", label: "N", type: "number", default: 500, min: 0, max: 10 }] }], audio: [{ ...manifest.audio[0], source: "clip" }] });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.issues).toEqual(expect.arrayContaining([expect.stringContaining('unknown source "nope"'), expect.stringContaining("default must be within"), expect.stringContaining('uses video source "clip"')]));
    expect(validateManifest({ ...manifest, sources: [{ ...manifest.sources[0], path: "../../etc/passwd" }] }).ok).toBe(false);
  });
});

describe("production import and scene rerender", () => {
  it("builds clips, a source-backed scene, a native title and separate audio tracks", async () => {
    const store = await newStore();
    const r = await importProduction(store, pkg, { actor: "mcp:test-agent", render: fakeRender });
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
    const comp = findComposition(store.project, r.composition_id!)!;
    expect(store.project.compositions[0]!.composition_id).toBe(r.composition_id);
    const byType = (t: string) => comp.nodes.filter((n) => n.type === t);
    expect(byType("video").map((n) => n.name)).toEqual(["Opening shot", "Scene: Particle field"]);
    expect(byType("text").map((n) => n.type === "text" && "literal" in n.text && n.text.literal)).toEqual(["Make it yours"]);
    expect(byType("audio").map((n) => n.type === "audio" && n.role)).toEqual(["music", "sfx"]);
    const clip = comp.nodes.find((n) => n.name === "Opening shot")!;
    expect(clip.type === "video" && clip.source_start).toBe(705_600_000);
    // The scene was rendered with its default parameters; the package with its source is kept in the project.
    expect(renders.at(-1)!.params).toEqual({ accent: "#ff5a36", count: 40, word: "EDIT" });
    expect(await readFile(path.join(store.dir, "creative", "productions", r.production_id!, "scenes", "field", "index.html"), "utf8")).toContain("layerstage");
    const info = await sceneInfo(store, r.scenes[0]!.node_id);
    expect(info).toMatchObject({ scene_id: "field", technique: "html+canvas", producer: "test-agent", values: { accent: "#ff5a36", count: 40, word: "EDIT" }, rendered_by: "layerstage" });
    expect(info!.source_files).toContain("index.html");
    expect((await sceneInfo(store, clip.node_id))).toBeUndefined();
  }, 120_000);

  it("rerenders only the changed scene, reuses the cache, and undo restores the old render", async () => {
    const store = await newStore();
    const r = await importProduction(store, pkg, { actor: "mcp:test-agent", render: fakeRender });
    const sceneNode = r.scenes[0]!.node_id;
    const before = structuredClone(findComposition(store.project, r.composition_id!)!);
    const n0 = renders.length;
    const changed = await rerenderScene(store, sceneNode, { accent: "#00ff00", count: 999, word: "YOURS" }, { actor: "desktop-editor", render: fakeRender });
    expect(changed).toMatchObject({ ok: true, cached: false });
    expect(renders.length).toBe(n0 + 1);
    // Values are clamped to the declared ranges.
    expect(renders.at(-1)!.params).toEqual({ accent: "#00ff00", count: 200, word: "YOURS" });
    const after = findComposition(store.project, r.composition_id!)!;
    const diff = after.nodes.filter((n, i) => JSON.stringify(n) !== JSON.stringify(before.nodes[i])).map((n) => n.node_id);
    expect(diff).toEqual([sceneNode]);
    expect((await store.history()).at(-1)).toMatchObject({ actor: "desktop-editor", nodes: [sceneNode] });
    expect((await sceneInfo(store, sceneNode))!.values).toMatchObject({ accent: "#00ff00", word: "YOURS" });
    // Going back to the defaults uses the render made at import: no new render.
    const back = await rerenderScene(store, sceneNode, { accent: "#ff5a36", count: 40, word: "EDIT" }, { actor: "desktop-editor", render: fakeRender });
    expect(back).toMatchObject({ ok: true, cached: true });
    expect(renders.length).toBe(n0 + 1);
    expect((await sceneInfo(store, sceneNode))!.values.accent).toBe("#ff5a36");
  }, 120_000);

  it("retains the matching text inspection through import, rerender, cache reuse and undo", async () => {
    const renderWithEvidence = async (job: SceneRenderJob) => {
      const result = await fakeRender(job);
      const bounds = { x: 10, y: 20, width: 80, height: 30 };
      const report: SceneTextReport = { schema_version: 1, stage: { width: job.width, height: job.height, fps: job.fps },
        sampled_frames: [{ frame: 30, time: 1, elements: [{ element_id: "headline", identity: "declared", text: String(job.params.word), font_family: "Arial", font_px: 32, rendered_text_px: 32, bounds, glyph_boxes: [bounds], visible_glyph_boxes: [bounds], visible_glyphs: 1, clipped_glyphs: 0 }], font_failures: [], findings: [], truncated: false }], findings: [], limitations: ["Synthetic layout evidence for propagation testing; not a visual quality result."] };
      await writeFile(job.out + ".text-review.json", JSON.stringify(report));
      return result;
    };
    const store = await newStore();
    const imported = await importProduction(store, pkg, { actor: "test", render: renderWithEvidence });
    expect(imported.ok).toBe(true);
    const nodeId = imported.scenes[0]!.node_id;
    const activeAsset = () => {
      const node = findComposition(store.project, imported.composition_id!)!.nodes.find((n) => n.node_id === nodeId)!;
      if (node.type !== "video") throw new Error("Expected source scene clip");
      return { id: node.asset_id, asset: store.project.assets[node.asset_id]! };
    };
    const check = async (word: string) => {
      const { asset } = activeAsset();
      const evidence = await readSceneTextEvidence(path.join(store.dir, asset.path), { sha256: asset.sha256, width: asset.width!, height: asset.height! });
      expect(evidence.status).toBe("complete");
      expect("report" in evidence && evidence.report.sampled_frames[0]!.elements[0]!.text).toBe(word);
    };
    const original = activeAsset().id;
    await check("EDIT");
    expect(await rerenderScene(store, nodeId, { accent: "#00ff00", word: "YOURS" }, { actor: "test", render: renderWithEvidence })).toMatchObject({ ok: true, cached: false });
    const revised = activeAsset().id;
    expect(revised).not.toBe(original);
    await check("YOURS");
    const renderCount = renders.length;
    expect(await rerenderScene(store, nodeId, { accent: "#ff5a36", word: "EDIT" }, { actor: "test", render: renderWithEvidence })).toMatchObject({ ok: true, cached: true });
    expect(renders.length).toBe(renderCount);
    await check("EDIT");
    // Native undo changes the selected immutable asset; it must select its own
    // inspection instead of a latest-per-scene sidecar that would show EDIT.
    const selection = await store.update(() => [{ op: "update_node", node_id: nodeId, set: { asset_id: revised } }], { actor: "test", message: "Select revised render" });
    expect(selection.ok).toBe(true);
    await check("YOURS");
    if (!selection.ok) throw new Error("Could not select revised render");
    expect((await store.apply(selection.inverse)).ok).toBe(true);
    await check("EDIT");
  }, 120_000);

  it("refuses a package with missing files and changes nothing", async () => {
    const store = await newStore();
    const broken = await mkdtemp(path.join(os.tmpdir(), "ls-pkg-bad-"));
    dirs.push(broken);
    await writeFile(path.join(broken, "manifest.json"), JSON.stringify(manifest));
    const before = await readFile(path.join(store.dir, "project.json"), "utf8");
    const r = await importProduction(store, broken, { actor: "mcp:test-agent", render: fakeRender });
    expect(r.ok).toBe(false);
    expect(r.issues).toEqual(expect.arrayContaining([expect.stringContaining("missing file in the package: media/clip.mp4")]));
    expect(await readFile(path.join(store.dir, "project.json"), "utf8")).toBe(before);
  });
});
