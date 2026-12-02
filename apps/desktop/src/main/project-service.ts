import { copyFile, cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createReadStream, watch, type FSWatcher } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { utilityProcess, type UtilityProcess } from "electron";
import { ReviewMark, creditsFor, parseProject, type Asset, type PatchResult, type Project } from "@layerstage/core";
import { FORMAT_IDS, newProject, posterTemplate, slugify } from "@layerstage/edits";
import { detectExtras, resourceStatus, transcribeLocal, transcribeWithWhisper, LOCK_FILE, PROJECT_FILE, LocalRenderer, ProjectStore, ReviewStore, applyReviewPatch, fontsDir, importLibraryFont, importLibrarySound, previewReviewPatch, sfxDir, importMediaFile, rerenderScene, resolveInside, sceneInfo, scenePreviewInput, serializeProject } from "@layerstage/engine";
import { ScenePreview } from "./scene-preview.ts";
import type { ReviewDecision, SceneFrameResult } from "../shared/api.ts";
import { ProJobs, buildPosterTemplate, draftSceneSources } from "@layerstage/engine";
import type { CommentOutcome, SceneInfoView, CreditsSummary, ExportOutcome, ExportProgress, ExportRequest, ImportOutcome, NewProjectRequest, OpenedProject } from "../shared/api.ts";
import type { ExportJob, WorkerMessage } from "./export-worker.ts";
import { parseRange } from "./range.ts";
import exportWorkerPath from "./export-worker.ts?modulePath";

/**
 * Owns the one open project in the main process: the store, a watcher that
 * notices writes from other processes (the MCP server), the asset protocol and
 * export jobs.
 */
export class ProjectService {
  private readonly preview = new ScenePreview();
  private previewEpoch = 0;
  private store: ProjectStore | undefined;
  private watcher: FSWatcher | undefined;
  private lastRevision = -1;
  private debounce: NodeJS.Timeout | undefined;
  private readonly workers = new Set<UtilityProcess>();

  constructor(
    private readonly onExternalChange: (project: Project) => void,
    private readonly onExportProgress: (progress: ExportProgress) => void,
  ) {}

  get dir(): string | undefined {
    return this.store?.dir;
  }

  get projectName(): string | undefined {
    return this.store?.project.name;
  }

  /**
   * Adds a font from the bundled library. Installed builds ship it in
   * resources/fonts; in development it is packages/fonts. Both are found by
   * walking up from this file.
   */
  async addLibraryFont(fontId: string): Promise<{ asset_id: string; project: Project }> {
    const store = this.requireStore();
    const dir = fontsDir(import.meta.dirname);
    if (!dir) throw new Error("The font library is missing from this installation.");
    const r = await importLibraryFont(store, fontId, { dir, actor: "desktop-editor" });
    if (r.result) {
      if (!r.result.ok) throw new Error(r.result.issues[0]?.message ?? r.result.reason);
      this.lastRevision = r.result.revision;
    }
    return { asset_id: r.asset_id, project: store.project };
  }

  /** Adds a bundled sound effect (resources/sfx when installed, packages/sfx in development). */
  async addLibrarySound(soundId: string): Promise<{ asset_id: string; project: Project }> {
    const store = this.requireStore();
    const dir = sfxDir(import.meta.dirname);
    if (!dir) throw new Error("The sound library is missing from this installation.");
    const r = await importLibrarySound(store, soundId, { dir, actor: "desktop-editor" });
    if (r.result) {
      if (!r.result.ok) throw new Error(r.result.issues[0]?.message ?? r.result.reason);
      this.lastRevision = r.result.revision;
    }
    return { asset_id: r.asset_id, project: store.project };
  }

  /** Copies images, fonts, video and audio into the project's assets folder and registers them. */
  async importFiles(files: string[]): Promise<ImportOutcome> {
    const store = this.requireStore();
    const imported: string[] = [];
    const errors: string[] = [];
    for (const file of files.slice(0, 200)) {
      try {
        const { asset_id, result } = await importMediaFile(store, file);
        if (result.ok) {
          imported.push(asset_id);
          this.lastRevision = result.revision;
        } else errors.push(`${path.basename(file)}: ${result.issues[0]?.message ?? result.reason}`);
      } catch (error) {
        errors.push(`${path.basename(file)}: ${(error as Error).message}`);
      }
    }
    return { imported, errors, project: store.project };
  }

