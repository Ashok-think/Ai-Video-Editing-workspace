/**
 * Event-synced sound design: which sound effect goes where, so that its hit
 * lands exactly on something that happens in the picture or the words.
 *
 * Every sound carries its measured impact, the time from the start of its
 * file to the moment that is heard as the hit (the loudest 10 ms; for a
 * riser, the peak near its end). A placement starts at anchor - impact, so
 * the impact, not the start of the file, falls on the event. A whoosh peaks
 * on the cut, a riser peaks on the drop.
 *
 * Pure: no I/O. The engine measures and indexes the files (sound-library.ts),
 * the MCP server exposes the plan.
 */
import type { BeatAnalysis } from "./beats.ts";

export type SoundCategory = "hit" | "whoosh" | "riser" | "click" | "tick" | "shutter" | "glitch" | "pop" | "tonal" | "ambience" | "music" | "other";
export const SOUND_CATEGORIES: readonly SoundCategory[] = ["hit", "whoosh", "riser", "click", "tick", "shutter", "glitch", "pop", "tonal", "ambience", "music", "other"];

export type SoundSource = "user-library" | "project" | "earshot" | "bundled" | "free-licensed" | "elevenlabs";
/** The person's own sounds first, generated and stock sounds last. */
export const DEFAULT_SOURCE_PRIORITY: readonly SoundSource[] = ["user-library", "project", "earshot", "bundled", "free-licensed", "elevenlabs"];

export interface SoundAsset {
  id: string;
  file: string;
  label: string;
  category: SoundCategory;
  seconds: number;
  /** Seconds from file start to the perceptual hit (attack peak); for risers the peak near the end. */
  impact: number;
  peak_db?: number;
  loudness_db?: number;
  /** Milliseconds from the first sound to its peak: short for a hit or click, long for a swell or whoosh. */
  attack_ms?: number;
  source: SoundSource;
  provenance: { origin: string; license: string; sha256?: string; note?: string };
  usable: boolean;
  blocked_reason?: string;
}

export type SoundEventKind = "cut" | "hit" | "whoosh" | "tick" | "riser-to" | "shutter" | "pop" | "glitch" | "click";

export interface SoundEvent {
  /** Seconds on the composition's timeline. */
  t: number;
  kind: SoundEventKind;
  /** 0 to 1. Sets the level and wins when events crowd each other. */
  strength: number;
  /** What happens there, for the cue: a word, a shot id, a layer name. */
  ref?: string;
}

/**
 * Categories to look in for each kind of event, best first. A cut gets a
 * whoosh that peaks on it; a riser event gets a riser that peaks on it.
 * Music, ambience and tonal beds are never chosen for an event.
 */
export const EVENT_CATEGORIES: Readonly<Record<SoundEventKind, readonly SoundCategory[]>> = {
  cut: ["whoosh", "glitch", "hit"],
  hit: ["hit", "pop", "shutter", "click"],
  whoosh: ["whoosh", "glitch"],
  tick: ["tick", "click", "pop"],
  "riser-to": ["riser", "whoosh"],
  shutter: ["shutter", "click", "hit"],
  pop: ["pop", "click", "tick"],
  glitch: ["glitch", "whoosh", "click"],
  click: ["click", "tick", "pop"],
};

export interface SoundPlacement {
  id: string;
  /** SoundAsset id. */
  sound: string;
  file: string;
  category: SoundCategory;
  source: SoundSource;
  /** Timeline seconds where the sound starts. */
  start: number;
  /** Seconds skipped at the head of the file; above 0 only when the sound would have to start before 0. */
  source_start: number;
  /** Seconds that play from `start`. */
  duration: number;
  gain_db: number;
  /** The same gain as a linear volume (media_add volume). */
  volume: number;
  /** The event time the impact lands on. */
  anchor_t: number;
  /** Seconds from `start` to the impact: start + impact = anchor_t. */
  impact: number;
  /** Why this sound is here, in words. */
  cue: string;
}

export interface SoundPlan {
  placements: SoundPlacement[];
  skipped: { event: SoundEvent; reason: string }[];
}

