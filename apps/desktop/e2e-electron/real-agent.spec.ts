// Real Pro production with a real coding agent (not run in CI). It drives the
// Electron app the way a person does and checks what really happened from the
// project files, the MCP trace and the exported MP4.
//
//   LAYERSTAGE_REAL_AGENT=codex  (or claude)      required, otherwise every test is skipped
//   LAYERSTAGE_REAL_PROJECTS=C:\LayerStage\pro-test-projects   where the projects are kept
//   LAYERSTAGE_TEST_MEDIA=C:\Users\<you>\Downloads\layerstage-test-media  footage and music
//   LAYERSTAGE_TEST_REFERENCE=<a local reference .mp4>        for the reference test
//
// Run one: pnpm --filter @layerstage/desktop exec playwright test -c playwright.electron.config.ts real-agent -g "vertical"
import { execFile, spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const agent = process.env.LAYERSTAGE_REAL_AGENT ?? "";
test.skip(!agent, "Set LAYERSTAGE_REAL_AGENT=codex to run real-agent productions");

const run = promisify(execFile);
const appDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(appDir, "../..");
const mcpServer = path.resolve(repoRoot, "packages/mcp-server/dist/server.js");
const ffmpeg = process.env.LAYERSTAGE_FFMPEG ?? path.join(appDir, "node_modules/ffmpeg-static/ffmpeg" + (process.platform === "win32" ? ".exe" : ""));
const projects = process.env.LAYERSTAGE_REAL_PROJECTS ?? path.join(os.tmpdir(), "layerstage-real-projects");
const media = process.env.LAYERSTAGE_TEST_MEDIA ?? path.join(os.homedir(), "Downloads", "layerstage-test-media");
const TICKS = 705_600_000;
const AGENT_MINUTES = 40;

let userData: string;

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const codexBin = path.join(os.homedir(), "AppData", "Local", "Programs", "OpenAI", "Codex", "bin");
  const env = { ...process.env, PATH: `${process.env.PATH ?? ""}${path.delimiter}${codexBin}`, LAYERSTAGE_USER_DATA: userData, LAYERSTAGE_PROJECTS_DIR: projects, LAYERSTAGE_NO_UPDATES: "1", LAYERSTAGE_FFMPEG: ffmpeg } as Record<string, string>;
  const executable = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = executable ? await electron.launch({ executablePath: executable, args: [], env }) : await electron.launch({ args: [path.join(appDir, "out/main/index.js")], env });
  const page = await app.firstWindow();
  await expect(page.getByTestId("home")).toBeVisible({ timeout: 30_000 });
  return { app, page };
}

test.beforeAll(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), "layerstage-real-"));
  await mkdir(projects, { recursive: true });
});

/** Runs an MCP client script against a project (setup, audio review). */
async function mcp(dir: string, body: string): Promise<string> {
  const { stdout } = await run(process.execPath, ["--input-type=module", "-e", `
    const { Client } = await import("@modelcontextprotocol/client");
    const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
    const c = new Client({ name: "test-setup", version: "0" });
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [${JSON.stringify(mcpServer)}, "--project", ${JSON.stringify(dir)}], env: { ...process.env, LAYERSTAGE_FFMPEG: ${JSON.stringify(ffmpeg)} } }));
    const call = async (name, args) => { const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 600000 }); if (r.isError) throw new Error(name + ": " + r.content[0].text); return JSON.parse(r.content[0].text); };
    ${body}
    await c.close();
  `], { cwd: path.join(repoRoot, "packages/mcp-server"), timeout: 600_000, maxBuffer: 20_000_000 });
  return stdout;
}

/** The project folder the app has open (newest project with this name in the projects folder). */
async function projectNamed(name: string): Promise<string> {
  let best: { dir: string; t: number } | undefined;
  for (const d of await readdir(projects)) {
    const file = path.join(projects, d, "project.json");
    const s = await stat(file).catch(() => undefined);
    if (!s) continue;
    const p = JSON.parse(await readFile(file, "utf8"));
    if (p.name === name && (!best || s.birthtimeMs > best.t)) best = { dir: path.join(projects, d), t: s.birthtimeMs };
  }
  if (!best) throw new Error(`No project named ${name}`);
  return best.dir;
}

