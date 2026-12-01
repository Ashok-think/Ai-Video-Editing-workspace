import { expect, test, type Page } from "@playwright/test";

/** Converts composition pixels to page pixels on the stage canvas. */
async function stagePoint(page: Page, x: number, y: number, stageWidth: number) {
  const box = (await page.getByTestId("stage-canvas").boundingBox())!;
  const scale = box.width / stageWidth;
  return { x: box.x + x * scale, y: box.y + y * scale, scale };
}

async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}

type ProjectData = Awaited<ReturnType<typeof project>>;
type AnyNode = ProjectData["compositions"][number]["nodes"][number];
const anyNode = (p: ProjectData, id: string): AnyNode => p.compositions.flatMap((c) => c.nodes).find((n) => n.node_id === id)!;
/** A node drawn on the stage (anything but audio). */
const node = (p: ProjectData, id: string) => anyNode(p, id) as Exclude<AnyNode, { type: "audio" }>;

test.beforeEach(async ({ page }) => {
  await page.goto("/?project=example");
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

test("clicking the headline on the canvas selects that layer and shows handles", async ({ page }) => {
  const p = await stagePoint(page, 300, 640, 1080);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId("layer-poster-headline")).toHaveClass(/selected/);
  await expect(page.getByTestId("selection")).toBeVisible();
  await expect(page.getByTestId("handle-se")).toBeVisible();
  await expect(page.getByTestId("shared-note")).toContainText("Poster 4:5 and Reel 9:16");
});

test("one headline edit updates the poster and the reel, and undo restores it", async ({ page }) => {
  await page.getByTestId("layer-poster-headline").click();
  const text = page.getByTestId("text-content");
  await text.fill("Launch day");
  await text.blur();
  await expect(page.getByTestId("revision")).toContainText("r1");
  expect((await project(page)).variables.headline!.value).toBe("Launch day");

  await page.getByTestId("comp-reel").click();
  await page.getByTestId("layer-reel-headline").click();
  await expect(page.getByTestId("text-content")).toHaveValue("Launch day");

  await page.getByTestId("undo").click();
  await expect(page.getByTestId("revision")).toContainText("r2");
  await expect(page.getByTestId("text-content")).toHaveValue("Edit every layer");
  await page.getByTestId("redo").click();
  await expect(page.getByTestId("text-content")).toHaveValue("Launch day");
});

test("double-clicking text edits it in place on the canvas", async ({ page }) => {
  const p = await stagePoint(page, 300, 640, 1080);
  await page.mouse.dblclick(p.x, p.y);
  const inline = page.getByTestId("inline-text");
  await expect(inline).toBeVisible();
  await inline.fill("Typed on canvas");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByTestId("revision")).toContainText("r1");
  expect((await project(page)).variables.headline!.value).toBe("Typed on canvas");
});

test("a brand colour change applies to both compositions; a poster layout change leaves the reel alone", async ({ page }) => {
  const before = await project(page);
  await page.getByTestId("rail-brand").click();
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
  expect(after.compositions.find((c) => c.composition_id === "reel")).toEqual(before.compositions.find((c) => c.composition_id === "reel"));
  expect(node(after, "poster-headline").transform.x).toBe(140);
});

test("dragging a layer on the canvas moves it with one undoable patch", async ({ page }) => {
  const start = await stagePoint(page, 300, 1210, 1080);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 100 * start.scale, start.y - 50 * start.scale, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const moved = node(await project(page), "poster-cta");
  expect(Math.round(moved.transform.x)).toBeGreaterThan(160);
  expect(Math.round(moved.transform.y)).toBeLessThan(1130);
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("revision")).toContainText("r2");
  expect(node(await project(page), "poster-cta").transform).toEqual({ x: 80, y: 1160, width: 440, height: 110, rotation: 0, opacity: 1 });
});

test("the corner handle resizes the selected layer", async ({ page }) => {
  await page.getByTestId("layer-poster-band").click();
  const handle = (await page.getByTestId("handle-se").boundingBox())!;
  const p = await stagePoint(page, 0, 0, 1080);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 200 * p.scale, handle.y + handle.height / 2 + 100 * p.scale, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const t = node(await project(page), "poster-band").transform;
  expect(t.x).toBe(0);
  expect(t.y).toBe(0);
  expect(t.width).toBeLessThan(1000);
  expect(t.height).toBeGreaterThan(560);
});

test("swapping the heading font token restyles every heading", async ({ page }) => {
  await page.getByTestId("rail-brand").click();
  await page.getByTestId("token-font.heading").selectOption("font-archivo-black");
  await expect(page.getByTestId("revision")).toContainText("r1");
  expect((await project(page)).tokens["font.heading"]).toEqual({ type: "font", asset_id: "font-archivo-black" });
});

