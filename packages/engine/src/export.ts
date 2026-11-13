import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { findComposition, frameCount, ticksPerFrame, ticksToSeconds, type Project } from "@layerstage/core";
import { licensingNote, resolveFfmpeg, type FfmpegInfo } from "./ffmpeg.ts";
import { LocalRenderer } from "./renderer.ts";

export type VideoFormat = "mp4" | "webm";

export interface ExportReport {
  composition_id: string;
  project_revision: number;
  format: "png" | VideoFormat;
  output: string;
  bytes: number;
  width: number;
  height: number;
  frames: number;
  fps?: string;
  duration_seconds?: number;
  encoder?: string;
  timings_ms: { prepare: number; render: number; encode_wait: number; total: number };
  /** Average milliseconds to evaluate and paint one frame (excludes encoding). */
  ms_per_frame: number;
  /** Peak resident memory of this Node process during the export, in MiB. Does not include the FFmpeg child. */
  peak_rss_mib: number;
  ffmpeg?: Pick<FfmpegInfo, "path" | "source" | "version" | "license" | "configuration">;
  licensing_note?: string;
  created_at: string;
}

function rssMib() {
  return process.memoryUsage().rss / (1024 * 1024);
}

async function writeReport(output: string, report: ExportReport) {
  await writeFile(`${output}.report.json`, `${JSON.stringify(report, null, 2)}\n`);
}

/** Exports one frame of a composition as PNG. For video compositions, `tick` picks the frame. */
export async function exportPng(projectDir: string, project: Project, compositionId: string, output: string, tick = 0): Promise<ExportReport> {
  const t0 = performance.now();
  let peak = rssMib();
  const renderer = new LocalRenderer(projectDir);
  await renderer.prepare(project);
  const t1 = performance.now();
  const canvas = renderer.renderFrame(project, compositionId, tick);
  const png = await canvas.encode("png");
  const t2 = performance.now();
  peak = Math.max(peak, rssMib());
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, png);
  const report: ExportReport = {
    composition_id: compositionId,
    project_revision: project.revision,
    format: "png",
    output,
    bytes: png.byteLength,
    width: canvas.width,
    height: canvas.height,
    frames: 1,
    timings_ms: { prepare: t1 - t0, render: t2 - t1, encode_wait: 0, total: performance.now() - t0 },
    ms_per_frame: t2 - t1,
    peak_rss_mib: Math.round(peak),
    created_at: new Date().toISOString(),
  };
  await writeReport(output, report);
  return report;
}

export interface VideoExportOptions {
  format?: VideoFormat;
  ffmpegPath?: string;
  /** Called after each frame is handed to the encoder. */
  onProgress?(frame: number, total: number): void;
  signal?: AbortSignal;
}

