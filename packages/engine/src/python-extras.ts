/**
 * LayerStage's optional Python extras: speech-to-text with word timestamps measured from the audio
 * (faster-whisper, MIT), local narration with the synthesizer's word times (Kokoro-82M, Apache-2.0),
 * and Earshot sound design (MIT, see earshot.ts).
 *
 * They are never required. LayerStage installs them only when the person presses Install in
 * Settings → Better results (agents never do). They live in one virtual environment,
 * by default %LOCALAPPDATA%\LayerStage\extras (Windows) or ~/.local/share/layerstage/extras, or the
 * Python named by LAYERSTAGE_PYTHON. Models download once into that folder (HF_HOME).
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SpeechTimeline } from "@layerstage/core";
import { importSpeechJson } from "./speech.ts";

export const EXTRAS_DIR: string =
  process.platform === "win32"
    ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "LayerStage", "extras")
    : path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share"), "layerstage", "extras");

function extrasScript(): string {
  const local = fileURLToPath(new URL("../python/layerstage_extras.py", import.meta.url));
  for (let dir = path.dirname(fileURLToPath(import.meta.url)); ; dir = path.dirname(dir)) {
    for (const candidate of [
      path.join(dir, "python", "layerstage_extras.py"),
      path.join(dir, "packages", "engine", "python", "layerstage_extras.py"),
    ]) {
      if (existsSync(candidate)) return candidate;
    }
    if (path.dirname(dir) === dir) return local;
  }
}

const SCRIPT = extrasScript();

/** The speech-to-text packages Settings → Better results installs into EXTRAS_DIR. */
export const EXTRAS_SPEECH_PACKAGES = ["faster-whisper", "soundfile"] as const;

/** How a person installs the extras (shown when they are missing). */
export const EXTRAS_INSTALL_GUIDE =
  process.platform === "win32"
    ? `Optional, for better results. The person can install it in LayerStage: Settings → Better results (Python 3.12, then Better speech-to-text: about 350 MB, plus a 145 MB speech model on first use). By hand in PowerShell: py -V:3.12 -m venv "${EXTRAS_DIR}"; & "${path.join(EXTRAS_DIR, "Scripts", "python.exe")}" -m pip install ${EXTRAS_SPEECH_PACKAGES.join(" ")}. Then press Check again on that page.`
    : `Optional, for better results. The person can install it in LayerStage: Settings → Better results. By hand, with Python 3.10 to 3.13: python3 -m venv "${EXTRAS_DIR}" && "${path.join(EXTRAS_DIR, "bin", "python")}" -m pip install ${EXTRAS_SPEECH_PACKAGES.join(" ")}.`;

/** The extras Python, when one is installed. */
export function extrasPython(): string | undefined {
  const named = process.env.LAYERSTAGE_PYTHON?.trim();
  if (named && existsSync(named)) return named;
  const venv = process.platform === "win32" ? path.join(EXTRAS_DIR, "Scripts", "python.exe") : path.join(EXTRAS_DIR, "bin", "python");
  return existsSync(venv) ? venv : undefined;
}

export interface ExtrasStatus {
  python?: string;
  version?: string;
  speech_to_text: boolean;
  local_voice: boolean;
  earshot: boolean;
  guide: string;
  /** Extras that are installed but failed to load, with the error (on Windows, Smart App Control can block a DLL). */
  blocked?: Record<string, string>;
}

