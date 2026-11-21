import { copyFile, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { WorkspaceBridge } from "../src/shared/api.ts";
import type { Project, ProJob } from "@layerstage/core";

const desktop = path.resolve(import.meta.dirname, "..");
const root = path.resolve(desktop, "../..");
const proof = process.env.LAYERSTAGE_PROOF_DIR;
const reference = process.env.LAYERSTAGE_STUDIO_REFERENCE;
const reelProject = process.env.LAYERSTAGE_REEL_PROJECT;

async function launch(dir: string, mock = true): Promise<{ app: ElectronApplication; page: Page }> {
  const env = { ...process.env, LAYERSTAGE_USER_DATA: dir, LAYERSTAGE_PROJECTS_DIR: path.join(dir, "projects"), LAYERSTAGE_NO_UPDATES: "1" };
  if (mock) Object.assign(env, {
    LAYERSTAGE_AGENT_CODEX: `"${process.execPath}" "${path.join(root, "node_modules/tsx/dist/cli.mjs")}" "${path.join(root, "packages/agents/test/mock-agent.ts")}"`,
    MOCK_AGENT_MODELS: "1",
  });
  const executablePath = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = await electron.launch({ ...(executablePath ? { executablePath, args: [] } : { args: [path.join(desktop, "out/main/index.js")] }), env });
  return { app, page: await app.firstWindow() };
}

async function projectJson(dir: string): Promise<Project> {
  return JSON.parse(await readFile(path.join(dir, "project.json"), "utf8")) as Project;
}

test("approval survives a restart, keeps the requested model and builds three variants", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-collaborative-"));
  let { app, page } = await launch(dir);
  const folder = path.join(dir, "projects", "studio-video");
  try {
    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").fill("Three visual directions about an orbital survey.");
    await page.getByText("Advanced settings", {exact:true}).click();
    await page.getByTestId("ai-duration").fill("2");
    await page.getByTestId("studio-workflow").selectOption("collaborative");
    await page.getByTestId("studio-variants").selectOption("3");
    await page.getByTestId("create-model").selectOption("test-deep");
    await page.getByTestId("create-effort").selectOption("high");
    await page.getByTestId("ai-start").click();
    await expect(page.getByTestId("pro-status")).toHaveText("paused", { timeout: 45_000 });
    await expect(page.getByTestId("storyboard-approval").getByRole("img")).toHaveCount(2, { timeout: 20_000 });
    const firstPreview = await page.getByRole("img", { name: "Rendered preview for Orbital survey" }).getAttribute("src");
    const secondPreview = await page.getByRole("img", { name: "Rendered preview for Mission archive" }).getAttribute("src");
    expect(firstPreview).not.toBe(secondPreview);
    expect((await projectJson(folder)).compositions[0]?.nodes).toHaveLength(0);
    await app.close();
    ({ app, page } = await launch(dir));
    await page.getByTestId("project-Studio video").getByRole("button").first().click();
    await page.getByTestId("open-pro").click();
    await page.getByTestId("studio-direction-archive").check();
    await page.getByLabel("What should carry the story?").selectOption("Music first");
    await page.getByRole("textbox", { name: "Direction or notes for codex" }).fill("Make direction 1 the first variant.");
    await page.getByTestId("storyboard-approve").click();
    await expect(page.getByRole("button", { name: "Open variant 3" })).toBeVisible({ timeout: 150_000 });
    await expect(page.getByTestId("pro-status")).toHaveText("succeeded");
    const jobRoot = path.join(folder, "creative", "pro");
    const files = (await readdir(jobRoot)).filter((name) => name.endsWith(".json"));
    const jobs: ProJob[] = await Promise.all(files.map(async (name) => JSON.parse(await readFile(path.join(jobRoot, name), "utf8")) as ProJob));
    expect(jobs).toHaveLength(3);
    expect(new Set(jobs.map((job) => job.result?.composition_id)).size).toBe(3);
    for (const job of jobs) {
      expect(job.model).toMatchObject({ requested: { model: "test-deep", effort: "high" }, active: { model: "test-deep", effort: "high" } });
      expect(job.collaboration).toMatchObject({ stage: "approved", direction: "Make direction 1 the first variant.", decision: { direction: "archive", answer: "Music first" } });
    }
    if (proof) await page.screenshot({ path: path.join(proof, "studio-three-variants.png") });
    await page.getByRole("button", { name: "Open variant 1" }).click();
    const project = await projectJson(folder);
    const first = project.compositions.find((composition) => composition.composition_id === jobs.find((job) => job.variant?.index === 1)?.result?.composition_id)!;
    const scene = first.nodes.find((node) => node.type === "video")!;
    await page.getByTestId(`clip-${scene.node_id}`).click();
    await page.getByTestId("scene-live").click();
    await expect(page.getByTestId("scene-live-frame")).toBeVisible({ timeout: 20_000 });
    const measurements = await page.evaluate(async (id) => {
      const api = (window as Window & { layerstage: WorkspaceBridge }).layerstage;
      const first = await api.sceneFrame(id, { accent: "#55eedd" }, 0.2, 540);
      const repeat = await api.sceneFrame(id, { accent: "#55eedd" }, 0.2, 540);
      const seek = await api.sceneFrame(id, { accent: "#55eedd" }, 0.6, 540);
      return [first, repeat, seek].map((frame) => frame.ok ? { ok: true, frame: frame.frame, ms: frame.ms, cached: frame.cached, bytes: frame.url.length } : frame);
    }, scene.node_id);
    expect(measurements[0]).toMatchObject({ ok: true, cached: false, frame: 6 });
    expect(measurements[1]).toMatchObject({ ok: true, cached: true, frame: 6 });
    expect(measurements[2]).toMatchObject({ ok: true, cached: false, frame: 18 });
    if (proof) {
      await page.screenshot({ path: path.join(proof, "studio-live-preview.png") });
      await writeFile(path.join(proof, "scene-preview-timing.json"), JSON.stringify(measurements, null, 2));
    }
  } finally {
    await app.close();
  }
});

