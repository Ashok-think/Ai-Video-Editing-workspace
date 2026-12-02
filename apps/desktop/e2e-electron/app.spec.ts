// Smoke test of the real Electron app: main process, preload bridge,
// layerstage-asset:// protocol, folder watcher and export utility process.
// Needs a display (use xvfb-run on Linux CI). Run: pnpm --filter @layerstage/desktop test:electron
import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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
  const env = { ...process.env, LAYERSTAGE_USER_DATA: userData, LAYERSTAGE_PROJECTS_DIR: path.join(userData, "Documents"), LAYERSTAGE_AGENT_CLAUDE: mockAgent, LAYERSTAGE_NO_UPDATES: "1" } as Record<string, string>;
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

test("Test really starts the agent; the Claude Desktop setup really connects to the open project", async () => {
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-tab-connections").click();
  // The scripted agent stands in for Claude Code (LAYERSTAGE_AGENT_CLAUDE).
  await page.getByTestId("test-claude").click();
  await expect(page.getByTestId("connection-claude")).toContainText("Ready", { timeout: 60_000 });
  await expect(page.getByTestId("connection-claude").getByTestId("test-result")).toContainText("started and connected");

  // The by-hand Claude Desktop entry runs LayerStage's own program in follow mode.
  await page.getByTestId("manual-setup").click();
  const config = JSON.parse((await page.getByTestId("snippet-claude-desktop").locator("pre").textContent())!);
  const server = config.mcpServers.layerstage as { command: string; args: string[]; env: Record<string, string> };
  expect(server.env).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
  expect(server.args).toContain("--follow");
  await page.keyboard.press("Escape");

  // Start that exact command the way Claude Desktop would, and edit through it.
  await run(process.execPath, [
    "--input-type=module",
    "-e",
    `
    const { Client } = await import("@modelcontextprotocol/client");
    const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
    const s = ${JSON.stringify(server)};
    const c = new Client({ name: "claude-ai", version: "0" });
    await c.connect(new StdioClientTransport({ command: s.command, args: s.args, env: { ...process.env, ...s.env } }));
    const r = await c.callTool({ name: "variable_set", arguments: { name: "subhead", value: "Via the Claude Desktop entry" } });
    if (r.isError) throw new Error(JSON.stringify(r));
    await c.close();
    `,
  ], { cwd: path.resolve(appDir, "../../packages/mcp-server") });
  expect((await readProject()).variables.subhead.value).toBe("Via the Claude Desktop entry");
});

