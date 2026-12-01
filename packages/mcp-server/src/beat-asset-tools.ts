/** Studio asset planning uses existing project assets and declared metadata; it does not inspect pixels. */
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { Id } from "@layerstage/core";
import { resolveInside, sceneBindings, referenceOnlyAssetIds, writeAtomic, planBeatAssets, type ProjectStore, type BeatAssetCandidate, type BeatAssetChoice, type BeatAssetDecision, type BeatAssetRequest } from "@layerstage/engine";

const Text = z.string().trim().min(1).max(300);
const Purpose = z.enum(["claim", "proof", "context", "reveal"]);
const Pct = z.number().min(0).max(100);
const Focus = z.tuple([Pct, Pct, Pct, Pct]).refine(([x, y, w, h]) => w > 0 && h > 0 && x + w <= 100 && y + h <= 100, "Focus box must have positive size and stay inside the source picture.");
const Interval = z.tuple([z.number().min(0).max(36000), z.number().positive().max(36000)]).refine(([a, b]) => b > a, "Source interval end must follow its start.");
const Choice = z.strictObject({ asset_id: Id, source_interval: Interval.optional(), focus: Focus.optional(), protected: z.boolean().optional() });
const Beat = z.strictObject({ beat_id: Id, purpose: Purpose, role: Text.optional(), terms: z.array(Text).max(30).optional(), duration: z.number().positive().max(36000), target_aspect: z.number().positive().max(100).optional(), choice: Choice.optional() });
const AssetMetadata = z.strictObject({
  asset_id: Id,
  roles: z.array(Text).max(12).optional(),
  purposes: z.array(Purpose).max(4).optional(),
  tags: z.array(Text).max(40).optional(),
  description: Text.optional(),
  notes: z.string().trim().max(1000).optional(),
  source_interval: Interval.optional(),
  focus: Focus.optional(),
});

export const BeatAssetPlanInputSchema = z.strictObject({
  beats: z.array(Beat).min(1).max(60),
  assets: z.array(AssetMetadata).min(1).max(500).optional().describe("Metadata for existing project asset ids. Omit to consider all visual assets. Never describe unobserved contents as fact."),
  replace_protected: z.array(Id).max(60).optional().describe("Beat ids whose saved protected choice the person explicitly asked to replace. Other protected choices are retained on replanning."),
}).superRefine((input, ctx) => {
  if (new Set(input.beats.map((b) => b.beat_id)).size !== input.beats.length) ctx.addIssue({ code: "custom", path: ["beats"], message: "Beat ids must be unique." });
  if (input.assets && new Set(input.assets.map((a) => a.asset_id)).size !== input.assets.length) ctx.addIssue({ code: "custom", path: ["assets"], message: "Asset metadata ids must be unique." });
});
export type BeatAssetPlanInput = z.infer<typeof BeatAssetPlanInputSchema>;

export const ASSET_PLAN_LIMITATIONS = [
  "Ranks declared roles, purposes, literal tags/descriptions/notes, measured dimensions, source duration and earlier use. It does not perform semantic vision or infer what a picture proves.",
  "Rights come from existing project assets or production source statements; this tool does not independently verify ownership.",
  "Recorded source hashes identify the imported project assets. This tool does not rehash video contents or measure a new source interval.",
  "Reference-only assets recorded in production bindings and their same-hash aliases are excluded from production choices.",
  "Centered cover-crop retention is a geometric estimate. The supplied focus box must still be checked in the rendered composition.",
  "Video bindings are source selections for native footage editing; image-only Studio templates cannot play a video binding.",
] as const;

export interface SavedBeatAssetPlan {
  format: "layerstage.beat-asset-plan";
  version: 1;
  created_at: string;
  source_project: { project_id: string; revision: number };
  sources: { asset_id: string; sha256: string; kind: string }[];
  beats: BeatAssetRequest[];
  asset_metadata: NonNullable<BeatAssetPlanInput["assets"]>;
  excluded_assets: { asset_id: string; reason: string }[];
  method: { name: "metadata-only-v1"; limitations: readonly string[] };
  decisions: BeatAssetDecision[];
}