for (const failed of [false, true]) test(failed ? "a failed production can retry its saved workspace after reopening" : "a saved production interrupted before its next turn can resume after reopening", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-resume-production-"));
  let { app, page } = await launch(dir);
  try {
    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").fill("Create a short orbital survey.");
    await page.getByText("Advanced settings", {exact:true}).click();
    await page.getByTestId("ai-duration").fill("2");
    await page.getByTestId("studio-workflow").selectOption("collaborative");
    await page.getByTestId("ai-start").click();
    await expect(page.getByTestId("pro-status")).toHaveText("paused", { timeout: 45_000 });
    await app.close();
    const jobs = path.join(dir, "projects", "studio-video", "creative", "pro");
    const filename = (await readdir(jobs)).find((file) => file.endsWith(".json"))!;
    const saved = path.join(jobs, filename);
    const job = JSON.parse(await readFile(saved, "utf8")) as ProJob;
    await writeFile(saved, JSON.stringify({ ...job, status: failed ? "failed" : "running", error: failed ? "The provider stopped." : undefined, collaboration: { ...job.collaboration, stage: "approved" } }));
    if (failed) await writeFile(path.join(jobs, job.job_id + ".trace.jsonl"), JSON.stringify({ at: new Date().toISOString(), tool: "production_workspace", ok: true, ms: 1, detail: "ok" }) + "\n");
    ({ app, page } = await launch(dir));
    await page.getByTestId("project-Studio video").getByRole("button").first().click();
    await page.getByTestId("open-pro").click();
    await page.getByRole("button", { name: failed ? "Retry saved production" : "Resume saved production" }).click();
    await expect(page.getByTestId("pro-status")).toHaveText("succeeded", { timeout: 90_000 });
    expect((await readdir(jobs)).filter((file) => file.endsWith(".json"))).toEqual([filename]);
    expect(JSON.parse(await readFile(saved, "utf8"))).not.toHaveProperty("error");
  } finally {
    await app.close();
  }
});

