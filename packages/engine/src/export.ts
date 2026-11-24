import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { crc32 } from "node:zlib";
import type { Canvas } from "@napi-rs/canvas";
import { TICKS_PER_SECOND, audioClips, creditsFor, findComposition, frameCount, ticksPerFrame, ticksToSeconds, type AudioClip, type Credits, type Project } from "@layerstage/core";
import { CREDIT_LABEL, CREDIT_LABEL_AI, paintCreditLabel, type Ctx2D } from "@layerstage/render";
import { licensingNote, resolveFfmpeg, type FfmpegInfo } from "./ffmpeg.ts";
import { probeMedia } from "./media.ts";
import { resolveInside } from "./paths.ts";
import { LocalRenderer } from "./renderer.ts";
import { readHistory } from "./store.ts";

/** Name written into exported files as the creating software. */
export const SOFTWARE = "LayerStage";

/** How exports disclose AI involvement. Metadata is always written; the visible label is optional. */
export interface DisclosureOptions {
  /** Paint a small "Made with AI · LayerStage" label on every frame: never, only when an AI was involved, or always. Default "never". */
  label?: "never" | "ai" | "always";
}

async function creditsOf(projectDir: string, project: Project, compositionId: string): Promise<Credits> {
  return creditsFor(project, compositionId, await readHistory(projectDir));
}

function labelText(credits: Credits, mode: DisclosureOptions["label"]): string | undefined {
  if (mode === "always") return credits.ai_involved ? CREDIT_LABEL_AI : CREDIT_LABEL;
  if (mode === "ai" && credits.ai_involved) return CREDIT_LABEL_AI;
  return undefined;
}

function paintLabel(canvas: Canvas, text: string | undefined, family: string | undefined) {
  if (!text || !family) return;
  paintCreditLabel(canvas.getContext("2d") as unknown as Ctx2D, canvas.width, canvas.height, text, family);
}

/**
 * Adds UTF-8 text (iTXt) chunks right after the IHDR chunk of a PNG, for
 * example Software and Comment, so viewers and tools can read who made it.
 * Exported for tests.
 */
export function withPngText(png: Buffer, entries: Record<string, string>): Buffer {
  const ihdrEnd = 8 + 4 + 4 + 13 + 4; // signature, then IHDR length, type, data and CRC
  if (png.subarray(12, 16).toString("latin1") !== "IHDR") throw new Error("Not a PNG");
  const chunks = Object.entries(entries).map(([keyword, text]) => {
    const data = Buffer.concat([Buffer.from(keyword.slice(0, 79), "latin1"), Buffer.from([0, 0, 0, 0, 0]), Buffer.from(text, "utf8")]);
    const type = Buffer.from("iTXt", "latin1");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([type, data])) >>> 0);
    return Buffer.concat([length, type, data, crc]);
  });
  return Buffer.concat([png.subarray(0, ihdrEnd), ...chunks, png.subarray(ihdrEnd)]);
}

/** Reads the iTXt and tEXt chunks of a PNG. Exported for tests. */
export function readPngText(png: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let offset = 8;
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("latin1");
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "tEXt" || type === "iTXt") {
      const zero = data.indexOf(0);
      const key = data.subarray(0, zero).toString("latin1");
      if (type === "tEXt") out[key] = data.subarray(zero + 1).toString("latin1");
      else {
        // compression flag, method, then language and translated keyword, each zero-terminated
        const lang = data.indexOf(0, zero + 3);
        const translated = data.indexOf(0, lang + 1);
        out[key] = data.subarray(translated + 1).toString("utf8");
      }
    }
    if (type === "IEND") break;
    offset += 12 + length;
  }
  return out;
}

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
  /** Audio track of a video export. */
  audio?: { clips: number; encoder: string };
  timings_ms: { prepare: number; render: number; encode_wait: number; total: number };
  /** Average milliseconds to evaluate and paint one frame (excludes encoding). */
  ms_per_frame: number;
  /** Peak resident memory of this Node process during the export, in MiB. Does not include the FFmpeg child. */
  peak_rss_mib: number;
  ffmpeg?: Pick<FfmpegInfo, "path" | "source" | "version" | "license" | "configuration">;
  licensing_note?: string;
  /** AI disclosure written into the file's metadata, and the visible label if one was painted. */
  credits: Credits & { label?: string };
  created_at: string;
}

function rssMib() {
  return process.memoryUsage().rss / (1024 * 1024);
}

async function writeReport(output: string, report: ExportReport) {
  await writeFile(`${output}.report.json`, `${JSON.stringify(report, null, 2)}\n`);
}

