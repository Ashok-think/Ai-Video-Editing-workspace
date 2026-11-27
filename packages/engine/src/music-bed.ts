/**
 * Original music beds, synthesised from nothing (no samples, no models), free to use: CC0.
 *
 * A TypeScript port and extension of python/beatbed.py, so a bed can be made
 * without Python. Every mood has the same arrangement: a one-bar intro riser
 * into the drop on bar 2, a fill halfway with a new layer after it, sidechain
 * ducking under the kick, and a stinger (the final hit) that decays to the end.
 * The beat grid comes back with the sound, so cuts and sound effects can lock
 * to it. Deterministic for a given seed. Mastered to about -14 LUFS
 * integrated (ITU-R BS.1770 gating) with sample peaks under -1 dBFS, and
 * written as a 44.1 kHz 16-bit stereo WAV with no dependency.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type MusicMood = "tech-house" | "lofi" | "cinematic" | "trap" | "upbeat";

export const MUSIC_MOODS: { id: MusicMood; bpm: number; description: string }[] = [
  { id: "tech-house", bpm: 120, description: "Four-on-the-floor kick, claps on 2 and 4, offbeat bass and hats, saw chords in a minor key; a 16th-note arpeggio in the second half." },
  { id: "lofi", bpm: 85, description: "Swung soft kit, warm low-passed electric-piano 7th chords, round bass and vinyl crackle; a soft melody in the second half." },
  { id: "cinematic", bpm: 96, description: "String pulses, low toms, long pads and risers into the drop and the final hit; the pulses double in the second half." },
  { id: "trap", bpm: 140, description: "Half-time: 808 bass with glides, hi-hat rolls, snare on 3 and dark bells." },
  { id: "upbeat", bpm: 112, description: "Bright major key: claps, plucked chords, bouncy bass and shaker; a bell melody in the second half." },
];

export interface MusicGrid {
  bpm: number;
  beats: number[];
  downbeats: number[];
  drop: number;
  stinger: number;
  seconds: number;
  seed: number;
  mood: string;
}

export interface MusicBedOptions {
  seconds: number;
  mood?: MusicMood;
  /** Default: the mood's tempo. */
  bpm?: number;
  /** Seconds of the final hit; default seconds - 0.8. */
  stinger?: number;
  /** Same seed, same bytes; default 7. */
  seed?: number;
}

const SR = 44100;
const TAU = 2 * Math.PI;
const MAX_SECONDS = 300;
const TARGET_LUFS = -14;
/** Peak ceiling, a little under -1 dBFS, for samples and for the peaks between them (4x oversampled). */
const CEILING = Math.pow(10, -1.3 / 20);

// ---------------------------------------------------------------------------
// Basics
// ---------------------------------------------------------------------------

/** mulberry32: small, fast and seedable. */
class Rng {
  private s: number;
  constructor(seed: number, salt: number) {
    this.s = (Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1) + Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Standard normal (Box-Muller). */
  normal(): number {
    return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(TAU * this.next());
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)]!;
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

interface Bus {
  l: Float32Array;
  r: Float32Array;
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const len = (seconds: number) => Math.max(1, Math.round(seconds * SR));
const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Adds a mono sound into a stereo bus at a time, with beatbed.py's pan law. */
function place(b: Bus, x: Float32Array, at: number, gain = 1, pan = 0): void {
  if (!Number.isFinite(at) || gain === 0) return;
  const i0 = Math.round(at * SR);
  const n = b.l.length;
  if (i0 >= n) return;
  const gl = gain * Math.sqrt(0.5 * (1 - pan));
  const gr = gain * Math.sqrt(0.5 * (1 + pan));
  const { l, r } = b;
  for (let i = Math.max(0, -i0), end = Math.min(x.length, n - i0); i < end; i++) {
    const v = x[i]!;
    l[i0 + i] = l[i0 + i]! + v * gl;
    r[i0 + i] = r[i0 + i]! + v * gr;
  }
}

/** Adds a mono sound into a mono buffer, offset in seconds. */
function addInto(dst: Float32Array, x: Float32Array, at: number, gain = 1): void {
  const i0 = Math.round(at * SR);
  for (let i = Math.max(0, -i0), end = Math.min(x.length, dst.length - i0); i < end; i++) dst[i0 + i] = dst[i0 + i]! + x[i]! * gain;
}

function noise(rng: Rng, n: number): Float32Array {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = rng.normal();
  return x;
}

/**
 * Two-pole state-variable filter (topology-preserving transform), in place.
 * With the default Q it is a 2nd-order Butterworth, as beatbed.py's butter(2).
 * A cutoff function (of seconds from the start) is read every 32 samples.
 */
function svf(x: Float32Array, mode: "low" | "high" | "band", cutoff: number | ((t: number) => number), q = Math.SQRT1_2): Float32Array {
  const k = 1 / q;
  let ic1 = 0;
  let ic2 = 0;
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  const set = (f: number) => {
    const g = Math.tan((Math.PI * Math.min(Math.max(f, 10), SR * 0.45)) / SR);
    a1 = 1 / (1 + g * (g + k));
    a2 = g * a1;
    a3 = g * a2;
  };
  const fn = typeof cutoff === "function" ? cutoff : undefined;
  if (!fn) set(cutoff as number);
  for (let i = 0; i < x.length; i++) {
    if (fn && (i & 31) === 0) set(fn(i / SR));
    const v0 = x[i]!;
    const v3 = v0 - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    x[i] = mode === "low" ? v2 : mode === "high" ? v0 - k * v1 - v2 : k * v1;
  }
  return x;
}

const band = (x: Float32Array, lo: number, hi: number) => svf(svf(x, "high", lo), "low", hi);

/** Linear attack, exponential decay (time constant in seconds, 0 for none) and a linear release at the end, in place. */
function env(x: Float32Array, attack: number, decay: number, release: number): Float32Array {
  const n = x.length;
  const a = Math.max(1, Math.round(attack * SR));
  const r = Math.max(1, Math.min(n, Math.round(release * SR)));
  const k = decay > 0 ? Math.exp(-1 / (decay * SR)) : 1;
  let g = 1;
  for (let i = 0; i < n; i++) {
    let v = g;
    if (i < a) v *= i / a;
    if (n - i < r) v *= (n - i) / r;
    x[i] = x[i]! * v;
    g *= k;
  }
  return x;
}

/** Adds a band-limited sawtooth (polyBLEP). */
function addSaw(out: Float32Array, f: number, gain: number, phase = 0.5): void {
  const dt = f / SR;
  let t = phase - Math.floor(phase);
  for (let i = 0; i < out.length; i++) {
    let v = 2 * t - 1;
    if (t < dt) {
      const u = t / dt;
      v -= u + u - u * u - 1;
    } else if (t > 1 - dt) {
      const u = (t - 1) / dt;
      v -= u * u + u + u + 1;
    }
    out[i] = out[i]! + gain * v;
    t += dt;
    if (t >= 1) t -= 1;
  }
}

function addSine(out: Float32Array, f: number, gain: number): void {
  const dp = (TAU * f) / SR;
  for (let i = 0; i < out.length; i++) out[i] = out[i]! + gain * Math.sin(dp * i);
}

function cache<T>(make: (key: number) => T): (key: number) => T {
  const m = new Map<number, T>();
  return (key) => {
    let v = m.get(key);
    if (v === undefined) {
      v = make(key);
      m.set(key, v);
    }
    return v;
  };
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

interface Hit {
  step: number;
  tone: number;
  vel: number;
}
/** A bar's rhythm of chord-tone indices: repeated over the changing chords, it always fits the harmony. */
function phrase(rng: Rng, slots: number[], count: number): Hit[] {
  return shuffle(rng, slots)
    .slice(0, count)
    .sort((a, b) => a - b)
    .map((step) => ({ step, tone: rng.int(4), vel: rng.range(0.75, 1) }));
}

// ---------------------------------------------------------------------------
// Drums and voices
// ---------------------------------------------------------------------------

function kickDrum(rng: Rng, f0: number, f1: number, pitchTau: number, tau: number, seconds: number, click: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (f0 + f1 * Math.exp(-i / SR / pitchTau)) / SR;
    x[i] = Math.sin(TAU * ph);
  }
  env(x, 0.0005, tau, 0.01);
  if (click > 0) {
    const c = svf(noise(rng, 150), "high", 3000);
    for (let i = 0; i < c.length; i++) x[i] = x[i]! + c[i]! * click * (1 - i / c.length);
  }
  return x;
}

/** Three short noise bursts and a tail. */
function clapDrum(rng: Rng, lo: number, hi: number, spread: number, tail: number): Float32Array {
  const n = len(0.35);
  const x = band(noise(rng, n), lo, hi);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let e = 0;
    for (let k = 0; k < 3; k++) if (t >= k * spread) e += Math.exp(-(t - k * spread) / 0.0045);
    if (t >= 3 * spread) e += 0.9 * Math.exp(-(t - 3 * spread) / tail);
    x[i] = x[i]! * e * 0.5;
  }
  return env(x, 0.0003, 0, 0.01);
}

const hatDrum = (rng: Rng, seconds: number, hp: number, tau: number) => env(svf(noise(rng, len(seconds)), "high", hp), 0.0005, tau, 0.004);

function snareDrum(rng: Rng, tone: number, tau: number, lo: number, hi: number, body: number): Float32Array {
  const n = len(0.4);
  const x = env(band(noise(rng, n), lo, hi), 0.0005, tau, 0.01);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += (tone * (1 + 0.4 * Math.exp(-t / 0.01))) / SR;
    x[i] = x[i]! + body * Math.sin(TAU * ph) * Math.exp(-t / 0.06);
  }
  return x;
}

