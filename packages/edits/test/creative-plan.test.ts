import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND, type CreativeBrief, type MediaAnalysis, type ReferenceFingerprint, type ShotCandidate } from "@layerstage/core";
import { FORMAT_SPECS, compilePlan, completeBrief, paletteFor, planVideo, screenLine } from "../src/index.ts";

const T = (s: number) => Math.round(s * TICKS_PER_SECOND);

function shot(asset: string, i: number, o: Partial<ShotCandidate> = {}): ShotCandidate {
  return { shot_id: `${asset}-s${i}`, asset_id: asset, start: T(i * 3), end: T(i * 3 + 3), brightness: 0.45, contrast: 0.5, sharpness: 0.5, saturation: 0.4, warmth: 0, motion: 0.4, cut_strength: 1, tags: [], ...o };
}

function video(asset: string, n: number, o: (i: number) => Partial<ShotCandidate> = () => ({})): MediaAnalysis {
  return { schema_version: 1, asset_id: asset, sha256: "a".repeat(64), kind: "video", duration: T(n * 3), sample_fps: 6, frames_inspected: n * 18, shots: Array.from({ length: n }, (_, i) => shot(asset, i, o(i))), methods: [], analyzed_at: "2026-01-01T00:00:00.000Z" };
}

const music: MediaAnalysis = {
  schema_version: 1,
  asset_id: "song",
  sha256: "b".repeat(64),
  kind: "audio",
  duration: T(60),
  sample_fps: 1,
  frames_inspected: 0,
  shots: [],
  audio: { bpm: 120, beats: Array.from({ length: 120 }, (_, i) => T(i * 0.5)), strong_beats: Array.from({ length: 30 }, (_, i) => T(i * 2)), peak_dbfs: -3, rms_dbfs: -18, clipped_samples: 0, silences: [], envelope: Array.from({ length: 120 }, () => 0.6) },
  methods: [],
  analyzed_at: "2026-01-01T00:00:00.000Z",
};

const brief = (o: Partial<CreativeBrief> = {}): CreativeBrief =>
  completeBrief({ format: "reel_short", topic: "Make it move", prompt: "Why do videos look the same? Your clips lead. Every layer stays editable.", duration_seconds: 20, music_asset_id: "song", ...o }, [{ asset_id: "a", kind: "video", original_name: "a.mp4" }, { asset_id: "b", kind: "video", original_name: "b.mp4" }], "2026-01-01T00:00:00.000Z").brief!;

describe("creative formats", () => {
  it("has nine formats with defaults, and fills only unset fields", () => {
    expect(FORMAT_SPECS.map((f) => f.id)).toEqual(["reel_short", "cinematic_montage", "kinetic_typography", "talking_head", "faceless_explainer", "youtube_long", "product_ad", "edit_from_reference", "blank_manual"]);
    const b = completeBrief({ format: "cinematic_montage", topic: "Night", pacing: "fast" }, [], "2026-01-01T00:00:00.000Z").brief!;
    expect([b.aspect, b.duration_seconds, b.pacing, b.research]).toEqual(["16:9", 30, "fast", false]);
    expect(completeBrief({ format: "reel_short" }, [], "x").problems[0]!.field).toBe("topic");
    expect(completeBrief({ format: "reel_short", topic: "x", duration_seconds: 95 }, [], "x").problems[0]!.message).toBe("Whole seconds from 5 to 90");
    expect(completeBrief({ format: "reel_short", topic: "x", budget: "api" }, [], "x").problems[0]!.field).toBe("spending_limit_usd");
  });

  it("cuts lines to something a frame can show", () => {
    expect(screenLine("Every title, cut and sound stays editable in the timeline forever", 6)).toBe("Every title, cut and sound stays");
  });
});

