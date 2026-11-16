import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Real footage has a keyframe only every few seconds, so a plain seek (above all backwards)
// decodes seconds of video. The preview keeps decoded frames so stepping and scrubbing show at once.
const ffmpeg = createRequire(import.meta.url)("ffmpeg-static") as string;
let file = "";

test.beforeAll(() => {
  file = path.join(mkdtempSync(path.join(os.tmpdir(), "layerstage-scrub-")), "long-gop.webm");
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=540x960:rate=30", "-t", "10", "-c:v", "libvpx-vp9", "-b:v", "2M", "-g", "300", "-deadline", "realtime", "-cpu-used", "8", file]);
});

const hash = (page: Page) =>
  page.getByTestId("stage-canvas").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]!) | 0;
    return h;
  });

async function changesWithin(page: Page, before: number, ms: number) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await hash(page)) !== before) return true;
    await page.waitForTimeout(15);
  }
  return false;
}

test("stepping back and forth and scrubbing show frames at once, like CapCut", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await page.getByTestId("new-video").click();
  await page.getByTestId("import-input").setInputFiles(file);
  await page.getByTestId("media-long-gop").hover();
  await page.getByTestId("add-long-gop").click();
  const r = (await page.getByTestId("ruler").boundingBox())!;
  await page.mouse.click(r.x + r.width * 0.6, r.y + 10);
  // Let the preview read the frames around the playhead.
  await page.waitForTimeout(5000);

  let quick = 0;
  const keys = ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowLeft"];
  for (const key of keys) {
    const before = await hash(page);
    await page.keyboard.press(key);
    if (await changesWithin(page, before, 400)) quick++;
    await page.waitForTimeout(150);
  }
  expect(quick).toBeGreaterThanOrEqual(keys.length - 2);

  await page.mouse.move(r.x + r.width * 0.6, r.y + 10);
  await page.mouse.down();
  let changed = 0;
  let last = await hash(page);
  for (let i = 0; i < 30; i++) {
    await page.mouse.move(r.x + r.width * (0.5 + Math.sin(i / 3) * 0.35), r.y + 10);
    await page.waitForTimeout(40);
    const h = await hash(page);
    if (h !== last) changed++;
    last = h;
  }
  await page.mouse.up();
  expect(changed).toBeGreaterThanOrEqual(18);
});
