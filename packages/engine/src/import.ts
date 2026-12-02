/**
 * Imports any supported media file into a project: images, fonts, video and
 * audio. Media files are probed locally with FFmpeg for size and duration.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadImage } from "@napi-rs/canvas";
import type { PatchResult } from "@layerstage/core";
import { probeMedia } from "./media.ts";
import type { ImportAssetOptions, ProjectStore } from "./store.ts";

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
  /** The same file (same bytes) was already in the project: its asset is reused and nothing is added. */
  existing?: boolean;
}

export interface MediaImportOptions {
  ffmpegPath?: string;
  /** Name for the asset id instead of the file name. */
  name?: string;
  /** Recorded in history.jsonl; default "import" (the person). */
  actor?: string;
  message?: string;
  license?: ImportAssetOptions["license"];
  /** Only accept these kinds (for example no fonts from agents). */
  kinds?: MediaImportOutcome["kind"][];
}

export async function importMediaFile(store: ProjectStore, file: string, options: string | MediaImportOptions = {}): Promise<MediaImportOutcome> {
  const opts: MediaImportOptions = typeof options === "string" ? { ffmpegPath: options } : options;
  const ffmpegPath = opts.ffmpegPath;
  const ext = path.extname(file).toLowerCase();
  const id = assetIdFor(opts.name ?? file, new Set(Object.keys(store.project.assets)));
  const mime = MIME[ext];
  if (!mime) throw new Error(`${path.basename(file)}: unsupported file type`);
  const kind: MediaImportOutcome["kind"] = IMAGE_EXTENSIONS.includes(ext) ? "image" : FONT_EXTENSIONS.includes(ext) ? "font" : VIDEO_EXTENSIONS.includes(ext) ? "video" : "audio";
  if (opts.kinds && !opts.kinds.includes(kind)) throw new Error(`${path.basename(file)}: ${kind} files are not accepted here`);
  // The same bytes already in the project: reuse that asset instead of adding "name-2", "name-3".
  const sha256 = createHash("sha256").update(await readFile(file)).digest("hex");
  // Same name too ("score", "score-2", ...): an identical file imported on purpose under another name is a new asset.
  const base = assetIdFor(opts.name ?? file, new Set());
  const same = Object.entries(store.project.assets).find(([assetId, a]) => a.sha256 === sha256 && a.kind === kind && (assetId === base || new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d+$`).test(assetId)));
  if (same) {
    const project = store.project;
    const diff = { nodes: { added: [], removed: [], changed: [] }, variables: [], tokens: [], assets: [], compositions: [], affected_compositions: [] };
    return { asset_id: same[0], kind, existing: true, result: { ok: true, project, revision: project.revision, inverse: { base_revision: project.revision, ops: [] }, diff } };
  }
  const meta = { ...(opts.actor ? { actor: opts.actor } : {}), ...(opts.message ? { message: opts.message } : {}), ...(opts.license ? { license: opts.license } : {}) };
  if (IMAGE_EXTENSIONS.includes(ext)) {
    const image = await loadImage(await readFile(file));
    return { asset_id: id, kind: "image", result: await store.importAsset(file, { asset_id: id, kind: "image", mime, width: image.width, height: image.height, ...meta }) };
  }
  if (FONT_EXTENSIONS.includes(ext)) {
    const family = path
      .basename(file, ext)
      .replace(/[-_](Regular|Variable|VariableFont.*)$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2");
    return { asset_id: id, kind: "font", result: await store.importAsset(file, { asset_id: id, kind: "font", mime, family, ...meta }) };
  }
  const info = await probeMedia(file, ffmpegPath);
  if (info.video && VIDEO_EXTENSIONS.includes(ext)) {
    return {
      asset_id: id,
      kind: "video",
      result: await store.importAsset(file, { asset_id: id, kind: "video", mime, width: info.video.width, height: info.video.height, duration: info.duration, has_audio: Boolean(info.audio), ...meta }),
    };
  }
  if (!info.audio) throw new Error(`${path.basename(file)}: no audio stream found`);
  return { asset_id: id, kind: "audio", result: await store.importAsset(file, { asset_id: id, kind: "audio", mime, duration: info.duration, ...meta }) };
}
