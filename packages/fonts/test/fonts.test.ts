import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FONT_CATEGORIES, FONT_LIBRARY, findLibraryFont, libraryAssetId } from "../src/index.ts";

const root = path.resolve(import.meta.dirname, "..");

describe("font library", () => {
  it("ships every listed font with its licence", () => {
    expect(FONT_LIBRARY.length).toBeGreaterThanOrEqual(40);
    for (const f of FONT_LIBRARY) {
      expect(statSync(path.join(root, f.file)).size, f.id).toBe(f.bytes);
      expect(readFileSync(path.join(root, f.file)).subarray(0, 4).toString("hex"), f.id).toBe("00010000");
      const license = readFileSync(path.join(root, f.license_file), "utf8");
      expect(license, f.id).toMatch(f.license === "OFL-1.1" ? /SIL OPEN FONT LICENSE/i : /Apache License/);
      expect(FONT_CATEGORIES.some((c) => c.id === f.category), f.id).toBe(true);
      // Asset ids must be valid project ids.
      expect(libraryAssetId(f)).toMatch(/^[a-z][a-z0-9_-]{0,63}$/);
    }
    expect(new Set(FONT_LIBRARY.map((f) => f.id)).size).toBe(FONT_LIBRARY.length);
    expect(existsSync(path.join(root, "files"))).toBe(true);
  });

  it("finds fonts by id, name or family", () => {
    expect(findLibraryFont("bebas-neue")?.family).toBe("Bebas Neue");
    expect(findLibraryFont("Montserrat ExtraBold")?.id).toBe("montserrat-extrabold");
    expect(findLibraryFont("poppins")?.id).toBe("poppins-black");
    expect(findLibraryFont("font-luckiest-guy")?.id).toBe("luckiest-guy");
    expect(findLibraryFont("Comic Sans")).toBeUndefined();
  });

  it("has Hindi fonts", () => {
    expect(FONT_LIBRARY.filter((f) => f.scripts.includes("devanagari")).length).toBeGreaterThanOrEqual(5);
  });
});
