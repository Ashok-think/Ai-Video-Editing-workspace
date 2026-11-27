/**
 * Talking-head engines on synthetic media:
 * - cutOps on a project in memory: the clip and its voice track become the
 *   kept pieces back to back, later layers ripple, captions follow their words,
 *   and the patch validates;
 * - keyGreenScreen on a clip made with FFmpeg (a figure moving over #00b140
 *   with noise, uneven light and green spill on its edge): matte coverage,
 *   background leak and edge spill against the known shape, subjectBox against
 *   the shape's box, and LayerStage compositing the keyed WebM over a colour;
 * - opt-in (LAYERSTAGE_TEST_EXTRAS=1, needs the Python extras): Kokoro speech
 *   with a retake, fillers and long pauses, transcribed with faster-whisper,
 *   cut, and compared with what was put in.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyPatch, secondsToTicks, ticksToSeconds, type Node, type Project } from "@layerstage/core";
import { findCuts, mapTime } from "../../edits/src/cut.ts";
import { resolveFfmpeg } from "../src/ffmpeg.ts";
import { importMediaFile } from "../src/import.ts";
import { alphaDecoder, alphaDecoderFromProbe } from "../src/media.ts";
import { extrasPython, speakLocal, transcribeLocal } from "../src/python-extras.ts";
import { LocalRenderer } from "../src/renderer.ts";
import { voicedRegions } from "../src/speech.ts";
import { ProjectStore } from "../src/store.ts";
import { cutOps, keyGreenScreen, matteBoxes, subjectBox } from "../src/talking-head.ts";
import { tempProject } from "./helpers.ts";

const s = secondsToTicks;
const SHA = "a".repeat(64);
const transform = { x: 0, y: 0, width: 1920, height: 1080, rotation: 0, opacity: 1 };
const style = { font: { asset_id: "font" }, size: 64, color: "#ffffff", align: "center" as const, vertical_align: "middle" as const, line_height: 1.1, letter_spacing: 0 };
const caption = (id: string, text: string, a: number, b: number): Node => ({ node_id: id, name: `Caption ${id.slice(-1)}`, type: "text", text: { literal: text }, style, transform, timing: { start: s(a), duration: s(b - a) }, provenance: { source: "agent", tool: "captions_add" } });

/** A 12 s edit: a 10 s talking-head clip with its voice track, music under everything, captions, a title and an outro. */
function talkProject(): Project {
  return {
    format: "layerstage.project",
    schema_version: 1,
    project_id: "cut-test",
    name: "Cut test",
    revision: 3,
    assets: {
      talk: { kind: "video", path: "assets/talk.mp4", mime: "video/mp4", sha256: SHA, bytes: 1, width: 1920, height: 1080, duration: s(12), has_audio: true },
      voice: { kind: "audio", path: "assets/voice.wav", mime: "audio/wav", sha256: SHA, bytes: 1, duration: s(12) },
      music: { kind: "audio", path: "assets/music.ogg", mime: "audio/ogg", sha256: SHA, bytes: 1, duration: s(30) },
      font: { kind: "font", path: "assets/font.ttf", mime: "font/ttf", sha256: SHA, bytes: 1, family: "Test" },
    },
    tokens: {},
    variables: {},
    compositions: [
      {
        composition_id: "edit",
        name: "Edit",
        kind: "video",
        fps: { num: 30, den: 1 },
        duration: s(12),
        stage: { width: 1920, height: 1080, background: "#000000" },
        nodes: [
          { node_id: "talk", name: "Talk", type: "video", asset_id: "talk", fit: "cover", source_start: 0, volume: 0, transform, timing: { start: 0, duration: s(10) }, animations: [{ property: "scale", keys: [{ at: 0, value: 1, easing: "linear" }, { at: s(10), value: 1.1, easing: "linear" }] }], provenance: { source: "imported" } },
          { node_id: "voice", name: "Voice", type: "audio", asset_id: "voice", role: "voice", source_start: 0, volume: 1, fade_in: 0, fade_out: s(0.1), timing: { start: 0, duration: s(10) }, provenance: { source: "imported" } },
          { node_id: "music", name: "Music", type: "audio", asset_id: "music", role: "music", source_start: 0, volume: 0.4, fade_in: s(0.5), fade_out: s(1), timing: { start: 0, duration: s(12) }, provenance: { source: "authored" } },
          { node_id: "title", name: "Title", type: "text", text: { literal: "Three ways" }, style, transform, timing: { start: s(0.5), duration: s(3.5) }, provenance: { source: "agent" } },
          caption("edit-caption-1", "Hello there", 0.5, 1.4),
          caption("edit-caption-2", "um", 2.3, 2.6),
          caption("edit-caption-3", "today we", 3.2, 3.9),
          caption("edit-caption-4", "uh cut pauses", 6.2, 8.0),
          { node_id: "outro", name: "Outro", type: "text", text: { literal: "Subscribe" }, style, transform, timing: { start: s(10), duration: s(2) }, provenance: { source: "agent" } },
        ],
      },
    ],
  };
}
/** What is said, seconds of the clip's source. */
const SAID = [
  { text: "Hello", start: 0.5, end: 0.9 }, { text: "there", start: 1.0, end: 1.4 },
  { text: "um", start: 2.3, end: 2.6 },
  { text: "today", start: 3.2, end: 3.6 }, { text: "we", start: 3.7, end: 3.9 },
  { text: "uh", start: 6.2, end: 6.5 },
  { text: "cut", start: 7.2, end: 7.5 }, { text: "pauses", start: 7.6, end: 8.0 },
];

