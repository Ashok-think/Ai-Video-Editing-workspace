/**
 * On-disk project store.
 *
 * A project is a folder:
 *
 *   my-project/
 *     project.json   the canonical project (schema in @layerstage/core)
 *     assets/        fonts, images and audio referenced by project.json
 *     exports/       rendered PNG, MP4 and WebM files and export reports
 *
 * The desktop app and the MCP server are separate processes that edit the same
 * folder. Every write takes an exclusive lock file, re-reads project.json,
 * checks the patch's base revision against what is on disk, and writes the
 * result atomically (temporary file, fsync, rename). A reader therefore never
 * sees a half-written project, and two writers cannot both win.
 */
import { createHash, randomBytes } from "node:crypto";
import { appendFile, open, readFile, rename, rm, stat, mkdir, copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  applyPatch,
  parseHistory,
  parseProject,
  validateProject,
  type Asset,
  type HistoryEntry,
  type Patch,
  type PatchOp,
  type PatchResult,
  type Project,
  type ValidationIssue,
} from "@layerstage/core";
import { resolveInside } from "./paths.ts";

export const PROJECT_FILE = "project.json";
export const LOCK_FILE = "project.lock";
export const EXPORTS_DIR = "exports";
/** Who changed what, one JSON line per accepted patch. */
export const HISTORY_FILE = "history.jsonl";

const LOCK_TIMEOUT_MS = 5000;
const LOCK_STALE_MS = 15000;

export class ProjectLoadError extends Error {
  override name = "ProjectLoadError";
  constructor(
    message: string,
    public readonly issues: ValidationIssue[] = [],
  ) {
    super(message);
  }
}

async function readWithRetry(file: string): Promise<string> {
  let delay = 10;
  const deadline = Date.now() + 2000;
  for (;;) {
    try {
      return await readFile(file, "utf8");
    } catch (error) {
      // On Windows a reader can briefly hit EPERM/EBUSY while a writer replaces the file.
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (!TRANSIENT_RENAME_ERRORS.has(code) || Date.now() > deadline) throw error;
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 100);
    }
  }
}

export async function readProjectFile(dir: string): Promise<Project> {
  const file = path.join(dir, PROJECT_FILE);
  let raw: string;
  try {
    raw = await readWithRetry(file);
  } catch (error) {
    throw new ProjectLoadError(`Cannot read ${file}: ${(error as Error).message}`);
  }
  let json: unknown;
  try {
    // Windows editors often save UTF-8 with a byte-order mark; JSON.parse rejects it.
    json = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new ProjectLoadError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  const result = validateProject(json);
  if (!result.ok) throw new ProjectLoadError(`${file} is not a valid project`, result.issues);
  return result.project;
}

/** Serialises with stable indentation so project files diff cleanly in git. */
export function serializeProject(project: Project): string {
  return `${JSON.stringify(project, null, 2)}\n`;
}

export async function writeAtomic(file: string, contents: string): Promise<void> {
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  const handle = await open(tmp, "w");
  try {
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await renameWithRetry(tmp, file);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

const TRANSIENT_RENAME_ERRORS = new Set(["EPERM", "EACCES", "EBUSY"]);

/**
 * On Windows, replacing a file fails with EPERM, EACCES or EBUSY while another
 * process has it open (for example the editor or an agent reading project.json,
 * or an antivirus scan). Those locks are brief, so retry with backoff.
 */
async function renameWithRetry(from: string, to: string): Promise<void> {
  let delay = 10;
  const deadline = Date.now() + 2000;
  for (;;) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (!TRANSIENT_RENAME_ERRORS.has(code) || Date.now() > deadline) throw error;
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 100);
    }
  }
}

