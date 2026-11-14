/**
 * Loads project fonts and images into the page (video and audio: media.ts). Fonts are registered under
 * the same deterministic alias scheme as the exporter, so the preview uses the
 * project's own font files, never system fonts.
 */
import type { Project } from "@layerstage/core";
import { fontAlias, type PaintResources } from "@layerstage/render";
import type { Backend } from "./backend.ts";
import { registerMediaUrl, videoFrame } from "./media.ts";

const images = new Map<string, HTMLImageElement>();
const fonts = new Map<string, string>();
const pending = new Map<string, Promise<void>>();

const key = (assetId: string, sha: string) => `${assetId}:${sha}`;

async function loadFont(alias: string, url: string) {
  const face = new FontFace(alias, `url("${url}")`);
  await face.load();
  document.fonts.add(face);
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  // CORS mode (the asset protocol allows it), so canvases that draw it stay readable for thumbnails and PNG export.
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  return img;
}

/** Loads every asset not loaded yet. Resolves when all are ready; failures are reported, not thrown. */
export async function prepareAssets(project: Project, backend: Backend): Promise<string[]> {
  const failures: string[] = [];
  const jobs: Promise<void>[] = [];
  for (const [assetId, asset] of Object.entries(project.assets)) {
    const k = key(assetId, asset.sha256);
    if (images.has(k) || fonts.has(k)) continue;
    const url = backend.assetUrl(project, assetId);
    if (!url) continue;
    // Video and audio stream on demand (see media.ts); only their address is recorded here.
    if (asset.kind === "video" || asset.kind === "audio") {
      registerMediaUrl(assetId, asset.sha256, url);
      continue;
    }
    let job = pending.get(k);
    if (!job) {
      if (asset.kind === "font") {
        const alias = `${fontAlias(assetId)}-${asset.sha256.slice(0, 8)}`;
        job = loadFont(alias, url).then(() => {
          fonts.set(k, alias);
        });
      } else if (asset.kind === "image") {
        job = loadImage(url).then((img) => {
          images.set(k, img);
        });
      } else continue;
      job = job.catch(() => {
        failures.push(`${asset.kind} ${assetId}`);
      }).finally(() => pending.delete(k));
      pending.set(k, job);
    }
    jobs.push(job);
  }
  await Promise.all(jobs);
  return failures;
}

/**
 * Paint resources for the preview. Pass `video` from the main viewer so video
 * layers are seeked or played to the right frame; thumbnails reuse whatever
 * frame the viewer last showed.
 */
export function paintResources(project: Project, video?: { playing: boolean }): PaintResources {
  return {
    image: (assetId) => {
      const asset = project.assets[assetId];
      return asset ? images.get(key(assetId, asset.sha256)) : undefined;
    },
    videoFrame: (assetId, sourceTicks, nodeId) => videoFrame(project, nodeId, assetId, sourceTicks, video),
    fontFamily: (assetId) => {
      const asset = project.assets[assetId];
      return (asset && fonts.get(key(assetId, asset.sha256))) ?? fontAlias(assetId);
    },
  };
}
