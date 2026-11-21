import path from "node:path";
import os from "node:os";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { withSoundPack } from "../src/main/sound-pack.ts";

describe("local sound packs", () => {
  it("imports audio only and removes temporary copies after use", async () => {
    const project = await mkdtemp(path.join(os.tmpdir(), "layerstage-sound-test-"));
    const archive = path.join(project, "pack.zip");
    try {
      await writeFile(archive, zipSync({ "hits/soft.wav": strToU8("audio payload"), "setup.js": strToU8("ignored") }));
      const extracted = await withSoundPack(archive, "zip", async (files) => {
        expect(files).toHaveLength(1);
        expect(path.basename(files[0]!)).toMatch(/soft\.wav$/);
        expect(await readFile(files[0]!, "utf8")).toBe("audio payload");
        return files[0]!;
      });
      await expect(readFile(extracted)).rejects.toMatchObject({ code: "ENOENT" });
    } finally { await rm(project, { recursive: true, force: true }); }
  });

  it("rejects parent paths within inserted audio filenames", async () => {
    const project = await mkdtemp(path.join(os.tmpdir(), "layerstage-sound-test-"));
    const archive = path.join(project, "pack.zip");
    try {
      await writeFile(archive, zipSync({ "../escape.wav": strToU8("audio payload") }));
      await expect(withSoundPack(archive, "zip", async () => { throw Error("Unexpected import"); })).rejects.toThrow(/Unsafe path/);
    } finally { await rm(project, { recursive: true, force: true }); }
  });
});
