// Pro production in the real Electron app with a scripted ACP agent standing in
// for Codex/Claude Code (packages/agents/test/mock-agent.ts):
// - Home → Create with AI with a coding agent starts a Pro job, the agent's
//   production tools really run (MCP trace), the package is rendered by the
//   sandboxed scene renderer and lands in the new project's 9:16 composition,
//   which opens;
// - in an existing project with an older 16:9 composition, a Pro request from
//   the chat goes into the selected empty 9:16 composition, not a widescreen one;
// - an agent that only tries the native video_build is refused and the job is
//   reported as failed, not as a finished Pro video.
// Run: pnpm --filter @layerstage/desktop exec playwright test -c playwright.electron.config.ts pro-mode
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const run = promisify(execFile);
const appDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(appDir, "../..");
const mcpServer = path.resolve(repoRoot, "packages/mcp-server/dist/server.js");
const mockAgent = `"${process.execPath}" "${path.join(repoRoot, "node_modules/tsx/dist/cli.mjs")}" "${path.join(repoRoot, "packages/agents/test/mock-agent.ts")}"`;
const TICKS = 705_600_000;

let app: ElectronApplication;
let page: Page;
let userData: string;
const projectDir = () => path.join(userData, "Documents", "launch-day");
const readProject = async () => JSON.parse(await readFile(path.join(projectDir(), "project.json"), "utf8"));

test.beforeAll(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), "layerstage-pro-"));
  const env = { ...process.env, LAYERSTAGE_USER_DATA: userData, LAYERSTAGE_PROJECTS_DIR: path.join(userData, "Documents"), LAYERSTAGE_AGENT_CLAUDE: mockAgent, LAYERSTAGE_NO_UPDATES: "1" } as Record<string, string>;
  const executable = process.env.LAYERSTAGE_APP_EXECUTABLE;
  app = executable ? await electron.launch({ executablePath: executable, args: [], env }) : await electron.launch({ args: [path.join(appDir, "out/main/index.js")], env });
  page = await app.firstWindow();
  await expect(page.getByTestId("home")).toBeVisible({ timeout: 20_000 });
});

test.afterAll(async () => {
  if (!app) return;
  const closed = await Promise.race([app.close().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 15_000))]);
  if (!closed) app.process().kill("SIGKILL");
});

async function proStatus(expected: string, timeout: number) {
  if (!(await page.getByTestId("pro-panel").isVisible())) await page.getByTestId("pro-open-panel").click();
  await expect(page.getByTestId("pro-status")).toHaveText(expected, { timeout });
}

async function closePanel() {
  await page.getByTestId("pro-panel").getByTestId("modal-close").click();
}

test("Create with AI with a coding agent runs the Pro tools and opens the vertical result", async () => {
  test.setTimeout(300_000);
  await page.getByTestId("ai-format-reel_short").click();
  await page.getByTestId("ai-topic").fill("Launch day");
  await page.getByTestId("ai-prompt").fill("A vertical reel for launch day. No narration.");
  await page.getByTestId("ai-duration").fill("2");
  await page.getByTestId("ai-maker").selectOption("claude");
  await expect(page.getByTestId("ai-destination")).toContainText("1080×1920 (9:16) · 30 fps · 2 s");
  await expect(page.getByTestId("ai-start")).toHaveText(/Generate with Pro production/);
  await page.getByTestId("ai-start").click();
  await expect(page.getByTestId("project-name")).toHaveText("Launch day", { timeout: 30_000 });
  await expect(page.getByTestId("pro-panel")).toBeVisible();
  // The job registers once the agent's connection and model are checked, which can take longer than a few seconds.
  await expect(page.getByTestId("pro-mode")).toHaveText("Mode: Pro production", { timeout: 60_000 });
  // The panel names the target; its exact size and length are checked against project.json below.
  await expect(page.getByTestId("pro-target")).toContainText("Selected video");
  await expect(page.getByTestId("pro-status")).toHaveText("succeeded", { timeout: 240_000 });
  await expect(page.getByTestId("pro-trace")).toContainText("production_workspace");
  await expect(page.getByTestId("pro-trace")).toContainText("production_render_scene");
  await expect(page.getByTestId("pro-trace")).toContainText("production_import");
  await expect(page.getByTestId("pro-result")).toContainText("1 source-backed creative scene");
  await expect(page.getByTestId("pro-result")).toContainText("particle-field");
  const p = await readProject();
  const comp = p.compositions.find((c: { composition_id: string }) => c.composition_id === "video");
  expect(comp.stage).toMatchObject({ width: 1080, height: 1920 });
  expect(comp.duration).toBe(2 * TICKS);
  expect(comp.nodes.map((n: { name: string }) => n.name)).toEqual(expect.arrayContaining(["Scene: Orbit"]));
  await closePanel();
  await expect(page.getByTestId("comp-video")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("turn-pro").last()).toContainText("Pro production");
});

