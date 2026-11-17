/**
 * Pro production jobs: the target contract (a vertical request lands in the
 * vertical composition even when an older widescreen one exists, and a
 * package of the wrong size or length is refused), the tool trace, the
 * reference analysis of a local file, and the measured audio review.
 */
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findComposition, proTarget, secondsToTicks, summarizeTrace, validateManifest, type Project } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProJobs, ProjectStore, analyzeReferenceFile, audioReview, importProduction, referenceUrlStatus, resolveFfmpeg, type SceneRenderJob } from "../src/index.ts";
import { exampleDir } from "./helpers.ts";

const dirs: string[] = [];
let media: string;

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

const fakeRender = async (job: SceneRenderJob) => {
  await ffmpeg(["-f", "lavfi", "-i", `color=c=0x203040:size=${job.width}x${job.height}:rate=${job.fps}:duration=${job.duration}`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", job.out]);
  return { ok: true, frames: Math.round(job.duration * job.fps), ms: 1, blocked: [] };
};

beforeAll(async () => {
  media = await mkdtemp(path.join(os.tmpdir(), "ls-pro-media-"));
  dirs.push(media);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=4", "-c:a", "libmp3lame", path.join(media, "song.mp3")]);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=880:duration=0.5", path.join(media, "hit.wav")]);
  // A reference with three hard cuts of colour.
  await ffmpeg([
    "-f", "lavfi", "-i", "color=c=red:s=180x320:r=30:d=1.2",
    "-f", "lavfi", "-i", "color=c=blue:s=180x320:r=30:d=1.2",
    "-f", "lavfi", "-i", "color=c=0x30c040:s=180x320:r=30:d=1.2",
    "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", path.join(media, "reference.mp4"),
  ]);
}, 60_000);

afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** A project with an empty 9:16 composition "video" and an older 16:9 composition "wide" with a title. */
async function newStore(): Promise<ProjectStore> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-pro-"));
  dirs.push(dir);
  const ex = JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")) as Project;
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const id of ["font-anton", "font-inter"]) for (const rel of [ex.assets[id]!.path, ex.assets[id]!.license?.notice_path].filter((p): p is string => Boolean(p))) await cp(path.join(exampleDir, rel), path.join(dir, rel));
  const store = await ProjectStore.create(dir, newProject({ kind: "video", format: "9:16", name: "Pro", seconds: 10, fonts: { heading: ["font-anton", ex.assets["font-anton"]!], body: ["font-inter", ex.assets["font-inter"]!] }, project_id: "pro" }));
  const r = await store.update(
    () => [
      {
        op: "add_composition",
        composition: {
          composition_id: "wide",
          name: "Old widescreen",
          kind: "video",
          fps: { num: 30, den: 1 },
          duration: secondsToTicks(8),
          stage: { width: 1920, height: 1080, background: "#000000" },
          nodes: [{ node_id: "wide-title", name: "Title", type: "text", transform: { x: 100, y: 100, width: 800, height: 200, rotation: 0, opacity: 1 }, timing: { start: 0, duration: secondsToTicks(2) }, provenance: { source: "authored", actor: "person" }, text: { literal: "Widescreen" }, style: { font: { token: "font.heading" }, size: 80, color: "#ffffff", align: "center", vertical_align: "middle", line_height: 1.1, letter_spacing: 0 } }],
        },
      },
    ],
    { actor: "person", message: "older composition" },
  );
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return store;
}

