import { expect, test, type Page } from "@playwright/test";

/** Clicks a stage point given in composition pixels. */
async function clickStage(page: Page, x: number, y: number, stageWidth: number) {
  const canvas = page.getByTestId("stage-canvas");
  const box = (await canvas.boundingBox())!;
  const scale = box.width / stageWidth;
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
}

async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit");
  await expect(page.getByTestId("revision")).toContainText("r0");
});

test("shows both compositions with their layers and editability badges", async ({ page }) => {
  await expect(page.getByTestId("comp-poster")).toContainText("1080×1350");
  await expect(page.getByTestId("comp-reel")).toContainText("1080×1920");
  await expect(page.getByTestId("layer-poster-headline")).toBeVisible();
  // The raster logo is a native container with flattened pixels.
  await page.getByTestId("layer-poster-logo").click();
  await expect(page.getByTestId("editability")).toContainText("Container Native");
  await expect(page.getByTestId("editability")).toContainText("Content Flattened");
});

test("clicking the headline on the canvas selects that layer", async ({ page }) => {
  await clickStage(page, 300, 640, 1080);
  await expect(page.getByTestId("layer-poster-headline")).toHaveClass(/selected/);
  await expect(page.getByTestId("selection")).toBeVisible();
  await expect(page.getByTestId("shared-note")).toContainText("Poster 4:5 and Reel 9:16");
});

test("one headline edit updates the poster and the reel, and undo restores it", async ({ page }) => {
  await page.getByTestId("layer-poster-headline").click();
  const text = page.getByTestId("text-content");
  await text.fill("Launch day");
  await text.blur();
  await expect(page.getByTestId("revision")).toContainText("r1");

  const after = await project(page);
  expect(after.variables.headline!.value).toBe("Launch day");

  // Open the reel: its headline layer is bound to the same shared copy.
  await page.getByTestId("comp-reel").click();
  await page.getByTestId("layer-reel-headline").click();
  await expect(page.getByTestId("text-content")).toHaveValue("Launch day");

  await page.getByTestId("undo").click();
  await expect(page.getByTestId("revision")).toContainText("r2");
  await expect(page.getByTestId("text-content")).toHaveValue("Edit every layer");
  await page.getByTestId("redo").click();
  await expect(page.getByTestId("text-content")).toHaveValue("Launch day");
});

test("a brand colour change applies to both compositions; a poster layout change leaves the reel alone", async ({ page }) => {
  const before = await project(page);
  await page.getByTestId("token-brand.primary").evaluate((el: HTMLInputElement) => {
    el.value = "#2255ff";
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByTestId("revision")).toContainText("r1");

  await page.getByTestId("layer-poster-headline").click();
  await page.getByTestId("field-x").fill("140");
  await page.getByTestId("field-x").press("Enter");
  await expect(page.getByTestId("revision")).toContainText("r2");

  const after = await project(page);
  expect(after.tokens["brand.primary"]).toEqual({ type: "color", value: "#2255ff" });
  const reelBefore = before.compositions.find((c) => c.composition_id === "reel");
  const reelAfter = after.compositions.find((c) => c.composition_id === "reel");
  expect(reelAfter).toEqual(reelBefore);
  const headline = after.compositions[0]!.nodes.find((n) => n.node_id === "poster-headline")!;
  expect(headline.transform.x).toBe(140);
});

test("dragging a layer on the canvas moves it with one undoable patch", async ({ page }) => {
  const canvas = page.getByTestId("stage-canvas");
  const box = (await canvas.boundingBox())!;
  const scale = box.width / 1080;
  const start = { x: box.x + 300 * scale, y: box.y + 1210 * scale };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 100 * scale, start.y - 50 * scale, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const after = await project(page);
  const moved = after.compositions[0]!.nodes.find((n) => n.node_id === "poster-cta")!;
  // The topmost layer under the point was the CTA label.
  expect(Math.round(moved.transform.x)).toBeGreaterThan(160);
  expect(Math.round(moved.transform.y)).toBeLessThan(1130);
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("revision")).toContainText("r2");
  const undone = await project(page);
  expect(undone.compositions[0]!.nodes.find((n) => n.node_id === "poster-cta")!.transform).toEqual({ x: 80, y: 1160, width: 440, height: 110, rotation: 0, opacity: 1 });
});

test("swapping the heading font token restyles every heading", async ({ page }) => {
  await page.getByTestId("token-font.heading").selectOption("font-archivo-black");
  await expect(page.getByTestId("revision")).toContainText("r1");
  const p = await project(page);
  expect(p.tokens["font.heading"]).toEqual({ type: "font", asset_id: "font-archivo-black" });
});

test("invalid numbers in the inspector are ignored and change nothing", async ({ page }) => {
  await page.getByTestId("layer-poster-headline").click();
  await page.getByTestId("font-size").fill("-5");
  await page.getByTestId("font-size").press("Enter");
  // The inspector ignores invalid numbers before they reach the patch engine.
  await expect(page.getByTestId("revision")).toContainText("r0");
});

test("an external agent edit appears live in the open editor", async ({ page }) => {
  await page.getByTestId("layer-poster-headline").click();
  const result = await page.evaluate(() =>
    window.__layerstageWeb!.externalPatch({ base_revision: 0, ops: [{ op: "set_variable", name: "headline", variable: { type: "text", value: "From the agent" } }] }),
  );
  expect(result.ok).toBe(true);
  await expect(page.getByTestId("notice")).toContainText("outside the editor");
  await expect(page.getByTestId("text-content")).toHaveValue("From the agent");
  await expect(page.getByTestId("revision")).toContainText("r1");
});

test("the reel timeline scrubs, shows keyframes and moves clips in whole frames", async ({ page }) => {
  await page.getByTestId("comp-reel").click();
  await expect(page.getByTestId("timeline")).toBeVisible();
  const ruler = page.getByTestId("ruler");
  const r = (await ruler.boundingBox())!;
  await page.mouse.click(r.x + r.width * 0.75, r.y + r.height / 2);
  await expect(page.getByTestId("timecode")).toContainText("00:06:00");

  const clip = page.getByTestId("clip-reel-subhead");
  const c = (await clip.boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2 - r.width / 8, c.y + c.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const p = await project(page);
  const reel = p.compositions.find((x) => x.composition_id === "reel")!;
  const sub = reel.nodes.find((n) => n.node_id === "reel-subhead")!;
  const tpf = 705_600_000 / 30;
  expect(sub.timing!.start % tpf).toBe(0);
  expect(sub.timing!.start).toBeLessThan(705_600_000 * 1.5);
});

test("the canvas paints with the project's own fonts", async ({ page }) => {
  // Fonts are loaded from project assets under deterministic aliases, never system fonts.
  // They are added to document.fonts only once each file has loaded, so poll.
  const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")));
  await expect.poll(async () => (await loaded()).some((f) => f.startsWith("layerstage-font-anton")), { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await loaded()).some((f) => f.startsWith("layerstage-font-inter")), { timeout: 15_000 }).toBe(true);
});
