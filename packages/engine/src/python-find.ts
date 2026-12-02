/**
 * Finds the Python installs on this computer, for the optional extras
 * (python-extras.ts) and Earshot (earshot.ts). Looks only: it runs each
 * candidate with a one-line version script and never installs anything.
 *
 * On Windows it skips the Microsoft Store placeholders in WindowsApps (they
 * open the Store instead of running) and also looks where PATH may not reach:
 * python.org installs (%LOCALAPPDATA%\Programs\Python\Python3xx, Program
 * Files\Python3xx) and the Python install manager's runtimes
 * (%LOCALAPPDATA%\Python\pythoncore-3.xx-64).
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

export interface PythonInstall {
  /** The program to run. */
  path: string;
  /** For example "3.12.10". */
  version: string;
  /** Arguments before the script: ["-3"] for the py launcher, else none. */
  pre: string[];
}

export type PythonRunner = (cmd: string, args: string[], options?: { timeoutMs?: number }) => Promise<{ ok: boolean; out: string }>;

export interface PythonFindOptions {
  run?: PythonRunner;
  /** Every path of a program on PATH. */
  find?: (name: string) => Promise<string[]>;
  platform?: NodeJS.Platform;
  /** Python programs to try besides PATH (default on Windows: windowsPythonPaths()). */
  extraPythons?: string[];
}

/**
 * The versions the extras support: faster-whisper, CTranslate2, numba and
 * scipy publish ready-made Windows packages for Python 3.10 to 3.13. A newer
 * Python often has none yet, so pip would try to compile them and fail.
 */
export const EXTRAS_PYTHON = { min: [3, 10], max: [3, 13], recommended: "3.12" } as const;

const STORE_STUB = /[\\/]WindowsApps[\\/]/i;
const VERSION_SCRIPT = "import sys; print('%d.%d.%d' % sys.version_info[:3])";

const defaultRun: PythonRunner = (cmd, args, options = {}) =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout: options.timeoutMs ?? 15_000, windowsHide: true }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}${stderr}`.trim() }));
  });

/** The version a Python printed for VERSION_SCRIPT, or undefined for the Store placeholder's message and other output. */
export function parsePythonVersion(out: string): string | undefined {
  if (/Python was not found/i.test(out)) return undefined;
  const m = /(?:^|\s)(\d+)\.(\d+)\.(\d+)\s*$/.exec(out.trim());
  return m ? `${m[1]}.${m[2]}.${m[3]}` : undefined;
}

function minorOf(version: string): [number, number] {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  return [major, minor];
}

/** True for a Python the extras can use (3.10 to 3.13). */
export function suitsExtras(version: string): boolean {
  const [major, minor] = minorOf(version);
  return major === 3 && minor >= EXTRAS_PYTHON.min[1] && minor <= EXTRAS_PYTHON.max[1];
}

/** The best Python for the extras: 3.12 first, then 3.11, 3.13 and 3.10. Undefined when none suits. */
export function pickPython(found: PythonInstall[]): PythonInstall | undefined {
  const order = [12, 11, 13, 10];
  const suitable = found.filter((p) => suitsExtras(p.version));
  return suitable.sort((a, b) => order.indexOf(minorOf(a.version)[1]) - order.indexOf(minorOf(b.version)[1]))[0];
}

/** Python programs in the usual Windows install folders, newest first. */
export async function windowsPythonPaths(env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  const found: string[] = [];
  const scan = async (base: string, pattern: RegExp) => {
    const dirs = (await readdir(base).catch(() => [] as string[])).filter((d) => pattern.test(d));
    const minor = (d: string) => Number(/3\.?(\d+)/.exec(d)?.[1] ?? 0);
    for (const d of dirs.sort((a, b) => minor(b) - minor(a))) {
      const exe = path.join(base, d, "python.exe");
      if (existsSync(exe)) found.push(exe);
    }
  };
  if (env.LOCALAPPDATA) {
    await scan(path.join(env.LOCALAPPDATA, "Programs", "Python"), /^Python3\d+$/i);
    await scan(path.join(env.LOCALAPPDATA, "Python"), /^pythoncore-3\.\d+(?:-(?:64|32|arm64))?$/i);
  }
  for (const root of [env.ProgramFiles, env["ProgramFiles(x86)"]]) if (root) await scan(root, /^Python3\d+$/i);
  return found;
}

/** Every Python 3 this computer can run, in the order found (PATH first). */
export async function findPythons(options: PythonFindOptions = {}): Promise<PythonInstall[]> {
  const run = options.run ?? defaultRun;
  const win = (options.platform ?? process.platform) === "win32";
  const find =
    options.find ??
    (async (name: string) => {
      const r = await run(win ? "where.exe" : "which", win ? [name] : ["-a", name]);
      return r.ok ? r.out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    });
  const candidates: { cmd: string; pre: string[] }[] = [];
  const seen = new Set<string>();
  const add = (cmd: string, pre: string[] = []) => {
    if (STORE_STUB.test(cmd)) return;
    const key = `${cmd.toLowerCase()} ${pre.join(" ")}`;
    if (!seen.has(key)) (seen.add(key), candidates.push({ cmd, pre }));
  };
  for (const name of win ? ["python", "py", "python3"] : ["python3", "python"]) for (const p of await find(name)) add(p, name === "py" ? ["-3"] : []);
  for (const p of options.extraPythons ?? (win ? await windowsPythonPaths() : [])) add(p);

  const found: PythonInstall[] = [];
  for (const c of candidates) {
    const r = await run(c.cmd, [...c.pre, "-c", VERSION_SCRIPT]);
    const version = r.ok ? parsePythonVersion(r.out) : undefined;
    if (version && version.startsWith("3.")) found.push({ path: c.cmd, version, pre: c.pre });
  }
  return found;
}