function tomDrum(rng: Rng, f0: number, f1: number, tau: number, seconds: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  let ph = 0;
  let ph2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.06);
    ph += f / SR;
    ph2 += (1.58 * f) / SR;
    x[i] = Math.sin(TAU * ph) * Math.exp(-t / tau) + 0.25 * Math.sin(TAU * ph2) * Math.exp(-t / (tau * 0.3));
  }
  const thump = env(svf(noise(rng, len(0.04)), "low", 700), 0.0005, 0.012, 0.005);
  addInto(x, thump, 0, 0.5);
  return env(x, 0.001, 0, 0.02);
}

const shakerDrum = (rng: Rng) => env(band(noise(rng, len(0.09)), 5000, 11000), 0.006, 0.025, 0.01);

const crashCymbal = (rng: Rng) => env(svf(noise(rng, len(1.6)), "high", 4000), 0.001, 0.45, 0.05);

/** A low boom with a sub drop, for the big hits. */
function boom(rng: Rng, seconds: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += (32 + 45 * Math.exp(-t / 0.15)) / SR;
    x[i] = Math.sin(TAU * ph) * Math.exp(-t / 0.9);
  }
  addInto(x, env(svf(noise(rng, len(0.2)), "low", 500), 0.0005, 0.05, 0.02), 0, 0.6);
  return env(x, 0.001, 0, 0.05);
}

/** beatbed.py's bass: saw and sine, short, low-passed. */
function houseBass(m: number): Float32Array {
  const x = new Float32Array(len(0.2));
  addSaw(x, hz(m), 0.6);
  addSine(x, hz(m), 0.8);
  return svf(env(x, 0.002, 0.12, 0.01), "low", 500);
}

function sawPluck(m: number, seconds: number, cutoff: number, decay: number): Float32Array {
  const x = new Float32Array(len(seconds));
  addSaw(x, hz(m), 1);
  return env(svf(x, "low", cutoff), 0.001, decay, 0.01);
}

/** Detuned saws per note, low-passed, with an attack and a release. */
function sawChord(rng: Rng, notes: number[], seconds: number, cents: number[], cutoff: number | ((t: number) => number), attack: number, release: number): Float32Array {
  const x = new Float32Array(len(seconds));
  const g = 1 / (notes.length * cents.length);
  for (const m of notes) for (const c of cents) addSaw(x, hz(m) * Math.pow(2, c / 1200), g, rng.next());
  return env(svf(x, "low", cutoff), attack, 0, release);
}

/** A plucked chord: saws through a low-pass that closes fast. `bright` 0-1 sets how far it opens. */
function pluckChord(rng: Rng, notes: number[], seconds: number, bright: number, decay: number): Float32Array {
  const x = new Float32Array(len(seconds));
  for (const m of notes) for (const c of [-6, 6]) addSaw(x, hz(m) * Math.pow(2, c / 1200), 1 / (2 * notes.length), rng.next());
  svf(x, "low", (t) => 500 + bright * 7000 * Math.exp(-t / 0.06), 0.9);
  return env(x, 0.002, decay, 0.02);
}

/** Electric piano (FM, a bright attack that mellows) with a slow tape wobble that follows the clock. */
function epNote(f: number, seconds: number, at: number, vel: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  const k = Math.exp(-1 / (1.8 * SR));
  const ki = Math.exp(-1 / (0.3 * SR));
  const kt = Math.exp(-1 / (0.012 * SR));
  let p = 0;
  let e = 1;
  let ei = 1;
  let et = 1;
  for (let i = 0; i < n; i++) {
    p += (f * (1 + 0.0025 * Math.sin(TAU * 0.5 * (at + i / SR)))) / SR;
    const ph = TAU * p;
    x[i] = (Math.sin(ph + (0.2 + (0.6 + 0.9 * vel) * ei) * Math.sin(ph)) + 0.12 * et * Math.sin(7 * ph)) * e * vel;
    e *= k;
    ei *= ki;
    et *= kt;
  }
  return env(x, 0.003, 0, 0.15);
}

function softBass(m: number, seconds: number): Float32Array {
  const x = new Float32Array(len(seconds));
  addSine(x, hz(m), 0.9);
  addSine(x, 2 * hz(m), 0.12);
  return svf(env(x, 0.01, 0.9, 0.06), "low", 400);
}

function softLead(f: number, seconds: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p += (f * (1 + 0.004 * Math.min(1, t / 0.25) * Math.sin(TAU * 5 * t))) / SR;
    x[i] = Math.sin(TAU * p) + 0.15 * Math.sin(2 * TAU * p);
  }
  return svf(env(x, 0.03, 0.7, 0.12), "low", 2500);
}

/** FM bell: an inharmonic modulator whose brightness fades faster than the note. */
function bell(f: number, seconds: number, ratio: number, index: number, tau: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  const k = Math.exp(-1 / (tau * SR));
  const ki = Math.exp(-1 / (tau * 0.4 * SR));
  let e = 1;
  let ei = 1;
  for (let i = 0; i < n; i++) {
    const ph = (TAU * f * i) / SR;
    x[i] = Math.sin(ph + index * ei * Math.sin(ph * ratio)) * e;
    e *= k;
    ei *= ki;
  }
  return env(x, 0.001, 0, 0.01);
}

/** A glockenspiel-like bar: the fundamental and its 2.76 partial. */
function glock(m: number): Float32Array {
  const n = len(0.8);
  const x = new Float32Array(n);
  const f = hz(m);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] = 0.8 * Math.sin(TAU * f * t) * Math.exp(-t / 0.4) + 0.3 * Math.sin(TAU * 2.76 * f * t) * Math.exp(-t / 0.12);
  }
  return env(x, 0.001, 0, 0.02);
}

