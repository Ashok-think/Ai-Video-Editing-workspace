import { describe, expect, it } from "vitest";
import type { SpeechEvent } from "../src/semantic.ts";
import { chooseSubshots, planSubshots, type MusicClock, type ShotSpan } from "../src/subshots.ts";

it("uses source length and reference pacing without moving the base picture boundaries", () => {
  const reference = { cuts_per_minute: 36, shot_seconds: [0.8, 1.4, 1.7] };
  const choices = [
    { id: "detail", startFrame: 30, endFrame: 54, composition: "detail", relevance: 0.95 },
    { id: "map", startFrame: 120, endFrame: 151, composition: "map", relevance: 0.9 },
    { id: "too-short-source", startFrame: 214, endFrame: 245, composition: "archive", relevance: 1, availableFrames: 10 },
    { id: "crosses-pinned-cut", startFrame: 75, endFrame: 96, composition: "archive", relevance: 1 },
  ];
  const result = chooseSubshots(choices, [0, 90, 180], 300, 30, reference);
  expect(result.map(({ id }) => id)).toEqual(["detail", "map"]);
  expect(chooseSubshots(choices, [0, 90, 180], 300, 30, { ...reference, cuts_per_minute: 12 })).toEqual([]);
});

describe("planSubshots", () => {
  const halfBeats = (to: number) => Array.from({ length: Math.round(to * 2) - 1 }, (_, k) => (k + 1) / 2);
  const music: MusicClock = { bpm: 120, beats: halfBeats(8), downbeats: [2, 4, 6] };
  const shots: ShotSpan[] = [
    { id: "a", start: 0, end: 6, energy: "mid" },
    { id: "b", start: 6, end: 8, energy: "high" },
  ];
  const events: SpeechEvent[] = [
    { t: 1.0, kind: "phrase-start", ref: "Here is", strength: 0.7 },
    { t: 2.5, kind: "mention", ref: "background", strength: 0.9, mention: { id: "bg", kind: "entity" } },
    { t: 2.7, kind: "number", ref: "40%", strength: 0.85 },
    { t: 4.62, kind: "mention", ref: "export", strength: 0.8, mention: { id: "export", kind: "action" } },
    { t: 6.9, kind: "number", ref: "3", strength: 0.75 },
  ];
  const plan = planSubshots(shots, events, music, { fps: 30 });

  it("cuts on mentions and numbers, snaps speech to a nearby beat and fills long holds with phrase starts", () => {
    expect(plan.subshots.map((s) => [s.shot, s.i, s.start, s.end, s.kind])).toEqual([
      ["a", 0, 0, 1, "establish"],
      ["a", 1, 1, 2.5, "cut-in"],
      ["a", 2, 2.5, 4.5, "insert"],
      ["a", 3, 4.5, 6, "cut-in"],
      ["b", 0, 6, 7, "establish"],
      ["b", 1, 7, 8, "text-hit"],
    ]);
    expect(plan.subshots[2]!.reason).toBe("insert on 'background' at 2.50 s");
    expect(plan.subshots[3]!.reason).toBe("cut-in on 'export' at 4.62 s (cut on the beat at 4.50 s)");
    expect(plan.subshots[3]!.anchor).toEqual({ clock: "speech", t: 4.62, ref: "export" });
    expect(plan.subshots[5]!.reason).toBe("text-hit on '3' at 6.90 s (cut on the beat at 7.00 s)");
  });

  it("drops a number too close to a stronger mention", () => {
    expect(plan.subshots.some((s) => s.anchor.ref === "40%")).toBe(false);
  });

  it("gives one visual event per boundary, ready for sound design", () => {
    expect(plan.visualEvents).toEqual([
      { t: 1, kind: "cut", ref: "Here is", strength: 0.7 },
      { t: 2.5, kind: "whoosh", ref: "background", strength: 0.9 },
      { t: 4.5, kind: "cut", ref: "export", strength: 0.8 },
      { t: 6, kind: "cut", ref: "b", strength: 0.7 },
      { t: 7, kind: "hit", ref: "3", strength: 0.75 },
    ]);
    expect(plan.stats).toEqual({ cuts_per_minute: 37.5, median_shot: 1.25, max_hold: 2, holds_over_limit: [] });
  });

  it("alternates punch-in and reframe on beats when nobody speaks", () => {
    const beatOnly = planSubshots([{ id: "d", start: 0, end: 6 }], [], { beats: halfBeats(6), downbeats: [2, 4] });
    expect(beatOnly.subshots.map((s) => [s.start, s.kind, s.anchor.clock])).toEqual([
      [0, "establish", "visual"],
      [2, "punch-in", "music"],
      [4, "reframe", "music"],
    ]);
    expect(beatOnly.subshots[1]!.reason).toBe("punch-in on the downbeat at 2.00 s");
    expect(beatOnly.visualEvents.map((e) => e.kind)).toEqual(["cut", "cut"]);
  });

  it("splits evenly on frames when there is no word or beat", () => {
    const even = planSubshots([{ id: "c", start: 0, end: 5, energy: "high" }], [], null, { fps: 30 });
    expect(even.subshots.map((s) => Math.round(s.start * 30))).toEqual([0, 38, 75, 113]);
    expect(even.subshots.slice(1).every((s) => s.kind === "reframe" && s.anchor.clock === "visual")).toBe(true);
    expect(even.stats.max_hold).toBeLessThanOrEqual(1.4);
  });

  it("keeps every subshot between minShot and maxHold, on frames, deterministically", () => {
    // A dense, irregular set of events and beats.
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const kinds = ["mention", "number", "phrase-start", "pause", "sentence-end"] as const;
    const many: SpeechEvent[] = Array.from({ length: 120 }, () => ({ t: Math.round(rand() * 30000) / 1000, kind: kinds[Math.floor(rand() * kinds.length)]!, ref: "w", strength: rand() }));
    const spans: ShotSpan[] = [0, 4.3, 9.1, 16, 22.4, 30].slice(0, -1).map((start, k, all) => ({ id: `s${k}`, start, end: [4.3, 9.1, 16, 22.4, 30][k]!, energy: (["low", "mid", "high"] as const)[k % 3]! }));
    const beats = { beats: Array.from({ length: 70 }, (_, k) => Math.round((0.21 + k * 0.43) * 1000) / 1000) };
    const a = planSubshots(spans, many, beats, { fps: 25 });
    const b = planSubshots([...spans].reverse(), [...many].reverse(), beats, { fps: 25 });
    expect(b).toEqual(a);
    const limit = { low: 3.2, mid: 2.2, high: 1.4 };
    for (const s of a.subshots) {
      const shot = spans.find((x) => x.id === s.shot)!;
      expect(s.end - s.start).toBeGreaterThanOrEqual(0.4 - 1e-6);
      expect(s.end - s.start).toBeLessThanOrEqual(limit[shot.energy!] + 1e-6);
      expect(Math.abs(s.start * 25 - Math.round(s.start * 25))).toBeLessThan(1e-3);
    }
    expect(a.stats.holds_over_limit).toEqual([]);
  });
});
