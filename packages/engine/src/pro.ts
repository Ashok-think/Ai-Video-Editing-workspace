/**
 * Pro production support in the engine:
 * - ProJobs: the job file (written by the app) and the tool trace (written by the MCP server);
 * - detectCapabilities: what this computer can really run for an agent;
 * - analyzeReferenceFile: a measured style report of an authorised local reference video;
 * - audioReview: loudness, peaks, clipping, abrupt cuts, unintended silence, music/speech balance
 *   and sound-effect timing, measured from the mixed samples (nobody "listens").
 */
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  PRO_DIR,
  PRO_JOB_FORMAT,
  ProJob,
  TICKS_PER_SECOND,
  audioClips,
  findComposition,
  nowIso,
  ticksToSeconds,
  type AudioClip,
  type ProBrief,
  type ProTarget,
  type ProTraceEntry,
  type ReferenceFingerprint,
} from "@layerstage/core";
import { analyzeVideo, type AnalyzeOptions } from "./analyze.ts";
import { planAudioMix } from "./export.ts";
import { EARSHOT_INSTALL_HINT, detectEarshot } from "./earshot.ts";
import { EXTRAS_INSTALL_GUIDE, detectExtras, extrasPython } from "./python-extras.ts";
import { detectWindowsSpeech } from "./windows-speech.ts";
import { resourceStatus } from "./managed-speech.ts";
import { classifySound, measureSound, soundWords } from "./sound-library.ts";
import { avoidedSoundCategories, soundsLikeWhoosh } from "@layerstage/edits";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { decodeAudioMono, extractFramePng, probeMedia } from "./media.ts";
import { resolveInside } from "./paths.ts";
import { sceneRendererCommand, sceneBindings } from "./production.ts";
import { fingerprintFrom, realShots } from "./reference.ts";
import { writeAtomic, type ProjectStore } from "./store.ts";

// ------------------------------------------------------------------ jobs and trace

export class ProJobs {
  readonly root: string;
  constructor(projectDir: string) {
    this.root = path.join(projectDir, ...PRO_DIR.split("/"));
  }
  private file(id: string) {
    if (!/^pro-[a-z0-9-]{4,60}$/.test(id)) throw new Error("Invalid Pro job id");
    return path.join(this.root, `${id}.json`);
  }
  async create(input: Pick<ProJob, "agent" | "model" | "target" | "brief" | "assets" | "collaboration" | "variant">): Promise<ProJob> {
    await mkdir(this.root, { recursive: true });
    const now = nowIso();
    // Only one Pro job runs per project: an earlier unfinished one is closed as cancelled.
    for (const job of await this.list()) if (job.status === "running") await this.finish(job.job_id, "cancelled", { error: "A newer Pro production was started" });
    return this.write({
      ...input, format: PRO_JOB_FORMAT, version: 1, job_id: `pro-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`,
      mode: "pro", status: "running", agent: input.agent.slice(0, 80), created_at: now, updated_at: now, assets: input.assets.slice(0, 400),
    });
  }
  async read(id: string): Promise<ProJob | undefined> {
    const raw = await readFile(this.file(id), "utf8").catch(() => undefined);
    if (!raw) return undefined;
    const r = ProJob.safeParse(JSON.parse(raw.replace(/^\uFEFF/, "")));
    return r.success ? r.data : undefined;
  }
  async list(): Promise<ProJob[]> {
    const names = await readdir(this.root).catch(() => [] as string[]);
    const jobs: ProJob[] = [];
    for (const n of names) {
      const m = /^(pro-[a-z0-9-]{4,60})\.json$/.exec(n);
      if (!m) continue;
      const j = await this.read(m[1]!);
      if (j) jobs.push(j);
    }
    return jobs.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async latest(): Promise<ProJob | undefined> {
    return (await this.list())[0];
  }
  /** The running job, if any. */
  async active(): Promise<ProJob | undefined> {
    const j = await this.latest();
    return j?.status === "running" ? j : undefined;
  }
  async finish(id: string, status: Exclude<ProJob["status"], "running">, extra: { result?: ProJob["result"]; error?: string; model?: ProJob["model"] } = {}): Promise<ProJob | undefined> {
    const j = await this.read(id);
    if (!j) return undefined;
    return this.write({ ...j, status, updated_at: nowIso(), ...(extra.result ? { result: extra.result } : {}), ...(extra.error ? { error: extra.error.slice(0, 2000) } : {}), ...(extra.model ? { model: extra.model } : {}) });
  }

  async saveCheckpoint(job: ProJob, status: "paused" | "running", collaboration: NonNullable<ProJob["collaboration"]>, model = job.model) {
    return this.write({ ...job, status, collaboration, model, updated_at: nowIso() });
  }

  async reopenFailed(job: ProJob) {
    if (job.status !== "failed") throw new Error("Only a failed production can be retried.");
    return this.write({ ...job, status: "running", error: undefined, updated_at: nowIso() });
  }

  private async write(value: ProJob) {
    const job = ProJob.parse(value);
    await writeAtomic(this.file(job.job_id), JSON.stringify(job, null, 2));
    return job;
  }
  async appendTrace(id: string, entry: ProTraceEntry): Promise<void> {
    await mkdir(this.root, { recursive: true });
    await appendFile(path.join(this.root, `${id}.trace.jsonl`), `${JSON.stringify(entry)}\n`);
  }
  async trace(id: string): Promise<ProTraceEntry[]> {
    const raw = await readFile(path.join(this.root, `${id}.trace.jsonl`), "utf8").catch(() => "");
    const out: ProTraceEntry[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line) as ProTraceEntry);
      } catch {
        // A line cut by a crash: skip it.
      }
    }
    return out;
  }
}

