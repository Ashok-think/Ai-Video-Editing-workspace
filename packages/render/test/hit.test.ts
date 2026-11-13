import { describe, expect, it } from "vitest";
import type { DisplayList, DisplayRect } from "@layerstage/core";
import { fitRects, hitTest, itemContains } from "../src/index.ts";

const rect = (node_id: string, x: number, y: number, w: number, h: number, rotation = 0): DisplayRect => ({
  type: "rect",
  node_id,
  name: node_id,
  x,
  y,
  width: w,
  height: h,
  rotation,
  opacity: 1,
  fill: "#000000",
  radius: 0,
});

describe("hit testing", () => {
  const list: DisplayList = {
    composition_id: "c",
    width: 1000,
    height: 1000,
    background: "#ffffff",
    tick: 0,
    items: [rect("bottom", 0, 0, 1000, 1000), rect("top", 100, 100, 200, 100)],
  };

  it("returns the topmost item", () => {
    expect(hitTest(list, 150, 150)?.node_id).toBe("top");
    expect(hitTest(list, 900, 900)?.node_id).toBe("bottom");
    expect(hitTest(list, 1500, 10)).toBeUndefined();
  });

  it("clicks through skipped (locked) items", () => {
    expect(hitTest(list, 150, 150, new Set(["top"]))?.node_id).toBe("bottom");
  });

  it("respects rotation", () => {
    const r = rect("r", 0, 0, 200, 20, 90);
    // Rotated 90 degrees about (100, 10), the box now spans x 90..110, y -90..110.
    expect(itemContains(r, 100, 100)).toBe(true);
    expect(itemContains(r, 190, 10)).toBe(false);
  });
});

describe("image fit", () => {
  it("contain letterboxes, cover crops, fill stretches", () => {
    expect(fitRects("contain", 200, 100, 100, 100)).toMatchObject({ dx: 0, dy: 25, dw: 100, dh: 50 });
    expect(fitRects("cover", 200, 100, 100, 100)).toMatchObject({ sx: 50, sy: 0, sw: 100, sh: 100, dw: 100, dh: 100 });
    expect(fitRects("fill", 200, 100, 100, 100)).toMatchObject({ sw: 200, sh: 100, dw: 100, dh: 100 });
  });
});
