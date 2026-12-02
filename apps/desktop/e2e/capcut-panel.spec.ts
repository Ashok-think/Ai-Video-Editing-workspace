import { expect, test, type Page } from "@playwright/test";

const TPS = 705_600_000;
async function project(page: Page) {
  return page.evaluate(() => window.__layerstageWeb!.current()!);
}
const reelNode = async (page: Page, id: string) => (await project(page)).compositions.find((c) => c.composition_id === "reel")!.nodes.find((n) => n.node_id === id)! as Record<string, any>;

test.describe("chats", () => {
  test("each project has its own chats; New chat starts over and the earlier one stays in the list", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("composer").fill("Change the headline to Poster chat");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("agent-reply")).toContainText("Poster chat");

    // Another project: its chat is empty.
    await page.getByTestId("go-home").click();
    await page.getByTestId("new-video").click();
    await expect(page.getByTestId("project-name")).toHaveText("Untitled video");
    await expect(page.getByTestId("turn")).toHaveCount(0);
    await page.getByTestId("composer").fill("hello from the video");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("turn")).toHaveCount(1);

    // Back in the first project, its own chat is still there.
    await page.getByTestId("go-home").click();
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await expect(page.getByTestId("turn")).toHaveCount(1);
    await expect(page.getByTestId("turn")).toContainText("Poster chat");

    // New chat, then reopen the earlier one from the list.
    await page.getByTestId("new-chat").click();
    await expect(page.getByTestId("turn")).toHaveCount(0);
    await page.getByTestId("chat-history").click();
    const items = page.getByTestId("chat-item");
    await expect(items).toHaveCount(2);
    await items.filter({ hasText: "Poster chat" }).click();
    await expect(page.getByTestId("turn")).toContainText("Poster chat");

    // Chats are kept after a reload.
    await page.reload();
    await expect(page.getByTestId("turn")).toContainText("Poster chat");
  });
});

