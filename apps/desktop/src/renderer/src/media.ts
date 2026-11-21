/**
 * Video and audio in the editor preview.
 *
 * - Video layers are drawn from muted <video> elements, one per layer, seeked
 *   to the layer's source time while scrubbing and played while the timeline
 *   plays. The exporter decodes the same files with FFmpeg instead.
 * - Sound is played with WebAudio from decoded buffers, scheduled from the
 *   same audioClips() list and gain rules the exporter mixes from, so the
 *   preview and the export sound alike.
 * - Waveforms for the timeline are computed from the decoded buffers.
 */
import { TICKS_PER_SECOND, audioClips, clipGain, type AudioClip, type Project } from "@layerstage/core";
import { cachedFrame, focusFrames, frameCacheSupported, setFrameCacheListener, warmFrames } from "./frame-cache.ts";

const listeners = new Set<() => void>();
/** Called when a video frame becomes ready or a waveform finishes decoding, so views can repaint. */
export function onMediaUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
let notifyQueued = false;
function notify() {
  if (notifyQueued) return;
  notifyQueued = true;
  requestAnimationFrame(() => {
    notifyQueued = false;
    listeners.forEach((l) => l());
  });
}
setFrameCacheListener(notify);

const urls = new Map<string, string>();
const assetKey = (assetId: string, sha: string) => `${assetId}:${sha}`;

/** Remembers where each media asset is served from. Called while preparing assets. */
export function registerMediaUrl(assetId: string, sha: string, url: string) {
  urls.set(assetKey(assetId, sha), url);
}

function urlOf(project: Project, assetId: string): string | undefined {
  const asset = project.assets[assetId];
  return asset ? urls.get(assetKey(assetId, asset.sha256)) : undefined;
}

// ---------------------------------------------------------------- video

interface LayerVideo {
  el: HTMLVideoElement;
  url: string;
  /** Copy of the last frame shown, drawn while the element is seeking so the layer does not flicker. */
  still?: HTMLCanvasElement;
  /** Scrubbing: the last target time and when it changed, so the element seeks only once the playhead rests. */
  target?: number;
  changedAt?: number;
  restTimer?: ReturnType<typeof setTimeout>;
  /** Second try: the whole file loaded into memory and played from a blob: URL. */
  blobUrl?: string;
  failed?: boolean;
}

const errorListeners = new Set<(message: string) => void>();
/** Called once per file when a video cannot be shown in the preview (the export decodes with FFmpeg and is not affected). */
export function onMediaError(listener: (message: string) => void): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}
const reported = new Set<string>();

const MEDIA_ERRORS: Record<number, string> = { 1: "loading was stopped", 2: "a network error", 3: "the file could not be decoded", 4: "this format is not supported here" };

/** How long a video may take to show its first frame before the second try. */
const FIRST_FRAME_MS = 5000;

/**
 * Some setups fail to stream a file into a <video> element (graphics drivers,
 * security software, odd file paths). The second try loads the file into
 * memory and plays it from there; if that fails too, the person is told why.
 */
