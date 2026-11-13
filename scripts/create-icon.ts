/**
 * Draws the LayerStage app icon (1024×1024 PNG) used by the desktop installers.
 * electron-builder derives the Windows .ico and macOS .icns from it.
 *
 * Run: pnpm icon
 */
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Canvas } from "@napi-rs/canvas";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "apps", "desktop", "build", "icon.png");

const size = 1024;
const canvas = new Canvas(size, size);
const ctx = canvas.getContext("2d");

// Rounded square background.
const r = 220;
ctx.beginPath();
ctx.moveTo(r, 0);
ctx.arcTo(size, 0, size, size, r);
ctx.arcTo(size, size, 0, size, r);
ctx.arcTo(0, size, 0, 0, r);
ctx.arcTo(0, 0, size, 0, r);
ctx.closePath();
const bg = ctx.createLinearGradient(0, 0, size, size);
bg.addColorStop(0, "#2a2550");
bg.addColorStop(1, "#16171b");
ctx.fillStyle = bg;
ctx.fill();

// Three stacked layers on a stage: the bottom one is a "stage" bar.
const layers = [
  { y: 640, color: "#8b7bff", alpha: 1 },
  { y: 500, color: "#b3a8ff", alpha: 0.95 },
  { y: 360, color: "#ffffff", alpha: 0.95 },
];
for (const layer of layers) {
  ctx.save();
  ctx.globalAlpha = layer.alpha;
  ctx.translate(size / 2, layer.y);
  ctx.scale(1, 0.5);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = layer.color;
  ctx.fillRect(-230, -230, 460, 460);
  ctx.restore();
}
ctx.fillStyle = "#8b7bff";
ctx.globalAlpha = 0.6;
ctx.fillRect(212, 860, 600, 28);

await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, await canvas.encode("png"));
process.stdout.write(`Wrote ${out}\n`);
