/**
 * Regenerates examples/launch-kit: a logo PNG and project.json with one still
 * poster and one 8 second reel that share copy (content variables), brand
 * colours and fonts (style tokens) and the logo (a shared asset).
 *
 * Run: pnpm example
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Canvas } from "@napi-rs/canvas";
import { parseProject, secondsToTicks, type Asset, type Project } from "@layerstage/core";
import { serializeProject } from "@layerstage/engine";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "examples", "launch-kit");
const assetsDir = path.join(dir, "assets");

const s = secondsToTicks;
const OFL = "SIL Open Font License 1.1";

async function fileAsset(file: string, extra: Omit<Asset, "path" | "sha256" | "bytes">): Promise<Asset> {
  const bytes = await readFile(path.join(assetsDir, file));
  return {
    ...extra,
    path: `assets/${file}`,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.byteLength,
  };
}

/** A flat raster logo: deliberately an image, so its inner shapes are not editable. */
async function drawLogo(file: string) {
  const size = 512;
  const canvas = new Canvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 8, 0, Math.PI * 2);
  ctx.fill();
  // Three stacked "layers".
  const colors = ["#111111", "#ff5a36", "#111111"];
  colors.forEach((color, i) => {
    ctx.save();
    ctx.translate(size / 2, 170 + i * 86);
    ctx.scale(1, 0.5);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = color;
    ctx.fillRect(-110, -110, 220, 220);
    ctx.restore();
  });
  await writeFile(path.join(assetsDir, file), await canvas.encode("png"));
  return size;
}

const authored = { source: "authored" as const, actor: "example" };

