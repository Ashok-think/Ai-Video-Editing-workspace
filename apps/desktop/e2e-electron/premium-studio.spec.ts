import { _electron as electron, expect, test } from "@playwright/test";
import { copyFile, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("original Home and right-side editor chat remain separate from Creative Studio at 125 percent", async () => {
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
    await expect(page.getByTestId("creative-studio")).toBeInViewport();
    await expect(page.getByTestId("ai-prompt")).toHaveCount(0);
    await expect(page.getByTestId("home-agents")).toBeVisible();
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({path: path.join(process.env.LAYERSTAGE_PROOF_DIR, "restored-home.png")});
    expect(await page.evaluate(() => devicePixelRatio)).toBe(1.25);
    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").fill("Make a 25-second vertical launch film.");
    await expect(page.getByTestId("studio-ratio")).toHaveValue("9:16");
    await page.getByText("Advanced settings", { exact: true }).click();
    await expect(page.getByTestId("ai-duration")).toHaveCount(0);
    await page.getByText("Advanced settings", { exact: true }).click();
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
    await expect(page.getByTestId("new-video")).toHaveCount(0);
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({path: path.join(process.env.LAYERSTAGE_PROOF_DIR, "studio-inside.png")});
    await page.getByTestId("modal-close").click();
    await expect(page.getByTestId("new-video")).toBeInViewport();
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    const chat = (await page.getByTestId("agent-panel").boundingBox())!;
    const viewer = (await page.getByTestId("viewer").boundingBox())!;
    expect(chat.x).toBeGreaterThan(viewer.x + viewer.width);
    await expect(page.getByTestId("composer")).toBeVisible();
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({path: path.join(process.env.LAYERSTAGE_PROOF_DIR, "restored-editor-chat.png")});
  } finally { await app.close(); }
});
