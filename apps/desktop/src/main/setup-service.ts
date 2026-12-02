/**
 * Settings → Setup Center. Checks what LayerStage can use on this computer:
 * the agents (Codex, Claude Code), ElevenLabs and the person's sound folders
 * are only looked at; programs install only when the person presses Install:
 *
 * - FFmpeg (needed to export video): winget, Gyan.FFmpeg.Essentials.
 * - Python 3.12: winget, Python.Python.3.12, for this user only.
 * - Whisper (English): whisper.cpp and the tiny.en model, pinned by SHA-256 (managed-speech.ts).
 * - Better speech-to-text: faster-whisper in LayerStage's own Python folder (python-extras.ts).
 * - Earshot: from GitHub at a fixed commit, into the same folder (earshot.ts).
 *
 * Every command is fixed here; nothing the renderer sends reaches a command line.
 * A running app keeps the PATH it started with, so after installing FFmpeg the
 * service finds the new ffmpeg.exe itself, points LAYERSTAGE_FFMPEG at it (export
 * workers and agents inherit it) and remembers it in setup.json for the next start.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  EARSHOT_PIP_SPEC,
  EXTRAS_DIR,
  EXTRAS_SPEECH_PACKAGES,
  MANAGED_SPEECH_RESOURCES,
  detectEarshot,
  detectExtras,
  extrasPython,
  findInstalledFfmpeg,
  findPythons,
  installManagedSpeech,
  pickPython,
  resetExtrasCache,
  resetFfmpegCache,
  resolveFfmpeg,
  resourceStatus,
  type PythonInstall,
} from "@layerstage/engine";
import { SETUP_ITEMS, type SetupInstallResult, type SetupItem, type SetupItemId, type SetupProgress } from "../shared/setup.ts";

type Check = Pick<SetupItem, "installed" | "detail" | "installable"> & { blocked?: string };

/** What the Setup Center reads from the rest of the app (agents, MCP servers, sound folders). */
export interface SetupDeps {
  /** The agents on this computer and what LayerStage found for each (Settings → Connect agents). */
  agents?: () => Promise<{ id: string; available: boolean; detail: string; checks: { label: string; ok: boolean; fix?: string }[] }[]>;
  /** One line per MCP server the agents can use: LayerStage's own list plus, when allowed, the servers set up in Codex and Claude Code. */
  voiceServers?: () => Promise<string[]>;
  sounds?: {
    load(): Promise<{ folders: string[]; avoid: string[] }>;
    /** Saves and applies the folders for agents started from now on. */
    save(prefs: { folders: string[]; avoid: string[] }): Promise<void>;
    /** Shows a folder picker. Undefined when the person cancels. */
    pick(): Promise<string | undefined>;
  };
}

/** A command's output, line by line, and how it ended. */
export type StreamRunner = (cmd: string, args: string[], onLine: (line: string) => void, options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv }) => Promise<{ code: number | null; tail: string }>;

const WINGET_FLAGS = ["--exact", "--source", "winget", "--accept-source-agreements", "--accept-package-agreements", "--disable-interactivity"];
export const WINGET_FFMPEG = ["install", "--id", "Gyan.FFmpeg.Essentials", ...WINGET_FLAGS];
export const WINGET_PYTHON = ["install", "--id", "Python.Python.3.12", "--scope", "user", ...WINGET_FLAGS];

/** One readable line from an installer's output: no progress-bar blocks, spinners or control characters. */
export function cleanLine(raw: string): string {
  const line = raw
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/[\u2580-\u259f\u2500-\u257f]+/g, " ")
    .replace(/[^\S\n]+/g, " ")
    .trim();
  return /^[-\\|/]$/.test(line) ? "" : line;
}

const UNITS: Record<string, number> = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 };

/** The percent in a winget line ("45.0 MB / 109 MB" or "40%"), if any. */
export function progressPercent(line: string): number | undefined {
  const sizes = /([\d.]+)\s*(B|KB|MB|GB)\s*\/\s*([\d.]+)\s*(B|KB|MB|GB)/i.exec(line);
  if (sizes) {
    const done = Number(sizes[1]) * UNITS[sizes[2]!.toLowerCase()]!;
    const total = Number(sizes[3]) * UNITS[sizes[4]!.toLowerCase()]!;
    if (total > 0) return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
  }
  const pct = /(\d{1,3})\s*%/.exec(line);
  return pct ? Math.min(100, Number(pct[1])) : undefined;
}

