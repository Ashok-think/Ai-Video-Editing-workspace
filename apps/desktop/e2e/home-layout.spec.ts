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
