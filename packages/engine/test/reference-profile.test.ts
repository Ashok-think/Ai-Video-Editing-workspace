import { execFile } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { ReferenceStyleProfile, rhythmFor } from "@layerstage/core";
import { measureReferenceProfile, resolveFfmpeg, saveReferenceProfile } from "../src/index.ts";

const run = promisify(execFile);

describe("reference style profile", () => {
  it("measures shots, camera movement, flashes and the hook from a known clip", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-refprof-"));
    const ff = (await resolveFfmpeg()).path;
    const file = path.join(dir, "ref.mp4");
    // Two still textures (single frames), so only the camera moves: shot 1 (2 s) zooms into the first,
    // shot 2 (2 s) pans across the second, shot 3 (1.5 s) holds a flat colour. A white flash frame at 4.0 s.
    const texA = path.join(dir, "a.png");
    const texB = path.join(dir, "b.png");
    await run(ff, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=960x540", "-frames:v", "1", texA]);
    await run(ff, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "mandelbrot=s=960x540", "-frames:v", "1", texB]);
    const filter = [
      `[0]zoompan=z='1+0.2*on/60':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=60:s=640x360:fps=30,trim=duration=2,setpts=PTS-STARTPTS,setsar=1,format=yuv420p[a]`,
      `[1]trim=duration=2,setpts=PTS-STARTPTS,crop=640:360:x='t*80':y=90,setsar=1,format=yuv420p[b]`,
      `[2]trim=duration=1.5,setpts=PTS-STARTPTS,setsar=1,format=yuv420p,drawbox=enable='between(t,0,0.034)':x=0:y=0:w=iw:h=ih:color=white:t=fill[c]`,
      `[a][b][c]concat=n=3:v=1:a=0[v]`,
    ].join(";");
    await run(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", texA, "-loop", "1", "-framerate", "30", "-i", texB, "-f", "lavfi", "-i", "color=c=0x334455:s=640x360:r=30", "-filter_complex", filter, "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", "5.5", file]);
    const p = await measureReferenceProfile(file, { outDir: path.join(dir, "out"), rights: "test clip" });
    expect(ReferenceStyleProfile.safeParse(p).success).toBe(true);
    expect(p.measured.shots.length).toBe(3);
    expect(p.measured.cut_times[0]).toBeCloseTo(2, 0);
    expect(p.measured.cut_times[1]).toBeCloseTo(4, 0);
    expect(p.measured.shots[0]!.camera).toBe("push-in");
    expect(["pan-right", "pan-left"]).toContain(p.measured.shots[1]!.camera);
    expect(p.measured.shots[2]!.camera).toBe("static");
    expect(p.measured.events.some((e) => e.kind === "flash" && Math.abs(e.at - 4) < 0.2)).toBe(true);
    expect(p.measured.hook.first_cut).toBeCloseTo(2, 0);
    expect(p.measured.audio.present).toBe(false);
    expect(p.interpretation).toBeUndefined();
    expect(p.measured.shots[0]!.frame && existsSync(path.join(dir, "out", p.measured.shots[0]!.frame))).toBe(true);
    expect(existsSync(await saveReferenceProfile(p, path.join(dir, "out")))).toBe(true);
  }, 120_000);

  it("keeps a camera category within 100 percent across seven equal shots", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-refprof-mix-"));
    const ff = (await resolveFfmpeg()).path;
    const file = path.join(dir, "static-cuts.mp4");
    await run(ff, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "color=c=0x204060:s=320x180:r=30:d=3.5",
      "-vf", "drawbox=c=0xffe8b4:t=fill:enable='mod(floor(t*2),2)'",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", file,
    ]);
    const profile = await measureReferenceProfile(file);
    expect(profile.measured.shots).toHaveLength(7);
    expect(profile.measured.camera_mix).toEqual({ static: 1 });
  }, 60_000);

  it("keeps the reference rhythm when fitting shots to a new length", () => {
    const shots = [0.4, 1.2, 0.6, 2.0, 0.6, 1.0].map((seconds, index) => ({ seconds, index }));
    const r = rhythmFor({ shots: shots as never }, 10, 6, 1);
    expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(10, 1);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(1);
    // The long shot stays the longest.
    expect(r.indexOf(Math.max(...r))).toBe(3);
  });
});
