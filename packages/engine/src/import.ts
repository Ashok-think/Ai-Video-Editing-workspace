/**
 * Imports any supported media file into a project: images, fonts, video and
 * audio. Media files are probed locally with FFmpeg for size and duration.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadImage } from "@napi-rs/canvas";
import type { PatchResult } from "@layerstage/core";
import { probeMedia } from "./media.ts";
import type { ProjectStore } from "./store.ts";

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
export const FONT_EXTENSIONS = [".ttf", ".otf"];
export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm", ".m4v", ".mkv"];
export const AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".opus", ".flac"];
export const IMPORT_EXTENSIONS = [...IMAGE_EXTENSIONS, ...FONT_EXTENSIONS, ...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS];

const MIME: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".ttf": "font/ttf", ".otf": "font/otf",
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac",
};

/** A free, valid asset id derived from a file name. */
export function assetIdFor(fileName: string, taken: Set<string>): string {
  const base = path.basename(fileName, path.extname(fileName));
  const root = base.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/, "").slice(0, 40) || "asset";
  let id = root;
  for (let i = 2; taken.has(id); i++) id = `${root}-${i}`;
  return id;
}

export interface MediaImportOutcome {
  asset_id: string;
  kind: "image" | "font" | "video" | "audio";
  result: PatchResult;
}

export async function importMediaFile(store: ProjectStore, file: string, ffmpegPath?: string): Promise<MediaImportOutcome> {
  const ext = path.extname(file).toLowerCase();
  const id = assetIdFor(file, new Set(Object.keys(store.project.assets)));
  const mime = MIME[ext];
  if (!mime) throw new Error(`${path.basename(file)}: unsupported file type`);
  if (IMAGE_EXTENSIONS.includes(ext)) {
    const image = await loadImage(await readFile(file));
    return { asset_id: id, kind: "image", result: await store.importAsset(file, { asset_id: id, kind: "image", mime, width: image.width, height: image.height }) };
  }
  if (FONT_EXTENSIONS.includes(ext)) {
    const family = path
      .basename(file, ext)
      .replace(/[-_](Regular|Variable|VariableFont.*)$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2");
    return { asset_id: id, kind: "font", result: await store.importAsset(file, { asset_id: id, kind: "font", mime, family }) };
  }
  const info = await probeMedia(file, ffmpegPath);
  if (info.video && VIDEO_EXTENSIONS.includes(ext)) {
    return {
      asset_id: id,
      kind: "video",
      result: await store.importAsset(file, { asset_id: id, kind: "video", mime, width: info.video.width, height: info.video.height, duration: info.duration, has_audio: Boolean(info.audio) }),
    };
  }
  if (!info.audio) throw new Error(`${path.basename(file)}: no audio stream found`);
  return { asset_id: id, kind: "audio", result: await store.importAsset(file, { asset_id: id, kind: "audio", mime, duration: info.duration }) };
}