async function writePackage(stage: { width: number; height: number; fps: number }, duration: number, extra: Record<string, unknown> = {}): Promise<string> {
  const pkg = await mkdtemp(path.join(os.tmpdir(), "ls-pkg-"));
  dirs.push(pkg);
  await mkdir(path.join(pkg, "media"), { recursive: true });
  await mkdir(path.join(pkg, "scenes", "field"), { recursive: true });
  await cp(path.join(media, "song.mp3"), path.join(pkg, "media", "song.mp3"));
  await cp(path.join(media, "hit.wav"), path.join(pkg, "media", "hit.wav"));
  await writeFile(path.join(pkg, "scenes", "field", "index.html"), "<!doctype html><canvas></canvas><script>window.layerstage={seek(){}}</script>");
  const manifest = {
    format: "layerstage.production",
    version: 1,
    title: "Vertical reel",
    stage,
    duration,
    category: "reel_short",
    techniques: ["particle-field", "purposeful-sfx"],
    producer: { agent: "test-agent", tools: ["html+canvas"] },
    sources: [
      { id: "song", kind: "audio", path: "media/song.mp3", role: "music", usage: "original" },
      { id: "hit", kind: "audio", path: "media/hit.wav", role: "sfx", usage: "original" },
    ],
    scenes: [{ id: "field", name: "Field", type: "creative", start: 0, duration, renderer: "html", source_dir: "scenes/field", entry: "index.html", technique: "html+canvas", params: [{ key: "accent", label: "Accent", type: "color", default: "#ff5a36" }] }],
    texts: [{ id: "title", role: "title", text: "Vertical", start: 0, duration: 1 }],
    audio: [
      { id: "music", source: "song", role: "music", start: 0, duration, volume: 0.6, fade_in: 0.2, fade_out: 0.3 },
      { id: "reveal", source: "hit", role: "sfx", start: 1.4, duration: 0.5 },
    ],
    ...extra,
  };
  await writeFile(path.join(pkg, "manifest.json"), JSON.stringify(manifest));
  return pkg;
}

const vertical = proTarget({ composition_id: "video", aspect: "9:16", duration_seconds: 2, category: "reel_short" });

describe("Pro target contract", () => {
  it("sizes follow the aspect ratio", () => {
    expect(vertical).toMatchObject({ width: 1080, height: 1920, fps: 30, output: "instagram_reel" });
    expect(proTarget({ composition_id: "x", aspect: "16:9", duration_seconds: 5, category: "youtube_long" })).toMatchObject({ width: 1920, height: 1080, output: "youtube" });
  });

  it("refuses a widescreen package for a vertical request and leaves the project alone", async () => {
    const store = await newStore();
    const before = store.project.revision;
    const pkg = await writePackage({ width: 1920, height: 1080, fps: 30 }, 2);
    const r = await importProduction(store, pkg, { actor: "mcp:test", render: fakeRender, target: vertical });
    expect(r.ok).toBe(false);
    expect(r.issues.join(" ")).toMatch(/1920×1080, the target is 1080×1920/);
    expect((await store.reload()).revision).toBe(before);
    const wrongLength = await importProduction(store, await writePackage({ width: 1080, height: 1920, fps: 30 }, 3), { actor: "mcp:test", render: fakeRender, target: vertical });
    expect(wrongLength.issues.join(" ")).toMatch(/length is 3 s, the target is 2 s/);
  }, 60_000);

  it("fills the selected empty vertical composition, keeps the older widescreen one, and can be redone by the agent", async () => {
    const store = await newStore();
    const pkg = await writePackage({ width: 1080, height: 1920, fps: 30 }, 2);
    const r = await importProduction(store, pkg, { actor: "mcp:test", render: fakeRender, target: vertical });
    expect(r.ok, r.issues.join("; ")).toBe(true);
    expect(r.composition_id).toBe("video");
    expect(r.creative_scenes).toBe(1);
    expect(r.techniques).toEqual(["particle-field", "purposeful-sfx"]);
    expect(r.warnings?.join(" ")).toMatch(/at least 5 scenes/);
    expect(r.warnings?.join(" ")).toMatch(/reveal/);
    const p = await store.reload();
    const comp = findComposition(p, "video")!;
    expect(comp.stage).toMatchObject({ width: 1080, height: 1920 });
    expect(comp.kind === "video" && comp.duration).toBe(secondsToTicks(2));
    expect(comp.nodes.map((n) => n.type).sort()).toEqual(["audio", "audio", "text", "video"]);
    expect(p.compositions[0]!.composition_id).toBe("video");
    const wide = findComposition(p, "wide")!;
    expect(wide.stage.width).toBe(1920);
    expect(wide.nodes.map((n) => n.node_id)).toEqual(["wide-title"]);
    // An improved package replaces the agent's own earlier import.
    const again = await importProduction(store, await writePackage({ width: 1080, height: 1920, fps: 30 }, 2), { actor: "mcp:test", render: fakeRender, target: vertical });
    expect(again.ok, again.issues.join("; ")).toBe(true);
    expect(again.notes.join(" ")).toMatch(/Replaced the earlier production/);
  }, 90_000);

  it("never overwrites the person's work in the target", async () => {
    const store = await newStore();
    const r = await importProduction(store, await writePackage({ width: 1920, height: 1080, fps: 30 }, 8), { actor: "mcp:test", render: fakeRender, target: proTarget({ composition_id: "wide", aspect: "16:9", duration_seconds: 8, category: "cinematic_montage" }) });
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toMatch(/not empty/);
  }, 60_000);

  it("rejects placing a reference-only source", () => {
    const v = validateManifest({
      format: "layerstage.production", version: 1, title: "x", stage: { width: 100, height: 100, fps: 30 }, duration: 2, producer: { agent: "a", tools: [] },
      sources: [{ id: "ref", kind: "video", path: "media/ref.mp4", role: "footage", usage: "reference-only" }],
      scenes: [{ id: "s", name: "s", type: "footage", start: 0, duration: 2, source: "ref", source_start: 0 }], texts: [], audio: [],
    });
    expect(v.ok).toBe(false);
    expect(!v.ok && v.issues.join(" ")).toMatch(/reference-only/);
  });
});

