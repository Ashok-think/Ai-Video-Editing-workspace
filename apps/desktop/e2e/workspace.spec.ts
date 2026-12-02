import { expect, test, type Page } from "@playwright/test";

const TPS = 705_600_000;

async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}

async function reelNodes(page: Page) {
  return (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes;
}

/** Clicks the ruler at a time, using the full-length accent clip to find the scale. */
async function seek(page: Page, seconds: number) {
  const ruler = (await page.getByTestId("ruler").boundingBox())!;
  const clip = (await page.getByTestId("clip-reel-accent").boundingBox())!;
  await page.mouse.click(clip.x + (clip.width / 8) * seconds + 1, ruler.y + ruler.height / 2);
}

test.describe("home screen", () => {
  test("starts on home; New video opens an empty 16:9 video in the editor, ready for text", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(page.getByTestId("project-Launch kit")).toContainText("Example");
    await page.getByTestId("new-video").click();
    await expect(page.getByTestId("timeline")).toBeVisible();
    await expect(page.getByTestId("project-name")).toHaveText("Untitled video");
    await expect(page.getByTestId("stage-empty")).toContainText("Empty video");
    const p = await project(page);
    expect([p.compositions[0]!.kind, p.compositions[0]!.stage.width, p.compositions[0]!.stage.height]).toEqual(["video", 1920, 1080]);
    // Text can be added at once, in light ink on the dark video.
    await page.getByTestId("rail-text").click();
    await page.getByTestId("add-text-heading").click();
    await expect(page.getByTestId("revision")).toContainText("r1");
    await expect(page.getByTestId("stage-empty")).toHaveCount(0);

    // Home lists the new project above the example, and reopens either.
    await page.getByTestId("go-home").click();
    await expect(page.getByTestId("project-Untitled video")).toBeVisible();
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await expect(page.getByTestId("project-name")).toHaveText("Launch kit");
  });

  test("projects can be renamed, duplicated and deleted from home", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("new-video").click();
    await expect(page.getByTestId("project-name")).toHaveText("Untitled video");
    await page.getByTestId("go-home").click();

    const card = page.getByTestId("project-Untitled video");
    await card.hover();
    await card.getByTestId("project-more").click();
    await card.getByTestId("project-rename").click();
    await page.getByTestId("project-rename-input").fill("Summer sale");
    await page.keyboard.press("Enter");
    const renamed = page.getByTestId("project-Summer sale");
    await expect(renamed).toBeVisible();

    await renamed.hover();
    await renamed.getByTestId("project-more").click();
    await renamed.getByTestId("project-duplicate").click();
    await expect(page.getByTestId("project-Summer sale copy")).toBeVisible();

    const copy = page.getByTestId("project-Summer sale copy");
    await copy.hover();
    await copy.getByTestId("project-more").click();
    await copy.getByTestId("project-delete").click();
    await expect(page.getByTestId("delete-project")).toContainText("You can restore it");
    await page.getByTestId("delete-confirm").click();
    await expect(page.getByTestId("project-Summer sale copy")).toHaveCount(0);
    await expect(page.getByTestId("project-Summer sale")).toBeVisible();

    // The example can be copied but not deleted.
    const example = page.getByTestId("project-Launch kit");
    await example.hover();
    await example.getByTestId("project-more").click();
    await expect(example.getByTestId("project-duplicate")).toBeVisible();
    await expect(example.getByTestId("project-delete")).toHaveCount(0);

    // The renamed project opens under its new name.
    await page.keyboard.press("Escape");
    await renamed.getByRole("button").first().click();
    await expect(page.getByTestId("project-name")).toHaveText("Summer sale");
  });

  test("New poster with a format chip makes a still in that format", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("new-poster-1:1").click();
    await expect(page.getByTestId("layers")).toBeVisible();
    const comp = (await project(page)).compositions[0]!;
    expect([comp.kind, comp.stage.width, comp.stage.height]).toEqual(["image", 1080, 1080]);
  });
});

