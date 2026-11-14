import { expect, test, type Page } from "@playwright/test";

const TPS = 705_600_000;

async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}

async function reelNode(page: Page, id: string) {
  const p = await project(page);
  return p.compositions.find((c) => c.composition_id === "reel")!.nodes.find((n) => n.node_id === id)!;
}

/** The stage canvas as a data URL, to compare what is painted. */
const canvasImage = (page: Page) => page.getByTestId("stage-canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());

/** Clicks the ruler at a time, using the full-length accent clip to find the scale. */
async function seek(page: Page, seconds: number) {
  const ruler = (await page.getByTestId("ruler").boundingBox())!;
  const clip = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  await page.mouse.click(clip.x + (clip.width / 8) * seconds + 1, ruler.y + ruler.height / 2);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/?project=example");
  await expect(page.getByTestId("revision")).toContainText("r0");
  await page.getByTestId("comp-reel").click();
  await expect(page.getByTestId("timeline")).toBeVisible();
});

test("the reel shows its video clip and audio tracks with waveforms", async ({ page }) => {
  await expect(page.getByTestId("clip-reel-background")).toBeVisible();
  await expect(page.getByTestId("clip-reel-music")).toBeVisible();
  await expect(page.getByTestId("clip-reel-whoosh")).toBeVisible();
  // Sound tracks sit under the picture tracks.
  const lastPicture = (await page.getByTestId("layer-reel-background").boundingBox())!;
  const music = (await page.getByTestId("layer-reel-music").boundingBox())!;
  expect(music.y).toBeGreaterThan(lastPicture.y);
  // Waveforms are decoded from the actual files.
  await expect(page.getByTestId("wave-reel-music")).toHaveAttribute("data-ready", "1", { timeout: 15_000 });
  await expect(page.getByTestId("wave-reel-whoosh")).toHaveAttribute("data-ready", "1");
  // The whoosh clip is placed at 4.4 s for 0.8 s.
  const whoosh = (await page.getByTestId("clip-reel-whoosh").boundingBox())!;
  const accent = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  expect((whoosh.x - accent.x) / (accent.width / 8)).toBeCloseTo(4.4, 1);
});

test("the background video is painted on the stage and follows the playhead", async ({ page }) => {
  // Between 5 s and 7 s every other layer is still, so any change comes from the video.
  await seek(page, 5);
  await expect(page.getByTestId("timecode")).toContainText("00:05:00");
  await expect.poll(async () => (await canvasImage(page)).length, { timeout: 15_000 }).toBeGreaterThan(1000);
  let at5 = "";
  await expect
    .poll(async () => {
      const a = await canvasImage(page);
      const same = a === at5;
      at5 = a;
      return same;
    }, { timeout: 15_000 })
    .toBe(true);
  await seek(page, 7);
  await expect(page.getByTestId("timecode")).toContainText("00:07:00");
  await expect.poll(() => canvasImage(page), { timeout: 15_000 }).not.toBe(at5);

  // Hiding the video layer changes the picture too.
  const shown = await canvasImage(page);
  await page.getByTestId("layer-reel-background").hover();
  await page.getByTestId("layer-reel-background").getByRole("button", { name: "Hide layer" }).click();
  await expect(page.getByTestId("revision")).toContainText("r1");
  await expect.poll(() => canvasImage(page)).not.toBe(shown);
});

test("volume, fades and mute of the music are edited in the inspector", async ({ page }) => {
  await page.getByTestId("layer-reel-music").click();
  await expect(page.getByTestId("media-section")).toContainText("Audio");
  // Audio has no position, size or animation.
  await expect(page.getByTestId("field-x")).toHaveCount(0);
  await expect(page.getByTestId("animation-section")).toHaveCount(0);

  await page.getByTestId("media-volume").fill("50");
  await page.getByTestId("media-volume").press("Enter");
  await expect(page.getByTestId("revision")).toContainText("r1");
  await page.getByTestId("media-fade-in").fill("1");
  await page.getByTestId("media-fade-in").press("Enter");
  await expect(page.getByTestId("revision")).toContainText("r2");
  let music = await reelNode(page, "reel-music");
  expect(music.type === "audio" && [music.volume, music.fade_in]).toEqual([0.5, TPS]);
  await expect(page.getByTestId("clip-reel-music")).toContainText("50%");

  await page.getByTestId("mute-reel-music").click();
  await expect(page.getByTestId("revision")).toContainText("r3");
  music = await reelNode(page, "reel-music");
  expect(music.hidden).toBe(true);
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("revision")).toContainText("r4");
  expect((await reelNode(page, "reel-music")).hidden).toBeUndefined();
});

