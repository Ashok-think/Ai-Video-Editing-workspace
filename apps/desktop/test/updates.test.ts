import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import type { UpdateState } from "../src/shared/api.ts";
import { UpdateService, type Updater } from "../src/main/update-service.ts";
import { canSelfUpdate, friendlyUpdateError, nextUpdateState } from "../src/main/updates.ts";

const idle = (manual = false): UpdateState => ({ status: "idle", current: "0.1.0", manual, auto: true });

describe("update state", () => {
  it("goes from checking to downloading to ready", () => {
    let s = nextUpdateState(idle(), { type: "checking" });
    expect(s.status).toBe("checking");
    s = nextUpdateState(s, { type: "available", version: "0.2.0" }, 1);
    expect(s).toMatchObject({ status: "downloading", version: "0.2.0", percent: 0, checked_at: 1 });
    s = nextUpdateState(s, { type: "progress", percent: 41.6 });
    expect(s.percent).toBe(42);
    s = nextUpdateState(s, { type: "downloaded", version: "0.2.0" });
    expect(s).toMatchObject({ status: "ready", version: "0.2.0" });
  });

  it("only offers a download page when the build cannot install by itself", () => {
    const s = nextUpdateState(idle(true), { type: "available", version: "0.2.0" });
    expect(s).toMatchObject({ status: "available", version: "0.2.0" });
    expect(s.percent).toBeUndefined();
  });

  it("keeps a downloaded update ready after later checks and errors", () => {
    const ready: UpdateState = { ...idle(), status: "ready", version: "0.2.0" };
    expect(nextUpdateState(ready, { type: "checking" })).toBe(ready);
    expect(nextUpdateState(ready, { type: "none" })).toBe(ready);
    expect(nextUpdateState(ready, { type: "error", error: new Error("offline") })).toBe(ready);
  });

  it("reports the newest version and short errors", () => {
    expect(nextUpdateState(idle(), { type: "none" }, 5)).toMatchObject({ status: "latest", checked_at: 5 });
    expect(nextUpdateState(idle(), { type: "error", error: new Error("getaddrinfo ENOTFOUND github.com") }).message).toBe("Could not reach GitHub. Check your internet connection.");
  });

  it("explains common updater errors in one sentence", () => {
    expect(friendlyUpdateError(new Error("Cannot find latest.yml in the latest release artifacts (https://github.com/x/y/releases/download/v0.2.0/latest.yml): HttpError: 404"))).toBe("No update has been published yet.");
    expect(friendlyUpdateError(new Error("sha512 checksum mismatch, expected abc"))).toMatch(/safety check/);
    expect(friendlyUpdateError(new Error("HttpError: 403 rate limit exceeded"))).toMatch(/limiting/);
    expect(friendlyUpdateError("x".repeat(400)).length).toBeLessThanOrEqual(160);
  });

  it("knows which builds can replace themselves", () => {
    expect(canSelfUpdate("win32", {})).toBe(true);
    expect(canSelfUpdate("darwin", {})).toBe(false);
    expect(canSelfUpdate("linux", {})).toBe(false);
    expect(canSelfUpdate("linux", { APPIMAGE: "/home/a/LayerStage.AppImage" })).toBe(true);
  });
});

/** Stand-in for electron-updater's autoUpdater; no network. */
class FakeUpdater extends EventEmitter implements Updater {
  autoDownload = true;
  autoInstallOnAppQuit = true;
  allowPrerelease = true;
  installed = false;
  constructor(private readonly result: (u: FakeUpdater) => void) {
    super();
  }
  async checkForUpdates() {
    this.emit("checking-for-update");
    this.result(this);
    return null;
  }
  quitAndInstall() {
    this.installed = true;
  }
}

describe("UpdateService", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
  });
  const make = async (updater: FakeUpdater, enabled = true, platform: NodeJS.Platform = "win32") => {
    const userData = await mkdtemp(path.join(tmpdir(), "ls-updates-"));
    dirs.push(userData);
    const sent: UpdateState[] = [];
    const service = new UpdateService({ current: "0.1.0", enabled, userData, send: (s) => sent.push(s), load: async () => updater, platform, env: {} });
    return { service, sent, userData };
  };

  it("downloads in the background and installs on request", async () => {
    const updater = new FakeUpdater((u) => {
      u.emit("update-available", { version: "0.2.0" });
      u.emit("download-progress", { percent: 50 });
      u.emit("update-downloaded", { version: "0.2.0" });
    });
    const { service, sent } = await make(updater);
    const state = await service.check();
    expect(state).toMatchObject({ status: "ready", version: "0.2.0" });
    expect(sent.map((s) => s.status)).toContain("downloading");
    expect(updater.autoDownload).toBe(true);
    expect(updater.allowPrerelease).toBe(false);
    await service.install();
    expect(updater.installed).toBe(true);
  });

  it("does not download on macOS preview builds", async () => {
    const updater = new FakeUpdater((u) => u.emit("update-available", { version: "0.2.0" }));
    const { service } = await make(updater, true, "darwin");
    expect(await service.check()).toMatchObject({ status: "available", manual: true });
    expect(updater.autoDownload).toBe(false);
    await service.install();
    expect(updater.installed).toBe(false);
  });

  it("turns errors into a message and remembers the auto-check choice", async () => {
    const updater = new FakeUpdater((u) => u.emit("error", new Error("HttpError: 404 Not Found")));
    const { service, userData } = await make(updater);
    expect(await service.check()).toMatchObject({ status: "error", message: "No update has been published yet." });
    await service.setAuto(false);
    expect(JSON.parse(await readFile(path.join(userData, "updates.json"), "utf8"))).toEqual({ auto: false });
  });

  it("never checks in development builds", async () => {
    let loaded = false;
    const userData = await mkdtemp(path.join(tmpdir(), "ls-updates-"));
    dirs.push(userData);
    const service = new UpdateService({
      current: "0.1.0",
      enabled: false,
      userData,
      send: () => undefined,
      load: async () => {
        loaded = true;
        return new FakeUpdater(() => undefined);
      },
    });
    expect((await service.check()).status).toBe("off");
    expect(loaded).toBe(false);
  });
});