// ------------------------------------------------------------------ capabilities

export interface CapabilityReport {
  /** Capability ids (see CAPABILITIES in @layerstage/edits). */
  have: string[];
  details: Record<string, string>;
  /** Not detected; what it would take. */
  missing: Record<string, string>;
}

function run(cmd: string, args: string[], timeoutMs = 6000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}${stderr}`.trim() }));
  });
}

async function findProgram(name: string): Promise<string | undefined> {
  const r = process.platform === "win32" ? await run("where.exe", [name]) : await run("which", [name]);
  if (!r.ok) return undefined;
  // The Microsoft Store "python" stub opens the Store instead of running.
  return r.out.split(/\r?\n/).map((s) => s.trim()).find((p) => p && !/WindowsApps/i.test(p));
}

let capabilityCache: { at: number; key: string; report: CapabilityReport } | undefined;

/**
 * What an agent can use here. `programs` is the person's "Let agents run programs" setting
 * (the MCP server gets it from the app); without it, only LayerStage's own sandboxed
 * renderer and FFmpeg run, through LayerStage's tools.
 */
export async function detectCapabilities(store: ProjectStore, programs: string = process.env.LAYERSTAGE_PROGRAMS ?? "never"): Promise<CapabilityReport> {
  const p = store.project;
  const assets = Object.values(p.assets);
  const key = `${programs}:${assets.length}`;
  const base = capabilityCache && capabilityCache.key.split(":")[0] === programs && Date.now() - capabilityCache.at < 120_000 ? capabilityCache.report : undefined;
  const have = new Set<string>();
  const details: Record<string, string> = {};
  const missing: Record<string, string> = {};
  if (base) {
    for (const h of base.have) if (!["footage", "images", "music", "voiceover", "word-timing"].includes(h)) have.add(h);
    Object.assign(details, base.details);
    Object.assign(missing, base.missing);
  } else {
    const renderer = sceneRendererCommand();
    if (renderer) {
      have.add("html-renderer");
      have.add("webgl");
      details["html-renderer"] = "LayerStage's sandboxed Chromium renderer: HTML, CSS, SVG, Canvas 2D and WebGL (software), no network, no files outside the scene folder";
    } else missing["html-renderer"] = "The scene renderer is only available inside the LayerStage desktop app";
    let ffPath: string | undefined;
    try {
      const ff = await resolveFfmpeg();
      ffPath = ff.path;
      have.add("ffmpeg");
      details.ffmpeg = `${ff.path} (${ff.version}, ${ff.source})`;
    } catch (error) {
      missing.ffmpeg = `${(error as Error).message.split("\n")[0]} Install FFmpeg (winget install Gyan.FFmpeg) or set LAYERSTAGE_FFMPEG.`;
    }
    // Optional extras for better results. Each shows as found or not found, with what it improves and how to
    // get it. LayerStage works without them and never installs them itself.
    const isFile = (file: string) => (file ? stat(file).then((s) => s.isFile(), () => false) : Promise.resolve(false));
    const model = (process.env.LAYERSTAGE_WHISPER_MODEL ?? "").trim();
    const cli = (process.env.LAYERSTAGE_WHISPER_CLI ?? "").trim();
    const [modelOk, cliOk, filterOk] = await Promise.all([
      isFile(model),
      isFile(cli),
      ffPath ? run(ffPath, ["-hide_banner", "-h", "filter=whisper"]).then((r) => /^Filter whisper/m.test(r.out)) : Promise.resolve(false),
    ]);
    const [extras, windowsVoice, managedSpeech] = await Promise.all([detectExtras().catch(() => undefined), detectWindowsSpeech(), resourceStatus()]);
    if (extras?.local_voice) {
      have.add("local-voice");
      details["local-voice"] = `Natural narration made on this computer with Kokoro-82M (Apache-2.0), with word timing (${extras.python})`;
    } else if (windowsVoice.available) {
      have.add("local-voice");
      details["local-voice"] = `Installed Windows narration with native word timing: ${windowsVoice.voices.map((voice) => voice.name).join(", ")}. No Python or API account needed.`;
    } else missing["local-voice"] = `Provide your own narration or connect a TTS provider. On Windows an installed desktop speech voice works without Python. ${EXTRAS_INSTALL_GUIDE}`;
    if (managedSpeech.available) {
      have.add("speech-to-text");
      details["speech-to-text"] = `Local English transcription with the verified optional speech package (whisper.cpp tiny.en). No Python or online service.${extras?.speech_to_text ? ` Existing faster-whisper is also available for supported other languages (${extras.python}).` : " Other languages require a suitable configured model or connected transcription provider."}`;
    } else if (extras?.speech_to_text) {
      have.add("speech-to-text");
      details["speech-to-text"] = `Captions timed from the voice, on this computer: faster-whisper (${extras.python})`;
    } else if (modelOk && (filterOk || cliOk)) {
      have.add("speech-to-text");
      details["speech-to-text"] = `Captions timed from the voice, on this computer: ${cliOk ? "whisper.cpp" : "FFmpeg's whisper filter"} with ${path.basename(model)}`;
    } else {
      const needs = [
        filterOk || cliOk ? "" : "an FFmpeg 8.0 or newer that includes the whisper filter, set as LAYERSTAGE_FFMPEG (check with: ffmpeg -hide_banner -h filter=whisper; on Windows the full build from winget install Gyan.FFmpeg has it)",
        modelOk ? "" : `a whisper model such as ggml-base.en.bin (about 142 MB, MIT licence) from https://huggingface.co/ggerganov/whisper.cpp, with LAYERSTAGE_WHISPER_MODEL set to the file${model ? ` (${model} was not found)` : ""}`,
      ].filter(Boolean);
      missing["speech-to-text"] = `Optional local English transcription: use speech_setup to review and explicitly approve the roughly 83 MiB package. No Python or API account is required. Existing alternatives: ${needs.join(", and ")}. Narration generated with an installed Windows voice already includes native timing.`;
    }
    const earshot = await detectEarshot().catch(() => undefined);
    if (earshot?.available) {
      have.add("earshot");
      details.earshot = `Earshot ${earshot.version ?? ""} with Python ${earshot.python_version ?? ""}: original sound effects designed for each moment, free to use`.replace(/\s+/g, " ");
    } else missing.earshot = `Optional: sound effects designed for each moment. ${EARSHOT_INSTALL_HINT} Without it, LayerStage uses your own sound library and its bundled CC0 sounds.`;
    if (programs !== "never") {
      have.add("programs");
      details.programs = programs === "ask" ? "The person approves each program in the chat" : "Programs may run without asking";
    } else missing.programs = "The person has not allowed agents to run programs (Settings → Connections → Let agents run programs). Use LayerStage's tools: production_write_file, production_render_scene, production_import.";
    const node = await findProgram("node");
    if (node) {
      have.add("node");
      details.node = (await run(node, ["--version"])).out || node;
    } else missing.node = "Node.js not found on PATH (needed for npx tools such as HyperFrames or Remotion)";
    const py = extrasPython() ?? (await findProgram("python")) ?? (await findProgram("py"));
    if (py) {
      const v = await run(py, ["-c", "import sys;mods=[];\nfor m in ('PIL','numpy','cv2','mediapipe'):\n  try:\n    __import__(m);mods.append(m)\n  except Exception: pass\nprint(sys.version.split()[0], ','.join(mods))"], 10_000);
      if (v.ok) {
        have.add("python");
        const [ver, mods = ""] = v.out.split(/\s+/);
        details.python = `${py} ${ver}${mods ? ` with ${mods}` : " (no Pillow, NumPy, OpenCV or MediaPipe)"}`;
        if (mods.includes("mediapipe") && mods.includes("cv2")) (have.add("person-matte"), have.add("face-tracking"));
        else missing["person-matte"] = "Needs Python with OpenCV and MediaPipe (pip install opencv-python mediapipe), and program permission";
      }
    }
    if (!have.has("python")) {
      missing.python = "Python not found on PATH";
      missing["person-matte"] = "Needs Python with OpenCV and MediaPipe, and program permission";
    }
    const hyperframes = await findProgram("hyperframes");
    if (hyperframes && programs !== "never") {
      have.add("hyperframes");
      details.hyperframes = `Detected an external HyperFrames CLI at ${hyperframes}. Use its own version-compatible runtime in a production workspace.`;
    } else missing.hyperframes = hyperframes
      ? "HyperFrames CLI is installed. Enable program access to use it in the workspace."
      : "HyperFrames CLI was not found on PATH. LayerStage's sandboxed HTML renderer is available without it.";
    missing.remotion = "Not installed. Remotion is free only for individuals and companies of up to 3 people; others need a company licence. Use only if the person is licensed.";
    missing.gsap = "Not bundled. Scenes cannot load it from the network; copy a licensed local copy into the scene folder if the person approves.";
    missing["three.js"] = "Not bundled. Scenes cannot load it from the network; write WebGL directly, or copy an MIT-licensed local three.module.js into the scene folder.";
    capabilityCache = { at: Date.now(), key, report: { have: [...have], details: { ...details }, missing: { ...missing } } };
  }
  // Project media.
  if (assets.some((a) => a.kind === "video")) have.add("footage");
  if (assets.some((a) => a.kind === "image")) have.add("images");
  const audio = Object.entries(p.assets).filter(([, a]) => a.kind === "audio");
  if (audio.some(([id, a]) => /music|song|bed|track/i.test(`${id} ${a.path}`) || !/voice|vo|narrat/i.test(`${id} ${a.path}`))) have.add("music");
  if (audio.some(([id, a]) => /voice|vo\b|narrat|speech/i.test(`${id} ${a.path}`))) have.add("voiceover");
  // A speech timeline measured from the audio (creative/speech/<id>.json, see speech.ts) gives word timing.
  const speechDir = path.join(store.dir, "creative", "speech");
  const timelines = (await readdir(speechDir).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).slice(0, 20);
  for (const f of timelines) {
    const t = await readFile(path.join(speechDir, f), "utf8").then((s) => JSON.parse(s) as { timing?: string }, () => undefined);
    if (t?.timing === "measured") {
      have.add("word-timing");
      break;
    }
  }
  return { have: [...have], details, missing };
}

