/**
 * Home poster templates in the real desktop app: a template opens as an editable poster of native layers with
 * its bundled sample photo, and one Brand panel change restyles it while the derived button colours stay readable.
 */
import { _electron as electron, expect, test } from "@playwright/test";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Project } from "@layerstage/core";

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };

test("a poster template opens as editable layers and the Brand panel restyles it", async () => {
  test.setTimeout(120_000);
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-poster-templates-"));
  const projects = path.join(dir, "projects");
  const app = await electron.launch({
    executablePath: process.env.LAYERSTAGE_APP_EXECUTABLE,
    args: process.env.LAYERSTAGE_APP_EXECUTABLE ? [] : [path.resolve("out/main/index.js")],
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "ELECTRON_RUN_AS_NODE")), LAYERSTAGE_USER_DATA: dir, LAYERSTAGE_PROJECTS_DIR: projects, LAYERSTAGE_NO_UPDATES: "1" } as Record<string, string>,
  });
  try {
    const page = await app.firstWindow();
    await expect(page.getByTestId("poster-templates")).toBeVisible();
    await expect(page.getByTestId("poster-template-magazine-cover").locator("img")).toBeVisible();
    await page.getByTestId("poster-template-format-4:5").click();
    await page.getByTestId("poster-template-magazine-cover").click();
    await expect(page.getByTestId("rail-brand")).toBeVisible({ timeout: 60_000 });
    const [slug] = await readdir(projects);
    const file = path.join(projects, slug!, "project.json");
    const read = async () => JSON.parse(await readFile(file, "utf8")) as Project;
    const built = await read();
    const poster = built.compositions.find((c) => c.kind === "image")!;
    expect(poster.stage).toMatchObject({ width: 1080, height: 1350 });
    expect(poster.nodes.some((n) => n.type === "image")).toBe(true);
    expect(poster.nodes.filter((n) => n.type === "text").map((n) => n.name)).toEqual(expect.arrayContaining(["Masthead", "Headline", "Subhead", "Call to action", "Credit"]));
    expect(Object.values(built.assets).find((a) => a.kind === "image")?.license?.name).toMatch(/Public domain/);
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({ path: path.join(process.env.LAYERSTAGE_PROOF_DIR, "poster-template-editor.png") });

    await page.getByTestId("rail-brand").click();
    await page.getByTestId("token-brand.accent").evaluate((el: HTMLInputElement) => {
      el.value = "#ffd400";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect.poll(async () => ((await read()).tokens["brand.accent"] as { value: string }).value.toLowerCase(), { timeout: 10_000 }).toBe("#ffd400");
    const after = await read();
    const value = (n: string) => (after.tokens[n] as { value: string }).value;
    expect(contrast(value("brand.cta-text"), value("brand.cta"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(value("brand.accent-text"), value("brand.paper"))).toBeGreaterThanOrEqual(4.5);
    if (process.env.LAYERSTAGE_PROOF_DIR) await page.screenshot({ path: path.join(process.env.LAYERSTAGE_PROOF_DIR, "poster-template-brand.png") });
  } finally {
    await app.close();
  }
});