test("Layer Editor manually edits, undoes, reopens and exports the example poster and video", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-manual-"));
  const { app, page } = await launch(dir);
  try {
    const example = page.getByTestId("project-Launch kit");
    await example.getByRole("button").first().click({ timeout: 20_000 });
    await expect(page.getByTestId("project-name")).toContainText(/Launch kit/i);
    await page.getByTestId("layer-poster-headline").click();
    const text = page.getByTestId("text-content");
    await text.fill("Edited in LayerStage 4.1");
    await text.blur();
    await expect(page.getByTestId("undo")).toBeEnabled();
    await page.getByTestId("undo").click();
    await expect(text).toHaveValue("Edit every layer");
    await page.getByTestId("redo").click();
    await expect(text).toHaveValue("Edited in LayerStage 4.1");
    if (proof) await page.screenshot({ path: path.join(proof, "layer-editor-poster.png") });
    await page.getByTestId("export-menu").click();
    await page.getByTestId("export-png").click();
    const exports = path.join(dir, "projects", "launch-kit", "exports");
    await expect.poll(async () => (await readdir(exports).catch(() => [])).some((name) => name.endsWith(".png"))).toBe(true);
    await page.getByTestId("go-home").click();
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("layer-reel-headline").click();
    await expect(page.getByTestId("text-content")).toHaveValue("Edited in LayerStage 4.1");
    if (proof) await page.screenshot({ path: path.join(proof, "layer-editor-video.png") });
    await page.getByTestId("export-menu").click();
    await page.getByTestId("export-mp4").click();
    await expect.poll(async () => (await readdir(exports).catch(() => [])).some((name) => name.endsWith(".mp4.report.json")), { timeout: 120_000 }).toBe(true);
    if (proof) for (const file of await readdir(exports)) {
      if (/\.(png|mp4|report.json)$/.test(file)) await copyFile(path.join(exports, file), path.join(proof, `manual-${file}`));
    }
  } finally {
    await app.close();
  }
});

test("a circled title can be previewed, accepted, undone and redone", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-review-"));
  const { app, page } = await launch(dir);
  const folder = path.join(dir, "projects", "launch-kit");
  try {
    await page.getByTestId("project-Launch kit").getByRole("button").first().click({ timeout: 20_000 });
    await page.getByTestId("agent-picker").click();
    await page.getByTestId("agent-codex").click();
    const before = await projectJson(folder);
    const comp = before.compositions.find((item) => item.composition_id === "poster")!;
    const title = comp.nodes.find((node) => node.node_id === "poster-headline")!;
    if (title.type !== "text") throw new Error("Example headline is missing.");
    await page.getByTestId("comment-tool").click();
    const stage = (await page.getByTestId("stage-canvas").boundingBox())!;
    const scale = stage.width / comp.stage.width;
    const { x, y, width, height } = title.transform;
    const cx = stage.x + (x + width / 2) * scale;
    const cy = stage.y + (y + height / 2) * scale;
    const rx = (width / 2 + 30) * scale;
    const ry = (height / 2 + 30) * scale;
    await page.mouse.move(cx + rx, cy);
    await page.mouse.down();
    for (let step = 1; step <= 40; step++) {
      const angle = (step / 40) * Math.PI * 2;
      await page.mouse.move(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry);
    }
    await page.mouse.up();
    await expect(page.getByTestId("comment-targets")).toContainText(title.name);
    await page.getByTestId("comment-text").fill("Change this title to Revision from frame comment.");
    await page.getByTestId("comment-ask-agent").click();
    await expect(page.getByTestId("comment-history-toggle")).toContainText("1 pending", { timeout: 30_000 });
    expect(await projectJson(folder)).toEqual(before);
    await page.getByTestId("comment-history-toggle").click();
    const history = page.getByTestId("comment-history-panel");
    await expect(history).toBeVisible();
    await history.getByRole("button", { name: "Preview" }).click();
    await expect(history.getByTestId("review-preview")).toBeVisible({ timeout: 20_000 });
    if (proof) await page.screenshot({ path: path.join(proof, "scoped-revision-preview.png") });
    await history.getByRole("button", { name: "Accept" }).click();
    await expect(history).toContainText("resolved");
    const after = await projectJson(folder);
    const changed = after.compositions.find((item) => item.composition_id === "poster")!;
    expect(changed.nodes.find((node) => node.node_id === title.node_id)).toMatchObject({ text: { literal: "Revision from frame comment" } });
    expect(after.compositions.filter((item) => item.composition_id !== "poster")).toEqual(before.compositions.filter((item) => item.composition_id !== "poster"));
    expect(changed.nodes.filter((node) => node.node_id !== title.node_id)).toEqual(comp.nodes.filter((node) => node.node_id !== title.node_id));
    await page.getByTestId("undo").click();
    await expect.poll(async () => (await projectJson(folder)).compositions).toEqual(before.compositions);
    await page.getByTestId("redo").click();
    await expect.poll(async () => (await projectJson(folder)).compositions).toEqual(after.compositions);
  } finally {
    await app.close();
  }
});

