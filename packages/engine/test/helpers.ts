import { cp, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const exampleDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../examples/launch-kit");

/** Copies the example project into a fresh temp folder so tests never touch the committed one. */
export async function tempProject(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-test-"));
  await cp(exampleDir, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}exports`) && !src.endsWith("project.lock") });
  return dir;
}
