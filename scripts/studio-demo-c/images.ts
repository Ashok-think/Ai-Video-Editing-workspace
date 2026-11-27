/**
 * Demo C image treatments, made once in Node with @napi-rs/canvas (the scene page cannot read image pixels back
 * from file:// images). Every output is derived from one NASA public-domain photo (scripts/mars-reel/
 * nasa-provenance.json) with original code; nothing of the reference is used.
 *
 *   heat    luma -> a heat-map gradient (ink, deep red, red, amber, cream), contrast stretched per image
 *   poster  the same gradient in 3 flat bands
 *   px      pixel-art object: area-downscaled to a few dozen blocks, posterised, heat-mapped, 1-block ink outline;
 *           saved at block resolution and shown with CSS image-rendering: pixelated
 * Black backgrounds become transparent with a luma key; `circle` crops a disc.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";

/** Heat-map stops: luma 0..1 -> colour. Ink and red/amber are the reference's measured main colours. */
export const HEAT: [number, [number, number, number]][] = [
  [0, [20, 17, 20]],
  [0.3, [110, 26, 12]],
  [0.52, [205, 51, 24]],
  [0.74, [219, 134, 32]],
  [1, [246, 220, 160]],
];
const INK: [number, number, number] = [26, 22, 25];

function heat(v: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, v));
  for (let i = 1; i < HEAT.length; i++) {
    const [b, cb] = HEAT[i]!;
    const [a, ca] = HEAT[i - 1]!;
    if (x <= b) {
      const k = (x - a) / (b - a);
      return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k];
    }
  }
  return HEAT.at(-1)![1];
}

export interface Treatment {
  /** Output file name (PNG) inside the scene's img/ folder. */
  name: string;
  /** NASA image id (research/nasa/<id>.jpg). */
  id: string;
  mode: "heat" | "poster" | "px";
  /** Crop in source pixels [x, y, w, h]; whole image when absent. */
  crop?: [number, number, number, number];
  /** Output width in pixels (heat, poster) or blocks (px). */
  width: number;
  /** Transparent where the source is black (luma under ~0.06). */
  key?: boolean;
  /** Keep only a disc inscribed in the crop. */
  circle?: boolean;
  /** Posterise levels for px (default 5). */
  levels?: number;
}

export interface Prepared {
  name: string;
  from: string;
  treatment: string;
  width: number;
  height: number;
}

/** The treatments the scenes use. */
export const TREATMENTS: Treatment[] = [
  { name: "globe-heat.png", id: "PIA00407", mode: "heat", width: 1000, key: true },
  { name: "globe-px.png", id: "PIA00407", mode: "px", width: 30, key: true },
  { name: "rover-poster.png", id: "PIA07372", mode: "poster", width: 900, key: true },
  { name: "spirit-px.png", id: "PIA07371", mode: "px", width: 34, key: true },
  { name: "sun-px.png", id: "PIA19400", mode: "px", width: 22, crop: [371, 550, 180, 180], circle: true, levels: 6 },
  { name: "crater-px.png", id: "PIA15292", mode: "px", width: 30, crop: [520, 120, 1200, 1200], circle: true },
  { name: "dunes-px.png", id: "PIA24461", mode: "px", width: 26, crop: [300, 300, 1100, 1100] },
  { name: "dunes2-px.png", id: "PIA25351", mode: "px", width: 28, crop: [700, 100, 1000, 1000], circle: true, levels: 4 },
  { name: "wheel-px.png", id: "PIA16112", mode: "px", width: 30, crop: [420, 440, 580, 580] },
  { name: "perseverance-heat.png", id: "PIA24542", mode: "heat", width: 520, crop: [1100, 150, 560, 1000] },
  { name: "tracks-heat.png", id: "PIA16112", mode: "heat", width: 560, crop: [20, 470, 620, 460] },
];

/**
 * Original pixel icons drawn for Demo C (not derived from any image): K ink, D deep red, R red, A amber, C cream.
 */
export const ICONS: Record<string, string[]> = {
  "rover-icon.png": [
    "......KKKK..................",
    "......KCCK..................",
    "......KKKK..................",
    ".......KK...................",
    ".......KK...........KKK.....",
    ".......KK..........KAAK.....",
    "....KKKKKKKKKKKKKKKKKKKKKK..",
    "....KCCCCCCCCCCCCCCCCCCCCK..",
    "....KAAAAAAAAAAAAAAAAAAAAK..",
    "....KRRRRRRRRRRRRRRRRRRRRK..",
    "....KKKKKKKKKKKKKKKKKKKKKK..",
    ".......KK.......KK.....KK...",
    "......KK.KK...KKKKKK...KK...",
    ".....KK...KK.KK....KK.KK....",
    "...KKKK..KKKKKK...KKKKKK....",
    "..KDDDDK.KDDDDK..KDDDDDDK...",
    "..KDKKDK.KDKKDK..KDDKKDDK...",
    "..KDKKDK.KDKKDK..KDDKKDDK...",
    "..KDDDDK.KDDDDK..KDDDDDDK...",
    "...KKKK...KKKK....KKKKKK....",
  ],
  "star-icon.png": [
    ".......K.......",
    "......KCK......",
    "......KCK......",
    ".....KCACK.....",
    ".....KCACK.....",
    "...KKCAAACKK...",
    "KKKCCAARAACCKKK",
    "KCCAAARRRAAACCK",
    "KKKCCAARAACCKKK",
    "...KKCAAACKK...",
    ".....KCACK.....",
    ".....KCACK.....",
    "......KCK......",
    "......KCK......",
    ".......K.......",
  ],
};
const ICON_COLOURS: Record<string, [number, number, number]> = { K: INK, D: [110, 26, 12], R: [205, 51, 24], A: [219, 134, 32], C: [246, 220, 160] };