// ------------------------------------------------------------------ reference analysis

/** Social and image-search pages LayerStage does not download from. */
const UNREACHABLE = /(^|\.)(instagram\.com|tiktok\.com|facebook\.com|fb\.watch|youtube\.com|youtu\.be|pinterest\.[a-z.]+|pin\.it|x\.com|twitter\.com|threads\.net|google\.[a-z.]+)$/i;

export function referenceUrlStatus(url: string): { accessible: false; reason: string } {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return { accessible: false, reason: "That is not a valid link." };
  }
  if (UNREACHABLE.test(host))
    return { accessible: false, reason: `LayerStage does not download from ${host}: the page needs a sign-in and the platform's terms do not allow downloading. Nothing was analysed. If you have the right to use it, save the video yourself and add it as a local reference file.` };
  return { accessible: false, reason: "LayerStage only analyses local reference files. Download it yourself if you have the right, then add it as a reference file. Nothing was analysed." };
}

export interface ReferenceReport {
  file: string;
  duration_seconds: number;
  width?: number;
  height?: number;
  fingerprint: ReferenceFingerprint;
  shots: { index: number; start: number; end: number; seconds: number; brightness: number; motion: number; warmth?: number; saturation?: number }[];
  /** Times of the representative frames returned (middle of each chosen shot) and of the frames either side of chosen cuts. */
  representative_at: number[];
  transitions_at: { cut: number; before: number; after: number }[];
  colour_progression: string;
  audio?: { bpm: number; beats: number; peak_dbfs: number; rms_dbfs: number; silences: number };
  /** What a person or a model must judge from the frames, because it was not measured. */
  judge_from_frames: string[];
  methods: string[];
}

