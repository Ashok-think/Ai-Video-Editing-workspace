import { createHash } from "node:crypto";
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, audioClips, clipGain, secondsToTicks, TICKS_PER_SECOND } from "@layerstage/core";
import { decodeVideoFrames, exportVideo, importMediaFile, LocalRenderer, parseProbeOutput, planAudioMix, probeMedia, ProjectStore } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

const s = secondsToTicks;

describe("media probing", () => {
  it("parses FFmpeg's stream summary", () => {
    const info = parseProbeOutput(`Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'clip.mp4':
  Duration: 00:01:02.50, start: 0.000000, bitrate: 2100 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 1950 kb/s, 29.97 fps, 29.97 tbr, 30k tbn (default)
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s (default)`);
    expect(info.duration).toBe(62.5 * TICKS_PER_SECOND);
    expect(info.video).toEqual({ codec: "h264", width: 1920, height: 1080, fps: 29.97 });
    expect(info.audio).toEqual({ codec: "aac", sample_rate: 48000, channels: "stereo" });
  });

  it("ignores cover art in audio files and rejects files without media", () => {
    const mp3 = parseProbeOutput(`  Duration: 00:00:03.00, start: 0.025057, bitrate: 320 kb/s
  Stream #0:0: Audio: mp3 (mp3float), 44100 Hz, stereo, fltp, 320 kb/s
  Stream #0:1: Video: mjpeg (Baseline), yuvj420p(pc, bt470bg/unknown/unknown), 600x600, 90k tbr, 90k tbn (attached pic)`);
    expect(mp3.video).toBeUndefined();
    expect(mp3.audio?.codec).toBe("mp3");
    expect(() => parseProbeOutput("Invalid data found when processing input")).toThrow(/not a playable/);
  });

  it("probes the example media", async () => {
    const dir = await tempProject();
    const video = await probeMedia(path.join(dir, "assets", "motion-loop.webm"));
    expect([video.video?.codec, video.video?.width, video.video?.height, video.audio]).toEqual(["vp9", 720, 1280, undefined]);
    expect(video.duration).toBeCloseTo(s(8), -7);
    const music = await probeMedia(path.join(dir, "assets", "music-bed.ogg"));
    expect(music.audio?.codec).toBe("opus");
    expect(music.video).toBeUndefined();
  });
});

describe("media import", () => {
  it("imports video and audio files with their size and duration", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const src = path.join(dir, "Holiday Clip.webm");
    await copyFile(path.join(dir, "assets", "motion-loop.webm"), src);
    const v = await importMediaFile(store, src);
    expect([v.asset_id, v.kind, v.result.ok]).toEqual(["holiday-clip", "video", true]);
    const asset = store.project.assets["holiday-clip"]!;
    expect([asset.kind, asset.mime, asset.width, asset.height, asset.has_audio]).toEqual(["video", "video/webm", 720, 1280, false]);
    expect(asset.duration).toBeGreaterThan(s(7.9));

    const a = await importMediaFile(store, path.join(dir, "assets", "whoosh.ogg"));
    expect([a.asset_id, a.kind]).toEqual(["whoosh", "audio"]);
    expect(store.project.assets.whoosh!.duration).toBeGreaterThan(s(0.7));
    await expect(importMediaFile(store, path.join(dir, "project.json"))).rejects.toThrow(/unsupported/);
  });
});

