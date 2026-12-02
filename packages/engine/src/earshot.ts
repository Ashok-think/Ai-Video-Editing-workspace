/**
 * Earshot (https://github.com/Leonxlnx/earshot): an optional sound-effect
 * generator in Python. It renders sounds from code on the CPU, without an
 * audio model, from a request in words ("a soft success sound") or a design
 * id, and it reports where each sound peaks. Its code is MIT licensed, and
 * every sound it renders belongs to whoever rendered it.
 *
 * LayerStage never installs it. detectEarshot only looks: Python 3.10 or newer
 * on PATH (not the Microsoft Store placeholder in WindowsApps, which opens the
 * Store instead of running), with the earshot package importable, or an
 * earshot command on PATH (uv and pipx keep their own Python).
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
// Source path until @layerstage/edits exports sound-design.ts from its index.
import type { SoundAsset } from "@layerstage/edits";
import { classifySound, measureSound, sha256File, soundWords } from "./sound-library.ts";
import { extrasPython } from "./python-extras.ts";

export const EARSHOT_REPO = "https://github.com/Leonxlnx/earshot";
export const EARSHOT_INSTALL_HINT =
  'Earshot is optional. It needs Python 3.10 or newer, then: pip install "earshot @ git+https://github.com/Leonxlnx/earshot" (from GitHub: the package named earshot on PyPI is a different project). The base install brings numpy, scipy, soundfile, soxr and numba, about 350 MB, and downloads no model. LayerStage does not install it; ask the person first.';
export const EARSHOT_LICENSE = "Rendered by Earshot: free for any use, commercial too, no credit needed (Earshot is MIT licensed; its learned sounds come from CC0 and public-domain recordings).";

export interface EarshotStatus {
  available: boolean;
  /** The Python that has earshot (or the best one found, when earshot is missing). */
  python?: string;
  python_version?: string;
  /** Earshot's version. */
  version?: string;
  /** How to run it: [python, "-m", "earshot"], ["py", "-3", "-m", "earshot"] or [earshot]. */
  command?: string[];
  reason?: string;
  install_hint: string;
}

export type EarshotRunner = (cmd: string, args: string[], options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv }) => Promise<{ ok: boolean; out: string }>;