function encoderArgs(format: VideoFormat, info: FfmpegInfo): { encoder: string; args: string[] } {
  // RGBA to BT.709 limited-range YUV, tagged so players show the intended colours.
  const color = ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
  if (format === "mp4") {
    const encoder = info.encoders.includes("libx264") ? "libx264" : info.encoders.includes("libopenh264") ? "libopenh264" : undefined;
    if (!encoder) throw new Error(`This FFmpeg build (${info.source}) has no H.264 encoder (libx264 or libopenh264). Use format "webm" or set LAYERSTAGE_FFMPEG.`);
    const tune = encoder === "libx264" ? ["-preset", "medium", "-crf", "18"] : ["-b:v", "8M"];
    return { encoder, args: [...color, "-c:v", encoder, ...tune, "-movflags", "+faststart"] };
  }
  if (!info.encoders.includes("libvpx-vp9")) throw new Error(`This FFmpeg build (${info.source}) has no VP9 encoder (libvpx-vp9).`);
  return { encoder: "libvpx-vp9", args: [...color, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "30", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4"] };
}

/**
 * Renders every frame of a video composition and streams raw RGBA frames to
 * FFmpeg. Frame times are exact integer ticks (frame * ticksPerFrame), so
 * there is no accumulated rounding drift.
 */
export async function exportVideo(projectDir: string, project: Project, compositionId: string, output: string, options: VideoExportOptions = {}): Promise<ExportReport> {
  const format = options.format ?? "mp4";
  const comp = findComposition(project, compositionId);
  if (!comp) throw new Error(`Composition "${compositionId}" not found`);
  if (comp.kind !== "video") throw new Error(`Composition "${compositionId}" is an image; export it as PNG`);

  const t0 = performance.now();
  let peak = rssMib();
  const info = await resolveFfmpeg(options.ffmpegPath);
  const { encoder, args } = encoderArgs(format, info);
  const renderer = new LocalRenderer(projectDir);
  await renderer.prepare(project);
  const tPrepared = performance.now();

  const { width, height } = comp.stage;
  const total = frameCount(comp.duration, comp.fps);
  const tpf = ticksPerFrame(comp.fps);
  await mkdir(path.dirname(output), { recursive: true });

  const ffmpegArgs = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-framerate", `${comp.fps.num}/${comp.fps.den}`,
    "-i", "pipe:0",
    ...args,
    "-an", "-map_metadata", "-1",
    output,
  ];
  const child = spawn(info.path, ffmpegArgs, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => {
    stderr += d.toString();
    if (stderr.length > 20000) stderr = stderr.slice(-20000);
  });
  const exited = new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? -1));
  });

  let renderMs = 0;
  try {
    for (let frame = 0; frame < total; frame++) {
      if (options.signal?.aborted) throw new Error("Export cancelled");
      const fStart = performance.now();
      const canvas = renderer.renderFrame(project, compositionId, frame * tpf);
      const pixels = canvas.data();
      renderMs += performance.now() - fStart;
      if (!child.stdin.write(pixels)) await once(child.stdin, "drain");
      if (frame % 15 === 0) peak = Math.max(peak, rssMib());
      options.onProgress?.(frame + 1, total);
    }
    child.stdin.end();
  } catch (error) {
    child.kill("SIGKILL");
    await exited.catch(() => undefined);
    throw error;
  }
  const tRendered = performance.now();
  const code = await exited;
  if (code !== 0) throw new Error(`FFmpeg exited with code ${code}: ${stderr.trim()}`);
  const tDone = performance.now();
  const bytes = (await stat(output)).size;

  const report: ExportReport = {
    composition_id: compositionId,
    project_revision: project.revision,
    format,
    output,
    bytes,
    width,
    height,
    frames: total,
    fps: `${comp.fps.num}/${comp.fps.den}`,
    duration_seconds: ticksToSeconds(comp.duration),
    encoder,
    timings_ms: { prepare: tPrepared - t0, render: renderMs, encode_wait: tDone - tRendered, total: tDone - t0 },
    ms_per_frame: renderMs / total,
    peak_rss_mib: Math.round(Math.max(peak, rssMib())),
    ffmpeg: { path: info.path, source: info.source, version: info.version, license: info.license, configuration: info.configuration },
    licensing_note: licensingNote(info, encoder),
    created_at: new Date().toISOString(),
  };
  await writeReport(output, report);
  return report;
}

export interface DecodedVideo {
  frames: number;
  /** One MD5 per decoded frame, for frame-accurate determinism checks (C6). */
  frameHashes: string[];
}

/** Decodes a video with FFmpeg and returns per-frame hashes. Fails if the file does not decode. */
export async function decodeVideoFrames(file: string, ffmpegPath?: string): Promise<DecodedVideo> {
  const info = await resolveFfmpeg(ffmpegPath);
  const child = spawn(info.path, ["-hide_banner", "-v", "error", "-i", file, "-map", "0:v:0", "-f", "framemd5", "-"], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (d: Buffer) => (out += d.toString()));
  child.stderr.on("data", (d: Buffer) => (err += d.toString()));
  const [code] = (await once(child, "close")) as [number];
  if (code !== 0) throw new Error(`Decoding ${file} failed: ${err.trim()}`);
  const frameHashes = out
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(",").pop()!.trim());
  return { frames: frameHashes.length, frameHashes };
}
