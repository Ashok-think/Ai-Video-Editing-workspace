/**
 * The home screen's project list: recently opened project folders, with
 * their size, length and a thumbnail. Kept in the app's user data folder.
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { ticksToSeconds } from "@layerstage/core";
import { PROJECT_FILE, ProjectStore } from "@layerstage/engine";
import type { RecentProject } from "../shared/api.ts";
import { creativeSummary } from "./creative-service.ts";

interface Entry {
  dir: string;
  opened_at: string;
}

const MAX_RECENT = 40;
const MAX_THUMB_BYTES = 400_000;

/** Total size of a folder, stopping after a few thousand files so a huge folder cannot stall the home screen. */
async function folderBytes(dir: string, budget = { files: 5000 }): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    if (budget.files-- <= 0) break;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await folderBytes(p, budget);
    else if (e.isFile()) total += await stat(p).then((s) => s.size, () => 0);
  }
  return total;
}

/** Same folder regardless of case and trailing separators on Windows and macOS. */
function sameDir(a: string, b: string): boolean {
  const norm = (d: string) => {
    const r = path.resolve(d).replace(/[\\/]+$/, "");
    return process.platform === "linux" ? r : r.toLowerCase();
  };
  return norm(a) === norm(b);
}

export class RecentProjects {
  private readonly file: string;
  private readonly thumbs: string;

  constructor(
    userData: string,
    /** Where the example lives once copied into user data. */
    private readonly exampleDir: string,
  ) {
    this.file = path.join(userData, "recent.json");
    this.thumbs = path.join(userData, "thumbnails");
  }

  private async entries(): Promise<Entry[]> {
    try {
      const parsed = JSON.parse(await readFile(this.file, "utf8")) as unknown;
      return Array.isArray(parsed) ? parsed.filter((e): e is Entry => typeof e?.dir === "string" && typeof e?.opened_at === "string") : [];
    } catch {
      return [];
    }
  }

  private async write(entries: Entry[]) {
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(entries.slice(0, MAX_RECENT), null, 2));
  }

  private thumbFile(dir: string) {
    return path.join(this.thumbs, `${createHash("sha1").update(path.resolve(dir).toLowerCase()).digest("hex")}.png`);
  }

  /** Moves a folder to the top of the list. */
  async touch(dir: string) {
    const rest = (await this.entries()).filter((e) => !sameDir(e.dir, dir));
    await this.write([{ dir: path.resolve(dir), opened_at: new Date().toISOString() }, ...rest]);
  }

  async remove(dir: string) {
    await this.write((await this.entries()).filter((e) => !sameDir(e.dir, dir)));
    await unlink(this.thumbFile(dir)).catch(() => undefined);
  }

  /** Gives a duplicated project the original's thumbnail until it is opened. */
  async copyThumbnail(from: string, to: string) {
    await copyFile(this.thumbFile(from), this.thumbFile(to)).catch(() => undefined);
  }

  isExample(dir: string): boolean {
    return sameDir(dir, this.exampleDir);
  }

  /** True if the folder is the example or was opened before: the only folders the renderer may ask to open by path. */
  async allowed(dir: string): Promise<boolean> {
    return sameDir(dir, this.exampleDir) || (await this.entries()).some((e) => sameDir(e.dir, dir));
  }

  async saveThumbnail(dir: string, dataUrl: string) {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) throw new Error("Thumbnail must be a PNG data URL");
    const bytes = Buffer.from(m[1]!, "base64");
    if (bytes.length > MAX_THUMB_BYTES || bytes.subarray(1, 4).toString() !== "PNG") throw new Error("Invalid thumbnail");
    await mkdir(this.thumbs, { recursive: true });
    await writeFile(this.thumbFile(dir), bytes);
  }

  private async describe(dir: string, openedAt: string, example: boolean): Promise<RecentProject> {
    const thumb = await readFile(this.thumbFile(dir)).then((b) => `data:image/png;base64,${b.toString("base64")}`, () => undefined);
    try {
      const { project } = await ProjectStore.open(dir);
      const kinds = new Set(project.compositions.map((c) => c.kind));
      const longest = Math.max(0, ...project.compositions.map((c) => (c.kind === "video" ? c.duration : 0)));
      return {
        dir,
        name: project.name,
        kind: kinds.size > 1 ? "mixed" : project.compositions[0]!.kind,
        compositions: project.compositions.length,
        ...(longest ? { duration_seconds: Math.round(ticksToSeconds(longest) * 10) / 10 } : {}),
        bytes: await folderBytes(dir),
        opened_at: openedAt,
        ...(thumb ? { thumbnail: thumb } : {}),
        ...(example ? { example } : {}),
        ...(await creativeSummary(dir).then((c) => (c ? { creative: c } : {}), () => ({}))),
      };
    } catch {
      return { dir, name: path.basename(dir), kind: "image", compositions: 0, bytes: 0, opened_at: openedAt, missing: true, ...(example ? { example } : {}) };
    }
  }

  /**
   * Recent projects, newest first. The example is always listed: from user
   * data once it has been opened, otherwise from the copy bundled with the app.
   */
  async list(exampleSource: string): Promise<RecentProject[]> {
    const entries = await this.entries();
    const out: RecentProject[] = [];
    for (const e of entries) out.push(await this.describe(e.dir, e.opened_at, sameDir(e.dir, this.exampleDir)));
    if (!out.some((p) => p.example)) {
      const copied = await stat(path.join(this.exampleDir, PROJECT_FILE)).then(() => true, () => false);
      const shown = await this.describe(copied ? this.exampleDir : exampleSource, "", true);
      out.push({ ...shown, dir: this.exampleDir });
    }
    return out;
  }
}
