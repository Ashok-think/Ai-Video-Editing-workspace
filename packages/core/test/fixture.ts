import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseProject, type Project } from "../src/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

/** The committed example project: a 1080x1350 poster and a 1080x1920 8 s reel. */
export function exampleProject(): Project {
  const file = path.resolve(here, "../../../examples/launch-kit/project.json");
  return parseProject(JSON.parse(readFileSync(file, "utf8")));
}
