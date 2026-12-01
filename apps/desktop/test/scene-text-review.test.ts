import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";
import { SCENE_ASSETS_READY } from "../src/main/scene-assets.ts";
import { sceneTextReport, sceneTextReviewScript, sceneTextSampleFrames, type SceneTextFrame } from "../src/main/scene-text-review.ts";

describe("scene text sample planning", () => {
  it("bounds coverage and includes scene edges plus requested handovers", () => {
    const frames = sceneTextSampleFrames(120, 12, [30]);
    expect(frames).toHaveLength(12);
    expect(frames).toEqual(expect.arrayContaining([0, 1, 29, 30, 31, 118, 119]));
    expect(sceneTextSampleFrames(1)).toEqual([0]);
    expect(sceneTextSampleFrames(500, 100)).toHaveLength(12);
    expect(sceneTextSampleFrames(120).some((frame) => frame > 85 && frame < 118)).toBe(true);
  });
});

describe("actual Chromium DOM and seek readiness", () => {
  let browser: Browser;
  let page: Page;
  let video: string;
  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
    if (!ffmpeg) throw new Error("The bundled FFmpeg is unavailable for the local video readiness fixture.");
    const buffer = execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=32x32:r=10", "-t", "1", "-an", "-c:v", "libvpx", "-deadline", "realtime", "-f", "webm", "pipe:1"], { windowsHide: true, maxBuffer: 1024 * 1024 });
    video = "data:video/webm;base64," + buffer.toString("base64");
  }, 30_000);
  beforeEach(async () => {
    page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.route("**/*", (route) => route.abort());
  });
  afterEach(async () => { await page?.close(); });
  afterAll(async () => { await browser?.close(); });
  const measure = (frame = 0, time = 0) => page.evaluate(sceneTextReviewScript(frame, time, 800, 600, 20)) as Promise<SceneTextFrame>;

  it("measures real HTML/SVG character boxes and clipping while excluding invisible text", async () => {
    await page.setContent(`<style>body{margin:0}div,span{font:32px Arial}</style>
      <div data-layerstage-id="title" style="position:absolute;left:30px;top:20px">Readable title</div>
      <div data-layerstage-id="outside" style="position:absolute;left:780px;top:100px;white-space:nowrap">Outside frame</div>
      <div style="position:absolute;left:30px;top:170px;width:80px;height:50px;overflow:hidden"><span data-layerstage-id="masked" style="white-space:nowrap">A clipped sentence</span></div>
      <div data-layerstage-id="tiny" style="position:absolute;left:30px;top:260px;font-size:8px">Small note</div>
      <div data-layerstage-id="hidden" style="opacity:0">Invisible</div>
      <svg style="position:absolute;left:30px;top:340px" width="300" height="100"><text data-layerstage-id="svg-label" x="0" y="40" font-size="32">SVG text</text></svg>`);
    const result = await measure(6, .2);
    expect(result.elements.map((element) => element.element_id)).toEqual(expect.arrayContaining(["title", "outside", "masked", "tiny", "svg-label"]));
    expect(result.elements.some((element) => element.element_id === "hidden")).toBe(false);
    expect(result.elements.find((element) => element.element_id === "title")!.glyph_boxes.length).toBeGreaterThan(5);
    expect(result.findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "clipped_text", basis: "technical", element_id: "outside", frame: 6, time: .2 }),
      expect.objectContaining({ kind: "clipped_text", element_id: "masked" }),
      expect.objectContaining({ kind: "small_text", basis: "heuristic", element_id: "tiny" }),
    ]));
    const report = sceneTextReport({ width: 800, height: 600, fps: 30 }, [result]);
    expect(report.schema_version).toBe(1);
    expect(report.findings).toEqual(result.findings);
    expect(report.limitations.some((limitation) => limitation.includes("Canvas") || limitation.includes("canvas"))).toBe(true);
  });

  it("separates overlap heuristics from explicit intentional composition", async () => {
    await page.setContent(`<style>body{margin:0}.text{position:absolute;left:40px;top:40px;font:40px Arial;white-space:nowrap}</style>
      <div class="text" data-layerstage-id="front">OVERLAP</div><div class="text" data-layerstage-id="back" style="left:45px">OVERLAP</div>
      <div data-layerstage-id="caption" style="position:absolute;left:40px;top:180px;font:24px Arial">A <span>nested phrase</span></div>`);
    const before = await measure();
    expect(before.findings).toContainEqual(expect.objectContaining({ kind: "text_overlap", basis: "heuristic", element_id: "front", related_element_id: "back" }));
    await page.locator('[data-layerstage-id="front"]').evaluate((element) => element.setAttribute("data-layerstage-allow-overlap", "back"));
    const allowed = await measure();
    expect(allowed.findings.filter((finding) => finding.kind === "text_overlap")).toEqual([]);
    expect(allowed.elements.find((element) => element.element_id === "front")!.allow_overlap).toEqual(["back"]);
  });

  it("honors clipping and small-text allowances and stays deterministic across seeks", async () => {
    await page.setContent(`<style>body{margin:0}</style><div data-layerstage-id="moving" data-layerstage-allow-clip data-layerstage-allow-small-text style="position:absolute;top:20px;white-space:nowrap;font:8px Arial">Move this caption</div>
      <script>window.layerstage={seek(t){document.querySelector('div').style.left=(760+t*60)+'px'}}</script>`);
    await page.evaluate("window.layerstage.seek(.8)");
    const first = await measure(24, .8);
    expect(first.elements[0]!.clipped_glyphs).toBeGreaterThan(0);
    expect(first.findings).toEqual([]);
    await page.evaluate("window.layerstage.seek(.1)");
    await measure(3, .1);
    await page.evaluate("window.layerstage.seek(.8)");
    expect(await measure(24, .8)).toEqual(first);
  });

  it("reports actual failed used font faces while leaving unloaded optional faces alone", async () => {
    await page.setContent('<div data-layerstage-id="font-title" style="font:32px serif">Lead <span style="font-family:BrokenFace,serif">Fallback text</span></div>');
    await page.evaluate(async () => {
      const unused = new FontFace("OptionalFace", "url(data:font/woff2;base64,AAAA)");
      const failed = new FontFace("BrokenFace", "url(data:font/woff2;base64,AAAA)");
      document.fonts.add(unused); document.fonts.add(failed);
      await failed.load().catch(() => {});
      await document.fonts.ready;
    });
    const result = await measure();
    expect(result.font_failures).toEqual(["BrokenFace"]);
    expect(result.findings).toContainEqual(expect.objectContaining({ kind: "font_load_failure", basis: "technical", element_id: "font-title" }));
  });

  it("bounds element, character and finding collection on large scenes", async () => {
    await page.setContent(Array.from({ length: 200 }, (_, index) => `<div data-layerstage-id="text-${index}" style="position:absolute;left:0;top:0;font:24px Arial">ABCDEFGHIJKLMNOPQRSTUVWXYZ</div>`).join(""));
    const result = await measure();
    expect(result.truncated).toBe(true);
    expect(result.elements.length).toBeLessThanOrEqual(120);
    expect(result.elements.reduce((sum, element) => sum + element.glyph_boxes.length, 0)).toBeLessThanOrEqual(2048);
    expect(result.findings.length).toBeLessThanOrEqual(160);
    await page.setContent(Array.from({ length: 200 }, (_, index) => `<div data-layerstage-id="tiny-${index}" style="position:absolute;left:799px;top:0;font:8px Arial">A</div>`).join(""));
    const manyFindings = await measure();
    expect(manyFindings.truncated).toBe(true);
    expect(manyFindings.findings.length).toBeLessThanOrEqual(160);
  });

  it("waits for images replaced at a scene handover", async () => {
    const image = (size: number) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="red"/></svg>`);
    await page.setContent(`<img id="picture" src="${image(2)}">`);
    await page.evaluate(SCENE_ASSETS_READY);
    await page.locator("img").evaluate((element, src) => { (element as HTMLImageElement).src = src; }, image(4));
    await page.evaluate(SCENE_ASSETS_READY);
    expect(await page.locator("img").evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(4);
  });

  it("waits for a source video's new seek and freezes its wall clock", async () => {
    await page.setContent(`<video id="clip" preload="auto" src="${video}"></video>`);
    await page.locator("video").evaluate((element) => { (element as HTMLVideoElement).currentTime = .6; });
    await page.evaluate(SCENE_ASSETS_READY);
    const state = await page.locator("video").evaluate((element) => {
      const media = element as HTMLVideoElement;
      return { time: media.currentTime, seeking: media.seeking, ready: media.readyState, paused: media.paused };
    });
    expect(state).toEqual({ time: .6, seeking: false, ready: expect.any(Number), paused: true });
    expect(state.ready).toBeGreaterThanOrEqual(2);
  });
});
