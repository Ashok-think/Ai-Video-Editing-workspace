import { describe, expect, it } from "vitest";
import { POSTER_LAYOUTS } from "../src/poster-layouts.ts";
import { STUDIO_STYLES, matchStyles, stylePlaybook, stylesSummary } from "../src/style-library.ts";

describe("studio styles learned from the training folder", () => {
  it("every style is a complete recipe with its sources", () => {
    const ids = new Set<string>();
    for (const s of STUDIO_STYLES) {
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
      expect(s.learned_from.length).toBeGreaterThan(0);
      expect(s.devices.length).toBeGreaterThanOrEqual(3);
      expect(s.look.fonts.length).toBeGreaterThan(0);
      for (const c of s.look.palette) expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(s.do_not_copy.join(" ")).toMatch(/never reuse the training/);
      if (s.kind === "video") {
        expect(s.rhythm?.cuts_per_minute).toBeGreaterThan(0);
        expect(s.sound?.length).toBeGreaterThan(0);
        expect(s.motion?.length).toBeGreaterThan(0);
      } else {
        expect(POSTER_LAYOUTS.map((l) => l.id)).toContain(s.layout?.start_from);
      }
    }
    // All 9 training videos and all 14 training pictures are covered.
    const files = new Set(STUDIO_STYLES.flatMap((s) => s.learned_from));
    expect([...files].filter((f) => f.endsWith(".mp4"))).toHaveLength(9);
    expect([...files].filter((f) => f.endsWith(".jpg"))).toHaveLength(14);
  });

  it("finds a colourful motion graphics style for 'make me motion graphics'; black and white only when asked", () => {
    const found = matchStyles("Make me motion graphics for my channel", "video");
    expect(found[0]?.style.category).toBe("motion-graphics");
    expect(found.some((m) => m.style.monochrome)).toBe(false);
    expect(matchStyles("Make me black and white motion graphics", "video").some((m) => m.style.monochrome)).toBe(true);
  });

  it("every playbook carries the clean, vibrant look and no style asks for grain or blur", () => {
    for (const s of STUDIO_STYLES) {
      expect(stylePlaybook(s.id)).toContain("clean, vibrant and real");
      // "No grain, no blur" is fine; asking for grain, blur, frosted glass or haze is not.
      const asks = `${s.look.background} ${s.devices.join(" ")}`.replace(/no haze or blur( over the subject)?|\bno (frosted )?(grain|blur|haze)\b|never blurred/gi, "");
      expect(asks).not.toMatch(/\bgrain|\bblurr?(ed)?\b|frosted|haze/i);
    }
  });

  it("matches a documentary story and a poster ad to the right styles", () => {
    const story = matchStyles("A 30-second motion-graphics documentary about Elon Musk's journey from coding games to rockets, a story with history", "video").map((m) => m.style.id);
    expect(story).toContain("cinematic-history");
    expect(story).not.toContain("editorial-red-circle");
    expect(matchStyles("A poster for our cafe: sandwich offer, 20% discount", "poster")[0]?.style.id).toBe("bold-product-ad");
    expect(matchStyles("nothing relevant here", "poster")).toEqual([]);
  });

  it("writes playbooks and a summary an agent can follow", () => {
    const book = stylePlaybook("retro-pixel-collage");
    expect(book).toMatch(/## Devices to build/);
    expect(book).toMatch(/cuts a minute/);
    expect(book).toMatch(/Earshot/);
    expect(stylePlaybook("text-behind-subject")).toMatch(/Start from the "big-type" layout/);
    expect(stylePlaybook("missing")).toMatch(/No style "missing"/);
    expect(stylesSummary("poster").split("\n")).toHaveLength(STUDIO_STYLES.filter((s) => s.kind === "poster").length);
  });
});