export const streamRun: StreamRunner = (cmd, args, onLine, options = {}) =>
  new Promise((resolve) => {
    const tail: string[] = [];
    let settled = false;
    const done = (code: number | null, extra?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (extra) tail.push(extra);
      resolve({ code, tail: tail.slice(-12).join("\n") });
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, args, { windowsHide: true, env: options.env ?? process.env });
    } catch (error) {
      resolve({ code: -1, tail: (error as Error).message });
      return;
    }
    const timer = setTimeout(() => {
      child.kill();
      done(-1, "Stopped: the installer took longer than 30 minutes.");
    }, options.timeoutMs ?? 30 * 60_000);
    const take = (chunk: Buffer) => {
      for (const raw of chunk.toString("utf8").split(/[\r\n]+/)) {
        const line = cleanLine(raw);
        if (!line) continue;
        tail.push(line);
        if (tail.length > 40) tail.shift();
        onLine(line);
      }
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    child.on("error", (error) => done(-1, error.message));
    child.on("close", (code) => done(code));
  });

export class SetupService {
  private running: SetupItemId | undefined;
  private pythons: { at: number; list: Promise<PythonInstall[]> } | undefined;
  private winget: Promise<boolean> | undefined;

  constructor(
    private readonly userData: string,
    private readonly send: (progress: SetupProgress) => void,
    private readonly run: StreamRunner = streamRun,
    private readonly platform: NodeJS.Platform = process.platform,
    private readonly deps: SetupDeps = {},
  ) {}

  private get file(): string {
    return path.join(this.userData, "setup.json");
  }

  /** At start: use the FFmpeg installed from this page before, unless LAYERSTAGE_FFMPEG already names one. */
  async restore(): Promise<void> {
    if (process.env.LAYERSTAGE_FFMPEG) return;
    try {
      const saved = JSON.parse(await readFile(this.file, "utf8")) as { ffmpeg?: unknown };
      if (typeof saved.ffmpeg === "string" && path.isAbsolute(saved.ffmpeg) && existsSync(saved.ffmpeg)) process.env.LAYERSTAGE_FFMPEG = saved.ffmpeg;
    } catch {
      // Nothing saved yet.
    }
  }

  private async adoptFfmpeg(file: string): Promise<void> {
    process.env.LAYERSTAGE_FFMPEG = file;
    resetFfmpegCache();
    await mkdir(this.userData, { recursive: true });
    await writeFile(this.file, JSON.stringify({ ffmpeg: file }, null, 2));
  }

  private hasWinget(): Promise<boolean> {
    if (this.platform !== "win32") return Promise.resolve(false);
    this.winget ??= this.run("winget", ["--version"], () => undefined, { timeoutMs: 20_000 }).then((r) => r.code === 0);
    return this.winget;
  }

  private findPythons(fresh = false): Promise<PythonInstall[]> {
    if (fresh || !this.pythons || Date.now() - this.pythons.at > 30_000) this.pythons = { at: Date.now(), list: findPythons().catch(() => []) };
    return this.pythons.list;
  }

  private manualHint(id: "ffmpeg" | "python"): string {
    if (this.platform === "darwin") return id === "ffmpeg" ? "Install it with Homebrew (brew install ffmpeg), then press Check again." : "Install Python 3.12 from python.org or Homebrew, then press Check again.";
    if (this.platform !== "win32") return id === "ffmpeg" ? "Install it with your package manager (for example sudo apt install ffmpeg), then press Check again." : "Install Python 3.12 with your package manager, then press Check again.";
    return "winget is not on this computer, so use the download page, then press Check again.";
  }

  private async checkFfmpeg(): Promise<Check> {
    resetFfmpegCache();
    let info = await resolveFfmpeg().catch(() => undefined);
    if (!info) {
      for (const file of await findInstalledFfmpeg(process.env, this.platform)) {
        if (!(await resolveFfmpeg(file).catch(() => undefined))) continue;
        await this.adoptFfmpeg(file);
        info = await resolveFfmpeg().catch(() => undefined);
        if (info) break;
      }
    }
    const winget = await this.hasWinget();
    const blocked = winget ? {} : { blocked: this.manualHint("ffmpeg") };
    if (!info) return { installed: false, detail: "Not found. Videos cannot be exported until FFmpeg is installed.", installable: winget, ...blocked };
    const where = info.source === "PATH" ? "found on PATH" : info.path;
    const h264 = info.encoders.includes("libx264") || info.encoders.includes("libopenh264");
    if (!h264) return { installed: false, detail: `FFmpeg ${info.version} is here (${where}) but it cannot make MP4 files (no H.264 encoder). Install the essentials build.`, installable: winget, ...blocked };
    return { installed: true, detail: `FFmpeg ${info.version}, ${info.license} (${where}).`, installable: false };
  }

