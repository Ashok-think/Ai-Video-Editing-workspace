/**
 * Local media handling with FFmpeg: probing files on import and decoding
 * video frames in order during export. Nothing here uploads anything.
 */
import { execFile, spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import { promisify } from "node:util";
import { TICKS_PER_SECOND, type Rational } from "@layerstage/core";
import { resolveFfmpeg } from "./ffmpeg.ts";

const run = promisify(execFile);

export interface MediaInfo {
  /** Duration in ticks. */
  duration: number;
  video?: { width: number; height: number; codec: string; fps?: number };
  audio?: { codec: string; sample_rate?: number; channels?: string };
}

export class MediaProbeError extends Error {
  override name = "MediaProbeError";
}

/** Parses the stream summary FFmpeg prints for `ffmpeg -i <file>`. Exported for tests. */
export function parseProbeOutput(stderr: string): MediaInfo {
  const d = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!d) throw new MediaProbeError("No duration found: the file is not a playable audio or video file");
  const seconds = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]);
  const info: MediaInfo = { duration: Math.max(1, Math.floor(seconds * TICKS_PER_SECOND)) };
  for (const line of stderr.split("\n")) {
    if (!/Stream #\d+:\d+/.test(line)) continue;
    const v = line.match(/Video:\s*([a-z0-9_]+).*?,\s*(\d{2,5})x(\d{2,5})/i);
    if (v && !info.video && !/attached pic/i.test(line)) {
      const fps = line.match(/([\d.]+)\s*fps/);
      info.video = { codec: v[1]!, width: Number(v[2]), height: Number(v[3]), ...(fps ? { fps: Number(fps[1]) } : {}) };
    }
    const a = line.match(/Audio:\s*([a-z0-9_]+)(?:[^,]*),\s*(\d+)\s*Hz,\s*([a-z0-9.() ]+)/i);
    if (a && !info.audio) info.audio = { codec: a[1]!, sample_rate: Number(a[2]), channels: a[3]!.trim() };
    else if (/Audio:/.test(line) && !info.audio) info.audio = { codec: line.match(/Audio:\s*([a-z0-9_]+)/i)?.[1] ?? "unknown" };
  }
  if (!info.video && !info.audio) throw new MediaProbeError("The file has no audio or video stream");
  return info;
}

export async function probeMedia(file: string, ffmpegPath?: string): Promise<MediaInfo> {
  const ffmpeg = await resolveFfmpeg(ffmpegPath);
  // ffmpeg exits with an error when no output is given; the stream summary is still printed.
  const stderr = await run(ffmpeg.path, ["-hide_banner", "-i", file], { timeout: 20000, maxBuffer: 2 * 1024 * 1024 }).then(
    (r) => r.stderr,
    (e: { stderr?: string }) => e.stderr ?? "",
  );
  return parseProbeOutput(stderr);
}

/**
 * Streams decoded RGBA frames of one video file at a fixed frame rate,
 * starting at a source position. Frames are read strictly in order, which
 * is what an export needs; seeking backwards means starting a new decoder.
 */
export class VideoDecoder {
  private child: ChildProcessByStdio<null, Readable, Readable>;
  private chunks: Buffer[] = [];
  private buffered = 0;
  private ended = false;
  private wake: (() => void) | undefined;
  private stderr = "";
  readonly frameBytes: number;
  /** Index of the last frame returned by next(), relative to the start position. -1 before the first. */
  index = -1;
  last: Buffer | undefined;

  constructor(
    ffmpegPath: string,
    file: string,
    readonly startTicks: number,
    readonly fps: Rational,
    readonly width: number,
    readonly height: number,
    /** Decoder to use instead of FFmpeg's default, for example libvpx-vp9 so a WebM's alpha channel is kept (see alphaDecoder). */
    readonly decoder?: string,
  ) {
    this.frameBytes = width * height * 4;
    const args = [
      "-hide_banner", "-loglevel", "error", "-nostdin",
      "-ss", (startTicks / TICKS_PER_SECOND).toFixed(6),
      ...(decoder ? ["-c:v", decoder] : []),
      "-i", file,
      "-an", "-sn",
      "-vf", `fps=${fps.num}/${fps.den},scale=${width}:${height}:flags=bicubic,format=rgba`,
      "-f", "rawvideo", "pipe:1",
    ];
    this.child = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    this.child.stdout.on("data", (chunk: Buffer) => {
      this.chunks.push(chunk);
      this.buffered += chunk.length;
      // Back-pressure: keep at most a few frames in memory.
      if (this.buffered > this.frameBytes * 4) this.child.stdout.pause();
      this.wake?.();
    });
    this.child.stderr.on("data", (d: Buffer) => (this.stderr = (this.stderr + d.toString()).slice(-4000)));
    const finish = () => {
      this.ended = true;
      this.wake?.();
    };
    this.child.stdout.on("end", finish);
    this.child.on("error", finish);
  }

  private take(n: number): Buffer {
    const out = Buffer.allocUnsafe(n);
    let offset = 0;
    while (offset < n) {
      const head = this.chunks[0]!;
      const need = n - offset;
      if (head.length <= need) {
        head.copy(out, offset);
        offset += head.length;
        this.chunks.shift();
      } else {
        head.copy(out, offset, 0, need);
        this.chunks[0] = head.subarray(need);
        offset += need;
      }
    }
    this.buffered -= n;
    if (this.buffered <= this.frameBytes * 2) this.child.stdout.resume();
    return out;
  }

