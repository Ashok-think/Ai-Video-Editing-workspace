/**
 * Local renderer: paints compositions with Skia (@napi-rs/canvas) using the
 * shared painter from @layerstage/render. No network access, no browser, no project
 * code execution: the project is data, and only that data is drawn.
 * Video layers are decoded locally with FFmpeg, frame by frame.
 */
import { readFile } from "node:fs/promises";
import { Canvas, GlobalFonts, ImageData, loadImage, type Image } from "@napi-rs/canvas";
import { evaluateComposition, findComposition, ticksPerFrame, type Project, type Rational } from "@layerstage/core";
import { fontAlias, paintDisplayList, type Ctx2D } from "@layerstage/render";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { VideoDecoder, decodeSize } from "./media.ts";
import { resolveInside } from "./paths.ts";

export class MissingMediaError extends Error {
  override name = "MissingMediaError";
}

const registeredFonts = new Map<string, string>();

function assetKey(assetId: string, sha: string) {
  return `${assetId}:${sha}`;
}

/** One decoder per video layer, so two layers showing the same file at different times stay independent. */
interface LayerVideo {
  decoder: VideoDecoder;
  canvas: Canvas;
  key: string;
}

/** Jumps forward by more than this many frames restart the decoder at the target instead of decoding through. */
const MAX_SKIP_FRAMES = 45;

export class LocalRenderer {
  private images = new Map<string, Image>();
  private fonts = new Map<string, string>();
  private canvases = new Map<string, Canvas>();
  private videos = new Map<string, LayerVideo>();

  constructor(
    private readonly projectDir: string,
    private readonly ffmpegPath?: string,
  ) {}

  /** Loads every font and image the project references. Safe to call after each edit: unchanged assets are cached by hash. */
  async prepare(project: Project): Promise<void> {
    for (const [assetId, asset] of Object.entries(project.assets)) {
      if (asset.kind === "font") {
        const key = assetKey(assetId, asset.sha256);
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
        const key = assetKey(assetId, asset.sha256);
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

  /** Decoded frame for one video layer at a source time. Reads forward when possible. */
  private async videoFrame(project: Project, nodeId: string, assetId: string, sourceTicks: number, fps: Rational): Promise<Canvas> {
    const asset = project.assets[assetId];
    if (!asset || asset.kind !== "video") throw new MissingMediaError(`Video asset "${assetId}" not found`);
    const tpf = ticksPerFrame(fps);
    const key = `${assetKey(assetId, asset.sha256)}@${fps.num}/${fps.den}`;
    let layer = this.videos.get(nodeId);
    const offset = layer ? Math.round((sourceTicks - layer.decoder.startTicks) / tpf) : -1;
    // A finished decoder holds its last frame for any later time, so it is not restarted past the end of the file.
    const farAhead = layer !== undefined && offset - layer.decoder.index > MAX_SKIP_FRAMES && !(layer.decoder.finished && layer.decoder.last);
    if (!layer || layer.key !== key || offset < layer.decoder.index || farAhead) {
      layer?.decoder.close();
      const file = await resolveInside(this.projectDir, asset.path);
      const ffmpeg = await resolveFfmpeg(this.ffmpegPath);
      const size = decodeSize(asset.width ?? 2, asset.height ?? 2);
      const decoder = new VideoDecoder(ffmpeg.path, file, sourceTicks, fps, size.width, size.height);
      layer = { decoder, canvas: layer?.key === key ? layer.canvas : new Canvas(size.width, size.height), key };
      this.videos.set(nodeId, layer);
    }
    const target = Math.max(0, Math.round((sourceTicks - layer.decoder.startTicks) / tpf));
    let pixels = layer.decoder.last;
    while (layer.decoder.index < target) {
      const next = await layer.decoder.next();
      if (!next || next === pixels) break; // end of file: hold the last frame
      pixels = next;
    }
    pixels ??= await layer.decoder.next();
    if (!pixels) throw new MissingMediaError(`Video asset "${assetId}" produced no frames`);
    const { width, height } = layer.decoder;
    layer.canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength), width, height), 0, 0);
    return layer.canvas;
  }

  /**
   * Renders one frame. Throws MissingMediaError instead of silently producing
   * a frame without its media (a failure mode the research found in existing tools).
   */
  async renderFrame(project: Project, compositionId: string, tick: number): Promise<Canvas> {
    const comp = findComposition(project, compositionId);
    if (!comp) throw new Error(`Composition "${compositionId}" not found`);
    const list = evaluateComposition(project, compositionId, tick);
    const fps = comp.kind === "video" ? comp.fps : { num: 30, den: 1 };
    const frames = new Map<string, Canvas>();
    for (const item of list.items) {
      if (item.type === "video") frames.set(item.node_id, await this.videoFrame(project, item.node_id, item.asset_id, item.source_time, fps));
    }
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
          return asset ? this.images.get(assetKey(assetId, asset.sha256)) : undefined;
        },
        videoFrame: (_assetId, _ticks, nodeId) => frames.get(nodeId),
        fontFamily: (assetId) => {
          const alias = this.fonts.get(assetId);
          if (!alias) missing.push(`font ${assetId}`);
          return alias ?? fontAlias(assetId);
        },
      },
      { onMissingImage: (assetId, nodeId) => missing.push(`media ${assetId} (node ${nodeId})`) },
    );
    if (missing.length) throw new MissingMediaError(`Missing media while rendering ${compositionId}: ${missing.join(", ")}. Call prepare() first.`);
    return canvas;
  }

  /** Registered family name of the project's body font (for labels drawn over a frame), if it has one. Call after prepare(). */
  labelFont(project: Project): string | undefined {
    const body = project.tokens["font.body"];
    const preferred = body?.type === "font" ? body.asset_id : undefined;
    const id = preferred && this.fonts.has(preferred) ? preferred : [...this.fonts.keys()][0];
    return id ? this.fonts.get(id) : undefined;
  }

  /** Stops every video decoder. Call when an export or preview is done. */
  dispose() {
    for (const v of this.videos.values()) v.decoder.close();
    this.videos.clear();
  }
}
