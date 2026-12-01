import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import type { WorkspaceBridge } from "../src/shared/api.ts";

const desktop = path.resolve(import.meta.dirname, "..");
const root = path.resolve(desktop, "../..");
const real = process.env.LAYERSTAGE_REAL_MODELS === "1";

test(`Codex model selection reaches the ${real ? "authenticated" : "scripted"} ACP session`, async ({}, testInfo) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-models-"));
  const env = { ...process.env, LAYERSTAGE_USER_DATA: dir, LAYERSTAGE_PROJECTS_DIR: path.join(dir, "projects"), LAYERSTAGE_NO_UPDATES: "1" };
  if (!real) Object.assign(env, {
    LAYERSTAGE_AGENT_CODEX: `"${process.execPath}" "${path.join(root, "node_modules/tsx/dist/cli.mjs")}" "${path.join(root, "packages/agents/test/mock-agent.ts")}"`,
    MOCK_AGENT_MODELS: "1",
  });
  const executablePath = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = await electron.launch({ ...(executablePath ? { executablePath, args: [] } : { args: [path.join(desktop, "out/main/index.js")] }), env });
  try {
    const page = await app.firstWindow();
    const agentEvents: { model?: { active: { model?: string; effort?: string }; session_id: string } }[] = [];
    await page.exposeFunction("layerStageModelTestEvent", (value: typeof agentEvents[number]) => { agentEvents.push(value); });
    await page.evaluate(() => {
      const testWindow = window as unknown as Window & { layerstage: WorkspaceBridge; layerStageModelTestEvent(event: unknown): void };
      testWindow.layerstage.onAgentEvent((event) => { if (event.type === "model") testWindow.layerStageModelTestEvent(event); });
    });
    const catalog = await page.evaluate(() => (window as Window & { layerstage: WorkspaceBridge }).layerstage.agentModels("codex"));
    expect(catalog.status, JSON.stringify(catalog)).toBe("ready");
    if (catalog.status !== "ready") throw new Error(catalog.message);
    expect(catalog.models.length).toBeGreaterThan(1);
    const first = catalog.models.find((model) => model.id !== catalog.defaults.model && model.efforts.length > 0)!;
    const next = catalog.models.find((model) => model.id === catalog.defaults.model)!;
    const firstEffort = first.efforts.at(real ? 0 : -1)!;
    const nextEffort = next.efforts.find((effort) => effort.id !== firstEffort.id) ?? next.efforts[0]!;

    const studioEntry = page.getByTestId("creative-studio");
    if (await studioEntry.isVisible()) await studioEntry.click();
    else await page.getByTestId("ai-format-reel_short").click();
    await page.getByTestId("ai-maker").selectOption("codex");
    await page.getByTestId("create-model").selectOption(first.id);
    await page.getByTestId("create-effort").selectOption(firstEffort.id);
    const proof = real ? process.env.LAYERSTAGE_PROOF_DIR : undefined;
    if (proof) {
      await mkdir(proof, { recursive: true });
      await page.getByTestId("ai-prompt").fill("Make a short documentary about what Mars rovers leave behind.");
      await page.screenshot({ path: path.join(proof, "creative-studio-models.png") });
      await writeFile(path.join(proof, "codex-catalog.json"), JSON.stringify(catalog, null, 2));
    }
    await page.getByTestId("modal-close").click();
    await page.getByTestId("new-video").click();
    await page.getByTestId("agent-picker").click();
    await page.getByTestId("agent-codex").click();
    await expect(page.getByTestId("chat-model")).toHaveValue(first.id);
    await expect(page.getByTestId("chat-effort")).toHaveValue(firstEffort.id);
    const send = async (token: string) => {
      await page.getByTestId("composer").fill(real ? `Reply with exactly ${token} and do not use tools.` : "model probe");
      await page.getByTestId("send").click();
    };
    await send("LAYERSTAGE-ACP-ONE");
    await expect(page.getByTestId("turn-model").last()).toContainText(`Active model ${first.id} · ${firstEffort.id}`, { timeout: 90_000 });
    await page.getByTestId("chat-model").selectOption(next.id);
    await page.getByTestId("chat-effort").selectOption(nextEffort.id);
    await expect(page.getByTestId("turn-model").last()).toContainText(`Active model ${first.id} · ${firstEffort.id}`);
    await expect(page.getByTestId("agent-reply").last()).toContainText(real ? "LAYERSTAGE-ACP-ONE" : `Provider received ${first.id} with ${firstEffort.id}.`, { timeout: 90_000 });
    await expect(page.getByTestId("steps-toggle").last()).toContainText("Completed", { timeout: 90_000 });
    await send("LAYERSTAGE-ACP-TWO");
    await expect(page.getByTestId("agent-reply").last()).toContainText(real ? "LAYERSTAGE-ACP-TWO" : `Provider received ${next.id} with ${nextEffort.id}.`, { timeout: 90_000 });
    await expect(page.getByTestId("turn-model").last()).toContainText(`Active model ${next.id} · ${nextEffort.id}`);
    expect(agentEvents).toHaveLength(2);
    expect(agentEvents[0]?.model?.session_id).toBe(agentEvents[1]?.model?.session_id);
    if (proof) {
      await page.screenshot({ path: path.join(proof, "chat-models.png") });
      await writeFile(path.join(proof, "codex-turns.json"), JSON.stringify(agentEvents, null, 2));
    }
    const projectName = await page.getByTestId("project-name").innerText();
    await page.getByTestId("go-home").click();
    await page.getByTestId(`project-${projectName}`).getByRole("button").first().click();
    if (!(await page.getByTestId("chat-model").isVisible())) {
      await page.getByTestId("agent-picker").click();
      await page.getByTestId("agent-codex").click();
    }
    await expect(page.getByTestId("chat-model")).toHaveValue(next.id);
    await expect(page.getByTestId("chat-effort")).toHaveValue(nextEffort.id);
    await testInfo.attach("model evidence", { body: JSON.stringify({ first: { model: first.id, effort: firstEffort.id }, next: { model: next.id, effort: nextEffort.id } }), contentType: "application/json" });
  } finally {
    await app.close();
  }
});