/** An 808: a saturated sine with a little pitch punch, optionally gliding to another pitch. */
function note808(f0: number, seconds: number, glideTo: number | undefined, glideAt: number, decay: number): Float32Array {
  const n = len(seconds);
  const x = new Float32Array(n);
  const drive = 2.2;
  const norm = Math.tanh(drive);
  const f1 = glideTo ?? f0;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let f = f0;
    if (t > glideAt) {
      const u = Math.min(1, (t - glideAt) / 0.07);
      f = f0 * Math.pow(f1 / f0, u * u * (3 - 2 * u));
    }
    ph += (f * (1 + 0.3 * Math.exp(-t / 0.012))) / SR;
    x[i] = Math.tanh(drive * Math.sin(TAU * ph)) / norm;
  }
  return env(x, 0.003, decay, 0.012);
}

/** A string-like staccato pulse: the note and its octave. */
function pulseNote(m: number): Float32Array {
  const x = new Float32Array(len(0.18));
  addSaw(x, hz(m) * Math.pow(2, -5 / 1200), 0.4);
  addSaw(x, hz(m) * Math.pow(2, 5 / 1200), 0.4);
  addSaw(x, hz(m + 12), 0.25);
  return env(svf(x, "low", 1400, 0.9), 0.004, 0.07, 0.02);
}

// ---------------------------------------------------------------------------
// The song: buses, timing and the shared arrangement
// ---------------------------------------------------------------------------

interface Song {
  bpm: number;
  beat: number;
  bar: number;
  n: number;
  drop: number;
  /** Start of the second half (a bar line); Infinity when the bed is too short for one. */
  half: number;
  stinger: number;
  tail: number;
  rng: Rng;
  noise: Rng;
  /** Not ducked. */
  drums: Bus;
  /** Ducked under the kick. */
  music: Bus;
  /** Reverb send (mono). */
  send: Float32Array;
  /** Times the music ducks under. */
  kicks: number[];
}

interface Progression {
  chords: number[][];
  roots: number[];
  /** Index of the home chord, for the stinger (default 0). */
  home?: number;
}

const PROGRESSIONS: Record<MusicMood, Progression[]> = {
  "tech-house": [
    { chords: [[57, 60, 64], [57, 60, 65], [55, 60, 64], [55, 59, 62]], roots: [33, 29, 36, 31] }, // Am F C G (beatbed.py)
    { chords: [[57, 60, 64], [55, 59, 62], [57, 60, 65], [55, 59, 62]], roots: [33, 31, 29, 31] }, // Am G F G
  ],
  lofi: [
    { chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]], roots: [41, 40, 38, 36] }, // Fmaj7 Em7 Dm7 Cmaj7
    { chords: [[53, 57, 60, 64], [53, 59, 64], [52, 55, 59, 62], [55, 59, 60, 64]], roots: [38, 31, 36, 33], home: 2 }, // Dm9 G13 Cmaj9 Am9
  ],
  cinematic: [
    { chords: [[50, 53, 57, 62], [50, 53, 58, 62], [48, 53, 57, 60], [48, 52, 55, 60]], roots: [38, 34, 41, 36] }, // Dm Bb F C
    { chords: [[50, 53, 57, 62], [50, 53, 58, 62], [50, 55, 58, 62], [49, 52, 57, 61]], roots: [38, 34, 31, 33] }, // Dm Bb Gm A
    { chords: [[50, 53, 57, 62], [48, 52, 55, 60], [50, 53, 58, 62], [49, 52, 57, 61]], roots: [38, 36, 34, 33] }, // Dm C Bb A
  ],
  trap: [
    { chords: [[60, 63, 67], [60, 63, 68], [60, 65, 68], [59, 62, 67]], roots: [36, 32, 29, 31] }, // Cm Ab Fm G
    { chords: [[60, 63, 67], [60, 63, 67], [60, 63, 68], [60, 63, 68]], roots: [36, 36, 32, 32] }, // Cm Cm Ab Ab
    { chords: [[60, 63, 67], [58, 62, 67], [60, 63, 68], [58, 62, 65]], roots: [36, 31, 32, 34] }, // Cm Gm Ab Bb
  ],
  upbeat: [
    { chords: [[60, 64, 67], [59, 62, 67], [60, 64, 69], [60, 65, 69]], roots: [36, 31, 33, 29] }, // C G Am F
    { chords: [[60, 64, 69], [60, 65, 69], [60, 64, 67], [59, 62, 67]], roots: [33, 29, 36, 31], home: 2 }, // Am F C G
    { chords: [[60, 64, 67], [60, 64, 69], [60, 65, 69], [59, 62, 67]], roots: [36, 33, 29, 31] }, // C Am F G
  ],
};

/** Transpositions a seed may choose, in semitones. */
const KEYS: Record<MusicMood, number[]> = { "tech-house": [0, 0, -2, 2, 3], lofi: [0, -2, 2, -1, 1], cinematic: [0, -2, 2, -3, 1], trap: [0, -2, 1, 3, -3], upbeat: [0, 2, -2, -3, 3] };

/** The intro bar plays the progression's last chord, so the drop lands on the first. */
const chordOf = (p: Progression, k: number, key: number) => p.chords[(k - 1 + p.chords.length) % p.chords.length]!.map((m) => m + key);
const rootOf = (p: Progression, k: number, key: number) => p.roots[(k - 1 + p.roots.length) % p.roots.length]! + key;
const homeOf = (p: Progression, key: number) => p.chords[p.home ?? 0]!.map((m) => m + key);
const homeRoot = (p: Progression, key: number) => p.roots[p.home ?? 0]! + key;

/** t is at or after x (times built by different sums can differ in the last bit). */
const after = (t: number, x: number) => t >= x - 1e-6;
/** t falls in the fill: the last `beats` beats before the second half. */
const inFill = (s: Song, t: number, beats = 1) => t >= s.half - beats * s.beat - 1e-6 && t < s.half - 1e-6;

function barsBefore(s: Song): { k: number; start: number; length: number }[] {
  const out: { k: number; start: number; length: number }[] = [];
  for (let k = 0; k * s.bar < s.stinger - 1e-6; k++) out.push({ k, start: k * s.bar, length: Math.min(s.bar, s.stinger - k * s.bar) });
  return out;
}

function beatsBefore(s: Song): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i * s.beat < s.stinger - 1e-6; i++) out.push([i, i * s.beat]);
  return out;
}

/** A kick-like hit: the music ducks under it. */
function hit(s: Song, x: Float32Array, at: number, gain: number, pan = 0): void {
  place(s.drums, x, at, gain, pan);
  if (at < s.stinger) s.kicks.push(at);
}

function send(s: Song, x: Float32Array, at: number, gain: number): void {
  addInto(s.send, x, at, gain);
}

/** Echoes by placing quieter copies, alternating sides. */
function taps(s: Song, x: Float32Array, at: number, gain: number, pan: number, delay: number, feedback: number, count: number): void {
  for (let k = 1; k <= count; k++) place(s.music, x, at + k * delay, gain * Math.pow(feedback, k), k % 2 ? pan : -pan);
}

function crashes(s: Song, gain: number): void {
  const x = crashCymbal(s.noise);
  for (const at of new Set([s.drop, s.half, s.stinger])) if (Number.isFinite(at) && at <= s.stinger) place(s.drums, x, at, gain);
}