describe("planVideo", () => {
  const analyses = [video("a", 6), video("b", 6, (i) => ({ brightness: 0.3 + i * 0.05 })), music];

  it("follows the story beats, fills the duration and snaps cuts to beats", () => {
    const plan = planVideo(brief(), analyses, undefined);
    expect(plan.storyboard[0]!.beat).toBe("hook");
    expect(plan.storyboard.at(-1)!.beat).toBe("cta");
    expect(plan.structure).toEqual(["hook", "context", "development", "payoff", "cta"]);
    const total = plan.storyboard.reduce((s, x) => s + x.duration, 0);
    expect(Math.abs(total - T(20))).toBeLessThan(T(0.05));
    // Shot lengths vary (not a metronome), and the cuts land on the 120 BPM grid.
    expect(new Set(plan.storyboard.map((s) => Math.round(s.duration / T(0.1)))).size).toBeGreaterThanOrEqual(3);
    let t = 0;
    const cuts = plan.storyboard.slice(0, -1).map((s) => (t += s.duration));
    const onBeat = cuts.filter((c) => Math.abs((c / TICKS_PER_SECOND) * 2 - Math.round((c / TICKS_PER_SECOND) * 2)) < 0.1).length;
    expect(onBeat / cuts.length).toBeGreaterThan(0.8);
    // Every shot plays inside its file.
    for (const s of plan.storyboard) expect(s.source_start + s.duration).toBeLessThanOrEqual(T(18) + 1);
    expect(plan.search).toMatchObject({ method: "beam", timed_out: false });
  });

  it("is deterministic and spreads the edit over the clips", () => {
    const one = planVideo(brief(), analyses, undefined, { now: "2026-01-01T00:00:00.000Z" });
    const two = planVideo(brief(), analyses, undefined, { now: "2026-01-01T00:00:00.000Z" });
    expect(two).toEqual(one);
    const uses = one.storyboard.reduce((m, s) => m.set(s.asset_id!, (m.get(s.asset_id!) ?? 0) + 1), new Map<string, number>());
    expect(Math.min(...uses.values())).toBeGreaterThan(one.storyboard.length / 4);
  });

  it("leaves out black footage when there is enough other footage", () => {
    const dark = video("dark", 6, () => ({ brightness: 0.01, dark_share: 1 }));
    const plan = planVideo(brief(), [...analyses, dark], undefined);
    expect(plan.storyboard.some((s) => s.asset_id === "dark")).toBe(false);
    expect(plan.candidates.find((c) => c.asset_id === "dark")!.reason).toMatch(/left out: too dark/);
  });

  it("says relevance is unknown without tags, and uses tags when given", () => {
    const plan = planVideo(brief(), analyses, undefined);
    expect(plan.notes.join(" ")).toMatch(/relevance to the topic is unknown/);
    const tagged = video("c", 4, () => ({ tags: ["layer", "editable"] }));
    const withTags = planVideo(brief(), [...analyses, tagged], undefined);
    expect(withTags.candidates.find((c) => c.asset_id === "c")!.parts.relevance).toBeGreaterThan(0.5);
  });

  it("proposes scored hooks from the person's words and keeps an agent's hook first", () => {
    const plan = planVideo(brief(), analyses, undefined);
    expect(plan.hooks.some((h) => h.kind === "question" && h.text === "Why do videos look the same?")).toBe(true);
    expect(plan.hooks.filter((h) => h.chosen)).toHaveLength(1);
    for (const h of plan.hooks) expect(h.scores.total).toBeLessThanOrEqual(1);
    const agent = planVideo(brief(), analyses, undefined, { copy: { hook: "Stop making slides" } });
    expect(agent.hooks[0]!.text).toBe("Stop making slides");
    expect(agent.storyboard[0]!.text).toBe("Stop making slides");
  });

  it("learns pacing from an enabled reference feature and ignores a disabled one", () => {
    const ref: ReferenceFingerprint = {
      schema_version: 1,
      asset_id: "ref",
      sha256: "c".repeat(64),
      duration: T(20),
      measured: { shots: 25, cuts_per_minute: 72, shot_seconds: { min: 0.5, median: 0.8, mean: 0.8, max: 1.2 }, first_shot_seconds: 0.6, last_shot_seconds: 1.5, pace_trend: 0, motion: 0.7, brightness: 0.3, contrast: 0.7, saturation: 0.05, warmth: 0, starts_dark: false, ends_dark: false, bpm: null, beat_sync: null },
      features: [
        { id: "pacing", label: "Pacing", value: "", enabled: true },
        { id: "color", label: "Colour", value: "", enabled: true },
      ],
      not_measured: [],
      analyzed_at: "2026-01-01T00:00:00.000Z",
    };
    const fast = planVideo(brief(), analyses, ref);
    const normal = planVideo(brief(), analyses, undefined);
    expect(fast.storyboard.length).toBeGreaterThan(normal.storyboard.length);
    expect(fast.look).toBe("noir");
    expect(fast.reference_used.length).toBe(2);
    const off = planVideo(brief({ reference_disabled: ["pacing", "color"] }), analyses, ref);
    expect(off.reference_used).toEqual([]);
    expect(off.look).toBe(normal.look);
  });
});

describe("compilePlan", () => {
  it("puts words on footage in readable colours and keeps lines over the next quick cuts", () => {
    const b = brief();
    const plan = planVideo(b, [video("a", 6), video("b", 6), music], undefined);
    const palette = paletteFor({ "brand.ink": { type: "color", value: "#ffffff" }, "brand.paper": { type: "color", value: "#111111" }, "brand.primary": { type: "color", value: "#8b7bff" } });
    expect(palette).toEqual({ text: "brand.ink", background: "brand.paper", accent: "brand.primary" });
    const input = compilePlan(b, plan, palette);
    expect(input.scenes).toHaveLength(plan.storyboard.length);
    expect(input.auto_sfx).toBe(false);
    const texts = input.scenes.flatMap((s) => s.layers.filter((l) => l.type === "text" && l.role !== "cta"));
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(t.color).toBe("brand.ink");
    expect(input.scenes.every((s) => s.media?.asset_id)).toBe(true);
    expect(input.scenes.some((s) => s.layers.some((l) => typeof l.until === "number"))).toBe(true);
  });
});
