/**
 * The AI Director pipeline: a persisted, resumable job that takes a brief and
 * the person's files to a saved, editable video composition.
 *
 *   import_media → analyze_media → analyze_reference → plan → approve
 *   → build → validate → review (QA, up to 3 targeted fix passes) → export
 *
 * Every step writes its output to the creative store before the job moves
 * on, records an input hash, and is skipped on resume when its output exists
 * with the same hash. All project changes are revision-checked patches
 * through ProjectStore. It runs fully offline with no agent; an agent can
 * supply the copy, a hook choice or its own weights through the options.
 */
import path from "node:path";
import { contentHash, findComposition, nowIso, validateProject, type CreativeBrief, type CreativeJob, type CreativePlan, type MediaAnalysis, type QaReport, type ReferenceFingerprint } from "@layerstage/core";
import { compilePlan, completeBrief, paletteFor, planVideo, type BriefInput, type PlanCopy, type ScoreWeights } from "@layerstage/edits";
import { analyzeAudio, analyzeVideo } from "./analyze.ts";
import { buildDirectedInStore } from "./build-directed.ts";
import { CreativeStore, markJobLive } from "./creative-store.ts";
import { exportVideo } from "./export.ts";
import { importMediaFile } from "./import.ts";
import { fixOps, reviewComposition } from "./qa.ts";
import { fingerprintFrom } from "./reference.ts";
import type { ProjectStore } from "./store.ts";
import { resolveInside } from "./paths.ts";

export const DIRECTOR_STEPS = ["import_media", "analyze_media", "analyze_reference", "plan", "approve", "build", "validate", "review", "export"] as const;
export type DirectorStep = (typeof DIRECTOR_STEPS)[number];

export interface DirectorFile {
  path: string;
  role: "footage" | "music" | "reference";
  tags?: string[];
}

export interface DirectorEvent {
  job: CreativeJob;
  step: DirectorStep | "status";
  detail: string;
}

export interface DirectorOptions {
  /** Recorded in history.jsonl and on every node: `layerstage:plan-compiler` without an agent, `mcp:<client>` with one. */
  actor: string;
  /** provenance.tool of the generated nodes. */
  tool: string;
  fontsDir?: string;
  sfxDir?: string;
  copy?: PlanCopy;
  hook_id?: string;
  weights?: Partial<ScoreWeights>;
  /** Stop after planning until approvePlan() is called. */
  requireApproval?: boolean;
  /** Export an MP4 at the end and check it. Default false. */
  export?: boolean;
  /** QA refinement passes. Default 3. */
  maxPasses?: number;
  onEvent?: (e: DirectorEvent) => void;
}

/** Stops a running job: "pause" keeps it resumable, "cancel" ends it. */
export class DirectorControl {
  private readonly controller = new AbortController();
  reason: "pause" | "cancel" | undefined;
  get signal() {
    return this.controller.signal;
  }
  stop(reason: "pause" | "cancel") {
    this.reason = reason;
    this.controller.abort(reason);
  }
}

class Stopped extends Error {}

/**
 * Saves the brief draft and a queued job. Call right after the project folder
 * is created, before any analysis. Throws (and writes nothing more) if the
 * brief is invalid.
 */
export async function queueDirectorJob(projectDir: string, input: BriefInput, files: DirectorFile[], idempotencyKey?: string): Promise<{ brief: CreativeBrief; job: CreativeJob }> {
  const creative = new CreativeStore(projectDir);
  const { brief, problems } = completeBrief(input, [], nowIso());
  if (!brief) throw new Error(problems.map((p) => `${p.field}: ${p.message}`).join("; "));
  await creative.write("brief", brief);
  await creative.writeFile("inputs.json", JSON.stringify({ files: files.map((f) => ({ path: f.path, role: f.role, tags: f.tags ?? [] })) }, null, 2));
  const job = await creative.createJob("director_build", contentHash({ brief: { ...brief, created_at: "" }, files }), [...DIRECTOR_STEPS], idempotencyKey);
  return { brief, job };
}

