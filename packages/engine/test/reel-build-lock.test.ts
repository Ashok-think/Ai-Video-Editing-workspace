import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withReelBuildLock } from "../src/reel-build-lock.ts";

const prefix = path.join(os.tmpdir(), "layerstage-reel-lock-");
const workspaces: string[] = [];
async function workspace(): Promise<string> {
  const dir = await mkdtemp(prefix);
  workspaces.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of workspaces.splice(0)) {
    if (!path.resolve(dir).startsWith(prefix)) throw new Error(`Refusing to remove unexpected test directory: ${dir}`);
    await rm(dir, { recursive: true, force: true });
  }
});

describe("reel build workspace lock", () => {
  it("rejects a concurrent caller before its task and releases after success", async () => {
    const dir = await workspace();
    let enter!: () => void;
    let release!: () => void;
    const entered = new Promise<void>((resolve) => { enter = resolve; });
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const first = withReelBuildLock(dir, async () => { enter(); await hold; return "built"; });
    await entered;
    const record = JSON.parse(await readFile(path.join(dir, ".reel-build.lock"), "utf8"));
    expect(record.pid).toBe(process.pid);
    expect(record.token).toEqual(expect.any(String));
    const concurrentTask = vi.fn(async () => "overwritten");
    try {
      await expect(withReelBuildLock(dir, concurrentTask)).rejects.toThrow("already using this workspace");
      expect(concurrentTask).not.toHaveBeenCalled();
    } finally {
      release();
      await expect(first).resolves.toBe("built");
    }
    await expect(readFile(path.join(dir, ".reel-build.lock"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(withReelBuildLock(dir, async () => "next build")).resolves.toBe("next build");
  });

  it("releases its lock when the task fails", async () => {
    const dir = await workspace();
    const failure = new Error("render failed");
    await expect(withReelBuildLock(dir, async () => { throw failure; })).rejects.toBe(failure);
    await expect(readFile(path.join(dir, ".reel-build.lock"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(withReelBuildLock(dir, async () => 42)).resolves.toBe(42);
  });

  it("preserves an existing unknown lock and gives crash recovery guidance", async () => {
    const dir = await workspace();
    const lockPath = path.join(dir, ".reel-build.lock");
    await writeFile(lockPath, "unknown owner");
    const task = vi.fn(async () => undefined);
    await expect(withReelBuildLock(dir, task)).rejects.toThrow("confirm no build is running before manually removing this lock");
    expect(task).not.toHaveBeenCalled();
    expect(await readFile(lockPath, "utf8")).toBe("unknown owner");
  });

  it("preserves changed ownership metadata when releasing", async () => {
    const dir = await workspace();
    const lockPath = path.join(dir, ".reel-build.lock");
    await withReelBuildLock(dir, async () => { await writeFile(lockPath, "another owner"); });
    expect(await readFile(lockPath, "utf8")).toBe("another owner");
  });
});
