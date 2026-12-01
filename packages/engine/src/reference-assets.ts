import { sceneBindings } from "./production.ts";
import { ProJobs } from "./pro.ts";
import type { ProjectStore } from "./store.ts";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

/** References in saved or unfinished productions, including identical imported aliases. */
export async function referenceOnlyAssetIds(store: ProjectStore): Promise<Set<string>> {
  const [bindings, jobs] = await Promise.all([sceneBindings(store.dir), new ProJobs(store.dir).list()]);
  const ids = new Set([
    ...bindings.flatMap((p) => p.production.sources ?? []).filter((s) => s.usage?.trim().toLowerCase().replace(/[_ ]/g, "-") === "reference-only").map((s) => s.asset_id),
    ...jobs.flatMap((job) => job.brief.reference_assets ?? []),
  ]);
  const hashes = new Set([...ids].map((id) => store.project.assets[id]?.sha256).filter(Boolean));
  for (const [id, asset] of Object.entries(store.project.assets)) if (hashes.has(asset.sha256)) ids.add(id);
  return ids;
}

/** File-path imports must not evade reference-only provenance by renaming the file. */
export async function assertProductionMediaSource(store: ProjectStore, file: string, references?: ReadonlySet<string>): Promise<void> {
  const ids = references ?? await referenceOnlyAssetIds(store);
  if (!ids.size) return;
  const hashes = new Set([...ids].map((id) => store.project.assets[id]?.sha256).filter(Boolean));
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  if (hashes.has(hash.digest("hex"))) throw new Error("Reference-only media cannot be copied into production, including renamed files and identical-content aliases.");
}