test("trimming the start of the video clip moves its in-point in the file", async ({ page }) => {
  const accent = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  const pxPerSecond = accent.width / 8;
  // The video track is below the fold of the default timeline height.
  await page.getByTestId("clip-reel-background").scrollIntoViewIfNeeded();
  const handle = (await page.getByTestId("trim-start-reel-background").boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + pxPerSecond, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const v = await reelNode(page, "reel-background");
  if (v.type !== "video") throw new Error("expected a video node");
  const tpf = TPS / 30;
  expect(v.timing!.start % tpf).toBe(0);
  expect(v.timing!.start).toBeGreaterThan(0.8 * TPS);
  // The picture at any later time is unchanged: the in-point moved by exactly the trim.
  expect(v.source_start).toBe(v.timing!.start);
  expect(v.timing!.start + v.timing!.duration).toBe(8 * TPS);

  // The end cannot be dragged past the end of the file (or the composition).
  const end = (await page.getByTestId("trim-end-reel-background").boundingBox())!;
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2 + pxPerSecond * 2, end.y + end.height / 2, { steps: 4 });
  await page.mouse.up();
  const after = await reelNode(page, "reel-background");
  expect(after.timing!.start + after.timing!.duration).toBe(8 * TPS);
});

test("splitting the music keeps the fade out on the second part", async ({ page }) => {
  await seek(page, 4);
  await page.getByTestId("layer-reel-music").click();
  await page.getByTestId("split").click();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const p = await project(page);
  const parts = p.compositions.find((c) => c.composition_id === "reel")!.nodes.filter((n) => n.node_id.startsWith("reel-music"));
  expect(parts).toHaveLength(2);
  const [a, b] = parts;
  if (a!.type !== "audio" || b!.type !== "audio") throw new Error("expected audio");
  expect([a!.fade_out, b!.fade_in, b!.fade_out]).toEqual([0, 0, 1.5 * TPS]);
  expect(b!.source_start).toBe(b!.timing!.start);
});

test("video and audio are added from the media panel at the playhead", async ({ page }) => {
  await seek(page, 2);
  await page.getByTestId("media-filter-audio").click();
  await expect(page.getByTestId("media-motion-loop")).toHaveCount(0);
  await page.getByTestId("media-sfx-whoosh").hover();
  await page.getByTestId("add-sfx-whoosh").click();
  await expect(page.getByTestId("revision")).toContainText("r1");
  const p = await project(page);
  const added = p.compositions.find((c) => c.composition_id === "reel")!.nodes.at(-1)!;
  expect(added.type === "audio" && [added.role, added.timing!.start]).toEqual(["sfx", 2 * TPS]);
  await expect(page.getByTestId(`clip-${added.node_id}`)).toBeVisible();

  // Video clips need a video composition: the still poster refuses them with a clear message.
  await page.getByTestId("comp-poster").click();
  await page.getByTestId("media-filter-video").click();
  await page.getByTestId("media-motion-loop").hover();
  await page.getByTestId("add-motion-loop").click();
  await expect(page.getByTestId("notice")).toContainText("video compositions");
  await expect(page.getByTestId("revision")).toContainText("r1");
});

test("playback runs with sound and video without page errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByTestId("play").click();
  await expect.poll(async () => (await page.getByTestId("timecode").textContent()) ?? "", { timeout: 10_000 }).toMatch(/^00:0[1-7]/);
  await page.getByTestId("play").click();
  expect(errors).toEqual([]);
});

test("J plays backwards and L forwards, faster on each press; K stops", async ({ page }) => {
  await page.keyboard.press("End");
  const end = await page.getByTestId("timecode").textContent();
  await page.keyboard.press("j");
  await expect(page.getByTestId("play-rate")).toHaveText("◀ 1×");
  await page.keyboard.press("j");
  await expect(page.getByTestId("play-rate")).toHaveText("◀ 2×");
  await page.waitForTimeout(400);
  await page.keyboard.press("k");
  await expect(page.getByTestId("play-rate")).toHaveCount(0);
  // Moved back from the last frame.
  expect(await page.getByTestId("timecode").textContent()).not.toBe(end);
  await page.keyboard.press("l");
  await page.keyboard.press("l");
  await page.keyboard.press("l");
  await expect(page.getByTestId("play-rate")).toHaveText("4×");
  await page.keyboard.press("l");
  await expect(page.getByTestId("play-rate")).toHaveText("4×");
  await page.keyboard.press("k");
});
