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
  const env = { ...process.env, LAYERSTAGE_USER_DATA: userData, LAYERSTAGE_PROJECTS_DIR: path.join(userData, "Documents"), LAYERSTAGE_AGENT_CLAUDE: mockAgent } as Record<string, string>;
  // LAYERSTAGE_APP_EXECUTABLE points at an installed or unpacked build (for example
  // release/linux-unpacked/layerstage) to smoke-test the packaged app instead of out/.
  const executable = process.env.LAYERSTAGE_APP_EXECUTABLE;
  app = executable
    ? await electron.launch({ executablePath: executable, args: [], env })
    : await electron.launch({ args: [path.join(appDir, "out/main/index.js")], env });
  page = await app.firstWindow();
  // The app opens on the home screen; the example is always listed.
  await expect(page.getByTestId("home")).toBeVisible({ timeout: 20_000 });
  test.info().annotations.push({ type: "startup_ms", description: String(Date.now() - started) });
  await page.getByTestId("project-Launch kit").getByRole("button").first().click();
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit", { timeout: 20_000 });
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
  // Earlier tests let agents edit the shared headline, so the reel is disclosed as AI-assisted and labelled.
  expect(report.credits.ai_involved).toBe(true);
  expect(report.credits.text).toMatch(/^Created with LayerStage\. AI-assisted by /);
  expect(report.credits.label).toBe("Made with AI · LayerStage");
  const history = (await readFile(path.join(projectDir(), "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l).actor);
  expect(history).toContain("desktop-editor");
  expect(history.some((a: string) => a.startsWith("mcp:"))).toBe(true);
});

test("the background video is painted in the desktop app", async () => {
  const dismiss = page.getByTestId("notice").getByRole("button", { name: "Dismiss" });
  if (await dismiss.isVisible()) await dismiss.click();
  await page.getByTestId("comp-reel").click();
  const image = () => page.getByTestId("stage-canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  // Scrub to 5 s and wait for the decoded frame to settle.
  const ruler = (await page.getByTestId("ruler").boundingBox())!;
  const accent = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  await page.mouse.click(accent.x + (accent.width / 8) * 5 + 1, ruler.y + ruler.height / 2);
  let last = "";
  await expect.poll(async () => {
    const now = await image();
    const same = now === last;
    last = now;
    return same;
  }, { timeout: 15_000 }).toBe(true);
  await page.getByTestId("clip-reel-background").scrollIntoViewIfNeeded();
  await page.getByTestId("layer-reel-background").hover();
  await page.getByTestId("layer-reel-background").getByRole("button", { name: "Hide layer" }).click();
  await expect.poll(image, { timeout: 10_000 }).not.toBe(last);
});

test("the Connections page shows each agent and the MCP command for this project", async () => {
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-tab-connections").click();
  // The scripted agent stands in for Claude Code (LAYERSTAGE_AGENT_CLAUDE), so it counts as ready.
  await expect(page.getByTestId("connection-claude")).toContainText("Ready");
  const snippet = await page.getByTestId("snippet-claude-desktop").locator("pre").textContent();
  const config = JSON.parse(snippet!);
  expect(config.mcpServers.layerstage.env).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
  expect(config.mcpServers.layerstage.args).toContain(projectDir());
  await page.keyboard.press("Escape");
});

test("New video on the home screen creates a project folder and opens it", async () => {
  await page.getByTestId("go-home").click();
  await expect(page.getByTestId("project-Launch kit")).toBeVisible();
  await page.getByTestId("new-video-16:9").click();
  await expect(page.getByTestId("project-name")).toHaveText("Untitled video");
  const dir = path.join(userData, "Documents", "untitled-video");
  const created = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  expect([created.compositions[0].kind, created.compositions[0].stage.width]).toEqual(["video", 1920]);
  expect((await stat(path.join(dir, "assets", "Anton-Regular.ttf"))).size).toBeGreaterThan(1000);
  // Back on home, it is listed first with its size.
  await page.getByTestId("go-home").click();
  await expect(page.getByTestId("project-Untitled video")).toContainText(/\d(\.\d)? (KB|MB)/);
});
