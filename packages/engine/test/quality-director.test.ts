/**
 * Quality Director: the picture checks on FFmpeg-made frames (a moving
 * stretch, a nearly empty grey stretch, a frozen still), the caption checks on
 * fixtures (a dangling "by", fast reading, a late start, a short chunk, a
 * caption over a title), music under the voice, an effect a few frames off its
 * event on the effects stem, and the pass bookkeeping.
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { secondsToTicks, type Node } from "@layerstage/core";
import { ProjectStore, importMediaFile, resolveFfmpeg } from "../src/index.ts";
import { checkCaptions, emptyRuns, lumaDifference, measureLuma, qualityFollowUp, qualityReview, staticHolds, type CaptionLayer, type TimedWord } from "../src/quality-director.ts";
import { tempProject } from "./helpers.ts";

const s = secondsToTicks;
const prov = { source: "authored" as const };
const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

const words = (rows: [string, number, number][]): TimedWord[] => rows.map(([text, start, end]) => ({ text, start, end }));
const NARRATION: [string, number, number][] = [
  ["Edit", 0.5, 0.8], ["video", 0.8, 1.1], ["by", 1.1, 1.3], ["editing", 1.4, 1.8], ["the", 1.8, 1.9], ["text.", 1.9, 2.3],
  ["Extraordinary", 2.6, 3.2], ["transformations.", 3.2, 3.8],
  ["Two:", 4.4, 4.6],
  ["Remove", 5.0, 5.3], ["any", 5.3, 5.5], ["background.", 5.5, 6.1],
];
const CAPTIONS: CaptionLayer[] = [
  { node_id: "cap-1", text: "Edit video by", start: 0.5, end: 1.4 },
  { node_id: "cap-2", text: "editing the text.", start: 1.4, end: 2.45 },
  { node_id: "cap-3", text: "Extraordinary transformations.", start: 2.6, end: 3.8 },
  { node_id: "cap-4", text: "Two:", start: 4.5, end: 4.7 },
  { node_id: "cap-5", text: "Remove any background.", start: 5.0, end: 6.4 },
];

describe("quality director checks", () => {
  it("finds static holds over the energy's limit and runs of nearly empty frames", () => {
    const times = Array.from({ length: 30 }, (_, i) => i / 6);
    // Moving, then 2 s unchanged, then moving.
    const diffs = times.map((t) => (t > 1 && t <= 3 ? 0.001 : 0.05));
    const high = staticHolds(times, diffs, 6, () => ({ energy: "high", limit: 1.4 }));
    expect(high).toEqual([expect.objectContaining({ from: 1, to: 3, seconds: 2, energy: "high", limit: 1.4 })]);
    expect(staticHolds(times, diffs, 6, () => ({ energy: "low", limit: 3.2 }))).toEqual([]);
    const flat = { edge: 0, std: 0 };
    const busy = { edge: 0.05, std: 0.2 };
    expect(emptyRuns([busy, flat, flat, flat, busy, flat, flat, flat, flat, busy])).toEqual([[5, 8]]);
    // A flat frame has no edges; a split frame has spread and edges.
    const w = 16;
    const h = 16;
    const grey = new Float32Array(w * h).fill(0.25);
    const split = Float32Array.from({ length: w * h }, (_, i) => (i % w < w / 2 ? 0 : 1));
    expect(measureLuma(grey, w, h)).toMatchObject({ std: 0, edge: 0 });
    expect(measureLuma(split, w, h).std).toBeCloseTo(0.5, 5);
    expect(measureLuma(split, w, h).edge).toBeGreaterThan(0.05);
    expect(lumaDifference(grey, split)).toBeCloseTo(0.5, 5);
  });

  it("checks captions against the measured words: dangling words, fast reading, late starts, short chunks", () => {
    const r = checkCaptions(CAPTIONS, words(NARRATION), { fps: 30, end: 8 });
    const by = (check: string) => r.requests.filter((q) => q.check === check);
    expect(by("caption_dangling").map((q) => q.node_id)).toEqual(["cap-1"]);
    expect(by("caption_dangling")[0]!.request).toMatch(/Move "by" to the start of the next caption \("editing the text\."\)/);
    // 30 characters in 1.2 s is 25 characters per second; there is room before the next caption, so it can stay longer.
    const fast = by("caption_reading_speed");
    expect(fast.map((q) => q.node_id)).toEqual(["cap-3"]);
    expect(fast[0]).toMatchObject({ severity: "fix", evidence: { values: { characters: 30, cps: 25 } } });
    expect(fast[0]!.request).toMatch(/Keep it on screen until 4\.\d+ s/);
    const late = by("caption_start");
    expect(late.map((q) => q.node_id)).toEqual(["cap-4"]);
    expect(late[0]!.evidence.values.offset_ms).toBe(100);
    expect(late[0]!.request).toMatch(/Start it at 4\.400 s/);
    expect(by("caption_too_short").map((q) => q.node_id)).toEqual(["cap-4"]);
    expect(r.measured).toMatchObject({ captions: 5, matched_words: 5, unmatched: 0, dangling: 1, fast: 1, too_short: 1 });
    // Without a timeline the text checks still run, the start check does not.
    const untimed = checkCaptions(CAPTIONS, undefined, { fps: 30, end: 8 });
    expect(untimed.requests.some((q) => q.check === "caption_start")).toBe(false);
    expect(untimed.requests.some((q) => q.check === "caption_dangling")).toBe(true);
    // Every request carries its numbers and method.
    for (const q of r.requests) {
      expect(q.evidence.method.length).toBeGreaterThan(10);
      expect(q.request.length).toBeGreaterThan(10);
    }
  });

  it("reviews a rendered composition, writes its passes and stops after max_passes", async () => {
    const dir = await tempProject();
    dirs.push(dir);
    const media = path.join(dir, "fixtures");
    await mkdir(media, { recursive: true });
    const still = path.join(media, "still.png");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30", "-frames:v", "1", still]);
    // 0-2 s moving, 2-4 s flat grey (nearly empty), 4-7 s one still frame (static), 7-8 s moving.
    await ffmpeg([
      "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=2",
      "-f", "lavfi", "-i", "color=c=0x404040:size=360x640:rate=30:duration=2",
      "-loop", "1", "-framerate", "30", "-t", "3", "-i", still,
      "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=1",
      "-filter_complex", "[0:v]format=yuv420p,setsar=1[a];[1:v]format=yuv420p,setsar=1[b];[2:v]format=yuv420p,setsar=1[c];[3:v]format=yuv420p,setsar=1[d];[a][b][c][d]concat=n=4:v=1:a=0[v]",
      "-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", path.join(media, "picture.mp4"),
    ]);
    // A steady "voice" while the words are spoken, music only about 3.5 dB under it, and a click.
    await ffmpeg(["-f", "lavfi", "-i", "aevalsrc=0.3*sin(2*PI*300*t)*between(t\\,0.5\\,6.4):s=48000:d=8", "-c:a", "pcm_s16le", path.join(media, "voice.wav")]);
    await ffmpeg(["-f", "lavfi", "-i", "aevalsrc=0.2*sin(2*PI*110*t):s=48000:d=8", "-c:a", "pcm_s16le", path.join(media, "bed.wav")]);
    await ffmpeg(["-f", "lavfi", "-i", "aevalsrc=0.8*sin(2*PI*1000*t)*exp(-60*t):s=48000:d=0.5", "-c:a", "pcm_s16le", path.join(media, "click.wav")]);
    const store = await ProjectStore.open(dir);
    const ids: Record<string, string> = {};
    for (const f of ["picture.mp4", "voice.wav", "bed.wav", "click.wav"]) ids[f] = (await importMediaFile(store, path.join(media, f))).asset_id;
    const full = { x: 0, y: 0, width: 360, height: 640, rotation: 0, opacity: 1 };
    const video = (id: string, start: number, dur: number): Node => ({ node_id: id, name: `Scene: ${id}`, type: "video", asset_id: ids["picture.mp4"]!, source_start: s(start), volume: 0, fit: "cover", transform: full, timing: { start: s(start), duration: s(dur) }, provenance: prov });
    const text = (id: string, name: string, words: string, start: number, end: number, y: number): Node => ({ node_id: id, name, type: "text", text: { literal: words }, style: { font: { token: "font.heading" }, size: 30, color: "#ffffff", align: "center", vertical_align: "middle", line_height: 1.1, letter_spacing: 0 }, transform: { x: 30, y, width: 300, height: 60, rotation: 0, opacity: 1 }, timing: { start: s(start), duration: s(end - start) }, provenance: prov });
    const audio = (id: string, file: string, role: "voice" | "music" | "sfx", start: number, dur: number): Node => ({ node_id: id, name: `${role}: ${id}`, type: "audio", asset_id: ids[file]!, source_start: 0, volume: 1, role, fade_in: 0, fade_out: 0, timing: { start: s(start), duration: s(dur) }, provenance: prov });
    const nodes: Node[] = [
      video("a", 0, 2), video("b", 2, 2), video("c", 4, 3), video("d", 7, 1),
      text("title", "Title: Big idea", "BIG IDEA", 0.5, 1.4, 470),
      ...CAPTIONS.map((c, i) => text(c.node_id, `Caption ${i + 1}`, c.text, c.start, c.end, 460)),
      audio("vo", "voice.wav", "voice", 0, 8), audio("bed", "bed.wav", "music", 0, 8), audio("fx", "click.wav", "sfx", 92 / 30, 0.5),
    ];
    const r = await store.update(() => [{ op: "add_composition", composition: { composition_id: "q", name: "Q", kind: "video", fps: { num: 30, den: 1 }, duration: s(8), stage: { width: 360, height: 640, background: "#000000" }, nodes } }]);
    expect(r.ok, r.ok ? "" : JSON.stringify(r.issues)).toBe(true);
    const voice = store.project.assets[ids["voice.wav"]!]!;
    await mkdir(path.join(dir, "creative", "speech"), { recursive: true });
    await writeFile(path.join(dir, "creative", "speech", "voice.json"), JSON.stringify({ format: "layerstage.speech", version: 1, audio: { path: voice.path, duration: 8, sha256: voice.sha256 }, provider: "imported", timing: "measured", words: NARRATION.map(([t, a, b], i) => ({ i, text: t, start: a, end: b })), phrases: [] }));
    // The plan says the click lands at 3.00 s; it was placed two frames (67 ms) late.
    await writeFile(path.join(dir, "creative", "sound-plan.json"), JSON.stringify({ placements: [{ id: "sfx-1-click", sound: "click", start: 3.0, anchor_t: 3.0, impact: 0 }] }));

    const q = await qualityReview(store, "q", { energy: "high" });
    const by = (check: string) => q.requests.filter((x) => x.check === check);
    // The frozen still (4-7 s) is longer than 1.4 s at high energy; the grey stretch is nearly empty and is one request.
    expect(by("static_hold")).toEqual([expect.objectContaining({ severity: "fix", skill: "cut" })]);
    expect(by("static_hold")[0]!.at).toBeGreaterThanOrEqual(3.9);
    expect(by("static_hold")[0]!.until).toBeGreaterThanOrEqual(6.8);
    expect(by("empty_frames")).toEqual([expect.objectContaining({ severity: "fix", skill: "motion" })]);
    expect(by("empty_frames")[0]!.at).toBeCloseTo(2, 1);
    expect(by("empty_frames")[0]!.until).toBeCloseTo(4, 1);
    expect(by("no_subject_at_start")).toEqual([expect.objectContaining({ at: 2, severity: "improve", node_id: "b" })]);
    // Captions: the dangling "by", the fast line, the late and short "Two:", the caption over the title.
    expect(by("caption_dangling").map((x) => x.node_id)).toEqual(["cap-1"]);
    expect(by("caption_reading_speed").map((x) => x.node_id)).toEqual(["cap-3"]);
    expect(by("caption_start").map((x) => x.node_id)).toEqual(["cap-4"]);
    expect(by("caption_too_short").map((x) => x.node_id)).toEqual(["cap-4"]);
    expect(by("caption_overlap")).toEqual([expect.objectContaining({ node_id: "cap-1", severity: "fix" })]);
    // Sound: music only a few dB under the voice; the click measured about 67 ms late on the effects stem.
    const music = by("music_under_voice")[0]!;
    expect(music.severity).toBe("fix");
    expect(music.evidence.values.music_under_voice_db as number).toBeLessThan(8);
    const sync = by("sfx_sync")[0]!;
    expect(sync).toMatchObject({ severity: "fix", node_id: "fx" });
    expect(Math.abs((sync.evidence.values.offset_ms as number) - 67)).toBeLessThan(15);
    expect(sync.request).toMatch(/earlier: start (2\.9[89]\d|3\.0[0-2]\d) s instead of 3\.067 s/);
    expect(q.measured.sfx_sync).toMatchObject({ anchors_from: "creative/sound-plan.json", count: 1 });
    // Bookkeeping: pass 1 of 2, saved; only measured numbers, each with its method.
    expect(q).toMatchObject({ pass: 1, max_passes: 2, done: false, passed: false });
    expect(JSON.parse(await readFile(path.join(dir, "creative", "quality", "pass-1.json"), "utf8"))).toMatchObject({ format: "layerstage.quality-pass", pass: 1, composition_id: "q" });
    expect(JSON.stringify(q)).not.toMatch(/score/i);
    for (const x of q.requests) expect(x.evidence.method.length, x.id).toBeGreaterThan(5);
    const message = qualityFollowUp(q, { job_id: "pro-test" })!;
    expect(message).toMatch(/^LayerStage Quality Director, pass 1 of 2 for job pro-test: \d+ fix requests on "q"/);
    expect(message).toMatch(/\[caption\]/);

    // The next pass is the last one: it is done and lists what is left for the person.
    const q2 = await qualityReview(store, "q", { energy: "high", skip: ["visual", "audio"] });
    expect(q2).toMatchObject({ pass: 2, done: true, passed: false });
    expect(q2.for_person?.length).toBeGreaterThan(0);
    expect(q2.for_person!.some((l) => /caption \(fix\)/.test(l))).toBe(true);
    // A new run starts at pass 1 again.
    expect((await qualityReview(store, "q", { skip: ["visual", "audio"], save: false })).pass).toBe(1);
  }, 240_000);
});
