/** Conservative, undoable gain of a newly imported Studio mix. No source rewriting or compression. */
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { findComposition, type Patch, type PatchOp, type PatchResult, type Project } from "@layerstage/core";
import { audioReview, type AudioReview } from "./pro.ts";
import { sceneBindings } from "./production.ts";
import { resolveInside } from "./paths.ts";
import { writeAtomic, type ProjectStore } from "./store.ts";

export interface ReelMasteringPlan {
  composition_id: string;
  base_revision: number;
  target_lufs: number;
  true_peak_ceiling_dbfs: number;
  safety_margin_db: number;
  gain: number;
  gain_db: number;
  predicted_lufs?: number;
  predicted_true_peak_dbfs?: number;
  tracks: { node_id: string; before: number; after: number }[];
  ops: PatchOp[];
  limitations: string[];
}

export function planReelMastering(project: Project, compositionId: string, review: AudioReview, ownedAudioIds: readonly string[], opts: { target_lufs?: number; true_peak_ceiling_dbfs?: number; safety_margin_db?: number } = {}): ReelMasteringPlan {
  const target = opts.target_lufs ?? -14, ceiling = opts.true_peak_ceiling_dbfs ?? -1.2, margin = opts.safety_margin_db ?? 0.2;
  if (![target, ceiling, margin].every(Number.isFinite) || target < -24 || target > -9 || ceiling > -0.5 || margin < 0 || margin > 3) throw new Error("Invalid mastering loudness or headroom limits.");
  const plan: ReelMasteringPlan = { composition_id: compositionId, base_revision: project.revision, target_lufs: target, true_peak_ceiling_dbfs: ceiling, safety_margin_db: margin, gain: 1, gain_db: 0, tracks: [], ops: [], limitations: [] };
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") { plan.limitations.push("The imported video composition is unavailable; no mastering was applied."); return plan; }
  const audio = comp.nodes.filter((n) => n.type === "audio");
  const owned = new Set(ownedAudioIds);
  if (!audio.length || audio.some((n) => !owned.has(n.node_id))) { plan.limitations.push("Ownership of every native audio clip could not be proved for this production; manual mastering is required."); return plan; }
  if (comp.nodes.some((n) => n.type === "video" && !n.hidden && n.volume > 0)) { plan.limitations.push("The mix includes audible video outside the native audio group; no partial-group gain was applied."); return plan; }
  if (review.composition_id !== compositionId || !Number.isFinite(review.integrated_lufs) || !Number.isFinite(review.true_peak_dbfs) || !Number.isFinite(review.clipped_samples) || review.clipped_samples !== 0) { plan.limitations.push("Valid loudness, true-peak and unclipped-mix evidence is required; no gain was guessed."); return plan; }
  const loudness = review.integrated_lufs!, peak = review.true_peak_dbfs!;
  if (loudness < -70 || !audio.some((n) => !n.hidden && n.volume > 0)) { plan.limitations.push("The mix is silent or too quiet for a reliable mastering measurement; no boost was applied."); return plan; }
  if (loudness >= target - 0.05 || peak >= ceiling - margin) { plan.limitations.push("The mix already reaches the loudness target or has no safe true-peak headroom; no boost was applied."); return plan; }
  const maximumVolume = Math.max(...audio.map((n) => n.volume));
  if (!Number.isFinite(maximumVolume) || maximumVolume <= 0 || maximumVolume > 2) { plan.limitations.push("Native audio volumes are invalid for a common gain; no boost was applied."); return plan; }
  const desiredDb = target - loudness, peakDb = ceiling - margin - peak, volumeDb = 20 * Math.log10(2 / maximumVolume);
  const gainDb = Math.max(0, Math.min(desiredDb, peakDb, volumeDb));
  const gain = Math.floor(10 ** (gainDb / 20) * 1_000_000) / 1_000_000;
  if (peakDb < desiredDb) plan.limitations.push("True-peak headroom limits the gain before the requested loudness target; no limiter or compression was applied.");
  if (volumeDb < Math.min(desiredDb, peakDb)) plan.limitations.push("The editable native-volume ceiling of 2 limits the common gain.");
  if (gain <= 1.000001) return plan;
  plan.gain = gain; plan.gain_db = 20 * Math.log10(gain);
  plan.predicted_lufs = loudness + plan.gain_db; plan.predicted_true_peak_dbfs = peak + plan.gain_db;
  plan.tracks = audio.map((n) => ({ node_id: n.node_id, before: n.volume, after: Math.min(2, n.volume * gain) }));
  plan.ops = plan.tracks.filter((n) => n.before !== n.after).map((n) => ({ op: "update_node", node_id: n.node_id, set: { volume: n.after } }));
  return plan;
}

