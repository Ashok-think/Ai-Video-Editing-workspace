import type { SpeechEvent, SpeechEventKind } from "./semantic.ts";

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

// ------------------------------------------------------------------ multi-clock subshots

/**
 * Splits each shot into subshots on three clocks: the speech (mentions,
 * numbers, phrase starts, pauses), the music (beats, downbeats) and the
 * picture (the shots themselves). Times are seconds on the composition's
 * timeline, quantized to frames.
 *
 * 1. Mentions and numbers inside a shot become cut points, strongest first,
 *    when every piece stays at least minShot long.
 * 2. Any piece still longer than the shot's maxHold (by its energy) is split
 *    greedily: the best speech or beat point within reach, speech preferred,
 *    later points slightly preferred so holds stay long; when there is none,
 *    an even split on the picture clock.
 * 3. A speech point within beatSnap of a beat is cut on the beat.
 *
 * Deterministic: the same input gives the same plan.
 */

export type ShotEnergy = "low" | "mid" | "high";

export interface ShotSpan {
  id: string;
  start: number;
  end: number;
  /** Sets the longest hold (default mid). */
  energy?: ShotEnergy;
}

/** Beats in seconds on the composition's timeline; the same shape as beatClock() in sound-design.ts. */
export interface MusicClock {
  bpm?: number;
  beats: number[];
  downbeats?: number[];
}

export type SubshotKind = "establish" | "cut-in" | "punch-in" | "reframe" | "insert" | "text-hit" | "hold";

export interface Subshot {
  /** ShotSpan id. */
  shot: string;
  /** Index within the shot. */
  i: number;
  start: number;
  end: number;
  kind: SubshotKind;
  /** Why it starts here, in words. */
  reason: string;
  anchor: { clock: "speech" | "music" | "visual"; t: number; ref?: string };
}

/** One per subshot boundary, in the shape planSoundDesign takes. */
export interface SubshotVisualEvent {
  t: number;
  kind: "cut" | "hit" | "whoosh" | "tick";
  ref: string;
  strength: number;
}

export interface SubshotPlanOptions {
  fps?: number;
  /** Shortest subshot, seconds (default 0.4). */
  minShot?: number;
  /** Longest subshot by shot energy, seconds (default low 3.2, mid 2.2, high 1.4). */
  maxHold?: Partial<Record<ShotEnergy, number>>;
  /** A speech point this close to a beat is cut on the beat, seconds (default 0.12). */
  beatSnap?: number;
}

export interface SubshotPlan {
  subshots: Subshot[];
  visualEvents: SubshotVisualEvent[];
  stats: {
    cuts_per_minute: number;
    median_shot: number;
    max_hold: number;
    /** "<shot>#<i>" of subshots longer than their shot's maxHold (only when no legal split exists). */
    holds_over_limit: string[];
  };
}

export const DEFAULT_MAX_HOLD: Readonly<Record<ShotEnergy, number>> = { low: 3.2, mid: 2.2, high: 1.4 };
/** How much each kind of speech point is worth as a cut point. A downbeat is 0.45 and a beat 0.3, below every speech point. */
const SPEECH_SCORE: Record<SpeechEventKind, number> = { mention: 1, number: 0.95, "phrase-start": 0.7, pause: 0.45, "sentence-end": 0.35 };
const SPEECH_RANK: Record<SpeechEventKind, number> = { mention: 0, number: 1, "phrase-start": 2, pause: 3, "sentence-end": 4 };

