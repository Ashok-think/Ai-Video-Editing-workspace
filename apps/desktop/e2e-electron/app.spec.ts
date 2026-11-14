// Smoke test of the real Electron app: main process, preload bridge,
// layerstage-asset:// protocol, folder watcher and export utility process.
// Needs a display (use xvfb-run on Linux CI). Run: pnpm --filter @layerstage/desktop test:electron
import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const run = promisify(execFile);
const appDir = path.resolve(import.meta.dirname, "..");
const mcpServer = path.resolve(appDir, "../../packages/mcp-server/dist/server.js");
const repoRoot = path.resolve(appDir, "../..");
// A scripted ACP agent stands in for Claude Code so CI can exercise the real
// chat → ACP → LayerStage MCP → project path without an account.
const mockAgent = `"${process.execPath}" "${path.join(repoRoot, "node_modules/tsx/dist/cli.mjs")}" "${path.join(repoRoot, "packages/agents/test/mock-agent.ts")}"`;

let app: ElectronApplication;
let page: Page;
let userData: string;
const projectDir = () => path.join(userData, "projects", "launch-kit");
const readProject = async () => JSON.parse(await readFile(path.join(projectDir(), "project.json"), "utf8"));

test.beforeAll(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), "layerstage-electron-"));
  const started = Date.now();
  const env = { ...process.env, LAYERSTAGE_USER_DATA: userData, LAYERSTAGE_AGENT_CLAUDE: mockAgent } as Record<string, string>;
  // LAYERSTAGE_APP_EXECUTABLE points at an installed or unpacked build (for example
  // release/linux-unpacked/layerstage) to smoke-test the packaged app instead of out/.
  const executable = process.env.LAYERSTAGE_APP_EXECUTABLE;
  app = executable
    ? await electron.launch({ executablePath: executable, args: [], env })
    : await electron.launch({ args: [path.join(appDir, "out/main/index.js")], env });
  page = await app.firstWindow();
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit", { timeout: 20_000 });
  test.info().annotations.push({ type: "startup_ms", description: String(Date.now() - started) });
});

test.afterAll(async () => {
  if (!app) return;
  // Never let a hung shutdown hide the real test result.
  const closed = await Promise.race([app.close().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 15_000))]);
  if (!closed) {
    console.warn("Electron did not close within 15 s; killing it and its helper processes");
    const pid = app.process().pid;
    // Playwright starts Electron as a process-group leader on macOS and Linux. Chromium
    // helpers (zygote, GPU) keep the test runner's pipes open unless the whole group goes.
    if (pid && process.platform !== "win32") {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        app.process().kill("SIGKILL");
      }
    } else app.process().kill("SIGKILL");
  }
});

test("renderer is sandboxed and has no Node access", async () => {
  const exposed = await page.evaluate(() => ({ require: typeof (globalThis as { require?: unknown }).require, process: typeof (globalThis as { process?: unknown }).process, bridge: typeof window.layerstage }));
  expect(exposed).toEqual({ require: "undefined", process: "undefined", bridge: "object" });
});

test("project fonts load through the layerstage-asset protocol", async () => {
  const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")));
  await expect.poll(async () => (await loaded()).some((f) => f.startsWith("layerstage-font-anton")), { timeout: 15_000 }).toBe(true);
});

test("an editor edit is saved to project.json", async () => {
  await page.getByTestId("layer-poster-headline").click();
  await page.getByTestId("text-content").fill("Saved by the desktop app");
  await page.getByTestId("text-content").blur();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const project = await readProject();
  expect(project.revision).toBe(1);
  expect(project.variables.headline.value).toBe("Saved by the desktop app");
});

test("an MCP agent edit on the same folder appears in the open editor", async () => {
  await run(process.execPath, [
    "--input-type=module",
    "-e",
    `
    const { Client } = await import("@modelcontextprotocol/client");
    const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
    const c = new Client({ name: "smoke", version: "0" });
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [${JSON.stringify(mcpServer)}, "--project", ${JSON.stringify(projectDir())}] }));
    const r = await c.callTool({ name: "variable_set", arguments: { name: "headline", value: "Written by an agent" } });
    if (r.isError) throw new Error(JSON.stringify(r));
    await c.close();
    `,
  ], { cwd: path.resolve(appDir, "../../packages/mcp-server") });
  await expect(page.getByTestId("notice")).toContainText("outside the editor", { timeout: 10_000 });
  await expect(page.getByTestId("text-content")).toHaveValue("Written by an agent");
});

test("the agent chat drives an ACP agent that edits the project through the bundled MCP server", async () => {
  await page.getByTestId("agent-picker").click();
  await page.getByTestId("agent-claude").click();
  await page.getByTestId("composer").fill("headline: Written over ACP");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("agent-reply").last()).toContainText("Written over ACP", { timeout: 60_000 });
  await expect(page.getByTestId("steps-toggle").last()).toContainText("2 steps");
  expect((await readProject()).variables.headline.value).toBe("Written over ACP");
});

test("video and audio stream through the asset protocol with byte ranges", async () => {
  const ranged = await page.evaluate(async () => {
    const r = await fetch("layerstage-asset://project/assets/motion-loop.webm", { headers: { Range: "bytes=0-99" } });
    return { status: r.status, length: (await r.arrayBuffer()).byteLength, range: r.headers.get("content-range"), type: r.headers.get("content-type") };
  });
  expect(ranged.status).toBe(206);
  expect(ranged.length).toBe(100);
  expect(ranged.range).toMatch(/^bytes 0-99\/\d+$/);
  expect(ranged.type).toBe("video/webm");
  await page.getByTestId("comp-reel").click();
  // The music waveform is decoded from the file served by the protocol.
  await expect(page.getByTestId("wave-reel-music")).toHaveAttribute("data-ready", "1", { timeout: 20_000 });
});

test("exports the reel as MP4 through the export utility process", async () => {
  const consoleLines: string[] = [];
  page.on("console", (m) => consoleLines.push(`[${m.type()}] ${m.text()}`));
  app.process().stderr?.on("data", (d: Buffer) => consoleLines.push(`[main] ${d.toString().trim()}`));
  // Clear the previous test's notice so the next one we read is the export result.
  const dismiss = page.getByTestId("notice").getByRole("button", { name: "Dismiss" });
  if (await dismiss.isVisible()) await dismiss.click();

  await page.getByTestId("comp-reel").click();
  await page.getByTestId("export-menu").click();
  await expect(page.getByTestId("export-mp4")).toBeEnabled();
  const started = Date.now();
  await page.getByTestId("export-mp4").click();
  const notice = page.getByTestId("notice");
  await expect(notice).toBeVisible({ timeout: 120_000 });
  const text = (await notice.textContent()) ?? "";
  expect(text, `Export notice: ${text}\n${consoleLines.join("\n")}`).toContain("Exported");
  test.info().annotations.push({ type: "mp4_export_ms", description: String(Date.now() - started) });
  const project = await readProject();
  const file = path.join(projectDir(), "exports", `reel-r${project.revision}.mp4`);
  expect((await stat(file)).size).toBeGreaterThan(10_000);
  const report = JSON.parse(await readFile(`${file}.report.json`, "utf8"));
  expect(report.frames).toBe(240);
  // The background video is decoded and the music bed and whoosh are mixed in.
  expect(report.audio).toEqual({ clips: 2, encoder: "aac" });
});
