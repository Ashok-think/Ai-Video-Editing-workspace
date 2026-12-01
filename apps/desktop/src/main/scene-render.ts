/**
 * Renders an HTML creative scene to video, frame by frame, in a locked-down
 * offscreen Chromium window. Runs as its own Electron process
 * (`LayerStage --render-scene <request.json>`), so a scene that hangs or
 * crashes cannot take the editor with it, and it can be killed on cancel.
 *
 * The page runs with Chromium's sandbox, no Node, no preload and a private
 * in-memory session: every request outside the scene's own folder (network,
 * other files) is refused, permission prompts are denied, navigation and new
 * windows are blocked.
 *
 * Time is deterministic. For each frame LayerStage calls
 * `window.layerstage.seek(t)` (and awaits it) when the scene defines it;
 * otherwise it pauses every CSS / Web Animation and sets its currentTime.
 * Parameters arrive in the URL hash as `#params=<url-encoded JSON>` and as
 * `window.layerstage.params` when the scene reads them after load.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BrowserWindow, app, session } from "electron";
import { resolveFfmpeg } from "@layerstage/engine";
import { SCENE_ASSETS_READY } from "./scene-assets.ts";
import { sceneTextReport, sceneTextReviewScript, sceneTextSampleFrames, type SceneTextFrame } from "./scene-text-review.ts";

export interface SceneRenderRequest {
  /** Folder the scene may read; nothing outside it loads. */
  root: string;
  /** Entry page, relative to root. */
  entry: string;
  params: Record<string, unknown>;
  width: number;
  height: number;
  fps: number;
  duration: number;
  /** MP4 to write. */
  out: string;
  /** Also write a PNG of this moment (seconds), for previews. */
  poster?: { at: number; file: string };
  frameTimeoutMs?: number;
  /** Bounded DOM/SVG layout evidence beside the MP4. Enabled by default. */
  text_review?: false | { samples?: number; frames?: number[]; min_text_px?: number };
}

export interface SceneRenderResult {
  ok: boolean;
  frames: number;
  ms: number;
  error?: string;
  blocked: string[];
  /** Optional local sidecar, never a replacement for reviewing rendered pixels. */
  text_review?: string;
  text_review_error?: string;
}

