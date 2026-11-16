/**
 * Paints a display list onto a Canvas 2D context.
 *
 * The same code runs in the desktop preview (browser canvas) and in the local
 * exporter (Skia canvas in Node), so what the user sees is what gets exported.
 * Fonts are always project assets registered under a deterministic family
 * alias; system fonts are never used.
 */
import type { DisplayImage, DisplayItem, DisplayList, DisplayRect, DisplayText, DisplayVideo } from "@layerstage/core";

/** Measured text, a subset of the DOM TextMetrics. */
export interface TextMetricsLike {
  width: number;
  fontBoundingBoxAscent?: number;
  fontBoundingBoxDescent?: number;
}

/** The subset of CanvasRenderingContext2D the painter needs. Browser and Skia contexts both satisfy it. */
export interface Ctx2D {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  globalAlpha: number;
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  letterSpacing?: string;
  imageSmoothingEnabled: boolean;
  fillRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillText(text: string, x: number, y: number): void;
  strokeText?(text: string, x: number, y: number): void;
  lineJoin?: string;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  measureText(text: string): TextMetricsLike;
  drawImage(image: never, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
}

export interface PaintResources {
  /** Returns a decoded image for an asset id, or undefined if it is not loaded yet. */
  image(assetId: string): unknown | undefined;
  /** CSS family name the font asset was registered under. Defaults to fontAlias(assetId). */
  fontFamily?(assetId: string): string;
  /** Decoded frame of a video asset at a source time in ticks (or the nearest available frame). */
  videoFrame?(assetId: string, sourceTicks: number, nodeId: string): unknown | undefined;
}

export interface PaintOptions {
  /** Called when an image or video frame is missing, so callers can fail exports instead of silently dropping media. */
  onMissingImage?(assetId: string, nodeId: string): void;
}

/** Deterministic family name for a font asset. Both the preview and the exporter register fonts under it. */
export function fontAlias(assetId: string): string {
  return `layerstage-${assetId}`;
}

const DEG = Math.PI / 180;

export function paintDisplayList(ctx: Ctx2D, list: DisplayList, resources: PaintResources, options: PaintOptions = {}): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = list.background;
  ctx.fillRect(0, 0, list.width, list.height);
  for (const item of list.items) paintItem(ctx, item, resources, options);
  ctx.restore();
}

function withItemTransform(ctx: Ctx2D, item: DisplayItem, draw: () => void) {
  ctx.save();
  ctx.globalAlpha = item.opacity;
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  ctx.translate(cx, cy);
  if (item.rotation) ctx.rotate(item.rotation * DEG);
  ctx.translate(-item.width / 2, -item.height / 2);
  draw();
  ctx.restore();
}

export function paintItem(ctx: Ctx2D, item: DisplayItem, resources: PaintResources, options: PaintOptions = {}): void {
  withItemTransform(ctx, item, () => {
    switch (item.type) {
      case "rect":
        paintRect(ctx, item);
        break;
      case "text":
        paintText(ctx, item, resources);
        break;
      case "image":
        paintImage(ctx, item, resources, options);
        break;
      case "video":
        paintVideo(ctx, item, resources, options);
        break;
    }
  });
}

function roundedRectPath(ctx: Ctx2D, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  if (r === 0) {
    ctx.rect(0, 0, w, h);
    return;
  }
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.arcTo(w, 0, w, r, r);
  ctx.lineTo(w, h - r);
  ctx.arcTo(w, h, w - r, h, r);
  ctx.lineTo(r, h);
  ctx.arcTo(0, h, 0, h - r, r);
  ctx.lineTo(0, r);
  ctx.arcTo(0, 0, r, 0, r);
  ctx.closePath();
}

function paintRect(ctx: Ctx2D, item: DisplayRect) {
  roundedRectPath(ctx, item.width, item.height, item.radius);
  ctx.fillStyle = item.fill;
  ctx.fill();
  if (item.stroke) {
    ctx.strokeStyle = item.stroke.color;
    ctx.lineWidth = item.stroke.width;
    ctx.stroke();
  }
}

export interface TextLine {
  text: string;
  width: number;
}

export interface TextLayout {
  lines: TextLine[];
  lineHeight: number;
  ascent: number;
  descent: number;
  /** Top of the first line inside the box. */
  top: number;
  /** True if the text does not fit the box height or a word is wider than the box. */
  overflow: boolean;
}

