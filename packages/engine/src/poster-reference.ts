/**
 * Measures a reference poster or image so a new poster can follow its design direction: the palette (k-means
 * on the pixels, with each colour's share), a 3x3 map of brightness, colour and detail (where the photo or
 * busy artwork sits and where flat areas leave room for words), how much of the frame is picture, and
 * suggestions for Poster Studio (layouts, theme colours with readable contrast). The agent also gets the image
 * itself to judge type, hierarchy and mood; these numbers keep that judgement honest.
 */
import { readFile } from "node:fs/promises";
import { Canvas, loadImage } from "@napi-rs/canvas";
import type { Project } from "@layerstage/core";
import { contrastRatio, type PosterLayoutId } from "@layerstage/edits";
import { resolveInside } from "./paths.ts";

export interface ReferenceColour {
  hex: string;
  share: number;
  saturation: number;
  luminance: number;
}

export interface ReferenceCell {
  /** Row and column, 0-2, top-left first. */
  row: number;
  col: number;
  luminance: number;
  saturation: number;
  /** Mean gradient magnitude 0-1: high for photos and text, low for flat colour. */
  detail: number;
}

export interface ReferencePosterAnalysis {
  asset_id: string;
  width: number;
  height: number;
  orientation: "portrait" | "landscape" | "square";
  palette: ReferenceColour[];
  cells: ReferenceCell[];
  /** Share of the 3x3 cells that are busy (photo or dense artwork). */
  picture_coverage: number;
  /** The flat colour most of the quiet areas share, if any. */
  ground?: string;
  mood: { brightness: "dark" | "mid" | "light"; saturation: "muted" | "moderate" | "vivid"; contrast: number };
  suggestions: { layouts: PosterLayoutId[]; colors: { ink: string; paper: string; accent: string }; notes: string[] };
  method: string[];
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lumOf = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const satOf = (r: number, g: number, b: number) => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};

/** Deterministic k-means in RGB: centres start at evenly spaced luminance quantiles. */
function kmeans(px: [number, number, number][], k: number): { c: [number, number, number]; n: number }[] {
  const sorted = [...px].sort((a, b) => lumOf(...a) - lumOf(...b));
  let centres = Array.from({ length: k }, (_, i) => [...sorted[Math.min(sorted.length - 1, Math.floor(((i + 0.5) / k) * sorted.length))]!] as [number, number, number]);
  let counts = new Array(k).fill(0);
  for (let iter = 0; iter < 12; iter++) {
    const sums: [number, number, number][] = centres.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);
    for (const p of px) {
      let best = 0;
      let bd = Infinity;
      for (let j = 0; j < k; j++) {
        const c = centres[j]!;
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bd) (bd = d), (best = j);
      }
      counts[best]++;
      const sum = sums[best]!;
      sum[0] += p[0];
      sum[1] += p[1];
      sum[2] += p[2];
    }
    centres = centres.map((c, j) => { const s = sums[j]!; const n = counts[j] as number; return (n ? [s[0] / n, s[1] / n, s[2] / n] : c) as [number, number, number]; });
  }
  return centres.map((c, j) => ({ c, n: counts[j] as number }));
}

