import { randomUUID } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { lstat, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";

/** Excludes reel builders across processes without expiring locks during long renders. */
export async function withReelBuildLock<T>(workspace: string, task: () => Promise<T>): Promise<T> {
  const lockPath = path.join(path.resolve(workspace), ".reel-build.lock");
  const record = `${JSON.stringify({ pid: process.pid, token: randomUUID(), started_at: new Date().toISOString() })}\n`;
  const handle = await open(lockPath, "wx").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") {
      throw new Error(`A reel build is already using this workspace: ${lockPath}. Wait for it to finish. If a previous process crashed, confirm no build is running before manually removing this lock.`, { cause: error });
    }
    throw new Error(`Could not lock the reel workspace at ${lockPath}: ${error.message}`, { cause: error });
  });
  let identity: BigIntStats | undefined;
  let recorded = false;
  try {
    identity = await handle.stat({ bigint: true });
    await handle.writeFile(record, "utf8");
    recorded = true;
    return await task();
  } finally {
    await handle.close();
    const current = await lstat(lockPath, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    // Never remove a replacement lock, even when a caller changed it during the task.
    if (identity && current?.isFile() && current.dev === identity.dev && current.ino === identity.ino) {
      if (!recorded || await readFile(lockPath, "utf8") === record) await unlink(lockPath);
    }
  }
}