/** A swell into `end`: band-passed noise (or a low-pass opening) rising with an optional rising tone (beatbed.py). */
function riser(s: Song, end: number, length: number, o: { gain: number; lo: number; hi: number; open?: boolean; tone?: [number, number]; toneGain?: number }): void {
  if (length < 0.05) return;
  const n = len(length);
  const x = noise(s.noise, n);
  if (o.open) svf(svf(x, "high", 150), "low", (t) => o.lo + (o.hi - o.lo) * (t / length) ** 2);
  else band(x, o.lo, o.hi);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    let v = x[i]! * u * u * o.gain;
    if (o.tone) {
      ph += (o.tone[0] + (o.tone[1] - o.tone[0]) * u * u) / SR;
      v += Math.sin(TAU * ph) * u * u * u * (o.toneGain ?? 0.1);
    }
    x[i] = v;
  }
  place(s.music, env(x, 0.001, 0, 0.006), end - length, 1);
}

/** A cymbal swelling into `end`. */
function reverseCrash(s: Song, end: number, length: number, gain: number): void {
  if (length < 0.1) return;
  const n = len(length);
  const x = svf(noise(s.noise, n), "high", 3500);
  for (let i = 0; i < n; i++) x[i] = x[i]! * Math.exp(-(n - i) / SR / (length * 0.3));
  place(s.music, env(x, 0.01, 0, 0.004), end - length, gain);
}

/** How fast the stinger's ring dies: it is near silence by the end of the file. */
const stingerTau = (s: Song) => Math.min(1.5, Math.max(0.12, s.tail / 3.5));

// ---------------------------------------------------------------------------
// Moods
// ---------------------------------------------------------------------------

/** beatbed.py's design. */
function techHouse(s: Song, p: Progression, key: number): void {
  const { beat, drop, half, stinger, rng } = s;
  const kick = kickDrum(s.noise, 45, 120, 0.035, 0.26, 0.45, 0.3);
  const clap = clapDrum(s.noise, 900, 3600, 0.009, 0.05);
  const hatC = hatDrum(s.noise, 0.05, 7500, 0.012);
  const hatO = hatDrum(s.noise, 0.2, 6500, 0.06);
  for (const [i, b] of beatsBefore(s)) {
    if (!after(b, drop)) continue;
    hit(s, kick, b, 0.95);
    if (i % 4 === 1 || i % 4 === 3) place(s.drums, clap, b, 0.55);
    place(s.drums, hatO, b + beat / 2, 0.22, 0.25);
    place(s.drums, hatC, b + beat / 4, 0.12 * rng.range(0.75, 1.1), -0.3);
    place(s.drums, hatC, b + (3 * beat) / 4, 0.12 * rng.range(0.75, 1.1), -0.3);
  }
  for (let i = 0; i < 8; i++) place(s.drums, clap, half - beat + (i * beat) / 8, 0.18 + 0.05 * i);
  crashes(s, 0.35);
  place(s.drums, kick, stinger, 1);
  const bass = cache((m) => houseBass(m));
  const arp = cache((m) => sawPluck(m, 0.14, 3200, 0.05));
  const order = shuffle(rng, [0, 1, 2, 3]);
  const pop = rng.chance(0.5);
  for (const { k, start, length } of barsBefore(s)) {
    const chord = chordOf(p, k, key);
    const pad = sawChord(rng, chord, length, [-8, 8], start < drop ? 900 : 2200, 0.04, 0.01);
    place(s.music, pad, start, 0.32, -0.15);
    place(s.music, pad, start + 0.75 * beat, 0.072, 0.5);
    if (!after(start, drop)) continue;
    const root = rootOf(p, k, key);
    for (let i = 0; i < 4; i++) {
      const t = start + i * beat + beat / 2;
      if (t < stinger) place(s.music, bass(root + (pop && i === 3 ? 12 : 0)), t, 0.55);
    }
    if (after(start, half)) {
      const notes = [chord[0]! + 12, chord[1]! + 12, chord[2]! + 12, chord[1]! + 24];
      for (let i = 0; (i * beat) / 4 < length - 1e-6; i++) place(s.music, arp(notes[order[i % 4]!]!), start + (i * beat) / 4, 0.12, i % 2 ? 0.35 : -0.35);
    }
  }
  riser(s, drop, drop, { gain: 0.25, lo: 1500, hi: 6000, tone: [200, 1200], toneGain: 0.12 });
  const stab = sawChord(rng, homeOf(p, key), Math.max(0.05, s.tail), [-8, 8], 2500, 0.002, 0.02);
  place(s.music, env(stab, 0.001, stingerTau(s), 0.01), stinger, 0.5);
}

function lofi(s: Song, p: Progression, key: number): void {
  const { beat, drop, half, stinger, rng } = s;
  const six = beat / 4;
  const swing = rng.range(0.2, 0.3);
  const when = (start: number, step: number) => start + (step + (step % 2 ? swing : 0)) * six + (step ? rng.range(-0.005, 0.005) : 0);
  const kick = svf(kickDrum(s.noise, 50, 75, 0.03, 0.2, 0.4, 0), "low", 1800);
  const snare = svf(snareDrum(s.noise, 185, 0.09, 900, 5500, 0.5), "low", 6000);
  const hat = svf(hatDrum(s.noise, 0.06, 6000, 0.02), "low", 9000);
  const kickSteps = rng.pick([[0, 10], [0, 7, 10], [0, 10, 15], [0, 3, 10]]);
  const lines = [phrase(rng, [0, 3, 6, 8, 10, 12, 14], 3), phrase(rng, [0, 3, 6, 8, 10, 12, 14], 2)];
  const strum = rng.range(0.01, 0.022);
  const lead = cache((m) => softLead(hz(m), 0.55));
  const low = cache((m) => softBass(m, beat * 1.5));
  const chordAt = (notes: number[], at: number, ring: number, vel: number) => {
    const x = new Float32Array(len(ring + notes.length * strum));
    notes.forEach((m, j) => addInto(x, epNote(hz(m), ring, at + j * strum, vel * rng.range(0.85, 1)), j * strum));
    return x;
  };
  for (const { k, start, length } of barsBefore(s)) {
    const end = Math.min(start + length, stinger);
    const chord = chordOf(p, k, key);
    // Warm electric-piano chords, strummed, ringing over the bar line; the low-pass opens through the intro.
    const ep = svf(chordAt(chord, start, length + 0.4, 0.8), "low", start < drop ? (t) => 450 + 1350 * Math.min(1, t / length) ** 2 : after(start, half) ? 2300 : 1800);
    place(s.music, ep, start, 0.34, -0.1);
    send(s, ep, start, 0.12);
    if (!after(start, drop)) continue;
    for (let step = 0; step < 16; step++) {
      const t = when(start, step);
      if (t >= end) break;
      if (inFill(s, start + step * six)) {
        place(s.drums, snare, t, 0.12 + 0.07 * (step % 4), 0.1);
        continue;
      }
      if (kickSteps.includes(step)) hit(s, kick, t, 0.85 * rng.range(0.9, 1));
      if (step === 4 || step === 12) {
        const v = 0.45 * rng.range(0.9, 1);
        place(s.drums, snare, t, v, 0.05);
        send(s, snare, t, v * 0.2);
      }
      const hv = step % 2 ? (rng.chance(0.65) ? 0.045 : 0) : step % 4 === 0 ? 0.12 : 0.085;
      if (hv) place(s.drums, hat, t, hv * rng.range(0.8, 1.15), 0.2);
    }
    const root = rootOf(p, k, key);
    place(s.music, low(root), start, 0.5);
    if (when(start, 10) < end) place(s.music, low(root + rng.pick([0, 7, 12])), when(start, 10), 0.38);
    if (after(start, half)) {
      for (const h of lines[k % 2]!) {
        const t = when(start, h.step);
        if (t >= end) continue;
        const x = lead(chord[h.tone % chord.length]! + 12);
        place(s.music, x, t, 0.13 * h.vel, 0.15);
        send(s, x, t, 0.06);
        taps(s, x, t, 0.13 * h.vel, 0.4, 0.75 * beat, 0.35, 2);
      }
    }
  }
  // Vinyl: sparse crackle over a little hiss, through the whole bed.
  const vinyl = new Float32Array(s.n);
  for (let t = 0; ; ) {
    t += -Math.log(1 - s.noise.next()) / 9;
    const i = Math.floor(t * SR);
    if (i >= s.n) break;
    vinyl[i] = (s.noise.next() * 2 - 1) * (0.3 + 0.7 * s.noise.next() ** 3);
  }
  for (let i = 0; i < s.n; i++) vinyl[i] = vinyl[i]! + (s.noise.next() * 2 - 1) * 0.012;
  place(s.drums, band(vinyl, 1200, 7000), 0, 0.15);
  riser(s, drop, drop, { gain: 0.15, lo: 300, hi: 3500, open: true });
  place(s.drums, kick, stinger, 0.8);
  const ring = Math.max(0.3, s.tail + 0.1);
  const end = svf(chordAt(homeOf(p, key), stinger, ring, 0.9), "low", 2000);
  place(s.music, env(end, 0.001, stingerTau(s) * 1.5, 0.05), stinger, 0.38, -0.05);
  send(s, end, stinger, 0.2);
}