export interface SoundPlanOptions {
  /** Which sources win, best first (default DEFAULT_SOURCE_PRIORITY). Sources not listed are not used. */
  sourcePriority?: readonly SoundSource[];
  /** Override the categories tried for some kinds of event. */
  categories?: Partial<Record<SoundEventKind, readonly SoundCategory[]>>;
  /** Least time between two placements' impacts, seconds (default 0.12). The weaker event is dropped. */
  minGap?: number;
  /** Most placements in any one second (default 3). The weakest are dropped. */
  maxPerSecond?: number;
  /** Gain from strength: min_db at min_strength up to max_db at max_strength, straight line in dB, clamped (default -18 dB at 0.2 to -6 dB at 1.0). */
  gain?: { min_db?: number; max_db?: number; min_strength?: number; max_strength?: number };
  /** When set, sounds with a measured loudness_db are first brought to this level, so loud and quiet files sit alike. */
  normalizeTo_db?: number;
  /** Categories never to use (the person's "never use", for example whoosh). Their events fall back to AVOID_FALLBACK. */
  avoidCategories?: readonly SoundCategory[];
}

const WHOOSH_WORDS = /\b(whoosh|woosh|swoosh|swish|swipe|sweep|fly-?by|pass-?by|wind|rush|riser|rise)(?:es|s|ing|er|y)?\b/i;

/**
 * True when a sound sounds like a whoosh, whatever its file name says: it is called one, or it swells in
 * slowly (attack 150 ms or more, when measured; a boom or stamp builds in about 100 ms, a whoosh in 190 ms or more), or it is a long sound (over 2.5 s) that is not a hit, ambience or music.
 * A hit, click, pop, stamp, shutter or glitch starts at once, even after a little silence at the head of the file.
 */
export function soundsLikeWhoosh(s: Pick<SoundAsset, "label" | "category" | "seconds"> & { attack_ms?: number; file?: string }): boolean {
  if (s.category === "whoosh" || s.category === "riser") return true;
  if (WHOOSH_WORDS.test(`${s.label} ${s.file ?? ""}`)) return true;
  if (s.attack_ms !== undefined && s.attack_ms >= 150) return true;
  return s.seconds > 2.5 && !["hit", "ambience", "music", "tonal"].includes(s.category);
}

/**
 * Where sound effects go, and which sound for which moment. Each line: the visual moment, the sound, and the
 * words to ask earshot_make for when the person's library has nothing that fits.
 */
export const SFX_PLACEMENT_GUIDE: readonly { moment: string; sound: string; earshot: string }[] = [
  { moment: "A big title or a number lands (kinetic type hit)", sound: "one short punchy hit or thump on the frame it lands", earshot: "a short punchy thump" },
  { moment: "Text types on letter by letter", sound: "soft keyboard key clicks, one per few letters, quiet", earshot: "a single keyboard key click" },
  { moment: "A label, price or stamp slaps on", sound: "a stamp or paper slap", earshot: "a rubber stamp hitting paper" },
  { moment: "A photo or card appears", sound: "a camera shutter or a short paper flick", earshot: "a camera shutter click" },
  { moment: "A screen, UI or button changes", sound: "a short UI click or beep", earshot: "a soft UI click" },
  { moment: "Something fails, breaks or errors", sound: "a short glitch or error buzz", earshot: "a short digital glitch" },
  { moment: "A success or a win", sound: "a bright short chime or ding", earshot: "a bright success chime" },
  { moment: "The biggest reveal or payoff", sound: "one deep impact (boom), with half a second of near silence before it", earshot: "a deep cinematic boom" },
  { moment: "A real object acts on screen (rocket ignition, car door, crowd)", sound: "that object's own short sound, at its moment", earshot: "the object in plain words, short (\"a rocket engine ignition, 1 s\")" },
  { moment: "A counter or clock ticks", sound: "ticks on the count", earshot: "a clock tick" },
  { moment: "A hard cut between scenes", sound: "usually nothing (the music carries it); on the biggest act change, a short hit or glitch", earshot: "a short punchy thump" },
];

export const SFX_RULES = [
  "An effect goes only where something visibly happens; its hit lands on that frame (sound_plan aligns the measured hit).",
  "About one effect every 1.5 to 3 seconds; never one on every cut; leave space so the voice is always clear.",
  "No effect on top of the first word of a sentence or a key word of the narration; place it in the gap just before or after.",
  "Effects sit 10 to 18 dB under the voice; the biggest moment is the loudest effect, the rest are quieter.",
  "Never a whoosh, swoosh, sweep, riser or slow swell, whatever the file is called; never synthesise effects with waveform code.",
  "Pick from the person's library first (its index.json names and measures every file), then earshot_make, then bundled sounds.",
];

/** The guide as text for an agent. */
export function sfxGuide(): string {
  return [
    "Where sound effects go:",
    ...SFX_PLACEMENT_GUIDE.map((g) => `- ${g.moment}: ${g.sound} (earshot_make: "${g.earshot}").`),
    "Rules:",
    ...SFX_RULES.map((r) => `- ${r}`),
  ].join("\n");
}

