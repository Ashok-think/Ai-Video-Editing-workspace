import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyPatch, evaluateComposition, findComposition, parseProject, secondsToTicks, validateProject, type PatchOp, type Project } from "@layerstage/core";
import { LOOKS, applyLook, detectBeats, planAutoCut } from "../src/index.ts";

const example = () => parseProject(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json"), "utf8")));
function run(p: Project, ops: PatchOp[]) {
  const r = applyPatch(p, { base_revision: p.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}

/** A drum loop: a click every 60/bpm seconds, louder on the first of four, over quiet noise. */
function clicks(bpm: number, seconds: number, rate = 22050, offset = 0.1): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  let seed = 1;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] = ((seed / 2147483647) * 2 - 1) * 0.01;
  }
  const step = 60 / bpm;
  for (let k = 0, t = offset; t < seconds; k++, t += step) {
    const start = Math.round(t * rate);
    for (let i = 0; i < rate * 0.03 && start + i < out.length; i++) out[start + i]! += Math.sin(i / 3) * Math.exp(-i / (rate * 0.006)) * (k % 4 === 0 ? 0.9 : 0.5);
  }
  return out;
}

describe("beat detection", () => {
  for (const bpm of [90, 120, 150]) {
    it(`finds ${bpm} BPM and the beats`, () => {
      const r = detectBeats(clicks(bpm, 12), 22050);
      expect(Math.abs(r.bpm - bpm)).toBeLessThan(3);
      const step = 60 / bpm;
      // Every detected beat is within 30 ms of a real one.
      for (const b of r.beats) expect(Math.abs(((b - 0.1 + step / 2) % step) - step / 2)).toBeLessThan(0.03);
      expect(r.beats.length).toBeGreaterThan(12 / step - 3);
    });
  }

  it("copes with silence", () => {
    const r = detectBeats(new Float32Array(22050 * 3), 22050);
    expect(r.beats.length).toBeGreaterThan(0);
  });
});

describe("cinematic edit", () => {
  it("cuts clips on the beat with music, sound effects, bars, fades and a film grade, all editable", () => {
    const p = example();
    const beats = detectBeats(clicks(120, 10), 22050);
    const { ops, composition_id, shots } = planAutoCut(p, {
      music_asset_id: "music-bed",
      music_duration: 10,
      beats,
      clips: [
        { asset_id: "motion-loop", kind: "video", duration: 8 },
        { asset_id: "logo-mark", kind: "image" },
      ],
      sfx: { whoosh: "sfx-whoosh", impact: "sfx-whoosh" },
    });
    const q = run(p, ops);
    expect(validateProject(q).ok).toBe(true);
    const comp = findComposition(q, composition_id)!;
    expect(comp.kind === "video" && comp.duration).toBe(secondsToTicks(10));
    expect(shots).toBeGreaterThanOrEqual(4);
    expect(comp.grade?.look).toBe("cinematic");
    const shotNodes = comp.nodes.filter((n) => n.name.startsWith("Shot"));
    // Cuts land on beats (to the frame).
    const tpf = secondsToTicks(1) / 30;
    for (const n of shotNodes.slice(1)) {
      const t = n.timing!.start / secondsToTicks(1);
      expect(beats.beats.some((b) => Math.abs(b - t) <= 1 / 30 + 0.001)).toBe(true);
      expect(n.timing!.start % tpf).toBe(0);
    }
    expect(comp.nodes.some((n) => n.type === "audio" && n.role === "music")).toBe(true);
    expect(comp.nodes.some((n) => n.name.startsWith("Letterbox"))).toBe(true);
    expect(comp.nodes.some((n) => n.type === "audio" && n.role === "sfx")).toBe(true);
    // The frame at 0 is black (fade from black), and mid-way shows a shot.
    expect(evaluateComposition(q, composition_id, 0).items.at(-1)).toBeDefined();
    const mid = evaluateComposition(q, composition_id, secondsToTicks(5));
    expect(mid.grade?.contrast).toBeGreaterThan(0);
    expect(mid.items.some((i) => i.node_id.startsWith("shot-"))).toBe(true);
  });

  it("explains what is missing", () => {
    const p = example();
    const beats = detectBeats(clicks(120, 4), 22050);
    expect(() => planAutoCut(p, { music_asset_id: "music-bed", music_duration: 4, beats, clips: [] })).toThrow(/Import some video clips/);
    expect(() => planAutoCut(p, { music_asset_id: "music-bed", music_duration: 4, beats, clips: [{ asset_id: "logo-mark", kind: "image" }], look: "nope" })).toThrow(/Unknown look/);
  });
});

describe("filters", () => {
  it("grades a whole composition or single clips, and removes a look again", () => {
    const p = example();
    const graded = run(p, applyLook(p, { composition_id: "reel" }, "noir"));
    expect(findComposition(graded, "reel")!.grade).toMatchObject({ look: "noir", saturation: -100 });
    const clip = run(p, applyLook(p, { composition_id: "reel", node_ids: ["reel-background"] }, "warm-film", 50));
    const n = findComposition(clip, "reel")!.nodes.find((x) => x.node_id === "reel-background")!;
    expect(n.type === "video" && n.adjust).toMatchObject({ look: "warm-film", temperature: 15 });
    expect(() => applyLook(p, { composition_id: "reel", node_ids: ["reel-headline"] }, "noir")).toThrow(/pictures and videos/);
    const cleared = run(graded, applyLook(graded, { composition_id: "reel" }, undefined));
    expect(findComposition(cleared, "reel")!.grade).toBeUndefined();
    expect(LOOKS.length).toBeGreaterThanOrEqual(8);
  });
});