export async function analyzeReferencePoster(projectDir: string, project: Project, assetId: string): Promise<ReferencePosterAnalysis> {
  const asset = project.assets[assetId];
  if (!asset || asset.kind !== "image") throw new Error(`"${assetId}" is not an image asset in the project`);
  const img = await loadImage(await readFile(await resolveInside(projectDir, asset.path)));
  const W = 96;
  const H = Math.max(8, Math.round((img.height / img.width) * W));
  const canvas = new Canvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const px: [number, number, number][] = [];
  const lum = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = data[i * 4]!;
    const g = data[i * 4 + 1]!;
    const b = data[i * 4 + 2]!;
    px.push([r, g, b]);
    lum[i] = lumOf(r, g, b);
  }
  const clusters = kmeans(px, 5).filter((c) => c.n > 0).sort((a, b) => b.n - a.n);
  const palette = clusters.map(({ c, n }) => ({ hex: hex(...c), share: Math.round((n / px.length) * 1000) / 1000, saturation: Math.round(satOf(...c) * 100) / 100, luminance: Math.round(lumOf(...c) * 1000) / 1000 }));
  // 3x3 cells: brightness, colour and detail (mean gradient of luminance).
  const cells: ReferenceCell[] = [];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 3; col++) {
      let l = 0;
      let s = 0;
      let d = 0;
      let n = 0;
      for (let y = Math.floor((row * H) / 3); y < Math.floor(((row + 1) * H) / 3); y++)
        for (let x = Math.floor((col * W) / 3); x < Math.floor(((col + 1) * W) / 3); x++) {
          const i = y * W + x;
          l += lum[i]!;
          s += satOf(...px[i]!);
          const gx = x + 1 < W ? Math.abs(lum[i + 1]! - lum[i]!) : 0;
          const gy = y + 1 < H ? Math.abs(lum[i + W]! - lum[i]!) : 0;
          d += gx + gy;
          n++;
        }
      cells.push({ row, col, luminance: Math.round((l / n) * 1000) / 1000, saturation: Math.round((s / n) * 100) / 100, detail: Math.round(Math.min(1, (d / n) * 8) * 1000) / 1000 });
    }
  const busy = cells.filter((c) => c.detail > 0.22);
  const picture_coverage = Math.round((busy.length / cells.length) * 100) / 100;
  const quiet = cells.filter((c) => c.detail <= 0.12);
  const ground = quiet.length >= 2 ? palette.find((p) => p.share >= 0.15)?.hex : undefined;
  const meanLum = palette.reduce((a, p) => a + p.luminance * p.share, 0);
  const meanSat = palette.reduce((a, p) => a + p.saturation * p.share, 0);
  const lightest = [...palette].sort((a, b) => b.luminance - a.luminance)[0]!;
  const darkest = [...palette].sort((a, b) => a.luminance - b.luminance)[0]!;
  // Theme: paper is the ground (or the larger of the extremes), ink the extreme that reads on it, accent the most
  // saturated colour with a real share.
  const paper = ground ?? (lightest.share >= darkest.share ? lightest.hex : darkest.hex);
  const ink = contrastRatio(lightest.hex, paper) > contrastRatio(darkest.hex, paper) ? lightest.hex : darkest.hex;
  const accent = [...palette].filter((p) => p.share >= 0.03 && p.hex !== paper).sort((a, b) => b.saturation - a.saturation)[0]?.hex ?? ink;
  const layouts: PosterLayoutId[] = picture_coverage >= 0.67
    ? meanSat > 0.3 ? ["big-type", "full-bleed", "duotone", "magazine"] : ["full-bleed", "magazine", "big-type", "duotone"]
    : picture_coverage >= 0.34
      ? ["hero-top", "split", "editorial", "collage"]
      : ["swiss", "type-only", "big-stat", "editorial"];
  const notes = [
    `${Math.round(picture_coverage * 100)}% of the frame is picture or dense artwork; ${quiet.length} of 9 areas are quiet enough for words (${quiet.map((c) => ["top", "middle", "bottom"][c.row] + "-" + ["left", "centre", "right"][c.col]).join(", ") || "none"}).`,
    `Palette led by ${palette.slice(0, 3).map((p) => `${p.hex} (${Math.round(p.share * 100)}%)`).join(", ")}; most saturated: ${accent}.`,
    ink === paper ? "The palette has no readable ink on its ground: use a scrim or box behind the words." : `Ink ${ink} on ${paper} measures ${contrastRatio(ink, paper).toFixed(2)}:1.`,
  ];
  return {
    asset_id: assetId,
    width: img.width,
    height: img.height,
    orientation: img.width / img.height > 1.15 ? "landscape" : img.height / img.width > 1.15 ? "portrait" : "square",
    palette,
    cells,
    picture_coverage,
    ...(ground ? { ground } : {}),
    mood: { brightness: meanLum < 0.15 ? "dark" : meanLum > 0.5 ? "light" : "mid", saturation: meanSat < 0.18 ? "muted" : meanSat > 0.45 ? "vivid" : "moderate", contrast: Math.round(contrastRatio(lightest.hex, darkest.hex) * 100) / 100 },
    suggestions: { layouts, colors: { ink, paper, accent }, notes },
    method: [
      "The image scaled to 96 px wide; k-means (5 colours, 12 rounds, deterministic start) in RGB for the palette",
      "3x3 cells: mean WCAG luminance, HSV saturation, and detail = mean absolute luminance gradient x 8 (busy above 0.22, quiet at or below 0.12)",
      "Suggested layouts from the share of busy cells; theme colours from the ground, the readable extreme and the most saturated colour",
    ],
  };
}