/** What stands in when an event's own category is avoided: short, clean accents. */
export const AVOID_FALLBACK: readonly SoundCategory[] = ["glitch", "hit", "pop", "click"];

/** The person's "never use" sound categories from LAYERSTAGE_AVOID_SOUNDS ("whoosh,glitch"); unknown names are ignored. */
export function avoidedSoundCategories(value: string | undefined): SoundCategory[] {
  const known = new Set<string>(Object.values(EVENT_CATEGORIES).flat());
  return (value ?? "").split(/[,;\s]+/).map((v) => v.trim().toLowerCase()).filter((v): v is SoundCategory => known.has(v));
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;
const round2 = (v: number) => Math.round(v * 100) / 100;
const s2 = (v: number) => v.toFixed(2);
const s3 = (v: number) => v.toFixed(3);

export function gainForStrength(strength: number, gain: SoundPlanOptions["gain"] = {}): number {
  const lo = gain.min_db ?? -18;
  const hi = gain.max_db ?? -6;
  const a = gain.min_strength ?? 0.2;
  const b = gain.max_strength ?? 1;
  const k = b > a ? Math.max(0, Math.min(1, (strength - a) / (b - a))) : 1;
  return round2(lo + (hi - lo) * k);
}

function describeEvent(e: SoundEvent): string {
  const ref = e.ref ? ` '${e.ref}'` : "";
  if (e.kind === "riser-to") return `riser to${ref || " the event"} at ${s2(e.t)} s`;
  return `${e.kind}${ref ? ` on${ref}` : ""} at ${s2(e.t)} s`;
}

/** Keeps the strongest events that respect the minimum gap and the density limit. */
function thinEvents(events: SoundEvent[], minGap: number, maxPerSecond: number): { kept: SoundEvent[]; skipped: SoundPlan["skipped"] } {
  const skipped: SoundPlan["skipped"] = [];
  const order = events.map((e, i) => ({ e, i })).sort((x, y) => y.e.strength - x.e.strength || x.e.t - y.e.t || x.i - y.i);
  const kept: SoundEvent[] = [];
  for (const { e } of order) {
    const close = kept.find((k) => Math.abs(k.t - e.t) < minGap);
    if (close) {
      skipped.push({ event: e, reason: `within ${minGap} s of a stronger ${close.kind} at ${s2(close.t)} s` });
      continue;
    }
    // Any run of maxPerSecond + 1 placements must span a full second.
    const times = [...kept.map((k) => k.t), e.t].sort((a, b) => a - b);
    const at = times.indexOf(e.t);
    let crowded: [number, number] | undefined;
    for (let s = Math.max(0, at - maxPerSecond); s <= at && s + maxPerSecond < times.length; s++) {
      if (times[s + maxPerSecond]! - times[s]! < 1) {
        crowded = [times[s]!, times[s + maxPerSecond]!];
        break;
      }
    }
    if (crowded) {
      skipped.push({ event: e, reason: `more than ${maxPerSecond} sounds in one second (${s2(crowded[0])}–${s2(crowded[1])} s); weaker than the ones kept` });
      continue;
    }
    kept.push(e);
  }
  kept.sort((a, b) => a.t - b.t);
  return { kept, skipped };
}

/**
 * Places a sound on each event so its impact lands on the event.
 * Chooses by category (with fallbacks), then by source priority, skips blocked
 * sounds, rotates variants and avoids the same sound twice in a row.
 */
export function planSoundDesign(events: SoundEvent[], library: SoundAsset[], opts: SoundPlanOptions = {}): SoundPlan {
  const minGap = opts.minGap ?? 0.12;
  const maxPerSecond = Math.max(1, Math.floor(opts.maxPerSecond ?? 3));
  const priority = opts.sourcePriority ?? DEFAULT_SOURCE_PRIORITY;
  const skipped: SoundPlan["skipped"] = [];
  const valid: SoundEvent[] = [];
  for (const e of events) {
    if (!Number.isFinite(e.t) || e.t < 0) skipped.push({ event: e, reason: "the time is not a number of seconds from 0" });
    else valid.push({ ...e, strength: Math.max(0, Math.min(1, Number.isFinite(e.strength) ? e.strength : 0)) });
  }
  const thinned = thinEvents(valid, minGap, maxPerSecond);
  skipped.push(...thinned.skipped);

  const avoid = new Set(opts.avoidCategories ?? []);
  // "Never whoosh" also drops sounds that only sound like one (slow swells, long airy tails), whatever their name.
  const noWhoosh = avoid.has("whoosh");
  const usable = library.filter((s) => s.usable && Number.isFinite(s.impact) && s.seconds > 0 && priority.includes(s.source) && !avoid.has(s.category) && !(noWhoosh && soundsLikeWhoosh(s)));
  // Pools per category and source, in a fixed order so the rotation is the same on every run.
  const pools = new Map<string, SoundAsset[]>();
  for (const s of [...usable].sort((a, b) => a.id.localeCompare(b.id))) {
    const key = `${s.category}|${s.source}`;
    pools.set(key, [...(pools.get(key) ?? []), s]);
  }
  const cursor = new Map<string, number>();
  const placements: SoundPlacement[] = [];
  let last: string | undefined;

  for (const e of thinned.kept) {
    const asked = opts.categories?.[e.kind] ?? EVENT_CATEGORIES[e.kind] ?? [];
    // An avoided category (the person's "never use") is dropped; when that leaves the event short, softer
    // accents stand in, so a cut still gets a sound without a whoosh.
    const kept = asked.filter((c) => !avoid.has(c));
    const wanted = kept.length < asked.length ? [...new Set([...kept, ...AVOID_FALLBACK.filter((c) => !avoid.has(c))])] : asked;
    let chosen: { sound: SoundAsset; key: string; repeated: boolean } | undefined;
    for (const category of wanted) {
      const keys = priority.map((src) => `${category}|${src}`).filter((k) => pools.has(k));
      if (!keys.length) continue;
      // Best source whose rotation gives something other than the last sound.
      for (const key of keys) {
        const pool = pools.get(key)!;
        const c = cursor.get(key) ?? 0;
        let pick = pool[c % pool.length]!;
        if (pick.id === last && pool.length > 1) pick = pool[(c + 1) % pool.length]!;
        if (pick.id !== last) {
          chosen = { sound: pick, key, repeated: false };
          break;
        }
      }
      // Only the last sound exists in this category: repeat it rather than use the wrong kind of sound.
      chosen ??= { sound: pools.get(keys[0]!)![(cursor.get(keys[0]!) ?? 0) % pools.get(keys[0]!)!.length]!, key: keys[0]!, repeated: true };
      break;
    }
    if (!chosen) {
      const blocked = library.filter((s) => !s.usable && wanted.includes(s.category));
      skipped.push({ event: e, reason: `no usable sound for a ${e.kind} (looked for ${wanted.join(", ")})${blocked.length ? `; blocked: ${blocked.map((b) => `${b.label} (${b.blocked_reason ?? "blocked"})`).join(", ")}` : ""}` });
      continue;
    }
    const { sound, key } = chosen;
    const pool = pools.get(key)!;
    cursor.set(key, (pool.indexOf(sound) + 1) % pool.length);
    last = sound.id;

    const impact = Math.max(0, Math.min(sound.seconds, sound.impact));
    let start = e.t - impact;
    let source_start = 0;
    if (start < 0) {
      source_start = -start;
      start = 0;
    }
    const norm = opts.normalizeTo_db !== undefined && sound.loudness_db !== undefined ? opts.normalizeTo_db - sound.loudness_db : 0;
    const gain_db = round2(gainForStrength(e.strength, opts.gain) + norm);
    const notes: string[] = [];
    if (sound.category !== wanted[0]) notes.push(`no ${wanted[0]} sound, so a ${sound.category}`);
    notes.push(sound.category === "riser" ? `its peak (${s3(impact)} s into the file) lands on it` : `its hit is ${s3(impact)} s into the file`);
    if (source_start > 0) notes.push(`starts ${s3(source_start)} s into the file so the ${sound.category === "riser" ? "peak" : "hit"} still lands at ${s2(e.t)} s`);
    if (chosen.repeated) notes.push(`repeated: no other ${sound.category} sound`);
    placements.push({
      id: `sfx-${placements.length + 1}-${sound.id}`.slice(0, 60),
      sound: sound.id,
      file: sound.file,
      category: sound.category,
      source: sound.source,
      start: round4(start),
      source_start: round4(source_start),
      duration: round4(Math.max(0.01, sound.seconds - source_start)),
      gain_db,
      volume: Math.round(Math.min(2, 10 ** (gain_db / 20)) * 1000) / 1000,
      anchor_t: e.t,
      impact: round4(impact - source_start),
      cue: `${describeEvent(e)}: ${sound.label} (${sound.source}), ${notes.join("; ")}`,
    });
  }
  return { placements, skipped };
}

// ------------------------------------------------------------------ beats

export interface BeatClock {
  bpm: number;
  beats: number[];
  /** Every fourth beat, on the phase with the most onset strength (4/4 assumed). */
  downbeats: number[];
}

export function beatClock(analysis: BeatAnalysis): BeatClock {
  const beats = analysis.beats.filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  let phase = 0;
  let best = -Infinity;
  for (let p = 0; p < Math.min(4, beats.length); p++) {
    let sum = 0;
    for (let i = p; i < beats.length; i += 4) sum += analysis.strength[i] ?? 0;
    if (sum > best) {
      best = sum;
      phase = p;
    }
  }
  return { bpm: analysis.bpm, beats, downbeats: beats.filter((_, i) => i >= phase && (i - phase) % 4 === 0) };
}

/** The nearest beat when one is within `tolerance` seconds, else `t` unchanged. */
export function snapToBeat(t: number, clock: BeatClock, tolerance = 0.08): number {
  const b = clock.beats;
  if (!b.length) return t;
  let lo = 0;
  let hi = b.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (b[mid]! < t) lo = mid + 1;
    else hi = mid;
  }
  const near = [b[lo - 1], b[lo]].filter((x): x is number => x !== undefined).reduce((x, y) => (Math.abs(y - t) < Math.abs(x - t) ? y : x));
  return Math.abs(near - t) <= tolerance ? near : t;
}