/** The files a queued job was given (kept so a resume can import what is missing). */
export async function jobFiles(projectDir: string): Promise<DirectorFile[]> {
  const raw = await new CreativeStore(projectDir).readBytes("inputs.json");
  if (!raw) return [];
  const parsed = JSON.parse(raw.toString("utf8")) as { files?: DirectorFile[] };
  return Array.isArray(parsed.files) ? parsed.files.filter((f) => typeof f?.path === "string" && ["footage", "music", "reference"].includes(f.role)) : [];
}

/** Runs (or resumes) a director job on an open project store. Resolves with the final job record. */
export async function runDirectorJob(store: ProjectStore, jobId: string, options: DirectorOptions, control = new DirectorControl()): Promise<CreativeJob> {
  const creative = new CreativeStore(store.dir);
  let job = await creative.read("job", jobId);
  if (!job) throw new Error(`No job ${jobId}`);
  if (job.status !== "running") job = await creative.transition(job, "running");
  markJobLive(job.job_id, true);
  const emit = (step: DirectorEvent["step"], detail: string) => options.onEvent?.({ job: job!, step, detail });
  emit("status", "running");
  const files = await jobFiles(store.dir);
  let current: DirectorStep = "import_media";

  const step = async (name: DirectorStep, inputHash: string, run: () => Promise<{ detail: string; revision?: number } | "skip">) => {
    current = name;
    if (control.signal.aborted) throw new Stopped();
    const i = job!.steps.findIndex((s) => s.name === name);
    const prev = job!.steps[i];
    if (prev?.status === "done" && prev.input_hash === inputHash) return;
    job!.steps[i] = { name, status: "running", input_hash: inputHash, started_at: nowIso() };
    await creative.saveJob(job!);
    emit(name, "started");
    const r = await run();
    if (control.signal.aborted) throw new Stopped();
    job!.steps[i] = { ...job!.steps[i]!, status: "done", finished_at: nowIso(), detail: r === "skip" ? "Not needed" : r.detail.slice(0, 2000), ...(r !== "skip" && r.revision !== undefined ? { revision: r.revision } : {}) };
    if (r !== "skip" && r.revision !== undefined) job!.revisions = [...job!.revisions, r.revision];
    await creative.saveJob(job!);
    emit(name, r === "skip" ? "skipped" : r.detail);
  };

  try {
    let brief = (await creative.read("brief"))!;

    await step("import_media", contentHash(files), async () => {
      if (brief.media.length || !files.length) return { detail: brief.media.length ? `${brief.media.length} files already imported` : "No files supplied" };
      const media: CreativeBrief["media"] = [];
      let music: string | undefined;
      let reference: string | undefined;
      for (const f of files) {
        if (control.signal.aborted) throw new Stopped();
        let r: Awaited<ReturnType<typeof importMediaFile>>;
        try {
          r = await importMediaFile(store, f.path);
        } catch (error) {
          throw new Error(`Could not import ${path.basename(f.path)}: ${(error as Error).message}`);
        }
        if (!r.result.ok) throw new Error(`Could not import ${path.basename(f.path)}: ${r.result.issues[0]?.message ?? r.result.reason}`);
        if (r.kind === "font") continue;
        if (f.role === "music" && r.kind === "audio") music ??= r.asset_id;
        else if (f.role === "reference" && r.kind === "video") reference ??= r.asset_id;
        else media.push({ asset_id: r.asset_id, kind: r.kind, original_name: path.basename(f.path).slice(0, 260), ...(f.tags?.length ? { tags: f.tags.slice(0, 20) } : {}) });
        // A song put in with the footage is the music when none was named.
        if (f.role === "footage" && r.kind === "audio" && !music) music = r.asset_id;
      }
      brief = { ...brief, media, ...(music ? { music_asset_id: music } : {}), ...(reference ? { reference_asset_id: reference } : {}) };
      await creative.write("brief", brief);
      return { detail: `Imported ${media.length} file(s)${music ? `, music ${music}` : ""}${reference ? `, reference ${reference}` : ""}`, revision: store.project.revision };
    });

    const project = await store.reload();
    const toAnalyze = [...brief.media.filter((m) => m.kind !== "image").map((m) => m.asset_id), ...(brief.music_asset_id ? [brief.music_asset_id] : [])];
    const shaOf = (id: string) => project.assets[id]?.sha256 ?? "";
    await step("analyze_media", contentHash(toAnalyze.map((id) => [id, shaOf(id)])), async () => {
      let frames = 0;
      let shots = 0;
      for (const id of toAnalyze) {
        const asset = project.assets[id];
        if (!asset) throw new Error(`Asset ${id} is missing from the project`);
        const existing = await creative.read("analysis", id).catch(() => undefined);
        if (existing?.sha256 === asset.sha256) {
          frames += existing.frames_inspected;
          shots += existing.shots.length;
          continue;
        }
        const file = await resolveInside(store.dir, asset.path);
        const tags = brief.media.find((m) => m.asset_id === id)?.tags;
        emit("analyze_media", `Analysing ${id}`);
        const a = asset.kind === "video" ? await analyzeVideo(file, { asset_id: id, sha256: asset.sha256 }, { thumbsDir: creative.path("thumbs"), signal: control.signal, ...(tags ? { tags } : {}), onProgress: (d) => emit("analyze_media", `${id}: ${d}`) }) : await analyzeAudio(file, { asset_id: id, sha256: asset.sha256 }, { signal: control.signal });
        await creative.write("analysis", a, id);
        frames += a.frames_inspected;
        shots += a.shots.length;
      }
      return { detail: `${toAnalyze.length} file(s) analysed: ${frames} frames inspected, ${shots} shot candidates` };
    });

    await step("analyze_reference", contentHash([brief.reference_asset_id ?? "", brief.reference_asset_id ? shaOf(brief.reference_asset_id) : ""]), async () => {
      if (!brief.reference_asset_id) return "skip";
      const asset = project.assets[brief.reference_asset_id]!;
      const file = await resolveInside(store.dir, asset.path);
      // The reference is measured without thumbnails: none of its pictures are kept.
      const a = await analyzeVideo(file, { asset_id: brief.reference_asset_id, sha256: asset.sha256 }, { signal: control.signal });
      const fp = fingerprintFrom(a);
      const old = await creative.read("reference").catch(() => undefined);
      // Keep the person's on/off choices across a re-analysis.
      if (old) for (const f of fp.features) f.enabled = old.features.find((o) => o.id === f.id)?.enabled ?? f.enabled;
      await creative.write("reference", fp);
      return { detail: `Reference: ${fp.measured.shots} shots, ${fp.measured.cuts_per_minute} cuts/min, median shot ${fp.measured.shot_seconds.median} s` };
    });

    const analyses: MediaAnalysis[] = [];
    for (const id of toAnalyze) {
      const a = await creative.read("analysis", id).catch(() => undefined);
      if (a) analyses.push(a);
    }
    const reference = brief.reference_asset_id ? await creative.read("reference").catch(() => undefined) : undefined;
    const planHash = contentHash({ brief: { ...brief, created_at: "" }, a: analyses.map((a) => a.sha256), r: reference?.features ?? null, copy: options.copy ?? null, hook: options.hook_id ?? null, w: options.weights ?? null });
    await step("plan", planHash, async () => {
      const plan = planVideo(brief, analyses, reference, { ...(options.copy ? { copy: options.copy } : {}), ...(options.hook_id ? { hook_id: options.hook_id } : {}), ...(options.weights ? { weights: options.weights } : {}), images: brief.media.filter((m) => m.kind === "image").map((m) => m.asset_id) });
      await creative.archivePlan();
      await creative.write("plan", { ...plan, approved: !options.requireApproval, ...(!options.requireApproval ? { approved_at: nowIso() } : {}) });
      const hook = plan.hooks.find((h) => h.chosen);
      return { detail: `${plan.storyboard.length} shots in ${plan.structure.join(" → ")}; hook "${hook?.text ?? "none"}"; ${plan.search.method} search over ${plan.search.explored} options${plan.search.timed_out ? " (time limit hit, best plan kept)" : ""}` };
    });

    let plan = (await creative.read("plan"))!;
    await step("approve", contentHash(plan), async () => {
      if (plan.approved) return { detail: options.requireApproval ? "Approved" : "Approved automatically (plan approval is off for this project)" };
      job = await creative.transition(job!, "paused");
      emit("approve", "Waiting for you to approve the storyboard");
      throw new Stopped();
    });
    plan = (await creative.read("plan"))!;

    // A rebuild replaces the composition only if nobody edited it by hand since; else it adds a new version.
    const previous = (await creative.jobs()).filter((j) => j.composition_id && j.job_id !== job!.job_id).at(-1)?.composition_id ?? job.composition_id;
    let replace: string | undefined;
    if (previous && findComposition(store.project, previous)) {
      const history = await store.history();
      const built = Math.max(0, ...(await creative.jobs()).flatMap((j) => j.revisions));
      const touched = history.some((h) => h.revision > built && h.actor === "desktop-editor" && h.compositions.includes(previous));
      if (!touched) replace = previous;
    }
    await step("build", contentHash({ plan: { ...plan, created_at: "", approved_at: "" } }), async () => {
      const input = compilePlan(brief, plan, { name: brief.name, ...paletteFor(store.project.tokens) });
      const { result, built, notes } = await buildDirectedInStore(store, input, { actor: options.actor, tool: options.tool, message: `AI Director: ${brief.name}`, ...(options.fontsDir ? { fontsDir: options.fontsDir } : {}), ...(options.sfxDir ? { sfxDir: options.sfxDir } : {}), ...(replace ? { replace } : { first: true }) });
      if (!result.ok || !built) throw new Error(`The build was rejected: ${result.ok ? "no composition" : `${result.reason}: ${result.issues.map((i) => `${i.path} ${i.message}`).join("; ")}`}`);
      job!.composition_id = built.composition_id;
      if (notes.length || built.notes.length) job!.warnings = [...job!.warnings, ...notes, ...built.notes].slice(-200);
      return { detail: `${replace ? "Rebuilt" : "Built"} ${built.composition_id}: ${built.scenes.length} scenes, ${input.scenes.reduce((n, s) => n + s.layers.length, 0)} titles and graphics, ${built.seconds.toFixed(1)} s`, revision: result.revision };
    });

    await step("validate", contentHash(store.project.revision), async () => {
      const p = await store.reload();
      const v = validateProject(JSON.parse(JSON.stringify(p)));
      const assets = await store.verifyAssets();
      if (!v.ok || assets.length) throw new Error(`Validation found ${v.issues.length + assets.length} issue(s): ${[...v.issues, ...assets].slice(0, 8).map((i) => i.message).join("; ")}`);
      return { detail: `project.json valid and every asset matches its sha256 (revision ${p.revision})` };
    });

    const compositionId = job.composition_id!;
    await step("review", contentHash(store.project.revision), async () => {
      const max = options.maxPasses ?? 3;
      let report: QaReport | undefined;
      const fixedIds: string[] = [];
      let pass = 0;
      for (; pass <= max; pass++) {
        report = await reviewComposition(store, compositionId, { sheet: async (png) => (await creative.writeFile(`qa/sheet-r${store.project.revision}.png`, png), `qa/sheet-r${store.project.revision}.png`) });
        const open = report.findings.filter((f) => !f.intentional && f.severity !== "info");
        if (!open.length || pass === max) break;
        const { ops, fixed } = fixOps(store.project, compositionId, open);
        if (!ops.length) break;
        const r = await store.update(() => ops, { actor: options.actor, message: `QA fix pass ${pass + 1}` });
        if (!r.ok) break;
        job!.revisions = [...job!.revisions, r.revision];
        fixedIds.push(...fixed.map((id) => `${pass + 1}:${open.find((f) => f.id === id)?.message.slice(0, 80) ?? id}`));
        emit("review", `Pass ${pass + 1}: fixed ${fixed.length} problem(s)`);
      }
      const final = { ...report!, passes: pass };
      await creative.write("qa", final);
      const defects = final.findings.filter((f) => f.severity === "defect" && !f.intentional).length;
      const warnings = final.findings.filter((f) => f.severity === "warning").length;
      return { detail: `${final.checks.length} checks, ${pass} fix pass(es), ${fixedIds.length} fix(es); left: ${defects} defect(s), ${warnings} warning(s)`, revision: store.project.revision };
    });

    await step("export", contentHash([store.project.revision, Boolean(options.export)]), async () => {
      if (!options.export) return "skip";
      const p = await store.reload();
      const out = await store.exportPath(`${compositionId}-r${p.revision}.mp4`);
      const report = await exportVideo(store.dir, p, compositionId, out, { format: "mp4", label: "ai" });
      const qa = await reviewComposition(store, compositionId, { exportFile: report.output, times: [] });
      const prior = (await creative.read("qa"))!;
      // Only the export checks are new here; the timeline checks already ran in review.
      const exportChecks = ["timing", "clipping", "silence", "audio", "parity"];
      const fresh = qa.findings.filter((f) => exportChecks.includes(f.check));
      await creative.write("qa", { ...prior, checks: [...new Set([...prior.checks, ...qa.checks])], findings: [...prior.findings, ...fresh.map((f, i) => ({ ...f, id: `qa-x${i + 1}` }))], ...(qa.export ? { export: qa.export } : {}) });
      const ex = qa.export!;
      return { detail: `Exported ${path.basename(report.output)}: ${ex.frames}/${ex.expected_frames} frames, audio peak ${ex.peak_dbfs ?? "n/a"} dBFS, mean ${ex.mean_dbfs ?? "n/a"} dBFS` };
    });

    job = await creative.transition(job, "succeeded");
    emit("status", "succeeded");
    return job;
  } catch (error) {
    const latest = (await creative.read("job", jobId).catch(() => undefined)) ?? job!;
    job = { ...latest, steps: job!.steps, revisions: job!.revisions, warnings: job!.warnings, ...(job!.composition_id ? { composition_id: job!.composition_id } : {}) };
    if (error instanceof Stopped || control.signal.aborted) {
      const i = job.steps.findIndex((s) => s.name === current);
      if (i >= 0 && job.steps[i]!.status === "running") job.steps[i] = { name: current, status: "pending" };
      if (job.status === "running") job = await creative.transition({ ...job }, control.reason === "cancel" ? "cancelled" : "paused");
      else await creative.saveJob(job);
      emit("status", job.status);
      return job;
    }
    const message = error instanceof Error ? error.message : String(error);
    const i = job.steps.findIndex((s) => s.name === current);
    const hash = job.steps[i]?.input_hash ?? "";
    if (i >= 0) job.steps[i] = { ...job.steps[i]!, status: "failed", finished_at: nowIso(), detail: message.slice(0, 2000) };
    job = { ...job, error: { step: current, message: message.slice(0, 4000), input_hash: hash, at: nowIso() } };
    job = await creative.transition(job, "failed");
    emit("status", `failed: ${message}`);
    return job;
  } finally {
    markJobLive(jobId, false);
  }
}

