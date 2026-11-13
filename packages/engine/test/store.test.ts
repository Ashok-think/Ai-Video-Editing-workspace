import { execFile } from "node:child_process";
import { mkdtemp, readFile, symlink, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { PathEscapeError, ProjectLoadError, ProjectStore, resolveInside } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

const run = promisify(execFile);

describe("project store", () => {
  it("saves atomically and reopens to the same project", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const result = await store.apply({
      base_revision: 0,
      ops: [{ op: "set_variable", name: "headline", variable: { type: "text", value: "Saved" } }],
    });
    expect(result.ok).toBe(true);
    const reopened = await ProjectStore.open(dir);
    expect(reopened.project.revision).toBe(1);
    expect(reopened.project.variables.headline?.value).toBe("Saved");
    expect(await reopened.verifyAssets()).toEqual([]);
    // Stable, diff-friendly formatting.
    const raw = await readFile(path.join(dir, "project.json"), "utf8");
    expect(raw.endsWith("}\n")).toBe(true);
    expect(raw).toContain('\n  "revision": 1,\n');
  });

  it("detects a stale writer as a conflict instead of overwriting", async () => {
    const dir = await tempProject();
    const app = await ProjectStore.open(dir);
    const agent = await ProjectStore.open(dir);
    const first = await agent.apply({ base_revision: 0, ops: [{ op: "set_token", name: "brand.primary", token: { type: "color", value: "#00aa55" } }] });
    expect(first.ok).toBe(true);
    // The app still believes the project is at revision 0.
    const stale = await app.apply({ base_revision: app.project.revision, ops: [{ op: "update_node", node_id: "poster-band", set: { radius: 12 } }] });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.reason).toBe("conflict");
      expect(stale.current_revision).toBe(1);
    }
    // After a conflict the store holds the latest project, so a retry works.
    expect(app.project.revision).toBe(1);
    const retry = await app.apply({ base_revision: app.project.revision, ops: [{ op: "update_node", node_id: "poster-band", set: { radius: 12 } }] });
    expect(retry.ok).toBe(true);
    expect((await ProjectStore.open(dir)).project.tokens["brand.primary"]).toEqual({ type: "color", value: "#00aa55" });
  });

  it("serialises concurrent writers from separate processes without losing edits", async () => {
    const dir = await tempProject();
    // Run tsx through node directly so this works on Windows too (no .cmd shim).
    const tsxCli = path.resolve(import.meta.dirname, "../../../node_modules/tsx/dist/cli.mjs");
    const writer = path.resolve(import.meta.dirname, "concurrent-writer.ts");
    await Promise.all(["a", "b", "c"].map((w) => run(process.execPath, [tsxCli, writer, dir, w])));
    const project = (await ProjectStore.open(dir)).project;
    expect(project.revision).toBe(30);
    expect(Object.keys(project.variables).filter((k) => k.startsWith("w")).length).toBe(30);
  }, 60000);

  it("refuses to open a corrupt project and reports why", async () => {
    const dir = await tempProject();
    await writeFile(path.join(dir, "project.json"), "{ not json");
    await expect(ProjectStore.open(dir)).rejects.toBeInstanceOf(ProjectLoadError);
  });

  it("detects asset files that were changed outside the app", async () => {
    const dir = await tempProject();
    await writeFile(path.join(dir, "assets", "logo-mark.png"), "tampered");
    const store = await ProjectStore.open(dir);
    expect((await store.verifyAssets()).map((i) => i.code)).toEqual(["asset_hash_mismatch"]);
  });

  it("confines file access to the project folder, including through symlinks", async () => {
    const dir = await tempProject();
    await expect(resolveInside(dir, "../x")).rejects.toBeInstanceOf(PathEscapeError);
    await expect(resolveInside(dir, path.resolve(os.tmpdir(), "x"))).rejects.toBeInstanceOf(PathEscapeError);
    // A directory symlink (a junction on Windows, which needs no admin rights) pointing outside the project.
    const outside = await mkdtemp(path.join(os.tmpdir(), "layerstage-outside-"));
    await writeFile(path.join(outside, "secret.txt"), "secret");
    await mkdir(path.join(dir, "assets"), { recursive: true });
    await symlink(outside, path.join(dir, "assets", "escape"), "junction");
    await expect(resolveInside(dir, "assets/escape/secret.txt")).rejects.toBeInstanceOf(PathEscapeError);
    const store = await ProjectStore.open(dir);
    await expect(store.exportPath("../../evil.png")).rejects.toThrow();
  });

  it("imports assets under content-addressed names", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const result = await store.importAsset(path.join(dir, "assets", "logo-mark.png"), { asset_id: "logo-copy", kind: "image", mime: "image/png", width: 512, height: 512 });
    expect(result.ok).toBe(true);
    const asset = store.project.assets["logo-copy"]!;
    expect(asset.path).toMatch(/^assets\/logo-copy-[0-9a-f]{12}\.png$/);
    expect(await store.verifyAssets()).toEqual([]);
  });
});
