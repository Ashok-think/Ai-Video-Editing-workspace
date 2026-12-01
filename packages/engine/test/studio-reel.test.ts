import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { SoundAsset } from "@layerstage/edits";
import { STUDIO_TEMPLATES, STUDIO_TEMPLATE_IDS, studioTemplateCatalog, type CueInput } from "../src/studio-templates.ts";
import { STUDIO_TEMPLATES_DIR, checkReelSpec, envelopeBars, eventSound, findPhrase, hudBrand, planReel, prepareWords, punctuateWords, reelTokens, resolveLook, sceneHtml, type ReelContext, type ReelSpec, type ReelWord } from "../src/studio-reel.ts";

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Words spoken at a steady pace, with a breath after commas and full stops. */
function speak(text: string, start = 0.2): ReelWord[] {
  const out: ReelWord[] = [];
  let t = start;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    out.push({ text: w, start: r3(t), end: r3(t + 0.28) });
    t += 0.33 + (/[.!?]$/.test(w) ? 0.35 : /,$/.test(w) ? 0.15 : 0);
  }
  return out;
}
const SCRIPT = "Editing used to take hours. These three tools make it minutes. One, auto captions on every word. Two, edit video by editing the text. Three, cuts that land on the beat. Now you just direct.";
const WORDS = speak(SCRIPT);
const NARRATION = r3(WORDS.at(-1)!.end + 0.3);
const beats = Array.from({ length: 60 }, (_, i) => i * 0.5);
const MUSIC = { bpm: 120, beats, downbeats: beats.filter((_, i) => i % 4 === 0), stinger: r3(WORDS.at(-1)!.end + 0.5) };
const sound = (id: string, category: SoundAsset["category"], impact: number, seconds = 1): SoundAsset => ({ id, file: `${id}.wav`, label: id, category, seconds, impact, source: "bundled", provenance: { origin: "test", license: "CC0-1.0" }, usable: true });
const LIBRARY = [sound("whoosh-a", "whoosh", 0.4), sound("whoosh-b", "whoosh", 0.35), sound("hit-a", "hit", 0.02), sound("click-a", "click", 0.01), sound("glitch-a", "glitch", 0.05), sound("pop-a", "pop", 0.01), sound("shutter-a", "shutter", 0.03)];

function spec(over: Partial<ReelSpec> = {}): ReelSpec {
  return {
    title: "3 AI tools that save your edit",
    narration: { text: SCRIPT },
    music: { mood: "upbeat" },
    captions: { style: "pop" },
    sfx: { density: "mid" },
    segments: [
      { id: "hook", template: "hook-title", title: "Editing used to take hours.", number: 3, body: "Tools make it minutes.", emphasis: ["hours", "minutes"] },
      { id: "captions", template: "device-captions", at: "One, auto captions", number: 1, title: "Auto captions", emphasis: ["every"] },
      { id: "text", template: "transcript-edit", at: "Two, edit video", number: 2, title: "Edit by text", emphasis: ["editing", "text"] },
      { id: "beats", template: "beat-timeline", at: "Three, cuts", number: 3, title: "On the beat.", emphasis: ["land", "beat"] },
      { id: "cta", template: "cta-lockup", at: "Now you just direct", body: "Now you just direct.", title: "LayerStage", emphasis: ["direct"] },
    ],
    ...over,
  };
}
const ctx = (over: Partial<ReelContext> = {}): ReelContext => ({ words: WORDS, timing: "measured", narration_seconds: NARRATION, music: MUSIC, library: LIBRARY, ...over });
const wordAt = (text: string) => WORDS.find((w) => w.text.replace(/[,.]$/, "") === text)!;