async function newBlankProject(page: Page, name: string): Promise<string> {
  await page.getByTestId("ai-format-blank_manual").click();
  await expect(page.getByTestId("project-name")).toBeVisible({ timeout: 20_000 });
  const dir = await projectNamed("Untitled video");
  await mcp(dir, `await call("project_apply_patch", { base_revision: (await call("project_summary", {})).revision, ops: [{ op: "set_project_name", name: ${JSON.stringify(name)} }] });`);
  await expect(page.getByTestId("project-name")).toHaveText(name, { timeout: 15_000 });
  return dir;
}

const comp = (id: string, w: number, h: number, seconds: number, nodes: unknown[] = []) => ({ op: "add_composition", composition: { composition_id: id, name: id, kind: "video", fps: { num: 30, den: 1 }, duration: seconds * TICKS, stage: { width: w, height: h, background: "#000000" }, nodes } });
const oldTitle = { node_id: "old-wide-title", name: "Title", type: "text", provenance: { source: "authored" }, transform: { x: 160, y: 380, width: 1600, height: 320, rotation: 0, opacity: 1 }, timing: { start: 0, duration: 4 * TICKS }, text: { literal: "Last year's widescreen promo" }, style: { font: { token: "font.heading" }, size: 120, color: "#ffffff", align: "center", vertical_align: "middle", line_height: 1.1, letter_spacing: 0 } };

async function importMedia(dir: string, files: string[]) {
  const lines = files.map((f) => `await call("media_import", { path: ${JSON.stringify(f)} });`).join("\n");
  await mcp(dir, lines);
}

/** Starts a Pro production in the chat and waits for the job to finish. */
async function produce(page: Page, o: { composition: string; category: string; seconds: number; prompt: string }): Promise<string> {
  await page.getByTestId(`comp-${o.composition}`).click();
  await page.getByTestId("agent-picker").click();
  await page.getByTestId(`agent-${agent}`).click();
  await page.getByTestId("mode-pro").click();
  await page.getByTestId("pro-category").selectOption(o.category);
  await page.getByTestId("pro-duration").fill(String(o.seconds));
  await expect(page.getByTestId("pro-destination")).toContainText("(selected, empty)");
  await page.getByTestId("composer").fill(o.prompt);
  await page.getByTestId("send").click();
  return waitForJob(page);
}

async function waitForJob(page: Page): Promise<string> {
  const deadline = Date.now() + AGENT_MINUTES * 60_000;
  await expect(page.getByTestId("pro-open-panel")).toBeVisible({ timeout: 60_000 });
  for (;;) {
    if (!(await page.getByTestId("pro-panel").isVisible())) await page.getByTestId("pro-open-panel").click();
    const status = (await page.getByTestId("pro-status").textContent())?.trim() ?? "";
    if (status !== "running") return status;
    if (Date.now() > deadline) throw new Error("The agent did not finish in time");
    await page.getByTestId("pro-panel").getByTestId("modal-close").click();
    await page.waitForTimeout(15_000);
  }
}

async function jobRecord(dir: string) {
  const root = path.join(dir, "creative", "pro");
  const files = (await readdir(root)).filter((f) => f.endsWith(".json")).sort();
  const job = JSON.parse(await readFile(path.join(root, files.at(-1)!), "utf8"));
  const trace = (await readFile(path.join(root, `${job.job_id}.trace.jsonl`), "utf8").catch(() => "")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { job, trace };
}

async function bindingsFor(dir: string, compositionId: string) {
  const root = path.join(dir, "creative", "productions");
  const found = [];
  for (const d of await readdir(root).catch(() => [] as string[])) {
    const b = JSON.parse(await readFile(path.join(root, d, "bindings.json"), "utf8").catch(() => "{}"));
    if (b.composition_id === compositionId) found.push({ dir: path.join(root, d), ...b });
  }
  return found.sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0))[0];
}

