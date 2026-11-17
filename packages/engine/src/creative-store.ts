/**
 * Creative store: the AI Director's documents in `<project>/creative/`.
 *
 *   creative/brief.json            the creative brief
 *   creative/jobs/<job_id>.json    one file per job, with its status history
 *   creative/analysis/<asset>.json measured shots and audio of each asset
 *   creative/reference.json        the reference fingerprint
 *   creative/plan.json             the current plan (older ones in plans/)
 *   creative/qa.json               the latest QA report
 *   creative/thumbs/, creative/qa/ thumbnails and contact sheets
 *
 * project.json is never touched here: it keeps its strict schema. Writes are
 * atomic (temporary file, then rename). A document written by a newer
 * LayerStage is never overwritten.
 */
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CREATIVE_VERSIONS, nowIso, parseCreative, printCreative, type CreativeJob, type CreativeKind, type CreativeOf, type JobStatus } from "@layerstage/core";

export const CREATIVE_DIR = "creative";

const FILES: Partial<Record<CreativeKind, string>> = { brief: "brief.json", reference: "reference.json", plan: "plan.json", qa: "qa.json" };

/** Allowed job status changes. */
const NEXT: Record<JobStatus, JobStatus[]> = {
  queued: ["running", "cancelled", "interrupted"],
  running: ["paused", "cancelled", "failed", "interrupted", "succeeded"],
  paused: ["running", "cancelled"],
  failed: ["running", "cancelled"],
  interrupted: ["running", "cancelled"],
  cancelled: [],
  succeeded: [],
};

export class CreativeStoreError extends Error {
  override name = "CreativeStoreError";
}

/** Jobs this process is running, so a restart can tell crashed jobs from live ones. */
const LIVE_JOBS = new Set<string>();
export const markJobLive = (id: string, live: boolean) => (live ? LIVE_JOBS.add(id) : LIVE_JOBS.delete(id));

export class CreativeStore {
  readonly root: string;
  constructor(readonly projectDir: string) {
    this.root = path.join(projectDir, CREATIVE_DIR);
  }

  path(...parts: string[]): string {
    const p = path.join(this.root, ...parts);
    if (path.relative(this.root, p).startsWith("..")) throw new CreativeStoreError("Path outside the creative folder");
    return p;
  }

  private fileFor(kind: CreativeKind, name?: string): string {
    if (kind === "job") return this.path("jobs", `${name}.json`);
    if (kind === "analysis") return this.path("analysis", `${name}.json`);
    if (kind === "qa" && name) return this.path("qa", `${name}.json`);
    return this.path(FILES[kind]!);
  }

  async exists(kind: CreativeKind, name?: string): Promise<boolean> {
    return stat(this.fileFor(kind, name)).then(() => true, () => false);
  }

  /** Reads and validates a document; undefined when absent. Throws with issues when invalid. */
  async read<K extends CreativeKind>(kind: K, name?: string): Promise<CreativeOf<K> | undefined> {
    let text: string;
    try {
      text = await readFile(this.fileFor(kind, name), "utf8");
    } catch {
      return undefined;
    }
    const r = parseCreative(kind, text);
    if (!r.ok) throw new CreativeStoreError(`creative ${kind}${name ? ` ${name}` : ""}: ${r.issues.map((i) => `${i.path || "(root)"} ${i.message}`).join("; ")}`);
    return r.value;
  }

  async write<K extends CreativeKind>(kind: K, value: CreativeOf<K>, name?: string): Promise<void> {
    const file = this.fileFor(kind, name);
    // Never overwrite a newer document with an older app.
    const existing = await readFile(file, "utf8").catch(() => undefined);
    if (existing) {
      const v = (() => {
        try {
          return (JSON.parse(existing) as { schema_version?: unknown }).schema_version;
        } catch {
          return undefined;
        }
      })();
      if (typeof v === "number" && v > CREATIVE_VERSIONS[kind]) throw new CreativeStoreError(`${path.basename(file)} has schema_version ${v}; this LayerStage supports up to ${CREATIVE_VERSIONS[kind]} and will not overwrite it`);
    }
    const text = printCreative(kind, value);
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(tmp, text);
    await rename(tmp, file);
    // Re-read to prove the write round-trips.
    const back = parseCreative(kind, await readFile(file, "utf8"));
    if (!back.ok) throw new CreativeStoreError(`Writing ${path.basename(file)} did not validate on re-read`);
  }

  /** Keeps the previous plan in plans/ before a new one replaces it. */
  async archivePlan(): Promise<void> {
    const text = await readFile(this.path("plan.json"), "utf8").catch(() => undefined);
    if (!text) return;
    await mkdir(this.path("plans"), { recursive: true });
    await writeFile(this.path("plans", `plan-${Date.now()}.json`), text);
  }

  async writeFile(rel: string, data: Buffer | string): Promise<string> {
    const file = this.path(rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
    return file;
  }

  async readBytes(rel: string): Promise<Buffer | undefined> {
    return readFile(this.path(rel)).catch(() => undefined);
  }

  // ------------------------------------------------------------------ jobs

  async jobs(): Promise<CreativeJob[]> {
    const names = await readdir(this.path("jobs")).catch(() => [] as string[]);
    const out: CreativeJob[] = [];
    for (const n of names.filter((x) => x.endsWith(".json"))) {
      const j = await this.read("job", n.slice(0, -5)).catch(() => undefined);
      if (j) out.push(j);
    }
    return out.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  }

  async latestJob(): Promise<CreativeJob | undefined> {
    return (await this.jobs()).at(-1);
  }

  /** Creates a queued job, or returns the existing one with the same idempotency key and inputs. */
  async createJob(type: CreativeJob["type"], inputsHash: string, steps: string[], idempotencyKey?: string): Promise<CreativeJob> {
    if (idempotencyKey) {
      const same = (await this.jobs()).find((j) => j.idempotency_key === idempotencyKey);
      if (same) {
        if (same.inputs_hash !== inputsHash) throw new CreativeStoreError(`A job with this idempotency key exists with different inputs: ${same.job_id}`);
        return same;
      }
    }
    const now = nowIso();
    const job: CreativeJob = {
      schema_version: 1,
      job_id: `job-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`,
      type,
      status: "queued",
      history: [{ status: "queued", at: now }],
      steps: steps.map((name) => ({ name, status: "pending" })),
      revisions: [],
      warnings: [],
      inputs_hash: inputsHash,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      created_at: now,
    };
    await this.write("job", job, job.job_id);
    return job;
  }

  /** Changes a job's status along an allowed transition and saves it before returning. */
  async transition(job: CreativeJob, status: JobStatus): Promise<CreativeJob> {
    if (!NEXT[job.status].includes(status)) throw new CreativeStoreError(`Cannot change a ${job.status} job to ${status}`);
    const next: CreativeJob = { ...job, status, history: [...job.history, { status, at: nowIso() }].slice(-500) };
    await this.write("job", next, job.job_id);
    return next;
  }

  async saveJob(job: CreativeJob): Promise<void> {
    await this.write("job", job, job.job_id);
  }

  /** On start-up: jobs left `running` by a process that is gone become `interrupted`. */
  async interruptStale(): Promise<string[]> {
    const done: string[] = [];
    for (const j of await this.jobs()) {
      if ((j.status === "running" || j.status === "queued") && !LIVE_JOBS.has(j.job_id)) {
        await this.transition(j, "interrupted");
        done.push(j.job_id);
      }
    }
    return done;
  }
}
