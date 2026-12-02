/**
 * Screenshots of the real app for the website (apps/website/public/media/app).
 * Skipped unless LAYERSTAGE_WEBSITE_SHOTS names an output folder. Run it on the
 * packaged build so the pictures show what people install:
 *
 *   set LAYERSTAGE_APP_EXECUTABLE=<release>\win-unpacked\LayerStage.exe
 *   set LAYERSTAGE_WEBSITE_SHOTS=<folder>
 *   set LAYERSTAGE_SHOT_PROJECTS=<folder with project folders to copy in>
 *   pnpm exec playwright test -c playwright.electron.config.ts e2e-electron/website-shots.spec.ts
 *
 * The projects are copies of real LayerStage projects; nothing is staged or drawn over.
 */
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const out = process.env.LAYERSTAGE_WEBSITE_SHOTS;
const sources = process.env.LAYERSTAGE_SHOT_PROJECTS;
const desktop = path.resolve(import.meta.dirname, "..");
test.skip(!out || !sources, "Set LAYERSTAGE_WEBSITE_SHOTS and LAYERSTAGE_SHOT_PROJECTS to take the website screenshots.");
test.setTimeout(240_000);

const SIZE = { width: 1600, height: 1000 };

async function launch(env: NodeJS.ProcessEnv, record?: string): Promise<{ app: ElectronApplication; page: Page }> {
  const executablePath = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = await electron.launch({
    // Screenshots keep the display's scale (sharper); the recording uses 1 so its frames match SIZE.
    ...(executablePath ? { executablePath, args: record ? ["--force-device-scale-factor=1"] : [] } : { args: [...(record ? ["--force-device-scale-factor=1"] : []), path.join(desktop, "out/main/index.js")] }),
    env,
    ...(record ? { recordVideo: { dir: record, size: SIZE } } : {}),
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size.width, size.height), SIZE);
  await page.waitForFunction(() => Boolean(window.layerstage));
  return { app, page };
}

/** Lets fonts, thumbnails and the canvas settle before a picture. */
async function settle(page: Page, ms = 1200): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.mouse.move(SIZE.width - 4, SIZE.height - 4);
  await settle(page);
  await page.screenshot({ path: path.join(out!, `${name}.png`) });
}

test("first run: the Setup Center on a computer with nothing installed", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-shots-fresh-"));
  // A new computer: no FFmpeg, Python, agents or speech tools on PATH or in the profile.
  // Windows' own app aliases stay (winget lives there on Windows 10 and 11; the python.exe there is the Store placeholder).
  const windowsApps = path.join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WindowsApps");
  const { app, page } = await launch({
    ...process.env,
    PATH: [path.join(process.env.SystemRoot ?? "C:\\Windows", "System32"), process.env.SystemRoot ?? "C:\\Windows", windowsApps].join(path.delimiter),
    LOCALAPPDATA: path.join(dir, "local"),
    LAYERSTAGE_FFMPEG: "",
    LAYERSTAGE_PYTHON: "",
    LAYERSTAGE_USER_DATA: path.join(dir, "user"),
    LAYERSTAGE_PROJECTS_DIR: path.join(dir, "projects"),
    LAYERSTAGE_NO_UPDATES: "1",
  });
  try {
    await page.getByTestId("home-setup").click();
    for (const id of ["ffmpeg", "codex", "claude", "elevenlabs", "whisper", "python", "speech", "earshot", "sounds"]) {
      await expect(page.getByTestId(`setup-${id}`)).not.toHaveAttribute("data-state", "checking", { timeout: 90_000 });
    }
    await expect(page.getByTestId("setup-status-ffmpeg")).toHaveText("Missing · needed to export");
    await shot(page, "setup-center-first-run");
  } finally {
    await app.close();
  }
});

