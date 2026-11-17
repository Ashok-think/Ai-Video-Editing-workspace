/**
 * The Creative Director's planner: turns a brief, measured footage and music,
 * and optionally a reference fingerprint, into a CreativePlan with hooks, a
 * scored shot list and a storyboard. Deterministic: the same inputs always
 * give the same plan, so it can be tested and resumed.
 *
 * What it decides with numbers (not guesses):
 * - Story beats (hook → context → development → payoff → CTA) sized by the
 *   format, shot lengths by pacing or the reference's measured rhythm, cuts
 *   snapped to the music's beats (strong beats at beat changes).
 * - Every shot window is scored with visible parts: relevance (only from the
 *   person's tags or a described shot; unknown otherwise), quality (sharpness,
 *   exposure, contrast), fit for its story beat, hook strength, continuity
 *   with the shot before, energy against the music, and a repetition penalty.
 * - A beam search picks the sequence; on a time limit it keeps the best
 *   complete plan found, else completes greedily.
 *
 * Copy comes from the person's own words (topic, prompt, goal) or from an
 * agent that passes `copy`. The planner does not invent facts.
 */
import { contentHash, nowIso, secondsToTicks, ticksToSeconds, type Beat, type CreativeBrief, type CreativePlan, type HookProposal, type MediaAnalysis, type ReferenceFingerprint, type ScoreParts, type ShotCandidate, type StoryboardShot } from "@layerstage/core";
import { formatSpec, type FormatSpec } from "./formats.ts";

export interface PlanCopy {
  hook?: string;
  /** Lines for the context and development beats, in order. */
  lines?: string[];
  payoff?: string;
  cta?: string;
}

export interface PlanOptions {
  copy?: PlanCopy;
  /** Hook id from a previous plan to use instead of the best-scoring one. */
  hook_id?: string;
  weights?: Partial<ScoreWeights>;
  beam_width?: number;
  time_limit_ms?: number;
  /** Assets that exist in the project, with kinds, for pictures without analysis. */
  images?: string[];
  now?: string;
}