function runPython(args: string[], timeoutMs: number): Promise<string> {
  const python = extrasPython();
  if (!python) return Promise.reject(new Error(`LayerStage's Python extras are not installed. ${EXTRAS_INSTALL_GUIDE}`));
  const env = { ...process.env, HF_HOME: process.env.HF_HOME ?? path.join(EXTRAS_DIR, "models"), PYTHONIOENCODING: "utf-8", HF_HUB_DISABLE_TELEMETRY: "1" };
  return new Promise((resolve, reject) => {
    execFile(python, [SCRIPT, ...args], { timeout: timeoutMs, windowsHide: true, env, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${args[0]} failed: ${(stderr || error.message).trim().split(/\r?\n/).slice(-4).join(" ")}`));
      else resolve(stdout.trim().split(/\r?\n/).pop() ?? "");
    });
  });
}

let cached: { at: number; status: ExtrasStatus } | undefined;

/** Forgets the last detectExtras answer (after the person installs or removes an extra). */
export function resetExtrasCache(): void {
  cached = undefined;
}

/** Which extras this computer has. Looks only. */
export async function detectExtras(): Promise<ExtrasStatus> {
  if (cached && Date.now() - cached.at < 120_000) return cached.status;
  const python = extrasPython();
  let status: ExtrasStatus = { speech_to_text: false, local_voice: false, earshot: false, guide: EXTRAS_INSTALL_GUIDE };
  if (python) {
    try {
      const r = JSON.parse(await runPython(["probe"], 120_000)) as { python: string; modules: Record<string, boolean>; notes?: Record<string, string> };
      const m = r.modules;
      status = { python, version: r.python, speech_to_text: !!(m.faster_whisper || m.transformers), local_voice: !!(m.kokoro && m.soundfile), earshot: !!m.earshot, guide: EXTRAS_INSTALL_GUIDE, ...(r.notes && Object.keys(r.notes).length ? { blocked: r.notes } : {}) };
    } catch {
      status = { ...status, python };
    }
  }
  cached = { at: Date.now(), status };
  return status;
}

/**
 * Word timestamps measured from the audio with faster-whisper (base.en by default).
 * `initialPrompt` is text Whisper reads before the audio: one with disfluencies
 * ("Umm, so, uh, I mean...") keeps more um and uh in the text, which cut planning
 * needs. faster-whisper only; the transformers fallback ignores it.
 */
export async function transcribeLocal(file: string, opts: { model?: string; language?: string; audioPath?: string; sha256?: string; timeoutMs?: number; initialPrompt?: string } = {}): Promise<SpeechTimeline> {
  const dir = path.join(EXTRAS_DIR, "work");
  await mkdir(dir, { recursive: true });
  const out = path.join(dir, `transcript-${process.pid}-${Date.now()}.json`);
  const prompt = opts.initialPrompt?.replace(/\s+/g, " ").trim().slice(0, 800);
  await runPython(["transcribe", file, "--out", out, "--model", opts.model ?? "base.en", "--language", opts.language ?? "en", ...(prompt ? ["--initial-prompt", prompt] : [])], opts.timeoutMs ?? 20 * 60_000);
  const raw = JSON.parse(await readFile(out, "utf8")) as { duration: number; language?: string };
  const timeline = importSpeechJson(raw, { path: opts.audioPath ?? file, duration: raw.duration, ...(opts.sha256 ? { sha256: opts.sha256 } : {}) }, { provider: "faster-whisper", ...(raw.language ? { language: raw.language } : {}) });
  return { ...timeline, notes: [...(timeline.notes ?? []), `Transcribed on this computer with faster-whisper ${opts.model ?? "base.en"}${prompt ? " with an initial prompt" : ""}.`] };
}

export interface LocalVoice {
  file: string;
  seconds: number;
  /** Word times reported by the synthesizer, in seconds from the start of the file. */
  words: { text: string; start: number; end: number }[];
  voice: string;
  license: string;
}

/** Narration made on this computer with Kokoro-82M (Apache-2.0 weights; output free to use). */
export async function speakLocal(text: string, outWav: string, opts: { voice?: string; speed?: number; timeoutMs?: number } = {}): Promise<LocalVoice> {
  const voice = opts.voice ?? "af_heart";
  if (!/^[abefhijpz][fm]_[a-z]+$/.test(voice)) throw new Error(`Unknown Kokoro voice "${voice}" (for example af_heart, af_bella, am_michael)`);
  const dir = path.dirname(path.resolve(outWav));
  await mkdir(dir, { recursive: true });
  const textFile = `${outWav}.txt`;
  const wordsFile = `${outWav}.words.json`;
  await writeFile(textFile, text);
  const r = JSON.parse(await runPython(["speak", textFile, "--out", outWav, "--words", wordsFile, "--voice", voice, "--speed", String(opts.speed ?? 1)], opts.timeoutMs ?? 20 * 60_000)) as { seconds: number };
  const words = (JSON.parse(await readFile(wordsFile, "utf8")) as { words: LocalVoice["words"] }).words;
  return { file: outWav, seconds: r.seconds, words, voice, license: "Generated on this computer with Kokoro-82M (Apache-2.0); free to use" };
}