describe("audio mix plan", () => {
  it("ducks only opted-in music across the audible narration interval", async () => {
    const store = await ProjectStore.open(await tempProject());
    const reel = store.project.compositions.find((c) => c.kind === "video")!;
    const music = reel.nodes.find((n) => n.type === "audio" && n.role === "music");
    if (music?.type !== "audio") throw new Error("Expected example music");
    const voice = { ...music, node_id: "speech-test", role: "voice" as const, timing: { start: s(2), duration: s(1) } };
    reel.nodes.push(voice);
    const bed = () => audioClips(store.project, reel.composition_id).find((c) => c.node_id === music.node_id)!;
    expect(bed().duckWindows).toBeUndefined();
    music.duck_under_voice = true;
    const clip = bed();
    const local = s(2.5) - clip.start;
    expect(clipGain(clip, local)).toBeCloseTo(clipGain({ ...clip, duckWindows: [] }, local) * 0.4);
    expect(planAudioMix([{ ...clip, file: "music.ogg" }], s(8))?.filter).toContain("eval=frame");
    voice.hidden = true;
    expect(bed().duckWindows).toEqual([]);
  });
  it("trims, fades, places and sums every clip to the composition length", () => {
    const plan = planAudioMix(
      [
        { node_id: "m", asset_id: "m", kind: "audio", start: 0, duration: s(8), source_start: s(1), volume: 0.7, fade_in: s(0.5), fade_out: s(1.5), file: "/p/assets/m.ogg" },
        { node_id: "w", asset_id: "w", kind: "audio", start: s(4.4), duration: s(0.8), source_start: 0, volume: 1, fade_in: 0, fade_out: 0, file: "/p/assets/w.ogg" },
      ],
      s(8),
    )!;
    expect(plan.inputs).toEqual(["-ss", "1.000000", "-t", "8.000000", "-i", "/p/assets/m.ogg", "-ss", "0.000000", "-t", "0.800000", "-i", "/p/assets/w.ogg"]);
    expect(plan.filter).toBe(
      "[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.7000,afade=t=in:st=0:d=0.500000,afade=t=out:st=6.500000:d=1.500000,adelay=0|0[a0];" +
        "[2:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=1.0000,adelay=4400|4400[a1];" +
        "[a0][a1]amix=inputs=2:normalize=0:dropout_transition=0,apad=whole_dur=8.000000,atrim=0:8.000000[aout]",
    );
    expect(planAudioMix([], s(8))).toBeUndefined();
  });
});

describe("video and audio export", () => {
  it("draws the decoded video layer and moves it in time", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    // Only the background loop is visible, so any change between frames comes from the decoded video.
    const reel = store.project.compositions.find((c) => c.composition_id === "reel")!;
    const onlyVideo = applyPatch(store.project, {
      base_revision: store.project.revision,
      ops: reel.nodes.filter((n) => n.type !== "video").map((n) => ({ op: "update_node" as const, node_id: n.node_id, set: { hidden: true } })),
    });
    if (!onlyVideo.ok) throw new Error("patch");
    const renderer = new LocalRenderer(dir);
    try {
      await renderer.prepare(onlyVideo.project);
      const at = async (t: number) => createHash("md5").update((await renderer.renderFrame(onlyVideo.project, "reel", t)).data()).digest("hex");
      const first = await at(0);
      const later = await at(s(4));
      const again = await at(s(4));
      expect(first).not.toBe(later);
      expect(again).toBe(later);
      // Seeking backwards restarts the decoder and gives the same frame as before.
      expect(await at(0)).toBe(first);
    } finally {
      renderer.dispose();
    }
    // Hiding the video layer leaves the plain background colour there.
    const r = applyPatch(store.project, { base_revision: store.project.revision, ops: [{ op: "update_node", node_id: "reel-background", set: { hidden: true } }] });
    if (!r.ok) throw new Error("patch");
    const plain = new LocalRenderer(dir);
    await plain.prepare(r.project);
    const px = (await plain.renderFrame(r.project, "reel", s(4))).getContext("2d").getImageData(60, 120, 1, 1).data;
    expect([px[0], px[1], px[2]]).toEqual([0x11, 0x11, 0x11]);
    plain.dispose();
  }, 60000);

  it("mixes the music bed and the sound effect into the exported file", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    expect(audioClips(store.project, "reel").map((c) => c.node_id)).toEqual(["reel-music", "reel-whoosh"]);
    const out = await store.exportPath("reel-audio.mp4");
    const report = await exportVideo(dir, store.project, "reel", out, { format: "mp4" });
    expect(report.audio).toEqual({ clips: 2, encoder: "aac" });
    const info = await probeMedia(out);
    expect(info.audio?.codec).toBe("aac");
    expect(info.audio?.sample_rate).toBe(48000);
    expect(info.duration).toBeGreaterThan(s(7.9));
    expect(info.duration).toBeLessThan(s(8.1));
    expect((await decodeVideoFrames(out)).frames).toBe(240);
  }, 120000);

  it("muting every clip exports without an audio track", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const r = await store.apply({
      base_revision: 0,
      ops: [
        { op: "update_node", node_id: "reel-music", set: { hidden: true } },
        { op: "update_node", node_id: "reel-whoosh", set: { volume: 0 } },
      ],
    });
    expect(r.ok).toBe(true);
    const out = await store.exportPath("reel-silent.webm");
    const report = await exportVideo(dir, store.project, "reel", out, { format: "webm" });
    expect(report.audio).toEqual({ clips: 0, encoder: "none" });
    expect((await probeMedia(out)).audio).toBeUndefined();
  }, 180000);
});
