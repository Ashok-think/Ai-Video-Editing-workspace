import { describe, expect, it } from "vitest";
import { parseRange } from "../src/main/range.ts";

describe("asset protocol byte ranges", () => {
  it("parses the ranges video and audio elements send", () => {
    expect(parseRange("bytes=0-", 1000)).toEqual([0, 999]);
    expect(parseRange("bytes=100-199", 1000)).toEqual([100, 199]);
    expect(parseRange("bytes=900-5000", 1000)).toEqual([900, 999]);
    expect(parseRange("bytes=-100", 1000)).toEqual([900, 999]);
    expect(parseRange("bytes=-5000", 1000)).toEqual([0, 999]);
  });

  it("serves the whole file without a range and rejects unsatisfiable ones", () => {
    expect(parseRange(null, 1000)).toBeUndefined();
    expect(parseRange("bytes=-", 1000)).toBeUndefined();
    // Multiple ranges are answered with the whole file.
    expect(parseRange("bytes=0-1,5-6", 1000)).toBeUndefined();
    expect(parseRange("bytes=1000-", 1000)).toBe("invalid");
    expect(parseRange("bytes=500-100", 1000)).toBe("invalid");
    expect(parseRange("bytes=-0", 1000)).toBe("invalid");
  });
});
