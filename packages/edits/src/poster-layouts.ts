/**
 * Poster Studio layouts (pure). A short poster spec becomes native, editable layers: text, image and
 * rectangles styled through project tokens (brand.ink / brand.paper / brand.accent, font.heading /
 * font.body), so the person can restyle or retype everything afterwards like any LayerStage poster.
 *
 * Text is fitted with a measure callback (the engine passes real font metrics): the largest size whose
 * greedy wrap fits the box in at most maxLines, then the box narrowed until the last line is no longer
 * an orphan, so the headline wraps evenly by itself (no hard line breaks stored in the text).
 * Images are placed at their own aspect, positioned so the person's focus box stays inside the visible
 * area; anything outside the picture's region is covered by a paper panel drawn above it.
 */
import type { PatchOp } from "@layerstage/core";
import { contrastRatio, luminance } from "./reference-plan.ts";

export type PosterFormat = "4:5" | "9:16" | "1:1" | "16:9" | "a4";
export const POSTER_FORMATS: Record<PosterFormat, { width: number; height: number; label: string }> = {
  "4:5": { width: 1080, height: 1350, label: "Feed portrait 4:5" },
  "9:16": { width: 1080, height: 1920, label: "Story 9:16" },
  "1:1": { width: 1080, height: 1080, label: "Square 1:1" },
  "16:9": { width: 1920, height: 1080, label: "Landscape 16:9 (thumbnail, banner)" },
  a4: { width: 1240, height: 1754, label: "A4 print, 150 dpi" },
};

export type PosterLayoutId = "full-bleed" | "hero-top" | "split" | "type-only" | "editorial" | "big-stat";
export const POSTER_LAYOUTS: { id: PosterLayoutId; name: string; needs_image: boolean; good_for: string }[] = [
  { id: "full-bleed", name: "Full-bleed photo", needs_image: true, good_for: "A strong photo carries the message; headline on a soft scrim at the bottom" },
  { id: "hero-top", name: "Photo on top", needs_image: true, good_for: "Landscape photos on portrait posters; the headline sits on clean paper below" },
  { id: "split", name: "Split", needs_image: true, good_for: "Landscape and square formats, thumbnails, banners: photo on one side, words on the other" },
  { id: "type-only", name: "Type only", needs_image: false, good_for: "Announcements, quotes and launches without a picture: big stacked headline" },
  { id: "editorial", name: "Editorial frame", needs_image: true, good_for: "Magazine feel: framed photo, kicker, headline and body in a column" },
  { id: "big-stat", name: "Big number", needs_image: false, good_for: "One number that matters (a result, a price, a date) with its meaning" },
];

export type PosterTheme = "midnight" | "paper" | "neon" | "warm" | "ocean";
export const POSTER_THEMES: Record<PosterTheme, { ink: string; paper: string; accent: string }> = {
  midnight: { ink: "#F5F7FA", paper: "#0B0D12", accent: "#C6FF3D" },
  paper: { ink: "#141414", paper: "#F4F1EA", accent: "#E4572E" },
  neon: { ink: "#FFFFFF", paper: "#12061F", accent: "#FF3DA5" },
  warm: { ink: "#2B1D14", paper: "#F6E7D2", accent: "#D9480F" },
  ocean: { ink: "#F2F7FA", paper: "#0A2540", accent: "#4CC9F0" },
};

export interface PosterImage {
  asset_id: string;
  /** Pixel size of the image file. */
  width: number;
  height: number;
  /** The part that must stay visible, [x, y, w, h] in percent of the image (default the centre). */
  focus?: [number, number, number, number];
  /** Shown small at the bottom, e.g. "Image: NASA/JPL-Caltech". */
  credit?: string;
}

export interface PosterSpec {
  format: PosterFormat;
  layout?: PosterLayoutId | "auto";
  theme?: PosterTheme;
  /** Overrides of the theme colours (#RRGGBB). */
  colors?: Partial<{ ink: string; paper: string; accent: string }>;
  headline: string;
  kicker?: string;
  subhead?: string;
  body?: string;
  cta?: string;
  stat?: { value: string; label: string };
  image?: PosterImage;
}

/** Width in pixels of `text` set in the font asset at `size` px with `letterSpacing` px. */
export type Measure = (text: string, font: "heading" | "body", size: number, letterSpacing: number) => number;

