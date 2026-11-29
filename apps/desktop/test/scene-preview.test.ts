import { describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  readdir: vi.fn(), stat: vi.fn(), realpath: vi.fn(async (file: string) => file),
  BrowserWindow: vi.fn(), fromPartition: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({ readdir: mocked.readdir, stat: mocked.stat, realpath: mocked.realpath }));
vi.mock("electron", () => ({
  BrowserWindow: mocked.BrowserWindow,
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
  session: { fromPartition: mocked.fromPartition },
}));

import { ScenePreview } from "../src/main/scene-preview.ts";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("scene preview lifetime", () => {
  it("does not open a renderer when the project closes during a recursive source scan", async () => {
    const scanning = deferred<void>();
    const scan = deferred<never[]>();
    mocked.readdir.mockResolvedValueOnce([{ name: "assets", isDirectory: () => true }]);
    mocked.readdir.mockImplementationOnce(() => { scanning.resolve(); return scan.promise; });

    // A complete renderer stub makes a missing lifetime guard observable as an
    // actual window creation, rather than an unrelated incomplete-mock error.
    const partition = {
      clearStorageData: vi.fn(async () => {}), setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(), on: vi.fn(), removeListener: vi.fn(),
      webRequest: { onBeforeRequest: vi.fn() },
    };
    mocked.fromPartition.mockReturnValue(partition);
    mocked.BrowserWindow.mockImplementation(function () {
      return {
        isDestroyed: () => false, destroy: vi.fn(), setContentSize: vi.fn(), loadURL: vi.fn(async () => {}),
        webContents: {
          setWindowOpenHandler: vi.fn(), on: vi.fn(), setZoomFactor: vi.fn(),
          executeJavaScript: vi.fn(async () => []), invalidate: vi.fn(),
          capturePage: vi.fn(async () => ({ isEmpty: () => false, getSize: () => ({ width: 540, height: 960 }), toJPEG: () => Buffer.from("preview") })),
        },
      };
    });

    const preview = new ScenePreview();
    const frame = preview.frame({ root: "C:\\scene", entry: "C:\\scene\\index.html", frame: 0, fps: 30, width: 1080, height: 1920, params: {} }, 540);
    await scanning.promise;
    preview.close();
    scan.resolve([]);

    await expect(frame).resolves.toEqual({ ok: false, error: "The preview was closed." });
    expect(mocked.readdir).toHaveBeenCalledTimes(2);
    expect(mocked.realpath).not.toHaveBeenCalled();
    expect(mocked.fromPartition).not.toHaveBeenCalled();
    expect(mocked.BrowserWindow).not.toHaveBeenCalled();
  });
});
