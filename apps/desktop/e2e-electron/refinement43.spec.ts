import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { copyFile, mkdtemp, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const example = path.resolve("../../examples/launch-kit/assets");

async function openApp() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage43-check-"));
  const executablePath = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = await electron.launch({
    ...(executablePath ? { executablePath, args: [] } : { args: [path.resolve("out/main/index.js")] }),
    env: { ...process.env, LAYERSTAGE_USER_DATA: dir, LAYERSTAGE_PROJECTS_DIR: path.join(dir, "projects"), LAYERSTAGE_NO_UPDATES: "1" },
  });
  return { dir, app, page: await app.firstWindow() };
}

async function dropNativePaths(page: Page, selector: string, files: string[]) {
  const target = page.locator(selector);
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const client = await page.context().newCDPSession(page);
  try {
    for (const type of ["dragEnter", "dragOver", "drop"] as const) {
      await client.send("Input.dispatchDragEvent", {type, x, y, data:{items:[], files, dragOperationsMask:1}});
    }
  } finally { await client.detach(); }
}

test("native Windows file paths reach each editor drop target", async () => {
  const {dir, app, page} = await openApp();
  try {
    const media = path.join(dir, "File drop fixtures");
    await mkdir(media);
    const picture = path.join(media, "Imagen Bogotá.png");
    const pictureOnCanvas = path.join(media, "Photo on canvas.png");
    const audio = path.join(media, "Drop cymbal.ogg");
    const movie = path.join(media, "Chat motion.webm");
    await Promise.all([[picture,"logo-mark.png"],[pictureOnCanvas,"logo-mark.png"],[audio,"whoosh.ogg"],[movie,"motion-loop.webm"]].map(([dest,source]) => copyFile(path.join(example,source!),dest!)));
    await page.getByTestId("new-video-16:9").click();
    await dropNativePaths(page, '[data-testid="media-panel"]', [picture]);
    await expect(page.getByTestId("media-panel")).toContainText(/imagen.*bogot/i);
    await expect(page.getByTestId("stage-empty")).toBeVisible();
    await dropNativePaths(page, '[data-testid="stage"]', [pictureOnCanvas]);
    await expect(page.getByTestId("stage-empty")).toHaveCount(0);
    await dropNativePaths(page, '[data-testid="timeline"]', [audio]);
    await expect(page.locator('[data-testid^="clip-"]')).toHaveCount(2);
    await dropNativePaths(page, ".composer", [movie]);
    await expect(page.locator(".mention-row")).toContainText("chat-motion");
    await expect(page.locator('[data-testid^="clip-"]')).toHaveCount(2);
    await page.getByTestId("tl-undo").click();
    await expect(page.locator('[data-testid^="clip-"]')).toHaveCount(1);
  } finally { await app.close(); }
});

test("save a style with a visual reference and reuse it from Studio", async () => {
  const {app, page} = await openApp();
  try {
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await page.getByRole("button", { name:"Style library", exact:true }).click();
    await page.getByRole("button", { name:"Capture current composition" }).click();
    await page.getByLabel("Style name").fill("Warm editorial index");
    await page.getByLabel("Transitions", {exact:true}).fill("Cut from a wide subject to a detail on the spoken reveal.");
    await app.evaluate(({dialog},file) => {
      dialog.showOpenDialog = (async () => ({ canceled:false, filePaths:[file] })) as typeof dialog.showOpenDialog;
    },path.join(example,"logo-mark.png"));
    await page.getByRole("button",{name:"Import images or videos"}).click();
    await page.getByLabel("logo-mark.png").check();
    await page.getByRole("button", {name:"Save style",exact:true}).click();
    await expect(page.getByRole("button", {name:"Warm editorial index"}).locator("img")).toBeVisible();
    const style = await page.evaluate(() => JSON.parse(localStorage.getItem("layerstage.saved-styles.v1")!)[0]);
    expect(style.references).toHaveLength(1);
    expect(style.notes.transitions).toContain("spoken reveal");
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({path:path.join(process.env.LAYERSTAGE_PROOF_DIR,"saved-style.png")});
    await page.getByTestId("style-library").getByRole("button", { name: "Close", exact: true }).click();
    await page.getByTestId("go-home").click();
    await page.getByTestId("creative-studio").click();
    await page.getByText("Advanced settings",{exact:true}).click();
    await page.getByLabel("Saved style").selectOption({label:"Warm editorial index"});
    await expect(page.locator(".studio-style-thumb")).toBeVisible();
  } finally { await app.close(); }
});

test("sound has an audition waveform and the beat guide preserves the edit", async () => {
  const {app, page} = await openApp();
  try {
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("rail-audio").click();
    await page.getByTestId("lib-sfx").click();
    const wave = page.getByTestId("library-wave-whoosh");
    await expect(wave).toHaveAttribute("data-ready","1");
    await wave.click();
    const before = await page.getByTestId("revision").textContent();
    await page.getByTestId("beat-guide").click();
    await expect(page.getByTestId("music-beat").first()).toBeAttached();
    expect(await page.getByTestId("revision").textContent()).toBe(before);
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({path:path.join(process.env.LAYERSTAGE_PROOF_DIR,"audio-guide.png")});
  } finally { await app.close(); }
});

test("a saved pack is searchable, audible and reusable in a different project", async () => {
  const {app, page, dir} = await openApp();
  try {
    const pack = path.join(dir,"User sound pack");
    await mkdir(pack);
    const sound = path.join(pack,"Soft transition whoosh.ogg");
    await copyFile(path.join(example,"whoosh.ogg"),sound);
    await page.getByTestId("new-video-16:9").click();
    await page.getByTestId("rail-audio").click();
    await page.getByTestId("lib-sfx").click();
    await app.evaluate(({dialog},folder) => {
      dialog.showOpenDialog = (async () => ({canceled:false, filePaths:[folder]})) as typeof dialog.showOpenDialog;
    },pack);
    await page.getByRole("button",{name:"Import folder",exact:true}).click();
    await expect(page.getByText("Imported 1 sounds")).toBeVisible();
    await page.getByTestId("go-home").click();
    await expect(page.getByTestId("home")).toBeVisible();
    await page.getByTestId("new-video-16:9").click();
    await page.getByTestId("rail-media").click();
    await page.getByTestId("rail-audio").click();
    await page.getByTestId("lib-sfx").click();
    const sounds = page.getByTestId("sounds-library");
    await sounds.getByRole("searchbox").fill("soft transition");
    const row = page.getByTestId("saved-sound");
    await expect(row).toContainText("Soft transition whoosh.ogg");
    const wave = row.locator(".sound-wave");
    await expect(wave).toHaveAttribute("data-ready","1");
    await wave.click();
    await row.getByRole("button", {name:"Add",exact:true}).click();
    await expect(page.locator('[data-testid^="clip-"]')).toHaveCount(1);
  } finally { await app.close(); }
});
