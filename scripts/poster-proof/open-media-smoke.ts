/** Live check of open-licence search and fetch: pnpm exec tsx scripts/poster-proof/open-media-smoke.ts <query> <out-dir> */
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseProject, type Asset } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore, fetchOpenMedia, searchOpenMedia } from "@layerstage/engine";

const [query = "mountain lake", outArg] = process.argv.slice(2);
if (!outArg) throw new Error("usage: <query> <new project folder>");
const out = path.resolve(outArg);
if (existsSync(out)) throw new Error(`${out} exists`);
const { results, errors } = await searchOpenMedia(query, { limit: 8 });
console.log(`results ${results.length}; errors ${JSON.stringify(errors)}`);
for (const r of results.slice(0, 9)) console.log(`- ${r.id.slice(0, 60)} | ${r.licence.code} | ${r.width}x${r.height} ${r.orientation} | ${r.credit.slice(0, 80)}`);
const root = path.resolve(import.meta.dirname, "../..");
const example = parseProject(JSON.parse(await readFile(path.join(root, "examples/launch-kit/project.json"), "utf8")));
const font = (id: string): [string, Asset] => [id, example.assets[id]!];
const fonts = { heading: font("font-anton"), body: font("font-inter") };
await mkdir(path.join(out, "assets"), { recursive: true });
for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(root, "examples/launch-kit", rel), path.join(out, rel));
const store = await ProjectStore.create(out, newProject({ kind: "image", format: "4:5", name: "open media smoke", project_id: "open-media-smoke", fonts }));
for (const source of ["openverse", "commons", "nasa"]) {
  const pick = results.find((r) => r.source === source);
  if (!pick) continue;
  const got = await fetchOpenMedia(store, pick.id);
  console.log(`fetched ${source}: ${got.asset_id} ${got.width}x${got.height} ${got.licence.code} sha ${got.sha256.slice(0, 12)}`);
}