async function recover(v: LayerVideo) {
  // Already reported, or the layer is gone or uses another file now.
  if (v.failed || ![...videos.values()].includes(v)) return;
  if (!v.blobUrl && !v.url.startsWith("blob:")) {
    try {
      const response = await fetch(v.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (![...videos.values()].includes(v)) return;
      v.blobUrl = URL.createObjectURL(blob);
      const at = v.el.currentTime;
      v.el.src = v.blobUrl;
      v.el.currentTime = at;
      setTimeout(() => {
        if (v.el.readyState < 2 && !v.el.error) void recover(v);
      }, FIRST_FRAME_MS);
      return;
    } catch {
      // Fall through to the report.
    }
  }
  v.failed = true;
  const code = v.el.error?.code ?? 0;
  const name = decodeURIComponent(v.url.split("/").pop() ?? "video");
  if (reported.has(v.url)) return;
  reported.add(v.url);
  const why = MEDIA_ERRORS[code] ?? "it did not load in time";
  errorListeners.forEach((l) => l(`The video “${name}” can't be shown in the preview (${why}${v.el.error?.message ? `: ${v.el.error.message}` : ""}). Exports still include it. Converting it to MP4 (H.264) usually fixes the preview.`));
}

const videos = new Map<string, LayerVideo>();
/** Half a frame at 60 fps: closer than this counts as "at the right frame". */
const SEEK_TOLERANCE = 1 / 120;
/** While playing, the element runs on its own clock and is only corrected when it drifts this far. */
const PLAY_DRIFT = 0.15;
/** While the playhead moves faster than this (scrubbing), cached frames are shown and the element is not seeked. */
const SCRUB_REST_MS = 140;

function videoFor(nodeId: string, url: string): LayerVideo {
  let v = videos.get(nodeId);
  if (v && v.url === url) return v;
  if (v) release(v);
  const el = document.createElement("video");
  el.muted = true;
  el.playsInline = true;
  el.preload = "auto";
  el.crossOrigin = "anonymous";
  el.addEventListener("seeked", notify);
  el.addEventListener("loadeddata", notify);
  el.src = url;
  const layer: LayerVideo = { el, url };
  el.addEventListener("error", () => void recover(layer));
  // A file streamed from the app that shows nothing for a while gets the second try (blob: URLs are already in memory).
  if (!url.startsWith("blob:"))
    setTimeout(() => {
      if (el.readyState < 2 && !el.error) void recover(layer);
    }, FIRST_FRAME_MS);
  videos.set(nodeId, layer);
  return layer;
}

function release(v: LayerVideo) {
  v.el.pause();
  v.el.removeAttribute("src");
  v.el.load();
  if (v.blobUrl) URL.revokeObjectURL(v.blobUrl);
}

/**
 * The element to draw for a video layer at a source time, or undefined while
 * nothing is decoded yet. With `drive` set the element is seeked or played to
 * match; without it (thumbnails) whatever frame it shows is reused.
 */
export function videoFrame(project: Project, nodeId: string, assetId: string, sourceTicks: number, drive?: { playing: boolean }): CanvasImageSource | undefined {
  const url = urlOf(project, assetId);
  if (!url) return undefined;
  const existing = videos.get(nodeId);
  if (!drive) return existing && existing.url === url ? currentImage(existing) : undefined;
  const layer = videoFor(nodeId, url);
  const { el } = layer;
  const target = sourceTicks / TICKS_PER_SECOND;
  if (drive.playing) {
    if (el.paused) {
      el.currentTime = target;
      void el.play().catch(() => undefined);
    } else if (Math.abs(el.currentTime - target) > PLAY_DRIFT) el.currentTime = target;
  } else {
    if (!el.paused) el.pause();
    const now = performance.now();
    if (layer.target !== target) {
      layer.target = target;
      layer.changedAt = now;
    }
    const exactHere = el.readyState >= 2 && !el.seeking && Math.abs(el.currentTime - target) <= SEEK_TOLERANCE;
    if (!exactHere) {
      const seconds = (project.assets[assetId]?.duration ?? 0) / TICKS_PER_SECOND;
      warmFrames(url, seconds);
      const hit = cachedFrame(url, target);
      // With an exact copy on screen, the full-size frame can wait a little longer (stepping frame by frame).
      const resting = now - (layer.changedAt ?? 0) >= (hit?.exact ? SCRUB_REST_MS * 3 : SCRUB_REST_MS);
      if (resting || !hit) {
        if (!el.seeking && Math.abs(el.currentTime - target) > SEEK_TOLERANCE) el.currentTime = target;
        focusFrames(url, target, seconds);
      } else {
        // Scrubbing: seek once the playhead stops.
        clearTimeout(layer.restTimer);
        layer.restTimer = setTimeout(notify, (hit.exact ? SCRUB_REST_MS * 3 : SCRUB_REST_MS) + 10);
      }
      // The cached copy, unless the element already shows something closer.
      if (hit && (hit.exact || el.seeking || el.readyState < 2 || Math.abs(hit.frame.t - target) < Math.abs(el.currentTime - target))) return hit.frame.image;
    }
  }
  return currentImage(layer);
}

/** The element while it has a decoded frame, otherwise the last frame it showed. */
function currentImage(layer: LayerVideo): CanvasImageSource | undefined {
  const { el } = layer;
  if (el.readyState >= 2 && !el.seeking && el.videoWidth > 0) {
    // Only needed while scrubbing; during playback the element is drawn directly.
    if (el.paused) {
      layer.still ??= document.createElement("canvas");
      if (layer.still.width !== el.videoWidth) layer.still.width = el.videoWidth;
      if (layer.still.height !== el.videoHeight) layer.still.height = el.videoHeight;
      layer.still.getContext("2d")?.drawImage(el, 0, 0);
    }
    return el;
  }
  return layer.still;
}

/** Pauses video layers that are not on screen, and forgets layers that no longer exist. */
export function settleVideos(visible: Set<string>, existing: Set<string>) {
  for (const [nodeId, v] of videos) {
    if (!existing.has(nodeId)) {
      release(v);
      videos.delete(nodeId);
    } else if (!visible.has(nodeId) && !v.el.paused) v.el.pause();
  }
}

// ---------------------------------------------------------------- film strips

/** Frames for timeline film strips are taken on this grid (seconds), so zooming reuses them. */
export const FILM_STEP = 0.5;
const FILM_HEIGHT = 72;
const MAX_FILM_FRAMES = 600;

const film = new Map<string, Map<number, HTMLCanvasElement>>();
const filmQueue: { url: string; at: number }[] = [];
const filmQueued = new Set<string>();
const filmReaders = new Map<string, HTMLVideoElement>();
let filmBusy = false;
let filmCount = 0;

/**
 * A small still of a video file at about `seconds`, for the timeline's film
 * strip (CapCut shows one on every clip). Undefined until it is decoded; the
 * views repaint through onMediaUpdate when it arrives. Uses its own muted
 * element, so playback is not disturbed.
 */
export function filmFrame(project: Project, assetId: string, seconds: number): HTMLCanvasElement | undefined {
  const url = urlOf(project, assetId);
  if (!url) return undefined;
  const at = Math.max(0, Math.round(seconds / FILM_STEP) * FILM_STEP);
  const have = film.get(url)?.get(at);
  if (have) return have;
  // From the scrub cache when it has a frame close by (the reader plays through the file quickly).
  const near = cachedFrame(url, at);
  if (near && Math.abs(near.frame.t - at) <= FILM_STEP / 2) {
    const img = near.frame.image;
    const c = document.createElement("canvas");
    c.height = FILM_HEIGHT;
    c.width = Math.max(1, Math.round((FILM_HEIGHT * img.width) / img.height));
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    let list = film.get(url);
    if (!list) film.set(url, (list = new Map()));
    list.set(at, c);
    return c;
  }
  if (frameCacheSupported()) {
    warmFrames(url, (project.assets[assetId]?.duration ?? 0) / TICKS_PER_SECOND);
    return nearestFilm(url, at);
  }
  const key = `${url}#${at}`;
  if (!filmQueued.has(key) && filmCount < MAX_FILM_FRAMES) {
    filmQueued.add(key);
    filmQueue.push({ url, at });
    void pumpFilm();
  }
  return nearestFilm(url, at);
}

/** Meanwhile, the nearest film frame already made. */
function nearestFilm(url: string, at: number): HTMLCanvasElement | undefined {
  let best: HTMLCanvasElement | undefined;
  let gap = Infinity;
  for (const [t, c] of film.get(url) ?? []) if (Math.abs(t - at) < gap) ((gap = Math.abs(t - at)), (best = c));
  return best;
}

function filmReader(url: string): HTMLVideoElement {
  let el = filmReaders.get(url);
  if (!el) {
    el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.crossOrigin = "anonymous";
    el.src = url;
    filmReaders.set(url, el);
  }
  return el;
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

async function pumpFilm() {
  if (filmBusy) return;
  filmBusy = true;
  try {
    while (filmQueue.length) {
      const { url, at } = filmQueue.shift()!;
      const el = filmReader(url);
      if (el.error) continue;
      if (el.readyState < 1 && !(await waitFor(el, "loadedmetadata", 8000))) continue;
      const target = Math.min(at, Math.max(0, (el.duration || 0) - 0.05));
      if (Math.abs(el.currentTime - target) > 0.01) {
        el.currentTime = target;
        if (!(await waitFor(el, "seeked", 4000))) continue;
      } else if (el.readyState < 2 && !(await waitFor(el, "loadeddata", 4000))) continue;
      if (!el.videoWidth) continue;
      const c = document.createElement("canvas");
      c.height = FILM_HEIGHT;
      c.width = Math.max(1, Math.round((FILM_HEIGHT * el.videoWidth) / el.videoHeight));
      c.getContext("2d")?.drawImage(el, 0, 0, c.width, c.height);
      let frames = film.get(url);
      if (!frames) film.set(url, (frames = new Map()));
      frames.set(at, c);
      filmCount++;
      notify();
    }
  } finally {
    filmBusy = false;
  }
}

// ---------------------------------------------------------------- audio

let ctx: AudioContext | undefined;
function audioContext(): AudioContext {
  ctx ??= new AudioContext({ latencyHint: "interactive" });
  return ctx;
}

const buffers = new Map<string, AudioBuffer>();
const decoding = new Map<string, Promise<AudioBuffer | undefined>>();
const failed = new Set<string>();

/** Decodes an audio (or video-with-sound) asset once. Resolves undefined if it cannot be decoded. */
export function decodeAudio(project: Project, assetId: string): Promise<AudioBuffer | undefined> {
  const asset = project.assets[assetId];
  const url = urlOf(project, assetId);
  if (!asset || !url) return Promise.resolve(undefined);
  return decodeAudioSource(assetKey(assetId, asset.sha256), url);
}

export function decodeAudioSource(k: string, url: string): Promise<AudioBuffer | undefined> {
  const ready = buffers.get(k);
  if (ready) return Promise.resolve(ready);
  if (failed.has(k)) return Promise.resolve(undefined);
  let job = decoding.get(k);
  if (!job) {
    job = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((data) => audioContext().decodeAudioData(data))
      .then((buffer) => {
        buffers.set(k, buffer);
        notify();
        return buffer;
      })
      .catch(() => {
        failed.add(k);
        return undefined;
      })
      .finally(() => decoding.delete(k));
    decoding.set(k, job);
  }
  return job;
}

function bufferOf(project: Project, assetId: string): AudioBuffer | undefined {
  const asset = project.assets[assetId];
  return asset ? buffers.get(assetKey(assetId, asset.sha256)) : undefined;
}

export interface Waveform {
  /** Peak level 0..1 per bucket. */
  peaks: Float32Array;
  /** Buckets per second of source. */
  rate: number;
}

const PEAK_RATE = 200;
const waveforms = new Map<string, Waveform>();

/** Waveform of an asset, or undefined until its audio is decoded (decoding starts on first call). */
export function waveformOf(project: Project, assetId: string): Waveform | undefined {
  const asset = project.assets[assetId];
  if (!asset) return undefined;
  const k = assetKey(assetId, asset.sha256);
  const cached = waveforms.get(k);
  if (cached) return cached;
  const buffer = buffers.get(k);
  if (!buffer) {
    void decodeAudio(project, assetId);
    return undefined;
  }
  const wave = measureWaveform(buffer, PEAK_RATE);
  waveforms.set(k, wave);
  return wave;
}

export function measureWaveform(buffer: AudioBuffer, requestedRate: number): Waveform {
  const per = Math.max(1, Math.floor(buffer.sampleRate / requestedRate));
  const count = Math.ceil(buffer.length / per);
  const peaks = new Float32Array(count);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let b = 0; b < count; b++) {
      let max = peaks[b]!;
      const end = Math.min(data.length, (b + 1) * per);
      for (let i = b * per; i < end; i++) {
        const v = Math.abs(data[i]!);
        if (v > max) max = v;
      }
      peaks[b] = max;
    }
  }
  // Normalise so quiet files still show their shape; the clip's own volume is applied when drawing.
  let loudest = 0;
  for (const p of peaks) loudest = Math.max(loudest, p);
  if (loudest > 0.02) for (let b = 0; b < count; b++) peaks[b] = peaks[b]! / loudest;
  return { peaks, rate: buffer.sampleRate / per };
}

