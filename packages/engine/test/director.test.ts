/**
 * The AI Director's vertical slice, offline and without an agent:
 * brief + footage + music → queued job → analysis → plan → native timeline
 * → validation → QA → a manual edit as one revision → MP4 export of that
 * revision. Fixtures are generated here with FFmpeg's test sources
 * (testsrc2, mandelbrot, a synthesised click track), so they have no
 * licence questions.
 */
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findComposition, frameCount, parseCreative, printCreative, validateProject, type Project } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { CreativeStore, ProjectStore, countFrames, exportVideo, queueDirectorJob, resolveFfmpeg, runDirectorJob, DirectorControl } from "../src/index.ts";
import { exampleDir } from "./helpers.ts";

let media: string;
const dirs: string[] = [];

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

beforeAll(async () => {
  media = await mkdtemp(path.join(os.tmpdir(), "ls-director-media-"));
  // Two clips with hard cuts inside (concatenated sources) and a click track at 120 BPM.
  await ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=320x568:rate=30:duration=3", "-f", "lavfi", "-i", "mandelbrot=size=320x568:rate=30", "-filter_complex", "[1:v]trim=duration=3,setpts=PTS-STARTPTS[m];[0:v][m]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(media, "clip-a.mp4")]);
  await ffmpeg(["-f", "lavfi", "-i", "smptehdbars=size=320x568:rate=30:duration=2.5", "-f", "lavfi", "-i", "testsrc=size=320x568:rate=30:duration=3", "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(media, "clip-b.mp4")]);
  await ffmpeg(["-f", "lavfi", "-i", "aevalsrc=0.6*sin(2*PI*180*t)*exp(-25*mod(t\\,0.5)):s=44100:d=14", "-c:a", "libmp3lame", "-b:a", "128k", path.join(media, "music.mp3")]);
}, 120_000);

afterAll(async () => {
  for (const d of [media, ...dirs]) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function newVideoProject(): Promise<ProjectStore> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-director-"));
  dirs.push(dir);
  const ex = JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")) as Project;
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const id of ["font-anton", "font-inter"]) for (const rel of [ex.assets[id]!.path, ex.assets[id]!.license?.notice_path].filter((p): p is string => Boolean(p))) await cp(path.join(exampleDir, rel), path.join(dir, rel));
  const project = newProject({ kind: "video", format: "9:16", name: "Director test", fonts: { heading: ["font-anton", ex.assets["font-anton"]!], body: ["font-inter", ex.assets["font-inter"]!] }, project_id: "director-test" });
  return ProjectStore.create(dir, project);
}

const brief = { format: "reel_short" as const, topic: "Clips that stay editable", prompt: "Why do edits all look the same? Your footage leads. Every layer stays yours.", duration_seconds: 8 };
const files = () => [
  { path: path.join(media, "clip-a.mp4"), role: "footage" as const, tags: ["editable", "layers"] },
  { path: path.join(media, "clip-b.mp4"), role: "footage" as const },
  { path: path.join(media, "music.mp3"), role: "music" as const },
];
const shape = (p: Project, id: string) => findComposition(p, id)!.nodes.map((n) => [n.type, n.timing?.start, n.timing?.duration]);

describe("AI Director vertical slice (offline, no agent)", () => {
  let store: ProjectStore;
  let compositionId: string;

  it("builds a validated native timeline from footage and music", async () => {
    store = await newVideoProject();
    const { job: queued } = await queueDirectorJob(store.dir, brief, files());
    expect(queued.status).toBe("queued");
    // The brief and job are on disk and valid before any analysis starts.
    const creative = new CreativeStore(store.dir);
    expect((await creative.read("brief"))!.topic).toBe(brief.topic);
    const job = await runDirectorJob(store, queued.job_id, { actor: "layerstage:plan-compiler", tool: "test" });
    expect(job.error?.message).toBeUndefined();
    expect(job.status).toBe("succeeded");
    expect(job.history.map((h) => h.status)).toEqual(["queued", "running", "succeeded"]);
    compositionId = job.composition_id!;
    const project = await store.reload();
    const comp = findComposition(project, compositionId)!;
    expect(comp.kind).toBe("video");
    const clipAssets = new Set(comp.nodes.filter((n) => n.type === "video").map((n) => (n.type === "video" ? n.asset_id : "")));
    expect(clipAssets).toEqual(new Set(["clip-a", "clip-b"]));
    expect(comp.nodes.some((n) => n.type === "text" && "literal" in n.text && n.text.literal.trim())).toBe(true);
    const music = comp.nodes.find((n) => n.type === "audio" && n.role === "music");
    expect(music && music.type === "audio" ? music.asset_id : "").toBe("music");
    // Frame aligned, inside the source files, and the generated layers say who made them.
    const tpf = 705_600_000 / 30;
    for (const n of comp.nodes) {
      expect(n.timing!.start % tpf).toBe(0);
      expect(n.timing!.duration % tpf).toBe(0);
      if (n.type === "video" || n.type === "audio") expect(n.source_start + n.timing!.duration).toBeLessThanOrEqual(project.assets[n.asset_id]!.duration!);
      expect(n.provenance).toMatchObject({ source: "agent", actor: "layerstage:plan-compiler", tool: "test" });
    }
    expect(validateProject(JSON.parse(JSON.stringify(project))).ok).toBe(true);
    expect(await store.verifyAssets()).toEqual([]);
    // The analysis measured real frames and found the cuts inside the clips.
    const a = (await creative.read("analysis", "clip-a"))!;
    expect(a.frames_inspected).toBeGreaterThan(20);
    expect(a.shots.filter((s) => s.cut_strength > 0).length).toBeGreaterThanOrEqual(2);
    const m = (await creative.read("analysis", "music"))!;
    expect(m.audio!.bpm).toBeGreaterThan(100);
    expect(m.audio!.bpm).toBeLessThan(140);
    // A plan with hooks, a storyboard and visible score parts; QA ran on the render.
    const plan = (await creative.read("plan"))!;
    expect(plan.hooks.length).toBeGreaterThan(0);
    expect(plan.storyboard[0]!.beat).toBe("hook");
    expect(plan.storyboard.at(-1)!.beat).toBe("cta");
    const qa = (await creative.read("qa"))!;
    expect(qa.checks).toContain("black");
    expect(await creative.readBytes(qa.sheet!)).toBeDefined();
    // History says a plan compiler, not a person, made the build.
    expect((await store.history()).some((h) => h.actor === "layerstage:plan-compiler" && h.compositions.includes(compositionId))).toBe(true);
  }, 240_000);

  it("records a manual edit as one desktop-editor revision and exports that revision", async () => {
    const before = store.project.revision;
    const text = findComposition(store.project, compositionId)!.nodes.find((n) => n.type === "text")!;
    const r = await store.apply({ base_revision: before, actor: "desktop-editor", ops: [{ op: "update_node", node_id: text.node_id, set: { text: { literal: "Edited by hand" } } }] });
    expect(r.ok && r.revision).toBe(before + 1);
    const history = await store.history();
    expect(history.at(-1)).toMatchObject({ revision: before + 1, actor: "desktop-editor" });
    const project = await store.reload();
    const out = await store.exportPath(`${compositionId}.mp4`);
    await exportVideo(store.dir, project, compositionId, out, { format: "mp4", label: "ai" });
    const comp = findComposition(project, compositionId)!;
    expect(comp.kind === "video" && (await countFrames(out))).toBe(comp.kind === "video" ? frameCount(comp.duration, comp.fps) : -1);
  }, 240_000);

  it("is deterministic: the same brief and files give the same timeline", async () => {
    const other = await newVideoProject();
    const { job } = await queueDirectorJob(other.dir, brief, files());
    const done = await runDirectorJob(other, job.job_id, { actor: "layerstage:plan-compiler", tool: "test" });
    expect(done.status).toBe("succeeded");
    const first = await ProjectStore.open(store.dir);
    // Compare with the build as made (before the manual text edit, which changes no timing).
    expect(shape(await other.reload(), done.composition_id!)).toEqual(shape(first.project, compositionId));
  }, 240_000);
});

