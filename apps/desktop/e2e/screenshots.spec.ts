import path from "node:path";
import { expect, test } from "@playwright/test";

// Not an assertion test: refreshes the README screenshots. Run with
//   SCREENSHOTS=1 pnpm --filter @layerstage/desktop exec playwright test e2e/screenshots.spec.ts
const out = process.env.SCREENSHOT_DIR ?? path.resolve(import.meta.dirname, "../../../docs/images");

test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to refresh docs/images");
test.use({ viewport: { width: 1600, height: 960 } });

test("editor screenshots", async ({ page }) => {
  await page.goto("/?project=example");
  await expect(page.getByTestId("project-name")).toBeVisible();
  await page.waitForTimeout(500);

  // Reel with a selected headline, playhead mid-way, and a finished demo agent turn.
  await page.getByTestId("comp-reel").click();
  await page.getByTestId("layer-reel-headline").click();
  const r = (await page.getByTestId("ruler").boundingBox())!;
  await page.mouse.click(r.x + r.width * 0.42, r.y + 10);
  await page.getByTestId("composer").fill("Add a fade in to the reel headline");
  await page.getByTestId("composer").press("Enter");
  await expect(page.getByTestId("agent-reply")).toBeVisible();
  await page.getByTestId("steps-toggle").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, "editor-reel.png") });

  // A video generated from the chat, open on the timeline with a generated layer selected.
  await page.getByTestId("composer").fill("Make a 8 second video about our summer sale: Up to 50% off; Free shipping; Ends Sunday");
  await page.getByTestId("composer").press("Enter");
  await expect(page.getByTestId("agent-reply").last()).toContainText("editable");
  await page.getByText("Point 2", { exact: true }).first().click();
  const r2 = (await page.getByTestId("ruler").boundingBox())!;
  await page.mouse.click(r2.x + r2.width * 0.42, r2.y + 10);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, "editor-generated-video.png") });

  // Reel with its background video, music and sound effect: waveforms on the timeline, audio inspector open.
  await page.getByTestId("comp-reel").click();
  await page.evaluate(() => localStorage.setItem("layerstage.layout.v1", JSON.stringify({ timeline: 420 })));
  await page.reload();
  await page.getByTestId("comp-reel").click();
  await page.getByTestId("rail-captions").click();
  await page.getByTestId("captions-text").fill("Stop scrolling. Every layer stays editable.");
  await page.getByTestId("caption-style-bold").click();
  await page.getByTestId("captions-add").click();
  await page.getByTestId("layer-reel-music").click();
  await expect(page.getByTestId("wave-reel-music")).toHaveAttribute("data-ready", "1", { timeout: 15_000 });
  const r3 = (await page.getByTestId("ruler").boundingBox())!;
  await page.mouse.click(r3.x + r3.width * 0.55, r3.y + 10);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, "editor-media.png") });
  await page.evaluate(() => localStorage.removeItem("layerstage.layout.v1"));
  await page.reload();

  // Poster with the brand kit open.
  await page.getByTestId("comp-poster").click();
  await page.getByTestId("rail-brand").click();
  await page.getByTestId("layer-poster-headline").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, "editor-poster.png") });
});

test("home, settings and light theme screenshots", async ({ page }) => {
  // A project with a saved thumbnail, so the home screen shows real cards.
  await page.goto("/");
  await page.getByTestId("new-video-16:9").click();
  await page.getByTestId("rail-text").click();
  await page.getByTestId("add-text-heading").click();
  await page.getByTestId("go-home").click();
  await expect(page.getByTestId("project-Untitled video")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, "home.png") });

  await page.getByTestId("home-connections").click();
  await expect(page.getByTestId("connection-claude")).toBeVisible();
  await page.screenshot({ path: path.join(out, "settings-connections.png") });
  await page.getByTestId("settings-tab-guide").click();
  await page.getByTestId("guide").getByText("I ran claude in a terminal").click();
  await page.screenshot({ path: path.join(out, "settings-guide.png") });
  await page.getByTestId("settings-tab-skills").click();
  await page.getByTestId("skill-write").click();
  await page.screenshot({ path: path.join(out, "settings-skills.png") });

  await page.getByTestId("settings-tab-appearance").click();
  await page.getByTestId("theme-light").click();
  await page.getByTestId("accent-blue").click();
  await page.keyboard.press("Escape");
  await page.getByTestId("project-Launch kit").getByRole("button").first().click();
  await page.getByTestId("comp-reel").click();
  await page.getByTestId("layer-reel-music").click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, "editor-light.png") });
  await page.getByTestId("open-settings").click();
  await page.getByTestId("theme-dark").click();
  await page.getByTestId("accent-violet").click();
});
