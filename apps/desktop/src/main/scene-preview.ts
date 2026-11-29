import { randomUUID } from "node:crypto";
import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BrowserWindow, screen, session } from "electron";
import { SCENE_ASSETS_READY } from "./scene-assets.ts";
import type { SceneElement, SceneFrameResult } from "../shared/api.ts";

type PreviewInput = {
  root: string; entry: string; frame: number; fps: number; width: number; height: number;
  params: Record<string, string | number | boolean>;
};

function inside(root: string, target: string) {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function sourceVersion(root: string): Promise<string> {
  const entries = await readdir(root, { withFileTypes: true });
  const versions = await Promise.all(entries.map(async (entry) => {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) return [entry.name, await sourceVersion(file)];
    const info = await stat(file, { bigint: true });
    return [entry.name, String(info.size), String(info.mtimeNs), String(info.ctimeNs)];
  }));
  return JSON.stringify(versions.sort(([a], [b]) => a!.localeCompare(b!)));
}

function timed<T>(task: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The live scene stopped responding.")), 5000);
    task.then((result) => { clearTimeout(timer); resolve(result); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

/** One isolated Chromium renderer and a bounded cache for the inspected scene. */
export class ScenePreview {
  private key = "";
  private readonly partitionName = "preview-" + randomUUID();
  private window?: BrowserWindow;
  private partition?: ReturnType<typeof session.fromPartition>;
  private generation = 0;
  private warm?: { window: BrowserWindow; partition: ReturnType<typeof session.fromPartition>; ready: Promise<void>; timer: NodeJS.Timeout };
  private busy = false;
  private readonly denyDownload = (event: Electron.Event) => event.preventDefault();
  private frames = new Map<string, { url: string; elements: SceneElement[] }>();

  private createPreviewWindow(partition: ReturnType<typeof session.fromPartition>, width: number, height: number, zoomFactor: number) {
    const win = new BrowserWindow({
      show: false, frame: false, useContentSize: true, enableLargerThanScreen: true,
      width, height, paintWhenInitiallyHidden: true,
      webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, session: partition, backgroundThrottling: false, spellcheck: false, zoomFactor },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.webContents.on("will-attach-webview", (event) => event.preventDefault());
    return win;
  }

  /** Start one blank renderer when a source-backed project opens. Idle renderers expire. */
  prewarm() {
    if (this.window || this.warm || this.busy) return;
    const partition = session.fromPartition(this.partitionName, { cache: false });
    const window = this.createPreviewWindow(partition, 320, 240, 1);
    const ready = partition.clearStorageData().then(() => {
      if (!window.isDestroyed()) return window.loadURL("about:blank");
    });
    void ready.catch(() => { if (this.warm?.window === window) this.discardWarm(); });
    const timer = setTimeout(() => this.discardWarm(), 12_000);
    timer.unref();
    this.warm = { window, partition, ready, timer };
  }

  private discardWarm() {
    const warm = this.warm;
    this.warm = undefined;
    if (!warm) return;
    clearTimeout(warm.timer);
    if (!warm.window.isDestroyed()) warm.window.destroy();
  }

  async frame(input: PreviewInput, resolution: 540 | 720): Promise<SceneFrameResult> {
    if (this.busy) return { ok: false, error: "The previous preview is still loading." };
    this.busy = true;
    const generation = this.generation;
    const started = performance.now();
    const timing: Record<string, number> = {};
    try {
      const source = await sourceVersion(input.root);
      if (generation !== this.generation) return { ok: false, error: "The preview was closed." };
      timing.sourceScan = performance.now() - started;
      const key = JSON.stringify([source, input.entry, input.width, input.height, input.fps, input.params, resolution, process.versions.chrome]);
      const frameKey = JSON.stringify([key, input.frame]);
      const saved = this.frames.get(frameKey);
      if (saved) {
        this.frames.delete(frameKey);
        this.frames.set(frameKey, saved);
        return { ok: true, ...saved, frame: input.frame, cached: true, ms: performance.now() - started, timing };
      }
      if (key !== this.key || !this.window) await this.open(input, resolution, key, timing);
      const seekStarted = performance.now();
      const contents = this.window!.webContents;
      const entries: unknown = await timed(contents.executeJavaScript(`(async () => {
        const time = ${input.frame / input.fps};
        const scene = window.layerstage;
        if (typeof scene?.seek === "function") await scene.seek(time);
        else for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = time * 1000; }
        await ${SCENE_ASSETS_READY};
        // Use the same paint sequence as final rendering so the canvas and DOM
        // are committed at the requested time before the preview is captured.
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return Array.from(document.querySelectorAll("[data-layerstage-id]")).slice(0, 100).flatMap((element) => {
          const box = element.getBoundingClientRect();
          if (!box.width || !box.height || getComputedStyle(element).visibility !== "visible") return [];
          return [{ id: element.getAttribute("data-layerstage-id"), label: element.getAttribute("aria-label"), parameter: element.getAttribute("data-layerstage-param") }];
        });
      })()`));
      const elements: SceneElement[] = [];
      const ids = new Set<string>();
      for (const item of Array.isArray(entries) ? entries.slice(0, 100) : []) {
        if (typeof item?.id !== "string" || !/^[\w:.\-]{1,80}$/.test(item.id) || ids.has(item.id)) continue;
        ids.add(item.id);
        const label = typeof item.label === "string" ? item.label.trim().slice(0, 100) || item.id : item.id;
        elements.push({ id: item.id, label, ...(typeof item.parameter === "string" && Object.hasOwn(input.params, item.parameter) ? { parameter: item.parameter } : {}) });
      }
      timing.seek = performance.now() - seekStarted;
      const captureStarted = performance.now();
      const { width, height } = previewSize(input, resolution);
      contents.invalidate();
      const image = await timed(contents.capturePage(undefined, { stayHidden: true }));
      timing.capture = performance.now() - captureStarted;
      const encodeStarted = performance.now();
      if (image.isEmpty()) throw new Error("The live scene did not return an image.");
      const actual = image.getSize();
      if (Math.abs(actual.width / actual.height - width / height) > 0.015) throw new Error("The live scene returned an incomplete frame.");
      const sized = actual.width === width && actual.height === height ? image : image.resize({ width, height, quality: "best" });
      const data = sized.toJPEG(87).toString("base64");
      const url = `data:image/jpeg;base64,${data}`;
      timing.encode = performance.now() - encodeStarted;
      this.frames.set(frameKey, { url, elements });
      if (this.frames.size > 24) this.frames.delete(this.frames.keys().next().value!);
      return { ok: true, url, elements, frame: input.frame, cached: false, ms: performance.now() - started, timing };
    } catch (error) {
      this.close();
      return { ok: false, error: (error as Error).message };
    } finally {
      this.busy = false;
    }
  }

  private async open(input: PreviewInput, resolution: 540 | 720, key: string, timing: Record<string, number>) {
    const setupStarted = performance.now();
    const warm = this.warm;
    this.warm = undefined;
    if (warm) clearTimeout(warm.timer);
    this.close(false);
    if (warm && !warm.window.isDestroyed()) this.window = warm.window;
    const generation = this.generation;
    const root = await realpath(input.root);
    const entry = await realpath(input.entry);
    if (generation !== this.generation) throw new Error("The preview was closed.");
    if (!inside(root, entry)) throw new Error("The preview entry is outside its scene.");
    const part = warm?.partition ?? session.fromPartition(this.partitionName, { cache: false });
    this.partition = part;
    await timed(warm?.ready ?? part.clearStorageData());
    if (generation !== this.generation) throw new Error("The preview was closed.");
    part.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
    part.setPermissionCheckHandler(() => false);
    part.on("will-download", this.denyDownload);
    part.webRequest.onBeforeRequest((request, reply) => {
      if (request.url.startsWith("data:") || request.url.startsWith("blob:")) return reply({});
      if (!request.url.startsWith("file:")) return reply({ cancel: true });
      void Promise.resolve().then(() => realpath(fileURLToPath(request.url))).then(
        (file) => reply({ cancel: !inside(root, file) }),
        () => reply({ cancel: true }),
      );
    });
    const size = previewSize(input, resolution);
    // A Windows window can be constrained to the monitor work area. Fit the
    // whole authored stage before capture so a tall scene is never cropped.
    const work = screen.getPrimaryDisplay().workAreaSize;
    const scale = Math.min(size.scale, (work.width - 24) / input.width, (work.height - 24) / input.height);
    const width = Math.round(input.width * scale);
    const height = Math.round(input.height * scale);
    const win = this.window ?? this.createPreviewWindow(part, width, height, scale);
    this.window = win;
    timing.windowSetup = performance.now() - setupStarted;
    const params = JSON.stringify(input.params);
    const loadStarted = performance.now();
    win.setContentSize(width, height);
    win.webContents.setZoomFactor(scale);
    await timed(win.loadURL(`${pathToFileURL(entry).href}#params=${encodeURIComponent(params)}`));
    win.webContents.setZoomFactor(scale);
    timing.pageLoad = performance.now() - loadStarted;
    const readyStarted = performance.now();
    await timed(win.webContents.executeJavaScript(`(async () => {
      const scene = window.layerstage ??= {};
      scene.params ??= ${params};
      await scene.ready;
      await document.fonts.ready;
    })()`));
    timing.ready = performance.now() - readyStarted;
    this.key = key;
  }

  close(clearFrames = true) {
    this.generation++;
    if (clearFrames) this.discardWarm();
    if (!this.window?.isDestroyed()) this.window?.destroy();
    this.window = undefined;
    this.partition?.webRequest.onBeforeRequest(null);
    this.partition?.removeListener("will-download", this.denyDownload);
    this.partition = undefined;
    if (clearFrames) this.frames.clear();
    this.key = "";
  }
}

function previewSize(input: PreviewInput, resolution: 540 | 720) {
  const scale = Math.min(1, resolution / Math.min(input.width, input.height));
  return { scale, width: Math.round(input.width * scale), height: Math.round(input.height * scale) };
}
