import { describe, expect, it } from "vitest";
import { studioPosterPrompt } from "../src/renderer/src/studio-poster.ts";

describe("AI Creative Studio poster brief", () => {
  const prompt = studioPosterPrompt({ brief: "A poster for our bakery's Saturday market stall", compositionId: "poster", aspect: "4:5", assets: ["shop-photo"], referenceAssets: [] });

  it("targets the composition and format and keeps the person's words", () => {
    expect(prompt).toContain('composition "poster" (format 4:5)');
    expect(prompt).toContain("A poster for our bakery's Saturday market stall");
    expect(prompt).toContain("shop-photo");
    expect(prompt).toMatch(/poster_build with format "4:5", composition_id "poster", replace true/);
  });

  it("asks only when something the poster must state is missing, and never invents facts", () => {
    expect(prompt).toMatch(/ask the person one short question and wait/);
    expect(prompt).toMatch(/Otherwise go on and state your assumptions/);
    expect(prompt).toMatch(/Never invent facts/);
  });

  it("uses real licensed photos, reviews twice and revises circled comments with poster_revise", () => {
    expect(prompt).toMatch(/media_search/);
    expect(prompt).toMatch(/media_fetch/);
    expect(prompt).toMatch(/render_preview/);
    expect(prompt).toMatch(/poster_review/);
    expect(prompt).toMatch(/circled on this poster are revisions[^]*poster_revise/);
  });

  it("falls back to 4:5 for an unknown format and drops empty reference lines", () => {
    const p = studioPosterPrompt({ brief: "x", compositionId: "poster", aspect: "3:2", assets: [], referenceAssets: [] });
    expect(p).toContain("(format 4:5)");
    expect(p).not.toMatch(/\n\n\n/);
  });
});