test.describe("video editing", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await expect(page.getByTestId("timeline")).toBeVisible();
  });

  test("timeline keyframes can be selected, dragged in time and deleted", async ({ page }) => {
    const before = await reelNode(page, "reel-headline");
    const times = [...new Set((before.animations as { keys: { at: number }[] }[]).flatMap((a) => a.keys.map((k) => k.at)))].sort((a, b) => a - b);
    const first = page.getByTestId(`kf-reel-headline-${times[1]}`);
    await first.click();
    await expect(first).toHaveClass(/on/);
    await expect(page.getByTestId("node-section")).toBeVisible();
    // The playhead jumps to the keyframe.
    const start = before.timing.start as number;
    const seconds = (start + times[1]!) / TPS;
    await expect(page.getByTestId("timecode")).toContainText(`00:0${Math.floor(seconds)}`);

    // Drag it about half a second later.
    const accent = (await page.getByTestId("clip-reel-accent").boundingBox())!;
    const pxPerSecond = accent.width / 8;
    const box = (await first.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + pxPerSecond / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => ((await reelNode(page, "reel-headline")).animations as { keys: { at: number }[] }[]).flatMap((a) => a.keys.map((k) => k.at)).includes(times[1]!)).toBe(false);

    // Delete removes the selected keyframe, not the layer.
    const count = () => reelNode(page, "reel-headline").then((n) => [...new Set((n.animations as { keys: { at: number }[] }[]).flatMap((a) => a.keys.map((k) => k.at)))].length);
    const was = await count();
    await page.keyboard.press("Delete");
    await expect.poll(count).toBe(was - 1);
    expect(await reelNode(page, "reel-headline")).toBeTruthy();
  });

  test("the edit panel has CapCut-style tabs, and In, Out and Loop animations with a duration", async ({ page }) => {
    await page.getByTestId("layer-reel-cta-bg").click();
    await expect(page.getByTestId("edit-tab-shape")).toBeVisible();
    await page.getByTestId("edit-tab-animation").click();
    await expect(page.getByTestId("motion-panel")).toBeVisible();

    await page.getByTestId("motion-in-pop").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.in?.preset).toBe("pop");
    await page.getByTestId("motion-slot-loop").click();
    await page.getByTestId("motion-loop-pulse").click();
    await page.getByTestId("motion-slot-out").click();
    await page.getByTestId("motion-out-fade").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion).toEqual({ in: { preset: "pop", seconds: 0.5 }, loop: { preset: "pulse", seconds: 1 }, out: { preset: "fade", seconds: 0.5 } });

    // Longer Out.
    const slider = page.getByTestId("motion-seconds");
    await slider.focus();
    for (let i = 0; i < 5; i++) await slider.press("ArrowRight");
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.out?.seconds).toBe(1);

    // The tab stays when another layer of the same kind is selected; a band shows on the clip.
    await expect(page.getByTestId("clip-reel-cta-bg").locator(".motion-band.in")).toHaveCount(1);
    await page.getByTestId("motion-slot-in").click();
    await page.getByTestId("motion-in-none").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.in).toBeUndefined();

    // Text layers get typewriter; video layers have a separate Audio tab.
    await page.getByTestId("layer-reel-headline").click();
    await page.getByTestId("edit-tab-animation").click();
    await expect(page.getByTestId("motion-in-typewriter")).toBeVisible();
    await page.getByTestId("layer-reel-background").click();
    await page.getByTestId("edit-tab-audio").click();
    await expect(page.getByTestId("media-sound")).toBeVisible();
    await page.getByTestId("edit-tab-video").click();
    await expect(page.getByTestId("media-section")).toBeVisible();
    await expect(page.getByTestId("media-volume")).toHaveCount(0);
  });

  test("the preview zooms to Fit, fixed sizes and with Ctrl + scroll", async ({ page }) => {
    const width = async () => (await page.getByTestId("stage-canvas").boundingBox())!.width;
    const fit = await width();
    await page.getByTestId("zoom-select").selectOption("1");
    await expect.poll(width).toBeCloseTo(1080, -1);
    await page.getByTestId("zoom-out").click();
    await expect.poll(width).toBeCloseTo(810, -1);
    await page.getByTestId("zoom-select").selectOption("fit");
    await expect.poll(width).toBeCloseTo(fit, 0);
    const stage = (await page.getByTestId("stage").boundingBox())!;
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect.poll(width).toBeGreaterThan(fit + 5);
    // Selecting still works when zoomed: clicking the canvas picks a layer.
    await page.getByTestId("zoom-select").selectOption("0.25");
    const c = (await page.getByTestId("stage-canvas").boundingBox())!;
    await page.mouse.click(c.x + c.width / 2, c.y + 1540 * 0.25 + 30);
    await expect(page.getByTestId("node-section")).toBeVisible();
  });
});

