import { expect, test } from "@playwright/test";
import { SCENE_ASSETS_READY } from "../src/main/scene-assets.ts";

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="red"/></svg>';

test("waits for a seek-introduced image, reuses decoding, and waits again after replacement", async ({ page }) => {
  let release!: () => void;
  let requested = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("https://scene.test/**", async (route) => {
    if (route.request().url().endsWith("replacement.svg")) { requested = true; await gate; }
    await route.fulfill({ contentType: "image/svg+xml", body: svg });
  });
  await page.setContent('<img id="art">');
  await page.evaluate(() => {
    const image = document.querySelector("img")!;
    const decode = image.decode.bind(image);
    Object.assign(window, { decodeCalls: 0, settled: false });
    image.decode = () => { (window as unknown as { decodeCalls: number }).decodeCalls++; return decode(); };
    image.src = "https://scene.test/first.svg";
  });
  await page.evaluate(SCENE_ASSETS_READY);
  await page.evaluate(SCENE_ASSETS_READY);
  expect(await page.evaluate("window.decodeCalls")).toBe(1);
  // currentSrc can still point to the old image immediately after src changes.
  await page.evaluate('document.querySelector("img").src = "https://scene.test/replacement.svg";');
  await page.evaluate(`${SCENE_ASSETS_READY}.then(() => { window.settled = true; }); void 0;`);
  await expect.poll(() => requested).toBe(true);
  expect(await page.evaluate("window.settled")).toBe(false);
  release();
  await expect.poll(() => page.evaluate("window.settled")).toBe(true);
  expect(await page.evaluate("window.decodeCalls")).toBe(2);
  expect(await page.evaluate('document.querySelector("img").naturalWidth')).toBe(120);
});

test("waits for image assets inside SVG scenes", async ({ page }) => {
  let release!: () => void;
  let requested = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("https://scene.test/subject.svg", async (route) => {
    requested = true;
    await gate;
    await route.fulfill({ contentType: "image/svg+xml", body: svg });
  });
  await page.setContent('<svg xmlns="http://www.w3.org/2000/svg"><image id="art" width="120" height="80"/></svg>');
  await page.evaluate('document.querySelector("image").setAttribute("href", "https://scene.test/subject.svg"); window.settled = false;');
  await page.evaluate(`${SCENE_ASSETS_READY}.then(() => { window.settled = true; }); void 0;`);
  await expect.poll(() => requested).toBe(true);
  expect(await page.evaluate("window.settled")).toBe(false);
  release();
  await expect.poll(() => page.evaluate("window.settled")).toBe(true);
});

test("reports broken images instead of accepting an incomplete frame", async ({ page }) => {
  await page.route("https://scene.test/missing.jpg", (route) => route.fulfill({ status: 404, body: "missing" }));
  await page.setContent('<img src="https://scene.test/missing.jpg">');
  await expect(page.evaluate(SCENE_ASSETS_READY)).rejects.toThrow("Scene image could not be decoded: https://scene.test/missing.jpg");
});