test("an older adapter can still chat with provider default", async () => {
  test.skip(real, "This case uses the scripted older adapter");
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-model-default-"));
  const env = {
    ...process.env, LAYERSTAGE_USER_DATA: dir, LAYERSTAGE_PROJECTS_DIR: path.join(dir, "projects"), LAYERSTAGE_NO_UPDATES: "1",
    LAYERSTAGE_AGENT_CODEX: `"${process.execPath}" "${path.join(root, "node_modules/tsx/dist/cli.mjs")}" "${path.join(root, "packages/agents/test/mock-agent.ts")}"`,
    MOCK_AGENT_MODELS: "0",
  };
  const executablePath = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = await electron.launch({ ...(executablePath ? { executablePath, args: [] } : { args: [path.join(desktop, "out/main/index.js")] }), env });
  try {
    const page = await app.firstWindow();
    await page.getByTestId("new-video").click();
    await page.getByTestId("agent-picker").click();
    await page.getByTestId("agent-codex").click();
    await expect(page.getByTestId("chat-model-controls")).toContainText("does not expose model selection");
    await expect(page.getByTestId("chat-model").locator("option")).toHaveCount(1);
    const denied = await page.evaluate(() => window.layerstage!.agentPrompt({ agent: "codex", prompt: "model probe", model: { model: "unavailable" } }));
    expect(denied.ok).toBe(false);
    await page.getByTestId("composer").fill("model probe");
    await page.getByTestId("send").click();
    await expect(page.getByTestId("agent-reply").last()).toHaveText("Provider default");
  } finally {
    await app.close();
  }
});
