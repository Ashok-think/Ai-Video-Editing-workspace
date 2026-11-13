import { describe, expect, it } from "vitest";
import {
  TICKS_PER_SECOND,
  frameCount,
  frameToTicks,
  isSupportedFrameRate,
  sampleToTicks,
  snapToFrame,
  ticksPerFrame,
  ticksToFrame,
} from "../src/index.ts";

describe("tick timebase (C6)", () => {
  it("represents common and NTSC frame rates exactly", () => {
    for (const fps of [
      { num: 24, den: 1 },
      { num: 25, den: 1 },
      { num: 30, den: 1 },
      { num: 50, den: 1 },
      { num: 60, den: 1 },
      { num: 120, den: 1 },
      { num: 24000, den: 1001 },
      { num: 30000, den: 1001 },
      { num: 60000, den: 1001 },
    ]) {
      expect(isSupportedFrameRate(fps), `${fps.num}/${fps.den}`).toBe(true);
      expect(Number.isInteger(ticksPerFrame(fps))).toBe(true);
    }
  });

  it("represents 44.1 and 48 kHz audio samples exactly", () => {
    expect(sampleToTicks(44100, 44100)).toBe(TICKS_PER_SECOND);
    expect(sampleToTicks(48000, 48000)).toBe(TICKS_PER_SECOND);
  });

  it("rejects rates that cannot be represented, instead of rounding", () => {
    expect(isSupportedFrameRate({ num: 7, den: 3 })).toBe(true);
    expect(isSupportedFrameRate({ num: 1, den: 0 })).toBe(false);
    expect(isSupportedFrameRate({ num: 1_000_003, den: 1 })).toBe(false);
  });

  it("does not drift over an hour of NTSC frames", () => {
    const fps = { num: 30000, den: 1001 };
    const frames = Math.floor((3600 * 30000) / 1001);
    for (let f = 0; f <= frames; f += 997) {
      expect(ticksToFrame(frameToTicks(f, fps), fps)).toBe(f);
    }
    // 8 s at 30 fps is exactly 240 frames.
    expect(frameCount(8 * TICKS_PER_SECOND, { num: 30, den: 1 })).toBe(240);
  });

  it("snaps arbitrary times to frame boundaries", () => {
    const fps = { num: 30, den: 1 };
    const tpf = ticksPerFrame(fps);
    expect(snapToFrame(tpf * 10 + tpf / 3, fps)).toBe(tpf * 10);
    expect(snapToFrame(tpf * 10 + (tpf * 2) / 3, fps)).toBe(tpf * 11);
  });
});