const inside = (root: string, file: string) => {
  const rel = path.relative(root, file);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took longer than ${ms} ms`)), ms);
    p.then((v) => (clearTimeout(t), resolve(v)), (e) => (clearTimeout(t), reject(e)));
  });
}

export async function renderHtmlScene(req: SceneRenderRequest): Promise<SceneRenderResult> {
  const started = Date.now();
  const blocked: string[] = [];
  const root = await realpath(req.root);
  const entry = await realpath(path.resolve(root, req.entry));
  if (!inside(root, entry)) return { ok: false, frames: 0, ms: 0, error: "The entry page is outside the scene folder", blocked };
  const ff = await resolveFfmpeg();
  const ses = session.fromPartition(`scene-${randomBytes(6).toString("hex")}`, { cache: false });
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest((details, cb) => {
    const url = details.url;
    if (url.startsWith("data:") || url.startsWith("blob:")) return cb({});
    const deny = () => {
      if (blocked.length < 20) blocked.push(url.slice(0, 200));
      cb({ cancel: true });
    };
    if (url.startsWith("file:")) {
      try {
        if (inside(root, realpathSync(fileURLToPath(url)))) return cb({});
      } catch {
        // Requests for unavailable or out-of-scope files are denied.
      }
    }
    deny();
  });
  const win = new BrowserWindow({
    show: false,
    width: req.width,
    height: req.height,
    useContentSize: true,
    frame: false,
    enableLargerThanScreen: true,
    paintWhenInitiallyHidden: true,
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, session: ses, backgroundThrottling: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setFrameRate(60);
  const enc = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", `${req.width}x${req.height}`, "-r", String(req.fps), "-i", "pipe:0", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", req.out], { stdio: ["pipe", "ignore", "pipe"] });
  let encErr = "";
  enc.stderr.on("data", (d: Buffer) => (encErr = (encErr + d.toString()).slice(-2000)));
  const encDone = new Promise<number>((r) => enc.on("close", (c) => r(c ?? 1)));
  let frames = 0;
  try {
    const url = `${pathToFileURL(entry).href}#params=${encodeURIComponent(JSON.stringify(req.params))}`;
    // The stage is often taller than any screen: force the page size so the whole frame is laid out and captured.
    win.setContentSize(req.width, req.height);
    await withTimeout(win.loadURL(url), 60_000, "Loading the scene");
    const timeout = req.frameTimeoutMs ?? 10_000;
    const reviewTimes: number[] = await withTimeout(
      win.webContents.executeJavaScript(`(async () => {
        window.layerstage = window.layerstage || {};
        window.layerstage.params = window.layerstage.params || ${JSON.stringify(req.params)};
        if (window.layerstage.ready) await window.layerstage.ready;
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        return Array.isArray(window.layerstage.reviewTimes) ? window.layerstage.reviewTimes.slice(0, 12).filter((time) => Number.isFinite(time)) : [];
      })()`),
      timeout * 3,
      "Preparing the scene",
    );
    const total = Math.max(1, Math.round(req.duration * req.fps));
    const review = req.text_review === false ? undefined : req.text_review ?? {};
    const sampleFrames = new Set(review ? sceneTextSampleFrames(total, review.samples, [...(review.frames ?? []), ...reviewTimes.map((time) => time * req.fps)]) : []);
    const textFrames: SceneTextFrame[] = [];
    for (let i = 0; i < total; i++) {
      const t = i / req.fps;
      const inspectText = sampleFrames.has(i);
      const textFrame: SceneTextFrame | boolean = await withTimeout(
        win.webContents.executeJavaScript(`(async () => {
          const t = ${t};
          const ls = window.layerstage;
          if (ls && typeof ls.seek === "function") await ls.seek(t);
          else for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; }
          await ${SCENE_ASSETS_READY};
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          ${inspectText ? `try { return ${sceneTextReviewScript(i, t, req.width, req.height, review?.min_text_px)}; }
          catch (error) { return { frame: ${i}, time: ${t}, elements: [], font_failures: [], findings: [], truncated: false, error: String(error).slice(0, 300) }; }` : "return true;"}
        })()`),
        timeout,
        `Frame ${i + 1}`,
      );
      if (inspectText && typeof textFrame === "object") textFrames.push(textFrame);
      win.webContents.invalidate();
      let image = await win.webContents.capturePage({ x: 0, y: 0, width: req.width, height: req.height });
      const size = image.getSize();
      // A different pixel density is scaled back; a different shape means part of the page is missing, which is an error.
      if (Math.abs(size.width / size.height - req.width / req.height) > 0.01) throw new Error(`The scene page came out ${size.width}x${size.height}, not ${req.width}x${req.height}`);
      if (size.width !== req.width || size.height !== req.height) image = image.resize({ width: req.width, height: req.height, quality: "best" });
      const bitmap = image.toBitmap();
      if (bitmap.length !== req.width * req.height * 4) throw new Error(`Frame ${i + 1} came out ${image.getSize().width}x${image.getSize().height}`);
      if (req.poster && i === Math.min(total - 1, Math.round(req.poster.at * req.fps))) await writeFile(req.poster.file, image.toPNG());
      if (!enc.stdin.write(bitmap)) await new Promise((r) => enc.stdin.once("drain", r));
      frames++;
    }
    enc.stdin.end();
    const code = await encDone;
    if (code !== 0) throw new Error(`Encoding failed: ${encErr.trim()}`);
    let textReviewFile: string | undefined;
    let textReviewError: string | undefined;
    if (review) {
      try {
        textReviewFile = `${req.out}.text-review.json`;
        await writeFile(textReviewFile, JSON.stringify(sceneTextReport({ width: req.width, height: req.height, fps: req.fps }, textFrames)));
      } catch (error) {
        textReviewFile = undefined;
        textReviewError = error instanceof Error ? error.message : String(error);
      }
    }
    return { ok: true, frames, ms: Date.now() - started, blocked, ...(textReviewFile && { text_review: textReviewFile }), ...(textReviewError && { text_review_error: textReviewError }) };
  } catch (error) {
    enc.stdin.destroy();
    enc.kill("SIGKILL");
    return { ok: false, frames, ms: Date.now() - started, error: error instanceof Error ? error.message : String(error), blocked };
  } finally {
    win.destroy();
  }
}

/** Entry point of `--render-scene <request.json>`: render, write `<request>.result.json`, quit. */
export async function runSceneRenderCli(requestFile: string): Promise<void> {
  let result: SceneRenderResult;
  try {
    const req = JSON.parse(await readFile(requestFile, "utf8")) as SceneRenderRequest;
    result = await renderHtmlScene(req);
  } catch (error) {
    result = { ok: false, frames: 0, ms: 0, error: error instanceof Error ? error.message : String(error), blocked: [] };
  }
  await writeFile(`${requestFile}.result.json`, JSON.stringify(result));
  app.exit(result.ok ? 0 : 1);
}

/** The command that starts this renderer, for the MCP server and agents LayerStage starts. */
export function sceneRendererCommand(): string[] {
  return app.isPackaged ? [process.execPath] : [process.execPath, app.getAppPath()];
}
