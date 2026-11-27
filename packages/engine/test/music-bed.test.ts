import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { detectBeats } from "../../edits/src/beats.ts";
import { resolveFfmpeg } from "../src/ffmpeg.ts";
import { MUSIC_MOODS, integratedLoudness, renderMusicBed, writeMusicBed } from "../src/music-bed.ts";

const run = promisify(execFile);
const MINUS_1_DBFS = Math.pow(10, -1 / 20);

function mono(left: Float32Array, right: Float32Array): Float32Array {
  const m = new Float32Array(left.length);
  for (let i = 0; i < m.length; i++) m[i] = (left[i]! + right[i]!) / 2;
  return m;
}

function peakOf(...channels: Float32Array[]): number {
  let peak = 0;
  for (const ch of channels) for (const v of ch) peak = Math.max(peak, Math.abs(v));
  return peak;
}

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-music-bed-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("music bed", () => {
  it("writes the same bytes for the same seed, and a different bed for another seed", async () => {
    const opts = { seconds: 10, mood: "lofi" as const, seed: 42 };
    const [a, b, c] = ["a.wav", "b.wav", "c.wav"].map((f) => path.join(dir, f)) as [string, string, string];
    const grid = await writeMusicBed(a, opts);
    expect(await writeMusicBed(b, opts)).toEqual(grid);
    await writeMusicBed(c, { ...opts, seed: 43 });
    const [wa, wb, wc] = await Promise.all([a, b, c].map((f) => readFile(f)));
    expect(wa!.equals(wb!)).toBe(true);
    expect(wa!.equals(wc!)).toBe(false);
    // 44.1 kHz, 16-bit, stereo PCM.
    expect(wa!.toString("ascii", 0, 4) + wa!.toString("ascii", 8, 12)).toBe("RIFFWAVE");
    expect([wa!.readUInt16LE(20), wa!.readUInt16LE(22), wa!.readUInt32LE(24), wa!.readUInt16LE(34)]).toEqual([1, 2, 44100, 16]);
    expect(wa!.length).toBe(44 + 10 * 44100 * 4);
  }, 30_000);

  it.each([
    ["tech-house", 120],
    ["upbeat", 112],
  ] as const)("%s: detectBeats finds %i BPM within 1 BPM", (mood, bpm) => {
    const { left, right, sampleRate, grid } = renderMusicBed({ seconds: 20, mood });
    expect(grid.bpm).toBe(bpm);
    expect(Math.abs(detectBeats(mono(left, right), sampleRate).bpm - bpm)).toBeLessThanOrEqual(1);
  }, 30_000);

  it("renders every mood: 30 s in under 5 s, peaks at most -1 dBFS and never 1.0, about -14 LUFS, with its grid", () => {
    for (const { id, bpm } of MUSIC_MOODS) {
      const t0 = performance.now();
      const { left, right, sampleRate, grid } = renderMusicBed({ seconds: 30, mood: id, seed: 3 });
      expect(performance.now() - t0, id).toBeLessThan(5000);
      expect([left.length, right.length, sampleRate]).toEqual([30 * 44100, 30 * 44100, 44100]);
      const peak = peakOf(left, right);
      expect(peak, id).toBeLessThan(1);
      expect(peak, id).toBeLessThanOrEqual(MINUS_1_DBFS);
      expect(peak, id).toBeGreaterThan(0.3);
      expect(Math.abs(integratedLoudness(left, right, sampleRate) + 14), id).toBeLessThan(0.5);
      const beat = 60 / bpm;
      expect(grid).toMatchObject({ mood: id, bpm, seed: 3, seconds: 30, stinger: 29.2 });
      expect(grid.drop).toBeCloseTo(4 * beat, 3);
      expect(grid.beats[1]).toBeCloseTo(beat, 3);
      expect(grid.beats.at(-1)!).toBeLessThanOrEqual(29.2);
      expect(grid.downbeats).toEqual(grid.beats.filter((_, i) => i % 4 === 0));
      expect(grid.downbeats[1]).toBe(grid.drop);
    }
  }, 120_000);

  it("rejects bad options", () => {
    expect(() => renderMusicBed({ seconds: 0 })).toThrow(/seconds/);
    expect(() => renderMusicBed({ seconds: 10, mood: "polka" as never })).toThrow(/Unknown mood/);
    expect(() => renderMusicBed({ seconds: 10, stinger: 11 })).toThrow(/stinger/);
    expect(() => renderMusicBed({ seconds: 10, seed: 1.5 })).toThrow(/seed/);
  });

  it("measures about -14 LUFS and peaks under -1 dB with FFmpeg's ebur128 on a written file", async () => {
    const file = path.join(dir, "loudness.wav");
    await writeMusicBed(file, { seconds: 30, mood: "cinematic" });
    const ffmpeg = (await resolveFfmpeg()).path;
    const { stderr } = await run(ffmpeg, ["-hide_banner", "-nostats", "-nostdin", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"], { maxBuffer: 64 * 1024 * 1024 });
    const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
    const integrated = Number(/I:\s+(-?[\d.]+)\s+LUFS/.exec(summary)?.[1]);
    const truePeak = Number(/Peak:\s+(-?[\d.]+)\s+dBFS/.exec(summary)?.[1]);
    expect(integrated).toBeGreaterThanOrEqual(-15);
    expect(integrated).toBeLessThanOrEqual(-13);
    expect(truePeak).toBeLessThanOrEqual(-1);
  }, 60_000);
});