test.describe("settings", () => {
  test("MCP servers: steps for ElevenLabs and Higgsfield, and adding a server with a key", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("home-settings").click();
    await page.getByTestId("settings-tab-mcp").click();
    await page.getByTestId("hosted-higgsfield").locator("summary").click();
    await expect(page.getByTestId("hosted-higgsfield")).toContainText("claude mcp add --transport http --scope user higgsfield https://mcp.higgsfield.ai/mcp");
    await expect(page.getByTestId("allow-agent-mcp").locator("input")).toBeChecked();

    await page.getByTestId("add-mcp-server").click();
    await page.getByTestId("mcp-preset-ElevenLabs (API key)").click();
    await expect(page.getByTestId("mcp-command")).toHaveValue("uvx elevenlabs-mcp");
    await page.getByTestId("mcp-secrets").fill("ELEVENLABS_API_KEY=sk_test_123");
    await page.getByTestId("mcp-save").click();
    const row = page.getByTestId("mcp-server-elevenlabs");
    await expect(row).toContainText("ELEVENLABS_API_KEY saved");
    // The key itself is never shown again.
    await expect(row).not.toContainText("sk_test_123");
    await expect(row.getByTestId("test-result")).toContainText("MCP servers run in the desktop app");

    // Bad input is explained.
    await page.getByTestId("add-mcp-server").click();
    await page.getByTestId("mcp-name").fill("Clips");
    await page.getByTestId("mcp-kind-http").click();
    await page.getByTestId("mcp-url").fill("http://clips.example.com/mcp");
    await page.getByTestId("mcp-save").click();
    await expect(page.getByTestId("mcp-form").getByTestId("test-result")).toContainText("Use https://");
  });

  test("Setup Center lists each optional program with its size, and About links to it", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-tab-about").click();
    await page.getByTestId("about-setup").click();
    await expect(page.getByTestId("setup-page")).toBeVisible();
    for (const group of ["essential", "agents", "extras"]) await expect(page.getByTestId(`setup-group-${group}`)).toBeVisible();
    for (const id of ["ffmpeg", "codex", "claude", "elevenlabs", "whisper", "python", "speech", "earshot", "sounds"]) {
      await expect(page.getByTestId(`setup-${id}`)).toHaveAttribute("data-state", "missing");
      await expect(page.getByTestId(`setup-detail-${id}`)).toContainText("The desktop app checks this computer.");
      // The browser preview cannot install anything.
      await expect(page.getByTestId(`setup-install-${id}`)).toHaveCount(0);
    }
    await expect(page.getByTestId("setup-status-ffmpeg")).toHaveText("Missing · needed to export");
    await expect(page.getByTestId("setup-status-codex")).toHaveText("Not connected");
    await expect(page.getByTestId("setup-status-sounds")).toHaveText("Not set");
    await expect(page.getByTestId("setup-ffmpeg")).toContainText("110 MB");
    await expect(page.getByTestId("setup-summary")).toHaveText("Install FFmpeg to export video");
    // Connect opens the page that owns the connection.
    await page.getByTestId("setup-connect-elevenlabs").click();
    await expect(page.getByTestId("settings-tab-mcp")).toHaveAttribute("aria-selected", "true");
  });

  test("About shows updates, and a downloaded update offers a restart", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-tab-about").click();
    await expect(page.getByTestId("update-text")).toHaveText("Updates work in the installed app.");
    await expect(page.getByTestId("update-check")).toBeDisabled();
    await expect(page.getByTestId("update-restart")).toHaveCount(0);

    await page.evaluate(() => window.__layerstageWeb!.setUpdate({ status: "downloading", version: "0.2.0", percent: 40, manual: false, auto: true }));
    await expect(page.getByTestId("update-text")).toHaveText("Downloading version 0.2.0… 40%");
    await page.evaluate(() => window.__layerstageWeb!.setUpdate({ status: "ready", percent: undefined }));
    await expect(page.getByTestId("update-install")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("update-restart")).toBeVisible();

    // Builds that cannot replace themselves link to the download page instead.
    await page.evaluate(() => window.__layerstageWeb!.setUpdate({ status: "available", version: "0.3.0", manual: true }));
    await expect(page.getByTestId("update-download")).toHaveAttribute("href", /layerstage-releases\/releases\/latest$/);
  });

  test("themes and accent colours apply at once and are remembered", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("open-settings").click();
    await expect(page.getByTestId("settings")).toBeVisible();
    await page.getByTestId("theme-light").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".inspector")!).backgroundColor);
    expect(bg).toBe("rgb(255, 255, 255)");
    await page.getByTestId("accent-teal").click();
    await expect(page.locator("html")).toHaveAttribute("data-accent", "teal");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("settings")).toHaveCount(0);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByTestId("open-settings").click();
    await page.getByTestId("theme-dark").click();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  });

  test("lists the shortcuts and explains how to connect Claude", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("home-shortcuts").click();
    await expect(page.getByTestId("shortcut-list")).toContainText("Delete left of the playhead");
    await page.getByTestId("settings-tab-connections").click();
    const claude = page.getByTestId("connection-claude");
    await expect(claude).toContainText("Claude Code");
    await expect(claude).toContainText("claude");
    await expect(page.getByTestId("connections")).toContainText("Claude Desktop");
  });
});

