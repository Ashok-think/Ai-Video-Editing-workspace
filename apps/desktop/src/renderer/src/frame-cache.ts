/**
 * Frames for fast scrubbing and frame stepping, as CapCut does it.
 *
 * Seeking a <video> element decodes from the last keyframe, which for real
 * footage (H.264 or VP9 with a keyframe every few seconds) takes up to
 * seconds per seek, and stepping backwards pays that on every frame. So each
 * video file gets a hidden reader that *plays* through the file (decoding in
 * order is fast) and keeps small copies of the frames it shows:
 * - a quick pass over the whole file at high speed, for scrubbing and film strips;
 * - every frame of a few seconds around the playhead when the playhead rests,
 *   so stepping forward and back is instant.
 * The preview shows a cached copy at once and the exact, full-size frame as
 * soon as the layer's own element has finished seeking. Exports never use this.
 */

/** Longest side of a cached frame, in pixels. */
const LONG_SIDE = 480;
/** Frames kept across all files (about 0.5 MB each at 270×480). */
const MAX_FRAMES = 320;
/** Speed of the quick pass over the whole file. */
const SPARSE_RATE = 8;
/** Speed of the dense pass around the playhead. */
const DENSE_RATE = 1;
/** The dense window around the playhead, in seconds before and after it. */
const DENSE_BEFORE = 1.5;
const DENSE_AFTER = 2.5;

export interface CachedFrame {
  /** Presentation time in the file, seconds. */
  t: number;
  image: ImageBitmap | HTMLCanvasElement;
  dense: boolean;
}

type Job = { from: number; to: number; rate: number; dense: boolean };

interface Reader {
  url: string;
  el: HTMLVideoElement;
  queue: Job[];
  running?: Job;
  /** Set to stop the running job (a newer dense window replaces it). */
  stop?: boolean;
  sparseQueued: boolean;
  denseCentre?: number;
  failed?: boolean;
}

const frames = new Map<string, CachedFrame[]>();
const readers = new Map<string, Reader>();
let total = 0;
let focus: { url: string; t: number } | undefined;
let onChange: () => void = () => undefined;

export const frameCacheSupported = (): boolean => typeof HTMLVideoElement !== "undefined" && "requestVideoFrameCallback" in HTMLVideoElement.prototype && typeof createImageBitmap === "function";

/** Called when new frames arrive, so views repaint. */
export function setFrameCacheListener(listener: () => void) {
  onChange = listener;
}

let host: HTMLDivElement | undefined;
/**
 * Readers sit in the page (tiny and invisible): Chromium only reports
 * presented frames of a video that is part of the page.
 */
export function mediaHost(): HTMLElement {
  if (!host) {
    host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1;";
    document.body.appendChild(host);
  }
  return host;
}

function readerFor(url: string): Reader {
  let r = readers.get(url);
  if (!r) {
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.crossOrigin = "anonymous";
    el.style.cssText = "width:2px;height:2px;";
    el.src = url;
    mediaHost().appendChild(el);
    r = { url, el, queue: [], sparseQueued: false };
    const reader = r;
    el.addEventListener("error", () => (reader.failed = true));
    readers.set(url, r);
  }
  return r;
}

/** The cached frame shown at `t`: exact when the frames on both sides of `t` are next to each other. */
export function cachedFrame(url: string, t: number): { frame: CachedFrame; exact: boolean } | undefined {
  const list = frames.get(url);
  if (!list?.length) return undefined;
  // Last frame that starts at or before t.
  let lo = 0;
  let hi = list.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.t <= t + 0.0005) ((idx = mid), (lo = mid + 1));
    else hi = mid - 1;
  }
  const prev = idx >= 0 ? list[idx] : undefined;
  const next = list[idx + 1];
  if (prev && next && next.t - prev.t < 0.05) return { frame: prev, exact: true };
  if (prev && Math.abs(prev.t - t) < 0.002) return { frame: prev, exact: true };
  const nearest = !prev ? next : !next ? prev : t - prev.t <= next.t - t ? prev : next;
  return nearest ? { frame: nearest, exact: false } : undefined;
}

/** Keeps a frame (exported for tests; the readers call it for every frame they show). */
export function rememberFrame(url: string, frame: CachedFrame) {
  insert(url, frame);
}

function insert(url: string, frame: CachedFrame) {
  let list = frames.get(url);
  if (!list) frames.set(url, (list = []));
  let i = list.length;
  while (i > 0 && list[i - 1]!.t > frame.t) i--;
  const same = list[i - 1];
  if (same && Math.abs(same.t - frame.t) < 0.001) {
    // A dense copy replaces a quick-pass copy of the same frame.
    if (frame.dense && !same.dense) list[i - 1] = frame;
    else close(frame.image);
    return;
  }
  list.splice(i, 0, frame);
  total++;
  evict();
}

const close = (image: CachedFrame["image"]) => "close" in image && image.close();

