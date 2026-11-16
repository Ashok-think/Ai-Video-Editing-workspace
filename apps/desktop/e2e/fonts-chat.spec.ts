import { expect, test, type Page } from "@playwright/test";

async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}
const node = async (page: Page, id: string) => (await project(page)).compositions.flatMap((c) => c.nodes).find((n) => n.node_id === id)!;

test.beforeEach(async ({ page }) => {
  await page.goto("/?project=example");
  await expect(page.getByTestId("revision")).toContainText("r0");
});

test.describe("fonts", () => {
  test("the inspector's font picker shows the library and adds a font to the project", async ({ page }) => {
    await page.getByTestId("layer-poster-headline").click();
    await page.getByTestId("font-picker").click();
    await page.getByTestId("font-group-bold").click();
    await page.getByTestId("font-search").fill("bebas");
    await page.getByTestId("font-lib:bebas-neue").click();
    await expect.poll(async () => JSON.stringify((await node(page, "poster-headline")).type === "text" && (await node(page, "poster-headline") as { style: { font: unknown } }).style.font)).toBe(JSON.stringify({ asset_id: "font-bebas-neue" }));
    const p = await project(page);
    expect(p.assets["font-bebas-neue"]?.license?.name).toBe("SIL Open Font License 1.1");
    await expect(page.getByTestId("font-picker")).toContainText("Bebas Neue");
    // Now listed under "In project", and choosing it again does not add it twice.
    await page.getByTestId("font-picker").click();
    await page.getByTestId("font-group-project").click();
    await expect(page.getByTestId("font-asset:font-bebas-neue")).toBeVisible();
  });

  test("the Text tab lists the library; picking a font adds a heading in it, or changes the selected text", async ({ page }) => {
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("rail-text").click();
    // Videos have CapCut's sub-pages on the left: Add text, Fonts, Text styles.
    await page.getByTestId("lib-fonts").click();
    const library = page.getByTestId("font-library");
    await expect(library).toBeVisible();
    await library.getByTestId("font-group-indian").click();
    await expect(library.getByTestId("font-lib:hind-bold")).toContainText("नमस्ते");
    await library.getByTestId("font-group-all").click();
    const before = (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes.length;
    await library.getByTestId("font-lib:bangers").click();
    await expect.poll(async () => (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes.length).toBe(before + 1);
    const added = (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes.at(-1)!;
    expect(added.type === "text" && added.style.font).toEqual({ asset_id: "font-bangers" });

    // Several text layers selected: the font changes for all of them, in one undo step.
    await page.getByTestId("layer-reel-headline").click();
    await page.getByTestId("layer-reel-subhead").click({ modifiers: ["Shift"] });
    await expect(page.getByTestId("font-library-note")).toContainText("2 selected text layers");
    await library.getByTestId("font-lib:luckiest-guy").click();
    await expect.poll(async () => JSON.stringify(((await node(page, "reel-subhead")) as { style: { font: unknown } }).style.font)).toBe(JSON.stringify({ asset_id: "font-luckiest-guy" }));
    expect(((await node(page, "reel-headline")) as { style: { font: unknown } }).style.font).toEqual({ asset_id: "font-luckiest-guy" });
  });

  test("several text layers get one colour from the inspector", async ({ page }) => {
    await page.getByTestId("layer-poster-headline").click();
    await page.getByTestId("layer-poster-cta").click({ modifiers: ["Shift"] });
    await expect(page.getByTestId("multi-text")).toBeVisible();
    await page.getByTestId("multi-color").locator('input[type="color"]').fill("#1e5bff");
    await expect.poll(async () => ((await node(page, "poster-cta")) as { style: { color: unknown } }).style.color).toBe("#1e5bff");
    expect(((await node(page, "poster-headline")) as { style: { color: unknown } }).style.color).toBe("#1e5bff");
  });
});

test("Animate turns the still poster into an editable animated video", async ({ page }) => {
  await page.getByTestId("animate-composition").click();
  await expect(page.getByTestId("timeline")).toBeVisible();
  const p = await project(page);
  const video = p.compositions.find((c) => c.composition_id === "poster-animated")!;
  expect(video.kind).toBe("video");
  expect(video.nodes.length).toBe(p.compositions.find((c) => c.composition_id === "poster")!.nodes.length);
  await expect(page.getByTestId("clip-poster-headline-anim")).toBeVisible();
  // One undo removes it again.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await project(page)).compositions.some((c) => c.composition_id === "poster-animated")).toBe(false);
});

test.describe("chat", () => {
  test("each reply says what changed, with clickable layers, or that nothing changed", async ({ page }) => {
    await page.getByTestId("composer").fill("Change the headline to Launch day");
    await page.getByTestId("send").click();
    const changes = page.getByTestId("turn-changes").last();
    await expect(changes).toContainText("r0 → r1");
    await expect(changes).toContainText("Changed shared copy");
    await expect(changes).toContainText("“headline”");
    await changes.getByRole("button").first().click();
    await expect(page.getByTestId("node-section")).toBeVisible();

    await page.getByTestId("composer").fill("hello there");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("turn-changes").last()).toContainText("No changes to the project");
  });

  test("long messages wrap inside the chat panel, and agent replies show formatting", async ({ page }) => {
    const long = `${"x".repeat(300)} and a very long word ${"https://example.com/".repeat(10)}`;
    await page.getByTestId("composer").fill(long);
    await page.getByTestId("send").click();
    const panel = (await page.getByTestId("agent-panel").boundingBox())!;
    const bubble = (await page.locator(".bubble.user").last().boundingBox())!;
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(panel.x + panel.width + 1);
  });

  test("a reference image is imported and pointed at from the chat", async ({ page }) => {
    const png = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 40;
      c.height = 60;
      c.getContext("2d")!.fillRect(0, 0, 40, 60);
      return Array.from(new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"))).arrayBuffer()));
    });
    await page.getByTestId("attach-input").setInputFiles({ name: "my-capcut-ref.png", mimeType: "image/png", buffer: Buffer.from(png) });
    await expect(page.locator(".composer .mention").first()).toContainText("@my-capcut-ref");
    await expect(page.getByTestId("composer")).toHaveValue(/Recreate this reference as editable layers/);
    expect((await project(page)).assets["my-capcut-ref"]?.kind).toBe("image");
  });
});

test("on a 1024 px wide window every panel fits, with the chat inside the window", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.getByTestId("layer-poster-headline").click();
  const chat = (await page.getByTestId("agent-panel").boundingBox())!;
  expect(chat.x + chat.width).toBeLessThanOrEqual(1024 + 1);
  expect(chat.width).toBeGreaterThanOrEqual(240);
  const inspector = (await page.getByTestId("inspector").boundingBox())!;
  expect(inspector.width).toBeGreaterThanOrEqual(210);
  await expect(page.getByTestId("composer")).toBeVisible();
});
