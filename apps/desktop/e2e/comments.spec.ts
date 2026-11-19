import { expect, test, type Page } from "@playwright/test";

async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}

/** Drags a loop around a box given in composition pixels, the way a person circles something. */
async function circle(page: Page, box: { x: number; y: number; width: number; height: number }, stageWidth: number) {
  const canvas = (await page.getByTestId("stage-canvas").boundingBox())!;
  const k = canvas.width / stageWidth;
  const cx = canvas.x + (box.x + box.width / 2) * k;
  const cy = canvas.y + (box.y + box.height / 2) * k;
  const rx = (box.width / 2 + 30) * k;
  const ry = (box.height / 2 + 30) * k;
  await page.mouse.move(cx + rx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    await page.mouse.move(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/?project=example");
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit");
});

test("circle a layer, comment on it, and the project does not change", async ({ page }) => {
  const before = await project(page);
  const headline = before.compositions.find((c) => c.composition_id === "poster")!.nodes.find((n) => n.node_id === "poster-headline")!;
  if (headline.type === "audio") throw new Error("unexpected");
  await page.getByTestId("comment-tool").click();
  await expect(page.getByTestId("comment-tool")).toHaveAttribute("aria-pressed", "true");
  await circle(page, headline.transform, 1080);
  await expect(page.getByTestId("comment-popover")).toBeVisible();
  await expect(page.getByTestId("comment-targets")).toContainText(headline.name);
  await expect(page.getByTestId("comment-ask-agent")).toBeDisabled();
  await page.getByTestId("comment-text").fill("Make this headline shorter");
  await page.getByTestId("comment-save").click();
  await expect(page.getByTestId("comment-popover")).toBeHidden();
  await expect(page.getByTestId("comment-mark")).toHaveCount(1);
  await expect(page.getByTestId("comment-tool")).toHaveAttribute("aria-pressed", "false");
  // Commenting never edits: same revision, same project.
  await expect(page.getByTestId("revision")).toContainText("r0");
  expect(JSON.stringify(await project(page))).toBe(JSON.stringify(before));
});

test("the comment tool leaves selection and dragging to the Layer Editor when off", async ({ page }) => {
  await page.getByTestId("comment-tool").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("comment-tool")).toHaveAttribute("aria-pressed", "false");
  const canvas = (await page.getByTestId("stage-canvas").boundingBox())!;
  const k = canvas.width / 1080;
  await page.mouse.click(canvas.x + 300 * k, canvas.y + 640 * k);
  await expect(page.getByTestId("layer-poster-headline")).toHaveClass(/selected/);
  await expect(page.getByTestId("selection")).toBeVisible();
});