test("authenticated Creative Studio reference production", async () => {
  test.skip(!reference, "Set LAYERSTAGE_STUDIO_REFERENCE to an authorized local reference");
  test.setTimeout(900_000);
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-reference-codex-"));
  const { app, page } = await launch(dir, false);
  const folder = path.join(dir, "projects", "studio-video");
  try {
    if (proof) await writeFile(path.join(proof, "authenticated-production-folder.txt"), folder);
    await app.evaluate(({ dialog }, choices) => {
      const queue = [...choices];
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: queue.shift() ?? [] })) as typeof dialog.showOpenDialog;
    }, [[reference!], (process.env.LAYERSTAGE_STUDIO_MEDIA ?? "").split(path.delimiter).filter(Boolean)]);
    await page.getByTestId("creative-studio").click();
    await page.getByRole("button", { name: "Reference video" }).click();
    if (process.env.LAYERSTAGE_STUDIO_MEDIA) await page.getByRole("button", { name: "Media", exact: true }).click();
    await page.getByTestId("ai-prompt").fill("Make an original 20-second vertical documentary about the visual evidence Mars rovers leave behind. Analyze the reference's visual construction and pacing with LayerStage tools. Use the supplied NASA stills and original graphic annotations, collage and typography. Keep reference frames and sound out of the output. Separate supplied voice and music and use purposeful sound accents if available. Build several source-backed scenes around meaningful picture changes that can happen within a narration line. For speed, use local HTML/CSS/SVG/Canvas and produce the package with LayerStage MCP. Review the rendered frames, then finish.");
    const options = await page.getByTestId("create-model").locator("option").allTextContents();
    expect(options[0]).toContain("Provider default");
    await expect.poll(() => page.getByTestId("create-model").locator("option").count(), { timeout: 90_000 }).toBeGreaterThan(1);
    await page.getByTestId("create-model").selectOption({ index: 1 });
    await page.getByTestId("create-effort").selectOption({ index: 1 });
    await page.getByTestId("ai-start").click();
    await expect(page.getByTestId("pro-status")).toHaveText(/^(succeeded|failed)$/, { timeout: 750_000 });
    const job = await page.evaluate(async () => (await window.layerstage!.proState())?.job);
    expect(job?.status, job?.error).toBe("succeeded");
    if (await page.getByTestId("pro-panel").isVisible()) await page.getByTestId("pro-panel").getByTestId("modal-close").click();
    await page.getByTestId("export-menu").click();
    await page.getByTestId("export-mp4").click();
    const exports = path.join(folder, "exports");
    await expect.poll(async () => (await readdir(exports).catch(() => [])).some((name) => name.endsWith(".mp4.report.json")), { timeout: 120_000 }).toBe(true);
    if (proof) await page.screenshot({ path: path.join(proof, "authenticated-reference-production.png") });
  } finally {
    await app.close();
  }
});

test("the 20-second editorial project has a cached, frame-accurate Windows preview", async () => {
  test.skip(!reelProject, "Set LAYERSTAGE_REEL_PROJECT to the generated editorial project");
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-reel-preview-"));
  const { app, page } = await launch(dir);
  try {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog;
    }, reelProject!);
    await page.getByTestId("home-open").click();
    await expect(page.getByTestId("project-name")).toHaveText("Mars, by rover");
    const project = await projectJson(reelProject!);
    const composition = project.compositions.find((item) => item.composition_id === "pro-mars-by-rover")!;
    const source = composition.nodes.find((node) => node.type === "video");
    expect(source).toBeDefined();
    await page.getByTestId(`comp-${composition.composition_id}`).click();
    const measurements = await page.evaluate(async (id) => {
      const api = window.layerstage!;
      const read = async (at: number, quality: 540 | 720) => {
        const started = performance.now();
        const result = await api.sceneFrame(id, {}, at, quality);
        const wall_ms = performance.now() - started;
        if (!result.ok) return result;
        const image = new Image();
        image.src = result.url;
        await image.decode();
        const sample = new OffscreenCanvas(32, 32).getContext("2d")!;
        sample.drawImage(image, 0, 0, 32, 32);
        const pixels = sample.getImageData(0, 0, 32, 32).data;
        const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", pixels))).map((byte) => byte.toString(16).padStart(2, "0")).join("");
        return { ok: true, frame: result.frame, cached: result.cached, ms: result.ms, wall_ms, size: [image.naturalWidth, image.naturalHeight], fingerprint };
      };
      return [await read(0.25, 540), await read(0.25, 540), await read(1, 540), await read(0.25, 720), await read(0.25, 540)];
    }, source!.node_id);
    expect(measurements[0], JSON.stringify(measurements)).toMatchObject({ ok: true, frame: 8, cached: false, size: [540, 960] });
    expect(measurements[1]).toMatchObject({ ok: true, frame: 8, cached: true });
    expect(measurements[2]).toMatchObject({ ok: true, frame: 30, cached: false });
    expect(measurements[3]).toMatchObject({ ok: true, frame: 8, cached: false, size: [720, 1280] });
    expect(measurements[4]).toMatchObject({ ok: true, frame: 8, cached: true, size: [540, 960] });
    const [first, repeated, later] = measurements;
    if (!first?.ok || !repeated?.ok || !later?.ok) throw new Error("Preview did not render.");
    expect(repeated.fingerprint).toBe(first.fingerprint);
    expect(later.fingerprint).not.toBe(first.fingerprint);
    if (proof) {
      await writeFile(path.join(proof, "mars-preview-timing.json"), JSON.stringify(measurements, null, 2));
      await page.getByTestId(`clip-${source!.node_id}`).click();
      await page.getByTestId("scene-live").click();
      await expect(page.getByTestId("scene-live-frame")).toBeVisible();
      await page.screenshot({ path: path.join(proof, "mars-live-editor.png") });
    }
  } finally {
    await app.close();
  }
});