const PICKS: { folder: string; name: string }[] = [
  { folder: "untitled-video", name: "How was Earth born" },
  { folder: "studio-video-2", name: "How sunlight becomes electricity" },
  { folder: "swiss-grid", name: "Design week poster" },
  { folder: "untitled-poster-4", name: "Sunday yoga poster" },
  { folder: "studio-video-3", name: "From code to rockets" },
];

/** Copies of the real projects in a fresh profile, named through the app's own rename. */
async function workspace(prefix: string, record?: string): Promise<{ app: ElectronApplication; page: Page; projects: string; open(name: string): Promise<void>; home(): Promise<void> }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  const projects = path.join(dir, "projects");
  const user = path.join(dir, "user");
  await mkdir(user, { recursive: true });
  for (const p of PICKS) await cp(path.join(sources!, p.folder), path.join(projects, p.folder), { recursive: true, filter: (src) => !/[\\/](exports|history\.jsonl|project\.lock)$/.test(src) });
  await writeFile(path.join(user, "recent.json"), JSON.stringify(PICKS.map((p, i) => ({ dir: path.join(projects, p.folder), opened_at: new Date(Date.now() - i * 3_600_000).toISOString() })), null, 2));
  const { app, page } = await launch({ ...process.env, LAYERSTAGE_USER_DATA: user, LAYERSTAGE_PROJECTS_DIR: projects, LAYERSTAGE_NO_UPDATES: "1" }, record);
  for (const p of PICKS) await page.evaluate(([d, n]) => window.layerstage!.renameProject(d!, n!), [path.join(projects, p.folder), p.name]);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.layerstage));
  const open = async (name: string) => {
    await page.getByTestId(`project-${name}`).getByRole("button").first().click();
    await settle(page, 2500);
  };
  const home = async () => {
    await page.getByRole("button", { name: "Home" }).first().click();
    await settle(page, 1500);
  };
  return { app, page, projects, open, home };
}

/** Circles a layer with the Circle to change brush, slowly enough to watch. */
async function circle(page: Page, projectFile: string, compositionId: string, nodeId: string, steps = 48): Promise<void> {
  const project = JSON.parse(await readFile(projectFile, "utf8")) as { compositions: { composition_id: string; stage: { width: number }; nodes: { node_id: string; transform: { x: number; y: number; width: number; height: number } }[] }[] };
  const comp = project.compositions.find((c) => c.composition_id === compositionId)!;
  const node = comp.nodes.find((n) => n.node_id === nodeId)!;
  await page.getByTestId("comment-tool").click();
  const stage = (await page.getByTestId("stage-canvas").boundingBox())!;
  const scale = stage.width / comp.stage.width;
  const { x, y, width, height } = node.transform;
  const cx = stage.x + (x + width / 2) * scale;
  const cy = stage.y + (y + height / 2) * scale;
  const rx = (width / 2 + 40) * scale;
  const ry = (height / 2 + 30) * scale;
  await page.mouse.move(cx + rx, cy);
  await page.mouse.down();
  for (let step = 1; step <= steps; step++) {
    const angle = (step / steps) * Math.PI * 2;
    await page.mouse.move(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry);
  }
  await page.mouse.up();
}

