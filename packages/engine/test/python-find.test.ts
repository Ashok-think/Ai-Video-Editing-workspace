import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { findInstalledFfmpeg } from "../src/ffmpeg.ts";
import { findPythons, parsePythonVersion, pickPython, suitsExtras, windowsPythonPaths, type PythonInstall, type PythonRunner } from "../src/python-find.ts";

const temp: string[] = [];
afterAll(async () => {
  for (const dir of temp) await rm(dir, { recursive: true, force: true });
});
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-python-find-"));
  temp.push(dir);
  return dir;
}
async function touch(file: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "");
}

describe("parsePythonVersion", () => {
  it("reads the version line and rejects the Store placeholder", () => {
    expect(parsePythonVersion("3.12.10")).toBe("3.12.10");
    expect(parsePythonVersion("warning: something\n3.11.9\n")).toBe("3.11.9");
    expect(parsePythonVersion("Python was not found; run without arguments to install from the Microsoft Store")).toBeUndefined();
    expect(parsePythonVersion("")).toBeUndefined();
  });
});

describe("pickPython", () => {
  const py = (version: string, p = `C:/py${version}/python.exe`): PythonInstall => ({ path: p, version, pre: [] });
  it("prefers 3.12, then 3.11, 3.13 and 3.10", () => {
    expect(pickPython([py("3.10.11"), py("3.13.1"), py("3.12.10"), py("3.11.9")])?.version).toBe("3.12.10");
    expect(pickPython([py("3.10.11"), py("3.13.1")])?.version).toBe("3.13.1");
    expect(pickPython([py("3.10.11")])?.version).toBe("3.10.11");
  });
  it("finds none when only versions without ready-made packages are here", () => {
    expect(pickPython([py("3.15.2"), py("3.9.13")])).toBeUndefined();
    expect(suitsExtras("3.14.0")).toBe(false);
    expect(suitsExtras("3.13.5")).toBe(true);
    expect(suitsExtras("2.7.18")).toBe(false);
  });
});

describe("findPythons", () => {
  it("skips the WindowsApps placeholders, runs py with -3 and keeps each program once", async () => {
    const versions: Record<string, string> = {
      "C:\\Users\\a\\AppData\\Local\\Python\\bin\\python.exe": "3.15.2",
      "C:\\Windows\\py.exe": "3.12.10",
      "C:\\Py312\\python.exe": "3.12.10",
    };
    const calls: string[] = [];
    const run: PythonRunner = async (cmd, args) => {
      calls.push([cmd, ...args.slice(0, args.indexOf("-c"))].join(" "));
      return versions[cmd] ? { ok: true, out: versions[cmd]! } : { ok: false, out: "" };
    };
    const find = async (name: string) =>
      name === "python" ? ["C:\\Users\\a\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe", "C:\\Users\\a\\AppData\\Local\\Python\\bin\\python.exe"] : name === "py" ? ["C:\\Windows\\py.exe"] : [];
    const found = await findPythons({ run, find, platform: "win32", extraPythons: ["C:\\Py312\\python.exe", "C:\\Users\\a\\AppData\\Local\\Python\\bin\\python.exe"] });
    expect(calls.some((c) => /WindowsApps/.test(c))).toBe(false);
    expect(calls).toContain("C:\\Windows\\py.exe -3");
    expect(found.map((p) => [p.path, p.version])).toEqual([
      ["C:\\Users\\a\\AppData\\Local\\Python\\bin\\python.exe", "3.15.2"],
      ["C:\\Windows\\py.exe", "3.12.10"],
      ["C:\\Py312\\python.exe", "3.12.10"],
    ]);
    expect(pickPython(found)?.path).toBe("C:\\Windows\\py.exe");
  });

  it.runIf(process.platform === "win32")("looks in the python.org and install-manager folders, newest first", async () => {
    const local = await tempDir();
    await touch(path.join(local, "Programs", "Python", "Python39", "python.exe"));
    await touch(path.join(local, "Programs", "Python", "Python312", "python.exe"));
    await touch(path.join(local, "Python", "pythoncore-3.12-64", "python.exe"));
    await touch(path.join(local, "Python", "pythoncore-3.15-64", "python.exe"));
    await mkdir(path.join(local, "Python", "pythoncore-3.11-64"), { recursive: true }); // no python.exe
    const found = await windowsPythonPaths({ LOCALAPPDATA: local });
    expect(found.map((p) => path.relative(local, p))).toEqual([
      path.join("Programs", "Python", "Python312", "python.exe"),
      path.join("Programs", "Python", "Python39", "python.exe"),
      path.join("Python", "pythoncore-3.15-64", "python.exe"),
      path.join("Python", "pythoncore-3.12-64", "python.exe"),
    ]);
  });
});

describe("findInstalledFfmpeg", () => {
  it.runIf(process.platform === "win32")("finds winget's FFmpeg packages that PATH does not reach yet", async () => {
    const local = await tempDir();
    const essentials = path.join(local, "Microsoft", "WinGet", "Packages", "Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe", "ffmpeg-9.0.2-essentials_build", "bin", "ffmpeg.exe");
    await touch(essentials);
    await mkdir(path.join(local, "Microsoft", "WinGet", "Packages", "Other.Tool_x"), { recursive: true });
    expect(await findInstalledFfmpeg({ LOCALAPPDATA: local })).toEqual([essentials]);
    expect(await findInstalledFfmpeg({ LOCALAPPDATA: local }, "linux")).toEqual([]);
  });
});
