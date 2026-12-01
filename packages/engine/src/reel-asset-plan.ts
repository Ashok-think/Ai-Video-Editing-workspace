/** Consume a saved, project-scoped beat plan without replacing explicit Studio choices. */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { validBeatFocus } from "./beat-asset-plan.ts";
import { resolveInside } from "./paths.ts";
import { referenceOnlyAssetIds } from "./reference-assets.ts";
import type { ProjectStore } from "./store.ts";
import type { ReelSpec, ReelImageRef } from "./studio-reel.ts";

const object = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

export async function bindReelAssetPlan(store: ProjectStore, spec: ReelSpec): Promise<ReelSpec> {
  if (!spec || !Array.isArray(spec.segments) || spec.segments.some((s) => !object(s)) || spec.segments.every((s) => s.images !== undefined)) return spec;
  const file = path.join(store.dir, "creative", "asset-plan.json");
  let raw: unknown;
  try {
    if ((await stat(file)).size > 2_000_000) throw new Error("Saved asset plan is too large; review it before building.");
    raw = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return spec;
    throw error;
  }
  if (!object(raw) || raw.format !== "layerstage.beat-asset-plan" || raw.version !== 1 || !object(raw.source_project) || raw.source_project.project_id !== store.project.project_id || !Array.isArray(raw.sources) || !Array.isArray(raw.decisions)) throw new Error("Saved asset plan has an unsupported format or belongs to another project. Re-run studio_asset_plan.");
  const sources = new Map(raw.sources.filter(object).map((s) => [s.asset_id, s]));
  const decisions = raw.decisions.filter(object);
  if (new Set(decisions.map((d) => d.beat_id)).size !== decisions.length) throw new Error("Saved asset plan has duplicate beat ids.");
  const references = await referenceOnlyAssetIds(store);
  const segments = [];
  for (const segment of spec.segments) {
    const decision = decisions.find((d) => d.beat_id === segment.id);
    if (segment.images !== undefined || !decision) { segments.push(segment); continue; }
    if (!object(decision.binding)) {
      if (decision.protected_choice) throw new Error(`Beat ${segment.id} has an unresolved protected asset choice. Repair it with studio_asset_plan.`);
      segments.push(segment); continue;
    }
    const binding = decision.binding;
    const id = String(binding.asset_id);
    const asset = store.project.assets[id];
    const source = sources.get(id);
    if (!asset || !source || source.sha256 !== asset.sha256 || source.kind !== asset.kind) throw new Error(`Beat ${segment.id}: planned source ${id} changed or is missing. Re-run studio_asset_plan.`);
    if (references.has(id)) throw new Error(`Beat ${segment.id}: reference-only media cannot be used as production artwork.`);
    // Footage bindings remain available to native video editing; never turn video into a still.
    if (asset.kind !== "image") { segments.push(segment); continue; }
    if (binding.focus !== undefined && (!Array.isArray(binding.focus) || !validBeatFocus(binding.focus))) throw new Error(`Beat ${segment.id}: invalid saved focal box.`);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(await resolveInside(store.dir, asset.path))) hash.update(chunk);
    if (hash.digest("hex") !== asset.sha256) throw new Error(`Beat ${segment.id}: source ${id} no longer matches its recorded content.`);
    const image: ReelImageRef = { asset_id: id, ...(Array.isArray(binding.focus) ? { focus: binding.focus as [number, number, number, number] } : {}) };
    segments.push({ ...segment, images: [image] });
  }
  return { ...spec, segments };
}
