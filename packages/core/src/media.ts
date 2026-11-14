/**
 * Audio timeline of a video composition: every audible clip (audio nodes and
 * the sound of video nodes) with its placement, trim, gain and fades, in
 * ticks. The exporter mixes from this and the editor plays from it, so both
 * hear the same thing.
 */
import { findComposition } from "./query.ts";
import type { Project } from "./schema.ts";

export interface AudioClip {
  node_id: string;
  asset_id: string;
  kind: "audio" | "video";
  /** Start on the composition timeline. */
  start: number;
  duration: number;
  /** Offset into the source file. */
  source_start: number;
  volume: number;
  fade_in: number;
  fade_out: number;
}

export function audioClips(project: Project, compositionId: string): AudioClip[] {
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") return [];
  const clips: AudioClip[] = [];
  for (const node of comp.nodes) {
    if ((node.type !== "audio" && node.type !== "video") || node.hidden || node.volume <= 0) continue;
    const asset = project.assets[node.asset_id];
    if (!asset) continue;
    if (node.type === "video" && asset.has_audio === false) continue;
    const start = node.timing?.start ?? 0;
    const placed = node.timing?.duration ?? comp.duration;
    // Never play past the end of the source file.
    const available = asset.duration !== undefined ? asset.duration - node.source_start : placed;
    const duration = Math.min(placed, available, comp.duration - start);
    if (duration <= 0) continue;
    clips.push({
      node_id: node.node_id,
      asset_id: node.asset_id,
      kind: node.type,
      start,
      duration,
      source_start: node.source_start,
      volume: node.volume,
      fade_in: node.type === "audio" ? Math.min(node.fade_in, duration) : 0,
      fade_out: node.type === "audio" ? Math.min(node.fade_out, duration) : 0,
    });
  }
  return clips;
}

/** Gain of a clip at a time relative to its start (fades are linear). */
export function clipGain(clip: AudioClip, local: number): number {
  if (local < 0 || local >= clip.duration) return 0;
  let g = clip.volume;
  if (clip.fade_in > 0 && local < clip.fade_in) g *= local / clip.fade_in;
  if (clip.fade_out > 0 && local > clip.duration - clip.fade_out) g *= (clip.duration - local) / clip.fade_out;
  return g;
}
