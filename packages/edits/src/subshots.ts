export interface EditorialInsert {
  id: string;
  startFrame: number;
  endFrame: number;
  /** Relevant illustration, detail, alternate framing or animation. */
  composition: string;
  relevance: number;
  /** For footage, the available frames remaining at its proposed source in-point. */
  availableFrames?: number;
}

/**
 * Optional visual events on an existing picture edit. All clocks use frame
 * indices here. Narration and audio stay on their original tracks.
 */
export function chooseSubshots<T extends EditorialInsert>(
  candidates: readonly T[],
  pictureCuts: readonly number[],
  totalFrames: number,
  fps: number,
  reference: { cuts_per_minute: number; shot_seconds: readonly number[] },
): T[] {
  if (totalFrames < 2 || fps <= 0) return [];
  const cuts = [...new Set([0, totalFrames, ...pictureCuts.filter((frame) => frame > 0 && frame < totalFrames)])].sort((a, b) => a - b);
  const lengths = reference.shot_seconds.filter((seconds) => Number.isFinite(seconds) && seconds > 0).sort((a, b) => a - b);
  const ideal = (lengths[Math.floor(lengths.length / 2)] ?? 1.5) * fps;
  const minFrames = Math.max(2, Math.round(fps * 0.32));
  const rawBudget = Math.round(reference.cuts_per_minute * totalFrames / fps / 60) - (cuts.length - 2);
  const budget = Math.min(24, Math.max(0, Number.isFinite(rawBudget) ? rawBudget : 0));
  const possible = candidates.flatMap((shot) => {
    const length = shot.endFrame - shot.startFrame;
    const start = cuts.findLast((frame) => frame <= shot.startFrame);
    const end = cuts.find((frame) => frame >= shot.endFrame);
    if (!Number.isInteger(shot.startFrame) || !Number.isInteger(shot.endFrame) || !Number.isFinite(shot.relevance) ||
        length < minFrames || (shot.availableFrames !== undefined && length > shot.availableFrames) || start === undefined || end === undefined ||
        cuts.some((frame) => frame > shot.startFrame && frame < shot.endFrame)) return [];
    const before = shot.startFrame - start;
    const after = end - shot.endFrame;
    if ((before > 0 && before < minFrames) || (after > 0 && after < minFrames)) return [];
    const cost = Number(before > 0) + Number(after > 0);
    const score = shot.relevance * 2 + Math.min(2, (end - start) / ideal) - Math.abs(length - ideal) / ideal;
    return cost && score > 0 ? [{ shot, cost, score }] : [];
  }).sort((a, b) => a.shot.endFrame - b.shot.endFrame || a.shot.startFrame - b.shot.startFrame || a.shot.id.localeCompare(b.shot.id)).slice(0, 256);

  // Weighted interval scheduling with a cut budget. The small fixed limits
  // keep the search deterministic and return the best feasible set.
  const empty: { score: number; shots: T[] } = { score: 0, shots: [] };
  const rows = [Array.from({ length: budget + 1 }, () => empty)];
  for (const [index, entry] of possible.entries()) {
    const prev = possible.findLastIndex((candidate, i) => i < index && candidate.shot.endFrame <= entry.shot.startFrame &&
      (candidate.shot.endFrame === entry.shot.startFrame || entry.shot.startFrame - candidate.shot.endFrame >= minFrames));
    const row = rows[index]!.slice();
    for (let remaining = entry.cost; remaining <= budget; remaining++) {
      const base = rows[prev + 1]![remaining - entry.cost]!;
      if (base.shots.at(-1)?.composition === entry.shot.composition) continue;
      const score = base.score + entry.score;
      if (score > row[remaining]!.score) row[remaining] = { score, shots: [...base.shots, entry.shot] };
    }
    rows.push(row);
  }
  return rows.at(-1)![budget]!.shots;
}
