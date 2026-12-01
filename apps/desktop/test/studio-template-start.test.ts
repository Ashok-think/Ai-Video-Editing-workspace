import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "@playwright/test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { copyMotionKit, copyKitFonts } from "../../../packages/engine/src/motion-kit.ts";
import { copyStudioTemplate, resolveLook, sceneHtml, type SceneData } from "../../../packages/engine/src/studio-reel.ts";
import { sceneTextReviewScript, type SceneTextFrame } from "../src/main/scene-text-review.ts";

describe("Studio audio scene first frame", () => {
  let browser: Browser;
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "layerstage-template-start-"));
    browser = await chromium.launch({ headless: true });
  });
  afterAll(async () => {
    await browser?.close();
    const safeRoot = path.resolve(tmpdir()) + path.sep;
    if (dir && path.resolve(dir).startsWith(safeRoot) && path.basename(dir).startsWith("layerstage-template-start-")) await rm(dir, { recursive: true, force: true });
  });
  it("establishes headline, badge and real waveform at the cut even when speech emphasis comes later", async () => {
    const look = resolveLook();
    await copyMotionKit(dir);
    await copyStudioTemplate(dir, "voice-wave");
    const fonts = await copyKitFonts(dir, [look.display.file, look.body.file], { dir: fileURLToPath(new URL("../../../packages/fonts", import.meta.url)) });
    const scene: SceneData = {
      id: "local", template: "voice-wave", name: "Local speech", index: 1, of: 1,
      start: 0, duration: 4, total: 4, stage: { width: 540, height: 960, fps: 30 },
      cuts: [{ t: 0, kind: "establish" }], beats: [], downbeats: [], words: [], marks: {},
      slots: { title: "Speech stays local.", kicker: "ON THIS COMPUTER", number: "03", items: [] },
      spans: { items: [] }, emphasis: [], cues: { titleIn: 2.8 }, chunks: [], images: [], credit: "",
      amps: [.08, .13, .65, .95, .4, .2, .7, .15],
      look: { ...look, fonts: { display: fonts[0]!, body: fonts[1]! } },
      hud: { brand: "LAYERSTAGE", index: "" }, seed: 7,
    };
    await writeFile(path.join(dir, "index.html"), sceneHtml(scene));
    const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
    try {
      await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
      await page.evaluate(() => (window as any).layerstage.ready);
      for (const time of [0, 0.1, 0.35]) {
        await page.evaluate((time) => (window as any).layerstage.seek(time), time);
        const review = await page.evaluate(sceneTextReviewScript(Math.round(time * 30), time, 540, 960, 17)) as SceneTextFrame;
        expect(review.truncated).toBe(false);
        expect(review.findings.filter((finding) => finding.severity === "fix")).toEqual([]);
        const headline = review.elements.find((element) => element.element_id === "voice-title");
        expect(headline?.text).toBe("Speech stays local.");
        expect(headline?.visible_glyphs).toBe(17);
        expect(headline?.clipped_glyphs).toBe(0);
        expect(review.elements.some((element) => element.element_id === "voice-badge" && element.text.includes("ON THIS COMPUTER") && element.clipped_glyphs === 0)).toBe(true);
        expect(await page.locator('[data-layerstage-id="voice-waveform"] .lsm-wave-bar').count()).toBe(scene.amps.length);
        expect(await page.locator('[data-layerstage-id="voice-waveform"] .lsm-wave-bar').evaluateAll((bars) => bars.every((bar) => {
          const style = getComputedStyle(bar);
          return Number(style.opacity) > .99 && new DOMMatrixReadOnly(style.transform).m22 > .99;
        }))).toBe(true);
      }
    } finally {
      await page.close();
    }
  });
});