async function probe(file: string) {
  const { stderr } = await run(ffmpeg, ["-hide_banner", "-i", file, "-map", "0:v:0", "-f", "null", "-"], { maxBuffer: 50_000_000 }).catch((e: { stderr: string }) => ({ stderr: e.stderr }));
  const size = /, (\d{2,5})x(\d{2,5})/.exec(stderr);
  const dur = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr)!;
  const frames = [...stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1];
  return { width: Number(size?.[1]), height: Number(size?.[2]), seconds: Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]), frames: Number(frames), audio: /Audio:/.test(stderr) };
}

/** A 4×2 contact sheet of the exported video for the report. */
async function contactSheet(file: string, seconds: number, out: string) {
  const fps = 8 / seconds;
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `fps=${fps},scale=270:-2,tile=8x1`, "-frames:v", "1", out], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`contact sheet failed ${code}`))));
  });
}

async function exportMp4(page: Page, dir: string, compositionId: string) {
  await page.getByTestId(`comp-${compositionId}`).click();
  await page.getByTestId("export-menu").click();
  const rev = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8")).revision;
  const out = path.join(dir, "exports", `${compositionId}-r${rev}.mp4`);
  await page.getByTestId("export-mp4").click();
  // Wait for this export's report (a notice from an earlier export may still be on screen).
  await expect.poll(async () => Boolean(await stat(`${out}.report.json`).catch(() => undefined)), { timeout: 900_000, intervals: [2000] }).toBe(true);
  return out;
}

async function keep(name: string, file: string) {
  const outDir = path.join(projects, "_evidence");
  await mkdir(outDir, { recursive: true });
  await copyFile(file, path.join(outDir, name));
}

/** What must be true of every real Pro production. */
async function checkProduction(dir: string, compositionId: string, seconds: number, size: { width: number; height: number }) {
  const { job, trace } = await jobRecord(dir);
  const tools = trace.map((t: { tool: string; ok: boolean }) => `${t.tool}${t.ok ? "" : "✗"}`);
  expect(job.status, `${job.error ?? ""}\n${tools.join(" ")}`).toBe("succeeded");
  expect(tools).toEqual(expect.arrayContaining(["production_workspace", "production_render_scene", "production_import"]));
  const p = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  const c = p.compositions.find((x: { composition_id: string }) => x.composition_id === compositionId);
  expect(c.stage).toMatchObject(size);
  expect(c.duration).toBe(seconds * TICKS);
  const b = await bindingsFor(dir, compositionId);
  expect(b, "the production's bindings").toBeTruthy();
  const html = b.scenes.filter((s: { renderer: string }) => s.renderer === "html");
  expect(html.length, "source-backed HTML scenes").toBeGreaterThan(0);
  for (const s of html) expect((await readdir(path.join(dir, s.root))).length).toBeGreaterThan(0);
  expect(c.nodes.filter((n: { type: string }) => n.type === "text").length, "native text layers").toBeGreaterThan(0);
  await writeFile(path.join(dir, "creative", "pro", "test-trace.txt"), tools.join("\n"));
  return { job, trace, project: p, composition: c, bindings: b };
}