test("authenticated three-variant production and separate 15-second exports", async () => {
  test.skip(process.env.LAYERSTAGE_REAL_VARIANTS !== "1", "Set LAYERSTAGE_REAL_VARIANTS=1 to run the three authenticated production turns");
  test.setTimeout(1_500_000);
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-real-variants-"));
  const { app, page } = await launch(dir, false);
  const folder = path.join(dir, "projects", "studio-video");
  try {
    if (proof) await writeFile(path.join(proof, "authenticated-variants-folder.txt"), folder);
    const media = (process.env.LAYERSTAGE_STUDIO_MEDIA ?? "").split(path.delimiter).filter(Boolean);
    await app.evaluate(({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as typeof dialog.showOpenDialog;
    }, media);
    await page.getByTestId("creative-studio").click();
    if (media.length) await page.getByRole("button", { name: "Media", exact: true }).click();
    await page.getByText("Advanced settings", {exact:true}).click();
    await page.getByTestId("ai-duration").fill("15");
    await page.getByTestId("studio-variants").selectOption("3");
    await page.getByTestId("ai-prompt").fill(
      "Create three 15-second vertical social films about what a Mars rover leaves behind. Variant 1 is an orbital field survey: map annotations, coordinates and route geometry. Variant 2 is an archival photo essay: tactile prints and staggered stacks. Variant 3 is a driver's-eye sequence: moving perspective, wheel detail and an oversized final title. Each has 3–5 picture changes and its own composition and timing. Some authorized NASA photos and music are attached. Use production_add_media with scene_id to put photos into the sandboxed scene folders. Keep titles native, music separate, and use simple deterministic HTML/SVG/Canvas. Keep the pack concise. Check representative rendered frames and import each variant into its requested composition.",
    );
    await expect.poll(() => page.getByTestId("create-model").locator("option").count(), { timeout: 90_000 }).toBeGreaterThan(1);
    await page.getByTestId("create-model").selectOption({ index: 1 });
    await page.getByTestId("create-effort").selectOption({ index: 1 });
    await page.getByTestId("ai-start").click();
    await expect.poll(async () => {
      const status = await page.evaluate(() => window.layerstage!.proState());
      if (status?.job?.status === "failed") throw new Error(status.job.error ?? "Production failed");
      return status?.variants?.length ?? 0;
    }, { timeout: 1_140_000, intervals: [2000, 5000] }).toBe(3);
    if (!(await page.getByTestId("pro-panel").isVisible())) await page.getByTestId("open-pro").click();
    await expect(page.getByRole("button", { name: "Open variant 3" })).toBeVisible();
    if (proof) await page.screenshot({ path: path.join(proof, "authenticated-three-variants.png") });
    const state = await page.evaluate(() => window.layerstage!.proState());
    expect(state?.variants).toHaveLength(3);
    const project = await projectJson(folder);
    for (const variant of state!.variants!) {
      const comp = project.compositions.find((item) => item.composition_id === variant.composition_id);
      if (!comp || comp.kind !== "video") throw new Error("The variant's video composition is missing");
      expect(comp.stage).toMatchObject({ width: 1080, height: 1920 });
      expect(comp.duration).toBe(15 * 705_600_000);
      const output = await page.evaluate((id) => window.layerstage!.exportComposition({ composition_id: id, format: "mp4" }), comp.composition_id);
      expect(output.ok).toBe(true);
    }
  } finally {
    await app.close();
  }
});
