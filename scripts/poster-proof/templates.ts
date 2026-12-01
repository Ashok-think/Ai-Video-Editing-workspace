/**
 * Builds every poster template in each format into scratch projects, reports the measured review, and writes
 * the Home gallery thumbnails (4:5, 300 px wide) into the renderer's assets.
 *   pnpm exec tsx scripts/poster-proof/templates.ts --out <new folder> [--thumbs]
 */
import { execFile } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseProject, type Asset } from "@layerstage/core";
import { POSTER_TEMPLATES, newProject, type PosterFormat } from "@layerstage/edits";
import { ProjectStore, buildPosterTemplate } from "@layerstage/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { values: args } = parseArgs({ options: { out: { type: "string" }, thumbs: { type: "boolean" }, formats: { type: "string" } } });
if (!args.out) throw new Error("--out is required");
const formats = (args.formats ?? "4:5,9:16,1:1,16:9").split(",") as PosterFormat[];
const run = (cmd: string, a: string[]) => new Promise<void>((res, rej) => execFile(cmd, a, (e, _o, se) => (e ? rej(new Error(se || e.message)) : res())));

async function project(dir: string, format: PosterFormat) {
  const example = parseProject(JSON.parse(await readFile(path.join(root, "examples/launch-kit/project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(root, "examples/launch-kit", rel), path.join(dir, rel));
  return ProjectStore.create(dir, newProject({ kind: "image", format, name: "template proof", project_id: "template-proof", fonts }));
}

async function main() {
  const out = path.resolve(args.out!);
  if (existsSync(out)) throw new Error(`${out} exists`);
  const thumbs = path.join(root, "apps/desktop/src/renderer/src/assets/poster-templates");
  if (args.thumbs) await mkdir(thumbs, { recursive: true });
  const report: unknown[] = [];
  let failures = 0;
  for (const format of formats) {
    for (const t of POSTER_TEMPLATES) {
      const dir = path.join(out, `${format.replace(":", "x")}-${t.id}`);
      const store = await project(dir, format);
      const r = await buildPosterTemplate(store, t.id, format);
      const fixes = r.review.findings.filter((f) => f.severity === "fix");
      failures += fixes.length + r.plan.warnings.length;
      report.push({ format, template: t.id, layout: r.plan.layout, min_contrast: Math.min(...r.review.texts.map((x) => x.contrast)), findings: r.review.findings, warnings: r.plan.warnings, corrections: r.corrections, png: r.png });
      process.stdout.write(`${format} ${t.id}: min contrast ${Math.min(...r.review.texts.map((x) => x.contrast)).toFixed(2)}, fixes ${fixes.map((f) => `${f.check}:${f.node_id}`).join(" ") || "0"}${r.plan.warnings.length ? `, warnings ${r.plan.warnings.join(" | ")}` : ""}${r.corrections.length ? `, corrected x${r.corrections.length}` : ""}\n`);
      if (args.thumbs && format === "4:5" && r.png) await run(process.env.LAYERSTAGE_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-i", r.png, "-vf", "scale=300:-2", "-q:v", "4", path.join(thumbs, `${t.id}.jpg`)]);
    }
  }
  await writeFile(path.join(out, "templates-report.json"), JSON.stringify(report, null, 2));
  process.stdout.write(`TOTAL problems: ${failures}\n`);
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
