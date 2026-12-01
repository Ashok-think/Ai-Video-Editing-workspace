import { describe, expect, it } from "vitest";
import { studioPosterPrompt } from "../src/renderer/src/studio-poster.ts";

describe("poster production brief", () => {
  const prompt = studioPosterPrompt({ brief: "A poster for our bakery's Saturday market stall", compositionId: "poster", aspect: "4:5", assets: ["shop-photo"], referenceAssets: [] });

  it("keeps it a poster, targets the composition and format, and keeps the person's words", () => {
    expect(prompt).toContain('composition "poster" (format 4:5)');
    expect(prompt).toMatch(/not a video: do not start a video production/);
    expect(prompt).toContain("A poster for our bakery's Saturday market stall");
    expect(prompt).toContain("shop-photo");
    expect(prompt).toMatch(/poster_build with format "4:5", composition_id "poster", replace true, finish "flat"/);
  });

  it("asks the missing essentials first, once, without repeating what is known, and never invents facts", () => {
    expect(prompt).toMatch(/purpose, platform and size, audience, exact text/);
    expect(prompt).toMatch(/Ask only those that are missing[^]*stop and wait/);
    expect(prompt).toMatch(/Already known \(do not ask again\): size: 4:5/);
    expect(prompt).toMatch(/Never invent facts/);
    const branded = studioPosterPrompt({ brief: "x", compositionId: "poster", aspect: "4:5", assets: [], referenceAssets: ["ref-1"], knownBrand: ["brand.ink", "brand.paper", "brand.accent", "font.heading"] });
    expect(branded).toMatch(/reference: ref-1/);
    expect(branded).toMatch(/brand colours and fonts: already set/);
  });

  it("looks at the real canvas, follows a reference, reviews in bounded rounds and does not export", () => {
    expect(prompt).toMatch(/poster_inspect/);
    expect(prompt).toMatch(/never only the layer data/);
    expect(prompt).toMatch(/At most three revision rounds/);
    expect(prompt).toMatch(/Do not export/);
    expect(prompt).toMatch(/circled on this poster are revisions[^]*poster_revise/);
    const ref = studioPosterPrompt({ brief: "x", compositionId: "poster", aspect: "4:5", assets: [], referenceAssets: ["ref-1"] });
    expect(ref).toMatch(/poster_reference for ref-1/);
    expect(ref).toMatch(/never copy the reference's words, photo or logo/);
  });

  it("makes editable layers outside the Studio and falls back to 4:5 for an unknown format", () => {
    expect(studioPosterPrompt({ brief: "x", compositionId: "poster", aspect: "4:5", assets: [], referenceAssets: [], finish: "layers" })).toMatch(/finish "layers"/);
    const p = studioPosterPrompt({ brief: "x", compositionId: "poster", aspect: "3:2", assets: [], referenceAssets: [] });
    expect(p).toContain("(format 4:5)");
    expect(p).not.toMatch(/\n\n\n/);
  });
});
