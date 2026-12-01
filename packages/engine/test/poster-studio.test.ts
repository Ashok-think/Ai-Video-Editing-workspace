import { afterAll, describe, expect, it } from "vitest";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseProject, type Asset } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore } from "../src/store.ts";
import { importMediaFile } from "../src/import.ts";
import { buildPoster, savedPosterSpec } from "../src/poster.ts";
import { analyzeReferencePoster } from "../src/poster-reference.ts";
import { POSTER_TEMPLATES_DIR } from "../src/poster-templates.ts";

const example = path.resolve(import.meta.dirname, "../../../examples/launch-kit");
const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function poster() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-poster-studio-"));
  dirs.push(dir);
  const p = parseProject(JSON.parse(await readFile(path.join(example, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, p.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((x): x is string => Boolean(x))) await copyFile(path.join(example, rel), path.join(dir, rel));
  const store = await ProjectStore.create(dir, newProject({ kind: "image", format: "4:5", name: "t", project_id: "t", fonts }));
  const photo = await importMediaFile(store, path.join(POSTER_TEMPLATES_DIR, "photos/big-wave.jpg"), { name: "wave", kinds: ["image"], license: { name: "Public domain" } });
  await store.reload();
  const a = store.project.assets[photo.asset_id]!;
  return { store, image: { asset_id: photo.asset_id, width: a.width!, height: a.height!, credit: "Photo: test, Public domain" } };
}

describe("AI Studio posters", () => {
  it("finishes a Studio poster as one locked image, keeps the measured review and spec, and never exports while building", async () => {
    const { store, image } = await poster();
    const r = await buildPoster(store, { format: "4:5", layout: "big-type", theme: "warm", kicker: "North beach", headline: "Swell season", subhead: "Surf films and music until late.", cta: "Get tickets", image }, { composition_id: "poster", replace: true, finish: "flat" });
    await store.reload();
    const comp = store.project.compositions.find((c) => c.composition_id === "poster")!;
    expect(comp.nodes).toHaveLength(1);
    expect(comp.nodes[0]).toMatchObject({ type: "image", locked: true, name: "Finished poster (AI Studio)" });
    expect(r.finish).toBe("flat");
    expect(r.review.texts.length).toBeGreaterThanOrEqual(4);
    expect(r.review.findings.filter((f) => f.severity === "fix")).toEqual([]);
    expect(r.png).toBeUndefined();
    expect((await stat(r.preview)).size).toBeGreaterThan(10_000);
    await expect(stat(path.join(store.dir, "exports", "poster.png"))).rejects.toThrow();
    expect((await savedPosterSpec(store.dir, "poster"))?.headline).toBe("Swell season");
    // A revision rebuilds from the spec and stays finished, replacing the old rendered image.
    const before = comp.nodes[0]!.type === "image" ? comp.nodes[0]!.asset_id : "";
    await buildPoster(store, { ...(await savedPosterSpec(store.dir, "poster"))!, headline: "Big swell season" }, { composition_id: "poster", replace: true });
    await store.reload();
    const after = store.project.compositions.find((c) => c.composition_id === "poster")!.nodes;
    expect(after).toHaveLength(1);
    expect(after[0]!.type === "image" && after[0]!.asset_id).not.toBe(before);
    expect(store.project.assets[before]).toBeUndefined();
  }, 90_000);

  it("measures a reference image: palette, picture coverage and layout suggestions", async () => {
    const { store, image } = await poster();
    const ref = await analyzeReferencePoster(store.dir, store.project, image.asset_id);
    expect(ref.palette.length).toBeGreaterThanOrEqual(3);
    expect(ref.palette.reduce((s, p) => s + p.share, 0)).toBeGreaterThan(0.98);
    expect(ref.cells).toHaveLength(9);
    expect(ref.picture_coverage).toBeGreaterThan(0.3);
    expect(ref.suggestions.layouts.length).toBeGreaterThan(0);
    expect(ref.suggestions.colors.paper).toMatch(/^#[0-9A-F]{6}$/);
    await expect(analyzeReferencePoster(store.dir, store.project, "nope")).rejects.toThrow(/not an image/);
  }, 60_000);
});
