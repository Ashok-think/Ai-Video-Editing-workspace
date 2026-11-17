// Pro Mode in the real Electron app: an agent's production package (footage,
// an HTML/Canvas creative scene with three parameters, a title, music and a
// sound effect) is imported through the LayerStage MCP server, the person edits
// it on the timeline (title text, footage replaced, scene parameter changed and
// rerendered by the sandboxed renderer, music volume), exports an MP4 with the
// edits, restarts the app and finds every edit still there.
// Run: pnpm --filter @layerstage/desktop exec playwright test -c playwright.electron.config.ts pro-production
import { execFile, spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const run = promisify(execFile);
const appDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(appDir, "../..");
const mcpServer = path.join(repoRoot, "packages/mcp-server/dist/server.js");
const ffmpeg = path.join(appDir, "node_modules/ffmpeg-static/ffmpeg" + (process.platform === "win32" ? ".exe" : ""));
const electronExe = createRequire(import.meta.url)("electron") as unknown as string;

let userData: string;
let media: string;

const gen = (args: string[]) =>
  new Promise<void>((resolve, reject) => {
    const c = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const env = { ...process.env, LAYERSTAGE_USER_DATA: userData, LAYERSTAGE_PROJECTS_DIR: path.join(userData, "Documents"), LAYERSTAGE_NO_UPDATES: "1" } as Record<string, string>;
  // LAYERSTAGE_APP_EXECUTABLE tests an installed or unpacked build instead of out/.
  const executable = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = executable ? await electron.launch({ executablePath: executable, args: [], env }) : await electron.launch({ args: [path.join(appDir, "out/main/index.js")], env });
  const page = await app.firstWindow();
  await expect(page.getByTestId("home")).toBeVisible({ timeout: 20_000 });
  return { app, page };
}

/** Mean colour of a frame of a video at `t` seconds (top-left area, away from titles). */
async function colourAt(file: string, t: number): Promise<[number, number, number]> {
  const { stdout } = await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "crop=iw/4:ih/8:0:0,scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { encoding: "buffer" } as never);
  const b = stdout as unknown as Buffer;
  return [b[0]!, b[1]!, b[2]!];
}

const SCENE = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:360px;height:640px;overflow:hidden}</style></head>
<body><canvas id="c" width="360" height="640"></canvas><script>
const P = Object.assign({ background: "#202040", count: 30, speed: 1 }, JSON.parse(decodeURIComponent(location.hash.replace(/^#params=/, "") || "%7B%7D")));
const g = document.getElementById("c").getContext("2d");
function draw(t) {
  g.fillStyle = P.background; g.fillRect(0, 0, 360, 640);
  for (let i = 0; i < P.count; i++) { const a = i * 2.4 + t * P.speed; g.fillStyle = "rgba(255,255,255,0.5)"; g.beginPath(); g.arc(180 + Math.cos(a) * (60 + i * 3), 400 + Math.sin(a) * (60 + i * 3), 4, 0, 7); g.fill(); }
}
window.layerstage = { duration: 3, seek: draw };
draw(0);
</script></body></html>`;

test.beforeAll(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), "layerstage-pro-"));
  media = await mkdtemp(path.join(os.tmpdir(), "layerstage-pro-media-"));
  await gen(["-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(media, "street.mp4")]);
  await gen(["-f", "lavfi", "-i", "color=c=0xffcc00:size=360x640:rate=30:duration=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(media, "replacement.mp4")]);
  await gen(["-f", "lavfi", "-i", "aevalsrc=0.5*sin(2*PI*220*t):s=44100:d=10", "-c:a", "libmp3lame", path.join(media, "song.mp3")]);
});

test("an agent's production package becomes an editable, rerenderable project that survives a restart", async () => {
  test.setTimeout(420_000);
  let { app, page } = await launch();
  await page.getByTestId("new-video").click();
  await expect(page.getByTestId("project-name")).toHaveText("Untitled video", { timeout: 20_000 });
  const dir = path.join(userData, "Documents", "untitled-video");

  // The agent's workspace inside the project, as production_workspace makes it.
  const ws = path.join(dir, "creative", "workspace", "job-test");
  await mkdir(path.join(ws, "media"), { recursive: true });
  await mkdir(path.join(ws, "scenes", "field"), { recursive: true });
  await cp(path.join(media, "street.mp4"), path.join(ws, "media", "street.mp4"));
  await cp(path.join(media, "song.mp3"), path.join(ws, "media", "song.mp3"));
  await cp(path.join(repoRoot, "packages/sfx/files/impact.wav"), path.join(ws, "media", "impact.wav"));
  await writeFile(path.join(ws, "scenes", "field", "index.html"), SCENE);
  await writeFile(
    path.join(ws, "manifest.json"),
    JSON.stringify({
      format: "layerstage.production",
      version: 1,
      title: "Pro test reel",
      stage: { width: 360, height: 640, fps: 30 },
      duration: 6,
      producer: { agent: "test-agent", tools: ["html+canvas"] },
      sources: [
        { id: "street", kind: "video", path: "media/street.mp4", role: "footage" },
        { id: "song", kind: "audio", path: "media/song.mp3", role: "music" },
        { id: "impact", kind: "audio", path: "media/impact.wav", role: "sfx", license: "CC0" },
      ],
      scenes: [
        { id: "open", name: "Street", type: "footage", start: 0, duration: 3, source: "street", source_start: 0.5 },
        { id: "field", name: "Orbit field", type: "creative", renderer: "html", start: 3, duration: 3, source_dir: "scenes/field", entry: "index.html", technique: "html+canvas", params: [
          { key: "background", label: "Background", type: "color", default: "#202040" },
          { key: "count", label: "Dots", type: "number", default: 30, min: 5, max: 120, step: 1 },
          { key: "speed", label: "Speed", type: "number", default: 1, min: 0.1, max: 4, step: 0.1 },
        ] },
      ],
      texts: [{ id: "title", role: "title", text: "Your footage leads", start: 0.2, duration: 2.6 }],
      audio: [
        { id: "music", source: "song", role: "music", start: 0, duration: 6, volume: 0.8, fade_out: 1 },
        { id: "hit", source: "impact", role: "sfx", start: 3, duration: 1.5 },
      ],
    }),
  );

  // The agent imports through the LayerStage MCP server; the open editor picks the change up.
  // An installed build renders scenes with its own executable.
  const renderer = JSON.stringify(process.env.LAYERSTAGE_APP_EXECUTABLE ? [process.env.LAYERSTAGE_APP_EXECUTABLE] : [electronExe, appDir]);
  await run(process.execPath, [
    "--input-type=module",
    "-e",
    `
    const { Client } = await import("@modelcontextprotocol/client");
    const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
    const c = new Client({ name: "test-agent", version: "0" });
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [${JSON.stringify(mcpServer)}, "--project", ${JSON.stringify(dir)}], env: { ...process.env, LAYERSTAGE_SCENE_RENDERER: ${JSON.stringify(renderer)} } }));
    const r = await c.callTool({ name: "production_import", arguments: { workspace: ${JSON.stringify(ws)} } }, undefined, { timeout: 300000 });
    if (r.isError) throw new Error(r.content[0].text);
    await c.close();
    `,
  ], { cwd: path.join(repoRoot, "packages/mcp-server"), timeout: 300_000 });

  const read = async () => JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  const imported = await read();
  const comp = imported.compositions[0];
  expect(comp.name).toBe("Pro test reel");
  const id = (suffix: string) => comp.nodes.find((n: { node_id: string }) => n.node_id.endsWith(suffix)).node_id as string;
  const [streetId, fieldId, titleId, musicId, hitId] = [id("-open"), id("-field"), id("-title"), id("-music"), id("-hit")];
  await expect(page.getByTestId(`clip-${fieldId}`)).toBeVisible({ timeout: 20_000 });
  for (const n of [streetId, titleId, musicId, hitId]) await expect(page.getByTestId(`clip-${n}`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("1-imported-timeline.png") });

  // 1. Title text, as a person edits it.
  await page.getByTestId(`layer-${titleId}`).click();
  await page.getByTestId("text-content").fill("Edited title");
  await page.getByTestId("text-content").blur();
  await expect.poll(async () => (await read()).compositions[0].nodes.find((n: { node_id: string }) => n.node_id === titleId).text.literal).toBe("Edited title");

  // 2. Replace the footage with another file.
  await page.getByTestId(`layer-${streetId}`).click();
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog;
  }, path.join(media, "replacement.mp4"));
  await page.getByTestId("media-replace-file").click();
  await expect.poll(async () => (await read()).compositions[0].nodes.find((n: { node_id: string }) => n.node_id === streetId).asset_id).toBe("replacement");

  // 3. Scene parameter: new background colour, rerendered by the sandboxed renderer.
  await page.getByTestId(`layer-${fieldId}`).click();
  await expect(page.getByTestId("scene-label")).toContainText("html+canvas");
  await page.getByTestId("scene-param-background").locator("input").fill("#00c040");
  await page.getByTestId("scene-param-count").locator("input").fill("80");
  const beforeAsset = (await read()).compositions[0].nodes.find((n: { node_id: string }) => n.node_id === fieldId).asset_id;
  await page.getByTestId("scene-rerender").click();
  await expect(page.getByTestId("scene-message")).toContainText("Only this scene changed", { timeout: 120_000 });
  const afterScene = await read();
  const sceneNode = afterScene.compositions[0].nodes.find((n: { node_id: string }) => n.node_id === fieldId);
  expect(sceneNode.asset_id).not.toBe(beforeAsset);
  await page.screenshot({ path: test.info().outputPath("2-scene-settings.png") });

  // 4. Music volume.
  await page.getByTestId(`layer-${musicId}`).click();
  const vol = page.getByTestId("media-volume");
  await vol.fill("40");
  await vol.press("Enter");
  await expect.poll(async () => (await read()).compositions[0].nodes.find((n: { node_id: string }) => n.node_id === musicId).volume).toBe(0.4);

  // Every edit is its own desktop-editor revision; the SFX and other nodes are untouched.
  const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  const mine = history.filter((h: { actor: string }) => h.actor === "desktop-editor").map((h: { nodes: string[] }) => h.nodes.join(","));
  expect(mine).toEqual(expect.arrayContaining([titleId, streetId, fieldId, musicId]));
  expect(history.some((h: { actor: string }) => h.actor === "mcp:test-agent")).toBe(true);
  const hitNow = (await read()).compositions[0].nodes.find((n: { node_id: string }) => n.node_id === hitId);
  expect(hitNow).toEqual(comp.nodes.find((n: { node_id: string }) => n.node_id === hitId));

  // 5. Export includes the edits: the replaced footage (yellow) and the rerendered scene (green).
  await page.getByTestId("export-menu").click();
  await page.getByTestId("export-mp4").click();
  await expect(page.getByTestId("notice")).toContainText("Exported", { timeout: 180_000 });
  const rev = (await read()).revision;
  const out = path.join(dir, "exports", `${comp.composition_id}-r${rev}.mp4`);
  const report = JSON.parse(await readFile(`${out}.report.json`, "utf8"));
  expect(report.frames).toBe(180);
  expect(report.audio.clips).toBe(2);
  const [r1, g1, b1] = await colourAt(out, 1.5);
  expect(r1).toBeGreaterThan(180);
  expect(g1).toBeGreaterThan(150);
  expect(b1).toBeLessThan(90);
  const [r2, g2, b2] = await colourAt(out, 4.5);
  expect(g2).toBeGreaterThan(r2 + 60);
  expect(g2).toBeGreaterThan(b2 + 30);

  // 6. Restart: the project reopens with every edit and the scene's new settings.
  await app.close();
  ({ app, page } = await launch());
  await page.getByTestId("project-Untitled video").getByRole("button").first().click();
  await expect(page.getByTestId("project-name")).toHaveText("Untitled video", { timeout: 20_000 });
  await page.getByTestId(`layer-${fieldId}`).click();
  await expect(page.getByTestId("scene-param-background").locator("input")).toHaveValue("#00c040");
  await expect(page.getByTestId("scene-param-count").locator("input")).toHaveValue("80");
  const reopened = (await read()).compositions[0].nodes;
  expect(reopened.find((n: { node_id: string }) => n.node_id === titleId).text.literal).toBe("Edited title");
  expect(reopened.find((n: { node_id: string }) => n.node_id === streetId).asset_id).toBe("replacement");
  expect(reopened.find((n: { node_id: string }) => n.node_id === musicId).volume).toBe(0.4);
  await page.screenshot({ path: test.info().outputPath("3-after-restart.png") });
  await app.close();
});