export interface FittedText {
  size: number;
  lines: string[];
  width: number;
  height: number;
  /** True when even the minimum size did not fit. */
  overflow: boolean;
}

const LINE_HEIGHT = { heading: 0.98, body: 1.3 } as const;

function wrap(text: string, font: "heading" | "body", size: number, spacing: number, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = words[0]!;
    for (const w of words.slice(1)) {
      const next = `${cur} ${w}`;
      if (measure(next, font, size, spacing) <= width) cur = next;
      else (lines.push(cur), (cur = w));
    }
    lines.push(cur);
  }
  return lines;
}

/**
 * The largest size from maxSize down to minSize (2 px steps) that wraps into at most maxLines inside
 * width x maxHeight, with no word wider than the box; then the narrowest width that keeps the same
 * line count, so lines come out even (no single-word last line when it can be avoided).
 */
export function fitText(text: string, font: "heading" | "body", box: { width: number; maxHeight: number; maxLines: number; maxSize: number; minSize: number; spacing?: number }, measure: Measure): FittedText {
  const best = fitLargest(text, font, box, measure);
  // A one-word last line reads as a mistake: accept up to 14% smaller type to avoid it.
  const orphan = (f: FittedText) => f.lines.length > 1 && f.lines.at(-1)!.split(" ").length === 1;
  if (best.overflow || !orphan(best)) return best;
  for (let size = best.size - 2; size >= Math.max(box.minSize, best.size * 0.86); size -= 2) {
    const f = fitLargest(text, font, { ...box, maxSize: size }, measure);
    if (!f.overflow && !orphan(f)) return f;
  }
  return best;
}

function fitLargest(text: string, font: "heading" | "body", box: { width: number; maxHeight: number; maxLines: number; maxSize: number; minSize: number; spacing?: number }, measure: Measure): FittedText {
  const lh = LINE_HEIGHT[font];
  for (let size = Math.round(box.maxSize); size >= box.minSize; size -= 2) {
    const spacing = (box.spacing ?? 0) * size;
    const lines = wrap(text, font, size, spacing, box.width, measure);
    const widest = Math.max(...lines.map((l) => measure(l, font, size, spacing)));
    const height = lines.length * size * lh;
    if (lines.length <= box.maxLines && widest <= box.width && height <= box.maxHeight) {
      let width = box.width;
      if (lines.length > 1) {
        let lo = widest * 0.5;
        let hi = box.width;
        for (let k = 0; k < 14; k++) {
          const mid = (lo + hi) / 2;
          const trial = wrap(text, font, size, spacing, mid, measure);
          const fits = trial.length === lines.length && Math.max(...trial.map((l) => measure(l, font, size, spacing))) <= mid;
          if (fits) hi = mid;
          else lo = mid;
        }
        width = Math.min(box.width, Math.ceil(hi + size * 0.08));
      }
      const final = wrap(text, font, size, spacing, width, measure);
      return { size, lines: final, width, height: final.length * size * lh, overflow: false };
    }
  }
  const size = box.minSize;
  const lines = wrap(text, font, size, (box.spacing ?? 0) * size, box.width, measure);
  return { size, lines, width: box.width, height: lines.length * size * lh, overflow: true };
}

export function chooseLayout(spec: PosterSpec): PosterLayoutId {
  if (spec.layout && spec.layout !== "auto") return spec.layout;
  const { width, height } = POSTER_FORMATS[spec.format];
  if (spec.stat) return "big-stat";
  if (!spec.image) return "type-only";
  if (width > height) return "split";
  return spec.image.width / spec.image.height > 1.15 ? "hero-top" : "full-bleed";
}

export interface PosterPlan {
  layout: PosterLayoutId;
  width: number;
  height: number;
  colors: { ink: string; paper: string; accent: string };
  ops: PatchOp[];
  /** Text layers with their fitted sizes, for review and reporting. */
  texts: { node_id: string; role: string; size: number; lines: number; overflow: boolean }[];
  warnings: string[];
}