test("A + D + E: a 20-second vertical Pro reel by the real agent, edited by hand, restarted and exported", async () => {
  test.setTimeout((AGENT_MINUTES + 25) * 60_000);
  let { app, page } = await launch();
  const name = `Pro reel ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
  const dir = await newBlankProject(page, name);
  // The bug report: a blank 9:16 composition and an older 16:9 one.
  await mcp(dir, `await call("project_apply_patch", { base_revision: (await call("project_summary", {})).revision, ops: [${JSON.stringify(comp("old-widescreen", 1920, 1080, 12, [oldTitle]))}, ${JSON.stringify(comp("reel-20", 1080, 1920, 20))}] });`);
  await importMedia(dir, ["bg-19.mp4", "bg-14.mp4", "bg-13.mp4", "music-echo-sax.mp3"].map((f) => path.join(media, f)));
  await expect(page.getByTestId("comp-reel-20")).toBeVisible({ timeout: 20_000 });
  const status = await produce(page, {
    composition: "reel-20",
    category: "reel_short",
    seconds: 20,
    prompt:
      "Make a 20-second vertical Instagram reel that launches LayerStage Pro Mode: an AI agent produces the video with real motion design, and you keep every layer editable afterwards. Hook in the first second. Use the film textures I imported where they add something, and the music. Original animated scenes, not title cards.",
  });
  expect(status).toBe("succeeded");
  const r = await checkProduction(dir, "reel-20", 20, { width: 1080, height: 1920 });
  // The older widescreen composition is untouched and the vertical one is open.
  const wide = r.project.compositions.find((x: { composition_id: string }) => x.composition_id === "old-widescreen");
  expect(wide.nodes.map((n: { node_id: string }) => n.node_id)).toEqual(["old-wide-title"]);
  await page.getByTestId("pro-panel").getByTestId("modal-close").click();
  await expect(page.getByTestId("comp-reel-20")).toHaveAttribute("aria-selected", "true");
  await page.screenshot({ path: test.info().outputPath("A-1-imported.png") });

  const first = await exportMp4(page, dir, "reel-20");
  const info = await probe(first);
  expect(info).toMatchObject({ width: 1080, height: 1920, frames: 600 });
  expect(Math.abs(info.seconds - 20)).toBeLessThan(0.1);
  await contactSheet(first, 20, test.info().outputPath("A-2-contact-sheet.png"));
  await keep("A-contact-sheet.png", test.info().outputPath("A-2-contact-sheet.png"));
  await keep("A-export.mp4", first);
  const review = await mcp(dir, `console.log(JSON.stringify(await call("audio_review", { composition_id: "reel-20" })));`);
  await writeFile(test.info().outputPath("A-3-audio-review.json"), review);
  await keep("A-audio-review.json", test.info().outputPath("A-3-audio-review.json"));

  // D: the person edits text, a scene parameter, footage and audio by hand.
  const read = async () => JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  const nodes = (await read()).compositions.find((x: { composition_id: string }) => x.composition_id === "reel-20").nodes as { node_id: string; type: string; name: string; volume?: number; asset_id?: string }[];
  const text = nodes.find((n) => n.type === "text")!;
  await page.getByTestId(`layer-${text.node_id}`).click();
  await page.getByTestId("text-content").fill("Edited by hand");
  await page.getByTestId("text-content").blur();
  await expect.poll(async () => (await read()).compositions.find((x: { composition_id: string }) => x.composition_id === "reel-20").nodes.find((n: { node_id: string }) => n.node_id === text.node_id).text.literal).toBe("Edited by hand");

  const scene = r.bindings.scenes.find((s: { renderer: string; params: unknown[] }) => s.renderer === "html" && s.params.length);
  expect(scene, "an HTML scene with parameters (E)").toBeTruthy();
  const param = scene.params.find((p: { type: string }) => ["color", "number", "text"].includes(p.type));
  await page.getByTestId(`layer-${scene.node_id}`).click();
  await expect(page.getByTestId("scene-section")).toBeVisible();
  const field = page.getByTestId(`scene-param-${param.key}`).locator("input").first();
  const value = param.type === "color" ? "#00c040" : param.type === "number" ? String(Math.round(((param.min + param.max) / 2) * 100) / 100) : "EDITED";
  await field.fill(value);
  const before = nodes.find((n) => n.node_id === scene.node_id)!.asset_id;
  await page.getByTestId("scene-rerender").click();
  await expect(page.getByTestId("scene-message")).toContainText("Only this scene changed", { timeout: 600_000 });
  expect((await read()).compositions.find((x: { composition_id: string }) => x.composition_id === "reel-20").nodes.find((n: { node_id: string }) => n.node_id === scene.node_id).asset_id).not.toBe(before);

  const footage = nodes.find((n) => n.type === "video" && !n.name.startsWith("Scene:"));
  if (footage) {
    await page.getByTestId(`layer-${footage.node_id}`).click();
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog;
    }, path.join(media, "bg-51.mp4"));
    await page.getByTestId("media-replace-file").click();
    await expect.poll(async () => (await read()).compositions.find((x: { composition_id: string }) => x.composition_id === "reel-20").nodes.find((n: { node_id: string }) => n.node_id === footage.node_id).asset_id).not.toBe(footage.asset_id);
  }
  const audio = nodes.find((n) => n.type === "audio");
  if (audio) {
    await page.getByTestId(`layer-${audio.node_id}`).click();
    await page.getByTestId("media-volume").fill("40");
    await page.getByTestId("media-volume").press("Enter");
    await expect.poll(async () => (await read()).compositions.find((x: { composition_id: string }) => x.composition_id === "reel-20").nodes.find((n: { node_id: string }) => n.node_id === audio.node_id).volume).toBe(0.4);
  }

  // Restart: everything is still there; then export the edited video.
  await app.close();
  ({ app, page } = await launch());
  await page.getByTestId(`project-${name}`).getByRole("button").first().click();
  await expect(page.getByTestId("project-name")).toHaveText(name, { timeout: 30_000 });
  await page.getByTestId("comp-reel-20").click();
  await page.getByTestId(`layer-${scene.node_id}`).click();
  await expect(page.getByTestId(`scene-param-${param.key}`).locator("input").first()).toHaveValue(value);
  const after = (await read()).compositions.find((x: { composition_id: string }) => x.composition_id === "reel-20").nodes;
  expect(after.find((n: { node_id: string }) => n.node_id === text.node_id).text.literal).toBe("Edited by hand");
  if (audio) expect(after.find((n: { node_id: string }) => n.node_id === audio.node_id).volume).toBe(0.4);
  const edited = await exportMp4(page, dir, "reel-20");
  expect(await probe(edited)).toMatchObject({ width: 1080, height: 1920, frames: 600 });
  await contactSheet(edited, 20, test.info().outputPath("D-contact-sheet-after-edits.png"));
  await keep("D-contact-sheet-after-edits.png", test.info().outputPath("D-contact-sheet-after-edits.png"));
  await keep("D-export-after-edits.mp4", edited);
  await app.close();
});

test("C: a cinematic edit and a kinetic typography piece come out structurally different", async () => {
  test.setTimeout((AGENT_MINUTES * 2 + 15) * 60_000);
  const { app, page } = await launch();
  const name = `Pro categories ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
  const dir = await newBlankProject(page, name);
  await mcp(dir, `await call("project_apply_patch", { base_revision: (await call("project_summary", {})).revision, ops: [${JSON.stringify(comp("cinematic", 1080, 1920, 15))}, ${JSON.stringify(comp("typography", 1080, 1920, 15))}] });`);
  await importMedia(dir, ["bg-19.mp4", "bg-14.mp4", "bg-13.mp4", "bg-1.mp4", "music-echo-sax.mp3"].map((f) => path.join(media, f)));
  await expect(page.getByTestId("comp-typography")).toBeVisible({ timeout: 20_000 });
  expect(await produce(page, { composition: "cinematic", category: "cinematic_montage", seconds: 15, prompt: "A 15-second cinematic edit called Night Drift: the quiet hour of a city after midnight. Moody, slow build, one line of text at most. Use the film textures and the music." })).toBe("succeeded");
  await page.getByTestId("pro-panel").getByTestId("modal-close").click();
  const cine = await checkProduction(dir, "cinematic", 15, { width: 1080, height: 1920 });
  expect(await produce(page, { composition: "typography", category: "kinetic_typography", seconds: 15, prompt: "A 15-second kinetic typography piece for the line: Every frame is a decision. Make yours. Words are the picture; locked to the music's beat." })).toBe("succeeded");
  await page.getByTestId("pro-panel").getByTestId("modal-close").click();
  const typo = await checkProduction(dir, "typography", 15, { width: 1080, height: 1920 });

  const shape = (r: Awaited<ReturnType<typeof checkProduction>>) => {
    const scenes = r.composition.nodes.filter((n: { type: string }) => n.type === "video");
    const texts = r.composition.nodes.filter((n: { type: string }) => n.type === "text");
    return {
      scenes: scenes.length,
      creative: r.bindings.scenes.length,
      footage: scenes.length - r.bindings.scenes.length,
      texts: texts.length,
      words_on_screen: texts.reduce((t: number, n: { text: { literal?: string } }) => t + (n.text.literal ?? "").split(/\s+/).filter(Boolean).length, 0),
      techniques: r.bindings.techniques ?? [],
      scene_techniques: r.bindings.scenes.map((s: { technique: string }) => s.technique),
    };
  };
  const a = shape(cine);
  const b = shape(typo);
  await writeFile(test.info().outputPath("C-structure.json"), JSON.stringify({ cinematic: a, typography: b }, null, 2));
  await keep("C-structure.json", test.info().outputPath("C-structure.json"));
  // Material differences, not just words and colours.
  expect(a.footage, "the cinematic edit is shot-driven").toBeGreaterThan(0);
  expect(b.creative, "the typography piece is built from animated type scenes").toBeGreaterThan(0);
  expect(a.techniques.join(",")).not.toBe(b.techniques.join(","));
  for (const [id, label] of [["cinematic", "C-cinematic"], ["typography", "C-typography"]] as const) {
    const file = await exportMp4(page, dir, id);
    expect(await probe(file)).toMatchObject({ width: 1080, height: 1920, frames: 450 });
    await contactSheet(file, 15, test.info().outputPath(`${label}.png`));
    await keep(`${label}.png`, test.info().outputPath(`${label}.png`));
  }
  await app.close();
});

