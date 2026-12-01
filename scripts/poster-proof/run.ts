/**
 * Poster Studio proof: five posters (several layouts and formats) built from short specs into one
 * project as native layers, exported as PNG and reviewed against their real pixels.
 *
 *   pnpm exec tsx scripts/poster-proof/run.ts --images C:/LayerStage/research/nasa --out <new folder>
 * Images are NASA public-domain photos; provenance comes from scripts/mars-reel/nasa-provenance.json.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseProject, type Asset } from "@layerstage/core";
import { newProject, type PosterSpec } from "@layerstage/edits";
import { ProjectStore, buildPoster, importMediaFile } from "@layerstage/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { values: args } = parseArgs({ options: { images: { type: "string" }, out: { type: "string" } } });
if (!args.images || !args.out) throw new Error("--images and --out are required");

async function main() {
  const out = path.resolve(args.out!);
  if (existsSync(out)) throw new Error(`${out} exists; choose a new folder`);
  const example = parseProject(JSON.parse(await readFile(path.join(root, "examples/launch-kit/project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(root, "examples/launch-kit", rel), path.join(out, rel));
  const store = await ProjectStore.create(out, newProject({ kind: "image", format: "4:5", name: "Poster Studio proof", project_id: "poster-proof", fonts }));
  const prov = JSON.parse(await readFile(path.join(root, "scripts/mars-reel/nasa-provenance.json"), "utf8")) as { id: string; title: string; page: string; secondary_creator: string | null }[];
  const image = async (id: string, focus?: [number, number, number, number]) => {
    const p = prov.find((x) => x.id === id)!;
    const { asset_id } = await importMediaFile(store, path.join(path.resolve(args.images!), `${id}.jpg`), { name: id.toLowerCase(), actor: "poster-proof", license: { name: "NASA imagery: not copyrighted in the US (NASA media usage guidelines)", source_url: p.page } });
    await store.reload();
    const a = store.project.assets[asset_id]!;
    return { asset_id, width: a.width!, height: a.height!, ...(focus ? { focus } : {}), credit: `Image: ${p.secondary_creator ?? "NASA"}` };
  };
  const specs: { name: string; spec: PosterSpec; fonts?: { heading?: string; body?: string } }[] = [
    { name: "Full-bleed 4:5", spec: { format: "4:5", layout: "full-bleed", theme: "midnight", kicker: "Mission log", headline: "Two robots, one red planet", subhead: "Perseverance and Ingenuity, photographed together on the floor of Jezero Crater.", cta: "Read the story", image: await image("PIA24542", [52, 5, 40, 75]) } },
    { name: "Photo on top 9:16", spec: { format: "9:16", layout: "hero-top", theme: "paper", kicker: "Gale Crater", headline: "A mountain made of time", subhead: "Every layer of Mount Sharp is a page of Mars' climate history.", cta: "Watch the episode", image: await image("PIA15292") }, fonts: { heading: "playfair-display-extrabold", body: "dm-sans-bold" } },
    { name: "Split 16:9", spec: { format: "16:9", layout: "split", theme: "ocean", kicker: "New episode", headline: "Where the rover went next", subhead: "Tracks, dunes and a long drive across Mars.", cta: "Watch now", image: await image("PIA25171", [30, 30, 40, 50]) } },
    { name: "Type only 1:1", spec: { format: "1:1", layout: "type-only", theme: "neon", kicker: "LayerStage 4.5", headline: "Edit by talking. Keep every layer.", subhead: "Captions, voice, music and motion, all editable.", cta: "Try it free" } },
    { name: "Big number 4:5", spec: { format: "4:5", layout: "big-stat", theme: "warm", kicker: "Mars, by rover", stat: { value: "5", label: "rovers have driven on Mars since 1997" }, headline: "Each one went farther than the last", cta: "See the timeline" } },
  ];
  const results = [];
  for (const s of specs) {
    const r = await buildPoster(store, s.spec, { name: s.name, ...(s.fonts ? { fonts: s.fonts } : {}) });
    results.push({ name: s.name, composition_id: r.composition_id, layout: r.plan.layout, png: r.png, warnings: r.plan.warnings, texts: r.review.texts, coverage: r.review.text_coverage, findings: r.review.findings });
    process.stdout.write(`- ${s.name}: ${r.composition_id} ${r.plan.layout}, ${r.review.texts.length} text layers, min contrast ${Math.min(...r.review.texts.map((t) => t.contrast)).toFixed(2)}, coverage ${(r.review.text_coverage * 100).toFixed(1)}%, findings: ${r.review.findings.map((f) => `${f.severity}/${f.check}`).join(", ") || "none"}${r.plan.warnings.length ? `; warnings: ${r.plan.warnings.join(" | ")}` : ""}\n`);
  }
  await writeFile(path.join(out, "poster-proof.json"), JSON.stringify(results, null, 2));
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