describe("studio templates", () => {
  it("registers every template with a script, valid slots, timing and sounds whose cues it produces", async () => {
    expect(STUDIO_TEMPLATE_IDS.length).toBe(17);
    const files = await readdir(STUDIO_TEMPLATES_DIR);
    for (const id of STUDIO_TEMPLATE_IDS) {
      const t = STUDIO_TEMPLATES[id];
      expect(files).toContain(`${id}.js`);
      expect(await readFile(path.join(STUDIO_TEMPLATES_DIR, `${id}.js`), "utf8")).toContain(`window.STUDIO_TEMPLATES["${id}"] = function (tl, stage, S)`);
      expect(t.min_seconds).toBeGreaterThan(0);
      expect(t.max_seconds).toBeGreaterThan(t.min_seconds);
      expect(t.slots.some((s) => s.required)).toBe(true);
      const input: CueInput = {
        duration: 2.5,
        emphasis: [0.6, 1.4],
        spans: { title: [0.1, 0.9], body: [1.2, 2.0], number: [1.1, 1.2], stat: [1.0, 1.3], items: [[0.8, 1.0], [1.5, 1.7]] },
        words: speak("one two three four five six", 0.1).map((w) => ({ ...w })),
        beats: [0.5, 1, 1.5, 2],
        downbeats: [1],
        stinger: 1.8,
        slots: { title: "A title", body: "A body", items: ["a", "b"], number: "3", quote: "q", emphasis: ["two", "five"] },
      };
      const cues = t.cues(input);
      for (const v of Object.values(cues)) for (const x of [v].flat()) expect(Number.isFinite(x) && x >= -0.5 && x <= 2.5).toBe(true);
      for (const s of t.sounds) if (s.cue !== "lockupFx" && s.cue !== "hit") expect(Object.keys(cues)).toContain(s.cue);
    }
    expect(studioTemplateCatalog().every((t) => !("cues" in t))).toBe(true);
  });

  it("keeps the scene scripts deterministic and free of CSS animation", async () => {
    for (const f of await readdir(STUDIO_TEMPLATES_DIR)) {
      const src = await readFile(path.join(STUDIO_TEMPLATES_DIR, f), "utf8");
      expect(src, f).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|requestAnimationFrame|setTimeout|setInterval|https?:\/\//);
      if (f.endsWith(".css")) expect(src.replace(/transition: none|animation: none/g, "")).not.toMatch(/@keyframes|\b(transition|animation)\s*:/);
      if (f.endsWith(".css")) for (const m of src.matchAll(/(\d+)px var\(--lsm-font/g)) expect(Number(m[1]), `${f}: text under 34 px`).toBeGreaterThanOrEqual(34);
    }
  });

  it("anchors original editorial detail and diagram highlights to supplied speech spans", () => {
    const input: CueInput = { duration: 6, emphasis: [2.1], spans: { title: [0.1, 1], items: [[1.2, 1.8], [2.8, 3.4], [4.3, 5.1]] }, words: [], beats: [], downbeats: [], slots: { title: "A real process", items: ["Input", "Transform", "Output"] } };
    expect(STUDIO_TEMPLATES["editorial-frame"].cues(input)).toEqual({ detail: 2.1 });
    expect(STUDIO_TEMPLATES["diagram-flow"].cues(input)).toEqual({ items: [1.15, 2.75, 4.25] });
    expect(STUDIO_TEMPLATES["editorial-frame"].visual.requires_asset_for).toContain("proof");
    expect(STUDIO_TEMPLATES["editorial-frame"].images.max).toBe(1);
    expect(STUDIO_TEMPLATES["diagram-flow"].images.max).toBe(0);
  });
});

describe("studio reel spec", () => {
  it("keeps legacy texture defaults and bounds an explicit clean look", () => {
    expect(resolveLook().palette.grain).toBe(0.035);
    expect(resolveLook({ grain: 0 }).palette.grain).toBe(0);
    expect(resolveLook().palette.grain).toBe(0.035);
    expect(checkReelSpec(spec({ look: { grain: 0.08 } })).ok).toBe(true);
    for (const grain of [-0.001, 0.081, NaN, Infinity]) {
      expect(checkReelSpec(spec({ look: { grain } })).ok).toBe(false);
      expect(() => resolveLook({ grain })).toThrow(/grain/);
    }
  });

  it("preserves overview framing and carries an explicit detail choice into editable scene defaults", () => {
    const old = spec({ segments: [{ id: "proof", template: "editorial-frame", title: "Real source" }] });
    expect(planReel(old, ctx()).scenes[0]!.framing).toBe("overview");
    const detail = spec({ look: { grain: 0 }, segments: [{ ...old.segments[0]!, framing: "detail" }] });
    expect(checkReelSpec(detail).ok).toBe(true);
    const scene = planReel(detail, ctx()).scenes[0]!;
    expect(scene.framing).toBe("detail");
    expect(scene.look.palette.grain).toBe(0);
    expect(sceneHtml(scene)).toContain('"grain":0,"framing":"detail"');
    for (const framing of ["crop", ["detail"], true]) expect(checkReelSpec({ ...detail, segments: [{ ...detail.segments[0], framing }] }).ok).toBe(false);
    expect(checkReelSpec({ ...detail, segments: [{ id: "wrong", template: "hook-title", title: "T", framing: "detail" }] }).ok).toBe(false);
  });

  it("reports unknown templates, missing slots, duplicate ids and pictures without a licence", () => {
    const bad = checkReelSpec({
      title: "x",
      narration: { text: "Hello there." },
      segments: [
        { id: "a", template: "nope" },
        { id: "a", template: "stat-counter" },
        { id: "c", template: "photo-focus", title: "T", images: [{ file: "C:/x.jpg" }] },
      ],
    });
    expect(bad.ok).toBe(false);
    const text = bad.problems.map((p) => p.message).join("\n");
    expect(text).toMatch(/unknown template "nope"/);
    expect(text).toMatch(/used twice/);
    expect(text).toMatch(/needs stat/);
    expect(text).toMatch(/needs its licence/);
    expect(checkReelSpec(spec()).ok).toBe(true);
    expect(checkReelSpec({ ...spec(), narration: { text: "a", file: "b" } }).ok).toBe(false);
  });
});

describe("planReel", () => {
  it("cuts each segment one frame before its phrase and ends at the narration plus 1.2 s", () => {
    const plan = planReel(spec(), ctx());
    const q = (t: number) => Math.round(t * 30) / 30;
    expect(plan.duration).toBe(q(NARRATION + 1.2));
    expect(plan.segments[0]!.start).toBe(0);
    expect(plan.segments[1]!.start).toBe(q(wordAt("One").start - 1 / 30));
    expect(plan.segments[2]!.start).toBe(q(wordAt("Two").start - 1 / 30));
    expect(plan.segments[4]!.start).toBe(q(wordAt("Now").start - 1 / 30));
    expect(plan.segments.at(-1)!.end).toBe(plan.duration);
    for (const [i, s] of plan.segments.entries()) if (i) expect(s.start).toBe(plan.segments[i - 1]!.end);
    expect(plan.problems.filter((p) => p.severity === "error")).toEqual([]);
  });

  it("splits by sentences when there is no 'at', and reports phrases that are not said", () => {
    const plan = planReel(spec({ segments: spec().segments.map(({ at: _at, ...s }, i) => (i === 2 ? { ...s, at: "words nobody says" } : s)) }), ctx());
    expect(plan.problems.some((p) => p.kind === "unmatched_at" && p.segment === "text")).toBe(true);
    const starts = plan.segments.map((s) => s.start);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    // Every segment after the first starts one frame before the first word of a sentence.
    const sentenceStarts = WORDS.filter((_, k) => k === 0 || /[.!?]$/.test(WORDS[k - 1]!.text)).map((w) => Math.round((w.start - 1 / 30) * 30) / 30);
    for (const s of starts.slice(1)) expect(sentenceStarts).toContain(s);
  });

  it("captions only the segments that do not show the words, and never without measured timing", () => {
    const plan = planReel(spec(), ctx());
    expect(plan.segments.find((s) => s.id === "hook")!.captions).toBe(false);
    expect(plan.segments.find((s) => s.id === "cta")!.captions).toBe(false);
    expect(plan.segments.find((s) => s.id === "captions")!.captions).toBe(false);
    expect(plan.captions.length).toBeGreaterThan(3);
    const text = plan.segments.find((s) => s.id === "text")!;
    for (const c of plan.captions) {
      expect(c.box[1]).toBeGreaterThanOrEqual(82);
      expect(c.start + c.duration).toBeLessThanOrEqual(plan.duration + 1e-9);
    }
    expect(plan.captions.some((c) => c.start >= text.start && c.start < text.end)).toBe(true);
    const none = planReel(spec(), ctx({ words: [] }));
    expect(none.captions).toEqual([]);
    expect(none.problems.some((p) => p.kind === "no_timing")).toBe(true);
    expect(none.notes.join(" ")).toMatch(/without captions/);
  });

  it("keeps a readable clause together in native captions without changing its word timing", () => {
    const words = speak("One seriously powerful workflow.");
    const plan = planReel(spec({
      narration: { text: "One seriously powerful workflow." },
      duration: 4,
      segments: [{ id: "workflow", template: "voice-wave", title: "Workflow" }],
    }), ctx({ words, narration_seconds: words.at(-1)!.end }));
    expect(plan.captions.map((c) => c.text)).toEqual(["One seriously powerful workflow"]);
    expect(plan.captions[0]!.start).toBeCloseTo(words[0]!.start, 2);
    expect(plan.captions[0]!.duration).toBeGreaterThanOrEqual(1.8);
    expect(plan.captions[0]!.start + plan.captions[0]!.duration).toBeLessThanOrEqual(4);
    expect(plan.scenes[0]!.words.map(({ start, end }) => ({ start, end }))).toEqual(words.map(({ start, end }) => ({ start, end })));
  });

  it("defaults omitted captions to pop, while explicit false keeps them off", () => {
    const input = spec();
    delete input.captions;
    const defaulted = planReel(input, ctx());
    const explicit = planReel(spec({ captions: { style: "pop" } }), ctx());
    expect(defaulted.captions).toEqual(explicit.captions);
    expect(defaulted.captions.length).toBeGreaterThan(0);
    const disabled = planReel(spec({ captions: false }), ctx());
    expect(disabled.captions).toEqual([]);
    expect(disabled.segments.every((s) => !s.captions)).toBe(true);
  });

  it("keeps a sentence-final native onset tail from creating an orphan caption, across a picture cut", () => {
    const tokens = "LayerStage turns a clear idea into an editable video.".split(" ");
    const starts = [0.1, 0.79, 1.13, 1.195, 1.53, 1.925, 2.24, 2.395, 2.835, 4.1];
    const words = tokens.map((text, i) => ({ text, start: starts[i]!, end: starts[i + 1]! }));
    const input = spec({ duration: 5, narration: { text: tokens.join(" ") }, segments: [
      { id: "opening", template: "voice-wave", title: "Your idea" },
      { id: "reveal", template: "voice-wave", title: "Editable video", at: "into an editable video" },
    ] });
    const plan = planReel(input, ctx({ words, narration_seconds: 4.1 }));
    expect(plan.captions.map((c) => c.text)).toEqual(["LayerStage turns a clear idea", "Into an editable video"]);
    expect(plan.captions.some((c) => c.start < plan.segments[1]!.start && c.start + c.duration > plan.segments[1]!.start)).toBe(true);
    expect(plan.captions.every((c) => c.text.split(" ").length > 1)).toBe(true);
  });

  it("anchors every sound to what happens on screen and lands its hit on it", () => {
    const plan = planReel(spec(), ctx());
    const sc = plan.scenes.find((s) => s.id === "text")!;
    expect(sc.cues.select).toBeCloseTo(wordAt("editing").start - sc.start - 0.35, 2);
    expect(sc.cues.cut).toBeCloseTo(wordAt("text").start - sc.start - 0.05, 2);
    const ev = plan.sound.events;
    for (const s of plan.segments.slice(1)) expect(ev.some((e) => e.kind === "whoosh" && Math.abs(e.t - s.start) < 1e-6)).toBe(true);
    expect(ev.some((e) => e.kind === "glitch" && Math.abs(e.t - (sc.start + (sc.cues.cut as number))) < 0.002)).toBe(true);
    expect(ev.some((e) => e.kind === "hit" && Math.abs(e.t - wordAt("direct").start) < 0.002)).toBe(true);
    for (const p of plan.sound.plan!.placements) expect(p.start + p.impact).toBeCloseTo(p.anchor_t, 3);
    expect(planReel(spec({ sfx: false }), ctx()).sound.events).toEqual([]);
  });

  it("gives each scene frame-exact camera cuts from the subshot plan, its beats and its words", () => {
    const plan = planReel(spec(), ctx());
    expect(plan.subshots.subshots.length).toBeGreaterThanOrEqual(plan.segments.length);
    for (const sc of plan.scenes) {
      expect(sc.cuts[0]!.t).toBe(0);
      for (const c of sc.cuts) expect(Math.abs(c.t * 30 - Math.round(c.t * 30))).toBeLessThan(1e-6);
      for (const b of sc.beats) expect(b >= 0 && b < sc.duration).toBe(true);
      for (const w of sc.words) expect(w.start).toBeGreaterThanOrEqual(-0.05);
    }
    const hook = plan.scenes[0]!;
    expect(hook.cues.punchA).toBeCloseTo(wordAt("hours").start, 2);
    expect(hook.hud).toEqual({ brand: "3 AI TOOLS", index: "" });
    expect(plan.scenes[1]!.hud.index).toBe("01 / 03");
  });

  it("follows a running Pro job's size and length and refuses a different duration", () => {
    const target = { width: 1080, height: 1920, fps: 30, duration_seconds: 20 };
    expect(planReel(spec(), ctx({ target })).duration).toBe(20);
    expect(planReel(spec({ duration: 18 }), ctx({ target })).problems.some((p) => p.kind === "target" && p.severity === "error")).toBe(true);
    expect(planReel(spec({ duration: 5 }), ctx()).problems.some((p) => p.kind === "narration_too_long")).toBe(true);
  });

  it("is deterministic", () => {
    expect(JSON.stringify(planReel(spec(), ctx()))).toBe(JSON.stringify(planReel(spec(), ctx())));
  });
});

describe("studio reel helpers", () => {
  it("matches spoken phrases, joins split tokens and restores punctuation", () => {
    expect(reelTokens("Seven, B-roll at 40%")).toEqual(["7", "b", "roll", "at", "40", "percent"]);
    const words = prepareWords([{ text: "Six,", start: 0, end: 0.2 }, { text: "b", start: 0.3, end: 0.35 }, { text: "-roll", start: 0.35, end: 0.6 }, { text: "finds", start: 0.7, end: 0.9 }]);
    expect(words.map((w) => w.text)).toEqual(["Six,", "b-roll", "finds"]);
    expect(findPhrase(words, "6, B-roll")).toEqual([0, 1]);
    expect(findPhrase(words, "nothing here")).toBeUndefined();
    expect(findPhrase([{ text: "re", start: 0, end: 0.1 }, { text: "motion", start: 0.12, end: 0.4 }], "Remotion")).toEqual([0, 1]);
    expect(findPhrase([{ text: "re", start: 0, end: 0.1 }, { text: "motion", start: 1, end: 1.4 }], "Remotion")).toBeUndefined();
    expect(punctuateWords([{ text: "Ship", start: 0, end: 1 }, { text: "it", start: 1, end: 2 }, { text: "then", start: 2, end: 3 }], "Ship it, then.").map((w) => w.text)).toEqual(["Ship", "it,", "then."]);
    expect(hudBrand("7 AI tools that transform video editing")).toBe("7 AI TOOLS");
    expect(hudBrand("3 habits of editors who finish fast")).toBe("3 HABITS");
  });

  it("keeps only short event sounds and scales an envelope to bars", () => {
    expect(eventSound(sound("long-hit", "hit", 9.3, 12.6))).toBe(false);
    expect(eventSound(sound("short-hit", "hit", 0.3, 2.4))).toBe(true);
    expect(eventSound({ ...sound("bed", "music", 1, 20) })).toBe(false);
    const bars = envelopeBars({ rate: 10, values: Array.from({ length: 40 }, (_, i) => i % 7) }, 0, 4, 12);
    expect(bars).toHaveLength(12);
    expect(Math.max(...bars)).toBe(1);
    expect(Math.min(...bars)).toBeGreaterThanOrEqual(0.06);
  });

  it("writes scene pages whose data cannot close the script element", () => {
    const plan = planReel(spec({ segments: [{ id: "q", template: "quote", quote: "Edit </script><b>loud</b>" }] }), ctx());
    const html = sceneHtml(plan.scenes[0]!);
    expect(html).not.toContain("</script><b>");
    expect(html).toContain('<script src="quote.js"></script>');
    expect(html.indexOf("studio.js")).toBeLessThan(html.indexOf("quote.js"));
  });
});