// ------------------------------------------------------------------ ducking

export interface DuckSegment {
  /** Music is at gain_db from start to end (the speech). */
  start: number;
  end: number;
  gain_db: number;
  /** It fades down over `attack` seconds before start, and back to 0 dB over `release` seconds after end. */
  attack: number;
  release: number;
}

export interface DuckingOptions {
  gain_db?: number;
  attack?: number;
  release?: number;
  /** Phrases closer than this are one duck (default 0.3 s). Gaps too short for a full release and attack are joined as well. */
  mergeGap?: number;
}

/** Gain segments that lower music under speech. */
export function duckingPlan(phrases: { start: number; end: number }[], opts: DuckingOptions = {}): DuckSegment[] {
  const gain_db = opts.gain_db ?? -10;
  const attack = Math.max(0, opts.attack ?? 0.08);
  const release = Math.max(0, opts.release ?? 0.25);
  const join = Math.max(opts.mergeGap ?? 0.3, attack + release);
  const sorted = phrases.filter((p) => Number.isFinite(p.start) && Number.isFinite(p.end) && p.end > p.start).map((p) => ({ start: Math.max(0, p.start), end: p.end })).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const p of sorted) {
    const prev = merged.at(-1);
    if (prev && p.start - prev.end < join) prev.end = Math.max(prev.end, p.end);
    else merged.push({ ...p });
  }
  return merged.map((m) => ({ start: round4(m.start), end: round4(m.end), gain_db, attack: round4(Math.min(attack, m.start)), release }));
}

