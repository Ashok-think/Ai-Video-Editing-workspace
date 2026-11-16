import { expect, test, type Page } from "@playwright/test";

const TPS = 705_600_000;
async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}
const reelNode = async (page: Page, id: string) => (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes.find((n) => n.node_id === id)! as Record<string, any>;

test.describe("chats", () => {
  test("each project has its own chats; New chat starts over and the earlier one stays in the list", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("composer").fill("Change the headline to Poster chat");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("agent-reply")).toContainText("Poster chat");

    // Another project: its chat is empty.
    await page.getByTestId("go-home").click();
    await page.getByTestId("new-video").click();
    await expect(page.getByTestId("project-name")).toHaveText("Untitled video");
    await expect(page.getByTestId("turn")).toHaveCount(0);
    await page.getByTestId("composer").fill("hello from the video");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("turn")).toHaveCount(1);

    // Back in the first project, its own chat is still there.
    await page.getByTestId("go-home").click();
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await expect(page.getByTestId("turn")).toHaveCount(1);
    await expect(page.getByTestId("turn")).toContainText("Poster chat");

    // New chat, then reopen the earlier one from the list.
    await page.getByTestId("new-chat").click();
    await expect(page.getByTestId("turn")).toHaveCount(0);
    await page.getByTestId("chat-history").click();
    const items = page.getByTestId("chat-item");
    await expect(items).toHaveCount(2);
    await items.filter({ hasText: "Poster chat" }).click();
    await expect(page.getByTestId("turn")).toContainText("Poster chat");

    // Chats are kept after a reload.
    await page.reload();
    await expect(page.getByTestId("turn")).toContainText("Poster chat");
  });
});

test.describe("video editing", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await expect(page.getByTestId("timeline")).toBeVisible();
  });

  test("timeline keyframes can be selected, dragged in time and deleted", async ({ page }) => {
    const before = await reelNode(page, "reel-headline");
    const times = [...new Set((before.animations as { keys: { at: number }[] }[]).flatMap((a) => a.keys.map((k) => k.at)))].sort((a, b) => a - b);
    const first = page.getByTestId(`kf-reel-headline-${times[1]}`);
    await first.click();
    await expect(first).toHaveClass(/on/);
    await expect(page.getByTestId("node-section")).toBeVisible();
    // The playhead jumps to the keyframe.
    const start = before.timing.start as number;
    const seconds = (start + times[1]!) / TPS;
    await expect(page.getByTestId("timecode")).toContainText(`00:0${Math.floor(seconds)}`);

    // Drag it about half a second later.
    const accent = (await page.getByTestId("clip-reel-accent").boundingBox())!;
    const pxPerSecond = accent.width / 8;
    const box = (await first.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + pxPerSecond / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => ((await reelNode(page, "reel-headline")).animations as { keys: { at: number }[] }[]).flatMap((a) => a.keys.map((k) => k.at)).includes(times[1]!)).toBe(false);

    // Delete removes the selected keyframe, not the layer.
    const count = () => reelNode(page, "reel-headline").then((n) => [...new Set((n.animations as { keys: { at: number }[] }[]).flatMap((a) => a.keys.map((k) => k.at)))].length);
    const was = await count();
    await page.keyboard.press("Delete");
    await expect.poll(count).toBe(was - 1);
    expect(await reelNode(page, "reel-headline")).toBeTruthy();
  });

  test("the edit panel has CapCut-style tabs, and In, Out and Loop animations with a duration", async ({ page }) => {
    await page.getByTestId("layer-reel-cta-bg").click();
    await expect(page.getByTestId("edit-tab-shape")).toBeVisible();
    await page.getByTestId("edit-tab-animation").click();
    await expect(page.getByTestId("motion-panel")).toBeVisible();

    await page.getByTestId("motion-in-pop").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.in?.preset).toBe("pop");
    await page.getByTestId("motion-slot-loop").click();
    await page.getByTestId("motion-loop-pulse").click();
    await page.getByTestId("motion-slot-out").click();
    await page.getByTestId("motion-out-fade").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion).toEqual({ in: { preset: "pop", seconds: 0.5 }, loop: { preset: "pulse", seconds: 1 }, out: { preset: "fade", seconds: 0.5 } });

    // Longer Out.
    const slider = page.getByTestId("motion-seconds");
    await slider.focus();
    for (let i = 0; i < 5; i++) await slider.press("ArrowRight");
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.out?.seconds).toBe(1);

    // The tab stays when another layer of the same kind is selected; a band shows on the clip.
    await expect(page.getByTestId("clip-reel-cta-bg").locator(".motion-band.in")).toHaveCount(1);
    await page.getByTestId("motion-slot-in").click();
    await page.getByTestId("motion-in-none").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.in).toBeUndefined();

    // Text layers get typewriter; video layers have a separate Audio tab.
    await page.getByTestId("layer-reel-headline").click();
    await page.getByTestId("edit-tab-animation").click();
    await expect(page.getByTestId("motion-in-typewriter")).toBeVisible();
    await page.getByTestId("layer-reel-background").click();
    await page.getByTestId("edit-tab-audio").click();
    await expect(page.getByTestId("media-sound")).toBeVisible();
    await page.getByTestId("edit-tab-video").click();
    await expect(page.getByTestId("media-section")).toBeVisible();
    await expect(page.getByTestId("media-volume")).toHaveCount(0);
  });

  test("the preview zooms to Fit, fixed sizes and with Ctrl + scroll", async ({ page }) => {
    const width = async () => (await page.getByTestId("stage-canvas").boundingBox())!.width;
    const fit = await width();
    await page.getByTestId("zoom-select").selectOption("1");
    await expect.poll(width).toBeCloseTo(1080, -1);
    await page.getByTestId("zoom-out").click();
    await expect.poll(width).toBeCloseTo(810, -1);
    await page.getByTestId("zoom-select").selectOption("fit");
    await expect.poll(width).toBeCloseTo(fit, 0);
    const stage = (await page.getByTestId("stage").boundingBox())!;
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect.poll(width).toBeGreaterThan(fit + 5);
    // Selecting still works when zoomed: clicking the canvas picks a layer.
    await page.getByTestId("zoom-select").selectOption("0.25");
    const c = (await page.getByTestId("stage-canvas").boundingBox())!;
    await page.mouse.click(c.x + c.width / 2, c.y + 1540 * 0.25 + 30);
    await expect(page.getByTestId("node-section")).toBeVisible();
  });
});
