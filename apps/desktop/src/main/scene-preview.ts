import { randomUUID } from "node:crypto";
import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BrowserWindow, screen, session } from "electron";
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
  private window?: BrowserWindow;
  private partition?: ReturnType<typeof session.fromPartition>;
  private generation = 0;
  private readonly partitionId = `preview-${randomUUID()}`;
  private busy = false;
  private frames = new Map<string, { url: string; elements: SceneElement[] }>();

  async frame(input: PreviewInput, resolution: 540 | 720): Promise<SceneFrameResult> {
    if (this.busy) return { ok: false, error: "The previous preview is still loading." };
    this.busy = true;
    const started = performance.now();
    try {
      const source = await sourceVersion(input.root);
      const key = JSON.stringify([source, input.entry, input.width, input.height, input.fps, input.params, resolution, process.versions.chrome]);
      const frameKey = JSON.stringify([key, input.frame]);
      const saved = this.frames.get(frameKey);
      if (saved) {
        this.frames.delete(frameKey);
        this.frames.set(frameKey, saved);
        return { ok: true, ...saved, frame: input.frame, cached: true, ms: performance.now() - started };
      }
      if (key !== this.key || !this.window) await this.open(input, resolution, key);
      const contents = this.window!.webContents;
      const entries: unknown = await timed(contents.executeJavaScript(`(async () => {
        const time = ${input.frame / input.fps};
        const scene = window.layerstage;
        if (typeof scene?.seek === "function") await scene.seek(time);
        else for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = time * 1000; }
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
      contents.invalidate();
      const image = await timed(contents.capturePage());
      if (image.isEmpty()) throw new Error("The live scene did not return an image.");
      const { width, height } = previewSize(input, resolution);
      const actual = image.getSize();
      if (Math.abs(actual.width / actual.height - width / height) > 0.015) throw new Error("The live scene returned an incomplete frame.");
      const sized = actual.width === width && actual.height === height ? image : image.resize({ width, height, quality: "best" });
      const data = sized.toJPEG(87).toString("base64");
      const url = `data:image/jpeg;base64,${data}`;
      this.frames.set(frameKey, { url, elements });
      if (this.frames.size > 24) this.frames.delete(this.frames.keys().next().value!);
      return { ok: true, url, elements, frame: input.frame, cached: false, ms: performance.now() - started };
    } catch (error) {
      this.close();
      return { ok: false, error: (error as Error).message };
    } finally {
      this.busy = false;
    }
  }

  private async open(input: PreviewInput, resolution: 540 | 720, key: string) {
    this.close(false);
    const generation = this.generation;
    const root = await realpath(input.root);
    const entry = await realpath(input.entry);
    if (generation !== this.generation) throw new Error("The preview was closed.");
    if (!inside(root, entry)) throw new Error("The preview entry is outside its scene.");
    const part = session.fromPartition(this.partitionId, { cache: false });
    this.partition = part;
    await part.clearStorageData();
    if (generation !== this.generation) throw new Error("The preview was closed.");
    part.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
    part.setPermissionCheckHandler(() => false);
    part.on("will-download", (event) => event.preventDefault());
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
    const win = new BrowserWindow({
      show: false, frame: false, useContentSize: true, enableLargerThanScreen: true,
      width, height,
      webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, session: part, backgroundThrottling: false, zoomFactor: scale },
    });
    this.window = win;
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.webContents.on("will-attach-webview", (event) => event.preventDefault());
    const params = JSON.stringify(input.params);
    win.setContentSize(width, height);
    await timed(win.loadURL(`${pathToFileURL(entry).href}#params=${encodeURIComponent(params)}`));
    win.webContents.setZoomFactor(scale);
    await timed(win.webContents.executeJavaScript(`(async () => {
      const scene = window.layerstage ??= {};
      scene.params ??= ${params};
      await scene.ready;
      await document.fonts.ready;
    })()`));
    this.key = key;
  }

  close(clearFrames = true) {
    this.generation++;
    if (!this.window?.isDestroyed()) this.window?.destroy();
    this.window = undefined;
    this.partition?.webRequest.onBeforeRequest(null);
    this.partition = undefined;
    if (clearFrames) this.frames.clear();
    this.key = "";
  }
}

function previewSize(input: PreviewInput, resolution: 540 | 720) {
  const scale = Math.min(1, resolution / Math.min(input.width, input.height));
  return { scale, width: Math.round(input.width * scale), height: Math.round(input.height * scale) };
}