/** The same envelope as breakpoints for linear gain automation: [{ t, gain_db }], starting and ending at 0 dB. */
export function duckingEnvelope(segments: DuckSegment[]): { t: number; gain_db: number }[] {
  const out: { t: number; gain_db: number }[] = [];
  for (const s of segments) {
    out.push({ t: round4(s.start - s.attack), gain_db: 0 }, { t: s.start, gain_db: s.gain_db }, { t: s.end, gain_db: s.gain_db }, { t: round4(s.end + s.release), gain_db: 0 });
  }
  return out;
}

// ------------------------------------------------------------------ sync check

export interface PlacementSync {
  id: string;
  sound: string;
  anchor_t: number;
  /** start + impact. */
  lands_at: number;
  error_ms: number;
  /** More than half a frame off. */
  flagged: boolean;
}

/** How far each placement's impact lands from its event, in ms. Over half a frame is flagged. */
export function checkPlacementSync(placements: Pick<SoundPlacement, "id" | "sound" | "start" | "impact" | "anchor_t">[], fps = 30): { fps: number; half_frame_ms: number; max_error_ms: number; flagged: string[]; placements: PlacementSync[] } {
  const half = 500 / fps;
  const rows = placements.map((p) => {
    const lands = p.start + p.impact;
    const error_ms = Math.round((lands - p.anchor_t) * 1000 * 100) / 100;
    return { id: p.id, sound: p.sound, anchor_t: p.anchor_t, lands_at: round4(lands), error_ms, flagged: Math.abs(error_ms) > half };
  });
  return { fps, half_frame_ms: Math.round(half * 100) / 100, max_error_ms: rows.reduce((m, r) => Math.max(m, Math.abs(r.error_ms)), 0), flagged: rows.filter((r) => r.flagged).map((r) => r.id), placements: rows };
}