type Box = { x: number; y: number; width: number; height: number };
const r = (v: number) => Math.round(v);

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
/** `color` moved toward black or white (whichever increases contrast with `against`) until it reaches `need`. */
export function readableOn(color: string, against: string, need = 4.5): string {
  if (contrastRatio(color, against) >= need) return color.toUpperCase();
  const target = luminance(against) > 0.18 ? 0 : 255;
  const [a, b, c] = rgb(color);
  for (let k = 0.05; k <= 1.0001; k += 0.05) {
    const mix = [a, b, c].map((v) => Math.round(v + (target - v) * k));
    const hex = `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    if (contrastRatio(hex, against) >= need) return hex;
  }
  return target ? "#FFFFFF" : "#000000";
}

/**
 * Lays out a poster into `compositionId` (an image composition of the format's size).
 * `prefix` keeps node ids unique when several posters share a project.
 */
export function planPoster(spec: PosterSpec, compositionId: string, measure: Measure, opts: { prefix?: string; actor?: string } = {}): PosterPlan {
  const layout = chooseLayout(spec);
  const meta = POSTER_LAYOUTS.find((l) => l.id === layout)!;
  if (meta.needs_image && !spec.image) throw new Error(`Layout "${layout}" needs an image`);
  const { width: W, height: H } = POSTER_FORMATS[spec.format];
  const colors = { ...POSTER_THEMES[spec.theme ?? "midnight"], ...(spec.colors ?? {}) };
  const unit = Math.min(W, H);
  const M = r(unit * 0.074);
  const pre = opts.prefix ?? "poster";
  const provenance = { source: "agent" as const, actor: opts.actor ?? "layerstage-poster-studio", tool: "poster_build" };
  const ops: PatchOp[] = [];
  const texts: PosterPlan["texts"] = [];
  const warnings: string[] = [];
  const ink = { token: "brand.ink" };
  const paper = { token: "brand.paper" };
  const accent = { token: "brand.accent" };
  // Small accent text and the call-to-action label get colours that pass WCAG 4.5:1; shapes keep the accent.
  const accentText = readableOn(colors.accent, colors.paper);
  const ctaBox = contrastRatio(colors.ink, colors.accent) >= 4.5 || contrastRatio(colors.paper, colors.accent) >= 4.5 ? colors.accent.toUpperCase() : readableOn(colors.accent, contrastRatio(colors.ink, colors.accent) > contrastRatio(colors.paper, colors.accent) ? colors.ink : colors.paper);
  const ctaText = contrastRatio(colors.ink, ctaBox) >= contrastRatio(colors.paper, ctaBox) ? colors.ink : colors.paper;
  ops.push(
    { op: "set_token", name: "brand.ink", token: { type: "color", value: colors.ink } },
    { op: "set_token", name: "brand.paper", token: { type: "color", value: colors.paper } },
    { op: "set_token", name: "brand.accent", token: { type: "color", value: colors.accent } },
    { op: "set_token", name: "brand.accent-text", token: { type: "color", value: accentText } },
    { op: "set_token", name: "brand.cta", token: { type: "color", value: ctaBox } },
    { op: "set_token", name: "brand.cta-text", token: { type: "color", value: ctaText } },
  );
  const tf = (b: Box, opacity = 1) => ({ x: r(b.x), y: r(b.y), width: Math.max(1, r(b.width)), height: Math.max(1, r(b.height)), rotation: 0, opacity });
  const rect = (id: string, name: string, b: Box, fill: unknown, extra: Record<string, unknown> = {}, opacity = 1) =>
    ops.push({ op: "add_node", composition_id: compositionId, node: { node_id: `${pre}-${id}`, name, provenance, transform: tf(b, opacity), type: "rect", fill, radius: 0, ...extra } as never });
  const image = (b: Box) =>
    ops.push({ op: "add_node", composition_id: compositionId, node: { node_id: `${pre}-photo`, name: "Photo", provenance, transform: tf(b), type: "image", asset_id: spec.image!.asset_id, fit: "fill" } as never });
  /** A text layer fitted into `box`; returns its real height. */
  const text = (id: string, role: string, value: string, font: "heading" | "body", box: Box & { maxLines: number; maxSize: number; minSize: number; spacing?: number }, style: { color: unknown; align?: "left" | "center" | "right"; upper?: boolean; boxPaint?: unknown }) => {
    const content = style.upper ? value.toUpperCase() : value;
    const fit = fitText(content, font, { width: box.width, maxHeight: box.height, maxLines: box.maxLines, maxSize: box.maxSize, minSize: box.minSize, spacing: box.spacing }, measure);
    if (fit.overflow) warnings.push(`${role} "${value.slice(0, 40)}" does not fit at ${box.minSize}px; shorten it`);
    const align = style.align ?? "left";
    const x = align === "center" ? box.x + (box.width - fit.width) / 2 : align === "right" ? box.x + box.width - fit.width : box.x;
    const pad = fit.size * 0.12;
    ops.push({
      op: "add_node",
      composition_id: compositionId,
      node: {
        node_id: `${pre}-${id}`, name: role, provenance,
        transform: tf({ x, y: box.y, width: fit.width + 2, height: fit.height + pad }),
        type: "text",
        text: { literal: value },
        style: {
          font: { token: font === "heading" ? "font.heading" : "font.body" }, size: fit.size, color: style.color, align, vertical_align: "top",
          line_height: LINE_HEIGHT[font], letter_spacing: r((box.spacing ?? 0) * fit.size * 10) / 10,
          ...(style.upper ? { text_case: "upper" } : {}),
          ...(style.boxPaint ? { box: { paint: style.boxPaint, padding: r(fit.size * 0.32), radius: r(fit.size * 0.5) } } : {}),
        },
      } as never,
    });
    texts.push({ node_id: `${pre}-${id}`, role, size: fit.size, lines: fit.lines.length, overflow: fit.overflow });
    return fit.height + pad;
  };
  /** Image at its own aspect, covering `area`, shifted so the focus box stays inside it. */
  const coverBox = (area: Box): Box => {
    const img = spec.image!;
    const k = Math.max(area.width / img.width, area.height / img.height);
    const w = img.width * k;
    const h = img.height * k;
    const [fx, fy, fw, fh] = img.focus ?? [25, 25, 50, 50];
    const cx = ((fx + fw / 2) / 100) * w;
    const cy = ((fy + fh / 2) / 100) * h;
    const x = Math.min(area.x, Math.max(area.x + area.width - w, area.x + area.width / 2 - cx));
    const y = Math.min(area.y, Math.max(area.y + area.height - h, area.y + area.height / 2 - cy));
    return { x, y, width: w, height: h };
  };
  const kickerStyle = { color: { token: "brand.accent-text" }, upper: true };
  const credit = () => {
    if (!spec.image?.credit) return;
    text("credit", "Credit", spec.image.credit, "body", { x: M, y: H - M * 0.5 - r(unit * 0.02) * 1.3, width: W - 2 * M, height: unit * 0.04, maxLines: 1, maxSize: r(unit * 0.02), minSize: 14 }, { color: ink, align: "right" });
  };
  const cta = (x: number, y: number, align: "left" | "center" = "left") =>
    spec.cta ? text("cta", "Call to action", spec.cta, "body", { x, y, width: W - 2 * M, height: unit * 0.12, maxLines: 1, maxSize: r(unit * 0.036), minSize: 22 }, { color: { token: "brand.cta-text" }, align, boxPaint: { token: "brand.cta" } }) : 0;

  rect("paper", "Background", { x: 0, y: 0, width: W, height: H }, paper);

  if (layout === "full-bleed") {
    image(coverBox({ x: 0, y: 0, width: W, height: H }));

    // Measure the block first, then set it on the bottom margin (above the credit line).
    const kBox = { width: W - 2 * M, height: unit * 0.06, maxLines: 1, maxSize: r(unit * 0.03), minSize: 18, spacing: 0.12 };
    const hBox = { width: W - 2 * M, height: H * 0.3, maxLines: 4, maxSize: r(unit * 0.13), minSize: r(unit * 0.05) };
    const sBox = { width: (W - 2 * M) * 0.9, height: unit * 0.16, maxLines: 3, maxSize: r(unit * 0.036), minSize: 22 };
    const hOf = (v: string, font: "heading" | "body", b: typeof hBox & { spacing?: number }) => {
      const f = fitText(font === "body" && b === kBox ? v.toUpperCase() : v, font, { ...b, maxHeight: b.height }, measure);
      return f.height + f.size * 0.12;
    };
    const total = (spec.kicker ? hOf(spec.kicker, "body", kBox) + unit * 0.012 : 0) + hOf(spec.headline, "heading", hBox) + unit * 0.02 + (spec.subhead ? hOf(spec.subhead, "body", sBox) + unit * 0.03 : 0) + (spec.cta ? unit * 0.075 : 0);
    let at = H - M - (spec.image?.credit ? unit * 0.035 : 0) - total;
    // A soft scrim: stacked bands that darken from a little above the words to the bottom.
    const scrimTop = Math.max(0, at - unit * 0.22);
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const top = scrimTop + ((H - scrimTop) * i) / bands;
      rect(`scrim-${i}`, `Scrim ${i + 1}`, { x: -40, y: top, width: W + 80, height: H - top + 40 }, paper, { blur: r(unit * 0.04) }, 0.22);
    }
    if (spec.kicker) at += text("kicker", "Kicker", spec.kicker, "body", { x: M, y: at, ...kBox }, kickerStyle) + unit * 0.012;
    at += text("headline", "Headline", spec.headline, "heading", { x: M, y: at, ...hBox }, { color: ink }) + unit * 0.02;
    if (spec.subhead) at += text("subhead", "Subhead", spec.subhead, "body", { x: M, y: at, ...sBox }, { color: ink }) + unit * 0.03;
    cta(M, at);
    credit();
  } else if (layout === "hero-top" || layout === "editorial") {
    const editorial = layout === "editorial";
    const area: Box = editorial ? { x: M, y: M * 1.6, width: W - 2 * M, height: H * 0.48 } : { x: 0, y: 0, width: W, height: H * 0.56 };
    const ph = coverBox(area);
    image(ph);
    // Cover what lies outside the picture area, so it reads as a clean crop.
    if (editorial) {
      rect("mask-t", "Frame top", { x: 0, y: 0, width: W, height: area.y }, paper);
      rect("mask-l", "Frame left", { x: 0, y: 0, width: area.x, height: H }, paper);
      rect("mask-r", "Frame right", { x: area.x + area.width, y: 0, width: W - area.x - area.width, height: H }, paper);
      rect("frame", "Photo frame", { x: area.x - 10, y: area.y - 10, width: area.width + 20, height: area.height + 20 }, "#00000000", { stroke: { paint: accent, width: 3 } });
    }
    rect("mask-b", "Text panel", { x: 0, y: area.y + area.height, width: W, height: H - area.y - area.height }, paper);
    let at = area.y + area.height + M * (editorial ? 0.7 : 0.8);
    if (!editorial) rect("rule", "Accent rule", { x: M, y: at - M * 0.35, width: unit * 0.12, height: Math.max(6, unit * 0.008) }, accent);
    const room = H - at - M - (spec.cta ? unit * 0.09 : 0) - (spec.image?.credit ? unit * 0.03 : 0);
    if (spec.kicker) at += text("kicker", "Kicker", spec.kicker, "body", { x: M, y: at, width: W - 2 * M, height: unit * 0.06, maxLines: 1, maxSize: r(unit * 0.03), minSize: 18, spacing: 0.12 }, kickerStyle) + unit * 0.012;
    const headRoom = room * (spec.subhead || spec.body ? 0.62 : 0.9);
    at += text("headline", "Headline", spec.headline, "heading", { x: M, y: at, width: W - 2 * M, height: headRoom, maxLines: editorial ? 3 : 4, maxSize: r(unit * (editorial ? 0.1 : 0.12)), minSize: r(unit * 0.05) }, { color: ink }) + unit * 0.02;
    const rest = spec.subhead ?? spec.body;
    if (rest) at += text("subhead", spec.subhead ? "Subhead" : "Body", rest, "body", { x: M, y: at, width: (W - 2 * M) * 0.92, height: Math.max(unit * 0.05, room - (at - (area.y + area.height + M))), maxLines: editorial ? 5 : 3, maxSize: r(unit * 0.034), minSize: 22 }, { color: ink }) + unit * 0.03;
    cta(M, Math.min(at, H - M - unit * 0.1));
    credit();
  } else if (layout === "split") {
    const landscape = W > H;
    const area: Box = landscape ? { x: 0, y: 0, width: W * 0.5, height: H } : { x: 0, y: 0, width: W, height: H * 0.5 };
    image(coverBox(area));
    const panel: Box = landscape ? { x: area.width, y: 0, width: W - area.width, height: H } : { x: 0, y: area.height, width: W, height: H - area.height };
    rect("mask-b", "Text panel", panel, paper);
    const inner = { x: panel.x + M, y: panel.y + M, width: panel.width - 2 * M, height: panel.height - 2 * M };
    let at = inner.y + (landscape ? inner.height * 0.12 : 0);
    if (spec.kicker) at += text("kicker", "Kicker", spec.kicker, "body", { x: inner.x, y: at, width: inner.width, height: unit * 0.06, maxLines: 1, maxSize: r(unit * 0.034), minSize: 18, spacing: 0.12 }, kickerStyle) + unit * 0.016;
    at += text("headline", "Headline", spec.headline, "heading", { x: inner.x, y: at, width: inner.width, height: inner.height * 0.55, maxLines: 4, maxSize: r(unit * 0.12), minSize: r(unit * 0.05) }, { color: ink }) + unit * 0.025;
    if (spec.subhead) at += text("subhead", "Subhead", spec.subhead, "body", { x: inner.x, y: at, width: inner.width, height: inner.height * 0.25, maxLines: 3, maxSize: r(unit * 0.04), minSize: 22 }, { color: ink }) + unit * 0.035;
    if (spec.cta) text("cta", "Call to action", spec.cta, "body", { x: inner.x, y: at, width: inner.width, height: unit * 0.12, maxLines: 1, maxSize: r(unit * 0.04), minSize: 22 }, { color: { token: "brand.cta-text" }, boxPaint: { token: "brand.cta" } });
    if (spec.image?.credit) text("credit", "Credit", spec.image.credit, "body", { x: inner.x, y: panel.y + panel.height - M * 0.5 - r(unit * 0.02) * 1.3, width: inner.width, height: unit * 0.04, maxLines: 1, maxSize: r(unit * 0.02), minSize: 14 }, { color: ink, align: "right" });
  } else {
    // type-only and big-stat: a large block of words on paper, an accent shape for depth.
    rect("block", "Accent block", { x: W * 0.62, y: -H * 0.08, width: W * 0.6, height: H * 0.42 }, accent, { radius: r(unit * 0.3), blur: r(unit * 0.18) }, 0.35);
    rect("rule", "Accent rule", { x: M, y: M * 1.5, width: unit * 0.12, height: Math.max(6, unit * 0.008) }, accent);
    let at = M * 1.9;
    if (spec.kicker) at += text("kicker", "Kicker", spec.kicker, "body", { x: M, y: at, width: W - 2 * M, height: unit * 0.06, maxLines: 1, maxSize: r(unit * 0.032), minSize: 18, spacing: 0.12 }, kickerStyle) + unit * 0.03;
    if (layout === "big-stat" && spec.stat) {
      at += text("stat", "Number", spec.stat.value, "heading", { x: M, y: at, width: W - 2 * M, height: H * 0.3, maxLines: 1, maxSize: r(unit * 0.42), minSize: r(unit * 0.12) }, { color: { token: "brand.accent-text" } });
      at += text("stat-label", "Number label", spec.stat.label, "body", { x: M, y: at, width: (W - 2 * M) * 0.9, height: unit * 0.12, maxLines: 2, maxSize: r(unit * 0.045), minSize: 22 }, { color: ink }) + unit * 0.05;
    }
    const bottom = H - M - (spec.cta ? unit * 0.1 : 0);
    const headRoom = (bottom - at) * (spec.subhead || spec.body ? 0.68 : 0.95);
    at += text("headline", "Headline", spec.headline, "heading", { x: M, y: at, width: W - 2 * M, height: headRoom, maxLines: layout === "big-stat" ? 3 : 6, maxSize: r(unit * (layout === "big-stat" ? 0.1 : 0.17)), minSize: r(unit * 0.05) }, { color: ink }) + unit * 0.03;
    const rest = spec.subhead ?? spec.body;
    if (rest) at += text("subhead", spec.subhead ? "Subhead" : "Body", rest, "body", { x: M, y: at, width: (W - 2 * M) * 0.9, height: Math.max(unit * 0.05, bottom - at), maxLines: 4, maxSize: r(unit * 0.04), minSize: 22 }, { color: ink });
    cta(M, H - M - unit * 0.075);
  }
  return { layout, width: W, height: H, colors, ops, texts, warnings };
}