test.describe("connections, API keys and skills", () => {
  test("the guide explains how connecting works and answers the terminal question", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("home-guide").click();
    const guide = page.getByTestId("guide");
    await expect(guide).toContainText("What happens when you ask the agent for a video");
    await guide.getByText("I ran claude in a terminal").click();
    await expect(guide).toContainText("LayerStage starts Claude Code for you in the background");
    await guide.getByText("Parse error").first().click();
    await expect(guide).toContainText("Close that window");
  });

  test("skills can be written, turned off and deleted", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("home-settings").click();
    await page.getByTestId("settings-tab-skills").click();
    await expect(page.getByTestId("skill-layerstage")).toContainText("built in");
    await page.getByTestId("skill-write").click();
    await page.getByTestId("skill-text").fill("---\nname: Caption style\ndescription: Captions for every video\n---\n\nAdd captions at the bottom in white.");
    await page.getByTestId("skill-save").click();
    await expect(page.getByTestId("skill-caption-style")).toContainText("Captions for every video");
    await page.getByTestId("skill-caption-style").locator(".switch").click();
    await expect(page.getByTestId("skill-toggle-caption-style")).not.toBeChecked();
    await page.getByTestId("skill-caption-style").getByRole("button", { name: "Delete caption-style" }).click();
    await expect(page.getByTestId("skill-caption-style")).toHaveCount(0);
  });

  test("the chat picker leads to agent setup and API keys", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("agent-picker").click();
    await page.getByTestId("picker-api").click();
    await expect(page.getByTestId("api-keys")).toContainText("tool calling");
    // The browser preview cannot keep keys; it says so instead of failing later.
    await expect(page.getByTestId("api-keys")).toContainText("API keys work in the desktop app");
    await page.getByTestId("settings-tab-connections").click();
    await expect(page.getByTestId("connections")).toContainText("you install and sign in to your agent once");
  });
});

test.describe("full screen", () => {
  test("the preview goes full screen from its button and Esc brings it back", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("preview-fullscreen").click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute("data-fullscreen-target") ?? null)).toBe("preview");
    await expect(page.getByTestId("exit-preview-fullscreen")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);

    // The whole app (F11), and its exit button.
    await page.keyboard.press("F11");
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
    await page.getByTestId("exit-fullscreen").click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  });
});