  private async checkPython(): Promise<Check> {
    const found = await this.findPythons(true);
    const best = pickPython(found);
    const winget = await this.hasWinget();
    if (best) return { installed: true, detail: `Python ${best.version} (${best.path}).`, installable: false };
    const other = found[0];
    return {
      installed: false,
      detail: other ? `Python ${other.version} is here, but the tools below need Python 3.10 to 3.13. Installing Python 3.12 next to it is safe.` : "Not found.",
      installable: winget,
      ...(winget ? {} : { blocked: this.manualHint("python") }),
    };
  }

  private async checkWhisper(): Promise<Check> {
    const status = await resourceStatus();
    if (status.available) return { installed: true, detail: "whisper.cpp with the tiny.en model, checked.", installable: false };
    if (!status.supported) return { installed: false, detail: status.reason ?? "Not available here.", installable: false, blocked: "One-press install is for Windows (64-bit) for now." };
    return { installed: false, detail: "Not installed.", installable: true };
  }

  /** Whether the extras folder can be made or used: LayerStage's Python, or a suitable Python to make it with. */
  private async pythonReady(): Promise<string | undefined> {
    if (extrasPython()) return undefined;
    return pickPython(await this.findPythons()) ? undefined : "Install Python first (above).";
  }

  private async checkSpeech(): Promise<Check> {
    resetExtrasCache();
    const extras = await detectExtras();
    const blocked = await this.pythonReady();
    if (extras.speech_to_text) return { installed: true, detail: `faster-whisper in LayerStage's Python ${extras.version ?? ""} (${EXTRAS_DIR}).`.replace(/\s+\(/, " ("), installable: false };
    const note = extras.blocked?.faster_whisper;
    const detail = note ? `Installed, but Windows stopped it from loading (${note.slice(0, 160)}). Smart App Control can do this; installing again may help.` : extras.python ? "Not installed in LayerStage's Python yet." : "Not installed.";
    return { installed: false, detail, installable: !blocked, ...(blocked ? { blocked } : {}) };
  }

  private async checkEarshot(): Promise<Check> {
    const status = await detectEarshot();
    const blocked = await this.pythonReady();
    if (status.available) return { installed: true, detail: `Earshot ${status.version ?? ""}${status.python_version ? ` in Python ${status.python_version}` : ""}.`.replace(" .", "."), installable: false };
    return { installed: false, detail: status.reason ?? "Not installed.", installable: !blocked, ...(blocked ? { blocked } : {}) };
  }

  private async checkAgent(id: "codex" | "claude"): Promise<Check> {
    const agents = this.deps.agents ? await this.deps.agents() : [];
    const agent = agents.find((a) => a.id === id);
    const name = id === "codex" ? "Codex" : "Claude Code";
    if (!agent) return { installed: false, detail: "Not connected.", installable: false };
    const failed = agent.checks.filter((c) => !c.ok);
    if (agent.available && !failed.length) return { installed: true, detail: `Found (${agent.detail}). Sign-in is checked when you press Test in Settings → Connect agents.`, installable: false };
    const what = failed.map((c) => (c.fix ? `${c.label}: ${c.fix}` : c.label)).join(". ");
    return { installed: false, detail: `Not connected. ${what || `Install ${name} and sign in once in a terminal.`}`, installable: false };
  }

  private async checkVoice(): Promise<Check> {
    const servers = this.deps.voiceServers ? await this.deps.voiceServers() : [];
    const eleven = servers.find((s) => /eleven\s*labs|elevenlabs/i.test(s));
    if (eleven) return { installed: true, detail: `Connected: ${eleven.replace(/\s+/g, " ").trim()}.`, installable: false };
    return { installed: false, detail: "Not connected. Narration is optional: AI Studio can use your own recording, or make a video without a voice.", installable: false };
  }

  private async checkSounds(): Promise<Check> {
    if (!this.deps.sounds) return { installed: false, detail: "Not available here.", installable: false };
    const { folders } = await this.deps.sounds.load();
    if (folders.length) return { installed: true, detail: `${folders.length === 1 ? "1 folder" : `${folders.length} folders`}: ${folders.join("; ")}.`, installable: true };
    return { installed: false, detail: "Not set. Agents use LayerStage's bundled sounds.", installable: true };
  }

  /** Checks one item. Looks only. */
  async check(id: SetupItemId): Promise<SetupItem> {
    const info = SETUP_ITEMS.find((i) => i.id === id);
    if (!info) throw new Error("Unknown item");
    let result: Check;
    try {
      result =
        id === "ffmpeg" ? await this.checkFfmpeg()
        : id === "python" ? await this.checkPython()
        : id === "whisper" ? await this.checkWhisper()
        : id === "speech" ? await this.checkSpeech()
        : id === "codex" || id === "claude" ? await this.checkAgent(id)
        : id === "elevenlabs" ? await this.checkVoice()
        : id === "sounds" ? await this.checkSounds()
        : await this.checkEarshot();
    } catch (error) {
      result = { installed: false, detail: `Could not check: ${(error as Error).message}`, installable: false };
    }
    return { ...info, ...result };
  }

  /** Installs one item. Only called when the person presses its Install button. */
  async install(id: SetupItemId): Promise<SetupInstallResult> {
    if (this.running) return { ok: false, error: `Wait until ${SETUP_ITEMS.find((i) => i.id === this.running)?.name ?? "the other install"} finishes.` };
    this.running = id;
    const say = (line: string, percent?: number) => this.send({ id, line, ...(percent !== undefined ? { percent } : {}) });
    try {
      const tail = await this.installOne(id, say);
      const item = await this.check(id);
      if (item.installed) return { ok: true, item };
      return { ok: false, item, error: `The install ended but ${item.name} is still missing. ${tail ? `Last lines: ${tail.split("\n").slice(-3).join(" ")}` : ""}`.trim() };
    } catch (error) {
      const item = await this.check(id).catch(() => undefined);
      return { ok: false, error: (error as Error).message, ...(item ? { item } : {}) };
    } finally {
      this.running = undefined;
    }
  }

  private async installOne(id: SetupItemId, say: (line: string, percent?: number) => void): Promise<string> {
    if (id === "codex" || id === "claude") throw new Error("Connect it in Settings → Connect agents: install it, sign in once in a terminal, then press Test.");
    if (id === "elevenlabs") throw new Error("Connect ElevenLabs in Codex or Claude Code with your own sign-in, or add it under Settings → MCP servers.");
    if (id === "sounds") {
      if (!this.deps.sounds) throw new Error("Choosing a folder needs the desktop app.");
      const folder = await this.deps.sounds.pick();
      if (!folder) throw new Error("No folder was chosen.");
      const prefs = await this.deps.sounds.load();
      if (!prefs.folders.some((f) => f.toLowerCase() === folder.toLowerCase())) await this.deps.sounds.save({ ...prefs, folders: [...prefs.folders, folder] });
      return "";
    }
    if (id === "ffmpeg" || id === "python") {
      if (!(await this.hasWinget())) throw new Error(this.manualHint(id));
      say(id === "ffmpeg" ? "Downloading FFmpeg with winget…" : "Downloading Python 3.12 with winget…");
      const r = await this.run("winget", id === "ffmpeg" ? WINGET_FFMPEG : WINGET_PYTHON, (line) => say(line, progressPercent(line)));
      if (id === "ffmpeg") resetFfmpegCache();
      else this.pythons = undefined;
      return r.tail;
    }
    if (id === "whisper") {
      const seen = new Map<string, number>();
      const total = MANAGED_SPEECH_RESOURCES.reduce((sum, r) => sum + r.bytes, 0);
      say("Downloading Whisper…", 0);
      await installManagedSpeech({
        confirmed_download: true,
        onProgress: (p) => {
          seen.set(p.resource, p.downloaded);
          const done = [...seen.values()].reduce((a, b) => a + b, 0);
          say(`Downloading ${p.resource}`, Math.min(100, Math.round((done / total) * 100)));
        },
      });
      return "";
    }
    const python = await this.extrasPythonOrCreate(say);
    const packages = id === "speech" ? [...EXTRAS_SPEECH_PACKAGES] : [EARSHOT_PIP_SPEC];
    say(id === "speech" ? "Installing faster-whisper…" : "Installing Earshot…");
    const env = { ...process.env, PIP_NO_INPUT: "1", PIP_DISABLE_PIP_VERSION_CHECK: "1", PYTHONIOENCODING: "utf-8" };
    const r = await this.run(python, ["-m", "pip", "install", "--progress-bar", "off", ...packages], (line) => say(line), { env });
    resetExtrasCache();
    if (r.code !== 0) throw new Error(`pip could not install it: ${r.tail.split("\n").slice(-3).join(" ")}`);
    return r.tail;
  }

  /** LayerStage's Python folder (EXTRAS_DIR), made from the best Python here when it is missing. */
  private async extrasPythonOrCreate(say: (line: string) => void): Promise<string> {
    const existing = extrasPython();
    if (existing) return existing;
    const base = pickPython(await this.findPythons(true));
    if (!base) throw new Error("Install Python first (the Python row above), then press Install again.");
    say(`Making LayerStage's Python folder with Python ${base.version}…`);
    await mkdir(path.dirname(EXTRAS_DIR), { recursive: true });
    const r = await this.run(base.path, [...base.pre, "-m", "venv", EXTRAS_DIR], (line) => say(line), { timeoutMs: 5 * 60_000 });
    const made = extrasPython();
    if (r.code !== 0 || !made) throw new Error(`Could not make LayerStage's Python folder: ${r.tail.split("\n").slice(-2).join(" ") || "no output"}`);
    return made;
  }
}