function applyFont(ctx: Ctx2D, item: DisplayText, resources: PaintResources) {
  const family = resources.fontFamily?.(item.font.asset_id) ?? fontAlias(item.font.asset_id);
  ctx.font = `${item.size}px "${family}"`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${item.letter_spacing}px`;
}

/** Greedy word wrap inside the box width. Explicit newlines always break. */
export function layoutText(ctx: Ctx2D, item: DisplayText, resources: PaintResources): TextLayout {
  applyFont(ctx, item, resources);
  const lines: TextLine[] = [];
  let overflow = false;
  for (const paragraph of item.content.split("\n")) {
    const words = paragraph.split(/ +/).filter((w) => w.length > 0);
    if (words.length === 0) {
      lines.push({ text: "", width: 0 });
      continue;
    }
    let current = words[0]!;
    for (const word of words.slice(1)) {
      const candidate = `${current} ${word}`;
      if (ctx.measureText(candidate).width <= item.width) current = candidate;
      else {
        lines.push({ text: current, width: ctx.measureText(current).width });
        current = word;
      }
    }
    lines.push({ text: current, width: ctx.measureText(current).width });
  }
  if (lines.some((l) => l.width > item.width + 0.5)) overflow = true;

  const metrics = ctx.measureText("Hg");
  const ascent = metrics.fontBoundingBoxAscent ?? item.size * 0.8;
  const descent = metrics.fontBoundingBoxDescent ?? item.size * 0.2;
  const lineHeight = item.size * item.line_height;
  const total = lines.length * lineHeight;
  if (total > item.height + 0.5) overflow = true;
  const top = item.vertical_align === "top" ? 0 : item.vertical_align === "middle" ? (item.height - total) / 2 : item.height - total;
  return { lines, lineHeight, ascent, descent, top, overflow };
}

function roundedBox(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function paintText(ctx: Ctx2D, item: DisplayText, resources: PaintResources) {
  const layout = layoutText(ctx, item, resources);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  // Typewriter: lines are placed as for the full text, then cut to the characters shown so far,
  // so letters appear in place instead of the text sliding as it grows.
  let shown = item.reveal === undefined ? Infinity : Math.round([...item.content.replace(/\n/g, "")].length * item.reveal);
  const lines = layout.lines
    .map((line, i) => {
      const lineTop = layout.top + i * layout.lineHeight;
      const baseline = lineTop + (layout.lineHeight - (layout.ascent + layout.descent)) / 2 + layout.ascent;
      const x = item.align === "left" ? 0 : item.align === "center" ? (item.width - line.width) / 2 : item.width - line.width;
      const chars = [...line.text];
      const text = shown >= chars.length ? line.text : chars.slice(0, Math.max(0, shown)).join("");
      shown -= chars.length + 1;
      const width = text === line.text ? line.width : ctx.measureText(text).width;
      return { text, width, x, lineTop, baseline };
    })
    .filter((l) => l.text.length > 0 || item.reveal === undefined);
  // 1. A box behind each line, like caption boxes and labels.
  if (item.box) {
    ctx.fillStyle = item.box.color;
    const p = item.box.padding;
    for (const l of lines) {
      if (!l.text.trim()) continue;
      roundedBox(ctx, l.x - p, l.lineTop - p * 0.4, l.width + p * 2, layout.lineHeight + p * 0.8, item.box.radius);
      ctx.fill();
    }
  }
  // 2. Shadow or glow, drawn once under the outline and the fill.
  if (item.shadow && ctx.shadowColor !== undefined) {
    ctx.save();
    ctx.shadowColor = item.shadow.color;
    ctx.shadowBlur = item.shadow.blur;
    ctx.shadowOffsetX = item.shadow.x;
    ctx.shadowOffsetY = item.shadow.y;
    ctx.fillStyle = item.color;
    for (const l of lines) ctx.fillText(l.text, l.x, l.baseline);
    ctx.restore();
  }
  // 3. Outline, centred on the letter edge, so the fill covers its inner half.
  if (item.outline && ctx.strokeText) {
    ctx.save();
    ctx.strokeStyle = item.outline.color;
    ctx.lineWidth = item.outline.width * 2;
    if ("lineJoin" in ctx) ctx.lineJoin = "round";
    for (const l of lines) ctx.strokeText(l.text, l.x, l.baseline);
    ctx.restore();
  }
  // 4. The letters.
  ctx.fillStyle = item.color;
  for (const l of lines) ctx.fillText(l.text, l.x, l.baseline);
}

/** Source and destination rectangles for an image drawn with a fit mode. */
export function fitRects(
  fit: DisplayImage["fit"],
  iw: number,
  ih: number,
  bw: number,
  bh: number,
): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number } {
  if (fit === "fill") return { sx: 0, sy: 0, sw: iw, sh: ih, dx: 0, dy: 0, dw: bw, dh: bh };
  const scale = fit === "contain" ? Math.min(bw / iw, bh / ih) : Math.max(bw / iw, bh / ih);
  if (fit === "contain") {
    const dw = iw * scale;
    const dh = ih * scale;
    return { sx: 0, sy: 0, sw: iw, sh: ih, dx: (bw - dw) / 2, dy: (bh - dh) / 2, dw, dh };
  }
  const sw = bw / scale;
  const sh = bh / scale;
  return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh, dx: 0, dy: 0, dw: bw, dh: bh };
}

function paintImage(ctx: Ctx2D, item: DisplayImage, resources: PaintResources, options: PaintOptions) {
  const img = resources.image(item.asset_id);
  if (!img) {
    options.onMissingImage?.(item.asset_id, item.node_id);
    return;
  }
  const r = fitRects(item.fit, item.intrinsic_width, item.intrinsic_height, item.width, item.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img as never, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
}

function paintVideo(ctx: Ctx2D, item: DisplayVideo, resources: PaintResources, options: PaintOptions) {
  const frame = resources.videoFrame?.(item.asset_id, item.source_time, item.node_id);
  if (!frame) {
    options.onMissingImage?.(item.asset_id, item.node_id);
    return;
  }
  const r = fitRects(item.fit, item.intrinsic_width, item.intrinsic_height, item.width, item.height);
  ctx.save();
  // Cover crops to the box; contain and fill already stay inside it.
  ctx.beginPath();
  ctx.rect(0, 0, item.width, item.height);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(frame as never, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
  ctx.restore();
}