test("B: Create with AI from an authorised reference and real footage", async () => {
  test.skip(!process.env.LAYERSTAGE_TEST_REFERENCE, "Set LAYERSTAGE_TEST_REFERENCE to a local reference video");
  test.setTimeout((AGENT_MINUTES + 15) * 60_000);
  const { app, page } = await launch();
  await page.getByTestId("ai-format-edit_from_reference").click();
  const files = ["bg-19.mp4", "bg-14.mp4", "bg-13.mp4", "bg-1.mp4", "bg-51.mp4"].map((f) => path.join(media, f));
  await app.evaluate(({ dialog }, list) => {
    const queue = [...list];
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: queue.shift() ?? [] })) as typeof dialog.showOpenDialog;
  }, [files, [path.join(media, "music-echo-sax.mp3")], [process.env.LAYERSTAGE_TEST_REFERENCE!]]);
  await page.getByTestId("ai-add-footage").click();
  await page.getByTestId("ai-add-music").click();
  await page.getByTestId("ai-add-reference").click();
  await expect(page.getByTestId("ai-files")).toContainText("reference");
  const topic = `Reference edit ${new Date().toISOString().slice(11, 16).replace(":", "-")}`;
  await page.getByTestId("ai-topic").fill(topic);
  await page.getByTestId("ai-prompt").fill("Study the reference reel's editing (cut rhythm, layouts, type, colour) and make a new 18-second edit with my footage textures and music, about analogue film coming back. Do not copy the reference; adapt its techniques.");
  await page.getByTestId("ai-duration").fill("18");
  await page.getByTestId("ai-maker").selectOption(agent);
  await page.getByTestId("ai-start").click();
  await expect(page.getByTestId("project-name")).toHaveText(topic, { timeout: 60_000 });
  const status = await waitForJob(page);
  const dir = await projectNamed(topic);
  expect(status).toBe("succeeded");
  const r = await checkProduction(dir, "video", 18, { width: 1080, height: 1920 });
  expect(r.trace.map((t: { tool: string }) => t.tool), "the reference was really analysed").toContain("reference_analyze");
  expect(await readdir(path.join(dir, "creative", "references"))).not.toHaveLength(0);
  const file = await exportMp4(page, dir, "video");
  expect(await probe(file)).toMatchObject({ width: 1080, height: 1920, frames: 540 });
  await contactSheet(file, 18, test.info().outputPath("B-contact-sheet.png"));
  await keep("B-contact-sheet.png", test.info().outputPath("B-contact-sheet.png"));
  await app.close();
});