describe("Pro jobs and trace", () => {
  it("records tool calls and summarises what really ran", async () => {
    const store = await newStore();
    const jobs = new ProJobs(store.dir);
    const job = await jobs.create({ agent: "codex", target: vertical, brief: { prompt: "A vertical reel" }, assets: [] });
    expect((await jobs.active())?.job_id).toBe(job.job_id);
    await jobs.appendTrace(job.job_id, { at: "t", tool: "video_build", ok: false, ms: 1, detail: "refused" });
    await jobs.appendTrace(job.job_id, { at: "t", tool: "production_workspace", ok: true, ms: 1 });
    await jobs.appendTrace(job.job_id, { at: "t", tool: "production_import", ok: true, ms: 1, imported: { composition_id: "video", production_id: "p1", creative_scenes: 1, techniques: [] } });
    const s = summarizeTrace(await jobs.trace(job.job_id));
    expect(s.native_builders_tried).toEqual(["video_build"]);
    expect(s.pro_tools_used).toEqual(["production_workspace", "production_import"]);
    expect(s.imported?.composition_id).toBe("video");
    // A second job closes the first.
    const next = await jobs.create({ agent: "codex", target: vertical, brief: { prompt: "Again" }, assets: [] });
    expect((await jobs.read(job.job_id))?.status).toBe("cancelled");
    await jobs.finish(next.job_id, "succeeded", { result: { composition_id: "video", production_id: "p1", creative_scenes: 1, techniques: [] } });
    expect(await jobs.active()).toBeUndefined();
  });
});

describe("reference analysis", () => {
  it("does not pretend to open social links", () => {
    expect(referenceUrlStatus("https://www.instagram.com/reel/abc/").reason).toMatch(/does not download from www.instagram.com/);
  });

  it("measures cuts, shots and colour of a local file and returns frames", async () => {
    const { report, frames } = await analyzeReferenceFile(path.join(media, "reference.mp4"), { maxFrames: 6 });
    expect(report.shots.length).toBeGreaterThanOrEqual(3);
    expect(report.fingerprint.measured.cuts_per_minute).toBeGreaterThan(0);
    expect(report.colour_progression).toMatch(/opening/);
    expect(frames.length).toBeGreaterThanOrEqual(3);
    expect(frames[0]!.png.subarray(1, 4).toString()).toBe("PNG");
  }, 60_000);
});

describe("audio review", () => {
  it("measures loudness, stems and sound-effect timing of the mix", async () => {
    const store = await newStore();
    const r = await importProduction(store, await writePackage({ width: 1080, height: 1920, fps: 30 }, 2), { actor: "mcp:test", render: fakeRender, target: vertical });
    expect(r.ok, r.issues.join("; ")).toBe(true);
    const review = await audioReview(store, "video");
    expect(review.integrated_lufs).toBeTypeOf("number");
    expect(review.true_peak_dbfs).toBeTypeOf("number");
    expect(review.clipped_samples).toBe(0);
    expect(review.stems.map((s) => s.role).sort()).toEqual(["music", "sfx"]);
    // The hit at 1.4 s lands on no cut or entrance, and it has no stated cue.
    expect(review.findings.some((f) => f.check === "sfx_timing")).toBe(true);
    expect(review.findings.some((f) => f.check === "sfx_cue")).toBe(true);
    expect(review.method).toMatch(/not listened/);
  }, 90_000);
});