async function main() {
  const logoSize = await drawLogo("logo-mark.png");

  const project: Project = {
    format: "layerstage.project",
    schema_version: 1,
    project_id: "launch-kit",
    name: "Launch kit",
    revision: 0,
    assets: {
      "font-anton": await fileAsset("Anton-Regular.ttf", {
        kind: "font",
        mime: "font/ttf",
        family: "Anton",
        license: { name: OFL, notice_path: "assets/Anton-OFL.txt", source_url: "https://github.com/google/fonts/tree/main/ofl/anton" },
      }),
      "font-archivo-black": await fileAsset("ArchivoBlack-Regular.ttf", {
        kind: "font",
        mime: "font/ttf",
        family: "Archivo Black",
        license: { name: OFL, notice_path: "assets/ArchivoBlack-OFL.txt", source_url: "https://github.com/google/fonts/tree/main/ofl/archivoblack" },
      }),
      "font-inter": await fileAsset("Inter-Variable.ttf", {
        kind: "font",
        mime: "font/ttf",
        family: "Inter",
        license: { name: OFL, notice_path: "assets/Inter-OFL.txt", source_url: "https://github.com/google/fonts/tree/main/ofl/inter" },
      }),
      "logo-mark": await fileAsset("logo-mark.png", {
        kind: "image",
        mime: "image/png",
        width: logoSize,
        height: logoSize,
        license: { name: "Generated for this repository by scripts/create-example.ts" },
      }),
    },
    tokens: {
      "brand.primary": { type: "color", value: "#ff5a36" },
      "brand.ink": { type: "color", value: "#111111" },
      "brand.paper": { type: "color", value: "#f6f1e7" },
      "font.heading": { type: "font", asset_id: "font-anton" },
      "font.body": { type: "font", asset_id: "font-inter" },
    },
    variables: {
      headline: { type: "text", value: "Edit every layer", description: "Main headline, shared by the poster and the reel" },
      subhead: { type: "text", value: "One project for your images and your video." },
      cta: { type: "text", value: "Try the beta" },
    },
    compositions: [
      {
        composition_id: "poster",
        name: "Poster 4:5",
        kind: "image",
        stage: { width: 1080, height: 1350, background: { token: "brand.paper" } },
        nodes: [
          {
            node_id: "poster-band",
            name: "Brand band",
            type: "rect",
            transform: { x: 0, y: 0, width: 1080, height: 520, rotation: 0, opacity: 1 },
            fill: { token: "brand.primary" },
            radius: 0,
            provenance: authored,
          },
          {
            node_id: "poster-logo",
            name: "Logo",
            type: "image",
            component_id: "logo-mark",
            transform: { x: 80, y: 80, width: 150, height: 150, rotation: 0, opacity: 1 },
            asset_id: "logo-mark",
            fit: "contain",
            provenance: authored,
          },
          {
            node_id: "poster-headline",
            name: "Headline",
            type: "text",
            transform: { x: 80, y: 560, width: 920, height: 400, rotation: 0, opacity: 1 },
            text: { variable: "headline" },
            style: { font: { token: "font.heading" }, size: 168, color: { token: "brand.ink" }, align: "left", vertical_align: "top", line_height: 0.95, letter_spacing: 0 },
            provenance: authored,
          },
          {
            node_id: "poster-subhead",
            name: "Subhead",
            type: "text",
            transform: { x: 80, y: 980, width: 900, height: 130, rotation: 0, opacity: 1 },
            text: { variable: "subhead" },
            style: { font: { token: "font.body" }, size: 44, color: { token: "brand.ink" }, align: "left", vertical_align: "top", line_height: 1.25, letter_spacing: 0 },
            provenance: authored,
          },
          {
            node_id: "poster-cta-bg",
            name: "CTA button",
            type: "rect",
            transform: { x: 80, y: 1160, width: 440, height: 110, rotation: 0, opacity: 1 },
            fill: { token: "brand.ink" },
            radius: 55,
            provenance: authored,
          },
          {
            node_id: "poster-cta",
            name: "CTA label",
            type: "text",
            transform: { x: 80, y: 1160, width: 440, height: 110, rotation: 0, opacity: 1 },
            text: { variable: "cta" },
            style: { font: { token: "font.heading" }, size: 54, color: { token: "brand.paper" }, align: "center", vertical_align: "middle", line_height: 1, letter_spacing: 1 },
            provenance: authored,
          },
        ],
      },
      {
        composition_id: "reel",
        name: "Reel 9:16",
        kind: "video",
        fps: { num: 30, den: 1 },
        duration: s(8),
        stage: { width: 1080, height: 1920, background: { token: "brand.ink" } },
        nodes: [
          {
            node_id: "reel-accent",
            name: "Accent block",
            type: "rect",
            transform: { x: 0, y: 1260, width: 1080, height: 660, rotation: 0, opacity: 1 },
            fill: { token: "brand.primary" },
            radius: 0,
            animations: [
              {
                property: "y",
                keys: [
                  { at: 0, value: 1920, easing: "ease-out" },
                  { at: s(0.6), value: 1260, easing: "linear" },
                ],
              },
            ],
            provenance: authored,
          },
          {
            node_id: "reel-logo",
            name: "Logo",
            type: "image",
            component_id: "logo-mark",
            transform: { x: 440, y: 220, width: 200, height: 200, rotation: 0, opacity: 1 },
            asset_id: "logo-mark",
            fit: "contain",
            animations: [
              {
                property: "opacity",
                keys: [
                  { at: 0, value: 0, easing: "ease-out" },
                  { at: s(0.5), value: 1, easing: "linear" },
                ],
              },
            ],
            provenance: authored,
          },
          {
            node_id: "reel-headline",
            name: "Headline",
            type: "text",
            transform: { x: 80, y: 520, width: 920, height: 560, rotation: 0, opacity: 1 },
            timing: { start: s(0.5), duration: s(7.5) },
            text: { variable: "headline" },
            style: { font: { token: "font.heading" }, size: 190, color: { token: "brand.paper" }, align: "center", vertical_align: "middle", line_height: 0.95, letter_spacing: 0 },
            animations: [
              {
                property: "opacity",
                keys: [
                  { at: 0, value: 0, easing: "ease-out" },
                  { at: s(0.5), value: 1, easing: "linear" },
                ],
              },
              {
                property: "y",
                keys: [
                  { at: 0, value: 600, easing: "ease-out" },
                  { at: s(0.6), value: 520, easing: "linear" },
                ],
              },
            ],
            provenance: authored,
          },
          {
            node_id: "reel-subhead",
            name: "Subhead",
            type: "text",
            transform: { x: 120, y: 1090, width: 840, height: 150, rotation: 0, opacity: 1 },
            timing: { start: s(1.5), duration: s(6.5) },
            text: { variable: "subhead" },
            style: { font: { token: "font.body" }, size: 48, color: { token: "brand.paper" }, align: "center", vertical_align: "top", line_height: 1.25, letter_spacing: 0 },
            animations: [
              {
                property: "opacity",
                keys: [
                  { at: 0, value: 0, easing: "ease-out" },
                  { at: s(0.4), value: 1, easing: "linear" },
                ],
              },
            ],
            provenance: authored,
          },
          {
            node_id: "reel-cta-bg",
            name: "CTA button",
            type: "rect",
            transform: { x: 290, y: 1540, width: 500, height: 130, rotation: 0, opacity: 1 },
            timing: { start: s(4.5), duration: s(3.5) },
            fill: { token: "brand.ink" },
            radius: 65,
            animations: [
              {
                property: "scale",
                keys: [
                  { at: 0, value: 0.6, easing: "ease-out" },
                  { at: s(0.4), value: 1, easing: "linear" },
                ],
              },
            ],
            provenance: authored,
          },
          {
            node_id: "reel-cta",
            name: "CTA label",
            type: "text",
            transform: { x: 290, y: 1540, width: 500, height: 130, rotation: 0, opacity: 1 },
            timing: { start: s(4.5), duration: s(3.5) },
            text: { variable: "cta" },
            style: { font: { token: "font.heading" }, size: 62, color: { token: "brand.paper" }, align: "center", vertical_align: "middle", line_height: 1, letter_spacing: 1 },
            animations: [
              {
                property: "scale",
                keys: [
                  { at: 0, value: 0.6, easing: "ease-out" },
                  { at: s(0.4), value: 1, easing: "linear" },
                ],
              },
            ],
            provenance: authored,
          },
        ],
      },
    ],
  };

  const valid = parseProject(project);
  await writeFile(path.join(dir, "project.json"), serializeProject(valid));
  process.stdout.write(`Wrote ${path.join(dir, "project.json")}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  if (error && typeof error === "object" && "issues" in error) process.stderr.write(`${JSON.stringify((error as { issues: unknown }).issues, null, 2)}\n`);
  process.exitCode = 1;
});