async function acquireLock(dir: string): Promise<() => Promise<void>> {
  const lockPath = path.join(dir, LOCK_FILE);
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  let delay = 5;
  for (;;) {
    try {
      const handle = await open(lockPath, "wx");
      await handle.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      await handle.close();
      return async () => {
        await rm(lockPath, { force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const info = await stat(lockPath).catch(() => undefined);
      if (info && Date.now() - info.mtimeMs > LOCK_STALE_MS) {
        // A crashed writer left the lock behind.
        await rm(lockPath, { force: true });
        continue;
      }
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${lockPath}`);
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 100);
    }
  }
}

export async function withProjectLock<T>(dir: string, fn: () => Promise<T>): Promise<T> {
  const release = await acquireLock(dir);
  try {
    return await fn();
  } finally {
    await release();
  }
}

export interface ImportAssetOptions {
  asset_id: string;
  kind: Asset["kind"];
  mime: string;
  family?: string;
  width?: number;
  height?: number;
  duration?: number;
  has_audio?: boolean;
  license?: Asset["license"];
  /** Who imported it, for history.jsonl (default "import", meaning the person). */
  actor?: string;
  message?: string;
}

/** Reads a project's history.jsonl. Empty if there is none yet. */
export async function readHistory(dir: string): Promise<HistoryEntry[]> {
  try {
    return parseHistory(await readFile(path.join(dir, HISTORY_FILE), "utf8"));
  } catch {
    return [];
  }
}

export class ProjectStore {
  private constructor(
    readonly dir: string,
    private current: Project,
  ) {}

  /** Opens an existing project folder and validates it. */
  static async open(dir: string): Promise<ProjectStore> {
    const absolute = path.resolve(dir);
    return new ProjectStore(absolute, await readProjectFile(absolute));
  }

  /** Writes a new project folder. Fails if project.json already exists. */
  static async create(dir: string, project: Project): Promise<ProjectStore> {
    const absolute = path.resolve(dir);
    const valid = parseProject(project);
    await mkdir(path.join(absolute, "assets"), { recursive: true });
    await writeFile(path.join(absolute, PROJECT_FILE), serializeProject(valid), { flag: "wx" });
    return new ProjectStore(absolute, valid);
  }

  /** Last project this store read or wrote. Call reload() to pick up writes by other processes. */
  get project(): Project {
    return this.current;
  }

  async reload(): Promise<Project> {
    this.current = await readProjectFile(this.dir);
    return this.current;
  }

  /**
   * Appends one line per accepted patch to history.jsonl: who changed what.
   * Used for AI disclosure in exports. Best effort: a failed log write never
   * undoes or blocks an edit that is already saved.
   */
  private async record(result: Extract<PatchResult, { ok: true }>, actor: string | undefined, message: string | undefined) {
    const entry: HistoryEntry = {
      revision: result.revision,
      actor: (actor ?? "unknown").slice(0, 100),
      ...(message ? { message: message.slice(0, 200) } : {}),
      at: new Date().toISOString(),
      nodes: [...result.diff.nodes.added, ...result.diff.nodes.changed],
      compositions: result.diff.affected_compositions,
    };
    try {
      await appendFile(path.join(this.dir, HISTORY_FILE), `${JSON.stringify(entry)}\n`);
    } catch {
      // History is advisory.
    }
  }

  /** Every recorded change, oldest first. Empty for projects made before history existed. */
  history(): Promise<HistoryEntry[]> {
    return readHistory(this.dir);
  }

  /** Applies a patch against the latest project on disk, atomically, under the lock. */
  async apply(patch: unknown): Promise<PatchResult> {
    return withProjectLock(this.dir, async () => {
      const latest = await readProjectFile(this.dir);
      const result = applyPatch(latest, patch);
      if (result.ok) {
        await writeAtomic(path.join(this.dir, PROJECT_FILE), serializeProject(result.project));
        this.current = result.project;
        const meta = (patch ?? {}) as { actor?: unknown; message?: unknown };
        await this.record(result, typeof meta.actor === "string" ? meta.actor : undefined, typeof meta.message === "string" ? meta.message : undefined);
      } else {
        this.current = latest;
      }
      return result;
    });
  }

  /**
   * Builds operations from the latest project and applies them with that
   * revision as the base, all under one lock. For convenience tools where the
   * caller does not track revisions.
   */
  async update(build: (project: Project) => PatchOp[], meta: Pick<Patch, "actor" | "message"> = {}): Promise<PatchResult> {
    return withProjectLock(this.dir, async () => {
      const latest = await readProjectFile(this.dir);
      const result = applyPatch(latest, { base_revision: latest.revision, ops: build(latest), ...meta });
      if (result.ok) {
        await writeAtomic(path.join(this.dir, PROJECT_FILE), serializeProject(result.project));
        this.current = result.project;
        await this.record(result, meta.actor, meta.message);
      } else {
        this.current = latest;
      }
      return result;
    });
  }

  /** Absolute path of an asset file, confined to the project folder. */
  async assetPath(assetId: string): Promise<string> {
    const asset = this.current.assets[assetId];
    if (!asset) throw new Error(`Unknown asset "${assetId}"`);
    return resolveInside(this.dir, asset.path);
  }

  /** Absolute path for a file inside exports/, creating the folder. */
  async exportPath(fileName: string): Promise<string> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(fileName)) throw new Error(`Invalid export file name "${fileName}"`);
    await mkdir(path.join(this.dir, EXPORTS_DIR), { recursive: true });
    return resolveInside(this.dir, path.join(EXPORTS_DIR, fileName));
  }

  /**
   * Copies a file into assets/ under a content-addressed name and registers it
   * with an add_asset patch. Asset files are immutable: a changed file gets a
   * new name, so renders never pick up a half-replaced file.
   */
  async importAsset(sourceFile: string, options: ImportAssetOptions): Promise<PatchResult> {
    const bytes = await readFile(sourceFile);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const ext = path.extname(sourceFile).toLowerCase().replace(/[^a-z0-9.]/g, "");
    const fileName = `${options.asset_id}-${sha256.slice(0, 12)}${ext}`;
    const target = await resolveInside(this.dir, path.join("assets", fileName));
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(sourceFile, target);
    const asset: Asset = {
      kind: options.kind,
      path: `assets/${fileName}`,
      mime: options.mime,
      sha256,
      bytes: bytes.byteLength,
      ...(options.family ? { family: options.family } : {}),
      ...(options.width ? { width: options.width } : {}),
      ...(options.height ? { height: options.height } : {}),
      ...(options.duration ? { duration: options.duration } : {}),
      ...(options.has_audio !== undefined ? { has_audio: options.has_audio } : {}),
      ...(options.license ? { license: options.license } : {}),
    };
    return this.update(() => [{ op: "add_asset", asset_id: options.asset_id, asset }], { actor: options.actor ?? "import", message: options.message ?? `Import ${path.basename(sourceFile)}` });
  }

  /** Checks that every asset file exists and matches its recorded hash. */
  async verifyAssets(): Promise<ValidationIssue[]> {
    const issues: ValidationIssue[] = [];
    for (const [assetId, asset] of Object.entries(this.current.assets)) {
      try {
        const file = await resolveInside(this.dir, asset.path);
        const bytes = await readFile(file);
        const sha = createHash("sha256").update(bytes).digest("hex");
        if (sha !== asset.sha256) issues.push({ code: "asset_hash_mismatch", path: ["assets", assetId], message: `${asset.path} does not match its recorded sha256` });
      } catch (error) {
        issues.push({ code: "asset_unreadable", path: ["assets", assetId], message: `${asset.path}: ${(error as Error).message}` });
      }
    }
    return issues;
  }
}
