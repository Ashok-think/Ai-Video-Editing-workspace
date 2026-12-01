import { cp, mkdtemp, mkdir, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { McpServer } from "@modelcontextprotocol/server";
import { ProjectStore, ProJobs } from "@layerstage/engine";
import type { Project } from "@layerstage/core";
import { BeatAssetPlanInputSchema, planProjectBeatAssets, registerBeatAssetTools, type BeatAssetPlanInput } from "../src/beat-asset-tools.ts";

const example = fileURLToPath(new URL("../../../examples/launch-kit/", import.meta.url));
const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    if (path.dirname(path.resolve(dir)) !== path.resolve(os.tmpdir()) || !path.basename(dir).startsWith("ls-beat-assets-")) throw new Error("Refusing cleanup outside the owned test fixture.");
    await rm(dir, { recursive: true, force: true });
  }
});
async function fixture(alias = false) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-beat-assets-"));
  dirs.push(dir);
  const project = JSON.parse(await readFile(path.join(example, "project.json"), "utf8")) as Project;
  if (alias) project.assets["logo-alias"] = structuredClone(project.assets["logo-mark"]!);
  const store = await ProjectStore.create(dir, project);
  await cp(path.join(example, "assets"), path.join(dir, "assets"), { recursive: true });
  return store;
}
const request = (over: Partial<BeatAssetPlanInput> = {}): BeatAssetPlanInput => ({
  beats: [{ beat_id: "reveal", purpose: "reveal", role: "product", terms: ["logo"], duration: 2, target_aspect: 1 }],
  assets: [{ asset_id: "logo-mark", roles: ["product"], purposes: ["reveal"], tags: ["logo"] }, { asset_id: "motion-loop", roles: ["context"] }],
  ...over,
});

