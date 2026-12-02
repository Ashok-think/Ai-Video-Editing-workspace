/**
 * Rules for media_import: which local files and which URLs an agent may bring
 * into a project. This is how media made by other tools (voice-overs from
 * ElevenLabs, clips from Higgsfield, Kling or Veo, any MCP server the person
 * connected) gets into LayerStage, without LayerStage integrating each service.
 *
 * - Local files: only real media files (image, video, audio), only from a few
 *   folders where generators save their output, at most MAX_IMPORT_BYTES.
 *   Links are resolved first, so a link cannot point outside those folders.
 * - URLs: https only, no addresses on this computer or the local network
 *   (checked again on every redirect), streamed to a temporary file with the
 *   same size limit.
 * The file is then decoded or probed (importMediaFile) before it is copied
 * into the project, so a renamed non-media file is rejected.
 */
import { lookup } from "node:dns/promises";
import { createWriteStream } from "node:fs";
import { mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { isIP } from "node:net";
import os from "node:os";
import path from "node:path";
import { AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, sfxDir } from "@layerstage/engine";

export const MAX_IMPORT_BYTES = 500 * 1024 * 1024;
export const MEDIA_EXTENSIONS = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS];

/**
 * Folders agents may import from: the project, the temp folder, Downloads,
 * Desktop (ElevenLabs' local MCP server saves there by default), Movies or
 * Videos, Music, and any folder listed in LAYERSTAGE_IMPORT_DIRS (separated
 * by the system path separator, ";" on Windows and ":" elsewhere).
 */
export function importFolders(projectDir: string, env: NodeJS.ProcessEnv = process.env, home = os.homedir(), tmp = os.tmpdir()): string[] {
  const extra = (env.LAYERSTAGE_IMPORT_DIRS ?? "").split(path.delimiter).map((d) => d.trim()).filter(Boolean);
  // LayerStage's own bundled sounds too: sound_plan places them by file, so importing them must not be refused.
  const bundled = sfxDir();
  return [projectDir, tmp, ...["Downloads", "Desktop", "Movies", "Videos", "Music"].map((d) => path.join(home, d)), ...extra, ...(bundled ? [path.join(bundled, "files")] : [])].map((d) => path.resolve(d));
}

/** Windows and macOS file systems ignore case by default. */
const fold = (p: string) => (process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p);

function inside(file: string, dir: string): boolean {
  const rel = path.relative(fold(dir), fold(file));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Checks a local file an agent wants to import. Returns its real path. */
export async function checkLocalFile(file: string, folders: string[]): Promise<string> {
  if (!path.isAbsolute(file)) throw new Error("Give the full path of the file");
  const ext = path.extname(file).toLowerCase();
  if (!MEDIA_EXTENSIONS.includes(ext)) throw new Error(`Only image, video and audio files can be imported (${MEDIA_EXTENSIONS.join(" ")})`);
  let real: string;
  try {
    real = await realpath(file);
  } catch {
    throw new Error(`File not found: ${file}`);
  }
  const info = await stat(real);
  if (!info.isFile()) throw new Error("That is not a file");
  if (info.size > MAX_IMPORT_BYTES) throw new Error(`The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB`);
  const realFolders = await Promise.all(folders.map((d) => realpath(d).catch(() => d)));
  if (!realFolders.some((d) => inside(real, d))) throw new Error(`Agents can import files only from these folders: ${folders.join(", ")}. Save the file there, or ask the person to import it, or add the folder to LAYERSTAGE_IMPORT_DIRS.`);
  return real;
}

/** True for loopback, private, link-local and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
  }
  return true;
}

/** Resolves a host name and refuses addresses on this computer or the local network. */
export async function checkPublicUrl(raw: string, resolve: (host: string) => Promise<string[]> = defaultResolve): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Not a valid URL");
  }
  if (url.protocol !== "https:") throw new Error("Only https:// links can be imported");
  if (url.username || url.password) throw new Error("Links with a user name or password are not accepted");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new Error("Links to this computer or the local network are not accepted");
  const addresses = isIP(host) ? [host] : await resolve(host);
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new Error("Links to this computer or the local network are not accepted");
  return url;
}

async function defaultResolve(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((a) => a.address);
}

const EXT_FOR_TYPE: Record<string, string> = {
  "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp",
  "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "video/x-matroska": ".mkv",
  "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/aac": ".aac", "audio/ogg": ".ogg", "audio/opus": ".opus", "audio/flac": ".flac", "audio/x-flac": ".flac",
};

export interface Downloaded {
  file: string;
  /** Final URL after redirects. */
  url: string;
  cleanup(): Promise<void>;
}

export interface DownloadOptions {
  fetch?: typeof fetch;
  resolve?: (host: string) => Promise<string[]>;
  maxBytes?: number;
  timeoutMs?: number;
}

/** Downloads a media file to a temporary folder, following at most 5 redirects, each checked. */
export async function downloadMedia(raw: string, options: DownloadOptions = {}): Promise<Downloaded> {
  const doFetch = options.fetch ?? fetch;
  const maxBytes = options.maxBytes ?? MAX_IMPORT_BYTES;
  const signal = AbortSignal.timeout(options.timeoutMs ?? 10 * 60 * 1000);
  let url = await checkPublicUrl(raw, options.resolve);
  let response: Response | undefined;
  for (let hop = 0; hop <= 5; hop++) {
    response = await doFetch(url, { redirect: "manual", signal, headers: { accept: "image/*,video/*,audio/*,*/*;q=0.5" } });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      url = await checkPublicUrl(new URL(response.headers.get("location")!, url).toString(), options.resolve);
      await response.body?.cancel();
      response = undefined;
      continue;
    }
    break;
  }
  if (!response) throw new Error("Too many redirects");
  if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status}`);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new Error(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);

  const type = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  const urlExt = path.extname(decodeURIComponent(url.pathname)).toLowerCase();
  const ext = MEDIA_EXTENSIONS.includes(urlExt) ? urlExt : EXT_FOR_TYPE[type];
  if (!ext) throw new Error(`Not an image, video or audio file (type ${type || "unknown"})`);
  const base = path.basename(decodeURIComponent(url.pathname), urlExt).replace(/[^\w.-]+/g, "-").slice(0, 60) || "download";

  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-import-"));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  const file = path.join(dir, `${base}${ext}`);
  try {
    const out = createWriteStream(file);
    let bytes = 0;
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        bytes += chunk.byteLength;
        if (bytes > maxBytes) throw new Error(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
        if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
      }
    } finally {
      await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
    }
    if (bytes === 0) throw new Error("The download was empty");
    return { file, url: url.toString(), cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