test.describe("CapCut-style editing", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await expect(page.getByTestId("timeline")).toBeVisible();
  });

  test("Ctrl+B splits, Q and W delete left and right of the playhead", async ({ page }) => {
    await seek(page, 3);
    await page.getByTestId("layer-reel-subhead").click();
    await page.keyboard.press("q");
    await expect(page.getByTestId("revision")).toContainText("r1");
    let sub = (await reelNodes(page)).find((n) => n.node_id === "reel-subhead")!;
    expect(sub.timing).toEqual({ start: 3 * TPS, duration: 5 * TPS });
    await seek(page, 6);
    await page.keyboard.press("w");
    await expect(page.getByTestId("revision")).toContainText("r2");
    sub = (await reelNodes(page)).find((n) => n.node_id === "reel-subhead")!;
    expect(sub.timing).toEqual({ start: 3 * TPS, duration: 3 * TPS });
    await seek(page, 2);
    await page.getByTestId("layer-reel-headline").click();
    await page.keyboard.press("Control+b");
    await expect(page.getByTestId("revision")).toContainText("r3");
    expect((await reelNodes(page)).filter((n) => n.node_id.startsWith("reel-headline"))).toHaveLength(2);
  });

  test("arrow keys step frames and jump between cut points; Alt+arrows nudge", async ({ page }) => {
    await page.getByTestId("layer-reel-cta").click();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("timecode")).toContainText("00:00:01");
    await page.keyboard.press("ArrowDown"); // next cut point: the headline starts at 0.5 s
    await expect(page.getByTestId("timecode")).toContainText("00:00:15");
    await page.keyboard.press("Alt+ArrowRight");
    await expect(page.getByTestId("revision")).toContainText("r1");
    expect((await reelNodes(page)).find((n) => n.node_id === "reel-cta")).toMatchObject({ transform: { x: 291 } });
  });

  test("copy and paste a layer, and the split tool cuts where you click", async ({ page }) => {
    await page.getByTestId("layer-reel-cta").click();
    await page.keyboard.press("ControlOrMeta+c");
    await seek(page, 1);
    await page.keyboard.press("ControlOrMeta+v");
    await expect(page.getByTestId("revision")).toContainText("r1");
    // Pasted at the playhead with its own id and length (3.5 s).
    const pasted = (await reelNodes(page)).find((n) => n.node_id.startsWith("reel-cta-copy"))!;
    expect(pasted.timing).toEqual({ start: TPS, duration: 3.5 * TPS });

    await page.keyboard.press("b");
    await expect(page.getByTestId("tool-blade")).toHaveAttribute("aria-pressed", "true");
    // The pasted layer added a row, so the accent track may be below the fold.
    await page.getByTestId("clip-reel-accent").scrollIntoViewIfNeeded();
    const clip = (await page.getByTestId("clip-reel-accent").boundingBox())!;
    await page.mouse.click(clip.x + (clip.width / 8) * 2, clip.y + clip.height / 2);
    await expect(page.getByTestId("revision")).toContainText("r2");
    const parts = (await reelNodes(page)).filter((n) => n.node_id.startsWith("reel-accent"));
    expect(parts.map((n) => n.timing!.start / TPS).sort()).toEqual([0, 2]);
    await page.keyboard.press("a");
    await expect(page.getByTestId("tool-select")).toHaveAttribute("aria-pressed", "true");
  });

  test("clicking a clip that is not on screen brings the playhead to it so it can be edited on the canvas", async ({ page }) => {
    // At 0 s the call-to-action (4.5 s to 8 s) is not visible.
    const clip = (await page.getByTestId("clip-reel-cta").boundingBox())!;
    await page.mouse.click(clip.x + clip.width / 2, clip.y + clip.height / 2);
    await expect(page.getByTestId("selection")).toBeVisible();
    await expect(page.getByTestId("handle-se")).toBeVisible();
    await expect(page.getByTestId("not-shown-hint")).toHaveCount(0);
  });
});

test.describe("AI disclosure", () => {
  test("an agent-generated video is marked AI and the export says who helped", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("composer").fill("Make a 6 second video about our summer sale: Up to 50% off; Free shipping; Ends Sunday");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("agent-reply")).toContainText("editable");
    const generated = (await project(page)).compositions.at(-1)!;
    const title = generated.nodes.find((n) => n.name === "Title")!;
    await expect(page.getByTestId(`ai-${title.node_id}`)).toBeVisible();
    await page.getByTestId(`layer-${title.node_id}`).click();
    await expect(page.getByTestId("made-by")).toContainText("Made by");
    await page.getByTestId("export-menu").click();
    await expect(page.getByTestId("export-credits")).toContainText("AI-assisted by the LayerStage demo assistant");
    await expect(page.getByTestId("export-label-ai")).toHaveAttribute("aria-checked", "true");
  });

  test("a person's own edits are not called AI", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("layer-poster-headline").click();
    await page.getByTestId("text-content").fill("My own words");
    await page.getByTestId("text-content").blur();
    await expect(page.getByTestId("revision")).toContainText("r1");
    await page.getByTestId("export-menu").click();
    await expect(page.getByTestId("export-credits")).toHaveText(/^Created with LayerStage\./);
  });
});

test("a layer hanging off the stage can still be grabbed beside it", async ({ page }) => {
  await page.goto("/?project=example");
  const r = await page.evaluate(() =>
    window.__layerstageWeb!.externalPatch({ base_revision: 0, ops: [{ op: "update_node", node_id: "poster-cta-bg", set: { transform: { x: -300 } } }] }),
  );
  expect(r.ok).toBe(true);
  const canvas = (await page.getByTestId("stage-canvas").boundingBox())!;
  const scale = canvas.width / 1080;
  // The button now spans x -300..140; click the part left of the stage.
  await page.mouse.click(canvas.x - 100 * scale, canvas.y + 1215 * scale);
  await expect(page.getByTestId("layer-poster-cta-bg")).toHaveClass(/selected/);
});

