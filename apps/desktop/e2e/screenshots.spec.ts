import path from "node:path";
import { test } from "@playwright/test";

// Not an assertion test: refreshes the README screenshots. Run with
//   SCREENSHOTS=1 pnpm --filter @layerstage/desktop exec playwright test e2e/screenshots.spec.ts
const out = path.resolve(import.meta.dirname, "../../../docs/images");

test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to refresh docs/images");

test("editor screenshots", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("layer-poster-headline").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, "editor-poster.png") });

  await page.getByTestId("comp-reel").click();
  await page.getByTestId("layer-reel-headline").click();
  const r = (await page.getByTestId("ruler").boundingBox())!;
  await page.mouse.click(r.x + r.width * 0.7, r.y + 8);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, "editor-reel.png") });
});
