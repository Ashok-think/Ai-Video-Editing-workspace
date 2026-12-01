/** Explicitly approved, pinned local transcription resources. Installation never runs binaries. */
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { unzipSync } from "fflate";

export interface SpeechResource {
  id: string;
  url: string;
  bytes: number;
  sha256: string;
}

export const MANAGED_SPEECH_RESOURCES: readonly SpeechResource[] = Object.freeze([
  Object.freeze({ id: "whisper-bin-x64.zip", url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip", bytes: 8_928_640, sha256: "6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb" }),
  Object.freeze({ id: "ggml-tiny.en.bin", url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.en.bin", bytes: 77_704_715, sha256: "921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f" }),
]);

export interface ManagedSpeechStatus {
  available: boolean;
  supported: boolean;
  dir: string;
  whisperCli?: string;
  model?: string;
  reason?: string;
  model_info: { id: "tiny.en"; language: "en"; multilingual: false };
  download: { bytes: number; model: "tiny.en"; language: "en"; resources: readonly SpeechResource[] };
}

export interface SpeechDownloadProgress { resource: string; downloaded: number; total: number }

const VERSION = "whisper-b5454-tiny-en-5359861c";
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const MIT_TERMS = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
const NOTICES = `whisper.cpp b5454 — MIT License
Copyright (c) 2023-2026 The ggml authors
https://github.com/ggml-org/whisper.cpp/blob/b5454/LICENSE
${MIT_TERMS}

OpenAI Whisper tiny.en weights (converted by ggerganov/whisper.cpp) — MIT License
Copyright (c) 2022 OpenAI
https://github.com/openai/whisper/blob/main/LICENSE
${MIT_TERMS}

Downloads are fixed to the URLs, byte counts and SHA-256 values in installation.json.
This English-only tiny model is a compact local option. Review its transcript and word timing.
`;

function speechDir(dir?: string): string {
  return path.resolve(dir ?? process.env.LAYERSTAGE_SPEECH_DIR ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "LayerStage", "speech"));
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== "" && !relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative);
}

async function fileHash(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

/** Low-level checked transport, exported for offline fixtures. The installer uses only the fixed catalog. */
export async function downloadSpeechResource(resource: SpeechResource, destination: string, opts: { signal?: AbortSignal; onProgress?: (progress: SpeechDownloadProgress) => void } = {}): Promise<void> {
  const signal = AbortSignal.any([AbortSignal.timeout(10 * 60_000), ...(opts.signal ? [opts.signal] : [])]);
  // Bounded ranges avoid long CDN streams being cut off by intermediary limits.
  const chunkSize = 16 * 1024 * 1024;
  const ranged = resource.bytes > chunkSize;
  async function responseFor(start: number, end: number): Promise<Response> {
    let url = new URL(resource.url);
    for (let redirects = 0; redirects <= 5; redirects++) {
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Speech resources require HTTPS without embedded credentials.");
      const response = await fetch(url, { redirect: "manual", signal, ...(ranged ? { headers: { Range: `bytes=${start}-${end}` } } : {}) });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location || redirects === 5) throw new Error(`Too many or invalid download redirects for ${resource.id}.`);
        url = new URL(location, url);
        continue;
      }
      if (response.status !== (ranged ? 206 : 200) || !response.body) throw new Error(`Could not download ${resource.id}: HTTP ${response.status}${ranged ? "; byte-range support is required" : ""}.`);
      const advertised = response.headers.get("content-length");
      if ((advertised !== null && Number(advertised) !== end - start + 1) || (ranged && response.headers.get("content-range") !== `bytes ${start}-${end}/${resource.bytes}`)) {
        await response.body.cancel();
        throw new Error(`Unexpected download size or range for ${resource.id}. Expected ${resource.bytes} bytes in total.`);
      }
      return response;
    }
    throw new Error(`Too many download redirects for ${resource.id}.`);
  }
  const handle = await open(destination, "wx");
  let complete = false;
  let bytes = 0;
  const hash = createHash("sha256");
  try {
    while (bytes < resource.bytes) {
      const end = ranged ? Math.min(resource.bytes - 1, bytes + chunkSize - 1) : resource.bytes - 1;
      const response = await responseFor(bytes, end);
      const reader = response.body!.getReader();
      let rangeComplete = false;
      try {
        for (;;) {
          const next = await reader.read();
          if (next.done) break;
          bytes += next.value.byteLength;
          if (bytes > end + 1) throw new Error(`Download exceeded the ${resource.bytes}-byte cap for ${resource.id}.`);
          hash.update(next.value);
          await handle.writeFile(next.value);
          opts.onProgress?.({ resource: resource.id, downloaded: bytes, total: resource.bytes });
        }
        if (bytes !== end + 1) throw new Error(`Integrity check failed for ${resource.id}: incomplete download range.`);
        rangeComplete = true;
      } finally {
        if (!rangeComplete) await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    }
    if (bytes !== resource.bytes || hash.digest("hex") !== resource.sha256) throw new Error(`Integrity check failed for ${resource.id}. The previous installation was preserved; retry the download.`);
    complete = true;
  } finally {
    await handle.close();
    if (!complete) await rm(destination, { force: true });
  }
}

interface ZipEntry { name: string; size: number; directory: boolean }

/** Check metadata before allocating decompressed output. No links, traversal, ZIP64 or encrypted entries. */
export function speechArchiveEntries(zip: Uint8Array): ZipEntry[] {
  const data = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1;
  for (let at = data.length - 22; at >= Math.max(0, data.length - 65_557); at--) {
    if (data.readUInt32LE(at) === 0x06054b50 && at + 22 + data.readUInt16LE(at + 20) === data.length) { end = at; break; }
  }
  if (end < 0 || data.readUInt16LE(end + 4) || data.readUInt16LE(end + 6)) throw new Error("Invalid or multipart speech archive.");
  const count = data.readUInt16LE(end + 10);
  const centralSize = data.readUInt32LE(end + 12);
  let at = data.readUInt32LE(end + 16);
  const centralEnd = at + centralSize;
  if (!count || count > 512 || count === 0xffff || centralEnd > end || data.readUInt16LE(end + 8) !== count) throw new Error("Speech archive exceeds its entry limit or uses unsupported ZIP64.");
  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > centralEnd || data.readUInt32LE(at) !== 0x02014b50) throw new Error("Invalid speech archive directory.");
    const flags = data.readUInt16LE(at + 8);
    const method = data.readUInt16LE(at + 10);
    const compressed = data.readUInt32LE(at + 20);
    const size = data.readUInt32LE(at + 24);
    const nameLength = data.readUInt16LE(at + 28);
    const extraLength = data.readUInt16LE(at + 30);
    const commentLength = data.readUInt16LE(at + 32);
    const attributes = data.readUInt32LE(at + 38);
    const type = (attributes >>> 16) & 0xf000;
    const next = at + 46 + nameLength + extraLength + commentLength;
    if (next > centralEnd || !nameLength || flags & 1 || ![0, 8].includes(method) || (type && type !== 0x8000 && type !== 0x4000) || attributes & 0x400) throw new Error("Unsupported, encrypted or linked entry in speech archive.");
    const name = new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(at + 46, at + 46 + nameLength));
    const directory = name.endsWith("/");
    const parts = (directory ? name.slice(0, -1) : name).split("/");
    if (name.includes("\\") || name.includes("\0") || name.startsWith("/") || parts.some((part) => !part || part === "." || part === ".." || /[:*?"<>|]|[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error("Unsafe path in speech archive.");
    const key = name.toLowerCase().replace(/\/$/, "");
    if (names.has(key)) throw new Error("Duplicate path in speech archive.");
    names.add(key);
    total += size;
    if (size > 128 * 1024 * 1024 || total > 256 * 1024 * 1024 || (size > 1024 * 1024 && size / Math.max(1, compressed) > 250)) throw new Error("Speech archive exceeds decompression limits.");
    entries.push({ name, size, directory });
    at = next;
  }
  if (at !== centralEnd) throw new Error("Invalid speech archive directory size.");
  return entries;
}

function unpack(zip: Uint8Array): { entries: ZipEntry[]; files: Record<string, Uint8Array>; cli: string } {
  const entries = speechArchiveEntries(zip);
  const cli = entries.filter((entry) => !entry.directory && path.posix.basename(entry.name).toLowerCase() === "whisper-cli.exe");
  if (cli.length !== 1) throw new Error("The speech archive must contain exactly one whisper-cli.exe.");
  const files = unzipSync(zip);
  for (const entry of entries) if (!entry.directory && files[entry.name]?.length !== entry.size) throw new Error(`Invalid decompressed speech file: ${entry.name}.`);
  return { entries, files, cli: cli[0]!.name };
}

async function checkedFile(root: string, relative: string, bytes: number, digest: string): Promise<string> {
  const file = path.resolve(root, relative);
  if (!inside(root, file)) throw new Error("Speech installation contains an unsafe file path.");
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size !== bytes || !inside(await realpath(root), await realpath(file)) || await fileHash(file) !== digest) throw new Error(`Speech installation integrity check failed: ${relative}.`);
  return file;
}

async function verifyInstallation(installed: string): Promise<{ whisperCli: string; model: string }> {
  const [archive, modelResource] = MANAGED_SPEECH_RESOURCES as readonly [SpeechResource, SpeechResource];
  const archivePath = await checkedFile(installed, archive.id, archive.bytes, archive.sha256);
  const model = await checkedFile(installed, modelResource.id, modelResource.bytes, modelResource.sha256);
  const bundle = unpack(await readFile(archivePath));
  // Compare executable and DLL bytes to the retained, pinned archive rather than trusting a mutable manifest.
  for (const entry of bundle.entries) if (!entry.directory) await checkedFile(installed, `runtime/${entry.name}`, entry.size, sha256(bundle.files[entry.name]!));
  return { whisperCli: path.join(installed, "runtime", ...bundle.cli.split("/")), model };
}

/** Reads and verifies locally installed resources. Never starts processes or downloads. */
export async function resourceStatus(opts: { dir?: string } = {}): Promise<ManagedSpeechStatus> {
  const dir = speechDir(opts.dir);
  const supported = process.platform === "win32" && process.arch === "x64";
  const base: ManagedSpeechStatus = { available: false, supported, dir, model_info: { id: "tiny.en", language: "en", multilingual: false }, download: { bytes: MANAGED_SPEECH_RESOURCES.reduce((sum, resource) => sum + resource.bytes, 0), model: "tiny.en", language: "en", resources: MANAGED_SPEECH_RESOURCES } };
  if (!supported) return { ...base, reason: "The managed local transcription package currently supports Windows x64. You can still configure an existing whisper.cpp installation." };
  try {
    const pointer = JSON.parse(await readFile(path.join(dir, "current.json"), "utf8")) as { installation?: string };
    if (!pointer.installation || !new RegExp(`^${VERSION}-[a-f0-9-]{36}$`).test(pointer.installation)) throw new Error("No valid managed transcription installation is selected.");
    const installed = path.join(dir, "versions", pointer.installation);
    return { ...base, available: true, ...await verifyInstallation(installed) };
  } catch (error) {
    return { ...base, reason: (error as NodeJS.ErrnoException).code === "ENOENT" ? "Local transcription resources are not installed. Approve their download to enable local speech recognition." : (error as Error).message };
  }
}

/** Downloads only after explicit consent, installs atomically and preserves any working previous version. */
export async function installManagedSpeech(opts: { confirmed_download: boolean; dir?: string; signal?: AbortSignal; onProgress?: (progress: SpeechDownloadProgress) => void }): Promise<ManagedSpeechStatus> {
  if (opts.confirmed_download !== true) throw new Error("Local transcription downloads require confirmed_download:true after the user approves the 86,633,355-byte download.");
  if (process.platform !== "win32" || process.arch !== "x64") throw new Error("Managed transcription installation currently requires Windows x64.");
  const dir = speechDir(opts.dir);
  const existing = await resourceStatus({ dir });
  if (existing.available) return existing;
  await mkdir(dir, { recursive: true });
  const lockPath = path.join(dir, ".speech-install.lock");
  const owner = randomUUID();
  const lock = await open(lockPath, "wx").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error(`A speech-resource installation is already running (${lockPath}). If an earlier process crashed, confirm no installation is active before removing this lock.`);
    throw error;
  });
  let stage: string | undefined;
  const pointerStage = path.join(dir, `.current-${owner}.json`);
  try {
    await lock.writeFile(owner);
    stage = path.join(dir, `.install-${owner}`);
    await mkdir(stage);
    for (const resource of MANAGED_SPEECH_RESOURCES) {
      for (let attempt = 0; ; attempt++) {
        try { await downloadSpeechResource(resource, path.join(stage, resource.id), opts); break; }
        catch (error) {
          if (attempt === 0 && error instanceof TypeError && !opts.signal?.aborted) continue;
          throw new Error(`Could not install ${resource.id}: ${(error as Error).message}. The previous installation was preserved. Check the connection and retry.`, { cause: error });
        }
      }
    }
    const bundle = unpack(await readFile(path.join(stage, MANAGED_SPEECH_RESOURCES[0]!.id)));
    for (const entry of bundle.entries) {
      const destination = path.resolve(stage, "runtime", ...entry.name.split("/"));
      if (!inside(stage, destination)) throw new Error("Unsafe speech extraction path.");
      if (entry.directory) await mkdir(destination, { recursive: true });
      else {
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination, bundle.files[entry.name]!, { flag: "wx" });
      }
    }
    await writeFile(path.join(stage, "NOTICES.txt"), NOTICES);
    await writeFile(path.join(stage, "installation.json"), `${JSON.stringify({ version: VERSION, installed_at: new Date().toISOString(), resources: MANAGED_SPEECH_RESOURCES, cli: bundle.cli }, null, 2)}\n`);
    await verifyInstallation(stage);
    const installation = `${VERSION}-${owner}`;
    await mkdir(path.join(dir, "versions"), { recursive: true });
    await rename(stage, path.join(dir, "versions", installation));
    stage = undefined;
    await writeFile(pointerStage, `${JSON.stringify({ installation })}\n`, { flag: "wx" });
    await rename(pointerStage, path.join(dir, "current.json"));
    const installed = await resourceStatus({ dir });
    if (!installed.available) throw new Error(`Installed speech resources could not be verified: ${installed.reason}`);
    return installed;
  } finally {
    await rm(pointerStage, { force: true });
    if (stage) {
      const resolved = path.resolve(stage);
      if (path.dirname(resolved) !== dir || !path.basename(resolved).startsWith(".install-")) throw new Error("Refusing to remove an unexpected speech staging directory.");
      await rm(resolved, { recursive: true, force: true });
    }
    await lock.close();
    if (await readFile(lockPath, "utf8").catch(() => undefined) === owner) await rm(lockPath);
  }
}
