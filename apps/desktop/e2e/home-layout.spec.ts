import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 800 } });

test("Home shows the studio as a card; Open Creative Studio opens the studio page and Back returns", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  // Home: entry card, Layer Editor cards with descriptions, side cards, no brief form.
  await expect(page.getByTestId("creative-studio")).toHaveText("Open Creative Studio");
  await expect(page.getByText("Timeline, video, music, text and animation")).toBeVisible();
  await expect(page.getByTestId("home-agents")).toBeVisible();
  await expect(page.getByTestId("ai-prompt")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Collapse navigation" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/home-layout-home.png" });
  // The studio page: the brief form with its controls, then Back to projects.
  await page.getByTestId("creative-studio").click();
  await expect(page.getByTestId("ai-prompt")).toBeFocused();
  const output = (await page.getByTestId("studio-kind").boundingBox())!;
  const ratio = (await page.getByTestId("studio-ratio").boundingBox())!;
  expect(ratio.y).toBeGreaterThan(output.y + output.height);
  await page.screenshot({ path: "test-results/studio-creation-full.png", fullPage: true });
  await page.getByText("Advanced settings", { exact: true }).click();
  await expect(page.getByTestId("ai-duration")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "AI Creative Studio" })).toBeVisible();
  await expect(page.getByTestId("new-video-card")).toHaveCount(0);
  await page.screenshot({ path: "test-results/home-layout-studio.png" });
  await page.getByTestId("modal-close").click();
  await expect(page.getByTestId("creative-studio")).toBeVisible();
  await expect(page.getByTestId("ai-prompt")).toHaveCount(0);
});

test("the Layer Editor keeps its original chat on the right", async ({ page }) => {
  await page.goto("/?project=example");
  await expect(page.getByTestId("project-name")).toHaveText("Launch kit");
  const chat = page.locator(".workspace > .agent-panel");
  await expect(chat).toBeVisible();
  const chatBox = (await chat.boundingBox())!;
  const viewer = (await page.getByTestId("viewer").boundingBox())!;
  expect(chatBox.x).toBeGreaterThan(viewer.x + viewer.width);
  await page.screenshot({ path: "test-results/home-layout-editor.png" });
});

test("Studio directions preserve a written brief and work on a narrow screen", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("creative-studio").click();
  const brief = page.getByTestId("ai-prompt");
  await brief.fill("My original launch story with supplied footage.");
  await page.getByTestId("studio-start-explain").click();
  await expect(brief).toHaveValue("My original launch story with supplied footage.");
  await expect(page.getByTestId("studio-start-explain")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("studio-start-poster").click();
  await expect(page.getByTestId("studio-kind")).toHaveValue("image");
  await expect(brief).toHaveValue("My original launch story with supplied footage.");
  await page.setViewportSize({ width: 740, height: 900 });
  await expect(brief).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/studio-creation-narrow.png", fullPage: true });
});

test("Studio reopens with media, the viewer and right-hand chat", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("layerstage.studio.layout.examples/launch-kit (in memory)", JSON.stringify({
      showLeft: true, showInspector: false, showAgent: true,
    }));
  });
  await page.goto("/?project=example");
  const chat = page.getByTestId("agent-panel");
  const viewer = page.getByTestId("viewer");
  await expect(chat).toBeVisible();
  await expect(page.getByRole("group", { name: "Studio view" })).toBeVisible();
  await page.getByTestId("comp-reel").click();
  const chatBox = (await chat.boundingBox())!;
  const viewerBox = (await viewer.boundingBox())!;
  expect(chatBox.x).toBeGreaterThanOrEqual(viewerBox.x + viewerBox.width);
  await expect(page.getByTestId("canvas-ratio")).toBeVisible();
  await expect(page.getByTestId("canvas-ratio")).toHaveValue("9:16");
  await page.getByTestId("mode-pro").click();
  await page.getByText("Production settings", { exact: true }).click();
  // Production settings: the creative approach and the style (learned from the training videos).
  await expect(page.getByTestId("pro-target-bar").locator("select")).toHaveCount(2);
  await expect(page.getByTestId("pro-style")).toContainText("Style: Auto");
  await expect(page.getByTestId("pro-target-bar").getByRole("spinbutton")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reference and credits" })).toBeVisible();
  await page.screenshot({ path: "test-results/studio-editor-right-chat.png" });
});
