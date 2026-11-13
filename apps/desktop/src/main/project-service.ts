import { cp, stat } from "node:fs/promises";
import { watch, type FSWatcher } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { net, utilityProcess } from "electron";
import type { PatchResult, Project } from "@aivw/core";
import { PROJECT_FILE, ProjectStore, resolveInside } from "@aivw/engine";
import type { ExportOutcome, ExportProgress, ExportRequest, OpenedProject } from "../shared/api.ts";
import type { ExportJob, WorkerMessage } from "./export-worker.ts";
import exportWorkerPath from "./export-worker.ts?modulePath";

/**
 * Owns the one open project in the main process: the store, a watcher that
 * notices writes from other processes (the MCP server), the asset protocol and
 * export jobs.
 */
export class ProjectService {
  private store: ProjectStore | undefined;
  private watcher: FSWatcher | undefined;
  private lastRevision = -1;
  private debounce: NodeJS.Timeout | undefined;

  constructor(
    private readonly onExternalChange: (project: Project) => void,
    private readonly onExportProgress: (progress: ExportProgress) => void,
  ) {}

  get dir(): string | undefined {
    return this.store?.dir;
  }

  async open(dir: string): Promise<OpenedProject> {
    const store = await ProjectStore.open(dir);
    this.watcher?.close();
    this.store = store;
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

  /** Serves aivw-asset://project/assets/<file> from the open project's assets folder only. */
  async serveAsset(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const relative = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      if (url.host !== "project" || !/^assets\/[^/]+$/.test(relative)) return new Response("Not found", { status: 404 });
      const file = await resolveInside(this.requireStore().dir, relative);
      const response = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(response.headers);
      headers.set("Access-Control-Allow-Origin", "*");
      headers.set("Cache-Control", "max-age=31536000, immutable");
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }

  exportComposition(request: ExportRequest): Promise<ExportOutcome> {
    const store = this.requireStore();
    const job: ExportJob = { dir: store.dir, composition_id: request.composition_id, format: request.format, ...(request.tick ? { tick: request.tick } : {}) };
    return new Promise((resolve) => {
      const child = utilityProcess.fork(exportWorkerPath, [], { serviceName: "aivw-export", stdio: "inherit" });
      let settled = false;
      const finish = (outcome: ExportOutcome) => {
        if (settled) return;
        settled = true;
        resolve(outcome);
        child.kill();
      };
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

  close() {
    this.watcher?.close();
  }
}
