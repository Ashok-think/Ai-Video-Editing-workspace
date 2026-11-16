/**
 * Beat detection for cutting video to music. Works on mono samples, so the
 * editor (WebAudio) and the exporter (FFmpeg) share it.
 *
 * 1. Onset strength: the rise in loudness from one short frame (about 12 ms
 *    apart) to the next, in the full signal and in its high frequencies
 *    (first difference), where drums and claps show most.
 * 2. Tempo: the lag at which the onset curve repeats best (autocorrelation)
 *    between 70 and 180 BPM, gently preferring tempos near 120.
 * 3. Beats: the grid at that tempo with the most onset energy on it, each beat
 *    nudged to the nearest local peak.
 */

export interface BeatAnalysis {
  bpm: number;
  /** Beat times in seconds. */
  beats: number[];
  /** Onset strength at each beat, 0 to 1: high values are hits worth cutting on. */
  strength: number[];
  duration: number;
}

export function detectBeats(samples: Float32Array, sampleRate: number): BeatAnalysis {
  const duration = samples.length / sampleRate;
  const hop = Math.max(1, Math.round(sampleRate * 0.0116));
  const size = hop * 2;
  const frames = Math.max(0, Math.floor((samples.length - size) / hop));
  if (frames < 8) return { bpm: 120, beats: [], strength: [], duration };
  const full = new Float32Array(frames);
  const high = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    let d = 0;
    const o = f * hop;
    for (let i = 0; i < size; i++) {
      const v = samples[o + i]!;
      e += v * v;
      const prev = i > 0 ? samples[o + i - 1]! : v;
      d += (v - prev) * (v - prev);
    }
    full[f] = Math.log1p(1000 * (e / size));
    high[f] = Math.log1p(1000 * (d / size));
  }
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f++) onset[f] = Math.max(0, full[f]! - full[f - 1]!) + 1.5 * Math.max(0, high[f]! - high[f - 1]!);
  // Remove the slow trend so loud sections do not dominate.
  const local = movingAverage(onset, Math.round(1 / 0.0116 / 2));
  let max = 0;
  for (let f = 0; f < frames; f++) {
    onset[f] = Math.max(0, onset[f]! - local[f]!);
    max = Math.max(max, onset[f]!);
  }
  if (max <= 0) return { bpm: 120, beats: evenGrid(duration, 0.5), strength: evenGrid(duration, 0.5).map(() => 0), duration };
  for (let f = 0; f < frames; f++) onset[f] = onset[f]! / max;

  const fps = sampleRate / hop;
  // For the tempo, a slightly blurred curve: a hit then lines up with lags that are not whole frames.
  const smooth = new Float32Array(frames);
  for (let f = 0; f < frames; f++) smooth[f] = 0.25 * (onset[f - 2] ?? 0) + 0.5 * (onset[f - 1] ?? 0) + onset[f]! + 0.5 * (onset[f + 1] ?? 0) + 0.25 * (onset[f + 2] ?? 0);
  const minLag = Math.floor((fps * 60) / 180);
  const maxLag = Math.ceil((fps * 60) / 70);
  let bestLag = Math.round((fps * 60) / 120);
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag && lag < frames / 2; lag++) {
    let sum = 0;
    for (let f = lag; f < frames; f++) sum += smooth[f]! * smooth[f - lag]!;
    const bpm = (fps * 60) / lag;
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    const score = (sum / (frames - lag)) * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  // Accents every other beat make half the tempo look best. When the curve repeats
  // almost as well at half the lag, the faster tempo is the real one.
  const ac = (l: number) => {
    let sum = 0;
    for (let f = l; f < frames; f++) sum += smooth[f]! * smooth[f - l]!;
    return sum / Math.max(1, frames - l);
  };
  const half = Math.round(bestLag / 2);
  if (half >= minLag && Math.max(ac(half - 1), ac(half), ac(half + 1)) >= 0.6 * ac(bestLag)) bestLag = [half - 1, half, half + 1].reduce((a, b) => (ac(b) > ac(a) ? b : a));
  // Fine lag between whole frames, from the autocorrelation peak.
  const lag = refineLag(smooth, bestLag);
  let bestPhase = 0;
  let phaseScore = -Infinity;
  for (let phase = 0; phase < lag; phase++) {
    let sum = 0;
    for (let t = phase; t < frames; t += lag) sum += onset[Math.round(t)] ?? 0;
    if (sum > phaseScore) {
      phaseScore = sum;
      bestPhase = phase;
    }
  }
  const beats: number[] = [];
  const strength: number[] = [];
  const reach = Math.max(1, Math.round(lag / 8));
  for (let t = bestPhase; t < frames; t += lag) {
    const c = Math.round(t);
    let peak = c;
    for (let i = Math.max(0, c - reach); i <= Math.min(frames - 1, c + reach); i++) if (onset[i]! > onset[peak]!) peak = i;
    beats.push(Math.round(((peak * hop + hop) / sampleRate) * 1000) / 1000);
    strength.push(Math.round(onset[peak]! * 1000) / 1000);
  }
  return { bpm: Math.round(((fps * 60) / lag) * 10) / 10, beats, strength, duration };
}

function movingAverage(x: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(x.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < Math.min(x.length, radius); i++) (sum += x[i]!), count++;
  for (let i = 0; i < x.length; i++) {
    const add = i + radius;
    const drop = i - radius - 1;
    if (add < x.length) (sum += x[add]!), count++;
    if (drop >= 0) (sum -= x[drop]!), count--;
    out[i] = sum / Math.max(1, count);
  }
  return out;
}

function refineLag(onset: Float32Array, lag: number): number {
  // Called with the blurred curve.
  const ac = (l: number) => {
    let s = 0;
    for (let f = l; f < onset.length; f++) s += onset[f]! * onset[f - l]!;
    return s / Math.max(1, onset.length - l);
  };
  const a = ac(lag - 1);
  const b = ac(lag);
  const c = ac(lag + 1);
  const denom = a - 2 * b + c;
  const shift = denom < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
  return lag + shift;
}

function evenGrid(duration: number, step: number): number[] {
  const out: number[] = [];
  for (let t = step; t < duration; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
}