test("a Pro request in the chat goes into the selected vertical composition, not the older widescreen one", async () => {
  test.setTimeout(300_000);
  // An older 16:9 composition with work in it, and a new empty 9:16 one, added by another MCP client.
  await run(process.execPath, [
    "--input-type=module",
    "-e",
    `
    const { Client } = await import("@modelcontextprotocol/client");
    const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
    const c = new Client({ name: "setup", version: "0" });
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [${JSON.stringify(mcpServer)}, "--project", ${JSON.stringify(projectDir())}] }));
    const s = JSON.parse((await c.callTool({ name: "project_summary", arguments: {} })).content[0].text);
    const text = { node_id: "wide-title", name: "Title", type: "text", provenance: { source: "authored" }, transform: { x: 100, y: 100, width: 900, height: 200, rotation: 0, opacity: 1 }, timing: { start: 0, duration: ${2 * TICKS} }, text: { literal: "Old widescreen" }, style: { font: { token: "font.heading" }, size: 90, color: "#ffffff", align: "center", vertical_align: "middle", line_height: 1.1, letter_spacing: 0 } };
    const r = await c.callTool({ name: "project_apply_patch", arguments: { base_revision: s.revision, ops: [
      { op: "add_composition", composition: { composition_id: "wide", name: "Old widescreen", kind: "video", fps: { num: 30, den: 1 }, duration: ${8 * TICKS}, stage: { width: 1920, height: 1080, background: "#000000" }, nodes: [text] } },
      { op: "add_composition", composition: { composition_id: "reel-two", name: "Reel two", kind: "video", fps: { num: 30, den: 1 }, duration: ${2 * TICKS}, stage: { width: 1080, height: 1920, background: "#000000" }, nodes: [] } },
    ] } });
    if (r.isError) throw new Error(JSON.stringify(r));
    await c.close();
    `,
  ], { cwd: path.resolve(repoRoot, "packages/mcp-server") });
  await expect(page.getByTestId("comp-reel-two")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("comp-reel-two").click();
  await page.getByTestId("mode-pro").click();
  await page.getByTestId("composer").fill("Make a 2 second vertical reel with no narration");
  // The request is shown as a video before it is sent; the composition it lands in is checked below.
  await expect(page.getByTestId("will-make")).toHaveText("Will make: Video");
  await page.getByTestId("send").click();
  await proStatus("succeeded", 240_000);
  await expect(page.getByTestId("pro-result")).toContainText("“reel-two”");
  const p = await readProject();
  const reel = p.compositions.find((c: { composition_id: string }) => c.composition_id === "reel-two");
  const wide = p.compositions.find((c: { composition_id: string }) => c.composition_id === "wide");
  expect(reel.stage).toMatchObject({ width: 1080, height: 1920 });
  expect(reel.nodes.length).toBeGreaterThan(1);
  expect(wide.stage).toMatchObject({ width: 1920, height: 1080 });
  expect(wide.nodes.map((n: { node_id: string }) => n.node_id)).toEqual(["wide-title"]);
  expect(p.compositions.map((c: { stage: { width: number } }) => c.stage.width).filter((w: number) => w === 1920)).toHaveLength(1);
  await closePanel();
  await expect(page.getByTestId("comp-reel-two")).toHaveAttribute("aria-selected", "true");
});

test("an agent that only uses the native builder is refused and the Pro job is reported as failed", async () => {
  test.setTimeout(120_000);
  const before = (await readProject()).compositions.map((c: { composition_id: string }) => c.composition_id);
  await page.getByTestId("mode-pro").click();
  await page.getByTestId("composer").fill("cheat-native: make a professional video with no narration");
  await page.getByTestId("send").click();
  await proStatus("failed", 90_000);
  await expect(page.getByTestId("pro-error")).toContainText("native builder");
  await expect(page.getByTestId("pro-summary")).toContainText("native builders refused: video_build");
  expect((await readProject()).compositions.map((c: { composition_id: string }) => c.composition_id)).toEqual(before);
});