/** Writes the original pixel icons at block resolution. */
export async function drawIcons(outDir: string): Promise<Prepared[]> {
  await mkdir(outDir, { recursive: true });
  const out: Prepared[] = [];
  for (const [name, rows] of Object.entries(ICONS)) {
    const w = Math.max(...rows.map((r) => r.length));
    const h = rows.length;
    const c = createCanvas(w, h);
    const g = c.getContext("2d");
    const data = g.createImageData(w, h);
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const col = ICON_COLOURS[ch];
        if (!col) return;
        const i = (y * w + x) * 4;
        data.data[i] = col[0];
        data.data[i + 1] = col[1];
        data.data[i + 2] = col[2];
        data.data[i + 3] = 255;
      }),
    );
    g.putImageData(data, 0, 0);
    await writeFile(path.join(outDir, name), await c.encode("png"));
    out.push({ name, from: "original", treatment: `original pixel icon drawn in code, ${w}x${h}`, width: w, height: h });
  }
  return out;
}

export async function prepareImages(nasaDir: string, outDir: string, list: Treatment[] = TREATMENTS): Promise<Prepared[]> {
  await mkdir(outDir, { recursive: true });
  const out: Prepared[] = [];
  for (const t of list) {
    const img = await loadImage(path.join(nasaDir, `${t.id}.jpg`));
    const [cx, cy, cw, ch] = t.crop ?? [0, 0, img.width, img.height];
    const w = t.width;
    const h = Math.max(1, Math.round((w * ch) / cw));
    const c = createCanvas(w, h);
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    if (t.mode === "px" && Math.max(cw / w, ch / h) > 2) {
      // Area-like downscale in steps so blocks average their pixels instead of sampling one.
      let srcCanvas = createCanvas(cw, ch);
      srcCanvas.getContext("2d").drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch);
      let sw = cw;
      let sh = ch;
      while (sw / 2 > w) {
        const next = createCanvas(Math.round(sw / 2), Math.round(sh / 2));
        const ng = next.getContext("2d");
        ng.imageSmoothingQuality = "high";
        ng.drawImage(srcCanvas, 0, 0, sw, sh, 0, 0, next.width, next.height);
        srcCanvas = next;
        sw = next.width;
        sh = next.height;
      }
      g.drawImage(srcCanvas, 0, 0, sw, sh, 0, 0, w, h);
    } else g.drawImage(img, cx, cy, cw, ch, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h);
    const d = data.data;
    const n = w * h;
    const luma = new Float32Array(n);
    const alpha = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const y = (0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!) / 255;
      luma[i] = y;
      let a = 1;
      if (t.key) {
        const k = Math.max(0, Math.min(1, (y - 0.04) / 0.06));
        a = k * k * (3 - 2 * k);
      }
      if (t.circle) {
        const px = (i % w) + 0.5 - w / 2;
        const py = Math.floor(i / w) + 0.5 - h / 2;
        const r = Math.min(w, h) / 2;
        const edge = r - Math.hypot(px, py);
        a *= t.mode === "px" ? (edge >= 0 ? 1 : 0) : Math.max(0, Math.min(1, edge));
      }
      alpha[i] = a;
    }
    // Contrast stretch over the visible pixels (2nd..98th percentile).
    const vis = [...luma].filter((_, i) => alpha[i]! > 0.5).sort((a, b) => a - b);
    const lo = vis[Math.floor(vis.length * 0.02)] ?? 0;
    const hi = vis[Math.floor(vis.length * 0.98)] ?? 1;
    const norm = (v: number) => Math.max(0, Math.min(1, (v - lo) / Math.max(0.05, hi - lo)));
    const levels = t.mode === "poster" ? 3 : (t.levels ?? 5);
    for (let i = 0; i < n; i++) {
      let v = norm(luma[i]!);
      if (t.mode !== "heat") v = Math.min(levels - 1, Math.floor(v * levels)) / (levels - 1);
      // Posters use the warm half of the gradient (flat red, amber, cream), like a screen print.
      const col = heat(t.mode === "poster" ? 0.45 + v * 0.55 : v);
      let a = alpha[i]!;
      if (t.mode !== "heat") a = a > 0.5 ? 1 : 0;
      d[i * 4] = Math.round(col[0]);
      d[i * 4 + 1] = Math.round(col[1]);
      d[i * 4 + 2] = Math.round(col[2]);
      d[i * 4 + 3] = Math.round(a * 255);
    }
    if (t.mode === "px") {
      // One-block ink outline around the object, like a sprite.
      const solid = new Uint8Array(n);
      for (let i = 0; i < n; i++) solid[i] = d[i * 4 + 3]! > 0 ? 1 : 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const inside = solid[i] === 1;
          const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
          const nextToEmpty = inside && (border || !solid[i - 1] || !solid[i + 1] || !solid[i - w] || !solid[i + w]);
          if (nextToEmpty) {
            d[i * 4] = INK[0];
            d[i * 4 + 1] = INK[1];
            d[i * 4 + 2] = INK[2];
          }
        }
    }
    g.putImageData(data, 0, 0);
    await writeFile(path.join(outDir, t.name), await c.encode("png"));
    out.push({ name: t.name, from: t.id, treatment: `${t.mode}${t.key ? "+luma-key" : ""}${t.circle ? "+disc" : ""}${t.crop ? ` crop ${t.crop.join(",")}` : ""}, ${w}x${h}`, width: w, height: h });
  }
  return out;
}