async function previousPlan(file: string): Promise<SavedBeatAssetPlan | undefined> {
  let raw: string;
  try { raw = await readFile(file, "utf8"); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
  const value = JSON.parse(raw) as SavedBeatAssetPlan;
  if (value.format !== "layerstage.beat-asset-plan" || value.version !== 1 || !Array.isArray(value.decisions) || !value.source_project) throw new Error("Existing asset-plan.json has an unsupported format/version; it was not overwritten.");
  return value;
}

/** Saves only planning documents. The project, imported media and edit history are unchanged. */
export async function planProjectBeatAssets(store: ProjectStore, raw: BeatAssetPlanInput): Promise<SavedBeatAssetPlan> {
  const input = BeatAssetPlanInputSchema.parse(raw);
  const project = await store.reload();
  const creative = await resolveInside(store.dir, "creative");
  await mkdir(creative, { recursive: true });
  const file = await resolveInside(store.dir, "creative/asset-plan.json");
  const previous = await previousPlan(file);
  if (previous && previous.source_project.project_id !== project.project_id) throw new Error("The saved asset plan belongs to another project; it was not overwritten.");
  const releases = new Set(input.replace_protected ?? []);
  const previousChoices = new Map<string, BeatAssetChoice>();
  for (const decision of previous?.decisions ?? []) {
    const choice = decision.protected_choice ?? (decision.binding?.protected ? decision.binding : undefined);
    if (!choice || releases.has(decision.beat_id)) continue;
    const parsed = Choice.safeParse({ asset_id: choice.asset_id, ...(choice.source_interval ? { source_interval: choice.source_interval } : {}), ...(choice.focus ? { focus: choice.focus } : {}), protected: true });
    if (!parsed.success) throw new Error(`Saved protected choice for ${decision.beat_id} is invalid; the asset plan was not overwritten.`);
    previousChoices.set(decision.beat_id, parsed.data);
  }
  const beats: BeatAssetRequest[] = input.beats.map((b) => ({ ...b, ...(previousChoices.has(b.beat_id) ? { choice: previousChoices.get(b.beat_id)! } : {}) }));
  const metadata = input.assets ?? [];
  const metadataOf = new Map(metadata.map((m) => [m.asset_id, m]));
  for (const m of metadata) if (!project.assets[m.asset_id]) throw new Error(`No project asset ${m.asset_id}; import it before planning.`);
  const ids = new Set(input.assets ? metadata.map((m) => m.asset_id) : Object.keys(project.assets).filter((id) => ["image", "video"].includes(project.assets[id]!.kind)));
  for (const b of beats) if (b.choice && project.assets[b.choice.asset_id]) ids.add(b.choice.asset_id);
  if (ids.size > 500) throw new Error("More than 500 candidate assets. Supply an assets list containing the relevant existing project ids.");

  const productions = await sceneBindings(store.dir);
  const sourceStatements = productions.flatMap((p) => Array.isArray(p.production.sources) ? p.production.sources : []);
  const referenceIds = await referenceOnlyAssetIds(store);
  const referenceHashes = new Set([...referenceIds].map((id) => project.assets[id]?.sha256).filter((hash): hash is string => Boolean(hash)));
  const excluded: SavedBeatAssetPlan["excluded_assets"] = [];
  const candidates: BeatAssetCandidate[] = [];
  for (const id of [...ids].sort()) {
    const asset = project.assets[id]!;
    if (referenceIds.has(id) || referenceHashes.has(asset.sha256)) { excluded.push({ asset_id: id, reason: "reference-only source or same-hash alias; analysis input cannot be production media" }); continue; }
    const available = await stat(await resolveInside(store.dir, asset.path)).then((info) => info.isFile(), () => false);
    if (!available) { excluded.push({ asset_id: id, reason: "source file is missing from the project" }); continue; }
    const m = metadataOf.get(id);
    const statement = sourceStatements.find((s) => s.asset_id === id && s.license?.trim());
    const license = asset.license ?? (statement?.license ? { name: statement.license } : undefined);
    candidates.push({ asset_id: id, asset: { ...asset, ...(license ? { license } : {}) }, ...(m ? { metadata: { ...m, description: [m.description, m.notes].filter(Boolean).join(" ") } } : {}) });
  }
  const decisions = planBeatAssets(beats, candidates);
  const plan: SavedBeatAssetPlan = {
    format: "layerstage.beat-asset-plan", version: 1, created_at: new Date().toISOString(),
    source_project: { project_id: project.project_id, revision: project.revision },
    sources: [...ids].sort().map((id) => ({ asset_id: id, sha256: project.assets[id]!.sha256, kind: project.assets[id]!.kind })),
    beats, asset_metadata: metadata, excluded_assets: excluded,
    method: { name: "metadata-only-v1", limitations: ASSET_PLAN_LIMITATIONS }, decisions,
  };
  await writeAtomic(file, `${JSON.stringify(plan, null, 2)}\n`);
  return plan;
}

export function registerBeatAssetTools(server: McpServer, ctx: { current: () => Promise<ProjectStore> }): void {
  server.registerTool("studio_asset_plan", {
    title: "Plan source assets for story beats",
    description: "Bind story beats (claim/proof/context/reveal) to existing project media using supplied roles, tags, descriptions, measured dimensions/durations and crop focus. Records ranked reasons and protected choices in creative/asset-plan.json; never guesses image contents, trains a model, imports media or uses reference-only assets as production media. Saved protected choices persist unless replace_protected explicitly names a beat the person asked to change. Image bindings can feed Studio segments; video intervals guide native footage placement.",
    inputSchema: BeatAssetPlanInputSchema,
    annotations: { destructiveHint: false },
  }, async (input) => {
    try {
      const store = await ctx.current();
      const plan = await planProjectBeatAssets(store, input);
      const ok = plan.decisions.every((d) => Boolean(d.binding) && !d.issues.length);
      const result = { ok, saved: true, file: path.join(store.dir, "creative", "asset-plan.json"), source_project: plan.source_project, sources: plan.sources, method: plan.method, excluded_assets: plan.excluded_assets, decisions: plan.decisions.map(({ ranked, ...decision }) => ({ ...decision, ranked: ranked.slice(0, 5), ranked_total: ranked.length })) };
      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }], ...(!ok ? { isError: true } : {}) };
    } catch (error) {
      return { content: [{ type: "text" as const, text: JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }) }], isError: true };
    }
  });
}