/** Measures a local reference video and returns frames to look at. Only numbers and small frames are kept; nothing of it goes into the video. */
export async function analyzeReferenceFile(file: string, options: AnalyzeOptions & { maxFrames?: number } = {}): Promise<{ report: ReferenceReport; frames: { at: number; png: Buffer }[] }> {
  const info = await probeMedia(file, options.ffmpegPath);
  if (!info.video) throw new Error("The reference has no video stream");
  const sha256 = createHash("sha256").update(file).update(String(info.duration)).digest("hex");
  const a = await analyzeVideo(file, { asset_id: "reference", sha256 }, options);
  const fp = fingerprintFrom(a);
  const shots: ReferenceReport["shots"] = realShots(a).map((s, i) => ({ index: i, start: r2(s.start), end: r2(s.end), seconds: r2(s.end - s.start), brightness: r2(s.brightness), motion: r2(s.motion) }));
  // Colour per real shot from the measured windows.
  for (const s of shots) {
    const w = a.shots.filter((x) => ticksToSeconds(x.start) >= s.start - 0.01 && ticksToSeconds(x.end) <= s.end + 0.01);
    const len = w.reduce((t, x) => t + (x.end - x.start), 0) || 1;
    Object.assign(s, { warmth: r2(w.reduce((t, x) => t + x.warmth * (x.end - x.start), 0) / len), saturation: r2(w.reduce((t, x) => t + x.saturation * (x.end - x.start), 0) / len) });
  }
  const want = Math.max(4, Math.min(options.maxFrames ?? 10, 14));
  const pickEvery = Math.max(1, Math.ceil(shots.length / Math.ceil(want * 0.6)));
  const repShots = shots.filter((_, i) => i % pickEvery === 0).slice(0, Math.ceil(want * 0.6));
  const representative_at = repShots.map((s) => r2((s.start + s.end) / 2));
  const cuts = shots.slice(1).map((s) => s.start);
  const cutEvery = Math.max(1, Math.ceil(cuts.length / Math.max(1, want - representative_at.length)));
  const fps = 30;
  const transitions_at = cuts.filter((_, i) => i % cutEvery === 0).slice(0, Math.max(1, Math.floor((want - representative_at.length) / 2))).map((c) => ({ cut: r2(c), before: r2(Math.max(0, c - 2 / fps)), after: r2(c + 2 / fps) }));
  const frames: { at: number; png: Buffer }[] = [];
  for (const t of [...representative_at, ...transitions_at.flatMap((x) => [x.before, x.after])]) frames.push({ at: t, png: await extractFramePng(file, t, 320, options.ffmpegPath) });
  const third = Math.max(1, Math.floor(shots.length / 3));
  const seg = (xs: typeof shots) => (xs.length ? { b: r2(xs.reduce((t, s) => t + s.brightness, 0) / xs.length), w: r2(xs.reduce((t, s) => t + (s.warmth ?? 0), 0) / xs.length) } : undefined);
  const parts = [seg(shots.slice(0, third)), seg(shots.slice(third, 2 * third)), seg(shots.slice(2 * third))].filter(Boolean) as { b: number; w: number }[];
  const colour_progression = parts.map((p, i) => `${["opening", "middle", "end"][i]}: brightness ${p.b}, warmth ${p.w}`).join("; ");
  const report: ReferenceReport = {
    file,
    duration_seconds: r2(ticksToSeconds(a.duration)),
    ...(info.video ? { width: info.video.width, height: info.video.height } : {}),
    fingerprint: fp,
    shots,
    representative_at,
    transitions_at,
    colour_progression,
    ...(a.audio ? { audio: { bpm: a.audio.bpm, beats: a.audio.beats.length, peak_dbfs: a.audio.peak_dbfs, rms_dbfs: a.audio.rms_dbfs, silences: a.audio.silences.length } } : {}),
    judge_from_frames: ["Typography (fonts, sizes, placement, how text enters)", "Scene layouts and framing", "Effects and transition types other than hard cuts", "What the video is about"],
    methods: [...a.methods, "Representative frames: the middle of evenly spaced shots; transition frames: 2 frames either side of a cut."],
  };
  return { report, frames };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------ audio review

export interface AudioFinding {
  severity: "error" | "warning" | "info";
  check: "loudness" | "peak" | "clipping" | "abrupt_cut" | "silence" | "balance" | "sfx_timing" | "sfx_cue" | "sfx_whoosh" | "no_audio";
  message: string;
  at?: number;
  node_id?: string;
}

export interface AudioReview {
  composition_id: string;
  method: string;
  integrated_lufs?: number;
  true_peak_dbfs?: number;
  sample_peak_dbfs?: number;
  clipped_samples: number;
  stems: { role: string; clips: number; rms_dbfs: number; file?: string }[];
  silences: { start: number; end: number; intended: boolean; reason?: string }[];
  /** Music level under the voice, when both exist (positive = music quieter). */
  music_under_voice_db?: number;
  findings: AudioFinding[];
}

function ffmpegRun(bin: string, args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
      if (stderr.length > 400_000) stderr = stderr.slice(-400_000);
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, stderr }));
  });
}

