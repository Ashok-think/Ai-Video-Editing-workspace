/**
 * Create with AI in the desktop app: the person's file picks, durable project
 * creation, and running the AI Director job with progress for the
 * Production panel. Runs fully offline with the built-in director.
 *
 * The renderer never sees or sends file paths: picked files get a random
 * token here, and only tokens come back.
 */
import { randomBytes } from "node:crypto";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { CREATIVE_FORMATS, type CreativeBrief, type MediaAnalysis } from "@layerstage/core";
import { completeBrief } from "@layerstage/edits";
import {
  AUDIO_EXTENSIONS,
  CreativeStore,
  DirectorControl,
  IMAGE_EXTENSIONS,
  ProjectStore,
  VIDEO_EXTENSIONS,
  approvePlan,
  fontsDir,
  queueDirectorJob,
  queueRebuild,
  runDirectorJob,
  setReferenceFeatures,
  sfxDir,
  type DirectorFile,
} from "@layerstage/engine";
import type { CreateWithAiRequest, CreativeState, DirectorAction, DirectorProgress, PickedMedia, PickKind } from "../shared/api.ts";

const MAX_PICKS = 200;

export class CreativeService {
  private picks = new Map<string, { path: string; kind: PickedMedia["kind"] }>();
  private running = new Map<string, DirectorControl>();

  constructor(private readonly emit: (p: DirectorProgress) => void) {}

  extensions(kind: PickKind): string[] {
    if (kind === "music") return AUDIO_EXTENSIONS;
    if (kind === "reference") return [".mp4", ".mov"];
    return [...VIDEO_EXTENSIONS, ...IMAGE_EXTENSIONS, ...AUDIO_EXTENSIONS];
  }

  /** Remembers files the person picked in a dialog and returns tokens for them. */
  async remember(files: string[], kind: PickKind): Promise<PickedMedia[]> {
    const out: PickedMedia[] = [];
    for (const file of files.slice(0, MAX_PICKS)) {
      if (!path.isAbsolute(file) || file.includes("\0") || /^\\\\[.?]\\/.test(file)) continue;
      const ext = path.extname(file).toLowerCase();
      if (!this.extensions(kind).includes(ext)) continue;
      const info = await lstat(file).catch(() => undefined);
      if (!info?.isFile()) continue;
      const mediaKind: PickedMedia["kind"] = VIDEO_EXTENSIONS.includes(ext) ? "video" : AUDIO_EXTENSIONS.includes(ext) ? "audio" : "image";
      const token = randomBytes(12).toString("hex");
      this.picks.set(token, { path: file, kind: mediaKind });
      out.push({ token, name: path.basename(file), kind: mediaKind, bytes: info.size });
    }
    return out;
  }

  /** The paths behind picked-file tokens (for Pro projects, which import them as assets). */
  pathsOf(tokens: unknown[]): string[] {
    return tokens.map((t) => this.file(t));
  }

  private file(token: unknown): string {
    const p = typeof token === "string" ? this.picks.get(token) : undefined;
    if (!p) throw new Error("A chosen file is no longer available. Choose it again.");
    return p.path;
  }

