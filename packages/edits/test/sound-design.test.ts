import { describe, expect, it } from "vitest";
import { detectBeats } from "../src/beats.ts";
import { beatClock, checkPlacementSync, duckingEnvelope, duckingPlan, gainForStrength, planSoundDesign, snapToBeat, type SoundAsset, type SoundEvent } from "../src/sound-design.ts";

const sound = (id: string, category: SoundAsset["category"], impact: number, seconds: number, source: SoundAsset["source"] = "user-library", extra: Partial<SoundAsset> = {}): SoundAsset => ({
  id,
  file: `/lib/${id}.wav`,
  label: id,
  category,
  seconds,
  impact,
  source,
  provenance: { origin: "test", license: "test" },
  usable: true,
  ...extra,
});

const library: SoundAsset[] = [
  sound("hit-a", "hit", 0.03, 1.2),
  sound("hit-b", "hit", 0.05, 0.9),
  sound("whoosh-a", "whoosh", 0.32, 0.8),
  sound("riser-a", "riser", 2.1, 2.3),
  sound("impact", "hit", 0.02, 1.6, "bundled"),
  sound("click", "click", 0.004, 0.06, "bundled"),
  sound("song", "music", 1, 40, "user-library", { usable: false, blocked_reason: "music-length file with unknown rights; confirm the licence before use" }),
];

describe("planSoundDesign", () => {
  it("lands each sound's impact exactly on its event", () => {
    const events: SoundEvent[] = [
      { t: 6.4, kind: "hit", strength: 1, ref: "Three" },
      { t: 3.2, kind: "cut", strength: 0.6 },
      { t: 9, kind: "riser-to", strength: 0.8, ref: "drop" },
    ];
    const plan = planSoundDesign(events, library);
    expect(plan.skipped).toEqual([]);
    expect(plan.placements.map((p) => p.anchor_t)).toEqual([3.2, 6.4, 9]);
    for (const p of plan.placements) expect(p.start + p.impact).toBeCloseTo(p.anchor_t, 4);
    const [cut, hit, riser] = plan.placements;
    expect(cut!.sound).toBe("whoosh-a");
    expect(cut!.start).toBeCloseTo(3.2 - 0.32, 4);
    expect(hit!.sound).toBe("hit-a");
    expect(hit!.cue).toMatch(/^hit on 'Three' at 6\.40 s/);
    expect(hit!.gain_db).toBe(-6);
    expect(riser!.sound).toBe("riser-a");
    expect(riser!.start).toBeCloseTo(9 - 2.1, 4);
    expect(riser!.cue).toMatch(/riser to 'drop' at 9\.00 s.*peak/);
    expect(checkPlacementSync(plan.placements, 30).flagged).toEqual([]);
  });

  it("prefers the person's library, rotates variants and never plays the same sound twice in a row", () => {
    const events: SoundEvent[] = [1, 2, 3, 4].map((t) => ({ t, kind: "hit" as const, strength: 0.5 }));
    const plan = planSoundDesign(events, library);
    expect(plan.placements.map((p) => p.sound)).toEqual(["hit-a", "hit-b", "hit-a", "hit-b"]);
    expect(plan.placements.every((p) => p.source === "user-library")).toBe(true);
    // Same plan on every run.
    expect(planSoundDesign(events, library)).toEqual(plan);
    // Only one user hit: alternate with the bundled one instead of repeating.
    const one = planSoundDesign(events, library.filter((s) => s.id !== "hit-b"));
    expect(one.placements.map((p) => p.sound)).toEqual(["hit-a", "impact", "hit-a", "impact"]);
    // A different priority puts bundled sounds first.
    expect(planSoundDesign(events.slice(0, 1), library, { sourcePriority: ["bundled", "user-library"] }).placements[0]!.sound).toBe("impact");
  });

  it("falls back to related categories and skips blocked sounds", () => {
    const plan = planSoundDesign([{ t: 1, kind: "tick", strength: 0.5 }, { t: 2, kind: "shutter", strength: 0.5 }], library.filter((s) => !s.id.startsWith("hit")));
    // The first category that has a sound wins; it repeats rather than jump to a less fitting kind.
    expect(plan.placements.map((p) => [p.sound, p.category])).toEqual([["click", "click"], ["click", "click"]]);
    expect(plan.placements[0]!.cue).toMatch(/no tick sound, so a click/);
    expect(plan.placements[1]!.cue).toMatch(/repeated: no other click sound/);
    expect(planSoundDesign([{ t: 1, kind: "shutter", strength: 0.5 }], [library[4]!]).placements[0]!.sound).toBe("impact");
    const none = planSoundDesign([{ t: 1, kind: "hit", strength: 1 }], [library.at(-1)!, sound("loop", "hit", 0.1, 30, "user-library", { usable: false, blocked_reason: "music-length" })]);
    expect(none.placements).toEqual([]);
    expect(none.skipped[0]!.reason).toMatch(/no usable sound for a hit.*blocked: loop/);
  });

  it("keeps the stronger of two close events and at most three per second", () => {
    const events: SoundEvent[] = [
      { t: 1.0, kind: "hit", strength: 0.4 },
      { t: 1.05, kind: "hit", strength: 0.9 },
      { t: 2.0, kind: "click", strength: 0.9 },
      { t: 2.2, kind: "click", strength: 0.3 },
      { t: 2.4, kind: "click", strength: 0.8 },
      { t: 2.6, kind: "click", strength: 0.7 },
    ];
    const plan = planSoundDesign(events, library);
    expect(plan.placements.map((p) => p.anchor_t)).toEqual([1.05, 2.0, 2.4, 2.6]);
    expect(plan.skipped.map((s) => s.event.t).sort()).toEqual([1.0, 2.2]);
    expect(plan.skipped.find((s) => s.event.t === 1)!.reason).toMatch(/within 0.12 s of a stronger hit at 1.05 s/);
    expect(plan.skipped.find((s) => s.event.t === 2.2)!.reason).toMatch(/more than 3 sounds in one second/);
  });

  it("maps strength to gain and keeps sync when the start is clamped at 0", () => {
    expect(gainForStrength(0.2)).toBe(-18);
    expect(gainForStrength(0)).toBe(-18);
    expect(gainForStrength(0.6)).toBe(-12);
    expect(gainForStrength(1)).toBe(-6);
    expect(gainForStrength(1, { min_db: -24, max_db: -3 })).toBe(-3);
    const plan = planSoundDesign([{ t: 0.5, kind: "riser-to", strength: 0.2, ref: "title" }], library);
    const p = plan.placements[0]!;
    expect(p.start).toBe(0);
    expect(p.source_start).toBeCloseTo(1.6, 4);
    expect(p.impact).toBeCloseTo(0.5, 4);
    expect(p.duration).toBeCloseTo(2.3 - 1.6, 4);
    expect(p.gain_db).toBe(-18);
    expect(p.cue).toMatch(/starts 1\.600 s into the file so the peak still lands at 0\.50 s/);
    expect(checkPlacementSync([p]).flagged).toEqual([]);
  });

  it("normalises loudness when asked", () => {
    const lib = [sound("quiet", "hit", 0.02, 1, "user-library", { loudness_db: -30 })];
    expect(planSoundDesign([{ t: 1, kind: "hit", strength: 1 }], lib, { normalizeTo_db: -20 }).placements[0]!.gain_db).toBe(4);
  });
});

