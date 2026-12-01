import { createHash } from "node:crypto";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { ProjectStore } from "../src/store.ts";
import { bindReelAssetPlan } from "../src/reel-asset-plan.ts";
import { assertProductionMediaSource } from "../src/reference-assets.ts";
import type { ReelSpec } from "../src/studio-reel.ts";
const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    if (path.dirname(dir) !== path.resolve(os.tmpdir()) || !path.basename(dir).startsWith("ls-reel-plan-")) throw new Error("Unexpected fixture path");
    await rm(dir, { recursive: true, force: true });
  }
});
async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-reel-plan-")); dirs.push(dir);
  const example = new URL("../../../examples/launch-kit/", import.meta.url);
  const project = JSON.parse(await readFile(new URL("project.json", example), "utf8"));
  const store = await ProjectStore.create(dir, project);
  await cp(new URL("assets/", example), path.join(dir, "assets"), { recursive: true });
  const asset = project.assets["logo-mark"];
  // Fixture assets are verified independently before being used in the plan.
  expect(createHash("sha256").update(await readFile(path.join(dir, asset.path))).digest("hex")).toBe(asset.sha256);
  await mkdir(path.join(dir, "creative"), { recursive: true });
  const plan = { format: "layerstage.beat-asset-plan", version: 1, source_project: { project_id: project.project_id }, sources: [{ asset_id: "logo-mark", sha256: asset.sha256, kind: "image" }], decisions: [{ beat_id: "reveal", binding: { asset_id: "logo-mark", focus: [20, 10, 60, 80], protected: true } }] };
  const save = () => writeFile(path.join(dir, "creative/asset-plan.json"), JSON.stringify(plan));
  await save();
  const spec: ReelSpec = { title: "Proof", narration: { text: "A clear reveal." }, segments: [{ id: "reveal", template: "photo-focus", title: "A clear reveal" }] };
  return { store, plan, spec, save };
}
it("applies a matching saved image/focus and leaves explicit choices and the project unchanged", async () => {
  const { store, spec } = await fixture();
  const before = await readFile(path.join(store.dir, "project.json"), "utf8");
  expect((await bindReelAssetPlan(store, spec)).segments[0]!.images).toEqual([{ asset_id: "logo-mark", focus: [20, 10, 60, 80] }]);
  const explicit = { ...spec, segments: [{ ...spec.segments[0]!, images: [] }] };
  expect(await bindReelAssetPlan(store, explicit)).toBe(explicit);
  expect(await readFile(path.join(store.dir, "project.json"), "utf8")).toBe(before);
});
it("rejects a stale plan and altered source bytes before using the planned image", async () => {
  const { store, plan, spec, save } = await fixture();
  plan.sources[0]!.sha256 = "0".repeat(64); await save();
  await expect(bindReelAssetPlan(store, spec)).rejects.toThrow(/changed or is missing/);
  plan.sources[0]!.sha256 = store.project.assets["logo-mark"]!.sha256; await save();
  await writeFile(path.join(store.dir, store.project.assets["logo-mark"]!.path), "altered");
  await expect(bindReelAssetPlan(store, spec)).rejects.toThrow(/recorded content/);
});
it("rejects reference-only source aliases and unresolved protected choices", async () => {
  const { store, spec, plan, save } = await fixture();
  const dir = path.join(store.dir, "creative/productions/reference"); await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "bindings.json"), JSON.stringify({ scenes: [], sources: [{ asset_id: "logo-mark", usage: "reference-only" }] }));
  await expect(bindReelAssetPlan(store, spec)).rejects.toThrow(/reference-only/);
  const alias = path.join(store.dir, "renamed-reference.png");
  await cp(path.join(store.dir, store.project.assets["logo-mark"]!.path), alias);
  await expect(assertProductionMediaSource(store, alias)).rejects.toThrow(/Reference-only/);
  (plan.decisions as unknown[]) = [{ beat_id: "reveal", protected_choice: { asset_id: "missing" } }]; await save();
  await expect(bindReelAssetPlan(store, spec)).rejects.toThrow(/unresolved protected/);
});
