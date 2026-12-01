/**
 * Poster Studio proof with real open-licence photos: each poster searches Openverse / Wikimedia Commons /
 * NASA, fetches the best-fitting photo with its licence, and builds a poster in one of the new layouts.
 *
 *   pnpm exec tsx scripts/poster-proof/run-open.ts --out <new folder>
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseProject, type Asset } from "@layerstage/core";
import { newProject, type PosterImage, type PosterSpec } from "@layerstage/edits";
import { ProjectStore, buildPoster, fetchOpenMedia, searchOpenMedia, type OpenMediaSource } from "@layerstage/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { values: args } = parseArgs({ options: { out: { type: "string" } } });
if (!args.out) throw new Error("--out is required");

async function main() {
  const out = path.resolve(args.out!);
  if (existsSync(out)) throw new Error(`${out} exists; choose a new folder`);
  const example = parseProject(JSON.parse(await readFile(path.join(root, "examples/launch-kit/project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(root, "examples/launch-kit", rel), path.join(out, rel));
  const store = await ProjectStore.create(out, newProject({ kind: "image", format: "4:5", name: "Poster Studio open-photo proof", project_id: "poster-open-proof", fonts }));
  const picks: { query: string; id: string; title: string; credit: string; licence: string }[] = [];
  const photo = async (query: string, o: { orientation?: "portrait" | "landscape" | "square"; sources?: OpenMediaSource[]; minSize?: number; skip?: number } = {}): Promise<PosterImage> => {
    // Strict first (orientation, large), then without the orientation, then any good size, then any source.
    const tries = [
      { minSize: o.minSize ?? 1600, orientation: o.orientation, sources: o.sources },
      { minSize: o.minSize ?? 1600, orientation: undefined, sources: o.sources },
      { minSize: 1000, orientation: undefined, sources: o.sources },
      { minSize: 1000, orientation: undefined, sources: undefined },
    ];
    let results: Awaited<ReturnType<typeof searchOpenMedia>>["results"] = [];
    let errors: unknown = [];
    for (const t of tries) {
      ({ results, errors } = await searchOpenMedia(query, { limit: 12, minSize: t.minSize, ...(t.orientation ? { orientation: t.orientation } : {}), ...(t.sources ? { sources: t.sources } : {}) }));
      if (results.length) break;
    }
    const r = results[o.skip ?? 0] ?? results[0];
    if (!r) throw new Error(`No open photo for "${query}" (${JSON.stringify(errors)})`);
    const got = await fetchOpenMedia(store, r.id, { actor: "poster-proof" });
    picks.push({ query, id: r.id, title: r.title, credit: got.credit, licence: got.licence.name });
    process.stdout.write(`  photo "${query}": ${r.id} ${got.width}x${got.height} ${got.licence.code}\n`);
    return { asset_id: got.asset_id, width: got.width, height: got.height, credit: got.credit };
  };
  const specs: { name: string; spec: () => Promise<PosterSpec> }[] = [
    { name: "Magazine cover 4:5", spec: async () => ({ format: "4:5", layout: "magazine", theme: "midnight", kicker: "Wild", headline: "The last quiet places on Earth", subhead: "Six valleys where you can still hear nothing at all.", cta: "Read the issue", image: await photo("misty mountain valley morning", { orientation: "portrait", sources: ["commons", "openverse"] }) }) },
    { name: "Duotone event 9:16", spec: async () => ({ format: "9:16", layout: "duotone", theme: "neon", kicker: "Friday 12 Dec · Warehouse 9", headline: "Night shift", subhead: "Live sets until sunrise.", cta: "Get tickets", image: await photo("concert crowd stage lights", { orientation: "portrait", sources: ["openverse", "commons"] }) }) },
    { name: "Swiss grid 4:5", spec: async () => ({ format: "4:5", layout: "swiss", theme: "paper", kicker: "Design week 2026", headline: "Form follows feeling", subhead: "Talks, studios and open workshops on how good design makes people feel at home in a city.", cta: "See the programme", image: await photo("modern architecture concrete stairs", { sources: ["commons", "openverse"] }) }) },
    { name: "Collage 1:1", spec: async () => {
      const a = await photo("lisbon tram street", { sources: ["commons", "openverse"] });
      const b = await photo("pastel de nata", { sources: ["commons", "openverse"], minSize: 1200 });
      const c = await photo("lisbon tiles azulejo", { sources: ["commons", "openverse"], minSize: 1200 });
      return { format: "1:1", layout: "collage", theme: "warm", kicker: "3 days in Lisbon", headline: "Trams, tiles and custard tarts", cta: "Watch the trip", image: a, gallery: [b, c] };
    } },
    { name: "Full-bleed 4:5", spec: async () => ({ format: "4:5", layout: "full-bleed", theme: "ocean", kicker: "Ocean week", headline: "Ride the cold water", subhead: "A season with the surfers of the north Atlantic.", cta: "Watch the film", image: await photo("surfer riding wave", { orientation: "portrait", sources: ["openverse", "commons"] }) }) },
    { name: "Thumbnail 16:9", spec: async () => ({ format: "16:9", layout: "split", theme: "midnight", kicker: "Episode 4", headline: "Inside Mars' biggest canyon", cta: "Watch now", image: await photo("valles marineris perspective", { sources: ["nasa", "commons"], minSize: 1200 }) }) },
  ];
  const results = [];
  for (const s of specs) {
    process.stdout.write(`- ${s.name}\n`);
    const r = await buildPoster(store, await s.spec(), { name: s.name });
    results.push({ name: s.name, composition_id: r.composition_id, layout: r.plan.layout, png: r.png, warnings: r.plan.warnings, texts: r.review.texts, coverage: r.review.text_coverage, findings: r.review.findings, corrections: r.corrections });
    process.stdout.write(`  ${r.composition_id} ${r.plan.layout}: min contrast ${Math.min(...r.review.texts.map((t) => t.contrast)).toFixed(2)}, coverage ${(r.review.text_coverage * 100).toFixed(1)}%, findings: ${r.review.findings.map((f) => `${f.severity}/${f.check}:${f.node_id ?? ""}`).join(", ") || "none"}${r.corrections.length ? `; corrected: ${r.corrections.map((c) => `L${c.legibility} (${c.reason})`).join(" ")}` : ""}${r.plan.warnings.length ? `; warnings: ${r.plan.warnings.join(" | ")}` : ""}\n`);
  }
  await writeFile(path.join(out, "poster-proof.json"), JSON.stringify({ results, photos: picks }, null, 2));
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