function cinematic(s: Song, p: Progression, key: number): void {
  const { beat, bar, drop, half, stinger, rng } = s;
  const six = beat / 4;
  const big = tomDrum(s.noise, 110, 58, 0.45, 1.4);
  const small = tomDrum(s.noise, 175, 110, 0.25, 0.8);
  const smallSteps = rng.pick([[6, 11, 14], [3, 6, 14], [10, 11, 14], [6, 10, 14, 15]]);
  const pulse = cache((m) => pulseNote(m));
  const high = cache((m) => sawPluck(m, 0.3, 2600, 0.12));
  for (const { k, start, length } of barsBefore(s)) {
    const end = Math.min(start + length, stinger);
    const chord = chordOf(p, k, key);
    const root = rootOf(p, k, key);
    const second = after(start, half);
    // Long pads that swell in and ring into the next bar, wide (a 13 ms offset between the sides).
    const pad = sawChord(rng, chord, length + 1, [-7, 0, 7], start < drop ? (t) => 400 + 900 * Math.min(1, t / length) : second ? 1800 : 1300, 0.6, 1);
    place(s.music, pad, start, 0.2, -0.55);
    place(s.music, pad, start + 0.013, 0.2, 0.55);
    send(s, pad, start, 0.1);
    if (!after(start, drop)) continue;
    const sub = new Float32Array(len(end - start));
    addSine(sub, hz(root), 1);
    place(s.music, env(sub, 0.05, 0, 0.08), start, 0.16);
    // Pulses: 8ths, 16ths in the second half.
    const div = second ? 4 : 2;
    for (let i = 0; start + (i * beat) / div < end - 1e-6; i++) place(s.music, pulse(root + 24), start + (i * beat) / div, i % div === 0 ? 0.24 : 0.15, i % 2 ? 0.2 : -0.2);
    if (second) {
      const tones = [chord[0]! + 24, chord[2]! + 12, chord[1]! + 24, chord[2]! + 24];
      for (let i = 0; start + (i * beat) / 2 < end - 1e-6; i++) {
        const x = high(tones[i % 4]!);
        const t = start + (i * beat) / 2;
        place(s.music, x, t, 0.07, i % 2 ? 0.4 : -0.4);
        send(s, x, t, 0.05);
      }
    }
    // Low toms: big ones on 1 and 3 (the music ducks under them), small ones between; a roll into the second half.
    for (let step = 0; step < 16; step++) {
      const t = start + step * six;
      if (t >= end) break;
      if (inFill(s, t, 2)) {
        const x = step % 2 ? small : big;
        place(s.drums, x, t, 0.3 + 0.07 * (step % 8), step % 2 ? 0.3 : -0.3);
        send(s, x, t, 0.08);
        continue;
      }
      if (step === 0 || step === 8) {
        hit(s, big, t, step === 0 ? 0.9 : 0.75);
        send(s, big, t, 0.12);
      } else if (smallSteps.includes(step)) {
        place(s.drums, small, t, 0.4 * rng.range(0.85, 1.1), rng.range(-0.35, 0.35));
        send(s, small, t, 0.06);
      }
    }
  }
  riser(s, drop, drop, { gain: 0.24, lo: 800, hi: 7000, tone: [150, 900], toneGain: 0.1 });
  reverseCrash(s, drop, Math.min(drop, 1.8), 0.3);
  if (stinger - drop >= 2 * bar) {
    riser(s, stinger, bar, { gain: 0.16, lo: 1000, hi: 8000, tone: [200, 1200], toneGain: 0.06 });
    reverseCrash(s, stinger, Math.min(bar, 1.8), 0.25);
  }
  if (drop < stinger) place(s.drums, boom(s.noise, 1.5), drop, 0.6);
  crashes(s, 0.3);
  const ring = Math.max(0.3, s.tail);
  place(s.drums, boom(s.noise, Math.max(0.3, ring)), stinger, 0.9);
  send(s, big, stinger, 0.2);
  const r = homeRoot(p, key);
  const braam = sawChord(rng, [r + 12, r + 19, r + 24], ring, [-10, 0, 10], (t) => 250 + 1400 * Math.exp(-t / 0.6), 0.01, 0.05);
  env(braam, 0.001, stingerTau(s) * 1.5, 0.02);
  place(s.music, braam, stinger, 0.34);
  send(s, braam, stinger, 0.15);
}

