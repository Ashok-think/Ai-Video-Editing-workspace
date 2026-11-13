// Smoke test of the real Electron app: main process, preload bridge,
// aivw-asset:// protocol, folder watcher and export utility process.
// Needs a display (use xvfb-run on Linux CI). Run: pnpm --filter @aivw/desktop test:electron
import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const run = promisify(execFile);
const appDir = path.resolve(import.meta.dirname, "..");
const mcpServer = path.resolve(appDir, "../../packages/mcp-server/dist/server.js");

let app: ElectronApplication;
let page: Page;
let userData: string;
const projectDir = () => path.join(userData, "projects", "launch-kit");
const readProject = async () => JSON.parse(await readFile(path.join(projectDir(), "project.json"), "utf8"));

test.beforeAll(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), "aivw-electron-"));
  const started = Date.now();
  app = await electron.launch({ args: [path.join(appDir, "out/main/index.js")], env: { ...process.env, AIVW_USER_DATA: userData } });
  page = await app.firstWindow();
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit", { timeout: 20_000 });
  test.info().annotations.push({ type: "startup_ms", description: String(Date.now() - started) });
});

test.afterAll(async () => {
  await app?.close();
});

test("renderer is sandboxed and has no Node access", async () => {
  const exposed = await page.evaluate(() => ({ require: typeof (globalThis as { require?: unknown }).require, process: typeof (globalThis as { process?: unknown }).process, bridge: typeof window.aivw }));
  expect(exposed).toEqual({ require: "undefined", process: "undefined", bridge: "object" });
});

test("project fonts load through the aivw-asset protocol", async () => {
  const families = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, ""));
  });
  expect(families.some((f) => f.startsWith("aivw-font-anton"))).toBe(true);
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

test("exports the reel as MP4 through the export utility process", async () => {
  await page.getByTestId("comp-reel").click();
  const started = Date.now();
  await page.getByTestId("export-mp4").click();
  await expect(page.getByTestId("notice")).toContainText("Exported", { timeout: 120_000 });
  test.info().annotations.push({ type: "mp4_export_ms", description: String(Date.now() - started) });
  const project = await readProject();
  const file = path.join(projectDir(), "exports", `reel-r${project.revision}.mp4`);
  expect((await stat(file)).size).toBeGreaterThan(10_000);
  const report = JSON.parse(await readFile(`${file}.report.json`, "utf8"));
  expect(report.frames).toBe(240);
});
