/** Opt-in matched preview measurements. No performance thresholds or paid agent calls. */
import { _electron as electron, expect, test } from "@playwright/test";
import { cp, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import type { Project } from "@layerstage/core";
import type { WorkspaceBridge } from "../src/shared/api.ts";

const enabled = process.env.LAYERSTAGE_PREVIEW_PROFILE === "1";
const desktop = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(desktop, "../..");
const evidence = process.env.LAYERSTAGE_PREVIEW_EVIDENCE ?? "C:/LayerStage/research/preview-2026-12-01";
const phase = process.env.LAYERSTAGE_PREVIEW_PHASE ?? "before";
const source = process.env.LAYERSTAGE_PREVIEW_SOURCE ?? "C:/LayerStage/research/studio-next-2026-11-30/product-proof";

test("profile isolated cold-renderer and prewarmed source previews", async () => {
  test.skip(!enabled, "Set LAYERSTAGE_PREVIEW_PROFILE=1 for the explicit benchmark");
  test.setTimeout(240_000);
  if (!/^[a-z][a-z0-9_-]{0,40}$/.test(phase)) throw new Error("Invalid benchmark phase");
  await mkdir(evidence, { recursive: true });
  const copied = path.join(evidence, "project-copy");
  const exists = await stat(path.join(copied, "project.json")).then(() => true, () => false);
  const original = await readFile(path.join(source, "project.json"));
  if (!exists) {
    await cp(source, copied, { recursive: true, filter: (file) => {
      const relative = path.relative(source, file).split(path.sep);
      return !relative.some((part) => ["exports", "proof", "proof-history", "cache", "workspace", "audio-review", "reviews"].includes(part)) && path.basename(file) !== "project.lock";
    } });
  }
  const copiedBytes = await readFile(path.join(copied, "project.json"));
  expect(copiedBytes.equals(original), "Existing benchmark copy must match source project exactly").toBe(true);
  const project = JSON.parse(copiedBytes.toString("utf8")) as Project;
  const report = JSON.parse(await readFile(path.join(source, "proof-report.json"), "utf8")) as { composition_id: string };
  const composition = project.compositions.find((c) => c.composition_id === report.composition_id);
  const node = composition?.nodes.find((n) => n.type === "video");
  if (!composition || !node) throw new Error("No source-backed video scene in benchmark project");
  const output: { metadata: Record<string, unknown>; trials: unknown[] } = {
    metadata: {
      phase, scope: "Fresh Electron process/profile per trial; OS file caches retained. Cold renderer waits 12.75s after opening, beyond the existing 12s prewarm expiry.",
      source, copied, project_sha256: createHash("sha256").update(copiedBytes).digest("hex"), project_revision: project.revision,
      composition_id: composition.composition_id, node_id: node.node_id, resolution: 540,
      cpus: os.cpus().map((c) => c.model), logical_cpus: os.cpus().length, total_memory_bytes: os.totalmem(),
      paid_calls: false, media_exports: false,
    }, trials: [],
  };
  const file = path.join(evidence, `${phase}.json`);
  const mock = `"${process.execPath}" "${path.join(repo, "node_modules/tsx/dist/cli.mjs")}" "${path.join(repo, "packages/agents/test/mock-agent.ts")}"`;
  for (let trial = 0; trial < 3; trial++) {
    const modes = trial % 2 ? ["cold-renderer", "prewarm-requested"] : ["prewarm-requested", "cold-renderer"];
    for (const mode of modes) {
      const profileRoot = path.join(evidence, `${phase}-profiles`);
      await mkdir(profileRoot, { recursive: true });
      const profile = await mkdtemp(path.join(profileRoot, `${mode}-`));
      const env: Record<string, string> = { ...(process.env as Record<string, string>), LAYERSTAGE_USER_DATA: profile, LAYERSTAGE_PROJECTS_DIR: path.join(profile, "projects"), LAYERSTAGE_NO_UPDATES: "1", LAYERSTAGE_AGENT_CODEX: mock, MOCK_AGENT_MODELS: "1" };
      delete env.ELECTRON_RUN_AS_NODE;
      const started = performance.now();
      const app = await electron.launch({ args: [path.join(desktop, "out/main/index.js")], env });
      try {
        const page = await app.firstWindow();
        await expect(page.getByTestId("home")).toBeVisible();
        const startupHomeMs = performance.now() - started;
        const hardware = await app.evaluate(({ app, screen }) => ({ app_version: app.getVersion(), versions: process.versions, work_area: screen.getPrimaryDisplay().workAreaSize, display_scale_factor: screen.getPrimaryDisplay().scaleFactor }));
        await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog; }, copied);
        const opening = performance.now();
        await page.getByTestId("home-open").click();
        await expect(page.getByTestId("project-name")).toBeVisible();
        await page.getByTestId(`comp-${composition.composition_id}`).click();
        const openMs = performance.now() - opening;
        if (mode === "cold-renderer") await page.waitForTimeout(12_750);
        const memoryBefore = await app.evaluate(({ app, BrowserWindow }) => ({ working_set_kib: app.getAppMetrics().reduce((sum, p) => sum + p.memory.workingSetSize, 0), windows: BrowserWindow.getAllWindows().map((w) => ({ hidden: !w.isVisible(), url_kind: w.webContents.getURL() === "about:blank" ? "blank" : "page" })) }));
        const measured = await page.evaluate(async (id) => {
          const api = (window as Window & { layerstage: WorkspaceBridge }).layerstage;
          const rows = [];
          for (const [kind, at, params] of [["first", .25, {}], ["repeat", .25, {}], ["seek", 1, {}], ["parameter", .25, { accent: "#55eedd" }], ["return-cached", .25, {}]] as const) {
            const start = performance.now();
            const response = await api.sceneFrame(id, params, at, 540);
            const ipcWallMs = performance.now() - start;
            if (!response.ok) throw new Error(response.error);
            const decodeStart = performance.now();
            const image = new Image(); image.src = response.url; await image.decode();
            const decodedMs = performance.now() - decodeStart;
            const canvas = new OffscreenCanvas(32, 32); const ctx = canvas.getContext("2d")!;
            ctx.drawImage(image, 0, 0, 32, 32);
            const digest = await crypto.subtle.digest("SHA-256", ctx.getImageData(0, 0, 32, 32).data);
            const fingerprint = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, "0")).join("");
            const { url, elements, ...meta } = response;
            rows.push({ kind, at, params, ...meta, ipc_wall_ms: ipcWallMs, decode_ms: decodedMs, usable_ms: ipcWallMs + decodedMs, size: [image.naturalWidth, image.naturalHeight], fingerprint, ...(kind === "first" ? { url } : {}) });
          }
          return rows;
        }, node.node_id);
        expect(measured[0]).toMatchObject({ cached: false, size: [540, 960] });
        expect(measured[1]).toMatchObject({ cached: true });
        expect(measured[2]).toMatchObject({ cached: false });
        expect(measured[3]).toMatchObject({ cached: false });
        expect(measured[4]).toMatchObject({ cached: true });
        expect(measured[1]!.fingerprint).toBe(measured[0]!.fingerprint);
        expect(measured[4]!.fingerprint).toBe(measured[0]!.fingerprint);
        if (trial === 0) {
          await writeFile(path.join(evidence, `${phase}-${mode}-first.jpg`), Buffer.from(measured[0]!.url!.split(",")[1]!, "base64"));
          await page.screenshot({ path: path.join(evidence, `${phase}-${mode}-app.png`) });
        }
        const memoryAfter = await app.evaluate(({ app }) => ({ working_set_kib: app.getAppMetrics().reduce((sum, p) => sum + p.memory.workingSetSize, 0) }));
        output.trials.push({ trial, mode, startup_home_ms: startupHomeMs, open_ms: openMs, hardware, dpr: await page.evaluate(() => devicePixelRatio), memory_before: memoryBefore, memory_after: memoryAfter, frames: measured.map(({ url: _url, ...row }) => row) });
        await writeFile(file, JSON.stringify(output, null, 2));
      } finally { await app.close(); }
    }
  }
  expect((await readFile(path.join(source, "project.json"))).equals(original), "Original project bytes must be unchanged").toBe(true);
});
