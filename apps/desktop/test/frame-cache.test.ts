import { describe, expect, it } from "vitest";
import { cachedFrame, rememberFrame, type CachedFrame } from "../src/renderer/src/frame-cache.ts";

const img = (n: number) => ({ width: 270, height: 480, n }) as unknown as CachedFrame["image"];

describe("scrub frame cache", () => {
  it("finds the frame shown at a time: exact between neighbouring frames, nearest otherwise", () => {
    const url = "blob:test-1";
    // Every frame (30 fps) from 2.0 to 2.2 s, and a quick-pass frame at 5 s.
    for (let i = 0; i <= 6; i++) rememberFrame(url, { t: 2 + i / 30, image: img(i), dense: true });
    rememberFrame(url, { t: 5, image: img(99), dense: false });

    const mid = cachedFrame(url, 2 + 2.5 / 30)!;
    expect(mid.exact).toBe(true);
    expect((mid.frame.image as unknown as { n: number }).n).toBe(2);

    // Exactly on a frame.
    expect((cachedFrame(url, 2 + 4 / 30)!.frame.image as unknown as { n: number }).n).toBe(4);

    // Far from dense frames: the nearest one, marked not exact.
    const far = cachedFrame(url, 4.8)!;
    expect(far.exact).toBe(false);
    expect(far.frame.t).toBe(5);
    expect(cachedFrame(url, 0.5)!.exact).toBe(false);
    expect(cachedFrame("blob:nothing", 1)).toBeUndefined();
  });

  it("keeps one copy per frame, and a dense copy replaces a quick-pass copy", () => {
    const url = "blob:test-2";
    rememberFrame(url, { t: 1, image: img(1), dense: false });
    rememberFrame(url, { t: 1.0002, image: img(2), dense: true });
    rememberFrame(url, { t: 1.0003, image: img(3), dense: false });
    const hit = cachedFrame(url, 1)!;
    expect((hit.frame.image as unknown as { n: number }).n).toBe(2);
    expect(hit.frame.dense).toBe(true);
  });
});