/** Exports one frame of a composition as PNG. For video compositions, `tick` picks the frame. */
export async function exportPng(projectDir: string, project: Project, compositionId: string, output: string, tick = 0, ffmpegPath?: string, disclosure: DisclosureOptions = {}): Promise<ExportReport> {
  const t0 = performance.now();
  let peak = rssMib();
  const renderer = new LocalRenderer(projectDir, ffmpegPath);
  await renderer.prepare(project);
  const credits = await creditsOf(projectDir, project, compositionId);
  const label = labelText(credits, disclosure.label);
  const t1 = performance.now();
  let png: Buffer;
  let size: { width: number; height: number };
  try {
    const canvas = await renderer.renderFrame(project, compositionId, tick);
    paintLabel(canvas, label, renderer.labelFont(project));
    png = withPngText(await canvas.encode("png"), { Software: SOFTWARE, Comment: credits.text, ...(credits.ai_involved ? { "AI-Assisted": credits.agents.join(", ") || "yes" } : {}) });
    size = { width: canvas.width, height: canvas.height };
  } finally {
    renderer.dispose();
  }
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
    width: size.width,
    height: size.height,
    frames: 1,
    timings_ms: { prepare: t1 - t0, render: t2 - t1, encode_wait: 0, total: performance.now() - t0 },
    ms_per_frame: t2 - t1,
    peak_rss_mib: Math.round(peak),
    credits: { ...credits, ...(label ? { label } : {}) },
    created_at: new Date().toISOString(),
  };
  await writeReport(output, report);
  return report;
}

export interface VideoExportOptions extends DisclosureOptions {
  format?: VideoFormat;
  ffmpegPath?: string;
  /** Called after each frame is handed to the encoder. */
  onProgress?(frame: number, total: number): void;
  signal?: AbortSignal;
}

const seconds = (ticks: number) => (ticks / TICKS_PER_SECOND).toFixed(6);

