import { describe, expect, it } from "vitest";
import { checkReelSpec } from "../../engine/src/studio-reel.ts";
import { ReelSpecSchema } from "../src/studio-tools.ts";

const spec = { title: "A clear story", narration: { text: "Make ideas move." }, segments: [{ id: "title", template: "hook-title", title: "Make ideas move." }] };
describe("Studio speech spec", () => {
  it("keeps clean UI grain and source framing consistent across MCP and engine validation", () => {
    const clean = { ...spec, look: { grain: 0 }, segments: [{ id: "proof", template: "editorial-frame", title: "The real product", framing: "detail" }] };
    expect(ReelSpecSchema.parse(clean)).toEqual(clean);
    expect(checkReelSpec(clean).ok).toBe(true);
    for (const grain of [-0.001, 0.081, NaN, Infinity]) {
      const input = { ...clean, look: { grain } };
      expect(ReelSpecSchema.safeParse(input).success).toBe(false);
      expect(checkReelSpec(input).ok).toBe(false);
    }
    const wrong = { ...clean, segments: [{ ...clean.segments[0], template: "hook-title" }] };
    expect(ReelSpecSchema.safeParse(wrong).success).toBe(false);
    expect(checkReelSpec(wrong).ok).toBe(false);
  });
  it("rejects empty or overflowing focal boxes at both entry points", () => {
    for (const focus of [[0, 0, 0, 20], [90, 20, 20, 30], [20, 90, 30, 20]]) {
      const input = { ...spec, segments: [{ ...spec.segments[0], images: [{ asset_id: "photo", focus }] }] };
      expect(ReelSpecSchema.safeParse(input).success).toBe(false);
      expect(checkReelSpec(input).ok).toBe(false);
    }
  });
  it("preserves old specs and accepts explicit supported language-code syntax at both entry points", () => {
    for (const language of [undefined, "en", "en-US", "hi", "de", "auto"]) {
      const input = { ...spec, ...(language ? { language } : {}) };
      expect(ReelSpecSchema.safeParse(input).success).toBe(true);
      expect(checkReelSpec(input).ok).toBe(true);
    }
  });
  it("allows installed Windows voices alongside Kokoro ids", () => {
    for (const voice of ["af_heart", "Microsoft David Desktop", "windows:Microsoft Zira Desktop"]) {
      const input = { ...spec, narration: { ...spec.narration, voice } };
      expect(ReelSpecSchema.safeParse(input).success).toBe(true);
      expect(checkReelSpec(input).ok).toBe(true);
    }
  });
  it("rejects invalid language, voice and file values before invoking speech or file processes", () => {
    for (const input of [
      { ...spec, language: "English please" }, { ...spec, language: 10 },
      { ...spec, narration: { text: "Hello", voice: 10 } },
      { ...spec, narration: { text: "Hello", voice: "name\ncommand" } },
      { ...spec, narration: { file: 42 } }, { ...spec, narration: { asset_id: "" } },
    ]) {
      expect(ReelSpecSchema.safeParse(input).success).toBe(false);
      expect(checkReelSpec(input).ok).toBe(false);
    }
  });
});
