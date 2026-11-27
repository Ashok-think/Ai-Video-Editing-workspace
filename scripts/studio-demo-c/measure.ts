/**
 * Demo C measurer. One function for the reference and for the export, so both sides of the comparison come
 * from the same code: measureReferenceProfile (shots, camera movement, energy per quarter, flashes, frames and
 * a contact sheet) plus extractPalette (the main colours). Writes profile.json and palette.json into the folder.
 *
 *   pnpm exec tsx scripts/studio-demo-c/measure.ts --file <video> --out <dir> [--rights "..."]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { ReferenceStyleProfile } from "@layerstage/core";
import { extractPalette, measureReferenceProfile, saveReferenceProfile, type PaletteColor } from "@layerstage/engine";

export interface Measured {
  profile: ReferenceStyleProfile;
  palette: PaletteColor[];
  dir: string;
}

/** Same settings for both videos: 12 samples/s for the profile, 60 frames and 6 colours for the palette. */
export async function measureVideo(file: string, outDir: string, rights: string): Promise<Measured> {
  await mkdir(outDir, { recursive: true });
  const ffmpegPath = process.env.LAYERSTAGE_FFMPEG;
  const profile = await measureReferenceProfile(file, { outDir, rights, fps: 12, ...(ffmpegPath ? { ffmpegPath } : {}) });
  await saveReferenceProfile(profile, outDir);
  const palette = await extractPalette(file, { seconds: profile.source.duration, frames: 60, colors: 6, ...(ffmpegPath ? { ffmpegPath } : {}) });
  await writeFile(path.join(outDir, "palette.json"), `${JSON.stringify({ method: "extractPalette: 60 frames over the file at 48x48, 4-bit bins merged under 56 RGB, 6 largest", colors: palette }, null, 2)}\n`);
  return { profile, palette, dir: outDir };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const { values } = parseArgs({ options: { file: { type: "string" }, out: { type: "string" }, rights: { type: "string" } } });
  if (!values.file || !values.out) throw new Error("--file and --out are required");
  const m = await measureVideo(path.resolve(values.file), path.resolve(values.out), values.rights ?? "Not stated");
  const p = m.profile.measured;
  process.stdout.write(
    `${JSON.stringify(
      {
        source: m.profile.source,
        shots: p.shots.length,
        cuts_per_minute: p.cuts_per_minute,
        shot_seconds: p.shot_seconds,
        lengths: p.shots.map((s) => s.seconds),
        cameras: p.shots.map((s) => `${s.start}-${s.end} ${s.camera} ${s.camera_confidence} x${s.camera_rate.x} y${s.camera_rate.y} z${s.camera_rate.zoom} b${s.brightness} s${s.saturation} w${s.warmth} m${s.motion} c(${s.detail_center.x},${s.detail_center.y}) ns${s.negative_space}`),
        camera_mix: p.camera_mix,
        energy: p.energy,
        events: p.events.filter((e) => e.kind !== "hard-cut"),
        hook: p.hook,
        ending: p.ending,
        bw: p.black_and_white_share,
        palette: m.palette,
      },
      null,
      1,
    )}\n`,
  );
}