function trap(s: Song, p: Progression, key: number): void {
  const { beat, drop, half, stinger, rng } = s;
  const six = beat / 4;
  const kick = kickDrum(s.noise, 55, 170, 0.022, 0.1, 0.25, 0.45);
  const snare = snareDrum(s.noise, 200, 0.12, 1500, 9000, 0.45);
  const clap = clapDrum(s.noise, 1000, 5000, 0.008, 0.06);
  const hat = hatDrum(s.noise, 0.04, 8000, 0.01);
  const hatO = hatDrum(s.noise, 0.25, 7000, 0.08);
  const patterns = [[0, 11], [0, 7, 10], [0, 3, 11, 14], [0, 10, 13], [0, 6, 11]];
  const kickA = rng.pick(patterns);
  const kickB = rng.pick(patterns);
  const rollBeat = rng.pick([1, 3]);
  const rollDiv = rng.pick([6, 8]);
  const glide = rng.pick([12, 7, 5]);
  const lines = [phrase(rng, [0, 2, 3, 6, 8, 10, 11, 14], 5), phrase(rng, [0, 2, 4, 6, 8, 10, 12, 14], 4)];
  const bright = cache((m) => bell(hz(m), 0.9, 3.5, 1.5, 0.45));
  const dark = cache((m) => svf(bell(hz(m), 0.9, 3.5, 0.5, 0.45), "low", 1400));
  const low = (m: number) => {
    let x = m;
    while (x < 28) x += 12;
    while (x > 40) x -= 12;
    return x;
  };
  const notes: { t: number; m: number; glide?: number }[] = [];
  for (const { k, start, length } of barsBefore(s)) {
    const end = Math.min(start + length, stinger);
    const chord = chordOf(p, k, key);
    const intro = start < drop;
    const second = after(start, half);
    place(s.music, sawChord(rng, chord.map((m) => m - 12), length + 0.3, [-6, 6], second ? 1100 : 700, 0.3, 0.3), start, 0.15);
    for (const h of lines[k % 2]!) {
      const t = start + h.step * six;
      if (t >= end) continue;
      const m = chord[h.tone % chord.length]! + 12;
      const x = intro ? dark(m) : bright(m);
      const pan = ((h.step % 4) - 1.5) * 0.15;
      place(s.music, x, t, 0.17 * h.vel, pan);
      send(s, x, t, 0.05);
      taps(s, x, t, 0.17 * h.vel, 0.45, 0.75 * beat, 0.32, 2);
      if (second && h.step % 4 === 0) place(s.music, bright(m + 12), t + 2 * six, 0.07 * h.vel, -pan);
    }
    if (intro) continue;
    // Kick and 808 together; the 808 rings until the next one.
    const root = low(rootOf(p, k, key));
    const before = notes.length;
    for (const step of k % 2 ? kickA : kickB) {
      const t = start + step * six;
      if (t >= end || inFill(s, t, 0.5)) continue;
      hit(s, kick, t, 0.8);
      notes.push({ t, m: root });
    }
    if (k % 2 === 0 && notes.length > before) notes.at(-1)!.glide = glide;
    // Snare and clap on 3: the half-time backbeat.
    const t3 = start + 2 * beat;
    if (t3 < end) {
      place(s.drums, snare, t3, 0.55);
      place(s.drums, clap, t3, 0.35, 0.1);
      send(s, snare, t3, 0.1);
    }
    // Hats: 8ths, a roll in one beat every other bar, 32nds in the last beat every fourth bar.
    for (let b = 0; b < 4; b++) {
      const tb = start + b * beat;
      if (tb >= end) break;
      if (inFill(s, tb)) {
        for (let i = 0; i < 6; i++) place(s.drums, hat, tb + (i * beat) / 6, 0.08 + 0.02 * i, 0.15);
        for (let i = 0; i < 8; i++) place(s.drums, snare, tb + (i * beat) / 8, 0.1 + 0.05 * i, -0.05);
        continue;
      }
      const roll = (b === rollBeat && k % 2 === 1) || (b === 3 && k % 4 === 0);
      const div = roll ? (b === 3 ? 8 : rollDiv) : 2;
      for (let i = 0; i < div; i++) {
        const t = tb + (i * beat) / div;
        if (t < end) place(s.drums, hat, t, roll ? 0.07 + (0.08 * i) / div : i ? 0.1 : 0.15, 0.15);
      }
    }
    if (k % 4 === 2 && start + 3.5 * beat < end) place(s.drums, hatO, start + 3.5 * beat, 0.12, -0.2);
  }
  // The last 808 before the fill dives an octave.
  const preFill = notes.filter((nt) => nt.t < half - 1e-6).at(-1);
  if (preFill && Number.isFinite(half) && preFill.glide === undefined) preFill.glide = -12;
  notes.forEach((nt, i) => {
    const next = Math.min(notes[i + 1]?.t ?? stinger, stinger);
    const dur = Math.max(0.05, next - nt.t);
    place(s.drums, note808(hz(nt.m), dur + 0.012, nt.glide === undefined ? undefined : hz(nt.m + nt.glide), dur * 0.55, 0.7), nt.t, 0.62);
  });
  for (let i = 0; i < 12; i++) place(s.drums, hat, drop - beat + (i * beat) / 12, 0.05 + (0.1 * i) / 12, 0.15);
  riser(s, drop, drop, { gain: 0.22, lo: 1500, hi: 7000, tone: [250, 1400], toneGain: 0.1 });
  crashes(s, 0.3);
  place(s.drums, kick, stinger, 0.9);
  place(s.drums, snare, stinger, 0.5);
  place(s.drums, clap, stinger, 0.35);
  const r = low(homeRoot(p, key));
  place(s.drums, note808(hz(r), Math.max(0.1, s.tail), hz(r - 12), Math.max(0.05, s.tail * 0.35), stingerTau(s) * 1.3), stinger, 0.62);
  for (const m of homeOf(p, key)) {
    const x = bell(hz(m + 12), Math.max(0.1, s.tail), 3.5, 1.2, stingerTau(s) * 1.2);
    place(s.music, x, stinger, 0.1);
    send(s, x, stinger, 0.08);
  }
}

function upbeat(s: Song, p: Progression, key: number): void {
  const { beat, bar, drop, half, stinger, rng } = s;
  const six = beat / 4;
  const kick = kickDrum(s.noise, 50, 140, 0.03, 0.2, 0.35, 0.35);
  const clap = clapDrum(s.noise, 1200, 6000, 0.008, 0.07);
  const snare = snareDrum(s.noise, 220, 0.1, 1800, 9000, 0.3);
  const hatO = hatDrum(s.noise, 0.12, 7000, 0.035);
  const shaker = shakerDrum(s.noise);
  for (const [i, b] of beatsBefore(s)) {
    if (!after(b, drop)) continue;
    hit(s, kick, b, 0.9);
    if (i % 4 === 1 || i % 4 === 3) {
      place(s.drums, clap, b, 0.5, 0.05);
      place(s.drums, snare, b, 0.25);
      send(s, clap, b, 0.1);
    }
    place(s.drums, hatO, b + beat / 2, 0.16, 0.2);
    [0.1, 0.05, 0.08, 0.05].forEach((v, j) => place(s.drums, shaker, b + j * six, v * rng.range(0.85, 1.1), -0.25));
  }
  // Claps build through the intro's last two beats; a clap and snare roll is the fill.
  for (let i = 0; i < 4; i++) place(s.drums, clap, drop - 2 * beat + (i * beat) / 2, 0.12 + 0.06 * i);
  for (let i = 0; i < 4; i++) place(s.drums, clap, half - beat + i * six, 0.2 + 0.08 * i);
  for (let i = 0; i < 4; i++) place(s.drums, snare, half - beat / 2 + (i * beat) / 8, 0.15 + 0.07 * i);
  crashes(s, 0.3);
  const rhythm = rng.pick([[0, 3, 6, 8, 11, 14], [0, 3, 6, 10, 12], [2, 6, 10, 14], [0, 4, 7, 10, 12, 14]]);
  const plucks = cache((k) => pluckChord(rng, chordOf(p, k, key), 0.3, 1, 0.2));
  const bass = cache((m) => {
    const x = new Float32Array(len(0.22));
    addSaw(x, hz(m), 0.6);
    addSine(x, hz(m), 0.5);
    return svf(env(x, 0.002, 0.1, 0.01), "low", 900);
  });
  const bells = cache((m) => glock(m));
  const melody = [phrase(rng, [0, 2, 4, 6, 8, 10, 12, 14], 4), phrase(rng, [0, 2, 3, 6, 8, 10, 14], 3)];
  for (const { k, start, length } of barsBefore(s)) {
    const end = Math.min(start + length, stinger);
    const intro = start < drop;
    const chord = chordOf(p, k, key);
    rhythm.forEach((step, j) => {
      const t = start + step * six;
      if (t >= end) return;
      const x = intro ? pluckChord(rng, chord, 0.3, 0.15 + 0.85 * ((t - start) / bar), 0.2) : plucks(k % p.chords.length);
      place(s.music, x, t, 0.22, j % 2 ? 0.25 : -0.25);
      taps(s, x, t, 0.22, 0.5, 0.75 * beat, 0.3, 2);
      send(s, x, t, 0.06);
    });
    if (intro) continue;
    const root = rootOf(p, k, key);
    for (let i = 0; i < 8; i++) {
      const t = start + (i * beat) / 2;
      if (t < end) place(s.music, bass(root + (i % 2 ? 12 : 0)), t, 0.45);
    }
    if (after(start, half)) {
      for (const h of melody[k % 2]!) {
        const t = start + h.step * six;
        if (t >= end) continue;
        const x = bells(chord[h.tone % chord.length]! + 12);
        place(s.music, x, t, 0.12 * h.vel, 0.3);
        taps(s, x, t, 0.12 * h.vel, 0.4, 0.75 * beat, 0.3, 2);
        send(s, x, t, 0.05);
      }
    }
  }
  riser(s, drop, drop, { gain: 0.22, lo: 2000, hi: 9000, tone: [300, 1500], toneGain: 0.1 });
  place(s.drums, kick, stinger, 0.95);
  place(s.drums, clap, stinger, 0.5);
  const stab = pluckChord(rng, homeOf(p, key).concat(homeOf(p, key)[0]! + 12), Math.max(0.05, s.tail), 1, stingerTau(s));
  place(s.music, stab, stinger, 0.3);
  send(s, stab, stinger, 0.12);
  place(s.music, glock(homeOf(p, key)[0]! + 24), stinger, 0.12, 0.2);
}