describe("AI Director jobs", () => {
  it("fails with the file name when a file cannot be imported, and keeps the project unchanged", async () => {
    const store = await newVideoProject();
    const bad = path.join(media, "not-a-video.mp4");
    await writeFile(bad, "this is not a video");
    const { job } = await queueDirectorJob(store.dir, brief, [{ path: bad, role: "footage" }]);
    const before = store.project.compositions.length;
    const done = await runDirectorJob(store, job.job_id, { actor: "layerstage:plan-compiler", tool: "test" });
    expect(done.status).toBe("failed");
    expect(done.error).toMatchObject({ step: "import_media" });
    expect(done.error!.message).toContain("not-a-video.mp4");
    expect((await store.reload()).compositions.length).toBe(before);
  }, 60_000);

  it("pauses, then resumes the same job and skips finished steps", async () => {
    const store = await newVideoProject();
    const { job } = await queueDirectorJob(store.dir, brief, files());
    const control = new DirectorControl();
    const paused = await runDirectorJob(store, job.job_id, { actor: "layerstage:plan-compiler", tool: "test", onEvent: (e) => e.step === "analyze_media" && e.detail.startsWith("Analysing clip-b") && control.stop("pause") }, control);
    expect(paused.status).toBe("paused");
    expect(paused.steps.find((s) => s.name === "import_media")!.status).toBe("done");
    const started: string[] = [];
    const resumed = await runDirectorJob(store, job.job_id, { actor: "layerstage:plan-compiler", tool: "test", onEvent: (e) => e.detail === "started" && started.push(e.step) });
    expect(resumed.status).toBe("succeeded");
    expect(resumed.job_id).toBe(job.job_id);
    expect(started).not.toContain("import_media");
    expect(resumed.history.map((h) => h.status)).toEqual(["queued", "running", "paused", "running", "succeeded"]);
  }, 240_000);

  it("marks a job left running by a crashed process as interrupted", async () => {
    const store = await newVideoProject();
    const creative = new CreativeStore(store.dir);
    const { job } = await queueDirectorJob(store.dir, brief, []);
    await creative.transition(job, "running");
    expect(await creative.interruptStale()).toEqual([job.job_id]);
    expect((await creative.latestJob())!.status).toBe("interrupted");
    await expect(creative.transition((await creative.latestJob())!, "succeeded")).rejects.toThrow(/Cannot change an? interrupted job to succeeded/);
  });
});

describe("creative documents", () => {
  it("round-trip canonically and refuse newer versions, bad JSON and unknown fields", async () => {
    const store = await newVideoProject();
    const { brief: b } = await queueDirectorJob(store.dir, brief, []);
    const text = printCreative("brief", b);
    const back = parseCreative("brief", text);
    expect(back.ok && printCreative("brief", back.value)).toBe(text);
    expect(parseCreative("brief", "{not json").ok).toBe(false);
    expect(parseCreative("brief", JSON.stringify({ ...b, schema_version: 2 }))).toMatchObject({ ok: false, error: "newer_version" });
    const unknown = parseCreative("brief", JSON.stringify({ ...b, colour: "red" }));
    expect(unknown.ok).toBe(false);
    // project.json of a creative project still passes the strict project schema.
    expect(validateProject(JSON.parse(await readFile(path.join(store.dir, "project.json"), "utf8"))).ok).toBe(true);
  });
});