describe("Studio asset planning tool", () => {
  it("excludes unfinished-job references and same-hash aliases before any production import", async () => {
    const store = await fixture(true);
    await new ProJobs(store.dir).create({ agent: "test", assets: ["motion-loop"], target: { composition_id: "reel", new_composition: false, aspect: "9:16", width: 1080, height: 1920, fps: 30, duration_seconds: 8, category: "creative_brief", output: "general" }, brief: { prompt: "Inspect this reference", reference_assets: ["logo-mark"] } });
    const plan = await planProjectBeatAssets(store, request({ assets: [...request().assets!, { asset_id: "logo-alias", roles: ["product"] }] }));
    expect(plan.excluded_assets.map((a) => a.asset_id).sort()).toEqual(["logo-alias", "logo-mark"]);
    expect(plan.decisions[0]!.binding?.asset_id).toBe("motion-loop");
  });
  it("saves an atomic asset plan with project hashes and declared metadata without editing the project", async () => {
    const store = await fixture();
    const before = await readFile(path.join(store.dir, "project.json"), "utf8");
    const plan = await planProjectBeatAssets(store, request());
    expect(plan.decisions[0]!.binding).toMatchObject({ asset_id: "logo-mark", purpose: "reveal", role: "product" });
    expect(plan.source_project).toEqual({ project_id: store.project.project_id, revision: store.project.revision });
    expect(plan.sources.find((s) => s.asset_id === "logo-mark")!.sha256).toBe(store.project.assets["logo-mark"]!.sha256);
    expect(plan.method.name).toBe("metadata-only-v1");
    expect(plan.method.limitations.join(" ")).toContain("does not perform semantic vision");
    expect(JSON.parse(await readFile(path.join(store.dir, "creative", "asset-plan.json"), "utf8"))).toEqual(plan);
    expect(await readdir(path.join(store.dir, "creative"))).toEqual(["asset-plan.json"]);
    expect(await readFile(path.join(store.dir, "project.json"), "utf8")).toBe(before);
  });

  it("keeps saved protected media, interval and focus through replanning until the person releases the beat", async () => {
    const store = await fixture();
    const choice = { asset_id: "motion-loop", source_interval: [2, 4] as [number, number], focus: [30, 20, 40, 60] as [number, number, number, number] };
    await planProjectBeatAssets(store, request({ beats: [{ ...request().beats[0]!, choice }] }));
    const replanned = await planProjectBeatAssets(store, request({ assets: [request().assets![0]!] }));
    expect(replanned.decisions[0]!.protected_choice).toEqual({ ...choice, protected: true });
    expect(replanned.decisions[0]!.binding).toMatchObject({ ...choice, protected: true });
    const released = await planProjectBeatAssets(store, request({ replace_protected: ["reveal"] }));
    expect(released.decisions[0]!.binding?.asset_id).toBe("logo-mark");
    expect(released.decisions[0]!.binding?.protected).toBe(false);
  });

  it("excludes reference-only assets and equal-hash aliases even when protected or ranked as a perfect match", async () => {
    const store = await fixture(true);
    const production = path.join(store.dir, "creative", "productions", "reference-fixture");
    await mkdir(production, { recursive: true });
    await writeFile(path.join(production, "bindings.json"), JSON.stringify({ production_id: "reference-fixture", title: "Reference", producer: { agent: "test", tools: [] }, composition_id: "reel", scenes: [], nodes: {}, sources: [{ id: "reference", asset_id: "logo-mark", role: "image", license: "CC0-1.0", usage: "reference-only" }] }));
    const input = request({ assets: [...request().assets!, { asset_id: "logo-alias", roles: ["product"], tags: ["logo"] }] });
    const plan = await planProjectBeatAssets(store, input);
    expect(plan.excluded_assets.map((a) => a.asset_id).sort()).toEqual(["logo-alias", "logo-mark"]);
    expect(plan.decisions[0]!.binding?.asset_id).toBe("motion-loop");
    const protectedPlan = await planProjectBeatAssets(store, { ...input, beats: [{ ...input.beats[0]!, choice: { asset_id: "logo-alias" } }] });
    expect(protectedPlan.decisions[0]!.binding).toBeUndefined();
    expect(protectedPlan.decisions[0]!.protected_choice).toEqual({ asset_id: "logo-alias" });
  });

  it("refuses unknown ids and future plans, and records a missing protected file without replacement", async () => {
    const store = await fixture();
    await planProjectBeatAssets(store, request());
    const file = path.join(store.dir, "creative", "asset-plan.json");
    const original = await readFile(file, "utf8");
    await expect(planProjectBeatAssets(store, request({ assets: [{ asset_id: "not-imported" }] }))).rejects.toThrow(/import it/);
    expect(await readFile(file, "utf8")).toBe(original);
    await unlink(path.join(store.dir, "assets", "logo-mark.png"));
    const missing = await planProjectBeatAssets(store, request({ beats: [{ ...request().beats[0]!, choice: { asset_id: "logo-mark" } }] }));
    expect(missing.decisions[0]!.binding).toBeUndefined();
    expect(missing.excluded_assets.find((a) => a.asset_id === "logo-mark")!.reason).toMatch(/missing/);
    const future = JSON.stringify({ ...missing, version: 99 });
    await writeFile(file, future);
    await expect(planProjectBeatAssets(store, request())).rejects.toThrow(/unsupported format\/version/);
    expect(await readFile(file, "utf8")).toBe(future);
  });

  it("validates focus bounds, source interval direction and duplicate ids at the tool boundary", () => {
    const invalid = [
      request({ beats: [{ ...request().beats[0]!, choice: { asset_id: "logo-mark", focus: [80, 20, 30, 40] } }] }),
      request({ assets: [{ asset_id: "motion-loop", source_interval: [3, 2] }] }),
      request({ beats: [request().beats[0]!, request().beats[0]!] }),
      request({ assets: [{ asset_id: "logo-mark" }, { asset_id: "logo-mark" }] }),
    ];
    for (const input of invalid) expect(BeatAssetPlanInputSchema.safeParse(input).success).toBe(false);
  });

  it("registers studio_asset_plan and reports unresolved protected choices as saved actionable errors", async () => {
    const store = await fixture();
    let toolName = "";
    let invoke!: (input: BeatAssetPlanInput) => Promise<{ content: { text: string }[]; isError?: boolean }>;
    const server = { registerTool(name: string, _config: unknown, callback: unknown) { toolName = name; invoke = callback as typeof invoke; } } as unknown as McpServer;
    registerBeatAssetTools(server, { current: async () => store });
    expect(toolName).toBe("studio_asset_plan");
    const result = await invoke(request({ beats: [{ ...request().beats[0]!, choice: { asset_id: "missing" } }] }));
    expect(result.isError).toBe(true);
    const data = JSON.parse(result.content[0]!.text);
    expect(data).toMatchObject({ ok: false, saved: true, decisions: [{ protected_choice: { asset_id: "missing" }, issues: [{ kind: "protected_asset_missing" }] }] });
    expect(data.decisions[0].ranked.length).toBeLessThanOrEqual(5);
    expect(JSON.parse(await readFile(data.file, "utf8")).decisions[0].protected_choice.asset_id).toBe("missing");
  });
});