interface Style {
  play: (s: Song, p: Progression, key: number) => void;
  /** Sidechain depth (0-1) and recovery time constant in seconds. */
  duck: [number, number];
  /** Reverb RT60 in seconds, damping (0-1) and return level. */
  reverb: [number, number, number];
  /** Saturation drive. */
  drive: number;
  /** Master low-pass, Hz. */
  warm?: number;
}

const STYLES: Record<MusicMood, Style> = {
  "tech-house": { play: techHouse, duck: [0.65, 0.09], reverb: [1.2, 0.4, 0.2], drive: 1.3 },
  lofi: { play: lofi, duck: [0.3, 0.12], reverb: [1.6, 0.5, 0.35], drive: 1.4, warm: 12000 },
  cinematic: { play: cinematic, duck: [0.35, 0.18], reverb: [2.6, 0.35, 0.4], drive: 1.1 },
  trap: { play: trap, duck: [0.45, 0.09], reverb: [1.4, 0.4, 0.3], drive: 1.5 },
  upbeat: { play: upbeat, duck: [0.5, 0.1], reverb: [1.2, 0.3, 0.25], drive: 1.3 },
};

// ---------------------------------------------------------------------------
// Effects and mastering
// ---------------------------------------------------------------------------

/** A Schroeder reverb (parallel damped combs, then two allpasses) from the send into the music bus. */
function reverb(s: Song, rt60: number, damp: number, gain: number): void {
  const x = s.send;
  const n = x.length;
  const wet = new Float32Array(n);
  for (const [out, spread] of [[s.music.l, 0], [s.music.r, 23]] as const) {
    wet.fill(0);
    for (const ms of [29.7, 33.3, 37.1, 41.1, 43.7, 47.9]) {
      const d = Math.round((ms / 1000) * SR) + spread;
      const g = Math.pow(10, (-3 * d) / SR / rt60);
      const line = new Float32Array(d);
      let k = 0;
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const y = line[k]!;
        lp = y + damp * (lp - y);
        line[k] = x[i]! + g * lp;
        wet[i] = wet[i]! + y;
        if (++k === d) k = 0;
      }
    }
    for (const ms of [5, 1.7]) {
      const d = Math.round((ms / 1000) * SR) + (spread >> 2);
      const line = new Float32Array(d);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const v = wet[i]!;
        const y = line[k]! - 0.7 * v;
        line[k] = v + 0.7 * y;
        wet[i] = y;
        if (++k === d) k = 0;
      }
    }
    const g = gain / 6;
    for (let i = 0; i < n; i++) out[i] = out[i]! + wet[i]! * g;
  }
}

/** Lowers the music under a kick and lets it recover (beatbed.py's sidechain). */
function duck(b: Bus, at: number, depth: number, tau: number): void {
  const i0 = Math.round(at * SR);
  const n = b.l.length;
  if (i0 < 0 || i0 >= n) return;
  const m = Math.min(n - i0, len(5 * tau));
  const attack = len(0.003);
  for (let j = 0; j < m; j++) {
    const g = 1 - depth * Math.min(1, j / attack) * Math.exp(-j / SR / tau);
    b.l[i0 + j] = b.l[i0 + j]! * g;
    b.r[i0 + j] = b.r[i0 + j]! * g;
  }
}

/** Integrated loudness, ITU-R BS.1770-4: K-weighting, 400 ms blocks every 100 ms, absolute and relative gates. */
export function integratedLoudness(l: Float32Array, r: Float32Array, rate = SR): number {
  // K-weighting for any rate, from the filters' analogue design (as in libebur128).
  let K = Math.tan((Math.PI * 1681.974450955533) / rate);
  let Q = 0.7071752369554196;
  const Vh = Math.pow(10, 3.999843853973347 / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1 = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] as const;
  K = Math.tan((Math.PI * 38.13547087602444) / rate);
  Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  const s2 = [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] as const;
  const step = Math.round(0.1 * rate);
  const quarters = Math.floor(l.length / step);
  if (quarters < 4) return -Infinity;
  const q = new Float64Array(quarters);
  for (const x of [l, r]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let j = 0; j < quarters; j++) {
      let sum = 0;
      for (let i = j * step, end = i + step; i < end; i++) {
        const v = x[i]!;
        const y = s1[0] * v + s1[1] * x1 + s1[2] * x2 - s1[3] * y1 - s1[4] * y2;
        x2 = x1;
        x1 = v;
        const z = y - 2 * y1 + y2 - s2[3] * z1 - s2[4] * z2;
        y2 = y1;
        y1 = y;
        z2 = z1;
        z1 = z;
        sum += z * z;
      }
      q[j] = q[j]! + sum;
    }
  }
  const blocks: number[] = [];
  for (let j = 0; j + 4 <= quarters; j++) blocks.push((q[j]! + q[j + 1]! + q[j + 2]! + q[j + 3]!) / (4 * step));
  const lufs = (z: number) => -0.691 + 10 * Math.log10(z);
  const mean = (zs: number[]) => zs.reduce((a, b) => a + b, 0) / zs.length;
  const loud = blocks.filter((z) => z > 0 && lufs(z) > -70);
  if (!loud.length) return -Infinity;
  const gate = lufs(mean(loud)) - 10;
  return lufs(mean(loud.filter((z) => lufs(z) > gate)));
}

/**
 * Applies `gain`, then a look-ahead peak limiter: the gain reaches what each
 * peak needs exactly at the peak (a 2.5 ms minimum, then a 2.5 ms average)
 * and recovers over about 60 ms. No sample ends above `ceiling`.
 */
function limit(l: Float32Array, r: Float32Array, peaks: Float32Array, gain: number, ceiling: number, out: Bus, need: Float32Array, low: Float32Array): void {
  const n = l.length;
  const look = len(0.0025);
  for (let i = 0; i < n; i++) {
    const p = peaks[i]! * gain;
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // Minimum over [i, i + look), with a monotonic queue of indices in a ring.
  const cap = look + 1;
  const ring = new Int32Array(cap);
  let head = 0;
  let size = 0;
  for (let i = n - 1; i >= 0; i--) {
    const v = need[i]!;
    while (size > 0 && need[ring[(head + size - 1) % cap]!]! >= v) size--;
    ring[(head + size) % cap] = i;
    size++;
    while (ring[head]! >= i + look) {
      head = (head + 1) % cap;
      size--;
    }
    low[i] = need[ring[head]!]!;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += low[i]!;
    if (i >= look) sum -= low[i - look]!;
    need[i] = sum / Math.min(i + 1, look);
  }
  const rel = Math.exp(-1 / (0.06 * SR));
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = Math.min(need[i]!, 1 - (1 - g) * rel);
    out.l[i] = Math.max(-ceiling, Math.min(ceiling, l[i]! * gain * g));
    out.r[i] = Math.max(-ceiling, Math.min(ceiling, r[i]! * gain * g));
  }
}