test("adds text and shapes from the left panel", async ({ page }) => {
  await page.getByTestId("rail-text").click();
  await page.getByTestId("add-text-heading").click();
  await expect(page.getByTestId("revision")).toContainText("r1");
  await page.getByTestId("rail-shapes").click();
  await page.getByTestId("add-shape-pill").click();
  await expect(page.getByTestId("revision")).toContainText("r2");
  const poster = (await project(page)).compositions[0]!;
  expect(poster.nodes.map((n) => n.type).slice(-2)).toEqual(["text", "rect"]);
  await expect(page.getByTestId(`layer-${poster.nodes.at(-1)!.node_id}`)).toHaveClass(/selected/);
});

test("Circle frame masks a photo, with border and removal in the layer settings", async ({ page }) => {
  const pixel = (x: number, y: number) =>
    page.evaluate(([x, y]) => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="stage-canvas"]')!;
      const k = c.width / 1080;
      const d = c.getContext("2d")!.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    }, [x, y] as const);
  await page.getByTestId("layer-poster-logo").click();
  await page.getByTestId("rail-shapes").click();
  await page.getByTestId("add-circle-frame").click();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const logo = node(await project(page), "poster-logo") as { fit: string; frame?: { shape: string; border?: { width: number } }; transform: { width: number; height: number } };
  expect(logo.fit).toBe("cover");
  expect(logo.frame?.shape).toBe("circle");
  expect(logo.transform.width).toBe(logo.transform.height);
  // The logo box is 150 px at (80, 80): its corner is outside the circle, so the orange band shows there,
  // and the top of the circle carries the border in the brand's paper colour (#f6f1e7).
  await expect.poll(() => pixel(82, 82)).toEqual([255, 90, 54]);
  await expect.poll(async () => (await pixel(155, 83)).every((v) => v > 210)).toBe(true);

  await expect(page.getByTestId("frame-section")).toBeVisible();
  await page.getByTestId("frame-border-width").fill("12");
  await page.getByTestId("frame-border-width").press("Enter");
  await expect(page.getByTestId("revision")).toContainText("r2");
  expect((node(await project(page), "poster-logo") as { frame?: { border?: { width: number } } }).frame?.border?.width).toBe(12);
  await page.getByTestId("frame-shape").getByRole("radio", { name: "None" }).click();
  await expect(page.getByTestId("revision")).toContainText("r3");
  expect(node(await project(page), "poster-logo")).not.toHaveProperty("frame");
});

test("number fields ignore non-numbers and clamp out-of-range values", async ({ page }) => {
  await page.getByTestId("layer-poster-headline").click();
  await page.getByTestId("font-size").fill("abc");
  await page.getByTestId("font-size").press("Enter");
  await expect(page.getByTestId("font-size")).toHaveValue("168");
  await expect(page.getByTestId("revision")).toContainText("r0");
  await page.getByTestId("font-size").fill("-5");
  await page.getByTestId("font-size").press("Enter");
  await expect(page.getByTestId("revision")).toContainText("r1");
  expect(node(await project(page), "poster-headline").type === "text" && (node(await project(page), "poster-headline") as { style: { size: number } }).style.size).toBe(1);
});

test("an external agent edit appears live in the open editor", async ({ page }) => {
  await page.getByTestId("layer-poster-headline").click();
  const result = await page.evaluate(() => window.__layerstageWeb!.externalPatch({ base_revision: 0, ops: [{ op: "set_variable", name: "headline", variable: { type: "text", value: "From the agent" } }] }));
  expect(result.ok).toBe(true);
  await expect(page.getByTestId("notice")).toContainText("outside the editor");
  await expect(page.getByTestId("text-content")).toHaveValue("From the agent");
  await expect(page.getByTestId("revision")).toContainText("r1");
});

test("the reel timeline scrubs and moves clips in whole frames", async ({ page }) => {
  await page.getByTestId("comp-reel").click();
  await expect(page.getByTestId("timeline")).toBeVisible();
  // Scrub to 6 s by clicking the ruler at the 6 s position.
  const ruler = (await page.getByTestId("ruler").boundingBox())!;
  const clipBox = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  const pxPerSecond = clipBox.width / 8;
  await page.mouse.click(clipBox.x + pxPerSecond * 6 + 1, ruler.y + ruler.height / 2);
  await expect(page.getByTestId("timecode")).toContainText("00:06:00");

  const clip = (await page.getByTestId("clip-reel-subhead").boundingBox())!;
  await page.mouse.move(clip.x + clip.width / 2, clip.y + clip.height / 2);
  await page.mouse.down();
  await page.mouse.move(clip.x + clip.width / 2 - pxPerSecond * 0.53, clip.y + clip.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const sub = node(await project(page), "reel-subhead");
  const tpf = 705_600_000 / 30;
  expect(sub.timing!.start % tpf).toBe(0);
  expect(sub.timing!.start).toBeLessThan(705_600_000 * 1.5);
});

test("splits a clip at the playhead into two layers", async ({ page }) => {
  await page.getByTestId("comp-reel").click();
  await page.getByTestId("layer-reel-subhead").click();
  const clip = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  const ruler = (await page.getByTestId("ruler").boundingBox())!;
  await page.mouse.click(clip.x + (clip.width / 8) * 4, ruler.y + ruler.height / 2);
  await page.getByTestId("layer-reel-subhead").click();
  await page.getByTestId("split").click();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const reel = (await project(page)).compositions.find((c) => c.composition_id === "reel")!;
  const parts = reel.nodes.filter((n) => n.node_id.startsWith("reel-subhead"));
  expect(parts).toHaveLength(2);
  expect(parts[0]!.timing!.start + parts[0]!.timing!.duration).toBe(parts[1]!.timing!.start);
});

test("the demo assistant edits the project from the chat and reports its steps", async ({ page }) => {
  await expect(page.getByTestId("demo-note")).toBeVisible();
  await page.getByTestId("composer").fill("Change the headline to Hello from chat");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("agent-reply")).toContainText("Hello from chat");
  await expect(page.getByTestId("steps-toggle")).toContainText("2 steps");
  expect((await project(page)).variables.headline!.value).toBe("Hello from chat");
  // The agent's change is an ordinary revision.
  await expect(page.getByTestId("revision")).toContainText("r1");
});

