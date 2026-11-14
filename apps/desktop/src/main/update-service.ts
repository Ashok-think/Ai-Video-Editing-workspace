/**
 * Auto-update without a server of our own: electron-updater reads the
 * latest*.yml files that the release workflow uploads to the public
 * layerstage-releases repository on GitHub, downloads the installer in the
 * background and checks its SHA-512 before installing.
 */
import path from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import type { UpdateState } from "../shared/api.ts";
import { CHECK_EVERY_MS, FIRST_CHECK_DELAY_MS, canSelfUpdate, nextUpdateState, type UpdateEvent } from "./updates.ts";

/** The part of electron-updater's autoUpdater that LayerStage uses. */
export interface Updater {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease: boolean;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
  on(event: string, listener: (...args: any[]) => void): unknown;
}

export interface UpdateServiceOptions {
  current: string;
  /** False in development builds and when LAYERSTAGE_NO_UPDATES=1. */
  enabled: boolean;
  /** Shown when updates are off. */
  offMessage?: string;
  userData: string;
  send: (state: UpdateState) => void;
  /** Loaded only when updates are enabled, so development runs never touch the network. */
  load: () => Promise<Updater>;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}

export class UpdateService {
  private state: UpdateState;
  private updater?: Promise<Updater>;
  private timers: NodeJS.Timeout[] = [];
  private readonly file: string;

  constructor(private readonly options: UpdateServiceOptions) {
    const manual = !canSelfUpdate(options.platform ?? process.platform, options.env ?? process.env);
    this.file = path.join(options.userData, "updates.json");
    this.state = options.enabled
      ? { status: "idle", current: options.current, manual, auto: true }
      : { status: "off", current: options.current, manual, auto: false, message: options.offMessage ?? "Updates are off in development builds." };
  }

  get(): UpdateState {
    return this.state;
  }

  /** Reads the saved "check automatically" choice and schedules checks. */
  async start(): Promise<void> {
    if (!this.options.enabled) return;
    try {
      const saved = JSON.parse(await readFile(this.file, "utf8")) as { auto?: unknown };
      if (typeof saved.auto === "boolean") this.state = { ...this.state, auto: saved.auto };
    } catch {
      // first run
    }
    const first = setTimeout(() => this.state.auto && void this.check(), FIRST_CHECK_DELAY_MS);
    const every = setInterval(() => this.state.auto && void this.check(), CHECK_EVERY_MS);
    first.unref();
    every.unref();
    this.timers.push(first, every);
  }

  async check(): Promise<UpdateState> {
    if (!this.options.enabled || this.state.status === "checking" || this.state.status === "downloading") return this.state;
    try {
      const updater = await this.load();
      this.apply({ type: "checking" });
      await updater.checkForUpdates();
    } catch (error) {
      this.apply({ type: "error", error });
    }
    return this.state;
  }

  async install(): Promise<void> {
    if (this.state.status !== "ready" || !this.updater) return;
    (await this.updater).quitAndInstall(false, true);
  }

  async setAuto(auto: boolean): Promise<UpdateState> {
    if (!this.options.enabled) return this.state;
    this.state = { ...this.state, auto };
    this.options.send(this.state);
    await writeFile(this.file, JSON.stringify({ auto })).catch(() => undefined);
    return this.state;
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  private load(): Promise<Updater> {
    this.updater ??= this.options.load().then((updater) => {
      updater.autoDownload = !this.state.manual;
      updater.autoInstallOnAppQuit = !this.state.manual;
      updater.allowPrerelease = false;
      updater.on("checking-for-update", () => this.apply({ type: "checking" }));
      updater.on("update-not-available", () => this.apply({ type: "none" }));
      updater.on("update-available", (info: { version: string }) => this.apply({ type: "available", version: info.version }));
      updater.on("download-progress", (p: { percent: number }) => this.apply({ type: "progress", percent: p.percent }));
      updater.on("update-downloaded", (info: { version: string }) => this.apply({ type: "downloaded", version: info.version }));
      updater.on("error", (error: unknown) => this.apply({ type: "error", error }));
      return updater;
    });
    // A failed load (missing app-update.yml) is retried on the next check.
    this.updater.catch(() => (this.updater = undefined));
    return this.updater;
  }

  private apply(event: UpdateEvent) {
    const next = nextUpdateState(this.state, event);
    if (next === this.state) return;
    this.state = next;
    this.options.send(this.state);
  }
}