describe("cutOps", () => {
  it("replaces the clip and its voice with the kept pieces, ripples and moves captions with their words", () => {
    const project = talkProject();
    const plan = cutOps({ project }, "edit", "talk", [[0, 2], [3, 6], [7, 10]], { words: SAID });
    expect(plan.base_revision).toBe(3);
    expect(plan.saved_seconds).toBe(2);
    expect(plan.pieces).toEqual([
      { node_id: "talk", source: [0, 2], start: 0, duration: 2 },
      { node_id: "talk-2", source: [3, 6], start: 2, duration: 3 },
      { node_id: "talk-3", source: [7, 10], start: 5, duration: 3 },
    ]);
    expect(plan.audio).toEqual([{ node_id: "voice", pieces: ["voice", "voice-2", "voice-3"] }]);
    expect(plan.captions).toEqual({ moved: ["edit-caption-3", "edit-caption-4"], rewritten: ["edit-caption-4"], removed: ["edit-caption-2"] });
    expect(plan.rippled.sort()).toEqual(["music", "outro", "title"]);
    expect(plan.composition_seconds).toEqual({ before: 12, after: 10 });

    const result = applyPatch(project, { base_revision: plan.base_revision, ops: plan.ops });
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const comp = result.project.compositions[0]!;
    const node = (id: string) => comp.nodes.find((n) => n.node_id === id)!;
    const span = (id: string) => [ticksToSeconds(node(id).timing!.start), ticksToSeconds(node(id).timing!.start + node(id).timing!.duration)].map((v) => Math.round(v * 1000) / 1000);
    // duration is a field of video compositions only (VideoComposition in core's schema.ts).
    if (comp.kind !== "video") throw new Error(`"edit" became a ${comp.kind} composition`);
    expect(ticksToSeconds(comp.duration)).toBe(10);
    // Pieces in z-order right after the clip; the voice pieces after the voice.
    expect(comp.nodes.map((n) => n.node_id).slice(0, 6)).toEqual(["talk", "talk-2", "talk-3", "voice", "voice-2", "voice-3"]);
    expect(["talk", "talk-2", "talk-3"].map(span)).toEqual([[0, 2], [2, 5], [5, 8]]);
    expect(["voice", "voice-2", "voice-3"].map((id) => ticksToSeconds((node(id) as { source_start: number }).source_start))).toEqual([0, 3, 7]);
    // Short fades at the joins, the original fade-out at the end.
    const v2 = node("voice-2") as Extract<Node, { type: "audio" }>;
    expect([v2.fade_in, v2.fade_out]).toEqual([s(0.004), s(0.004)]);
    expect((node("voice-3") as Extract<Node, { type: "audio" }>).fade_out).toBe(s(0.1));
    // The slow push-in continues where it was in the source.
    const keys = (node("talk-2") as Extract<Node, { type: "video" }>).animations![0]!.keys;
    expect([keys[0]!.value, keys.at(-1)!.value]).toEqual([1.03, 1.06]);
    expect(span("music")).toEqual([0, 10]);
    expect(span("outro")).toEqual([8, 10]);
    expect(span("title")).toEqual([0.5, 3]);
    expect(span("edit-caption-1")).toEqual([0.5, 1.4]);
    expect(span("edit-caption-3")).toEqual([2.2, 2.9]);
    expect(span("edit-caption-4")).toEqual([5, 6]);
    expect(node("edit-caption-4")).toMatchObject({ text: { literal: "cut pauses" } });
    expect(comp.nodes.some((n) => n.node_id === "edit-caption-2")).toBe(false);
  });

  it("leaves later layers in place without ripple and refuses keep ranges outside the clip", () => {
    const project = talkProject();
    const plan = cutOps({ project }, "edit", "talk", [[0, 2], [3, 10]], { ripple: false });
    const result = applyPatch(project, { base_revision: 3, ops: plan.ops });
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const comp = result.project.compositions[0]!;
    if (comp.kind !== "video") throw new Error(`"edit" became a ${comp.kind} composition`);
    expect(ticksToSeconds(comp.duration)).toBe(12);
    expect(comp.nodes.find((n) => n.node_id === "outro")!.timing!.start).toBe(s(10));
    // Captions still follow the words: "um" was cut, "today we" moves up by 1 s.
    expect(plan.captions.removed).toEqual(["edit-caption-2"]);
    expect(comp.nodes.find((n) => n.node_id === "edit-caption-3")!.timing!.start).toBe(s(2.2));
    expect(() => cutOps({ project }, "edit", "talk", [[20, 30]])).toThrow(/None of the kept ranges/);
    expect(() => cutOps({ project }, "edit", "title", [[0, 1]])).toThrow(/text layer/);
  });

  it("widens kept ranges to whole frames, so a cut never lands inside a kept word", () => {
    const project = talkProject();
    const plan = cutOps({ project }, "edit", "talk", [[0, 2.01], [2.99, 10]]);
    // 2.01 s rounds up to frame 61 (2.0333 s), 2.99 s down to frame 89 (2.9667 s).
    expect(plan.pieces.map((p) => p.source)).toEqual([[0, 2.033], [2.967, 10]]);
    expect(applyPatch(project, { base_revision: 3, ops: plan.ops }).ok).toBe(true);
  });
});

