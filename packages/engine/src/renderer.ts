/**
 * Local renderer: paints compositions with Skia (@napi-rs/canvas) using the
 * shared painter from @layerstage/render. No network access, no browser, no project
 * code execution: the project is data, and only that data is drawn.
 */
import { readFile } from "node:fs/promises";
import { Canvas, GlobalFonts, loadImage, type Image } from "@napi-rs/canvas";
import { evaluateComposition, findComposition, type Project } from "@layerstage/core";
import { fontAlias, paintDisplayList, type Ctx2D } from "@layerstage/render";
import { resolveInside } from "./paths.ts";

export class MissingMediaError extends Error {
  override name = "MissingMediaError";
}

const registeredFonts = new Map<string, string>();

function fontKey(assetId: string, sha: string) {
  return `${assetId}:${sha}`;
}

export class LocalRenderer {
  private images = new Map<string, Image>();
  private fonts = new Map<string, string>();
  private canvases = new Map<string, Canvas>();

  constructor(private readonly projectDir: string) {}

  /** Loads every font and image the project references. Safe to call after each edit: unchanged assets are cached by hash. */
  async prepare(project: Project): Promise<void> {
    for (const [assetId, asset] of Object.entries(project.assets)) {
      if (asset.kind === "font") {
        const key = fontKey(assetId, asset.sha256);
        let alias = registeredFonts.get(key);
        if (!alias) {
          alias = `${fontAlias(assetId)}-${asset.sha256.slice(0, 8)}`;
          const file = await resolveInside(this.projectDir, asset.path);
          const ok = GlobalFonts.registerFromPath(file, alias);
          if (!ok) throw new MissingMediaError(`Font asset "${assetId}" (${asset.path}) could not be loaded`);
          registeredFonts.set(key, alias);
        }
        this.fonts.set(assetId, alias);
      } else if (asset.kind === "image") {
        const key = fontKey(assetId, asset.sha256);
        if (!this.images.has(key)) {
          const file = await resolveInside(this.projectDir, asset.path);
          const image = await loadImage(await readFile(file));
          this.images.set(key, image);
        }
      }
    }
  }

  private canvasFor(width: number, height: number): Canvas {
    const key = `${width}x${height}`;
    let canvas = this.canvases.get(key);
    if (!canvas) {
      canvas = new Canvas(width, height);
      this.canvases.set(key, canvas);
    }
    return canvas;
  }

  /**
   * Renders one frame. Throws MissingMediaError instead of silently producing
   * a frame without its media (a failure mode the research found in existing tools).
   */
  renderFrame(project: Project, compositionId: string, tick: number): Canvas {
    const comp = findComposition(project, compositionId);
    if (!comp) throw new Error(`Composition "${compositionId}" not found`);
    const list = evaluateComposition(project, compositionId, tick);
    const canvas = this.canvasFor(list.width, list.height);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, list.width, list.height);
    const missing: string[] = [];
    paintDisplayList(
      ctx as unknown as Ctx2D,
      list,
      {
        image: (assetId) => {
          const asset = project.assets[assetId];
          return asset ? this.images.get(fontKey(assetId, asset.sha256)) : undefined;
        },
        fontFamily: (assetId) => {
          const alias = this.fonts.get(assetId);
          if (!alias) missing.push(`font ${assetId}`);
          return alias ?? fontAlias(assetId);
        },
      },
      { onMissingImage: (assetId, nodeId) => missing.push(`image ${assetId} (node ${nodeId})`) },
    );
    if (missing.length) throw new MissingMediaError(`Missing media while rendering ${compositionId}: ${missing.join(", ")}. Call prepare() first.`);
    return canvas;
  }
}