interface Playing {
  sources: AudioBufferSourceNode[];
  /** Composition tick at audio clock time `at`. */
  tick: number;
  at: number;
}

let playing: Playing | undefined;

/** Stops all scheduled sound. */
export function stopAudio() {
  if (!playing) return;
  for (const s of playing.sources) {
    try {
      s.stop();
    } catch {
      // Already stopped.
    }
    s.disconnect();
  }
  playing = undefined;
}

/**
 * Where the audio clock says the playhead is, while sound is actually coming
 * out. Undefined when nothing plays or the audio device is suspended.
 */
export function audioPlayhead(): number | undefined {
  if (!playing || !ctx || ctx.state !== "running") return undefined;
  return playing.tick + (ctx.currentTime - playing.at) * TICKS_PER_SECOND;
}

function scheduleClip(context: AudioContext, clip: AudioClip, buffer: AudioBuffer, fromTick: number, at: number): AudioBufferSourceNode | undefined {
  const local = Math.max(0, fromTick - clip.start);
  if (local >= clip.duration) return undefined;
  const wait = Math.max(0, clip.start - fromTick) / TICKS_PER_SECOND;
  const offset = (clip.source_start + local) / TICKS_PER_SECOND;
  const length = (clip.duration - local) / TICKS_PER_SECOND;
  if (offset >= buffer.duration) return undefined;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const gain = context.createGain();
  const t0 = at + wait;
  // Gain envelope: the same linear fades the exporter applies, as automation points.
  const duckPoints = (clip.duckWindows ?? []).flatMap(({ start, end, ramp }) => [start, start + ramp, end - ramp, end]);
  const points = [...new Set([local, clip.fade_in, clip.duration - clip.fade_out, clip.duration, ...duckPoints])].filter((p) => p >= local).sort((a, b) => a - b);
  gain.gain.setValueAtTime(clipGain(clip, local), t0);
  for (const p of points.slice(1)) gain.gain.linearRampToValueAtTime(clipGain(clip, Math.min(p, clip.duration - 1)), t0 + (p - local) / TICKS_PER_SECOND);
  source.connect(gain).connect(context.destination);
  source.start(t0, offset, length);
  return source;
}

