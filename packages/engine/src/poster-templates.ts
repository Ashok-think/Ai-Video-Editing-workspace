/**
 * Builds a poster template into a project: imports the template's bundled sample photos (CC0, public domain or
 * NASA, listed with their provenance in poster-templates/photos.json) and lays the template out with Poster
 * Studio, as native layers the person can retype, re-photo and restyle.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { posterTemplate, templateSpec, type PosterFormat, type PosterSamplePhoto } from "@layerstage/edits";
import { importMediaFile } from "./import.ts";
import { buildPoster, type PosterBuildResult } from "./poster.ts";
import type { ProjectStore } from "./store.ts";

/** packages/engine/poster-templates from source, or resources/poster-templates in the installed app. */
function templatesDir(): string {
  const override = process.env.LAYERSTAGE_POSTER_TEMPLATES_DIR;
  if (override && existsSync(path.join(override, "photos.json"))) return path.resolve(override);
  const local = fileURLToPath(new URL("../poster-templates/", import.meta.url));
  for (let dir = path.dirname(fileURLToPath(import.meta.url)); ; dir = path.dirname(dir)) {
    for (const candidate of [path.join(dir, "poster-templates"), path.join(dir, "packages", "engine", "poster-templates")]) {
      if (existsSync(path.join(candidate, "photos.json"))) return candidate;
    }
    if (path.dirname(dir) === dir) return local;
  }
}

export const POSTER_TEMPLATES_DIR = templatesDir();

export interface SamplePhoto {
  id: PosterSamplePhoto;
  file: string;
  title: string;
  creator: string;
  licence: string;
  licence_code: string;
  landing_url: string;
  credit: string;
}

export function samplePhotos(): SamplePhoto[] {
  return JSON.parse(readFileSync(path.join(POSTER_TEMPLATES_DIR, "photos.json"), "utf8")) as SamplePhoto[];
}

/** Lays out template `templateId` in `format` into the project's poster composition (replacing its layers). */
export async function buildPosterTemplate(store: ProjectStore, templateId: string, format: PosterFormat, opts: { composition_id?: string; actor?: string } = {}): Promise<PosterBuildResult> {
  const t = posterTemplate(templateId);
  if (!t) throw new Error(`Unknown poster template "${templateId}"`);
  const catalog = samplePhotos();
  const photos = [];
  for (const id of [...new Set(t.photos)]) {
    const p = catalog.find((x) => x.id === id);
    if (!p) throw new Error(`Sample photo "${id}" is missing from ${POSTER_TEMPLATES_DIR}`);
    await store.reload();
    const existing = Object.entries(store.project.assets).find(([, a]) => a.kind === "image" && a.license?.name.includes(p.credit));
    let assetId = existing?.[0];
    if (!assetId) {
      const imported = await importMediaFile(store, path.join(POSTER_TEMPLATES_DIR, p.file), { name: `sample-${id}`, actor: opts.actor ?? "poster-template", kinds: ["image"], license: { name: `${p.licence}; ${p.credit}`.slice(0, 200), ...(p.landing_url.startsWith("https://") ? { source_url: p.landing_url } : {}) } });
      if (!imported.result.ok) throw new Error(`Could not import the sample photo ${p.file}`);
      assetId = imported.asset_id;
      await store.reload();
    }
    const a = store.project.assets[assetId]!;
    photos.push({ id, asset_id: assetId, width: a.width!, height: a.height!, credit: p.credit });
  }
  const compositionId = opts.composition_id ?? store.project.compositions.find((c) => c.kind === "image")?.composition_id ?? "poster";
  return buildPoster(store, templateSpec(t, format, photos), { composition_id: compositionId, replace: true, name: t.name, actor: opts.actor ?? "poster-template", source: "authored", tool: `poster_template:${t.id}` });
}
