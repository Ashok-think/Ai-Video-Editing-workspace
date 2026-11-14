/**
 * Visible AI disclosure label, painted on top of an exported frame. The same
 * function is used by the desktop exporter and the browser preview, so the
 * label looks the same wherever it is made.
 */
import type { Ctx2D } from "./paint.ts";

export const CREDIT_LABEL_AI = "Made with AI · LayerStage";
export const CREDIT_LABEL = "Made with LayerStage";

/** Paints a small rounded label in the bottom-right corner of a width × height frame. */
export function paintCreditLabel(ctx: Ctx2D, width: number, height: number, text: string, fontFamily: string): void {
  const unit = Math.min(width, height);
  const size = Math.max(10, Math.round(unit * 0.024));
  const padX = Math.round(size * 0.75);
  const padY = Math.round(size * 0.45);
  const margin = Math.round(unit * 0.03);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.font = `${size}px "${fontFamily}"`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const h = size + padY * 2;
  const x = width - margin - w;
  const y = height - margin - h;
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, x + padX, y + h / 2 + 1);
  ctx.restore();
}