/** Drops frames far from the playhead first; quick-pass frames are kept longest, they cover the whole file. */
function evict() {
  while (total > MAX_FRAMES) {
    let worst: { url: string; index: number; score: number } | undefined;
    for (const [url, list] of frames)
      list.forEach((f, index) => {
        const distance = focus && focus.url === url ? Math.abs(f.t - focus.t) : 1000;
        const score = distance + (f.dense ? 0 : 500);
        if (!worst || score > worst.score) worst = { url, index, score };
      });
    if (!worst) return;
    const [gone] = frames.get(worst.url)!.splice(worst.index, 1);
    if (gone) close(gone.image);
    total--;
  }
}

function enqueue(r: Reader, job: Job, first = false) {
  if (first) r.queue.unshift(job);
  else r.queue.push(job);
  void run(r);
}

/** Starts the quick pass over a file once. */
export function warmFrames(url: string, durationSeconds: number) {
  if (!frameCacheSupported() || !(durationSeconds > 0)) return;
  const r = readerFor(url);
  if (r.sparseQueued || r.failed) return;
  r.sparseQueued = true;
  enqueue(r, { from: 0, to: durationSeconds, rate: SPARSE_RATE, dense: false });
}

/** The playhead rests at `t`: cache every frame around it. */
export function focusFrames(url: string, t: number, durationSeconds: number) {
  if (!frameCacheSupported()) return;
  focus = { url, t };
  const r = readerFor(url);
  if (r.failed) return;
  if (r.denseCentre !== undefined && Math.abs(r.denseCentre - t) < 1) return;
  r.denseCentre = t;
  const job = { from: Math.max(0, t - DENSE_BEFORE), to: Math.min(durationSeconds || t + DENSE_AFTER, t + DENSE_AFTER), rate: DENSE_RATE, dense: true };
  // A newer window replaces older dense windows; the quick pass resumes afterwards.
  r.queue = r.queue.filter((j) => !j.dense);
  if (r.running) {
    if (!r.running.dense) r.queue.unshift({ ...r.running, from: r.el.currentTime });
    r.stop = true;
  }
  enqueue(r, job, true);
}

const waitFor = (el: HTMLVideoElement, event: string, ms: number) =>
  new Promise<boolean>((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      el.removeEventListener(event, onEvent);
      el.removeEventListener("error", onError);
      resolve(ok);
    };
    const onEvent = () => done(true);
    const onError = () => done(false);
    const timer = setTimeout(() => done(false), ms);
    el.addEventListener(event, onEvent);
    el.addEventListener("error", onError);
  });

async function capture(r: Reader, t: number, dense: boolean) {
  const { el } = r;
  if (!el.videoWidth) return;
  const k = Math.min(1, LONG_SIDE / Math.max(el.videoWidth, el.videoHeight));
  try {
    const image = await createImageBitmap(el, { resizeWidth: Math.max(1, Math.round(el.videoWidth * k)), resizeHeight: Math.max(1, Math.round(el.videoHeight * k)), resizeQuality: "medium" });
    insert(r.url, { t, image, dense });
    onChange();
  } catch {
    // A frame that cannot be copied is simply not cached.
  }
}

async function run(r: Reader) {
  if (r.running || r.failed) return;
  const job = r.queue.shift();
  if (!job) return;
  r.running = job;
  r.stop = false;
  const { el } = r;
  try {
    if (el.readyState < 1 && !(await waitFor(el, "loadedmetadata", 10_000))) throw new Error("no metadata");
    const to = Math.min(job.to, (el.duration || job.to) - 0.001);
    if (Math.abs(el.currentTime - job.from) > 0.001) {
      el.currentTime = job.from;
      if (!(await waitFor(el, "seeked", 10_000))) throw new Error("seek timed out");
    }
    await capture(r, el.currentTime, job.dense);
    if (r.stop || el.currentTime >= to) return;
    el.playbackRate = job.rate;
    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(guard);
        el.pause();
        resolve();
      };
      const guard = setTimeout(finish, ((to - job.from) / job.rate) * 1000 + 8000);
      const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
        if (finished) return;
        if (r.stop) return finish();
        void capture(r, meta.mediaTime, job.dense);
        if (meta.mediaTime >= to || el.ended) return finish();
        el.requestVideoFrameCallback(onFrame);
      };
      el.requestVideoFrameCallback(onFrame);
      el.addEventListener("ended", finish, { once: true });
      void el.play().catch(finish);
    });
  } catch {
    // Leave the cache as it is; the preview falls back to seeking.
  } finally {
    el.pause();
    r.running = undefined;
    void run(r);
  }
}

/** Forgets a file's frames and reader (for example when it leaves the project). */
export function dropFrames(url: string) {
  for (const f of frames.get(url) ?? []) close(f.image);
  total -= frames.get(url)?.length ?? 0;
  frames.delete(url);
  const r = readers.get(url);
  if (r) {
    r.stop = true;
    r.queue = [];
    r.el.removeAttribute("src");
    r.el.load();
    r.el.remove();
    readers.delete(url);
  }
}
