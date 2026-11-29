import path from "node:path";
import { Canvas, GlobalFonts } from "@napi-rs/canvas";
import { findLibraryFont } from "@layerstage/fonts";
import type { Ctx2D } from "@layerstage/render";
import { expect, it } from "vitest";
import { fitCaptionText } from "../src/caption-fit.ts";
import { fontsDir } from "../src/fonts.ts";

it("fits wrapped captions with the actual bundled font while keeping short captions at their intended size", () => {
  const library = fontsDir()!;
  const font = findLibraryFont("Montserrat ExtraBold")!;
  const narrowFont = findLibraryFont("Bebas Neue")!;
  const family = "layerstage-caption-fit-montserrat";
  const narrowFamily = "layerstage-caption-fit-bebas";
  expect(GlobalFonts.registerFromPath(path.join(library, font.file), family)).toBeTruthy();
  expect(GlobalFonts.registerFromPath(path.join(library, narrowFont.file), narrowFamily)).toBeTruthy();
  const ctx = new Canvas(1, 1).getContext("2d") as unknown as Ctx2D;
  const text = "ONE SERIOUSLY POWERFUL WORKFLOW";
  const portrait = fitCaptionText(ctx, { text, fontFamily: family, width: 1080 * .84, height: 1920 * .1, maxSize: 80, minSize: 40 });
  expect(portrait.fits).toBe(true);
  expect(portrait.size).toBeLessThan(80);
  expect(portrait.layout.lines).toHaveLength(2);
  expect(fitCaptionText(ctx, { text, fontFamily: family, width: 1080 * .84, height: 1920 * .1, maxSize: portrait.size + 1, minSize: portrait.size + 1 }).fits).toBe(false);

  for (const [height, maxSize] of [[1350, 74], [1080, 59]] as const) {
    const fitted = fitCaptionText(ctx, { text, fontFamily: family, width: 1080 * .84, height: height * .1, maxSize, minSize: 40 });
    expect(fitted.fits).toBe(true);
    expect(fitted.size).toBeLessThan(maxSize);
    expect(fitted.layout.overflow).toBe(false);
    expect(fitted.layout.lines.length * fitted.layout.lineHeight).toBeLessThanOrEqual(height * .1 + .5);
    expect(fitCaptionText(ctx, { text: "CUT", fontFamily: family, width: 1080 * .84, height: height * .1, maxSize, minSize: 40 }).size).toBe(maxSize);
  }

  const narrow = fitCaptionText(ctx, { text, fontFamily: narrowFamily, width: 1080 * .84, height: 108, maxSize: 59, minSize: 40 });
  expect(narrow.fits).toBe(true);
  expect(narrow.size).toBe(59);
  const impossible = fitCaptionText(ctx, { text, fontFamily: family, width: 100, height: 30, maxSize: 80, minSize: 40 });
  expect(impossible).toMatchObject({ size: 40, fits: false });
  expect(impossible.layout.overflow).toBe(true);
});