async function ffmpeg(args: string[]): Promise<Buffer> {
  const ff = await resolveFfmpeg();
  return new Promise((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    c.stdout.on("data", (d: Buffer) => out.push(d));
    c.stderr.on("data", (d: Buffer) => (err += d.toString()));
    c.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg exited ${code}: ${err}`))));
  });
}

// The synthetic speaker: a head, a neck and shoulders moving left and right over a green screen.
const W = 640;
const H = 360;
const FPS = 25;
const cxAt = (t: number) => 320 + 90 * Math.sin((2 * Math.PI * t) / 2);
const CX = "(320+90*sin(2*PI*T/2))";
const head = (r: number) => `lte(hypot(X-${CX},Y-120),${r})`;
const neck = (hw: number, y0: number, y1: number) => `lte(abs(X-${CX}),${hw})*gte(Y,${y0})*lte(Y,${y1})`;
const torso = (rx: number, ry: number) => `lte(pow((X-${CX})/${rx},2)+pow((Y-330)/${ry},2),1)`;
const INSIDE = `gt(${head(55)}+${neck(20, 160, 232)}+${torso(130, 110)},0)`;
const CORE = `gt(${head(52)}+${neck(17, 163, 229)}+${torso(127, 107)},0)`;
const SKIN = `gt(${head(55)}+${neck(20, 160, 232)},0)`;
/** Light falls off towards the bottom; the 3 px edge band gets +45 green (spill). */
const channel = (screen: number, skin: number, shirt: number, spill: number) => `if(${INSIDE},if(${SKIN},${skin},${shirt})+${spill}*(${INSIDE}-${CORE}),${screen}*(0.85+0.15*(1-Y/H)))`;
function truth(x: number, y: number, t: number, shrink = 0) {
  const cx = cxAt(t);
  const inHead = Math.hypot(x - cx, y - 120) <= 55 - shrink;
  const inNeck = Math.abs(x - cx) <= 20 - shrink && y >= 160 + shrink && y <= 232 - shrink;
  const inTorso = ((x - cx) / (130 - shrink)) ** 2 + ((y - 330) / (110 - shrink)) ** 2 <= 1;
  return { inside: inHead || inNeck || inTorso, skin: inHead || inNeck };
}
const iou = (a: number[], b: number[]) => {
  const x0 = Math.max(a[0]!, b[0]!), y0 = Math.max(a[1]!, b[1]!), x1 = Math.min(a[0]! + a[2]!, b[0]! + b[2]!), y1 = Math.min(a[1]! + a[3]!, b[1]! + b[3]!);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return i / (a[2]! * a[3]! + b[2]! * b[3]! - i);
};

describe("green screen", () => {
  let dir: string;
  let source: string;
  let keyed: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-key-"));
    source = path.join(dir, "greenscreen.mp4");
    keyed = path.join(dir, "keyed.webm");
    const geq = `geq=r='${channel(0, 216, 40, 0)}':g='${channel(177, 160, 52, 45)}':b='${channel(64, 122, 80, 0)}'`;
    await ffmpeg(["-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:r=${FPS}:d=2,format=gbrp,${geq},noise=alls=10:allf=t`, "-f", "lavfi", "-i", "sine=f=220:d=2", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", source]);
  }, 120000);
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("keys the screen colour measured at the edges, with a clean matte and no green fringe", async () => {
    const key = await keyGreenScreen(source, keyed);
    expect(key).toMatchObject({ auto_color: true, screen: "green", method: "chromakey", format: "webm-vp9-alpha" });
    expect(key.border_match).toBeGreaterThan(0.8);
    expect(await alphaDecoder(keyed)).toBe("libvpx-vp9");
    for (const frame of [10, 40]) {
      const t = frame / FPS;
      const pick = ["-vf", `select=eq(n\\,${frame}),format=rgba`, "-fps_mode", "passthrough", "-frames:v", "1", "-f", "rawvideo", "pipe:1"];
      const out = await ffmpeg(["-c:v", "libvpx-vp9", "-i", keyed, ...pick]);
      const input = await ffmpeg(["-i", source, ...pick]);
      let core = 0, kept = 0, far = 0, leaked = 0, band = 0, spillIn = 0, spillOut = 0, fringe = 0;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const o = (y * W + x) * 4;
          const alpha = out[o + 3]!;
          const here = truth(x + 0.5, y + 0.5, t);
          // Coverage inside the figure 2 px from its edge; leak in the screen 3 px or more away from it.
          if (truth(x + 0.5, y + 0.5, t, 2).inside) {
            core++;
            if (alpha >= 128) kept++;
          }
          if (!truth(x + 0.5, y + 0.5, t, -3).inside) {
            far++;
            if (alpha >= 128) leaked++;
          }
          if (here.inside && !truth(x + 0.5, y + 0.5, t, 3).inside && alpha >= 128) {
            band++;
            const green = here.skin ? 160 : 52;
            spillIn += input[o + 1]! - green;
            spillOut += out[o + 1]! - green;
            if (out[o + 1]! > Math.max(out[o]!, out[o + 2]!) + 10) fringe++;
          }
        }
      expect(kept / core).toBeGreaterThan(0.99);
      expect(leaked / far).toBeLessThan(0.005);
      // The spilled edge comes in about 45 levels too green and leaves within 10.
      expect(spillIn / band).toBeGreaterThan(30);
      expect(Math.abs(spillOut / band)).toBeLessThan(10);
      expect(fringe / band).toBeLessThan(0.01);
    }
  }, 120000);

  it("finds the speaker's box and head over time", async () => {
    const track = await subjectBox(keyed, { fps: 5 });
    expect(track.source).toBe("alpha");
    expect(track.samples.length).toBe(10);
    for (const sample of track.samples) {
      const cx = cxAt(sample.t);
      expect(iou(sample.box!, [(cx - 130) / W, 65 / H, 260 / W, (H - 65) / H])).toBeGreaterThan(0.95);
      expect(iou(sample.head!, [(cx - 55) / W, 65 / H, 110 / W, 110 / H])).toBeGreaterThan(0.85);
    }
    // The figure moves 90 px either way: the outer 18% on each side and the top 18% stay free.
    expect(track.free.left).toBeGreaterThan(0.14);
    expect(track.free.right).toBeGreaterThan(0.14);
    expect(track.free.top).toBeGreaterThan(0.15);
    // Noise rows and columns do not count, and an empty matte has no box.
    const empty = new Uint8Array(32 * 32);
    empty[5 * 32 + 5] = 255;
    expect(matteBoxes(empty, 32, 32).box).toBeNull();
  }, 120000);

  it("composites in LayerStage: the keyed WebM shows the layer below where the screen was", async () => {
    // FFmpeg's own VP9 decoder drops the alpha; the probe tells the renderer to use libvpx-vp9.
    expect(alphaDecoderFromProbe("  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 640x360, 25 fps\n      Metadata:\n        alpha_mode      : 1\n  Stream #0:1: Audio: opus")).toBe("libvpx-vp9");
    expect(alphaDecoderFromProbe("  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 640x360, 25 fps\n  Stream #0:1: Audio: opus\n      Metadata:\n        alpha_mode      : 1")).toBeUndefined();
    const projectDir = await tempProject();
    const store = await ProjectStore.open(projectDir);
    const imported = await importMediaFile(store, keyed, { name: "subject" });
    if (!imported.result.ok) throw new Error("import failed");
    const comp = { composition_id: "keyed-test", name: "Keyed", kind: "video" as const, fps: { num: FPS, den: 1 }, duration: s(2), stage: { width: W, height: H, background: "#3050ff" }, nodes: [{ node_id: "subject", name: "Subject", type: "video" as const, asset_id: imported.asset_id, fit: "fill" as const, source_start: 0, volume: 0, transform: { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 }, timing: { start: 0, duration: s(2) }, provenance: { source: "imported" as const } }] };
    const r = await store.apply({ base_revision: store.project.revision, ops: [{ op: "add_composition", composition: comp }] });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    const renderer = new LocalRenderer(projectDir);
    try {
      await renderer.prepare(r.project);
      const frame = await renderer.renderFrame(r.project, "keyed-test", s(1));
      const px = (x: number, y: number) => [...frame.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)];
      // Where the screen was: the blue stage behind. On the face (centre x 320 at 1 s): the skin tone.
      for (const [x, y] of [[20, 20], [620, 40], [40, 300]] as const) {
        const [rr, gg, bb] = px(x, y);
        expect(Math.abs(rr! - 0x30) + Math.abs(gg! - 0x50) + Math.abs(bb! - 0xff)).toBeLessThan(24);
      }
      const [r1, g1, b1] = px(320, 120);
      expect(Math.abs(r1! - 216) + Math.abs(g1! - 160) + Math.abs(b1! - 122)).toBeLessThan(40);
    } finally {
      renderer.dispose();
    }
  }, 120000);
});

