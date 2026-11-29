import type { DisplayText } from "@layerstage/core";
import { layoutText, type Ctx2D, type TextLayout } from "@layerstage/render";

export interface CaptionFitInput {
  text: string;
  /** The alias registered for the exact font asset used by the exported text. */
  fontFamily: string;
  width: number;
  height: number;
  maxSize: number;
  /** Smallest acceptable size. Defaults to 65 percent of maxSize. */
  minSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
}

export interface CaptionFitResult {
  size: number;
  /** False when the text still needs a larger box or a shorter caption. */
  fits: boolean;
  layout: TextLayout;
}

/**
 * Uses the shared native text layout and an already registered project font.
 * Returns the largest whole-pixel size that fits, bounded by minSize. The
 * caller decides how to handle a caption that cannot fit at the minimum.
 */
export function fitCaptionText(ctx: Ctx2D, input: CaptionFitInput): CaptionFitResult {
  const maxSize = Math.floor(input.maxSize);
  const minSize = Math.ceil(input.minSize ?? maxSize * .65);
  const lineHeight = input.lineHeight ?? 1.1;
  const letterSpacing = input.letterSpacing ?? 0;
  if (![input.width, input.height, maxSize, minSize, lineHeight].every((value) => Number.isFinite(value) && value > 0)
    || !Number.isFinite(letterSpacing) || minSize > maxSize || !input.fontFamily.trim()) {
    throw new Error("Caption fitting requires a font, positive bounds, and a valid size range.");
  }
  const item: DisplayText = {
    type: "text", node_id: "caption-fit", name: "Caption", x: 0, y: 0,
    width: input.width, height: input.height, rotation: 0, opacity: 1,
    content: input.text, font: { asset_id: "caption-fit", family: input.fontFamily },
    size: minSize, color: "#ffffff", align: "center", vertical_align: "middle",
    line_height: lineHeight, letter_spacing: letterSpacing,
  };
  const resources = { image: () => undefined, fontFamily: () => input.fontFamily };
  ctx.save();
  try {
    let size = minSize;
    let layout = layoutText(ctx, item, resources);
    if (layout.overflow) return { size, fits: false, layout };
    let low = minSize + 1;
    let high = maxSize;
    while (low <= high) {
      const candidate = Math.floor((low + high) / 2);
      const measured = layoutText(ctx, { ...item, size: candidate }, resources);
      if (measured.overflow) high = candidate - 1;
      else {
        size = candidate;
        layout = measured;
        low = candidate + 1;
      }
    }
    return { size, fits: true, layout };
  } finally {
    ctx.restore();
  }
}