const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -120);

function rmsOf(s: Float32Array, from = 0, to = s.length): number {
  let t = 0;
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(s.length, Math.floor(to));
  for (let i = a; i < b; i++) t += s[i]! * s[i]!;
  return b > a ? Math.sqrt(t / (b - a)) : 0;
}

/** Inspect physical export channels without a mono matrix or integer conversion clipping the evidence. */
async function stereoSamplePeaks(file: string, ffmpeg: string): Promise<{ peak: number; clipped: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ["-hide_banner", "-nostdin", "-loglevel", "error", "-i", file, "-t", "600", "-ar", "48000", "-ac", "2", "-f", "f32le", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let peak = 0, clipped = 0, remainder = Buffer.alloc(0), stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
    child.stdout.on("data", (chunk: Buffer) => {
      const bytes = remainder.length ? Buffer.concat([remainder, chunk]) : chunk;
      const end = bytes.length - bytes.length % 4;
      for (let i = 0; i < end; i += 4) {
        const value = Math.abs(bytes.readFloatLE(i));
        if (value > peak) peak = value;
        if (value >= 0.999) clipped++;
      }
      remainder = Buffer.from(bytes.subarray(end));
    });
    child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-2000); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 || remainder.length) reject(new Error(`Could not measure stereo sample peaks: ${stderr || `FFmpeg exited ${code}`}`));
      else resolve({ peak, clipped });
    });
  });
}