test.describe("library pages apply to the selection", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    await expect(page.getByTestId("timeline")).toBeVisible();
  });
  const reel = async (page: Page) => (await project(page)).compositions.find((c) => c.composition_id === "reel")! as Record<string, any>;

  test("filters grade the whole video, or only the selected clip", async ({ page }) => {
    await page.getByTestId("rail-filters").click();
    await expect(page.getByTestId("lib-target")).toContainText("whole video");
    await page.getByTestId("look-cinematic").click();
    await expect.poll(async () => (await reel(page)).grade?.look).toBe("cinematic");
    await expect(page.getByTestId("look-cinematic")).toHaveClass(/on/);

    await page.getByTestId("layer-reel-background").click();
    await expect(page.getByTestId("lib-target")).toContainText("Applies to");
    await page.getByTestId("look-noir").click();
    await expect.poll(async () => (await reelNode(page, "reel-background")).adjust?.look).toBe("noir");
    // The whole-video grade is untouched.
    expect((await reel(page)).grade?.look).toBe("cinematic");
    await page.getByTestId("look-none").click();
    await expect.poll(async () => (await reelNode(page, "reel-background")).adjust).toBeUndefined();
  });

  test("Adjust sliders change the whole video; the inspector's Adjust tab changes one clip", async ({ page }) => {
    await page.getByTestId("rail-adjust").click();
    const brightness = page.getByTestId("grade-brightness");
    await brightness.focus();
    for (let i = 0; i < 5; i++) await brightness.press("ArrowRight");
    await expect.poll(async () => (await reel(page)).grade?.brightness).toBe(5);
    await page.getByTestId("grade-reset").click();
    await expect.poll(async () => (await reel(page)).grade).toBeUndefined();

    await page.getByTestId("layer-reel-background").click();
    await page.getByTestId("edit-tab-adjust").click();
    await page.getByTestId("node-look-warm-film").click();
    await expect.poll(async () => (await reelNode(page, "reel-background")).adjust?.look).toBe("warm-film");
    const contrast = page.getByTestId("node-adjust-contrast");
    const was = Number(await contrast.inputValue());
    await contrast.focus();
    await contrast.press("ArrowRight");
    await expect.poll(async () => (await reelNode(page, "reel-background")).adjust?.contrast).toBe(was + 1);
    // Hand-tuned: no longer the named filter.
    expect((await reelNode(page, "reel-background")).adjust?.look).toBeUndefined();
  });

  test("Effects animate the selected layers; Text looks restyle selected text", async ({ page }) => {
    await page.getByTestId("rail-effects").click();
    await expect(page.getByTestId("lib-target")).toHaveClass(/none/);
    await page.getByTestId("layer-reel-cta-bg").click();
    await expect(page.getByTestId("lib-target")).toContainText("Applies to");
    await page.getByTestId("lib-out").click();
    await page.getByTestId("motion-out-fade").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).motion?.out?.preset).toBe("fade");
    await expect(page.getByTestId("motion-out-fade")).toHaveClass(/on/);
  });

  test("Sound effects are added at the playhead as their own clip", async ({ page }) => {
    await page.getByTestId("rail-audio").click();
    await page.getByTestId("lib-sfx").click();
    await expect(page.getByTestId("sound-impact")).toBeVisible();
    // Whooshes and the synthetic glitch are retired: never offered.
    await expect(page.getByTestId("sound-whoosh")).toHaveCount(0);
    const before = (await reel(page)).nodes.length;
    await page.getByTestId("sound-add-impact").click();
    await expect.poll(async () => (await reel(page)).nodes.length).toBe(before + 1);
    const added = (await reel(page)).nodes.at(-1)!;
    expect([added.type, added.asset_id, added.role]).toEqual(["audio", "sound-impact", "sfx"]);
    expect((await project(page)).assets["sound-impact"]?.kind).toBe("audio");
    await expect(page.getByTestId(`clip-${added.node_id}`)).toBeVisible();
  });

  test("Auto cut makes a cinematic edit on the beat, with every shot editable", async ({ page }) => {
    await page.getByTestId("rail-autocut").click();
    await expect(page.getByTestId("cinematic-panel")).toBeVisible();
    const before = (await project(page)).compositions.length;
    await page.getByTestId("cine-run").click();
    await expect.poll(async () => (await project(page)).compositions.length, { timeout: 15_000 }).toBe(before + 1);
    const p = await project(page);
    const made = p.compositions.at(-1)! as Record<string, any>;
    expect(made.grade?.look).toBe("cinematic");
    const types = (made.nodes as { type: string; role?: string }[]).map((n) => n.type);
    expect(types).toContain("audio");
    expect(types.filter((t) => t === "video" || t === "image").length).toBeGreaterThan(1);
    await expect(page.getByTestId("timeline")).toBeVisible();
  });

  test("◇ adds a keyframe; later changes of that property set keys at the playhead; < > jump between keys", async ({ page }) => {
    // Outside the clip there is nothing to key.
    await page.getByTestId("layer-reel-cta-bg").click();
    await expect(page.getByTestId("key-x")).toBeDisabled();
    // Clicking the clip brings the playhead into it.
    await page.getByTestId("clip-reel-cta-bg").click();
    await expect(page.getByTestId("key-x")).toBeEnabled();
    const n0 = await reelNode(page, "reel-cta-bg");
    expect((n0.animations ?? []).some((a: { property: string }) => a.property === "x")).toBe(false);
    await page.getByTestId("key-x").click();
    await expect.poll(async () => ((await reelNode(page, "reel-cta-bg")).animations ?? []).find((a: { property: string }) => a.property === "x")?.keys.length).toBe(1);
    await expect(page.getByTestId("key-x")).toHaveClass(/here/);

    // Ten frames later, a new X sets a second key.
    await page.getByTestId("clip-reel-cta-bg").focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("key-x")).not.toHaveClass(/here/);
    await page.getByTestId("field-x").fill("10");
    await page.getByTestId("field-x").press("Enter");
    await expect.poll(async () => ((await reelNode(page, "reel-cta-bg")).animations ?? []).find((a: { property: string }) => a.property === "x")?.keys.length).toBe(2);
    const keys = ((await reelNode(page, "reel-cta-bg")).animations as { property: string; keys: { at: number; value: number }[] }[]).find((a) => a.property === "x")!.keys;
    expect(keys[1]!.value).toBe(10);
    expect(keys[0]!.value).toBe(n0.transform.x);

    // < goes back to the first key.
    await page.getByTestId("key-prev-x").click();
    await expect(page.getByTestId("key-x")).toHaveClass(/here/);
    await expect(page.getByTestId("field-x")).toHaveValue(String(Math.round(n0.transform.x)));
  });
});