test("a walkthrough recording for Watch Demo", async () => {
  const record = await mkdtemp(path.join(os.tmpdir(), "ls-walkthrough-"));
  const { app, page, projects, open, home } = await workspace("ls-walk-", record);
  try {
    for (const p of PICKS) {
      await open(p.name);
      await home();
    }
    await page.waitForTimeout(2500);
    // A video project: play a few seconds, then select a title.
    await open("How was Earth born");
    await page.getByText("HOW EARTH WAS BORN", { exact: true }).first().click();
    await settle(page, 1500);
    await page.keyboard.press("Space");
    await page.waitForTimeout(6000);
    await page.keyboard.press("Space");
    await page.getByTestId("clip-directed-how-earth-was-s1-title-2").click({ timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(2500);
    await home();
    // A poster: select the headline, then circle it and say what should change.
    await open("Design week poster");
    await page.getByTestId("layer-poster-headline").click({ timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(2000);
    await page.keyboard.press("Escape");
    await circle(page, path.join(projects, "swiss-grid", "project.json"), "poster", "poster-headline", 90);
    await page.getByTestId("comment-text").pressSequentially("Make the headline warmer: try “Design you can feel”.", { delay: 35 });
    await page.waitForTimeout(2500);
    await page.keyboard.press("Escape");
    await home();
    // AI Studio: write a brief (nothing is started).
    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").pressSequentially("A 30-second vertical explainer about how solar panels turn sunlight into electricity. Clean motion graphics, calm narration.", { delay: 28 });
    await page.waitForTimeout(3000);
    await page.getByRole("button", { name: "Back to projects" }).click({ timeout: 5000 }).catch(() => home());
    await settle(page, 1500);
    // The Setup Center.
    await page.getByTestId("home-setup").click();
    for (const id of ["ffmpeg", "codex", "elevenlabs", "whisper"]) await expect(page.getByTestId(`setup-${id}`)).not.toHaveAttribute("data-state", "checking", { timeout: 90_000 });
    await page.waitForTimeout(2000);
    await page.getByTestId("setup-page").evaluate((el) => el.closest(".settings-page")?.scrollBy({ top: 700, behavior: "smooth" }));
    await page.waitForTimeout(3000);
  } finally {
    const video = page.video();
    await app.close();
    if (video) await video.saveAs(path.join(out!, "walkthrough.webm"));
  }
});

test("the workspace with real projects", async () => {
  const { app, page, projects, open, home } = await workspace("ls-shots-work-");
  try {
    // Each project once, so Home has its real thumbnail.
    for (const p of PICKS) {
      await open(p.name);
      await home();
    }
    await shot(page, "home");

    await open("How was Earth born");
    // The project's 30-second composition (the first tab is an empty starter).
    await page.getByText("HOW EARTH WAS BORN", { exact: true }).first().click({ timeout: 5000 });
    await settle(page, 2500);
    // The music, sounds and voice layers on the timeline, rather than the media list.
    await page.getByRole("button", { name: "Audio", exact: true }).first().click({ timeout: 3000 }).catch(() => undefined);
    await page.getByTestId("clip-directed-how-earth-was-s1-title-2").click({ timeout: 5000 }).catch(() => undefined);
    await shot(page, "edit-video");
    await home();

    await open("Design week poster");
    await page.getByTestId("layer-poster-headline").click({ timeout: 5000 }).catch(() => undefined);
    await shot(page, "edit-poster");

    // Circle to change: circle the headline, then say what should change. Nothing is sent.
    await page.keyboard.press("Escape");
    await circle(page, path.join(projects, "swiss-grid", "project.json"), "poster", "poster-headline");
    await page.getByTestId("comment-text").fill("Make the headline one line shorter and warmer: try “Design you can feel”.");
    await settle(page);
    await page.screenshot({ path: path.join(out!, "circle-to-change.png") });
    await page.keyboard.press("Escape");
    await home();

    await open("How sunlight becomes electricity");
    await shot(page, "studio-result");
    await home();

    // An AI Studio production about Elon Musk's path from code to rockets (Codex, retro pixel collage style).
    await open("From code to rockets");
    const ruler = page.getByTestId("ruler");
    const box = await ruler.boundingBox();
    if (box) await page.mouse.click(box.x + box.width * (9.4 / 30), box.y + box.height / 2);
    await settle(page, 2500);
    await shot(page, "studio-elon");
    await home();

    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").fill("A 30-second vertical explainer about how a solar panel turns sunlight into electricity, for a school science channel. Clean motion graphics, calm narration.");
    await page.waitForTimeout(6000);
    await shot(page, "studio-brief");
  } finally {
    await app.close();
  }
});