/** Applies the measured revision as-is: a concurrent edit is a conflict, never a silent retry. */
export async function applyReelMastering(store: ProjectStore, plan: ReelMasteringPlan, actor = "studio-mastering"): Promise<PatchResult | undefined> {
  if (!plan.ops.length) return undefined;
  const comp = findComposition(store.project, plan.composition_id);
  const ids = new Set(comp?.nodes.filter((n) => n.type === "audio").map((n) => n.node_id));
  if (!comp || plan.ops.some((op) => op.op !== "update_node" || !ids.has(op.node_id) || !op.set || Object.keys(op.set).some((key) => key !== "volume") || op.unset)) throw new Error("Mastering patch escaped its native audio composition scope.");
  return store.apply({ base_revision: plan.base_revision, actor, message: `Measured common audio gain +${plan.gain_db.toFixed(2)} dB for ${plan.composition_id}`, ops: plan.ops });
}

export interface ReelMasteringRecord {
  format: "layerstage.audio-mastering";
  version: 1;
  production_id: string;
  composition_id: string;
  before_revision: number;
  before: AudioReview;
  plan: ReelMasteringPlan;
  applied: boolean;
  patch?: { revision: number; inverse: Patch };
  after?: AudioReview;
  after_revision?: number;
  verification_error?: string;
  verified: boolean;
  limitations: string[];
  evidence_file: string;
}

export async function masterReelAudio(store: ProjectStore, compositionId: string, opts: { production_id: string; actor?: string; ffmpegPath?: string; measure?: typeof audioReview }): Promise<ReelMasteringRecord> {
  const measure = opts.measure ?? audioReview;
  const project = await store.reload();
  const binding = (await sceneBindings(store.dir)).find((b) => b.production.production_id === opts.production_id && b.production.composition_id === compositionId)?.production;
  const before = await measure(store, compositionId, opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {});
  const owned = binding?.nodes && typeof binding.nodes === "object" ? Object.values(binding.nodes).filter((id) => typeof id === "string" && findComposition(project, compositionId)?.nodes.some((n) => n.node_id === id && n.type === "audio")) : [];
  const plan = planReelMastering(project, compositionId, before, owned);
  const evidence = await resolveInside(store.dir, "creative/audio-mastering.json");
  const record: ReelMasteringRecord = { format: "layerstage.audio-mastering", version: 1, production_id: opts.production_id, composition_id: compositionId, before_revision: project.revision, before, plan, applied: false, verified: false, limitations: [...plan.limitations], evidence_file: evidence };
  const result = await applyReelMastering(store, plan, opts.actor);
  if (result?.ok) {
    record.applied = true; record.patch = { revision: result.revision, inverse: result.inverse };
    try {
      record.after = await measure(store, compositionId, opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {});
      record.after_revision = result.revision;
      if ((await store.reload()).revision !== result.revision) record.verification_error = "The project changed during post-mastering measurement; the evidence must be measured again.";
    } catch (error) { record.verification_error = `Post-mastering measurement failed: ${(error as Error).message}`; }
  } else if (result) record.limitations.push(`No mastering applied: revision-checked patch failed (${result.reason}). The original mix was preserved.`);
  else { record.after = before; record.after_revision = project.revision; }
  if ((await store.reload()).revision !== record.after_revision && !record.verification_error) record.verification_error = "The project changed during audio measurement; this evidence cannot verify the current mix.";
  const final = record.after;
  record.verified = !record.verification_error && Boolean(final && final.composition_id === compositionId && Number.isFinite(final.integrated_lufs) && Number.isFinite(final.true_peak_dbfs) && final.integrated_lufs! >= -16 && final.integrated_lufs! <= -12 && final.true_peak_dbfs! <= plan.true_peak_ceiling_dbfs && final.clipped_samples === 0);
  if (!record.verified) record.limitations.push("The final mix has not passed the measured loudness/true-peak/clipping bar; inspect the actual after measurement.");
  await mkdir(path.dirname(evidence), { recursive: true });
  await writeAtomic(evidence, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}
