import { copyFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OFFERED_SFX, RETIRED_SOUNDS, SFX_LIBRARY } from "@layerstage/sfx";
import { ProjectStore, importMediaFile } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

describe("no duplicate media", () => {
  it("importing the same file under the same name again reuses the first asset; another name is a new asset", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const logo = path.join(dir, store.project.assets["logo-mark"]!.path);
    const copy = path.join(dir, "logo-mark.png");
    await copyFile(logo, copy);
    const before = Object.keys(store.project.assets).length;
    const again = await importMediaFile(store, copy);
    expect(again.existing).toBe(true);
    expect(again.asset_id).toBe("logo-mark");
    expect(again.result.ok).toBe(true);
    expect(Object.keys(store.project.assets)).toHaveLength(before);
    const other = path.join(dir, "Second Logo.png");
    await copyFile(logo, other);
    const renamed = await importMediaFile(store, other);
    expect([renamed.existing, renamed.asset_id]).toEqual([undefined, "second-logo"]);
  });
});

describe("retired bundled sounds", () => {
  it("are kept for old projects but never offered", () => {
    expect(RETIRED_SOUNDS).toEqual(expect.arrayContaining(["whoosh", "whoosh-fast", "swoosh-down", "glitch"]));
    expect(OFFERED_SFX.some((s) => RETIRED_SOUNDS.includes(s.id))).toBe(false);
    expect(SFX_LIBRARY.length).toBe(OFFERED_SFX.length + RETIRED_SOUNDS.length);
  });
});
