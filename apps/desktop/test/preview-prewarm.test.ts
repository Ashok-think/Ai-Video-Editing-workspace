import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setImmediate as immediate } from "node:timers/promises";
import type { Project } from "@layerstage/core";
import type { SceneInfoView } from "../src/shared/api.ts";

const mocked = vi.hoisted(() => ({
  prewarm: vi.fn(), close: vi.fn(), frame: vi.fn(),
  sceneInfo: vi.fn(), scenePreviewInput: vi.fn(),
}));
vi.mock("electron", () => ({ utilityProcess: { fork: vi.fn() } }));
vi.mock("../src/main/export-worker.ts?modulePath", () => ({ default: "unused-export-worker.js" }));
vi.mock("../src/main/scene-preview.ts", () => ({ ScenePreview: class {
  prewarm() { mocked.prewarm(); }
  close() { mocked.close(); }
  frame(...args: unknown[]) { return mocked.frame(...args); }
} }));
vi.mock("@layerstage/engine", async (importOriginal) => ({
  ...await importOriginal<typeof import("@layerstage/engine")>(),
  sceneInfo: mocked.sceneInfo,
  scenePreviewInput: mocked.scenePreviewInput,
}));

import { ProjectStore } from "@layerstage/engine";
import { ProjectService } from "../src/main/project-service.ts";

const dirs: string[] = [];
const services: ProjectService[] = [];
const htmlInfo: SceneInfoView = {
  scene_id: "idea", name: "A real source scene", renderer: "html",
  technique: "html+motion-kit-v2", producer: "LayerStage Studio",
  params: [], values: {}, rendered_by: "layerstage", rerenderable: true,
  source_files: ["index.html", "editorial-frame.js"],
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
async function fixture(tool?: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-prewarm-test-"));
  dirs.push(dir);
  const project = JSON.parse(await readFile(new URL("../../../examples/launch-kit/project.json", import.meta.url), "utf8")) as Project;
  const node = project.compositions.flatMap((comp) => comp.nodes).find((n) => n.type === "video")!;
  node.provenance = { source: "authored", actor: "fixture", ...(tool ? { tool } : {}) };
  await ProjectStore.create(dir, project);
  return dir;
}
function service() {
  const value = new ProjectService(vi.fn(), vi.fn());
  services.push(value);
  return value;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocked.sceneInfo.mockReset().mockResolvedValue(undefined);
  mocked.scenePreviewInput.mockReset().mockResolvedValue(undefined);
  mocked.frame.mockReset().mockResolvedValue({ ok: true, url: "data:image/jpeg;base64,ZnJhbWU=", frame: 0, cached: false, ms: 1 });
});
afterEach(async () => {
  for (const value of services.splice(0)) value.close();
  await immediate();
  for (const dir of dirs.splice(0)) {
    if (path.dirname(path.resolve(dir)) !== path.resolve(os.tmpdir()) || !path.basename(dir).startsWith("layerstage-prewarm-test-")) throw new Error("Unexpected test cleanup path");
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

describe("project-owned preview prewarming", () => {
  it("warms when a project contains the creative_scene provenance actually emitted by Studio", async () => {
    const dir = await fixture("creative_scene:idea");
    await service().open(dir);
    await immediate();
    expect(mocked.prewarm).toHaveBeenCalledTimes(1);
  });

  it("keeps the existing production_import prewarm and leaves ordinary authored videos cold", async () => {
    const value = service();
    await value.open(await fixture());
    await immediate();
    expect(mocked.prewarm).not.toHaveBeenCalled();
    await value.open(await fixture("production_import"));
    await immediate();
    expect(mocked.prewarm).toHaveBeenCalledTimes(1);
  });

  it("warms on an HTML selection only after its asynchronous source metadata resolves", async () => {
    const value = service();
    await value.open(await fixture());
    await immediate();
    const metadata = deferred<SceneInfoView>();
    mocked.sceneInfo.mockReturnValueOnce(metadata.promise);
    const request = value.sceneInfo("late-source-node");
    expect(mocked.prewarm).not.toHaveBeenCalled();
    metadata.resolve(htmlInfo);
    await expect(request).resolves.toEqual(htmlInfo);
    expect(mocked.prewarm).toHaveBeenCalledTimes(1);
    expect(mocked.sceneInfo.mock.calls[0]?.[1]).toBe("late-source-node");
  });

  it.each([undefined, { ...htmlInfo, renderer: "external" as const }])("does not warm for missing or external source metadata (%j)", async (info) => {
    const value = service();
    await value.open(await fixture());
    await immediate();
    mocked.sceneInfo.mockResolvedValueOnce(info);
    await expect(value.sceneInfo("ordinary-node")).resolves.toEqual(info ?? null);
    expect(mocked.prewarm).not.toHaveBeenCalled();
  });

  it("does not warm a closed project when its delayed HTML metadata completes", async () => {
    const value = service();
    await value.open(await fixture());
    const metadata = deferred<SceneInfoView>();
    mocked.sceneInfo.mockReturnValueOnce(metadata.promise);
    const request = value.sceneInfo("late-source-node");
    value.close();
    metadata.resolve(htmlInfo);
    await request;
    expect(mocked.prewarm).not.toHaveBeenCalled();
  });

  it("does not warm the former project after switching while its source metadata is pending", async () => {
    const value = service();
    await value.open(await fixture());
    const metadata = deferred<SceneInfoView>();
    mocked.sceneInfo.mockReturnValueOnce(metadata.promise);
    const request = value.sceneInfo("former-project-node");
    const next = await fixture();
    await value.open(next);
    metadata.resolve(htmlInfo);
    await request;
    expect(value.dir).toBe(next);
    expect(mocked.prewarm).not.toHaveBeenCalled();
  });

  it("cancels the queued project-open warm when close happens before the next event-loop turn", async () => {
    const value = service();
    await value.open(await fixture("creative_scene:idea"));
    value.close();
    await immediate();
    expect(mocked.prewarm).not.toHaveBeenCalled();
  });

  it("does not request a renderer after close while sceneFrame is preparing its source input", async () => {
    const value = service();
    const dir = await fixture();
    await value.open(dir);
    const input = deferred<{ root: string; entry: string; frame: number; fps: number; width: number; height: number; params: Record<string, string> }>();
    mocked.scenePreviewInput.mockReturnValueOnce(input.promise);
    const request = value.sceneFrame("late-source-node", {}, 0, 540);
    value.close();
    input.resolve({ root: dir, entry: path.join(dir, "index.html"), frame: 0, fps: 30, width: 1080, height: 1920, params: {} });
    await expect(request).resolves.toEqual({ ok: false, error: "Live preview is unavailable for this clip." });
    expect(mocked.frame).not.toHaveBeenCalled();
  });
});
