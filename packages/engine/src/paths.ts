import { realpath } from "node:fs/promises";
import path from "node:path";

export class PathEscapeError extends Error {
  override name = "PathEscapeError";
}

/**
 * Resolves a project-relative path and refuses anything that escapes the
 * project folder, including through symlinks. Every file the engine reads or
 * writes on behalf of a project goes through this.
 */
export async function resolveInside(root: string, relative: string): Promise<string> {
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).includes("..")) {
    throw new PathEscapeError(`Path "${relative}" must be relative and must not contain ".."`);
  }
  const realRoot = await realpath(root);
  const target = path.resolve(realRoot, relative);
  assertWithin(realRoot, target, relative);
  try {
    const realTarget = await realpath(target);
    assertWithin(realRoot, realTarget, relative);
    return realTarget;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      // The file does not exist yet (for example an export target). Check its parent instead.
      const parent = await realpath(path.dirname(target)).catch(() => path.dirname(target));
      assertWithin(realRoot, parent, relative);
      return target;
    }
    throw error;
  }
}

function assertWithin(root: string, target: string, label: string) {
  const rel = path.relative(root, target);
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new PathEscapeError(`Path "${label}" resolves outside the project folder`);
  }
}