const defaultRun: EarshotRunner = (cmd, args, options = {}) =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout: options.timeoutMs ?? 15_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024, ...(options.env ? { env: options.env } : {}) }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}${stderr}`.trim() }));
  });

export interface EarshotDetectOptions {
  run?: EarshotRunner;
  /** Every path of a program on PATH. */
  find?: (name: string) => Promise<string[]>;
  platform?: NodeJS.Platform;
  /** Extra Python executables to try (default on Windows: the per-user installs in %LOCALAPPDATA%\Programs\Python). */
  extraPythons?: string[];
}

const STORE_STUB = /[\\/]WindowsApps[\\/]/i;
const VERSION_SCRIPT = "import sys; print('%d.%d.%d' % sys.version_info[:3])";
// earshot.make only exists in Leonxlnx's earshot, not in the PyPI project of the same name.
const PROBE_SCRIPT = "import importlib.metadata as m\nimport earshot, earshot.make\ntry:\n  v = earshot.__version__\nexcept AttributeError:\n  v = m.version('earshot')\nprint('earshot', v)";

async function windowsPythons(): Promise<string[]> {
  const base = path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Python");
  if (!process.env.LOCALAPPDATA || !existsSync(base)) return [];
  const dirs = (await readdir(base).catch(() => [] as string[])).filter((d) => /^Python3\d+/i.test(d)).sort().reverse();
  return dirs.map((d) => path.join(base, d, "python.exe")).filter((p) => existsSync(p));
}

/** Whether Earshot can run here. Looks only; never installs anything. */
export async function detectEarshot(options: EarshotDetectOptions = {}): Promise<EarshotStatus> {
  const run = options.run ?? defaultRun;
  const platform = options.platform ?? process.platform;
  const win = platform === "win32";
  const find =
    options.find ??
    (async (name: string) => {
      const r = await run(win ? "where.exe" : "which", win ? [name] : ["-a", name]);
      return r.ok ? r.out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    });
  const status = (s: Omit<EarshotStatus, "install_hint">): EarshotStatus => ({ ...s, install_hint: EARSHOT_INSTALL_HINT });

  let stub = false;
  const candidates: { cmd: string; pre: string[] }[] = [];
  const seen = new Set<string>();
  const add = (cmd: string, pre: string[] = []) => {
    if (STORE_STUB.test(cmd)) {
      stub = true;
      return;
    }
    const key = `${cmd.toLowerCase()} ${pre.join(" ")}`;
    if (!seen.has(key)) (seen.add(key), candidates.push({ cmd, pre }));
  };
  // LayerStage's own extras environment first (see python-extras.ts), unless a test supplies the search.
  const extras = options.find || options.extraPythons ? undefined : extrasPython();
  if (extras) add(extras);
  for (const name of win ? ["python", "py", "python3"] : ["python3", "python"]) for (const p of await find(name)) add(p, name === "py" ? ["-3"] : []);
  for (const p of options.extraPythons ?? (win ? await windowsPythons() : [])) add(p);

  let best: { python: string; python_version: string } | undefined;
  let tooOld: string | undefined;
  for (const c of candidates) {
    const v = await run(c.cmd, [...c.pre, "-c", VERSION_SCRIPT]);
    if (!v.ok || /Python was not found/i.test(v.out)) continue;
    const version = /(\d+)\.(\d+)\.(\d+)\s*$/.exec(v.out);
    if (!version) continue;
    const python_version = `${version[1]}.${version[2]}.${version[3]}`;
    if (Number(version[1]) < 3 || (Number(version[1]) === 3 && Number(version[2]) < 10)) {
      tooOld ??= `${c.cmd} is Python ${python_version}`;
      continue;
    }
    best ??= { python: c.cmd, python_version };
    const e = await run(c.cmd, [...c.pre, "-c", PROBE_SCRIPT], { timeoutMs: 30_000 });
    const found = /^earshot (\S+)\s*$/m.exec(e.out);
    if (e.ok && found) return status({ available: true, python: c.cmd, python_version, version: found[1]!, command: [c.cmd, ...c.pre, "-m", "earshot"] });
  }
  // An earshot command with its own Python (uv tool install, pipx).
  for (const cli of await find("earshot")) {
    if (STORE_STUB.test(cli)) continue;
    const r = await run(cli, ["--version"], { timeoutMs: 30_000 });
    const d = r.ok ? r : await run(cli, ["doctor"], { timeoutMs: 30_000 });
    if (d.ok) return status({ available: true, version: /(\d+\.\d+\.\d+\S*)/.exec(d.out)?.[1] ?? "unknown", command: [cli] });
  }
  if (best) return status({ available: false, ...best, reason: `Earshot is not installed in Python ${best.python_version} (${best.python}).` });
  if (tooOld) return status({ available: false, reason: `Earshot needs Python 3.10 or newer; ${tooOld}.` });
  return status({ available: false, reason: `Python was not found on PATH${stub ? " (only the Microsoft Store placeholder in WindowsApps, which does not run Python)" : ""}.` });
}

export class EarshotUnavailableError extends Error {
  override name = "EarshotUnavailableError";
}

/**
 * What to render. make: a request in words, or a design by id (--sound);
 * sfx: a sound from Earshot's film sound bank by id, with its length and the
 * time of its loudest moment (apex), for a whoosh aimed at a cut.
 */
export type EarshotDesign =
  | { kind?: "make"; request: string; sound?: string; seconds?: number; lufs?: number; loop?: boolean }
  | { kind: "sfx"; id: string; seconds?: number; apex?: number };

export interface EarshotRenderResult {
  file: string;
  command: string[];
  output: string;
  /** What Earshot printed about the file: design id, length, where it peaks, loudness. */
  reported: { design?: string; seconds?: number; peak_at?: number; lufs?: number };
  /** The rendered file measured like any library sound. */
  asset: SoundAsset;
}

/** Earshot's first line for a file: "out.wav: whoosh/sweep (0.80 s, peak at 0.32 s, -15 LUFS, clean)". */
export function parseEarshotLine(out: string): EarshotRenderResult["reported"] {
  const line = out.split(/\r?\n/).find((l) => /\(\s*[\d.]+ s/.test(l)) ?? "";
  const num = (re: RegExp) => {
    const m = re.exec(line);
    return m ? Number(m[1]) : undefined;
  };
  const design = /:\s+([\w-]+\/[\w-]+)\s+\(/.exec(line)?.[1];
  const r: EarshotRenderResult["reported"] = {};
  if (design) r.design = design;
  const seconds = num(/\(\s*([\d.]+) s/);
  const peak = num(/peak at ([\d.]+) s/);
  const lufs = num(/(-?[\d.]+) LUFS/);
  if (seconds !== undefined) r.seconds = seconds;
  if (peak !== undefined) r.peak_at = peak;
  if (lufs !== undefined) r.lufs = lufs;
  return r;
}

/** Renders one sound with Earshot's command line. Throws, with the install hint, when Earshot is not available. */
export async function earshotRender(design: EarshotDesign, outFile: string, opts: { status?: EarshotStatus; run?: EarshotRunner; timeoutMs?: number; threads?: number; ffmpegPath?: string } = {}): Promise<EarshotRenderResult> {
  const status = opts.status ?? (await detectEarshot(opts.run ? { run: opts.run } : {}));
  if (!status.available || !status.command?.length) {
    throw new EarshotUnavailableError(`Earshot is not available: ${status.reason ?? "not found"} ${status.install_hint} Installing it needs the person's permission (Python plus about 350 MB of dependencies).`);
  }
  const file = path.resolve(outFile);
  const args =
    design.kind === "sfx"
      ? ["sfx", "render", design.id, "-o", file, ...(design.seconds !== undefined ? ["--dur", String(design.seconds)] : []), ...(design.apex !== undefined ? ["--apex", String(design.apex)] : [])]
      : ["make", design.request, "-o", file, ...(design.sound ? ["--sound", design.sound] : []), ...(design.seconds !== undefined ? ["--dur", String(design.seconds)] : []), ...(design.lufs !== undefined ? ["--lufs", String(design.lufs)] : []), ...(design.loop === false ? ["--no-loop"] : [])];
  const [cmd, ...pre] = status.command;
  const run = opts.run ?? defaultRun;
  // Never let it download (the listening models are not needed to make sounds).
  const env = { ...process.env, EARSHOT_OFFLINE: "1", HF_HUB_OFFLINE: "1", EARSHOT_THREADS: String(opts.threads ?? 3) };
  const r = await run(cmd!, [...pre, ...args], { timeoutMs: opts.timeoutMs ?? 180_000, env });
  if (!r.ok || !existsSync(file)) throw new Error(`Earshot could not render ${path.basename(file)}: ${r.out.split(/\r?\n/).slice(-3).join(" ").slice(0, 600) || "no output"}`);
  const reported = parseEarshotLine(r.out);
  const m = await measureSound(file, opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {});
  const words = design.kind === "sfx" ? design.id.replace(/[/_]/g, " ") : `${design.sound?.replace(/[/_]/g, " ") ?? ""} ${design.request}`;
  const category = classifySound(soundWords(words) || path.basename(file), m);
  const asset: SoundAsset = {
    id: path.basename(file, path.extname(file)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "earshot",
    file,
    label: design.kind === "sfx" ? design.id : design.request,
    category,
    seconds: m.seconds,
    impact: category === "riser" && m.shape !== "riser" ? m.late_peak : m.impact,
    peak_db: m.peak_db,
    loudness_db: m.loudness_db,
    attack_ms: Math.round(m.attack_ms),
    source: "earshot",
    provenance: { origin: `Earshot ${status.version ?? ""} ${reported.design ?? (design.kind === "sfx" ? design.id : design.request)}`.replace(/\s+/g, " ").trim(), license: EARSHOT_LICENSE, sha256: await sha256File(file), ...(reported.peak_at !== undefined ? { note: `Earshot reports its peak at ${reported.peak_at} s; measured impact ${m.impact} s` } : {}) },
    usable: true,
  };
  return { file, command: [cmd!, ...pre, ...args], output: r.out.slice(0, 4000), reported, asset };
}