const EXTRAS = process.env.LAYERSTAGE_TEST_EXTRAS === "1" && Boolean(extrasPython());

describe.runIf(EXTRAS)("cuts on Kokoro speech transcribed with faster-whisper (LAYERSTAGE_TEST_EXTRAS=1)", () => {
  const SEGMENTS = ["So today I want to show you...", "Today I want to show you three ways to finish edits faster.", "Um, the first one is, uh, captions.", "The second one is cutting long pauses."];
  const PAUSES = [0.7, 1.0, 0.9];
  let dir: string;
  let take: string;
  const truthWords: { text: string; start: number; end: number; seg: number }[] = [];
  let voiced: [number, number][] = [];
  let total = 0;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-cutspeech-"));
    const parts = [];
    for (const [k, text] of SEGMENTS.entries()) parts.push(await speakLocal(text, path.join(dir, `seg${k}.wav`)));
    let offset = 0;
    parts.forEach((p, k) => {
      for (const w of p.words) truthWords.push({ text: w.text, start: w.start + offset, end: w.end + offset, seg: k });
      offset += p.seconds + (PAUSES[k] ?? 0);
    });
    total = offset;
    // The segments with the pauses between them, over quiet room noise.
    const inputs: string[] = [];
    const labels: string[] = [];
    parts.forEach((p, k) => {
      inputs.push("-i", p.file);
      labels.push(`[${labels.length}:a]`);
      if (k < PAUSES.length) {
        inputs.push("-f", "lavfi", "-t", String(PAUSES[k]), "-i", "anullsrc=r=24000:cl=mono");
        labels.push(`[${labels.length}:a]`);
      }
    });
    take = path.join(dir, "take.wav");
    await ffmpeg([...inputs, "-f", "lavfi", "-i", "anoisesrc=r=24000:a=0.002:c=pink", "-filter_complex", `${labels.join("")}concat=n=${labels.length}:v=0:a=1[s];[s][${labels.length}:a]amix=inputs=2:duration=first:normalize=0[out]`, "-map", "[out]", "-c:a", "pcm_s16le", take]);
    voiced = await voicedRegions(take, { minSilence: 0.06 });
  }, 600000);
  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("finds the retake, the fillers and the long pauses that were put in", async () => {
    const timeline = await transcribeLocal(take, { initialPrompt: "Umm, so, uh, I mean, like... Okay, um, here's the thing, uh." });
    const plan = findCuts(timeline.words, voiced, { duration: total });
    const cuts = plan.cuts.filter((c) => c.applied);
    const sound = (w: { start: number; end: number }): [number, number] => {
      const over = voiced.filter(([a, b]) => b > w.start && a < w.end);
      return over.length ? [Math.max(w.start, over[0]![0]), Math.min(w.end, over.at(-1)![1])] : [w.start, w.end];
    };
    const cutTime = ([a, b]: [number, number]) => cuts.reduce((sum, c) => sum + Math.max(0, Math.min(b, c.end) - Math.max(a, c.start)), 0);
    const removed = truthWords.map((w, i) => (w.seg === 0 || /^(um|uh)$/i.test(w.text) ? i : -1)).filter((i) => i >= 0);
    const coverage = Object.fromEntries(removed.map((i) => [`${truthWords[i]!.text}@${truthWords[i]!.start.toFixed(2)}`, cutTime(sound(truthWords[i]!)) / (sound(truthWords[i]!)[1] - sound(truthWords[i]!)[0])]));
    // The whole first take and "Um" go; "uh" mostly (Whisper's edges for it are about 30 ms off).
    for (const [word, share] of Object.entries(coverage)) expect(share, word).toBeGreaterThan(word.startsWith("uh") ? 0.7 : 0.99);
    // No kept word loses more than 20 ms of its sound.
    for (const [i, w] of truthWords.entries()) if (!removed.includes(i)) expect(cutTime(sound(w)), w.text).toBeLessThan(0.02);
    // Long pauses become 0.18 s (the cut lands within a frame of that).
    const map = mapTime(plan.keep);
    const gap = (a: string, segA: number, b: string, segB: number) => {
      const x = truthWords.find((w) => w.text === a && w.seg === segA)!;
      const y = truthWords.find((w) => w.text === b && w.seg === segB)!;
      return map.toEdited(sound(y)[0]) - map.toEdited(sound(x)[1]);
    };
    expect(gap("faster", 1, "the", 2)).toBeCloseTo(0.18, 1);
    expect(gap("captions", 2, "The", 3)).toBeCloseTo(0.18, 1);
    expect(map.toEdited(sound(truthWords.find((w) => w.seg === 1)!)[0])).toBeCloseTo(0.18, 1);
    expect(cuts.map((c) => c.kind)).toEqual(expect.arrayContaining(["retake", "filler", "pause"]));
  }, 600000);
});