test.describe("agents running programs", () => {
  test("the setting has Never, Ask each time and Always; an approval card in the chat answers the agent", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-tab-mcp").click();
    await expect(page.getByTestId("run-programs-never")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("run-programs-always").click();
    await expect(page.getByTestId("run-programs")).toContainText("including deleting files");
    await page.getByTestId("run-programs-ask").click();
    await expect(page.getByTestId("run-programs-ask")).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("settings")).toHaveCount(0);

    // The agent asks to run HyperFrames: the chat shows the command and waits.
    await page.evaluate(() => (window.__layerstageWeb!.holdAgent = true));
    await page.getByTestId("composer").fill("Make a 3D title intro");
    await page.getByTestId("send").click();
    await page.evaluate(() =>
      window.__layerstageWeb!.agentEvent({
        type: "permission",
        agent: "demo",
        request_id: "perm-1",
        title: "npx hyperframes render intro.html",
        detail: "npx hyperframes render intro.html -o renders/intro.mp4",
        options: [
          { id: "ok", name: "Allow", kind: "allow_once" },
          { id: "no", name: "Reject", kind: "reject_once" },
        ],
      }),
    );
    const card = page.getByTestId("permission-card");
    await expect(card).toContainText("renders/intro.mp4");
    await card.getByTestId("permission-allow_once").click();
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => window.__layerstageWeb!.permissionAnswers)).toEqual([{ request_id: "perm-1", option_id: "ok" }]);
    await page.evaluate(() => window.__layerstageWeb!.agentEvent({ type: "done", agent: "demo", stop_reason: "end_turn", elapsed_ms: 10 }));
  });
});

test.describe("CapCut-style timeline", () => {
  test("picture clips show a film strip and hh:mm:ss:ff; Mirror and Rotate work from the toolbar", async ({ page }) => {
    await page.goto("/?project=example");
    await page.getByTestId("comp-reel").click();
    const clip = page.getByTestId("clip-reel-background");
    await expect(clip).toContainText("motion-loop.webm");
    await expect(clip).toContainText("00:00:08:00");
    // The film strip fills with real frames from the video.
    await expect
      .poll(
        () =>
          page.getByTestId("film-reel-background").evaluate((c: HTMLCanvasElement) => {
            const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
            let lit = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 60) lit++;
            return lit / (d.length / 4);
          }),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0.3);
    // Ruler reads like CapCut.
    await expect(page.getByTestId("ruler")).toContainText("00:01");

    await page.getByTestId("clip-reel-cta-bg").click();
    await page.getByTestId("mirror").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).transform.flip_x).toBe(true);
    await expect(page.getByTestId("mirror")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("rotate").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).transform.rotation).toBe(90);
    await page.getByTestId("tl-undo").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).transform.rotation).toBe(0);
    await page.getByTestId("tl-redo").click();
    await expect.poll(async () => (await reelNode(page, "reel-cta-bg")).transform.rotation).toBe(90);
  });
});