/**
 * Each frame's peak including the peaks between it and the next frame, the
 * louder channel: 4x oversampling with a 16-tap windowed sinc, an estimate
 * of the true peak (BS.1770 Annex 2) that the limiter keeps under its ceiling.
 */
function truePeaks(l: Float32Array, r: Float32Array): Float32Array {
  const n = l.length;
  const taps = 8;
  const phases = [0.25, 0.5, 0.75].map((f) => {
    const h = new Float64Array(2 * taps);
    let sum = 0;
    for (let j = 0; j < 2 * taps; j++) {
      const t = j - (taps - 1) - f;
      h[j] = ((Math.sin(Math.PI * t) / (Math.PI * t)) * (1 + Math.cos((Math.PI * t) / (taps + 0.5)))) / 2;
      sum += h[j]!;
    }
    return h.map((v) => v / sum);
  });
  const out = new Float32Array(n);
  for (const x of [l, r]) {
    for (let i = 0; i < n; i++) {
      let p = Math.abs(x[i]!);
      if (i >= taps - 1 && i + taps < n) {
        const o = i - taps + 1;
        for (const h of phases) {
          let v = 0;
          for (let j = 0; j < 2 * taps; j++) v += h[j]! * x[o + j]!;
          if (Math.abs(v) > p) p = Math.abs(v);
        }
      }
      if (p > out[i]!) out[i] = p;
    }
  }
  return out;
}

/** Sums the buses, saturates, fades the end and brings the bed to the target loudness under the ceiling. */
function master(s: Song, style: Style): Bus {
  const { l, r } = s.drums;
  const n = s.n;
  for (let i = 0; i < n; i++) {
    l[i] = l[i]! + s.music.l[i]!;
    r[i] = r[i]! + s.music.r[i]!;
  }
  for (const ch of [l, r]) {
    svf(ch, "high", 25);
    if (style.warm) svf(ch, "low", style.warm);
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
  if (peak > 0) {
    const t = Math.tanh(style.drive);
    for (const ch of [l, r]) for (let i = 0; i < n; i++) ch[i] = Math.tanh((style.drive * ch[i]!) / peak) / t;
  }
  const fade = len(Math.min(0.4, Math.max(0.01, s.tail * 0.5)));
  for (let j = 0; j < fade; j++) {
    const i = n - fade + j;
    if (i < 0) continue;
    const g = 0.5 + 0.5 * Math.cos((Math.PI * (j + 1)) / fade);
    l[i] = l[i]! * g;
    r[i] = r[i]! * g;
  }
  const out: Bus = { l: new Float32Array(n), r: new Float32Array(n) };
  const need = new Float32Array(n);
  const low = new Float32Array(n);
  const start = integratedLoudness(l, r);
  if (!Number.isFinite(start)) return { l, r };
  const peaks = truePeaks(l, r);
  // Gain in dB against loudness after the limiter: a secant search, a few rounds.
  let x0 = TARGET_LUFS - start;
  limit(l, r, peaks, Math.pow(10, x0 / 20), CEILING, out, need, low);
  let y0 = integratedLoudness(out.l, out.r);
  let x1 = x0 + (TARGET_LUFS - y0);
  for (let round = 0; round < 6 && Math.abs(y0 - TARGET_LUFS) > 0.05; round++) {
    limit(l, r, peaks, Math.pow(10, x1 / 20), CEILING, out, need, low);
    const y1 = integratedLoudness(out.l, out.r);
    if (Math.abs(y1 - TARGET_LUFS) <= 0.05) break;
    const slope = Math.abs(y1 - y0) > 1e-6 ? (x1 - x0) / (y1 - y0) : 1;
    x0 = x1;
    y0 = y1;
    x1 = x1 + Math.max(-6, Math.min(6, (TARGET_LUFS - y1) * Math.max(0.5, Math.min(4, slope))));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function settle(opts: MusicBedOptions): { seconds: number; mood: MusicMood; bpm: number; stinger: number; seed: number } {
  const seconds = opts.seconds;
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 1 || seconds > MAX_SECONDS) throw new RangeError(`seconds must be between 1 and ${MAX_SECONDS}`);
  const mood = opts.mood ?? "tech-house";
  const preset = MUSIC_MOODS.find((m) => m.id === mood);
  if (!preset) throw new RangeError(`Unknown mood "${String(mood)}". Moods: ${MUSIC_MOODS.map((m) => m.id).join(", ")}`);
  const bpm = opts.bpm ?? preset.bpm;
  if (typeof bpm !== "number" || !Number.isFinite(bpm) || bpm < 60 || bpm > 200) throw new RangeError("bpm must be between 60 and 200");
  const stinger = opts.stinger ?? Math.max(0, seconds - 0.8);
  if (typeof stinger !== "number" || !Number.isFinite(stinger) || stinger < 0 || stinger > seconds) throw new RangeError("stinger must be between 0 and seconds");
  const seed = opts.seed ?? 7;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError("seed must be a whole number from 0 to 4294967295");
  return { seconds, mood, bpm, stinger, seed };
}

/** Renders an original music bed for a mood, with its beat grid. Same options and seed, same samples. */
export function renderMusicBed(opts: MusicBedOptions): { left: Float32Array; right: Float32Array; sampleRate: number; grid: MusicGrid } {
  const o = settle(opts);
  const beat = 60 / o.bpm;
  const bar = 4 * beat;
  const n = len(o.seconds);
  const drop = Math.min(bar, o.stinger);
  const groove = Math.floor((o.stinger - drop) / bar + 1e-9);
  const s: Song = {
    bpm: o.bpm,
    beat,
    bar,
    n,
    drop,
    half: groove >= 2 ? drop + Math.round(groove / 2) * bar : Infinity,
    stinger: o.stinger,
    tail: o.seconds - o.stinger,
    rng: new Rng(o.seed, 1),
    noise: new Rng(o.seed, 2),
    drums: { l: new Float32Array(n), r: new Float32Array(n) },
    music: { l: new Float32Array(n), r: new Float32Array(n) },
    send: new Float32Array(n),
    kicks: [],
  };
  const style = STYLES[o.mood];
  const progression = s.rng.pick(PROGRESSIONS[o.mood]);
  style.play(s, progression, s.rng.pick(KEYS[o.mood]));
  reverb(s, ...style.reverb);
  for (const t of s.kicks) duck(s.music, t, style.duck[0], style.duck[1]);
  const out = master(s, style);
  const beats: number[] = [];
  for (let i = 0; i * beat <= o.stinger + 1e-9; i++) beats.push(round4(i * beat));
  return {
    left: out.l,
    right: out.r,
    sampleRate: SR,
    grid: { bpm: o.bpm, beats, downbeats: beats.filter((_, i) => i % 4 === 0), drop: round4(drop), stinger: round4(o.stinger), seconds: n / SR, seed: o.seed, mood: o.mood },
  };
}

/** A 16-bit PCM stereo WAV file's bytes. */
function wav16(left: Float32Array, right: Float32Array, rate: number): Uint8Array {
  const frames = left.length;
  const bytes = frames * 4;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + bytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, bytes, true);
  const pcm = (x: number) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
  for (let i = 0, o = 44; i < frames; i++, o += 4) {
    v.setInt16(o, pcm(left[i]!), true);
    v.setInt16(o + 2, pcm(right[i]!), true);
  }
  return new Uint8Array(buf);
}

/** Renders a music bed and writes it as a 44.1 kHz 16-bit stereo WAV (creating the folder). Returns the beat grid. */
export async function writeMusicBed(file: string, opts: MusicBedOptions): Promise<MusicGrid> {
  const { left, right, sampleRate, grid } = renderMusicBed(opts);
  await mkdir(path.dirname(path.resolve(file)), { recursive: true });
  await writeFile(file, wav16(left, right, sampleRate));
  return grid;
}