  /**
   * Creates a new project folder under `parentDir` with one empty composition
   * and the example's open-licence fonts, then opens it.
   */
  async create(request: NewProjectRequest, exampleSource: string, parentDir: string): Promise<OpenedProject> {
    const template = request?.kind === "image" && typeof request.template === "string" ? posterTemplate(request.template) : undefined;
    if (request?.kind === "image" && request.template !== undefined && !template) throw new Error("Unknown poster template");
    const dir = await this.scaffold(template && !request.name ? { ...request, name: template.name } : request, exampleSource, parentDir);
    // A template is laid out before the project opens, so the editor shows it at once (one undoable revision).
    if (template) await buildPosterTemplate(await ProjectStore.open(dir), template.id, request.format, { actor: "desktop-editor" });
    return this.open(dir);
  }

  /** Writes a new project folder (one empty composition, the example's fonts) without opening it. */
  async scaffold(request: NewProjectRequest, exampleSource: string, parentDir: string): Promise<string> {
    if (!request || (request.kind !== "video" && request.kind !== "image") || !(request.format in FORMAT_IDS)) throw new Error("Invalid new project request");
    const name = (typeof request.name === "string" && request.name.trim()) || (request.kind === "video" ? "Untitled video" : "Untitled poster");
    const slug = slugify(name);
    await mkdir(parentDir, { recursive: true });
    let dir = path.join(parentDir, slug);
    for (let i = 2; await stat(dir).then(() => true, () => false); i++) dir = path.join(parentDir, `${slug}-${i}`);
    const example = parseProject(JSON.parse(await readFile(path.join(exampleSource, PROJECT_FILE), "utf8")));
    const font = (id: string): [string, Asset] => {
      const asset = example.assets[id];
      if (!asset || asset.kind !== "font") throw new Error(`The bundled example is missing font ${id}`);
      return [id, asset];
    };
    const fonts = { heading: font("font-anton"), body: font("font-inter") };
    await mkdir(path.join(dir, "assets"), { recursive: true });
    for (const [, asset] of [fonts.heading, fonts.body]) {
      for (const rel of [asset.path, asset.license?.notice_path].filter((p): p is string => Boolean(p))) {
        await copyFile(await resolveInside(exampleSource, rel), await resolveInside(dir, rel));
      }
    }
    const seconds = typeof request.seconds === "number" && Number.isFinite(request.seconds) ? Math.min(600, Math.max(1, request.seconds)) : undefined;
    const project = newProject({ kind: request.kind, format: request.format, name, fonts, project_id: slug, ...(seconds ? { seconds } : {}) });
    await ProjectStore.create(dir, project);
    return dir;
  }

  /** The source-backed creative scene a clip shows, or null. */
  async sceneInfo(nodeId: string): Promise<SceneInfoView | null> {
    const store = this.store;
    const epoch = this.previewEpoch;
    if (!store) return null;
    const info = await sceneInfo(store, nodeId);
    if (this.store !== store || this.previewEpoch !== epoch) return null;
    // Scene selection is fresh intent, even if project-open prewarming expired.
    if (info?.renderer === "html") this.preview.prewarm();
    return info ?? null;
  }