test.describe("creator tools", () => {
  test("videos get a CapCut-style tab strip; stills keep the side rail", async ({ page }) => {
    await page.goto("/?project=example");
    await expect(page.locator(".rail")).toBeVisible();
    await expect(page.getByTestId("video-tabs")).toHaveCount(0);
    await page.getByTestId("comp-reel").click();
    await expect(page.getByTestId("video-tabs")).toBeVisible();
    await expect(page.locator(".rail")).toHaveCount(0);
    for (const tab of ["audio", "captions", "effects", "templates"]) await expect(page.getByTestId(`rail-${tab}`)).toBeVisible();
    await page.getByTestId("rail-audio").click();
    await expect(page.getByTestId("media-music-bed")).toBeVisible();
    await expect(page.getByTestId("media-motion-loop")).toHaveCount(0);
  });

  test("captions from a script become timed text clips in the chosen style", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("rail-captions").click();
    await page.getByTestId("captions-text").fill("Stop scrolling. Every layer stays editable.");
    await page.getByTestId("caption-style-highlight").click();
    await page.getByTestId("captions-add").click();
    await expect(page.getByTestId("revision")).toContainText("r1");
    const nodes = (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes.filter((n) => n.name.startsWith("Caption "));
    expect(nodes.map((n) => (n.type === "text" && "literal" in n.text ? n.text.literal : ""))).toEqual(["Stop scrolling.", "Every layer", "stays editable."]);
    expect(nodes.every((n) => n.type === "text" && n.style.box !== undefined)).toBe(true);
    await expect(page.getByTestId(`clip-${nodes[0]!.node_id}`)).toBeVisible();
  });

  test("effects: animate and restyle the selected layer, and tune its outline in the inspector", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("layer-reel-headline").click();
    await page.getByTestId("rail-effects").click();
    await expect(page.getByTestId("lib-target")).toContainText("Headline");
    await page.getByTestId("motion-in-bounce").click();
    await expect(page.getByTestId("revision")).toContainText("r1");
    await page.getByTestId("lib-text").click();
    await page.getByTestId("lib-text-style-bold").click();
    await expect(page.getByTestId("revision")).toContainText("r2");
    let h = (await project(page)).compositions[1]!.nodes.find((n) => n.node_id === "reel-headline")!;
    expect(h.type === "text" && [h.style.text_case, Boolean(h.style.outline)]).toEqual(["upper", true]);
    expect(h.type !== "audio" && h.animations!.some((a) => a.property === "scale" && a.keys.length > 3)).toBe(true);
    await page.getByTestId("fx-outline").uncheck();
    await expect(page.getByTestId("revision")).toContainText("r3");
    h = (await project(page)).compositions[1]!.nodes.find((n) => n.node_id === "reel-headline")!;
    expect(h.type === "text" && h.style.outline).toBeUndefined();
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("revision")).toContainText("r4");
    h = (await project(page)).compositions[1]!.nodes.find((n) => n.node_id === "reel-headline")!;
    expect(h.type === "text" && Boolean(h.style.outline)).toBe(true);
  });

  test("a home-screen style opens AI Studio with that style chosen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("home-style-kinetic-launch")).toBeVisible();
    await page.getByTestId("home-style-kinetic-launch").click();
    await expect(page.getByTestId("studio-style")).toHaveValue("kinetic-launch");
  });

  test("templates in the editor make a new video from your copy", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await page.getByTestId("rail-templates").click();
    await page.getByTestId("tpl-title").fill("How tides work");
    await page.getByTestId("tpl-points").fill("The Moon pulls the ocean\nEarth turns under the bulge");
    await page.getByTestId("template-explainer").click();
    await expect(page.getByTestId("revision")).toContainText("r1");
    const comp = (await project(page)).compositions.at(-1)!;
    expect(comp.stage).toMatchObject({ width: 1080, height: 1920 });
    await expect(page.getByTestId(`comp-${comp.composition_id}`)).toHaveAttribute("aria-selected", "true");
  });
});
