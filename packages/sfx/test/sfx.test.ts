import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SFX_LIBRARY, findSound } from "../src/index.ts";

describe("sound effects", () => {
  it("ships every listed sound as a real WAV with sound in it", () => {
    expect(SFX_LIBRARY.length).toBeGreaterThanOrEqual(6);
    for (const s of SFX_LIBRARY) {
      const b = readFileSync(path.resolve(import.meta.dirname, "..", s.file));
      expect(b.subarray(0, 4).toString(), s.id).toBe("RIFF");
      expect(b.length, s.id).toBe(s.bytes);
      let peak = 0;
      for (let i = 44; i < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i)));
      expect(peak, s.id).toBeGreaterThan(10000);
      expect((b.length - 44) / 2 / 44100, s.id).toBeCloseTo(s.seconds, 2);
    }
  });
  it("finds sounds by id or name", () => {
    expect(findSound("Impact")?.id).toBe("impact");
    expect(findSound("sound-riser")?.id).toBe("riser");
    expect(findSound("laser")).toBeUndefined();
  });
});
