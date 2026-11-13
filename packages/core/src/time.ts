/**
 * Time model (audit correction C6).
 *
 * All stored times are integer ticks. One tick is 1/705,600,000 s (a "flick").
 * That rate divides evenly by every common video frame duration, including
 * the NTSC rates 24000/1001, 30000/1001 and 60000/1001, and by the common audio
 * sample rates 44,100 and 48,000 Hz. Integer ticks therefore never drift when
 * a clip is trimmed, moved or exported repeatedly. Seconds are only derived for
 * display.
 */

export const TICKS_PER_SECOND = 705_600_000;

/** Largest duration we accept: one hour. Keeps tick math far below 2^53. */
export const MAX_DURATION_TICKS = 3600 * TICKS_PER_SECOND;

export interface Rational {
  num: number;
  den: number;
}

export class TimebaseError extends Error {
  override name = "TimebaseError";
}

/** Ticks per frame for a frame rate, or throws if the rate is not representable exactly. */
export function ticksPerFrame(fps: Rational): number {
  if (!Number.isInteger(fps.num) || !Number.isInteger(fps.den) || fps.num <= 0 || fps.den <= 0) {
    throw new TimebaseError(`Frame rate must be a positive integer ratio, got ${fps.num}/${fps.den}`);
  }
  const ticks = (TICKS_PER_SECOND * fps.den) / fps.num;
  if (!Number.isInteger(ticks)) {
    throw new TimebaseError(`Frame rate ${fps.num}/${fps.den} is not exactly representable in ticks`);
  }
  return ticks;
}

export function isSupportedFrameRate(fps: Rational): boolean {
  try {
    ticksPerFrame(fps);
    return true;
  } catch {
    return false;
  }
}

export function frameToTicks(frame: number, fps: Rational): number {
  return frame * ticksPerFrame(fps);
}

/** Frame index that is showing at a tick (floor). */
export function ticksToFrame(ticks: number, fps: Rational): number {
  return Math.floor(ticks / ticksPerFrame(fps));
}

/** Number of frames needed to cover a duration. */
export function frameCount(durationTicks: number, fps: Rational): number {
  return Math.ceil(durationTicks / ticksPerFrame(fps));
}

export function isFrameAligned(ticks: number, fps: Rational): boolean {
  return ticks % ticksPerFrame(fps) === 0;
}

/** Converts display seconds to ticks. Only for user input and agent convenience. */
export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}

export function ticksToSeconds(ticks: number): number {
  return ticks / TICKS_PER_SECOND;
}

/** Snaps a tick value to the nearest frame boundary. */
export function snapToFrame(ticks: number, fps: Rational): number {
  const tpf = ticksPerFrame(fps);
  return Math.round(ticks / tpf) * tpf;
}

/** Ticks for an audio sample index, or throws if the sample rate is not exactly representable. */
export function sampleToTicks(sample: number, sampleRate: number): number {
  const perSample = TICKS_PER_SECOND / sampleRate;
  if (!Number.isInteger(perSample)) {
    throw new TimebaseError(`Sample rate ${sampleRate} is not exactly representable in ticks`);
  }
  return sample * perSample;
}

export function formatTimecode(ticks: number, fps: Rational): string {
  const frame = ticksToFrame(ticks, fps);
  const fpsRounded = Math.round(fps.num / fps.den);
  const totalSeconds = Math.floor(frame / fpsRounded);
  const ff = frame % fpsRounded;
  const ss = totalSeconds % 60;
  const mm = Math.floor(totalSeconds / 60);
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}:${String(ff).padStart(2, "0")}`;
}
