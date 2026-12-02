import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SetupService, WINGET_FFMPEG, WINGET_PYTHON, cleanLine, progressPercent, type StreamRunner } from "../src/main/setup-service.ts";
import { SETUP_ITEMS, isSetupId } from "../src/shared/setup.ts";

const savedFfmpeg = process.env.LAYERSTAGE_FFMPEG;
afterEach(() => {
  if (savedFfmpeg === undefined) delete process.env.LAYERSTAGE_FFMPEG;
  else process.env.LAYERSTAGE_FFMPEG = savedFfmpeg;
});

describe("Setup Center: installer output", () => {
  it("turns winget's progress bars into a percent and a readable line", () => {
    expect(progressPercent("  ██████████▒▒▒▒▒▒  54.0 MB / 109 MB")).toBe(50);
    expect(progressPercent("1024 KB / 2.00 MB")).toBe(50);
    expect(progressPercent("  ████  40%")).toBe(40);
    expect(progressPercent("Successfully installed")).toBeUndefined();
    expect(cleanLine("  ██████▒▒▒  54.0 MB / 109 MB ")).toBe("54.0 MB / 109 MB");
    expect(cleanLine("\x1b[2K\x1b[0G  - ")).toBe("");
    expect(cleanLine("Found FFmpeg (Essentials Build) [Gyan.FFmpeg.Essentials]")).toBe("Found FFmpeg (Essentials Build) [Gyan.FFmpeg.Essentials]");
  });

  it("installs exact winget packages without prompts, Python for this user only", () => {
    expect(WINGET_FFMPEG.slice(0, 3)).toEqual(["install", "--id", "Gyan.FFmpeg.Essentials"]);
    expect(WINGET_PYTHON.slice(0, 5)).toEqual(["install", "--id", "Python.Python.3.12", "--scope", "user"]);
    for (const args of [WINGET_FFMPEG, WINGET_PYTHON]) for (const flag of ["--exact", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"]) expect(args).toContain(flag);
  });

  it("knows each item and nothing else", () => {
    expect(SETUP_ITEMS.map((i) => `${i.group}:${i.id}:${i.action}`)).toEqual([
      "essential:ffmpeg:install",
      "agents:codex:connect",
      "agents:claude:connect",
      "agents:elevenlabs:connect",
      "extras:whisper:install",
      "extras:python:install",
      "extras:speech:install",
      "extras:earshot:install",
      "extras:sounds:choose",
    ]);
    expect(SETUP_ITEMS.filter((i) => i.required).map((i) => i.id)).toEqual(["ffmpeg"]);
    // Every install item says how much it downloads; every connection says whose account it uses.
    for (const i of SETUP_ITEMS) if (i.action === "install") expect(i.size).toBeTruthy();
    for (const i of SETUP_ITEMS) if (i.action === "connect") expect(i.account && i.connect_tab).toBeTruthy();
    expect(isSetupId("speech")).toBe(true);
    expect(isSetupId("rm -rf")).toBe(false);
    expect(isSetupId(undefined)).toBe(false);
  });
});

describe("Setup Center: SetupService", () => {
  it("remembers the FFmpeg installed from the page for the next start", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ls-setup-"));
    try {
      const exe = path.join(dir, "ffmpeg.exe");
      await writeFile(exe, "");
      await writeFile(path.join(dir, "setup.json"), JSON.stringify({ ffmpeg: exe }));
      delete process.env.LAYERSTAGE_FFMPEG;
      await new SetupService(dir, () => undefined).restore();
      expect(process.env.LAYERSTAGE_FFMPEG).toBe(exe);
      // An FFmpeg the person named themselves wins.
      process.env.LAYERSTAGE_FFMPEG = "C:/their/ffmpeg.exe";
      await new SetupService(dir, () => undefined).restore();
      expect(process.env.LAYERSTAGE_FFMPEG).toBe("C:/their/ffmpeg.exe");
      // A saved path that is gone is ignored.
      delete process.env.LAYERSTAGE_FFMPEG;
      await writeFile(path.join(dir, "setup.json"), JSON.stringify({ ffmpeg: path.join(dir, "gone.exe") }));
      await new SetupService(dir, () => undefined).restore();
      expect(process.env.LAYERSTAGE_FFMPEG).toBeUndefined();
      expect(JSON.parse(await readFile(path.join(dir, "setup.json"), "utf8"))).toEqual({ ffmpeg: path.join(dir, "gone.exe") });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reports agents, ElevenLabs and sound folders from what the app found, and installs none of them", async () => {
    const calls: string[] = [];
    const run: StreamRunner = async (cmd, args) => {
      calls.push(`${cmd} ${args.join(" ")}`);
      return { code: 0, tail: "" };
    };
    let folders: string[] = [];
    const service = new SetupService(os.tmpdir(), () => undefined, run, "win32", {
      agents: async () => [
        { id: "codex", available: true, detail: "codex-acp", checks: [{ label: "Codex program (codex)", ok: true }, { label: "Node.js (npx) to start the ACP adapter", ok: true }] },
        { id: "claude", available: false, detail: "Install Claude Code", checks: [{ label: "Claude Code program (claude)", ok: false, fix: "Install Claude Code and run `claude` once to sign in" }] },
      ],
      voiceServers: async () => ["voice-studio npx some-server", "elevenlabs https://api.elevenlabs.io/v1/mcp (Codex)"],
      sounds: {
        load: async () => ({ folders, avoid: ["whoosh"] }),
        save: async (prefs) => void (folders = prefs.folders),
        pick: async () => "D:\\Sounds",
      },
    });
    const codex = await service.check("codex");
    expect(codex).toMatchObject({ installed: true, installable: false, action: "connect", connect_tab: "connections" });
    const claude = await service.check("claude");
    expect(claude.installed).toBe(false);
    expect(claude.detail).toMatch(/Not connected\. Claude Code program \(claude\): Install Claude Code/);
    expect(await service.check("elevenlabs")).toMatchObject({ installed: true, detail: "Connected: elevenlabs https://api.elevenlabs.io/v1/mcp (Codex)." });
    expect((await service.check("sounds")).installed).toBe(false);
    // Connections are made on their own Settings pages: the service refuses and runs nothing.
    const refused = await service.install("claude");
    expect(!refused.ok && refused.error).toMatch(/Settings → Connect agents/);
    // A sound folder is added once, however often it is chosen.
    expect((await service.install("sounds")).ok).toBe(true);
    expect((await service.install("sounds")).ok).toBe(true);
    expect(folders).toEqual(["D:\\Sounds"]);
    expect(calls).toEqual([]);
  });

  it("says when ElevenLabs is not connected that narration is optional", async () => {
    const service = new SetupService(os.tmpdir(), () => undefined, async () => ({ code: 0, tail: "" }), "win32", { voiceServers: async () => [] });
    const voice = await service.check("elevenlabs");
    expect(voice.installed).toBe(false);
    expect(voice.detail).toMatch(/your own recording/);
  });

  it("without winget it runs nothing and points to the download page", async () => {
    const calls: string[] = [];
    const run: StreamRunner = async (cmd, args) => {
      calls.push(`${cmd} ${args.join(" ")}`);
      return { code: 1, tail: "" };
    };
    const service = new SetupService(os.tmpdir(), () => undefined, run, "win32");
    const result = await service.install("python");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/winget is not on this computer/);
    expect(calls).toEqual(["winget --version"]);
  }, 60_000);

  it("runs one install at a time and streams winget's progress", async () => {
    const progress: { line?: string; percent?: number }[] = [];
    let release: () => void = () => undefined;
    const run: StreamRunner = async (cmd, args, onLine) => {
      if (args[0] === "--version") return { code: 0, tail: "v1.12" };
      onLine("54.0 MB / 109 MB");
      await new Promise<void>((r) => (release = r));
      return { code: 0, tail: "Successfully installed" };
    };
    const service = new SetupService(os.tmpdir(), (p) => progress.push(p), run, "win32");
    const first = service.install("python");
    await new Promise((r) => setTimeout(r, 20));
    const second = await service.install("ffmpeg");
    expect(second.ok).toBe(false);
    expect(!second.ok && second.error).toMatch(/Wait until Python finishes/);
    release();
    await first;
    expect(progress).toContainEqual({ id: "python", line: "54.0 MB / 109 MB", percent: 50 });
  }, 60_000);
});