/**
 * Plays the sound of a composition from a tick, replacing whatever was
 * playing. Clips whose audio is still decoding join in when it is ready.
 */
export function playAudio(project: Project, compositionId: string, fromTick: number) {
  stopAudio();
  const clips = audioClips(project, compositionId);
  if (clips.length === 0) return;
  const context = audioContext();
  void context.resume();
  const at = context.currentTime + 0.03;
  const state: Playing = { sources: [], tick: fromTick, at };
  playing = state;
  for (const clip of clips) {
    const buffer = bufferOf(project, clip.asset_id);
    if (buffer) {
      const s = scheduleClip(context, clip, buffer, fromTick, at);
      if (s) state.sources.push(s);
      continue;
    }
    void decodeAudio(project, clip.asset_id).then((decoded) => {
      if (!decoded || playing !== state) return;
      // Join in at the current position.
      const now = context.currentTime + 0.03;
      const tickNow = state.tick + (now - state.at) * TICKS_PER_SECOND;
      const s = scheduleClip(context, clip, decoded, tickNow, now);
      if (s) state.sources.push(s);
    });
  }
}

/** Starts decoding every sound a composition uses, so pressing play is instant. */
export function preloadAudio(project: Project, compositionId: string) {
  for (const clip of audioClips(project, compositionId)) void decodeAudio(project, clip.asset_id);
}
