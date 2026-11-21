import { _electron as electron, expect, test } from "@playwright/test";
import { copyFile, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("Home composer fits at 125 percent and accepts native media before a project exists", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage44-home-"));
  const file = path.join(dir, "Brand asset.png");
  await copyFile(path.resolve("../../examples/launch-kit/assets/logo-mark.png"), file);
  const app = await electron.launch({
    executablePath: process.env.LAYERSTAGE_APP_EXECUTABLE,
    args: ["--force-device-scale-factor=1.25", ...(!process.env.LAYERSTAGE_APP_EXECUTABLE ? [path.resolve("out/main/index.js")] : [])],
    env: { ...process.env, LAYERSTAGE_USER_DATA: dir, LAYERSTAGE_PROJECTS_DIR: path.join(dir, "projects"), LAYERSTAGE_NO_UPDATES: "1" },
  });
  try {
    const page = await app.firstWindow();
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.setContentSize(1366, 768));
    await expect(page.getByTestId("studio-home-prompt")).toBeInViewport();
    expect(await page.evaluate(() => devicePixelRatio)).toBe(1.25);
    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").fill("Make a 25-second vertical launch film.");
    await expect(page.locator(".studio-size")).toContainText("1080 × 1920 · 25 s");
    const box = (await page.getByTestId("ai-prompt").boundingBox())!;
    const session = await page.context().newCDPSession(page);
    try {
      for (const type of ["dragEnter", "dragOver", "drop"] as const) {
        await session.send("Input.dispatchDragEvent", {type, x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), data:{items:[], files:[file], dragOperationsMask:1}});
      }
    } finally { await session.detach(); }
    await expect(page.getByText("Brand asset.png", {exact:true})).toBeVisible();
    await page.getByRole("button", {name:"Remove Brand asset.png"}).click();
    await expect(page.getByText("Brand asset.png", {exact:true})).toHaveCount(0);
    await page.getByRole("button", {name:"Collapse navigation"}).click();
    await expect(page.getByRole("button", {name:"Expand navigation"})).toBeVisible();
    await expect(page.getByTestId("new-video")).toBeInViewport();
  } finally { await app.close(); }
});