  /**
   * Validates the brief, creates the project folder, saves the brief and a
   * queued job (in that order, before any analysis), then runs the job.
   * `scaffold` makes the folder; `touch` adds it to Recent Projects.
   */
  async create(request: CreateWithAiRequest, scaffold: (name: string, aspect: CreativeBrief["aspect"]) => Promise<string>, touch: (dir: string) => Promise<void>): Promise<{ dir: string; ok: boolean; composition_id?: string; error?: string }> {
    if (!request || typeof request !== "object" || !CREATIVE_FORMATS.includes(request.brief?.format)) throw new Error("Invalid Create with AI request");
    const { brief, problems } = completeBrief(request.brief, [], new Date().toISOString());
    if (!brief) throw new Error(problems.map((p) => p.message).join("; "));
    if (brief.format === "edit_from_reference" && !request.reference) throw new Error("Edit from Reference needs a reference video file (MP4 or MOV)");
    const files: DirectorFile[] = [
      ...(request.footage ?? []).slice(0, MAX_PICKS).map((f) => ({ path: this.file(f.token), role: "footage" as const, ...(Array.isArray(f.tags) ? { tags: f.tags.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim().slice(0, 40)).slice(0, 20) } : {}) })),
      ...(request.music ? [{ path: this.file(request.music), role: "music" as const }] : []),
      ...(request.reference ? [{ path: this.file(request.reference), role: "reference" as const }] : []),
    ];
    let dir: string;
    try {
      dir = await scaffold(brief.name, brief.aspect);
    } catch (error) {
      throw new Error(`Could not create the project folder: ${(error as Error).message}`);
    }
    try {
      await queueDirectorJob(dir, request.brief, files);
    } catch (error) {
      throw new Error(`Could not save the creative brief: ${(error as Error).message}`);
    }
    await touch(dir);
    const job = await this.run(dir, {});
    const composition = job.composition_id ? { composition_id: job.composition_id } : {};
    return job.status === "succeeded" ? { dir, ok: true, ...composition } : { dir, ok: false, ...composition, error: job.error ? `${job.error.step}: ${job.error.message}` : `The job is ${job.status}` };
  }

  /** Runs the latest job of a project (new, resumed or rebuilt). */
  private async run(dir: string, extra: { hook_id?: string; requireApproval?: boolean }) {
    const creative = new CreativeStore(dir);
    const latest = await creative.latestJob();
    if (!latest) throw new Error("This project has no AI Director job");
    if (this.running.has(dir)) throw new Error("The AI Director is already working on this project");
    const store = await ProjectStore.open(dir);
    const control = new DirectorControl();
    this.running.set(dir, control);
    try {
      return await runDirectorJob(
        store,
        latest.job_id,
        {
          actor: "layerstage:plan-compiler",
          tool: "create_with_ai",
          ...(fontsDir(import.meta.dirname) ? { fontsDir: fontsDir(import.meta.dirname)! } : {}),
          ...(sfxDir(import.meta.dirname) ? { sfxDir: sfxDir(import.meta.dirname)! } : {}),
          ...extra,
          onEvent: (e) => this.emit({ dir, job_id: e.job.job_id, step: e.step, detail: e.detail, status: e.job.status }),
        },
        control,
      );
    } finally {
      this.running.delete(dir);
    }
  }

  async action(dir: string, action: DirectorAction, arg?: unknown): Promise<void> {
    const creative = new CreativeStore(dir);
    switch (action) {
      case "pause":
      case "cancel": {
        const control = this.running.get(dir);
        if (control) return control.stop(action);
        const job = await creative.latestJob();
        if (job && action === "cancel" && ["paused", "failed", "interrupted", "queued"].includes(job.status)) await creative.transition(job, "cancelled");
        return;
      }
      case "resume": {
        const job = await creative.latestJob();
        if (!job || !["paused", "failed", "interrupted"].includes(job.status)) throw new Error(`Nothing to resume: the job is ${job?.status ?? "missing"}`);
        void this.run(dir, {}).catch(() => undefined);
        return;
      }
      case "approve": {
        await approvePlan(dir);
        const job = await creative.latestJob();
        if (job?.status === "paused") void this.run(dir, {}).catch(() => undefined);
        return;
      }
      case "rebuild": {
        const hook = typeof arg === "string" && /^hook-\d{1,2}$/.test(arg) ? arg : undefined;
        await queueRebuild(dir, hook ? `hook ${hook}` : "rebuild");
        void this.run(dir, hook ? { hook_id: hook } : {}).catch(() => undefined);
        return;
      }
      case "reference": {
        const changes = arg && typeof arg === "object" ? Object.fromEntries(Object.entries(arg as Record<string, unknown>).filter(([k, v]) => /^[a-z][a-z0-9_-]{0,39}$/.test(k) && typeof v === "boolean")) : {};
        await setReferenceFeatures(dir, changes as Record<string, boolean>);
        return;
      }
    }
  }

  isRunning(dir: string): boolean {
    return this.running.has(dir);
  }

  /** Everything the Production panel shows, with thumbnails as data URLs. */
  async state(dir: string): Promise<CreativeState | null> {
    const creative = new CreativeStore(dir);
    const brief = await creative.read("brief").catch(() => undefined);
    if (!brief) return null;
    const errors: string[] = [];
    const safe = async <T>(f: () => Promise<T>) => {
      try {
        return await f();
      } catch (error) {
        errors.push((error as Error).message);
        return undefined;
      }
    };
    const job = await safe(() => creative.latestJob());
    const plan = await safe(() => creative.read("plan"));
    const reference = await safe(() => creative.read("reference"));
    const qa = await safe(() => creative.read("qa"));
    const analyses: MediaAnalysis[] = [];
    for (const id of [...brief.media.map((m) => m.asset_id), ...(brief.music_asset_id ? [brief.music_asset_id] : [])]) {
      const a = await safe(() => creative.read("analysis", id));
      if (a) analyses.push(a);
    }
    const thumbs: Record<string, string> = {};
    const wanted = new Set([...(plan?.storyboard.map((s) => s.thumb) ?? []), ...analyses.flatMap((a) => a.shots.map((s) => s.thumb))].filter((t): t is string => Boolean(t)));
    for (const t of [...wanted].slice(0, 400)) {
      const b = await creative.readBytes(t);
      if (b) thumbs[t] = `data:image/jpeg;base64,${b.toString("base64")}`;
    }
    const sheetBytes = qa?.sheet ? await creative.readBytes(qa.sheet) : undefined;
    return {
      brief,
      ...(job ? { job } : {}),
      ...(plan ? { plan } : {}),
      ...(reference ? { reference } : {}),
      ...(qa ? { qa } : {}),
      analyses: analyses.map((a) => ({ asset_id: a.asset_id, kind: a.kind, frames_inspected: a.frames_inspected, sample_fps: a.sample_fps, duration: a.duration, methods: a.methods, shots: a.shots, ...(a.audio ? { audio: { bpm: a.audio.bpm, beats: a.audio.beats.length, strong_beats: a.audio.strong_beats.length, peak_dbfs: a.audio.peak_dbfs, rms_dbfs: a.audio.rms_dbfs, clipped_samples: a.audio.clipped_samples, envelope: a.audio.envelope.slice(0, 600) } } : {}) })),
      thumbs,
      ...(sheetBytes ? { sheet: `data:image/png;base64,${sheetBytes.toString("base64")}` } : {}),
      running: this.isRunning(dir),
      ...(errors.length ? { errors } : {}),
    };
  }
}

/** Creative stage and job status for a Home card: the step running or last finished. */
export async function creativeSummary(dir: string): Promise<{ stage: string; status: string } | { unreadable: true } | undefined> {
  const creative = new CreativeStore(dir);
  if (!(await creative.exists("brief"))) return undefined;
  try {
    await creative.interruptStale();
    const job = await creative.latestJob();
    if (!job) return undefined;
    const running = job.steps.find((s) => s.status === "running");
    const done = [...job.steps].reverse().find((s) => s.status === "done");
    const failed = job.steps.find((s) => s.status === "failed");
    return { stage: (running ?? failed ?? done)?.name.replace(/_/g, " ") ?? "queued", status: job.status };
  } catch {
    return { unreadable: true };
  }
}