/**
 * Mixes the composition's sound exactly as the exporter does (and each role on its own as a stem),
 * then measures it with FFmpeg's EBU R128 meter and the decoded samples.
 */
export async function audioReview(store: ProjectStore, compositionId: string, options: { ffmpegPath?: string; keepStems?: boolean } = {}): Promise<AudioReview> {
  const project = store.project;
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") throw new Error(`Video composition "${compositionId}" not found`);
  const info = await resolveFfmpeg(options.ffmpegPath);
  const T = (t: number) => t / TICKS_PER_SECOND;
  const findings: AudioFinding[] = [];
  const clips: (AudioClip & { file: string })[] = [];
  for (const c of audioClips(project, compositionId)) {
    const asset = project.assets[c.asset_id]!;
    if (c.kind === "video" && asset.has_audio !== true) continue;
    clips.push({ ...c, file: await resolveInside(store.dir, asset.path) });
  }
  const review: AudioReview = { composition_id: compositionId, method: "Mixed with the exporter's filter graph to unclamped float stereo, measured with FFmpeg ebur128 (integrated loudness, true peak); sample peak/clipping uses physical stereo channels. Mono is used only for RMS, silence and voice balance. Measured, not listened to.", clipped_samples: 0, stems: [], silences: [], findings };
  if (!clips.length) {
    findings.push({ severity: "warning", check: "no_audio", message: "The composition has no sound." });
    return review;
  }
  const roleOf = (nodeId: string) => {
    const n = comp.nodes.find((x) => x.node_id === nodeId);
    if (n?.type !== "audio") return "footage";
    return /^Ambient/i.test(n.name) ? "ambient" : (n.role ?? "music");
  };
  const tmp = await mkdtemp(path.join(os.tmpdir(), "layerstage-audio-"));
  try {
    const mixTo = async (subset: typeof clips, out: string) => {
      const plan = planAudioMix(subset, comp.duration)!;
      const r = await ffmpegRun(info.path, ["-hide_banner", "-nostdin", "-y", "-f", "lavfi", "-t", "0.01", "-i", "anullsrc=r=48000:cl=stereo", ...plan.inputs, "-filter_complex", plan.filter, "-map", "[aout]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", out]);
      if (r.code !== 0) throw new Error(`FFmpeg could not mix the audio: ${r.stderr.slice(-400)}`);
    };
    const mix = path.join(tmp, "mix.wav");
    await mixTo(clips, mix);
    const meter = await ffmpegRun(info.path, ["-hide_banner", "-nostdin", "-i", mix, "-af", "ebur128=peak=true", "-f", "null", "-"]);
    const summary = meter.stderr.slice(meter.stderr.lastIndexOf("Summary:"));
    const I = /I:\s+(-?[\d.]+|-inf)\s+LUFS/.exec(summary)?.[1];
    const P = /Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(summary)?.[1];
    if (I && I !== "-inf") review.integrated_lufs = Number(I);
    if (P && P !== "-inf") review.true_peak_dbfs = Number(P);
    const rate = 24000;
    const samples = await decodeAudioMono(mix, rate, 600, info.path);
    const { peak, clipped } = await stereoSamplePeaks(mix, info.path);
    review.sample_peak_dbfs = r2(db(peak));
    review.clipped_samples = clipped;
    if (review.integrated_lufs !== undefined) {
      if (review.integrated_lufs < -18) findings.push({ severity: "warning", check: "loudness", message: `Integrated loudness is ${review.integrated_lufs} LUFS, quieter than the −14 LUFS social platforms normalise to. Raise the main tracks.` });
      else if (review.integrated_lufs > -9) findings.push({ severity: "warning", check: "loudness", message: `Integrated loudness is ${review.integrated_lufs} LUFS, louder than −14 LUFS; platforms will turn it down and it may distort.` });
    }
    if (review.true_peak_dbfs !== undefined && review.true_peak_dbfs > -1) findings.push({ severity: "warning", check: "peak", message: `True peak ${review.true_peak_dbfs} dBFS is above −1 dBFS; lower the loudest track.` });
    if (clipped > 0) findings.push({ severity: "error", check: "clipping", message: `${clipped} samples are at full scale (clipping). Lower the volume of overlapping tracks.` });

    // Silences longer than 1 s that the production did not declare.
    const declared = await declaredSilences(store, compositionId);
    const win = Math.round(rate * 0.05);
    let quietFrom = -1;
    const total = Math.min(samples.length, Math.round(T(comp.duration) * rate));
    for (let i = 0; i <= total; i += win) {
      const quiet = i < total && rmsOf(samples, i, i + win) < 10 ** (-50 / 20);
      if (quiet && quietFrom < 0) quietFrom = i;
      if (!quiet && quietFrom >= 0) {
        const s = quietFrom / rate;
        const e = Math.min(i, total) / rate;
        if (e - s >= 1) {
          const d = declared.find((x) => x.start < e && x.start + x.duration > s);
          review.silences.push({ start: r2(s), end: r2(e), intended: Boolean(d), ...(d ? { reason: d.reason } : {}) });
          if (!d) findings.push({ severity: "warning", check: "silence", at: r2(s), message: `${r2(e - s)} s of silence from ${r2(s)} s that the soundtrack plan does not declare.` });
        }
        quietFrom = -1;
      }
    }

    // Hard starts and stops without a fade.
    const step = Math.round(rate * 0.025);
    for (const c of clips) {
      const name = comp.nodes.find((n) => n.node_id === c.node_id)?.name ?? c.node_id;
      for (const edge of [
        ...(c.fade_in === 0 && c.start > 0 ? [{ at: T(c.start), kind: "starts" }] : []),
        ...(c.fade_out === 0 && c.start + c.duration < comp.duration - 1000 ? [{ at: T(c.start + c.duration), kind: "stops" }] : []),
      ]) {
        const i = Math.round(edge.at * rate);
        const before = db(rmsOf(samples, i - step, i));
        const after = db(rmsOf(samples, i, i + step));
        if (Math.abs(after - before) > 15 && Math.max(after, before) > -35 && roleOf(c.node_id) !== "sfx")
          findings.push({ severity: "warning", check: "abrupt_cut", at: r2(edge.at), node_id: c.node_id, message: `"${name}" ${edge.kind} abruptly at ${r2(edge.at)} s (${r2(Math.abs(after - before))} dB jump). Add a short fade.` });
      }
    }

    // Stems per role.
    const roles = new Map<string, typeof clips>();
    for (const c of clips) roles.set(roleOf(c.node_id), [...(roles.get(roleOf(c.node_id)) ?? []), c]);
    const stemSamples = new Map<string, Float32Array>();
    for (const [role, subset] of roles) {
      const out = path.join(tmp, `stem-${role}.wav`);
      await mixTo(subset, out);
      const s = await decodeAudioMono(out, rate, 600, info.path);
      stemSamples.set(role, s);
      let keep: string | undefined;
      if (options.keepStems) {
        const dir = path.join(store.dir, "creative", "audio-review", compositionId);
        await mkdir(dir, { recursive: true });
        keep = path.join(dir, `stem-${role}.wav`);
        await writeFile(keep, await readFile(out));
      }
      review.stems.push({ role, clips: subset.length, rms_dbfs: r2(db(rmsOf(s))), ...(keep ? { file: keep } : {}) });
    }
    const voice = stemSamples.get("voice");
    const music = stemSamples.get("music");
    if (voice && music) {
      let vs = 0;
      let ms = 0;
      let n = 0;
      for (let i = 0; i + win <= Math.min(voice.length, music.length); i += win) {
        const v = rmsOf(voice, i, i + win);
        if (v < 10 ** (-40 / 20)) continue;
        vs += v * v;
        ms += rmsOf(music, i, i + win) ** 2;
        n++;
      }
      if (n) {
        review.music_under_voice_db = r2(db(Math.sqrt(vs / n)) - db(Math.sqrt(ms / n)));
        if (review.music_under_voice_db < 4) findings.push({ severity: "warning", check: "balance", message: `Music is only ${review.music_under_voice_db} dB under the voice while speaking; 5–8 dB keeps words clear.` });
      }
    }

    // Sound effects should land on something that happens in the picture.
    const events = comp.nodes.filter((n) => n.type !== "audio" && n.timing).flatMap((n) => [T(n.timing!.start)]);
    const cues = await sfxCues(store, compositionId);
    // Where a sound lands is its hit (the measured attack peak), not the start of its file. Moments inside
    // scenes (a word landing, a click in a mock-up) are known from the measured speech timeline and from the
    // studio's sound plan (creative/sound-plan.json: the event each placement was anchored to).
    const speechDir = path.join(store.dir, "creative", "speech");
    for (const f of (await readdir(speechDir).catch(() => [] as string[])).filter((x) => x.endsWith(".json")).slice(0, 10)) {
      const t = await readFile(path.join(speechDir, f), "utf8").then((s) => JSON.parse(s) as { timing?: string; words?: { start: number }[] }, () => undefined);
      if (t?.timing === "measured") for (const w of t.words ?? []) events.push(w.start);
    }
    const planned = await readFile(path.join(store.dir, "creative", "sound-plan.json"), "utf8").then((s) => (JSON.parse(s) as { placements?: { start: number; anchor_t: number }[] }).placements ?? [], () => []);
    for (const p of planned) events.push(p.anchor_t);
    for (const c of clips.filter((x) => roleOf(x.node_id) === "sfx")) {
      const start = T(c.start);
      const measured = await measureSound(c.file).catch(() => undefined);
      const hit = measured ? Math.max(0, measured.impact - T(c.source_start)) : 0;
      const at = start + hit;
      const near = events.some((e) => Math.abs(e - at) <= 0.25);
      const name = comp.nodes.find((n) => n.node_id === c.node_id)?.name ?? c.node_id;
      if (!near) findings.push({ severity: "warning", check: "sfx_timing", at: r2(at), node_id: c.node_id, message: `"${name}" hits at ${r2(at)} s (starts ${r2(start)} s), not within 0.25 s of any cut, layer entrance, spoken word or planned event.` });
      if (cues && !cues.has(c.node_id)) findings.push({ severity: "info", check: "sfx_cue", node_id: c.node_id, message: `"${name}" has no stated reason (cue) in the production.` });
      // The person never wants whoosh-like effects: slow swells and long airy tails count, whatever the file is called.
      if (measured && avoidedSoundCategories(process.env.LAYERSTAGE_AVOID_SOUNDS).includes("whoosh") && soundsLikeWhoosh({ label: name, file: c.file, category: classifySound(soundWords(path.basename(c.file)) || name, measured), seconds: measured.seconds, attack_ms: measured.attack_ms }))
        findings.push({ severity: "warning", check: "sfx_whoosh", at: r2(at), node_id: c.node_id, message: `"${name}" sounds like a whoosh (it swells in over ${Math.round(measured.attack_ms)} ms and lasts ${r2(measured.seconds)} s), which the person never wants.` });
    }
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
  return review;
}

async function productionOf(store: ProjectStore, compositionId: string): Promise<{ dir: string; nodes: Record<string, string>; manifest: { soundtrack?: { silences?: { start: number; duration: number; reason: string }[] }; audio?: { id: string; role: string; cue?: string }[] } } | undefined> {
  for (const b of await sceneBindings(store.dir)) {
    if (b.production.composition_id !== compositionId) continue;
    const dir = path.dirname(b.file);
    const raw = await readFile(path.join(dir, "manifest.json"), "utf8").catch(() => undefined);
    if (!raw) continue;
    return { dir, nodes: b.production.nodes, manifest: JSON.parse(raw.replace(/^\uFEFF/, "")) };
  }
  return undefined;
}

async function declaredSilences(store: ProjectStore, compositionId: string) {
  return (await productionOf(store, compositionId))?.manifest.soundtrack?.silences ?? [];
}

/** Node ids of sound effects that have a stated cue, or undefined when the composition is not a production. */
async function sfxCues(store: ProjectStore, compositionId: string): Promise<Set<string> | undefined> {
  const p = await productionOf(store, compositionId);
  if (!p) return undefined;
  // By the node the import made, and by name ("Sfx: <id>"), so a re-import or a patched layer keeps its cue.
  const cued = (p.manifest.audio ?? []).filter((a) => a.role === "sfx" && a.cue);
  const comp = store.project.compositions.find((c) => c.composition_id === compositionId);
  const byName = new Map((comp?.nodes ?? []).map((n) => [n.name.toLowerCase(), n.node_id]));
  return new Set(cued.flatMap((a) => [p.nodes[a.id], byName.get(`sfx: ${a.id}`.toLowerCase())]).filter((x): x is string => Boolean(x)));
}