  /** True once the file has no more frames to give. */
  get finished(): boolean {
    return this.ended && this.buffered < this.frameBytes;
  }

  /** Reads the next frame. At the end of the file it keeps returning the last frame. */
  async next(): Promise<Buffer | undefined> {
    while (this.buffered < this.frameBytes && !this.ended) {
      await new Promise<void>((resolve) => (this.wake = resolve));
      this.wake = undefined;
    }
    if (this.buffered >= this.frameBytes) {
      this.last = this.take(this.frameBytes);
      this.index++;
    } else if (!this.last && this.stderr.trim()) {
      throw new MediaProbeError(`Could not decode video: ${this.stderr.trim()}`);
    }
    return this.last;
  }

  close() {
    this.child.stdout.destroy();
    this.child.kill("SIGKILL");
  }
}

/**
 * FFmpeg's own VP8 and VP9 decoders drop the alpha channel of a WebM file
 * (stream metadata alpha_mode 1); libvpx decodes it. The decoder to force for
 * such a file, from the output of `ffmpeg -i`. Exported for tests.
 */
export function alphaDecoderFromProbe(stderr: string): "libvpx-vp9" | "libvpx" | undefined {
  const lines = stderr.split("\n");
  const at = lines.findIndex((l) => /Stream #\d+:\d+.*Video:/.test(l) && !/attached pic/i.test(l));
  const codec = at >= 0 ? lines[at]!.match(/Video:\s*(vp[89])\b/)?.[1] : undefined;
  if (!codec) return undefined;
  for (const line of lines.slice(at + 1)) {
    if (/Stream #\d+:\d+/.test(line)) break;
    if (/^\s*alpha_mode\s*:\s*1\s*$/.test(line)) return codec === "vp9" ? "libvpx-vp9" : "libvpx";
  }
  return undefined;
}

/** The decoder that keeps a video file's alpha channel when FFmpeg's default one would drop it, or undefined. */
export async function alphaDecoder(file: string, ffmpegPath?: string): Promise<string | undefined> {
  const ffmpeg = await resolveFfmpeg(ffmpegPath);
  if (!ffmpeg.configuration.includes("--enable-libvpx")) return undefined;
  const stderr = await run(ffmpeg.path, ["-hide_banner", "-i", file], { timeout: 20000, maxBuffer: 2 * 1024 * 1024 }).then(
    (r) => r.stderr,
    (e: { stderr?: string }) => e.stderr ?? "",
  );
  return alphaDecoderFromProbe(stderr);
}

/** Decode size for a video asset: its own size, scaled down to at most 1920 px and rounded to even numbers. */
export function decodeSize(width: number, height: number, max = 1920): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height));
  const even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/** One frame of a video as a PNG, at most `maxWidth` wide. Used to show agents a reference clip. */
export async function extractFramePng(file: string, seconds: number, maxWidth = 640, ffmpegPath?: string): Promise<Buffer> {
  const info = await resolveFfmpeg(ffmpegPath);
  const args = [
    "-hide_banner", "-loglevel", "error", "-nostdin",
    "-ss", Math.max(0, seconds).toFixed(3),
    "-i", file,
    "-frames:v", "1", "-an", "-sn",
    "-vf", `scale='min(${Math.round(maxWidth)},iw)':-2`,
    "-f", "image2pipe", "-vcodec", "png", "pipe:1",
  ];
  const child = spawn(info.path, args, { stdio: ["ignore", "pipe", "pipe"] });
  const chunks: Buffer[] = [];
  let err = "";
  child.stdout.on("data", (c: Buffer) => chunks.push(c));
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
  const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? 1)));
  const png = Buffer.concat(chunks);
  if (code !== 0 || png.length < 8) throw new MediaProbeError(`Could not read a frame at ${seconds.toFixed(1)}s${err.trim() ? `: ${err.trim()}` : ""}`);
  return png;
}

/** The sound of a file as mono samples at `rate` Hz (at most `maxSeconds`), for beat detection. */
export async function decodeAudioMono(file: string, rate = 22050, maxSeconds = 300, ffmpegPath?: string): Promise<Float32Array> {
  const info = await resolveFfmpeg(ffmpegPath);
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", file, "-vn", "-t", String(maxSeconds), "-ac", "1", "-ar", String(rate), "-f", "f32le", "pipe:1"];
  const child = spawn(info.path, args, { stdio: ["ignore", "pipe", "pipe"] });
  const chunks: Buffer[] = [];
  let err = "";
  child.stdout.on("data", (c: Buffer) => chunks.push(c));
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
  const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? 1)));
  if (code !== 0) throw new MediaProbeError(`Could not read the sound of ${file}${err.trim() ? `: ${err.trim()}` : ""}`);
  const all = Buffer.concat(chunks);
  const out = new Float32Array(Math.floor(all.length / 4));
  for (let i = 0; i < out.length; i++) out[i] = all.readFloatLE(i * 4);
  return out;
}
