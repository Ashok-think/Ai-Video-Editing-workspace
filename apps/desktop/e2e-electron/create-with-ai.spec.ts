// Create with AI in the real Electron app: Home → format → brief → Create.
// The file dialogs are answered by the test (they are native windows), with
// footage and music generated here by FFmpeg's test sources. Then the saved
// project opens in the editor, the AI Director view shows the real job,
// a hand edit is saved, and the app is restarted to prove it persists.
// Run: pnpm --filter @layerstage/desktop exec playwright test -c playwright.electron.config.ts create-with-ai
import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

const appDir = path.resolve(import.meta.dirname, "..");
const ffmpeg = path.join(appDir, "node_modules/ffmpeg-static/ffmpeg" + (process.platform === "win32" ? ".exe" : ""));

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

async function answerDialogs(app: ElectronApplication, answers: string[][]) {
  await app.evaluate(({ dialog }, list) => {
    const queue = [...list];
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: queue.shift() ?? [] })) as typeof dialog.showOpenDialog;
  }, answers);
}

test.beforeAll(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), "layerstage-ai-"));
  media = await mkdtemp(path.join(os.tmpdir(), "layerstage-ai-media-"));
  await gen(["-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=3", "-f", "lavfi", "-i", "mandelbrot=size=360x640:rate=30", "-filter_complex", "[1:v]trim=duration=3,setpts=PTS-STARTPTS[m];[0:v][m]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(media, "city.mp4")]);
  await gen(["-f", "lavfi", "-i", "smptehdbars=size=360x640:rate=30:duration=2.5", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=3", "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(media, "studio.mp4")]);
  await gen(["-f", "lavfi", "-i", "aevalsrc=0.6*sin(2*PI*180*t)*exp(-25*mod(t\\,0.5)):s=44100:d=14", "-c:a", "libmp3lame", "-b:a", "128k", path.join(media, "beat.mp3")]);
});

test("Create with AI builds a saved, editable project that survives a restart", async () => {
  test.setTimeout(300_000);
  let { app, page } = await launch();
  await expect(page.getByTestId("create-with-ai").locator(".ai-format-card")).toHaveCount(9);
  await page.getByTestId("ai-format-reel_short").click();
  const brief = page.getByTestId("ai-brief");
  await expect(brief).toContainText("Instagram Reel / YouTube Short");
  await expect(page.getByTestId("ai-start")).toBeDisabled();
  await answerDialogs(app, [[path.join(media, "city.mp4"), path.join(media, "studio.mp4")], [path.join(media, "beat.mp3")]]);
  await page.getByTestId("ai-add-footage").click();
  await expect(page.getByTestId("ai-files")).toContainText("studio.mp4");
  await page.getByTestId("ai-add-music").click();
  await expect(page.getByTestId("ai-files")).toContainText("beat.mp3");
  await page.getByTestId("ai-topic").fill("Your footage leads");
  await page.getByTestId("ai-prompt").fill("Why do edits all look the same? Your clips set the rhythm. Every layer stays yours.");
  await page.getByTestId("ai-duration").fill("8");
  await page.getByTestId("ai-start").click();
  await expect(page.getByTestId("ai-progress")).toBeVisible();
  // The finished project opens in the editor with the Director view on the storyboard.
  await expect(page.getByTestId("project-name")).toHaveText("Your footage leads", { timeout: 240_000 });
  await expect(page.getByTestId("director-panel")).toBeVisible();
  await expect(page.getByTestId("director-status")).toHaveText("succeeded");
  await expect(page.getByTestId("director-storyboard").locator(".board-shot").first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("director-storyboard.png") });
  await page.getByTestId("director-tab-media").click();
  await expect(page.getByTestId("director-media")).toContainText("frames inspected");
  await page.getByTestId("director-tab-qa").click();
  await expect(page.getByTestId("director-qa")).toContainText("checks");
  await page.getByTestId("director-tab-progress").click();
  await expect(page.getByTestId("director-steps")).toContainText("build");
  await page.getByTestId("modal-close").click();
  // A non-empty timeline of clips, titles and sound.
  await expect(page.getByTestId("timeline")).toBeVisible();
  expect(await page.locator('[data-testid^="clip-"]').count()).toBeGreaterThan(10);
  await page.screenshot({ path: test.info().outputPath("editor-timeline.png") });

  const dir = path.join(userData, "Documents", "your-footage-leads");
  const read = async () => JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  const before = await read();
  const comp = before.compositions.find((c: { composition_id: string }) => c.composition_id.startsWith("directed-"));
  const title = comp.nodes.find((n: { type: string }) => n.type === "text");
  // A hand edit through the real bridge: one new revision by desktop-editor.
  const r = await page.evaluate(([rev, id]) => window.layerstage!.applyPatch({ base_revision: rev as number, ops: [{ op: "update_node", node_id: id as string, set: { text: { literal: "Edited by hand" } } }] }), [before.revision, title.node_id]);
  expect(r.ok).toBe(true);
  const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  expect(history.at(-1)).toMatchObject({ revision: before.revision + 1, actor: "desktop-editor" });
  expect(history.some((h: { actor: string }) => h.actor === "layerstage:plan-compiler")).toBe(true);
  expect((await readdir(path.join(dir, "creative", "jobs"))).length).toBe(1);

  // Restart: Home lists it first with its AI Director status; it reopens with the edit.
  await app.close();
  ({ app, page } = await launch());
  const card = page.getByTestId("project-Your footage leads");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("project-creative")).toContainText("succeeded");
  await card.getByRole("button").first().click();
  await expect(page.getByTestId("project-name")).toHaveText("Your footage leads", { timeout: 20_000 });
  expect((await read()).revision).toBe(before.revision + 1);
  const reopened = (await read()).compositions.find((c: { composition_id: string }) => c.composition_id === comp.composition_id);
  expect(reopened.nodes.find((n: { node_id: string }) => n.node_id === title.node_id).text.literal).toBe("Edited by hand");
  await page.getByTestId("open-director").click();
  await expect(page.getByTestId("director-status")).toHaveText("succeeded");
  await app.close();
});
