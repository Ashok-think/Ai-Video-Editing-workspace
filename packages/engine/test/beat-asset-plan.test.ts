import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { TICKS_PER_SECOND } from "@layerstage/core";
import { planBeatAssets, type BeatAssetCandidate, type BeatAssetRequest } from "../src/beat-asset-plan.ts";
import { STUDIO_TEMPLATE_IDS, STUDIO_TEMPLATES, type CueInput } from "../src/studio-templates.ts";

const candidate = (asset_id: string, over: Partial<BeatAssetCandidate> = {}): BeatAssetCandidate => ({ asset_id, asset: { kind: "image", width: 1920, height: 1080, license: { name: "CC0-1.0" } }, ...over });
const beat = (over: Partial<BeatAssetRequest> = {}): BeatAssetRequest => ({ beat_id: "detail", purpose: "proof", role: "detail", terms: ["red rover"], duration: 2, target_aspect: 9 / 16, ...over });

describe("Studio beat asset planning", () => {
  it("uses declared roles, purpose and literal metadata instead of pretending to see the media", () => {
    const candidates = [
      candidate("tall-irrelevant", { asset: { kind: "image", width: 1080, height: 1920, license: { name: "Original work owned by the person" } }, metadata: { tags: ["ocean"] } }),
      candidate("rover", { metadata: { roles: ["detail"], purposes: ["proof"], tags: ["red rover"], focus: [20, 10, 40, 60] } }),
    ];
    const result = planBeatAssets([beat()], candidates)[0]!;
    expect(result.binding).toEqual({ asset_id: "rover", purpose: "proof", role: "detail", focus: [20, 10, 40, 60], protected: false });
    expect(result.ranked[0]!.reasons).toContain("Literal metadata matches: red, rover.");
    expect(result.ranked[1]!.reasons).toContain("No requested terms matched the supplied metadata.");
    expect(planBeatAssets([beat()], [...candidates].reverse())).toEqual([result]);
  });

  it("preserves a protected choice, source interval and focus even when another candidate ranks higher", () => {
    const choice = { asset_id: "chosen", source_interval: [4, 6] as [number, number], focus: [61, 22, 25, 50] as [number, number, number, number], protected: true };
    const candidates = [
      candidate("perfect", { metadata: { roles: ["detail"], purposes: ["proof"], tags: ["red rover"] } }),
      candidate("chosen", { asset: { kind: "video", duration: 10 * TICKS_PER_SECOND, license: { name: "User-owned source" } } }),
    ];
    const snapshot = structuredClone({ candidates, choice });
    const result = planBeatAssets([beat({ choice })], candidates)[0]!;
    expect(result.ranked[0]!.asset_id).toBe("perfect");
    expect(result.binding).toMatchObject({ asset_id: "chosen", source_interval: [4, 6], focus: [61, 22, 25, 50], protected: true });
    expect(result.protected_choice).toEqual(choice);
    expect(result.issues).toEqual([]);
    expect({ candidates, choice }).toEqual(snapshot);
    result.binding!.focus![0] = 0;
    expect(choice.focus[0]).toBe(61);
  });

  it("reports missing or invalid protected media without silently substituting an alternative", () => {
    const candidates = [candidate("good"), candidate("short", { asset: { kind: "video", duration: TICKS_PER_SECOND, license: { name: "CC0-1.0" } } })];
    for (const choice of [{ asset_id: "missing" }, { asset_id: "short" }, { asset_id: "good", focus: [80, 20, 50, 40] as [number, number, number, number] }]) {
      const result = planBeatAssets([beat({ choice })], candidates)[0]!;
      expect(result.binding).toBeUndefined();
      expect(result.protected_choice).toEqual(choice);
      expect(result.issues[0]!.kind).toMatch(/^protected_asset_/);
    }
  });

  it("rejects unknown rights, nonvisual media and unmeasured or insufficient video, then bounds a usable interval", () => {
    const candidates = [
      candidate("unknown", { asset: { kind: "image", license: { name: "unknown (user archive)" } } }),
      candidate("sound", { asset: { kind: "audio", license: { name: "CC0-1.0" } } }),
      candidate("unmeasured", { asset: { kind: "video", license: { name: "CC0-1.0" } } }),
      candidate("short", { asset: { kind: "video", duration: TICKS_PER_SECOND, license: { name: "CC0-1.0" } } }),
      candidate("usable", { asset: { kind: "video", duration: 8 * TICKS_PER_SECOND, license: { name: "CC0-1.0" } }, metadata: { source_interval: [3, 6] } }),
    ];
    const result = planBeatAssets([beat()], candidates)[0]!;
    expect(result.binding).toMatchObject({ asset_id: "usable", source_interval: [3, 6] });
    expect(result.ranked.filter((c) => c.eligible).map((c) => c.asset_id)).toEqual(["usable"]);
    expect(planBeatAssets([beat()], candidates.slice(0, 4))[0]!.issues[0]!.kind).toBe("no_usable_asset");
    const automatic = planBeatAssets([beat()], [candidate("auto", { asset: { kind: "video", duration: 8 * TICKS_PER_SECOND, license: { name: "CC0-1.0" } } })])[0]!;
    expect(automatic.binding!.source_interval).toEqual([0, 2]);
  });

  it("uses stable ties and discourages needless source repetition while keeping choices protected", () => {
    const candidates = [candidate("b"), candidate("a")];
    const results = planBeatAssets([beat({ beat_id: "one" }), beat({ beat_id: "two" }), beat({ beat_id: "three", choice: { asset_id: "a" } })], candidates);
    expect(results.map((r) => r.binding?.asset_id)).toEqual(["a", "b", "a"]);
    expect(results[1]!.ranked.find((r) => r.asset_id === "a")!.reasons).toContain("Already used in 1 earlier beat.");
    expect(() => planBeatAssets([beat()], [candidate("a"), candidate("a")])).toThrow(/unique/);
  });

  it("publishes purpose, asset and crop guidance for all existing templates and pre-enters late-spoken whip subjects", () => {
    expect(STUDIO_TEMPLATE_IDS).toHaveLength(17);
    for (const id of STUDIO_TEMPLATE_IDS) {
      const t = STUDIO_TEMPLATES[id];
      expect(t.visual.purposes.length).toBeGreaterThan(0);
      expect(t.visual.crop_guidance.length).toBeGreaterThan(20);
      expect(t.visual.first_frame.length).toBeGreaterThan(20);
      if (t.visual.requires_asset_for.includes("proof")) expect(t.images.max).toBeGreaterThan(0);
    }
    const input: CueInput = { duration: 4, emphasis: [0.3, 2.7], spans: { title: [0, 0.4], number: [2.8, 2.9], body: [3, 3.6], items: [] }, words: [{ text: "Opening", start: 0, end: 0.4 }, { text: "Next", start: 1, end: 1.2 }], beats: [], downbeats: [], slots: { title: "Opening", number: "3", body: "Useful tools" } };
    const cues = STUDIO_TEMPLATES["hook-title"].cues(input);
    expect(cues.numberIn as number).toBeLessThan((cues.whip as number) - 0.15);
    const withoutNumber = STUDIO_TEMPLATES["hook-title"].cues({ ...input, slots: { title: "Opening", body: "Useful tools" } });
    expect(withoutNumber.bodyIn as number).toBeLessThan((withoutNumber.whip as number) - 0.15);
  });

  it("runs the real montage and photo scripts with director-selected cuts and independent source focus", () => {
    const imageStyles: { objectPosition?: string; transformOrigin?: string }[] = [];
    const sets: number[] = [];
    const node = () => ({ style: {}, setAttribute() {} });
    const D = {
      layer: node, badge: () => 350, text: (_slot: string, value: string) => value,
      emphasisIn: () => [], kt: () => ({ h: 120, words: [] }), cue: (_name: string, fallback: number) => fallback,
      img: (_parent: unknown, _src: string, style: { objectPosition?: string; transformOrigin?: string }) => { imageStyles.push(style); return node(); },
      accent: () => "#ccff33", ZONE: { bottom: 1530 },
    };
    const LSM = { h: node, alpha: () => "#ccff33", beatPulse() {}, maskReveal() {}, images: {} };
    const tl = { to() {}, keys() {}, set(_target: unknown, t: number) { sets.push(t); } };
    const S = { slots: { title: "See the subject" }, images: [{ src: "left.png", focus: [0, 0, 40, 80] }, { src: "right.png", focus: [60, 20, 20, 60] }], duration: 3, beats: [0.5, 1, 1.5, 2, 2.5], cuts: [{ t: 0, kind: "establish" }, { t: 0.8, kind: "insert" }, { t: 1.7, kind: "cut-in" }] };
    for (const id of ["beat-timeline", "photo-focus"]) {
      imageStyles.length = 0;
      sets.length = 0;
      const window = { STUDIO_KIT: D, STUDIO_TEMPLATES: {} as Record<string, (...args: unknown[]) => void> };
      runInNewContext(readFileSync(new URL(`../motion-kit/templates/${id}.js`, import.meta.url), "utf8"), { window, LSM });
      window.STUDIO_TEMPLATES[id]!(tl, node(), S);
      expect(imageStyles.map((style) => style.objectPosition)).toEqual(["20% 40%", "70% 50%"]);
      if (id === "beat-timeline") expect([...new Set(sets)]).toEqual([0.8, 1.7]);
      else expect(imageStyles.map((style) => style.transformOrigin)).toEqual(["20% 40%", "70% 50%"]);
    }
  });
});
