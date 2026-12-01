import { afterAll, describe, expect, it } from "vitest";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseProject, type Asset } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore } from "../src/store.ts";
import { buildPosterTemplate, samplePhotos } from "../src/poster-templates.ts";
import { savedPosterSpec } from "../src/poster.ts";

const example = path.resolve(import.meta.dirname, "../../../examples/launch-kit");
const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function poster(format: "4:5" | "16:9") {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-poster-template-"));
  dirs.push(dir);
  const p = parseProject(JSON.parse(await readFile(path.join(example, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, p.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((x): x is string => Boolean(x))) await copyFile(path.join(example, rel), path.join(dir, rel));
  return ProjectStore.create(dir, newProject({ kind: "image", format, name: "t", project_id: "t", fonts }));
}

describe("poster templates in a project", () => {
  it("ships sample photos with a licence that needs no permission", () => {
    const photos = samplePhotos();
    expect(photos.length).toBeGreaterThanOrEqual(4);
    for (const p of photos) expect(["cc0", "pdm", "nasa-pd"]).toContain(p.licence_code);
  });

  it("builds a photo template as native layers with the photo's licence, a readable review and a saved spec", async () => {
    const store = await poster("4:5");
    const r = await buildPosterTemplate(store, "magazine-cover", "4:5");
    await store.reload();
    const comp = store.project.compositions.find((c) => c.composition_id === r.composition_id)!;
    expect(comp.kind).toBe("image");
    expect(comp.nodes.some((n) => n.type === "image")).toBe(true);
    expect(comp.nodes.filter((n) => n.type === "text").length).toBeGreaterThanOrEqual(3);
    expect(comp.nodes.every((n) => n.provenance?.source === "authored" && n.provenance.tool === "poster_template:magazine-cover")).toBe(true);
    const photo = Object.values(store.project.assets).find((a) => a.kind === "image")!;
    expect(photo.license?.name).toMatch(/Public domain|CC0|NASA/i);
    expect(r.review.findings.filter((f) => f.severity === "fix")).toEqual([]);
    expect((await savedPosterSpec(store.dir, r.composition_id))?.layout).toBe("magazine");
  }, 60_000);

  it("rebuilds in place when a template is applied again, and lays out type-only templates without photos", async () => {
    const store = await poster("16:9");
    await buildPosterTemplate(store, "bold-launch", "16:9");
    const again = await buildPosterTemplate(store, "big-number", "16:9");
    await store.reload();
    expect(store.project.compositions.filter((c) => c.kind === "image")).toHaveLength(1);
    expect(Object.values(store.project.assets).some((a) => a.kind === "image")).toBe(false);
    expect(again.plan.layout).toBe("big-stat");
    expect(again.review.findings.filter((f) => f.severity === "fix")).toEqual([]);
  }, 60_000);
});