/** Marks the current plan approved, optionally choosing another hook (which re-plans). */
export async function approvePlan(projectDir: string): Promise<CreativePlan> {
  const creative = new CreativeStore(projectDir);
  const plan = await creative.read("plan");
  if (!plan) throw new Error("There is no plan to approve yet");
  const next = { ...plan, approved: true, approved_at: nowIso() };
  await creative.write("plan", next);
  return next;
}

/** Changes which reference features the plan uses. Takes effect on the next plan. */
export async function setReferenceFeatures(projectDir: string, enabled: Record<string, boolean>): Promise<ReferenceFingerprint> {
  const creative = new CreativeStore(projectDir);
  const fp = await creative.read("reference");
  if (!fp) throw new Error("This project has no analysed reference");
  const next = { ...fp, features: fp.features.map((f) => (f.id in enabled ? { ...f, enabled: Boolean(enabled[f.id]) } : f)) };
  await creative.write("reference", next);
  return next;
}

/** A new job that re-plans and rebuilds from the saved analysis (for example with another hook, or an agent's copy). */
export async function queueRebuild(projectDir: string, reason: string): Promise<CreativeJob> {
  const creative = new CreativeStore(projectDir);
  const brief = await creative.read("brief");
  if (!brief) throw new Error("This project was not made with Create with AI");
  return creative.createJob("director_rebuild", contentHash({ brief: { ...brief, created_at: "" }, reason, at: Date.now() }), [...DIRECTOR_STEPS]);
}
