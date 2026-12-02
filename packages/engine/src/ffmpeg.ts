/**
 * FFmpeg discovery and licence reporting (audit correction C4).
 *
 * FFmpeg is LGPL by default but becomes GPL when built with --enable-gpl (for
 * example to include libx264), and non-redistributable with --enable-nonfree.
 * Which licence applies depends on the exact binary, so every export records
 * the binary's version, configure flags and the encoder used. Nothing in this
 * repository redistributes FFmpeg. The ffmpeg-static dev dependency (a GPL
 * build) is only a development and test convenience.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export type FfmpegLicense = "LGPL-2.1-or-later" | "LGPL-3.0-or-later" | "GPL-2.0-or-later" | "GPL-3.0-or-later" | "nonfree";

export interface FfmpegInfo {
  path: string;
  source: "explicit" | "env:LAYERSTAGE_FFMPEG" | "ffmpeg-static (dev dependency)" | "PATH";
  version: string;
  configuration: string[];
  license: FfmpegLicense;
  encoders: string[];
}

export class FfmpegNotFoundError extends Error {
  override name = "FfmpegNotFoundError";
}

export function licenseFromConfiguration(flags: string[]): FfmpegLicense {
  const has = (f: string) => flags.includes(f);
  if (has("--enable-nonfree")) return "nonfree";
  if (has("--enable-gpl")) return has("--enable-version3") ? "GPL-3.0-or-later" : "GPL-2.0-or-later";
  return has("--enable-version3") ? "LGPL-3.0-or-later" : "LGPL-2.1-or-later";
}

async function probe(path: string, source: FfmpegInfo["source"]): Promise<FfmpegInfo> {
  const { stdout } = await run(path, ["-hide_banner", "-version"], { timeout: 15000 });
  const lines = stdout.split("\n");
  const version = (lines[0] ?? "").replace(/^ffmpeg version\s+/, "").split(" ")[0] ?? "unknown";
  const configLine = lines.find((l) => l.startsWith("configuration:")) ?? "";
  const configuration = configLine
    .replace(/^configuration:\s*/, "")
    .split(/\s+/)
    .filter((f) => f.startsWith("--"));
  const enc = await run(path, ["-hide_banner", "-encoders"], { timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
  const encoders = enc.stdout
    .split("\n")
    .map((l) => l.trim().match(/^[VAS][F.][S.][X.][B.][D.]\s+(\S+)/)?.[1])
    .filter((e): e is string => Boolean(e));
  return { path, source, version, configuration, license: licenseFromConfiguration(configuration), encoders };
}

let cached: Promise<FfmpegInfo> | undefined;

/** Forgets the FFmpeg found before, so the next resolveFfmpeg looks again (after the person installs one). */
export function resetFfmpegCache(): void {
  cached = undefined;
}

/**
 * ffmpeg.exe files installed where this process's PATH may not reach: winget's
 * per-user packages and links (a running app keeps the PATH it started with),
 * Scoop and Chocolatey shims, and the usual hand-made folders. Windows only;
 * looks only, never runs or installs anything.
 */
export async function findInstalledFfmpeg(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): Promise<string[]> {
  if (platform !== "win32") return [];
  const found: string[] = [];
  const add = (file: string) => {
    if (existsSync(file) && !found.some((f) => f.toLowerCase() === file.toLowerCase())) found.push(file);
  };
  if (env.LOCALAPPDATA) {
    add(join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", "ffmpeg.exe"));
    const packages = join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages");
    for (const pkg of (await readdir(packages).catch(() => [] as string[])).filter((d) => /ffmpeg/i.test(d)).sort()) {
      add(join(packages, pkg, "bin", "ffmpeg.exe"));
      for (const sub of (await readdir(join(packages, pkg)).catch(() => [] as string[])).sort().reverse()) add(join(packages, pkg, sub, "bin", "ffmpeg.exe"));
    }
  }
  if (env.USERPROFILE) add(join(env.USERPROFILE, "scoop", "shims", "ffmpeg.exe"));
  if (env.ProgramData) add(join(env.ProgramData, "chocolatey", "bin", "ffmpeg.exe"));
  for (const root of [env.ProgramFiles, env.SystemDrive ? `${env.SystemDrive}\\` : undefined]) if (root) add(join(root, "ffmpeg", "bin", "ffmpeg.exe"));
  return found;
}

/** Finds FFmpeg: explicit path, then LAYERSTAGE_FFMPEG, then the ffmpeg-static dev dependency, then PATH. */
export function resolveFfmpeg(explicit?: string): Promise<FfmpegInfo> {
  if (explicit) return probe(explicit, "explicit");
  cached ??= (async () => {
    const candidates: [string, FfmpegInfo["source"]][] = [];
    if (process.env.LAYERSTAGE_FFMPEG) candidates.push([process.env.LAYERSTAGE_FFMPEG, "env:LAYERSTAGE_FFMPEG"]);
    try {
      const require = createRequire(import.meta.url);
      const staticPath = require("ffmpeg-static") as string | null;
      if (staticPath) candidates.push([staticPath, "ffmpeg-static (dev dependency)"]);
    } catch {
      // Not installed: fine outside development.
    }
    candidates.push(["ffmpeg", "PATH"]);
    const errors: string[] = [];
    for (const [path, source] of candidates) {
      try {
        return await probe(path, source);
      } catch (error) {
        errors.push(`${source}: ${(error as Error).message}`);
      }
    }
    throw new FfmpegNotFoundError(`FFmpeg not found. Install it in LayerStage under Settings → Better results, or set LAYERSTAGE_FFMPEG to an ffmpeg binary. Tried: ${errors.join("; ")}`);
  })();
  cached.catch(() => {
    cached = undefined;
  });
  return cached;
}

/** Plain-language licensing note written into every export report. */
export function licensingNote(info: FfmpegInfo, encoder: string): string {
  if (info.license === "nonfree") return `FFmpeg build is non-free (${info.source}); output is for local testing only and the binary must not be redistributed.`;
  if (info.license.startsWith("GPL")) {
    return `Encoded with ${encoder} in a ${info.license} FFmpeg build (${info.source}). Fine for local use. This binary is not cleared for redistribution with a closed-source app; see docs/specs/ENCODING_AND_LICENSING.md.`;
  }
  return `Encoded with ${encoder} in an ${info.license} FFmpeg build (${info.source}). Check the patent and notice obligations for ${encoder} before distribution.`;
}