export interface ScoreWeights {
  relevance: number;
  quality: number;
  story: number;
  hook: number;
  continuity: number;
  music: number;
  repetition: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = { relevance: 1.2, quality: 1, story: 1.1, hook: 0.8, continuity: 0.7, music: 0.5, repetition: 2 };

const STOP = new Set("a an the and or but of to in on for with at by from is are was were be been it this that these those your you my our we i as so if not no do does how what why when who can will just into about than then them they".split(" "));
const words = (s: string) => s.toLowerCase().match(/[a-z0-9\u0900-\u097f']+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) ?? [];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Sentences of the person's text, trimmed to something that reads on screen. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 1);
}

/** A line short enough for a video frame: at most `max` words, cut at a natural break when possible. */
export function screenLine(s: string, max = 8): string {
  const w = s.replace(/^[-•*\d.)\s]+/, "").split(/\s+/).filter(Boolean);
  if (w.length <= max) return w.join(" ").replace(/[.;:,]+$/, "");
  const cut = w.slice(0, max);
  const brk = cut.findLastIndex((x, i) => i >= 3 && /[,;:—–-]$/.test(x));
  let out = brk > 0 ? cut.slice(0, brk + 1) : cut;
  // Never end a shortened line on a small word ("…cut themselves to the").
  while (out.length > 3 && TAIL.has(out.at(-1)!.toLowerCase().replace(/[^a-z']/g, ""))) out = out.slice(0, -1);
  return out.join(" ").replace(/[.;:,—–-]+$/, "");
}

/** Words a shortened line may not end on. */
const TAIL = new Set("a an the and or but of to in on for with at by from into than then that this these those your my our their its is are was were be will can if as so very".split(" "));

/** True when screenLine would have to shorten the sentence. */
const tooLong = (s: string, max: number) => s.split(/\s+/).filter(Boolean).length > max;

interface Slot {
  beat: Beat;
  start: number;
  seconds: number;
  /** The first slot of a beat or of a text line: where words go. */
  carriesText: boolean;
}

/** Shot lengths in seconds for a pacing, or from a reference's measured rhythm. */
function rhythm(pacing: CreativeBrief["pacing"], ref?: ReferenceFingerprint): { base: number; first: number; payoff: number; trend: number } {
  const enabled = (id: string) => ref?.features.find((f) => f.id === id)?.enabled ?? false;
  if (ref && enabled("pacing") && ref.measured.shots >= 3) {
    const med = Math.max(0.5, Math.min(6, ref.measured.shot_seconds.median));
    return { base: med, first: enabled("hook") ? Math.max(0.5, Math.min(4, ref.measured.first_shot_seconds)) : med, payoff: Math.max(med, Math.min(5, ref.measured.last_shot_seconds)), trend: Math.max(-0.4, Math.min(0.4, ref.measured.pace_trend)) };
  }
  const base = pacing === "fast" ? 1.15 : pacing === "medium" ? 1.9 : 3.1;
  return { base, first: base * 0.8, payoff: base * 1.8, trend: 0 };
}

/** Story slots for the whole video, cut times snapped to beats when there is music. */
function buildSlots(spec: FormatSpec, seconds: number, pacing: CreativeBrief["pacing"], beats: number[], strong: number[], ref?: ReferenceFingerprint): Slot[] {
  const r = rhythm(pacing, ref);
  const snap = (t: number, tolerance: number, prefer: number[]) => {
    let best = t;
    let bestD = tolerance;
    for (const list of [prefer, beats]) {
      for (const b of list) {
        const d = Math.abs(b - t);
        if (d < bestD) ((best = b), (bestD = d));
      }
      if (best !== t) break;
    }
    return best;
  };
  // Beat boundaries first, on strong beats where possible.
  const bounds = [0];
  let acc = 0;
  for (const part of spec.structure.slice(0, -1)) {
    acc += part.share * seconds;
    bounds.push(snap(acc, Math.min(1, part.share * seconds * 0.25), strong));
  }
  bounds.push(seconds);
  // A call to action needs time to be read before the fade out: at least 2.4 s (or a fifth of a short video).
  if (spec.structure.at(-1)?.beat === "cta" && bounds.length > 2) {
    const want = Math.min(2.4, seconds / 5);
    const i = bounds.length - 2;
    if (seconds - bounds[i]! < want) bounds[i] = Math.max(bounds[i - 1]! + 0.5, snap(seconds - want, 0.3, strong));
  }
  const slots: Slot[] = [];
  spec.structure.forEach((part, bi) => {
    const from = bounds[bi]!;
    const to = bounds[bi + 1]!;
    if (to - from < 0.5) return;
    let t = from;
    let k = 0;
    while (to - t > 0.25) {
      const want = part.beat === "hook" && k === 0 ? r.first : part.beat === "payoff" ? r.payoff : part.beat === "cta" ? Math.max(2, r.base * 1.4) : r.base * (1 + r.trend * (slots.length / 10));
      // A gentle long-short variation so the rhythm is not metronomic.
      const vary = part.beat === "development" ? [1, 0.8, 1.25, 0.9][k % 4]! : 1;
      let end = Math.min(to, t + Math.max(0.5, want * vary));
      if (to - end < Math.max(0.5, want * 0.45)) end = to;
      else end = snap(end, Math.max(0.12, want * 0.35), []);
      if (end - t < 0.5) end = Math.min(to, t + 0.5);
      slots.push({ beat: part.beat, start: t, seconds: end - t, carriesText: k === 0 || (part.beat === "development" && k % 2 === 0) });
      t = end;
      k++;
    }
  });
  return slots;
}

/** Fit of a shot for a story beat, from its measurements. */
function beatFit(beat: Beat, s: ShotCandidate): number {
  const exposure = 1 - Math.min(1, Math.abs(s.brightness - 0.45) * 2);
  switch (beat) {
    case "hook":
      return clamp01(0.4 * s.motion + 0.3 * s.contrast + 0.15 * s.saturation + 0.15 * s.sharpness);
    case "context":
      return clamp01(0.5 * exposure + 0.3 * (1 - s.motion) + 0.2 * s.sharpness);
    case "development":
      return clamp01(0.4 * s.sharpness + 0.3 * exposure + 0.3 * s.motion);
    case "payoff":
      return clamp01(0.35 * s.saturation + 0.35 * s.contrast + 0.3 * exposure);
    case "cta":
      // Calm, darker frames keep a call to action readable.
      return clamp01(0.55 * (1 - s.motion) + 0.45 * (1 - s.brightness));
  }
}

function quality(s: ShotCandidate): number {
  const exposure = 1 - Math.min(1, Math.abs(s.brightness - 0.45) * 2);
  // Frames that flash to black read as gaps when the clip fills the screen.
  return clamp01((0.45 * s.sharpness + 0.35 * exposure + 0.2 * s.contrast) * (1 - (s.dark_share ?? 0)));
}

/** Footage too dark to fill the frame on its own (mostly black or flickering to black). */
export function tooDark(s: ShotCandidate): boolean {
  return s.brightness < 0.06 || (s.dark_share ?? 0) > 0.34;
}

function relevance(s: ShotCandidate, topicWords: Set<string>): { value: number; known: boolean } {
  const text = [...s.tags, s.description ?? ""].join(" ");
  const w = words(text);
  if (!w.length) return { value: 0.5, known: false };
  const hits = w.filter((x) => topicWords.has(x)).length;
  return { value: clamp01(0.35 + hits / Math.max(2, w.length) + (hits ? 0.25 : 0)), known: true };
}

interface Option {
  shot: ShotCandidate;
  source_start: number;
  duration: number;
}

/**
 * Where in a shot a slot of `seconds` can play without crossing a cut or the
 * end of the file: from the window's start, its middle, or ending at its end,
 * so the search can pick moments that do not overlap ones already used.
 */
function placements(shot: ShotCandidate, seconds: number, shotEnd: Map<string, number>, fileEnd: number, image: boolean): Option[] {
  const need = secondsToTicks(seconds);
  if (image) return [{ shot, source_start: 0, duration: need }];
  const limit = Math.min(fileEnd, shotEnd.get(shot.shot_id) ?? shot.end);
  const earliest = shotEnd.get(`${shot.shot_id}#start`) ?? shot.start;
  const starts = new Set<number>();
  if (shot.start + need <= limit) starts.add(shot.start);
  const mid = Math.round((shot.start + shot.end) / 2 - need / 2);
  if (mid >= earliest && mid + need <= limit) starts.add(mid);
  if (limit - need >= earliest) starts.add(Math.min(limit - need, Math.max(earliest, shot.end - need)));
  return [...starts].map((source_start) => ({ shot, source_start, duration: need }));
}

export function planVideo(brief: CreativeBrief, analyses: MediaAnalysis[], ref: ReferenceFingerprint | undefined, options: PlanOptions = {}): CreativePlan {
  const spec = formatSpec(brief.format);
  const weights: ScoreWeights = { ...DEFAULT_WEIGHTS, ...options.weights };
  const notes: string[] = [];
  const refUsed: string[] = [];
  const enabled = (id: string) => (ref?.features.find((f) => f.id === id)?.enabled ?? false) && !(brief.reference_disabled ?? []).includes(id);
  if (ref) for (const f of ref.features) if (enabled(f.id)) refUsed.push(`${f.label}: ${f.value}`);

  const music = analyses.find((a) => a.asset_id === brief.music_asset_id && a.audio) ?? analyses.find((a) => a.kind === "audio" && a.audio);
  const beats = (music?.audio?.beats ?? []).map(ticksToSeconds);
  const strong = (music?.audio?.strong_beats ?? []).map(ticksToSeconds);
  const seconds = brief.duration_seconds;
  const slots = buildSlots(spec, seconds, enabled("pacing") ? "medium" : brief.pacing, beats, strong, ref);
  if (!music) notes.push("No music: cuts follow the pacing instead of a beat grid.");
  else notes.push(`Cuts snapped to ${music.asset_id} at ${music.audio!.bpm} BPM (${strong.length} strong beats).`);

  // ----- candidates and their scores (independent of order)
  const footage = analyses.filter((a) => a.kind === "video" && a.asset_id !== brief.reference_asset_id);
  const shots = footage.flatMap((a) => a.shots);
  const fileEnd = new Map(footage.map((a) => [a.asset_id, a.duration]));
  // A window may run on to the end of its shot (the next cut), not just its own window.
  const shotEnd = new Map<string, number>();
  for (const a of footage) {
    const list = a.shots;
    for (let i = 0; i < list.length; i++) {
      let j = i;
      while (j + 1 < list.length && list[j + 1]!.cut_strength === 0) j++;
      shotEnd.set(list[i]!.shot_id, list[j]!.end);
      let k = i;
      while (k > 0 && list[k]!.cut_strength === 0) k--;
      shotEnd.set(`${list[i]!.shot_id}#start`, list[k]!.start);
    }
  }
  // Dark windows are left out when there is enough other footage; they stay in the candidate list with the reason.
  const usable = shots.filter((s) => !tooDark(s));
  const dropped = shots.length - usable.length;
  const pickable = usable.length >= 4 ? usable : shots;
  if (dropped && pickable === usable) notes.push(`${dropped} shot window(s) left out: mostly black or flickering to black (${[...new Set(shots.filter(tooDark).map((s) => s.asset_id))].join(", ")}).`);
  const images: ShotCandidate[] = (options.images ?? []).map((id) => ({ shot_id: `${id}-still`.slice(0, 80), asset_id: id, start: 0, end: secondsToTicks(3600), brightness: 0.5, contrast: 0.5, sharpness: 0.6, saturation: 0.5, warmth: 0, motion: 0, cut_strength: 0, tags: brief.media.find((m) => m.asset_id === id)?.tags ?? [] }));
  const imageIds = new Set(images.map((i) => i.shot_id));
  const pool = [...pickable, ...images];
  const all = [...shots, ...images];
  const assetCount = new Set(pool.map((s) => s.asset_id)).size;
  const topicWords = new Set(words(`${brief.topic} ${brief.prompt} ${brief.goal}`));
  if (pool.length && !pool.some((s) => s.tags.length || s.description)) notes.push("No clip has tags or a description, so relevance to the topic is unknown (scored 0.5 for every shot). Add tags to clips to steer the choice.");

  const base = new Map<string, { q: number; rel: number; known: boolean; hook: number }>();
  for (const s of all) {
    const rel = relevance(s, topicWords);
    base.set(s.shot_id, { q: quality(s), rel: rel.value, known: rel.known, hook: beatFit("hook", s) });
  }
  const musicEnergy = (t: number) => {
    const env = music?.audio?.envelope;
    if (!env?.length) return 0.5;
    return env[Math.min(env.length - 1, Math.floor(t * 2))] ?? 0.5;
  };

  // ----- copy: the person's words, or an agent's
  const said = sentences(`${brief.prompt}`).filter((s) => !/^https?:/i.test(s));
  const copy = options.copy ?? {};
  const hooks = proposeHooks(brief, said, pool, base, copy.hook);
  const chosenHook = hooks.find((h) => h.hook_id === options.hook_id) ?? hooks[0];
  for (const h of hooks) h.chosen = h === chosenHook;
  const lines = (copy.lines?.length ? copy.lines : said.filter((s) => s !== chosenHook?.text)).map((s) => screenLine(s, spec.text_density >= 0.9 ? 7 : 10)).filter(Boolean);
  // The payoff restates the promise: the topic, unless the hook already said it; then the last line of the prompt.
  const payoffSource = copy.payoff ?? (brief.topic && screenLine(brief.topic, 7) !== chosenHook?.text ? brief.topic : (said.at(-1) ?? lines.at(-1) ?? ""));
  const payoffLine = screenLine(payoffSource, 7);
  // Lines used by the hook or the payoff are not repeated in the development.
  for (let k = lines.length - 1; k >= 0; k--) if (lines[k] === payoffLine || lines[k] === chosenHook?.text) lines.splice(k, 1);
  const ctaLine = screenLine(copy.cta ?? (brief.goal || ""), 6);

  // ----- beam search over the slots
  const width = Math.max(1, Math.min(256, options.beam_width ?? 24));
  const deadline = Date.now() + (options.time_limit_ms ?? 1500);
  interface State {
    score: number;
    picks: (Option | undefined)[];
    parts: (ScoreParts | undefined)[];
    used: Map<string, [number, number][]>;
  }
  let beam: State[] = [{ score: 0, picks: [], parts: [], used: new Map() }];
  let explored = 0;
  let timedOut = false;
  const scoreOption = (st: State, slot: Slot, o: Option, i: number): ScoreParts & { total: number } => {
    const b = base.get(o.shot.shot_id)!;
    const prev = st.picks[i - 1]?.shot;
    const continuity = prev ? clamp01(1 - (Math.abs(prev.brightness - o.shot.brightness) * 1.2 + Math.abs(prev.warmth - o.shot.warmth) * 0.6 + Math.abs(prev.saturation - o.shot.saturation) * 0.5)) : 0.7;
    const ranges = st.used.get(o.shot.asset_id) ?? [];
    const a0 = o.source_start;
    const a1 = o.source_start + o.duration;
    const overlap = imageIds.has(o.shot.shot_id) ? (ranges.length ? 0.3 : 0) : ranges.reduce((m, [x, y]) => Math.max(m, Math.max(0, Math.min(a1, y) - Math.max(a0, x)) / o.duration), 0);
    const sameAsPrev = prev && prev.asset_id === o.shot.asset_id ? 0.35 : 0;
    // Spread the edit over the clips: each use beyond a fair share of the slots costs more.
    const fair = Math.max(1, Math.ceil(slots.length / Math.max(1, assetCount)));
    const over = Math.max(0, ranges.length + 1 - fair);
    const repetition = clamp01(overlap + sameAsPrev + 0.18 * over);
    const musicFit = 1 - Math.abs(o.shot.motion - musicEnergy(slot.start + slot.seconds / 2));
    const story = beatFit(slot.beat, o.shot);
    const hook = slot.beat === "hook" ? b.hook : 0;
    const total =
      (weights.relevance * b.rel + weights.quality * b.q + weights.story * story + weights.hook * hook + weights.continuity * continuity + weights.music * musicFit - weights.repetition * repetition) /
      (weights.relevance + weights.quality + weights.story + (slot.beat === "hook" ? weights.hook : 0) + weights.continuity + weights.music);
    return { relevance: r3(b.rel), quality: r3(b.q), subject: null, story: r3(story), hook: r3(hook), continuity: r3(continuity), music: r3(clamp01(musicFit)), repetition_penalty: r3(repetition), total: clamp01(total) };
  };
  const optionsFor = (slot: Slot) => pool.flatMap((s) => placements(s, slot.seconds, shotEnd, fileEnd.get(s.asset_id) ?? s.end, imageIds.has(s.shot_id)));
  const slotOptions = slots.map(optionsFor);
  const expand = (beamIn: State[], i: number, w: number) => {
    const next: State[] = [];
    for (const st of beamIn) {
      const opts = slotOptions[i]!;
      if (!opts.length) {
        next.push({ ...st, picks: [...st.picks, undefined], parts: [...st.parts, undefined] });
        continue;
      }
      for (const o of opts) {
        explored++;
        const sc = scoreOption(st, slots[i]!, o, i);
        const used = new Map(st.used);
        used.set(o.shot.asset_id, [...(used.get(o.shot.asset_id) ?? []), [o.source_start, o.source_start + o.duration]]);
        const { total, ...parts } = sc;
        next.push({ score: st.score + total, picks: [...st.picks, o], parts: [...st.parts, parts], used });
      }
    }
    next.sort((a, b) => b.score - a.score || a.picks.length - b.picks.length);
    return next.slice(0, w);
  };
  let method: "beam" | "greedy" = "beam";
  let fallback = false;
  for (let i = 0; i < slots.length; i++) {
    if (Date.now() > deadline) {
      timedOut = true;
      // Keep the best partial plan and finish it greedily.
      fallback = true;
      for (let j = i; j < slots.length; j++) beam = expand(beam.slice(0, 1), j, 1);
      break;
    }
    beam = expand(beam, i, width);
  }
  if (width === 1) method = "greedy";
  const best = beam[0]!;

  // ----- storyboard
  const fmtTransitions = spec.transitions;
  const usedEnters = new Set<string>();
  const enterFor = (beat: Beat, i: number) => {
    const list = beat === "cta" ? ["pop", "rise"] : beat === "payoff" ? ["zoom-out", "rise", "pop"] : spec.title_enters;
    const pick = list.find((e) => !usedEnters.has(`${beat}:${e}`)) ?? list[i % list.length]!;
    usedEnters.add(`${beat}:${pick}`);
    return pick;
  };
  let lineIndex = 0;
  const storyboard: StoryboardShot[] = slots.map((slot, i) => {
    const pick = best.picks[i];
    const parts = best.parts[i];
    const prevBeat = slots[i - 1]?.beat;
    const isStrongCut = strong.some((b) => Math.abs(b - slot.start) < 0.09);
    let transition = i === 0 ? "cut" : slot.beat === "payoff" && prevBeat !== "payoff" ? (isStrongCut || !music ? fmtTransitions.payoff : "cut") : slot.beat === "cta" && prevBeat !== "cta" ? fmtTransitions.cta : fmtTransitions.inner[i % fmtTransitions.inner.length]!;
    // Energy transitions only where the music or a story change motivates them.
    if ((transition === "whip" || transition === "zoom") && music && !isStrongCut) transition = "cut";
    if (enabled("transitions") && ref && ref.measured.cuts_per_minute > 40 && transition === "fade") transition = "cut";
    let text: string | undefined;
    let kicker: string | undefined;
    let role: string | undefined;
    if (slot.carriesText && spec.text_density > 0) {
      if (slot.beat === "hook") ((text = chosenHook?.text), (role = "title"));
      else if (slot.beat === "payoff") ((text = payoffLine || undefined), (role = "title"));
      else if (slot.beat === "cta") ((text = ctaLine || undefined), (role = "cta"));
      else if (lineIndex < lines.length && (spec.text_density >= 0.5 || slot.beat === "context")) ((text = lines[lineIndex++]), (role = slot.beat === "context" ? "subtitle" : "title"));
      if (slot.beat === "context" && brief.audience) kicker = screenLine(`For ${brief.audience}`, 5);
    }
    const sfx: StoryboardShot["sfx"] = [];
    if (transition === "whip" || transition === "zoom") sfx.push({ sound: transition === "whip" ? "whoosh-fast" : "whoosh", at: 0, volume: 0.4, why: `the ${transition} cut lands on a strong beat` });
    if (transition === "flash") sfx.push({ sound: "impact", at: 0, volume: 0.5, why: "the payoff reveal" });
    if (slot.beat === "cta" && prevBeat !== "cta" && spec.mood !== "cinematic" && ctaLine) sfx.push({ sound: "pop", at: 0.45, volume: 0.5, why: "the call to action appears" });
    const shot = pick?.shot;
    const reason = shot
      ? `${slot.beat}: ${imageIds.has(shot.shot_id) ? "picture" : `${ticksToSeconds(pick!.source_start).toFixed(1)}–${ticksToSeconds(pick!.source_start + pick!.duration).toFixed(1)} s of ${shot.asset_id}`}; fit ${parts!.story.toFixed(2)}, quality ${parts!.quality.toFixed(2)}, continuity ${parts!.continuity.toFixed(2)}${parts!.repetition_penalty > 0 ? `, repeat −${parts!.repetition_penalty.toFixed(2)}` : ""}${base.get(shot.shot_id)!.known ? `, relevance ${parts!.relevance.toFixed(2)}` : ""}`
      : `${slot.beat}: no footage fits ${slot.seconds.toFixed(1)} s, so type on a colour background`;
    return {
      index: i,
      beat: slot.beat,
      ...(shot ? { shot_id: shot.shot_id, asset_id: shot.asset_id, ...(shot.thumb ? { thumb: shot.thumb } : {}) } : {}),
      source_start: pick?.source_start ?? 0,
      duration: secondsToTicks(slot.seconds),
      ...(text ? { text } : {}),
      ...(kicker ? { kicker } : {}),
      ...(role ? { role } : {}),
      ...(text ? { enter: enterFor(slot.beat, i) } : {}),
      ...(role === "cta" ? { loop: "pulse" } : {}),
      move: shot && !imageIds.has(shot.shot_id) && shot.motion > 0.6 ? "none" : slot.beat === "payoff" ? "pull-out" : i % 3 === 2 ? "drift" : "push-in",
      transition,
      sfx,
      ...(parts ? { score: r3(best.parts[i] ? (scoreOption({ ...best, picks: best.picks.slice(0, i) }, slot, pick!, i).total) : 0) } : {}),
      reason,
    };
  });
  const textCount = storyboard.filter((s) => s.text).length;
  if (!lines.length && spec.text_density > 0.5) notes.push("The prompt has few lines of copy, so most shots carry no words. Write a few sentences (or let an agent write them) for more text.");
  if (!pool.length) notes.push("No footage was supplied: scenes are typography on colour.");

  // Look: the reference's measured grade when enabled, else the format's.
  let look = spec.look;
  if (ref && enabled("color")) {
    const m = ref.measured;
    look = m.saturation < 0.12 ? "noir" : m.warmth > 0.12 ? (m.contrast > 0.55 ? "golden-hour" : "warm-film") : m.warmth < -0.08 ? "cool-blue" : m.contrast > 0.6 ? "dramatic" : m.brightness < 0.3 ? "moody" : "cinematic";
  }
  const letterbox = spec.letterbox || (Boolean(ref) && enabled("letterbox"));

  return {
    schema_version: 1,
    brief_hash: contentHash(brief),
    format: brief.format,
    structure: [...new Set(slots.map((s) => s.beat))],
    hooks,
    weights: { ...weights },
    candidates: all.slice(0, 2000).map((s) => {
      const b = base.get(s.shot_id)!;
      const parts: ScoreParts = { relevance: r3(b.rel), quality: r3(b.q), subject: null, story: r3(Math.max(...(["hook", "context", "development", "payoff", "cta"] as Beat[]).map((x) => beatFit(x, s)))), hook: r3(b.hook), continuity: 0.7, music: 0.5, repetition_penalty: 0 };
      const reason = tooDark(s) && pickable === usable ? `left out: ${s.brightness < 0.06 ? "too dark" : `${Math.round((s.dark_share ?? 0) * 100)}% of frames near black`}` : b.known ? "tags or description matched against the topic" : "measured only; no tags, relevance unknown";
      return { shot_id: s.shot_id, asset_id: s.asset_id, total: r3(clamp01((b.rel + b.q + parts.story + b.hook) / 4)), parts, reason };
    }),
    storyboard,
    search: { method, beam_width: width, explored, timed_out: timedOut, fallback_used: fallback },
    ...(music ? { music_asset_id: music.asset_id } : {}),
    look,
    letterbox,
    seconds,
    reference_used: refUsed,
    notes: [...notes, `${storyboard.length} shots, ${textCount} with words.`],
    approved: false,
    created_at: options.now ?? nowIso(),
  };
}

/**
 * Opening options from the person's words and the strongest visual shots.
 * Scores are heuristics of fit (relevance, clarity, available footage and
 * how strong the opening frames are), not a prediction of views.
 */
export function proposeHooks(brief: CreativeBrief, said: string[], pool: ShotCandidate[], base: Map<string, { q: number; hook: number }>, agentHook?: string): HookProposal[] {
  const topicWords = new Set(words(`${brief.topic} ${brief.prompt}`));
  const bestShot = [...pool].sort((a, b) => (base.get(b.shot_id)?.hook ?? 0) - (base.get(a.shot_id)?.hook ?? 0))[0];
  const visual = bestShot ? (base.get(bestShot.shot_id)?.hook ?? 0) : 0;
  const footage = pool.length ? clamp01(0.4 + pool.length / 20) : 0;
  const raw: { kind: HookProposal["kind"]; text: string }[] = [];
  if (agentHook) raw.push({ kind: "bold_claim", text: screenLine(agentHook, 9) });
  // A hook is a whole sentence of at most 10 words; a longer one is not cut down into a fragment.
  const whole = (s: string | undefined) => (s && !tooLong(s, 10) ? screenLine(s, 10) : undefined);
  const q = whole(said.find((s) => s.endsWith("?")));
  if (q) raw.push({ kind: "question", text: q });
  const num = whole(said.find((s) => /\d/.test(s)));
  if (num) raw.push({ kind: "number", text: num });
  const problemLine = said.find((s) => /\b(stop|tired|hard|problem|struggl|wrong|mistake|never|without|instead|but)\b/i.test(s));
  const problem = whole(problemLine);
  if (problem) raw.push({ kind: /\b(but|instead)\b/i.test(problem) ? "contrast" : "problem_payoff", text: problem });
  if (brief.topic) raw.push({ kind: "bold_claim", text: screenLine(brief.topic, 7) });
  const first = whole(said[0]);
  if (first) raw.push({ kind: "bold_claim", text: first });
  // A visual reveal opens on the strongest shot with only the topic, never a cut-off sentence.
  if (bestShot && brief.topic && brief.topic.split(/\s+/).length <= 7) raw.push({ kind: "visual_reveal", text: screenLine(brief.topic, 7) });
  const seen = new Set<string>();
  const out: HookProposal[] = [];
  for (const h of raw) {
    // One proposal per wording: the first kind found for it (agent, question, number, ... in that order).
    const key = h.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!h.text || seen.has(key)) continue;
    seen.add(key);
    const w = words(h.text);
    const relevance = w.length ? clamp01(w.filter((x) => topicWords.has(x)).length / w.length + 0.2) : 0;
    const n = h.text.split(/\s+/).length;
    const clarity = clamp01(n <= 6 ? 1 : 1 - (n - 6) * 0.12);
    const visual_strength = h.kind === "visual_reveal" ? visual : visual * 0.7;
    const total = clamp01(0.35 * relevance + 0.25 * clarity + 0.2 * footage + 0.2 * visual_strength);
    out.push({ hook_id: `hook-${out.length + 1}`, kind: h.kind, text: h.text, ...(bestShot ? { shot_id: bestShot.shot_id } : {}), scores: { relevance: r3(relevance), clarity: r3(clarity), footage: r3(footage), visual_strength: r3(visual_strength), total: r3(total) }, chosen: false });
  }
  // An agent's own hook stays first; the rest by score.
  const agent = agentHook ? out.splice(0, 1) : [];
  out.sort((a, b) => b.scores.total - a.scores.total);
  return [...agent, ...out].slice(0, 6);
}