  async sceneFrame(nodeId: string, values: Record<string, string | number | boolean>, seconds: number, resolution: 540 | 720): Promise<SceneFrameResult> {
    const store = this.requireStore();
    const epoch = this.previewEpoch;
    const started = performance.now();
    if (!Number.isFinite(seconds) || (resolution !== 540 && resolution !== 720) || !values || typeof values !== "object" || Array.isArray(values)) {
      return { ok: false, error: "Invalid preview request." };
    }
    try {
      const input = await scenePreviewInput(store, nodeId, values, seconds);
      if (!input || this.store !== store || this.previewEpoch !== epoch) return { ok: false, error: "Live preview is unavailable for this clip." };
      const bindingLookup = performance.now() - started;
      const result = await this.preview.frame(input, resolution);
      return result.ok ? { ...result, timing: { ...result.timing, bindingLookup, serviceTotal: performance.now() - started } } : result;
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  async proDraftFrame(id: string, seconds: number, resolution: 540 | 720): Promise<SceneFrameResult> {
    const store = this.requireStore();
    const epoch = this.previewEpoch;
    const started = performance.now();
    if (!Number.isFinite(seconds) || (resolution !== 540 && resolution !== 720)) return { ok: false, error: "Invalid preview request." };
    const job = await new ProJobs(store.dir).latest();
    if (job?.status !== "running" && job?.status !== "paused") return { ok: false, error: "This draft is no longer active." };
    const { fps, width, height, duration_seconds } = job.target;
    const scene = (await draftSceneSources(store.dir, job.job_id, duration_seconds)).find((item) => item.id === id);
    if (!scene || this.store !== store || this.previewEpoch !== epoch) return { ok: false, error: "The draft scene is unavailable." };
    const frame = Math.min(Math.max(0, Math.round(scene.duration * fps) - 1), Math.max(0, Math.round(seconds * fps)));
    const sourceLookup = performance.now() - started;
    const result = await this.preview.frame({ root: scene.root, entry: scene.entry, params: scene.params, fps, frame, width, height }, resolution);
    return result.ok ? { ...result, timing: { ...result.timing, sourceLookup, serviceTotal: performance.now() - started } } : result;
  }

  /**
   * Auto captions: transcribes the voice of a composition with Whisper on this computer and returns its words on
   * the composition's timeline. faster-whisper (any Whisper language) when installed, else the managed whisper.cpp
   * English model. `nodeId` picks the layer; default the voice layer, else the first audio or video layer with sound.
   */
  async captionWords(compositionId: string, nodeId?: string, language?: string): Promise<{ ok: true; words: { text: string; start: number; end: number }[]; engine: string; layer: string } | { ok: false; error: string }> {
    try {
      const store = this.requireStore();
      const comp = store.project.compositions.find((c) => c.composition_id === compositionId);
      if (!comp || comp.kind !== "video") return { ok: false, error: "Captions belong in a video composition." };
      const withSound = comp.nodes.filter((n) => (n.type === "audio" && n.role !== "sfx" && n.role !== "music") || (n.type === "video" && (n.volume ?? 1) > 0));
      const node = (nodeId ? comp.nodes.find((n) => n.node_id === nodeId) : undefined) ?? withSound.find((n) => n.type === "audio" && n.role === "voice") ?? withSound[0];
      if (!node || (node.type !== "audio" && node.type !== "video")) return { ok: false, error: "There is no voice in this video yet. Add a voice-over or a clip with speech first." };
      const file = await store.assetPath(node.asset_id);
      const lang = language && language !== "auto" ? language : undefined;
      let timeline: Awaited<ReturnType<typeof transcribeWithWhisper>>;
      let engine: string;
      if ((await detectExtras()).speech_to_text) {
        // English (and auto) use the installed base.en model; another language uses the multilingual base model.
        const english = !lang || /^en(?:-|$)/i.test(lang);
        timeline = await transcribeLocal(file, { ...(lang ? { language: lang } : {}), ...(english ? {} : { model: "base" }) });
        engine = english ? "faster-whisper (base.en)" : "faster-whisper (base, multilingual)";
      } else {
        const managed = await resourceStatus();
        if (!managed.available) return { ok: false, error: "Whisper is not installed on this computer. Install it in Settings → Better results." };
        if (lang && !/^en(?:-|$)/i.test(lang)) return { ok: false, error: "The installed Whisper understands English only. For other languages, install Better speech-to-text in Settings → Better results." };
        timeline = await transcribeWithWhisper(file, { model: managed.model!, cli: managed.whisperCli!, language: "en" });
        engine = "whisper.cpp (tiny.en)";
      }
      // Words are in the file's time: move them onto the timeline where the layer plays.
      const T = 705_600_000;
      const from = node.source_start / T;
      const start = (node.timing?.start ?? 0) / T;
      const end = start + (node.timing?.duration ?? comp.duration) / T;
      const words = timeline.words
        .map((w) => ({ text: w.text.trim(), start: start + w.start - from, end: start + Math.max(w.start, w.end) - from }))
        .filter((w) => w.text && w.start >= start - 0.05 && w.start < end);
      if (!words.length) return { ok: false, error: "Whisper heard no words in that layer." };
      return { ok: true, words, engine, layer: node.name };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  /** Rerenders one creative scene in the sandboxed renderer and swaps its clip (one revision by desktop-editor). */
  async sceneRerender(nodeId: string, values: Record<string, string | number | boolean>): Promise<{ ok: boolean; project?: Project; cached?: boolean; ms?: number; error?: string }> {
    const store = this.requireStore();
    const r = await rerenderScene(store, nodeId, values, { actor: "desktop-editor" });
    if (r.ok && r.revision !== undefined) this.lastRevision = r.revision;
    return r.ok ? { ok: true, project: store.project, cached: r.cached, ms: r.ms } : { ok: false, ...(r.error ? { error: r.error } : {}), ms: r.ms };
  }

  /** Saves a frame comment from the viewer. Input comes from the renderer, so every field is checked. */
  async addComment(request: unknown): Promise<CommentOutcome> {
    const store = this.requireStore();
    const r = (request ?? {}) as Record<string, unknown>;
    if (typeof r.composition_id !== "string" || typeof r.tick !== "number" || !Number.isFinite(r.tick) || typeof r.text !== "string" || !r.text.trim()) throw new Error("Invalid comment");
    const targets = Array.isArray(r.targets) ? r.targets.filter((t): t is string => typeof t === "string").slice(0, 20) : undefined;
    const project = await store.reload();
    return new ReviewStore(store.dir).add(project, { composition_id: r.composition_id, tick: r.tick, mark: ReviewMark.parse(r.mark), text: r.text.slice(0, 2000), author: { kind: "person", name: "You" }, approval_required: r.approval_required === true, ...(targets ? { targets } : {}) });
  }
  async listComments() {
    return new ReviewStore(this.requireStore().dir).list();
  }

  async reviewDecision(commentId: string, action: "preview" | "accept" | "reject"): Promise<ReviewDecision> {
    const store = this.requireStore();
    if (typeof commentId !== "string" || !["preview", "accept", "reject"].includes(action)) return { ok: false, error: "Invalid review decision." };
    const reviews = new ReviewStore(store.dir);
    const comment = await reviews.get(commentId);
    if (!comment.proposal || comment.status !== "open") return { ok: false, error: "This comment has no pending proposal." };
    if (action === "reject") return { ok: true, comment: await reviews.setStatus(commentId, "rejected") };
    const input = { comment_id: commentId, ...comment.proposal };
    if (action === "accept") {
      const result = await applyReviewPatch(store, reviews, input);
      if (!result.ok) return { ok: false, error: "The project changed or the proposal is no longer in scope. Ask the agent to update it." };
      if (this.store === store) this.lastRevision = result.result.revision;
      return { ok: true, comment: result.comment, patch: result.result };
    }
    const draft = previewReviewPatch(await store.reload(), comment, input);
    if (!draft.ok) return { ok: false, error: "The proposal needs an update for the current project revision." };
    const renderer = new LocalRenderer(store.dir);
    try {
      const { project } = draft.result;
      await renderer.prepare(project);
      const frame = await renderer.renderFrame(project, comment.composition_id, comment.tick);
      return { ok: true, comment, preview: `data:image/jpeg;base64,${(await frame.encode("jpeg", 80)).toString("base64")}` };
    } finally {
      renderer.dispose();
    }
  }
  /** What exports of a composition will say about AI involvement. */
  async credits(compositionId: string): Promise<CreditsSummary> {
    const store = this.requireStore();
    const c = creditsFor(store.project, compositionId, await store.history());
    return { ai_involved: c.ai_involved, agents: c.agents, ai_created: c.ai_created.length, ai_edited: c.ai_edited.length, text: c.text };
  }

  async open(dir: string): Promise<OpenedProject> {
    const store = await ProjectStore.open(dir);
    const epoch = ++this.previewEpoch;
    this.preview.close();
    this.watcher?.close();
    this.store = store;
    if (store.project.compositions.some((comp) => comp.nodes.some((node) => node.type === "video" && (node.provenance?.tool === "production_import" || node.provenance?.tool?.startsWith("creative_scene:"))))) {
      setImmediate(() => { if (this.store === store && this.previewEpoch === epoch) this.preview.prewarm(); });
    }
    this.lastRevision = store.project.revision;
    // Writes are atomic renames, so watch the folder rather than the file.
    this.watcher = watch(store.dir, (_event, file) => {
      if (file !== PROJECT_FILE) return;
      clearTimeout(this.debounce);
      this.debounce = setTimeout(() => void this.checkExternal(), 60);
    });
    return { project: store.project, dir: store.dir };
  }

  /** Copies the bundled example into app data the first time, then opens it. */
  async openExample(exampleSource: string, userDataDir: string): Promise<OpenedProject> {
    const target = path.join(userDataDir, "projects", "launch-kit");
    const exists = await stat(path.join(target, PROJECT_FILE)).then(() => true, () => false);
    if (!exists) await cp(exampleSource, target, { recursive: true, filter: (src) => !src.includes(`${path.sep}exports`) });
    return this.open(target);
  }

  private async checkExternal() {
    if (!this.store) return;
    try {
      const project = await this.store.reload();
      if (project.revision !== this.lastRevision) {
        this.lastRevision = project.revision;
        this.onExternalChange(project);
      }
    } catch {
      // A half-written or invalid file from another tool: keep the last good project.
    }
  }

  private requireStore(): ProjectStore {
    if (!this.store) throw new Error("No project is open");
    return this.store;
  }

  async apply(patch: unknown): Promise<PatchResult> {
    const input = patch && typeof patch === "object" ? { ...(patch as object), actor: "desktop-editor" } : patch;
    const result = await this.requireStore().apply(input);
    if (result.ok) this.lastRevision = result.revision;
    return result;
  }

  async reload(): Promise<Project> {
    const project = await this.requireStore().reload();
    this.lastRevision = project.revision;
    return project;
  }

  /**
   * Serves layerstage-asset://project/assets/<file> from the open project's
   * assets folder only. Supports single byte ranges, which video and audio
   * elements need to seek.
   */
  async serveAsset(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const relative = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      if (url.host !== "project" || !/^assets\/[^/]+$/.test(relative)) return new Response("Not found", { status: 404 });
      const store = this.requireStore();
      const file = await resolveInside(store.dir, relative);
      const size = (await stat(file)).size;
      const asset = Object.values(store.project.assets).find((a) => a.path === relative);
      const headers = new Headers({
        "Content-Type": asset?.mime ?? "application/octet-stream",
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
        // Asset files are content-addressed by their recorded hash and never edited in place.
        "Cache-Control": "max-age=31536000, immutable",
      });
      const range = parseRange(request.headers.get("range"), size);
      if (range === "invalid") {
        headers.set("Content-Range", `bytes */${size}`);
        return new Response(null, { status: 416, headers });
      }
      const [start, end] = range ?? [0, size - 1];
      headers.set("Content-Length", String(Math.max(0, end - start + 1)));
      if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      const body = size === 0 ? null : (Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>);
      return new Response(request.method === "HEAD" ? null : body, { status: range ? 206 : 200, headers });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }

  private cancelExport: (() => void) | undefined;
  /** Stops the running export, if any. */
  exportCancel(): void {
    this.cancelExport?.();
  }
  exportComposition(request: ExportRequest): Promise<ExportOutcome> {
    const store = this.requireStore();
    const label = request.label && ["never", "ai", "always"].includes(request.label) ? request.label : "ai";
    const job: ExportJob = { dir: store.dir, composition_id: request.composition_id, format: request.format, label, ...(request.tick ? { tick: request.tick } : {}) };
    return new Promise((resolve) => {
      // Piped, not inherited: an inherited stdio would keep the parent's pipes open after quit.
      const child = utilityProcess.fork(exportWorkerPath, [], { serviceName: "layerstage-export", stdio: "pipe" });
      child.stdout?.on("data", (d: Buffer) => process.stdout.write(`[export] ${d}`));
      child.stderr?.on("data", (d: Buffer) => process.stderr.write(`[export] ${d}`));
      this.workers.add(child);
      let settled = false;
      const finish = (outcome: ExportOutcome) => {
        if (settled) return;
        settled = true;
        this.workers.delete(child);
        if (this.cancelExport === cancel) this.cancelExport = undefined;
        resolve(outcome);
        child.kill();
      };
      // Cancel stops the worker; FFmpeg is its child and ends with it.
      const cancel = () => {
        finish({ ok: false, error: "Export cancelled" });
      };
      this.cancelExport = cancel;
      child.on("message", (message: WorkerMessage) => {
        if (message.type === "progress") this.onExportProgress({ composition_id: request.composition_id, frame: message.frame, total: message.total });
        else if (message.type === "done") {
          const { type: _t, ...rest } = message;
          finish({ ok: true, ...rest });
        } else finish({ ok: false, error: message.error });
      });
      child.on("exit", (code) => finish({ ok: false, error: `Export process exited with code ${code}` }));
      child.postMessage(job);
    });
  }

  private isOpen(dir: string): boolean {
    return Boolean(this.store) && samePath(this.store!.dir, dir);
  }

  /** Renames a project. Recorded in its history like any other edit. */
  async rename(dir: string, name: string): Promise<string> {
    const clean = String(name ?? "").trim().slice(0, 200);
    if (!clean) throw new Error("Type a name");
    const op = { op: "set_project_name" as const, name: clean };
    const meta = { actor: "desktop-editor", message: `Rename to ${clean}` };
    const store = this.isOpen(dir) ? this.store! : await ProjectStore.open(dir);
    const result = await store.update(() => [op], meta);
    if (!result.ok) throw new Error(result.issues[0]?.message ?? result.reason);
    if (store === this.store) this.lastRevision = result.revision;
    return clean;
  }

  /**
   * Copies a project folder (without its exports) to a new folder named
   * "<folder>-copy" in `parentDir`, gives the copy its own id and the name
   * "<name> copy", and returns the new folder. History is kept, so the copy
   * still says which parts an AI made.
   */
  async duplicate(dir: string, parentDir: string): Promise<string> {
    const source = path.resolve(dir);
    const { project } = await ProjectStore.open(source);
    await mkdir(parentDir, { recursive: true });
    const base = `${path.basename(source)}-copy`;
    let target = path.join(parentDir, base);
    for (let i = 2; await stat(target).then(() => true, () => false); i++) target = path.join(parentDir, `${base}-${i}`);
    await cp(source, target, {
      recursive: true,
      errorOnExist: true,
      force: false,
      filter: (src) => {
        const rel = path.relative(source, src);
        return !(rel === "exports" || rel.startsWith(`exports${path.sep}`) || rel === LOCK_FILE);
      },
    });
    const name = `${project.name} copy`.slice(0, 200);
    const copy = parseProject({ ...project, name, project_id: slugify(path.basename(target)) });
    await writeFile(path.join(target, PROJECT_FILE), serializeProject(copy));
    return target;
  }

  /** Forgets the open project if it is in `dir` (before that folder is moved to the trash). */
  release(dir: string) {
    if (!this.isOpen(dir)) return;
    this.close();
    this.store = undefined;
  }

  /** Stops the watcher and any running export so the app can exit promptly. */
  close() {
    this.previewEpoch++;
    this.preview.close();
    clearTimeout(this.debounce);
    this.watcher?.close();
    this.watcher = undefined;
    for (const worker of this.workers) worker.kill();
    this.workers.clear();
  }
}

/** Same folder regardless of case and trailing separators on Windows and macOS. */
function samePath(a: string, b: string): boolean {
  const norm = (d: string) => {
    const r = path.resolve(d).replace(/[\\/]+$/, "");
    return process.platform === "linux" ? r : r.toLowerCase();
  };
  return norm(a) === norm(b);
}