test("an agent-generated video opens as editable layers on the timeline", async ({ page }) => {
  await page.getByTestId("composer").fill("Make a 6 second video about our summer sale: Up to 50% off; Free shipping; Ends Sunday");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("agent-reply")).toContainText("editable");
  const p = await project(page);
  const generated = p.compositions.at(-1)!;
  expect(generated.kind).toBe("video");
  // The editor switched to the new composition and shows its layers as clips.
  await expect(page.getByTestId(`comp-${generated.composition_id}`)).toHaveAttribute("aria-selected", "true");
  const point = generated.nodes.find((n) => n.name === "Point 2")!;
  await expect(page.getByTestId(`clip-${point.node_id}`)).toBeVisible();
  // Edit a generated layer like any other.
  await page.getByTestId(`clip-${point.node_id}`).click();
  await page.getByTestId("text-content").fill("Free shipping worldwide");
  await page.getByTestId("text-content").blur();
  await expect(page.getByTestId("revision")).toContainText("r2");
  expect((node(await project(page), point.node_id) as { text: unknown }).text).toEqual({ literal: "Free shipping worldwide" });
});

test("@ mentions point the agent at a layer", async ({ page }) => {
  await page.getByTestId("composer").fill("Make @poster-sub");
  await page.locator(".mention-menu").getByRole("option").first().click();
  await page.getByTestId("composer").fill("Make the brand colour #22aa66");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("turn").first()).toContainText("@poster-subhead");
  await expect(page.getByTestId("agent-reply")).toContainText("#22aa66");
});

test("the canvas paints with the project's own fonts", async ({ page }) => {
  // Fonts are loaded from project assets under deterministic aliases, never system fonts.
  const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")));
  await expect.poll(async () => (await loaded()).some((f) => f.startsWith("layerstage-font-anton")), { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await loaded()).some((f) => f.startsWith("layerstage-font-inter")), { timeout: 15_000 }).toBe(true);
});

test("Shift-click selects several layers to align, move, duplicate and delete together", async ({ page }) => {
  const nodes = async () => (await page.evaluate(() => window.__layerstageWeb!.current()!)).compositions.find((c) => c.composition_id === "poster")!.nodes;
  const box = async (id: string) => {
    const n = (await nodes()).find((x) => x.node_id === id)!;
    return "transform" in n ? n.transform : undefined;
  };
  await page.getByTestId("layer-poster-logo").click();
  await page.getByTestId("layer-poster-cta-bg").click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("multi-inspector")).toContainText("2 layers selected");
  await expect(page.getByTestId("selection-also")).toHaveCount(1);

  // Line up the bottoms, then move both with the arrow keys.
  await page.getByRole("button", { name: "Align bottom edges" }).click();
  expect((await box("poster-logo"))!.y).toBe(1120);
  await page.keyboard.press("Shift+ArrowRight");
  expect([(await box("poster-logo"))!.x, (await box("poster-cta-bg"))!.x]).toEqual([90, 90]);

  // Taking one out again shows the single-layer inspector.
  await page.getByTestId("layer-poster-cta-bg").click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("multi-inspector")).toHaveCount(0);
  await expect(page.getByTestId("node-section")).toBeVisible();

  await page.getByTestId("layer-poster-cta-bg").click({ modifiers: ["Shift"] });
  const before = (await nodes()).length;
  await page.keyboard.press("Control+d");
  await expect.poll(async () => (await nodes()).length).toBe(before + 2);
  await expect(page.getByTestId("multi-inspector")).toContainText("2 layers selected");
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await nodes()).length).toBe(before);
  // One undo brings back both copies.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await nodes()).length).toBe(before + 2);
});