describe("checkPlacementSync", () => {
  it("flags placements more than half a frame off", () => {
    const r = checkPlacementSync(
      [
        { id: "a", sound: "x", start: 1, impact: 0.2, anchor_t: 1.2 },
        { id: "b", sound: "x", start: 1, impact: 0.2, anchor_t: 1.21 },
        { id: "c", sound: "x", start: 1, impact: 0.2, anchor_t: 1.22 },
      ],
      30,
    );
    expect(r.half_frame_ms).toBeCloseTo(16.67, 2);
    expect(r.placements.map((p) => Math.round(p.error_ms))).toEqual([0, -10, -20]);
    expect(r.flagged).toEqual(["c"]);
    expect(r.max_error_ms).toBeCloseTo(20, 1);
  });
});

describe("beat clock", () => {
  it("finds the downbeat phase and snaps to the nearest beat within tolerance", () => {
    const clock = beatClock({ bpm: 120, beats: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5], strength: [0.2, 0.9, 0.2, 0.3, 0.2, 1, 0.2, 0.3, 0.2], duration: 5 });
    expect(clock.downbeats).toEqual([1, 3]);
    expect(snapToBeat(1.96, clock, 0.08)).toBe(2);
    expect(snapToBeat(2.2, clock, 0.08)).toBe(2.2);
    expect(snapToBeat(0, clock, 0.6)).toBe(0.5);
    expect(snapToBeat(9, clock, 0.08)).toBe(9);
  });

  it("works on detectBeats output", () => {
    const rate = 22050;
    const samples = new Float32Array(rate * 6);
    for (let k = 0; k < 12; k++) {
      const o = Math.round((0.25 + k * 0.5) * rate);
      for (let i = 0; i < 600; i++) samples[o + i] = (k % 4 === 1 ? 0.9 : 0.4) * Math.exp(-i / 120) * Math.sin(i * 0.7);
    }
    const clock = beatClock(detectBeats(samples, rate));
    expect(clock.bpm).toBeGreaterThan(110);
    expect(clock.bpm).toBeLessThan(130);
    expect(clock.downbeats.length).toBeGreaterThan(1);
    for (let i = 1; i < clock.downbeats.length; i++) expect(clock.downbeats[i]! - clock.downbeats[i - 1]!).toBeCloseTo(2, 1);
  });
});

describe("duckingPlan", () => {
  it("ducks music under speech and joins short gaps", () => {
    const segs = duckingPlan([
      { start: 1, end: 2 },
      { start: 2.2, end: 3 },
      { start: 5, end: 6 },
      { start: 0.03, end: 0.5 },
    ]);
    expect(segs).toEqual([
      { start: 0.03, end: 0.5, gain_db: -10, attack: 0.03, release: 0.25 },
      { start: 1, end: 3, gain_db: -10, attack: 0.08, release: 0.25 },
      { start: 5, end: 6, gain_db: -10, attack: 0.08, release: 0.25 },
    ]);
    expect(duckingEnvelope(segs.slice(1, 2))).toEqual([
      { t: 0.92, gain_db: 0 },
      { t: 1, gain_db: -10 },
      { t: 3, gain_db: -10 },
      { t: 3.25, gain_db: 0 },
    ]);
    expect(duckingPlan([{ start: 1, end: 2 }], { gain_db: -6, attack: 0.1, release: 0.4 })[0]).toEqual({ start: 1, end: 2, gain_db: -6, attack: 0.1, release: 0.4 });
  });
});