interface CutPoint {
  frame: number;
  score: number;
  /** Mentions and numbers: cut even when the hold is not too long. */
  required: boolean;
  clock: "speech" | "music" | "visual";
  t: number;
  ref?: string;
  event?: SpeechEvent;
  downbeat?: boolean;
  /** The beat a speech point was moved to. */
  beat?: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const sec2 = (v: number) => v.toFixed(2);
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** Splits shots into subshots on the speech, music and picture clocks. */
export function planSubshots(shots: readonly ShotSpan[], events: readonly SpeechEvent[], music?: MusicClock | null, opts: SubshotPlanOptions = {}): SubshotPlan {
  const fps = opts.fps !== undefined && opts.fps > 0 ? opts.fps : 30;
  const minShot = Math.max(1 / fps, opts.minShot ?? 0.4);
  const minF = Math.max(1, Math.round(minShot * fps));
  const maxHold: Record<ShotEnergy, number> = { ...DEFAULT_MAX_HOLD, ...opts.maxHold };
  const beatSnap = Math.max(0, opts.beatSnap ?? 0.12);
  const frame = (t: number) => Math.round(t * fps);
  const sec = (f: number) => Math.round((f / fps) * 10000) / 10000;

  const ms = (t: number) => Math.round(t * 1000);
  const downbeats = new Set((music?.downbeats ?? []).filter(Number.isFinite).map(ms));
  const beats = [...new Set([...(music?.beats ?? []), ...(music?.downbeats ?? [])].filter((t) => Number.isFinite(t) && t >= 0).map(round3))].sort((a, b) => a - b);
  const nearestBeat = (t: number): number | undefined => {
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid]! < t) lo = mid + 1;
      else hi = mid;
    }
    const near = [beats[lo - 1], beats[lo]].filter((b): b is number => b !== undefined).sort((a, b) => Math.abs(a - t) - Math.abs(b - t) || a - b)[0];
    return near !== undefined && Math.abs(near - t) <= beatSnap + 1e-9 ? near : undefined;
  };

  // Every possible cut point, the best one per frame.
  const points: CutPoint[] = [];
  const sorted = events.filter((e) => Number.isFinite(e.t) && e.t >= 0).sort((a, b) => a.t - b.t || SPEECH_RANK[a.kind] - SPEECH_RANK[b.kind] || (a.ref ?? "").localeCompare(b.ref ?? "") || b.strength - a.strength);
  for (const e of sorted) {
    const beat = nearestBeat(e.t);
    points.push({ frame: frame(beat ?? e.t), score: SPEECH_SCORE[e.kind] + 0.3 * clamp01(e.strength), required: e.kind === "mention" || e.kind === "number", clock: "speech", t: e.t, ...(e.ref ? { ref: e.ref } : {}), event: e, ...(beat !== undefined ? { beat } : {}) });
  }
  for (const b of beats) {
    const down = downbeats.has(ms(b));
    points.push({ frame: frame(b), score: down ? 0.45 : 0.3, required: false, clock: "music", t: b, ref: down ? "downbeat" : "beat", downbeat: down });
  }
  const best = new Map<number, CutPoint>();
  for (const p of points) {
    const have = best.get(p.frame);
    if (!have || p.score > have.score) best.set(p.frame, p);
  }
  const candidates = [...best.values()].sort((a, b) => a.frame - b.frame);

  const spans = shots.filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end)).sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  const subshots: Subshot[] = [];
  const visualEvents: SubshotVisualEvent[] = [];
  const holds: string[] = [];
  const firstF = spans.length ? frame(spans[0]!.start) : 0;
  let lastF = -Infinity;
  let beatTurn = 0;
  let mentionTurn = 0;

  for (const shot of spans) {
    const s0 = Math.max(frame(shot.start), lastF);
    const s1 = frame(shot.end);
    if (s1 <= s0) continue;
    lastF = s1;
    const limit = maxHold[shot.energy ?? "mid"];
    const limitF = Math.max(minF, Math.round(limit * fps));
    const inside = candidates.filter((c) => c.frame - s0 >= minF && s1 - c.frame >= minF);

    // 1. Mentions and numbers, strongest first.
    const cuts: CutPoint[] = [];
    for (const c of inside.filter((p) => p.required).sort((a, b) => b.score - a.score || a.frame - b.frame)) {
      if (cuts.every((k) => Math.abs(k.frame - c.frame) >= minF)) cuts.push(c);
    }
    cuts.sort((a, b) => a.frame - b.frame);

    // 2. Pieces longer than the hold limit: best point in reach, else an even split.
    const edges = [s0, ...cuts.map((c) => c.frame), s1];
    for (let k = 0; k + 1 < edges.length; k++) {
      let cursor = edges[k]!;
      const end = edges[k + 1]!;
      while (end - cursor > limitF) {
        const lo = cursor + minF;
        const hi = Math.min(cursor + limitF, end - minF);
        if (hi < lo) break;
        let pick: CutPoint | undefined;
        let pickScore = -Infinity;
        for (const c of inside) {
          if (c.frame < lo || c.frame > hi) continue;
          const score = c.score + 0.15 * ((c.frame - cursor) / limitF);
          if (score > pickScore + 1e-9) {
            pick = c;
            pickScore = score;
          }
        }
        if (!pick) {
          const pieces = Math.ceil((end - cursor) / limitF);
          const f = Math.min(hi, Math.max(lo, cursor + Math.round((end - cursor) / pieces)));
          pick = { frame: f, score: 0, required: false, clock: "visual", t: sec(f), ref: shot.id };
        }
        cuts.push(pick);
        cursor = pick.frame;
      }
    }
    cuts.sort((a, b) => a.frame - b.frame);

    const bounds = [s0, ...cuts.map((c) => c.frame), s1];
    for (let k = 0; k + 1 < bounds.length; k++) {
      const a = bounds[k]!;
      const b = bounds[k + 1]!;
      const long = b - a > limitF;
      const id = `${shot.id}#${k}`;
      if (long) holds.push(id);
      const longNote = long ? `; holds ${sec2((b - a) / fps)} s, over the ${limit} s limit, because no cut leaves both parts at least ${minShot} s` : "";
      const p = k === 0 ? undefined : cuts[k - 1]!;
      let kind: SubshotKind;
      let reason: string;
      let anchor: Subshot["anchor"];
      let event: SubshotVisualEvent | undefined;
      if (!p) {
        kind = long ? "hold" : "establish";
        reason = `${kind === "hold" ? "hold" : "establish"} ${shot.id} at ${sec2(sec(a))} s${longNote}`;
        anchor = { clock: "visual", t: sec(a), ref: shot.id };
        if (a !== firstF) event = { t: sec(a), kind: "cut", ref: shot.id, strength: 0.7 };
      } else if (p.clock === "speech") {
        const e = p.event!;
        const ref = e.ref ?? e.kind;
        const at = `at ${sec2(e.t)} s${p.beat !== undefined && Math.abs(p.beat - e.t) >= 0.0005 ? ` (cut on the beat at ${sec2(p.beat)} s)` : ""}`;
        const strength = clamp01(e.strength);
        if (e.kind === "number") {
          kind = "text-hit";
          reason = `text-hit on '${ref}' ${at}`;
          event = { t: sec(a), kind: "hit", ref, strength: Math.max(0.6, strength) };
        } else if (e.kind === "mention") {
          const mk = e.mention?.kind;
          kind = mk === "action" ? "cut-in" : mk === "entity" || mk === "concept" ? "insert" : mentionTurn++ % 2 === 0 ? "insert" : "cut-in";
          reason = `${kind} on '${ref}' ${at}`;
          event = { t: sec(a), kind: kind === "insert" ? "whoosh" : "cut", ref, strength };
        } else if (e.kind === "phrase-start") {
          kind = "cut-in";
          reason = `cut-in on the phrase '${ref}' ${at}`;
          event = { t: sec(a), kind: "cut", ref, strength };
        } else {
          kind = "reframe";
          reason = e.kind === "pause" ? `reframe in the ${ref} ${at}` : `reframe after '${ref}' ${at}`;
          event = { t: sec(a), kind: "cut", ref, strength: Math.min(0.5, strength) };
        }
        anchor = { clock: "speech", t: e.t, ...(e.ref ? { ref: e.ref } : {}) };
        reason += longNote;
      } else if (p.clock === "music") {
        kind = beatTurn++ % 2 === 0 ? "punch-in" : "reframe";
        reason = `${kind} on the ${p.ref} at ${sec2(p.t)} s${longNote}`;
        anchor = { clock: "music", t: p.t, ref: p.ref ?? "beat" };
        event = { t: sec(a), kind: p.downbeat ? "cut" : "tick", ref: `${p.ref} ${sec2(p.t)} s`, strength: p.downbeat ? 0.55 : 0.35 };
      } else {
        kind = "reframe";
        reason = `reframe at ${sec2(sec(a))} s: no word or beat in reach, so ${shot.id} is split evenly to stay under the ${limit} s hold${longNote}`;
        anchor = { clock: "visual", t: sec(a), ref: shot.id };
        event = { t: sec(a), kind: "cut", ref: shot.id, strength: 0.3 };
      }
      subshots.push({ shot: shot.id, i: k, start: sec(a), end: sec(b), kind, reason, anchor });
      if (event) visualEvents.push({ ...event, strength: Math.round(event.strength * 100) / 100 });
    }
  }

  const lengths = subshots.map((s) => s.end - s.start).sort((a, b) => a - b);
  const seconds = spans.length && Number.isFinite(lastF) ? (lastF - firstF) / fps : 0;
  const median = lengths.length ? (lengths.length % 2 ? lengths[(lengths.length - 1) / 2]! : (lengths[lengths.length / 2 - 1]! + lengths[lengths.length / 2]!) / 2) : 0;
  return {
    subshots,
    visualEvents,
    stats: {
      cuts_per_minute: seconds > 0 ? Math.round((visualEvents.length / seconds) * 60 * 10) / 10 : 0,
      median_shot: round3(median),
      max_hold: round3(lengths.at(-1) ?? 0),
      holds_over_limit: holds,
    },
  };
}