function videoCodec(format: VideoFormat, info: FfmpegInfo): { encoder: string; args: string[] } {
  if (format === "mp4") {
    const encoder = info.encoders.includes("libx264") ? "libx264" : info.encoders.includes("libopenh264") ? "libopenh264" : undefined;
    if (!encoder) throw new Error(`This FFmpeg build (${info.source}) has no H.264 encoder (libx264 or libopenh264). Use format "webm" or set LAYERSTAGE_FFMPEG.`);
    const tune = encoder === "libx264" ? ["-preset", "medium", "-crf", "18"] : ["-b:v", "8M"];
    return { encoder, args: ["-c:v", encoder, ...tune, "-movflags", "+faststart"] };
  }
  if (!info.encoders.includes("libvpx-vp9")) throw new Error(`This FFmpeg build (${info.source}) has no VP9 encoder (libvpx-vp9).`);
  return { encoder: "libvpx-vp9", args: ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "30", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4"] };
}

function audioCodec(format: VideoFormat, info: FfmpegInfo): { encoder: string; args: string[] } | undefined {
  if (format === "mp4") return info.encoders.includes("aac") ? { encoder: "aac", args: ["-c:a", "aac", "-b:a", "192k"] } : undefined;
  return info.encoders.includes("libopus") ? { encoder: "libopus", args: ["-c:a", "libopus", "-b:a", "160k"] } : undefined;
}

export interface AudioMixPlan {
  inputs: string[];
  filter: string;
  clips: number;
}

/**
 * FFmpeg inputs and filter graph that mix every audible clip onto the
 * composition timeline: trim, gain, fades and placement per clip, then a sum
 * padded or cut to exactly the composition length. Input 0 is the video pipe.
 * Exported for tests.
 */
export function planAudioMix(clips: (AudioClip & { file: string })[], durationTicks: number): AudioMixPlan | undefined {
  if (clips.length === 0) return undefined;
  const inputs: string[] = [];
  const chains: string[] = [];
  clips.forEach((clip, i) => {
    inputs.push("-ss", seconds(clip.source_start), "-t", seconds(clip.duration), "-i", clip.file);
    const delayMs = Math.round((clip.start / TICKS_PER_SECOND) * 1000);
    const parts = ["aformat=sample_rates=48000:channel_layouts=stereo", `volume=${clip.volume.toFixed(4)}`];
    if (clip.fade_in > 0) parts.push(`afade=t=in:st=0:d=${seconds(clip.fade_in)}`);
    if (clip.fade_out > 0) parts.push(`afade=t=out:st=${seconds(clip.duration - clip.fade_out)}:d=${seconds(clip.fade_out)}`);
    for (const window of clip.duckWindows ?? []) {
      const start = seconds(window.start), end = seconds(window.end), ramp = Math.max(0.000001, window.ramp / TICKS_PER_SECOND);
      parts.push(`volume='1-0.6*clip(min((t-${start})/${ramp},(${end}-t)/${ramp}),0,1)':eval=frame`);
    }
    parts.push(`adelay=${delayMs}|${delayMs}`);
    chains.push(`[${i + 1}:a]${parts.join(",")}[a${i}]`);
  });
  const mix = `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:dropout_transition=0,apad=whole_dur=${seconds(durationTicks)},atrim=0:${seconds(durationTicks)}[aout]`;
  // whole_dur ends the padding: with an endless apad, FFmpeg 9 can keep running after atrim's end (seen as a hang at time=<duration>).
  return { inputs, filter: [...chains, mix].join(";"), clips: clips.length };
}

/**
 * Renders every frame of a video composition and streams raw RGBA frames to
 * FFmpeg, mixing the audio clips in the same pass. Frame times are exact
 * integer ticks (frame * ticksPerFrame), so there is no accumulated drift.
 */
export async function exportVideo(projectDir: string, project: Project, compositionId: string, output: string, options: VideoExportOptions = {}): Promise<ExportReport> {
  const format = options.format ?? "mp4";
  const comp = findComposition(project, compositionId);
  if (!comp) throw new Error(`Composition "${compositionId}" not found`);
  if (comp.kind !== "video") throw new Error(`Composition "${compositionId}" is an image; export it as PNG`);

  const t0 = performance.now();
  let peak = rssMib();
  const info = await resolveFfmpeg(options.ffmpegPath);
  const video = videoCodec(format, info);
  const renderer = new LocalRenderer(projectDir, options.ffmpegPath);
  await renderer.prepare(project);
  const credits = await creditsOf(projectDir, project, compositionId);
  const label = labelText(credits, options.label);
  const labelFamily = renderer.labelFont(project);

  // Audio: every audible clip, with video files checked for a real audio stream.
  const audible: (AudioClip & { file: string })[] = [];
  for (const clip of audioClips(project, compositionId)) {
    const asset = project.assets[clip.asset_id]!;
    const file = await resolveInside(projectDir, asset.path);
    if (clip.kind === "video" && asset.has_audio === undefined && !(await probeMedia(file, options.ffmpegPath).catch(() => undefined))?.audio) continue;
    audible.push({ ...clip, file });
  }
  const audio = audible.length ? audioCodec(format, info) : undefined;
  const mix = audio ? planAudioMix(audible, comp.duration) : undefined;
  const tPrepared = performance.now();

  const { width, height } = comp.stage;
  const total = frameCount(comp.duration, comp.fps);
  const tpf = ticksPerFrame(comp.fps);
  await mkdir(path.dirname(output), { recursive: true });

  // RGBA to BT.709 limited-range YUV 4:2:0, tagged so players show the intended colours.
  const videoFilter = "[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[vout]";
  const ffmpegArgs = [
    "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
    "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-framerate", `${comp.fps.num}/${comp.fps.den}`,
    "-i", "pipe:0",
    ...(mix?.inputs ?? []),
    "-filter_complex", mix ? `${videoFilter};${mix.filter}` : videoFilter,
    "-map", "[vout]",
    ...(mix ? ["-map", "[aout]", ...audio!.args, "-ar", "48000", "-ac", "2"] : ["-an"]),
    ...video.args,
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-t", seconds(comp.duration),
    "-map_metadata", "-1",
    // Who made it, readable by players and by tools that check for AI-generated media.
    "-metadata", `title=${comp.name}`,
    "-metadata", `comment=${credits.text}`,
    "-metadata", `description=${credits.text}`,
    // MP4 keeps only its standard tags (title, comment, description); WebM keeps these too.
    "-metadata", `software=${SOFTWARE}`,
    ...(credits.ai_involved ? ["-metadata", `ai_assisted=${credits.agents.join(", ") || "yes"}`] : []),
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
  // A failed encoder closes stdin early; surface its message rather than EPIPE.
  child.stdin.on("error", () => undefined);

  let renderMs = 0;
  try {
    for (let frame = 0; frame < total; frame++) {
      if (options.signal?.aborted) throw new Error("Export cancelled");
      const fStart = performance.now();
      const canvas = await renderer.renderFrame(project, compositionId, frame * tpf);
      paintLabel(canvas, label, labelFamily);
      const pixels = canvas.data();
      renderMs += performance.now() - fStart;
      if (child.exitCode !== null) break;
      if (!child.stdin.write(pixels)) await Promise.race([once(child.stdin, "drain"), exited]);
      if (frame % 15 === 0) peak = Math.max(peak, rssMib());
      options.onProgress?.(frame + 1, total);
    }
    child.stdin.end();
  } catch (error) {
    child.kill("SIGKILL");
    await exited.catch(() => undefined);
    throw error;
  } finally {
    renderer.dispose();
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
    encoder: video.encoder,
    audio: mix ? { clips: mix.clips, encoder: audio!.encoder } : audible.length ? { clips: 0, encoder: "none (no audio encoder in this FFmpeg build)" } : { clips: 0, encoder: "none" },
    timings_ms: { prepare: tPrepared - t0, render: renderMs, encode_wait: tDone - tRendered, total: tDone - t0 },
    ms_per_frame: renderMs / total,
    peak_rss_mib: Math.round(Math.max(peak, rssMib())),
    ffmpeg: { path: info.path, source: info.source, version: info.version, license: info.license, configuration: info.configuration },
    licensing_note: licensingNote(info, video.encoder),
    credits: { ...credits, ...(label ? { label } : {}) },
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