test("an OpenAI-compatible API: check, pick a model, save, and edit from the chat with a skill", async () => {
  // A fake provider: lists two models, then plays a short scripted conversation.
  const requests: { auth?: string; body: { model: string; messages: { role: string; content: unknown }[] } }[] = [];
  const script = [
    { content: null, tool_calls: [{ id: "a1", type: "function", function: { name: "variable_set", arguments: JSON.stringify({ name: "cta", value: "Made by an API model" }) } }] },
    { content: "Changed the call to action in LayerStage. Every layer stays editable." },
  ];
  const provider = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
      if (req.headers.authorization !== "Bearer sk-layerstage-test") return send(401, { error: { message: "bad key" } });
      if (req.url === "/v1/models") return send(200, { data: [{ id: "tool-model" }, { id: "other-model" }] });
      if (req.url === "/v1/chat/completions") {
        requests.push({ ...(req.headers.authorization ? { auth: req.headers.authorization } : {}), body: JSON.parse(body) });
        return send(200, { choices: [{ message: script.shift() ?? { content: "done" } }] });
      }
      send(404, {});
    });
  });
  await new Promise<void>((r) => provider.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
  try {
    // A skill that every agent should get.
    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-tab-skills").click();
    await page.getByTestId("skill-write").click();
    await page.getByTestId("skill-text").fill("---\nname: test-voice\ndescription: Tone for tests\n---\n\nWrite in a calm voice.");
    await page.getByTestId("skill-save").click();
    await expect(page.getByTestId("skill-test-voice")).toBeVisible();
    expect(await readFile(path.join(userData, "skills", "test-voice.md"), "utf8")).toContain("Write in a calm voice.");

    await page.getByTestId("settings-tab-api").click();
    await page.getByTestId("add-provider").click();
    await page.getByTestId("provider-url").fill(base); // without /v1: LayerStage finds it
    await page.getByTestId("provider-key").fill("sk-layerstage-test");
    await page.getByTestId("provider-check").click();
    await expect(page.getByTestId("provider-form").getByTestId("test-result")).toContainText("2 models available");
    await expect(page.getByTestId("provider-url")).toHaveValue(`${base}/v1`);
    await page.getByTestId("model-list").getByText("tool-model").click();
    await page.getByTestId("provider-name").fill("Fake API");
    await page.getByTestId("provider-save").click();
    await expect(page.getByTestId("provider-Fake API")).toContainText("tool-model");
    // The key is not in the settings file in plain text.
    expect(await readFile(path.join(userData, "providers.json"), "utf8")).not.toContain("sk-layerstage-test");
    await page.getByTestId("provider-Fake API").getByRole("button", { name: "Use in chat" }).click();

    await page.getByTestId("composer").fill("Change the call to action");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("agent-reply").last()).toContainText("Every layer stays editable", { timeout: 30_000 });
    expect((await readProject()).variables.cta.value).toBe("Made by an API model");
    const first = requests[0]!;
    expect(first.auth).toBe("Bearer sk-layerstage-test");
    expect(first.body.model).toBe("tool-model");
    expect(String(first.body.messages[0]!.content)).toContain("Write in a calm voice.");
    const history = (await readFile(path.join(projectDir(), "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l).actor);
    expect(history).toContain("mcp:tool-model via Fake API");
  } finally {
    provider.close();
  }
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

test("an added MCP server is tested, its key stays hidden, and the chat agent gets it", async () => {
  const serverJs = path.join(repoRoot, "packages/mcp-server/dist/server.js");
  // The test before ends on the home screen: open the example, which the chat works on.
  await page.getByTestId("project-Launch kit").getByRole("button").first().click();
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit");
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-tab-mcp").click();
  await page.getByTestId("add-mcp-server").click();
  await page.getByTestId("mcp-name").fill("Voice");
  // Any stdio MCP server will do; LayerStage's own stands in for a generator here.
  await page.getByTestId("mcp-command").fill(`"${process.execPath}" "${serverJs}" --project "${projectDir()}"`);
  await page.getByTestId("mcp-secrets").fill("VOICE_API_KEY=secret-123");
  await page.getByTestId("mcp-save").click();
  const row = page.getByTestId("mcp-server-voice");
  await expect(row.getByTestId("test-result")).toContainText("Connected", { timeout: 60_000 });
  await expect(row.getByTestId("test-result")).toContainText("media_import");
  // Saved encrypted (or kept in memory only when the OS key store is unavailable), never in plain text.
  expect(await readFile(path.join(userData, "mcp-servers.json"), "utf8")).not.toContain("secret-123");
  await page.keyboard.press("Escape");

  // Changing servers starts a new conversation that includes the server. An earlier test
  // left an API model selected in the chat, so pick the scripted Claude Code agent again.
  await page.getByTestId("agent-picker").click();
  await page.getByTestId("agent-claude").click();
  await page.getByTestId("composer").fill("servers");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("agent-reply").last()).toContainText("layerstage:stdio,voice:stdio", { timeout: 60_000 });
});

test("the update checker reports its state and stays off when told to", async () => {
  const { version } = JSON.parse(await readFile(path.join(appDir, "package.json"), "utf8")) as { version: string };
  const state = await page.evaluate(() => window.layerstage!.updateState());
  expect(state).toMatchObject({ status: "off", current: version });
  // Checking does nothing while updates are off: no network, no error.
  expect((await page.evaluate(() => window.layerstage!.checkForUpdates())).status).toBe("off");
});

test("Setup Center checks this computer and installs nothing by itself", async () => {
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-tab-setup").click();
  for (const id of ["ffmpeg", "codex", "claude", "elevenlabs", "whisper", "python", "speech", "earshot", "sounds"]) {
    await expect(page.getByTestId(`setup-${id}`)).not.toHaveAttribute("data-state", "checking", { timeout: 90_000 });
    await expect(page.getByTestId(`setup-detail-${id}`)).not.toBeEmpty();
    await expect(page.getByTestId(`setup-progress-${id}`)).toHaveCount(0);
  }
  // This run exported an MP4 above, so FFmpeg is here and its row is green.
  await expect(page.getByTestId("setup-ffmpeg")).toHaveAttribute("data-state", "installed");
  await expect(page.getByTestId("setup-install-ffmpeg")).toHaveCount(0);
  // The main process checks only ids it knows.
  await expect(page.evaluate(() => window.layerstage!.setupInstall("calc.exe" as never))).rejects.toThrow(/Unknown item/);
  await page.keyboard.press("Escape");
});

test("duplicating and renaming a project on disk", async () => {
  const copy = await page.evaluate((dir) => window.layerstage!.duplicateProject(dir), projectDir());
  // A copy of the example goes to the projects folder, not into app data.
  expect(path.dirname(copy)).toBe(path.join(userData, "Documents"));
  const copied = JSON.parse(await readFile(path.join(copy, "project.json"), "utf8"));
  expect(copied.name).toBe(`${(await readProject()).name} copy`);
  expect(copied.project_id).not.toBe((await readProject()).project_id);
  expect(await page.evaluate((dir) => window.layerstage!.renameProject(dir, "Renamed copy"), copy)).toBe("Renamed copy");
  expect(JSON.parse(await readFile(path.join(copy, "project.json"), "utf8")).name).toBe("Renamed copy");
  // Only folders in the projects list can be changed.
  await expect(page.evaluate(() => window.layerstage!.renameProject("/etc", "x"))).rejects.toThrow(/not in the projects list/);
});
