import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadSpeechResource, installManagedSpeech, resourceStatus, speechArchiveEntries, type SpeechResource } from "../src/managed-speech.ts";

const prefix = path.join(os.tmpdir(), "layerstage-managed-speech-");
const directories: string[] = [];
async function temporary(): Promise<string> { const dir = await mkdtemp(prefix); directories.push(dir); return dir; }
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const dir of directories.splice(0)) {
    if (!path.resolve(dir).startsWith(prefix)) throw new Error(`Unexpected cleanup directory: ${dir}`);
    await rm(dir, { recursive: true, force: true });
  }
});

function resource(data: Uint8Array): SpeechResource { return { id: "fixture", url: "https://example.test/resource", bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") }; }

describe("managed local transcription resources", () => {
  it("requires explicit download approval before network or installation", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(installManagedSpeech({ confirmed_download: false, dir: path.join(await temporary(), "uncreated") })).rejects.toThrow("confirmed_download:true");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("streams and verifies a fixture download, without executing it", async () => {
    const payload = Buffer.from("fixture binary bytes");
    const fetch = vi.fn(async () => new Response(payload)); vi.stubGlobal("fetch", fetch);
    const output = path.join(await temporary(), "fixture.bin");
    const progress = vi.fn();
    await downloadSpeechResource(resource(payload), output, { onProgress: progress });
    expect(await readFile(output)).toEqual(payload);
    expect(progress).toHaveBeenLastCalledWith({ resource: "fixture", downloaded: payload.length, total: payload.length });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("downloads a larger fixture in verified bounded byte ranges", async () => {
    const payload = new Uint8Array(16 * 1024 * 1024 + 17).fill(42);
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const match = /^bytes=(\d+)-(\d+)$/.exec((init?.headers as Record<string, string>).Range!);
      const start = Number(match![1]); const end = Number(match![2]);
      return new Response(payload.slice(start, end + 1), { status: 206, headers: { "content-range": `bytes ${start}-${end}/${payload.length}`, "content-length": String(end - start + 1) } });
    });
    vi.stubGlobal("fetch", fetch);
    const output = path.join(await temporary(), "ranged.bin");
    await downloadSpeechResource(resource(payload), output);
    expect(createHash("sha256").update(await readFile(output)).digest("hex")).toBe(resource(payload).sha256);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("rejects tampering, oversized streams and HTTPS downgrade without leaving fragments", async () => {
    const payload = Buffer.from("trusted");
    const dir = await temporary();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(Buffer.from("changed"))));
    await expect(downloadSpeechResource(resource(payload), path.join(dir, "bad"))).rejects.toThrow("Integrity check failed");
    await expect(readFile(path.join(dir, "bad"))).rejects.toMatchObject({ code: "ENOENT" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(Buffer.from("too many bytes"))));
    await expect(downloadSpeechResource(resource(payload), path.join(dir, "oversized"))).rejects.toThrow("cap");
    await expect(readFile(path.join(dir, "oversized"))).rejects.toMatchObject({ code: "ENOENT" });
    const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://example.test/plain" } })); vi.stubGlobal("fetch", fetch);
    await expect(downloadSpeechResource(resource(payload), path.join(dir, "plain"))).rejects.toThrow("HTTPS");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("accepts normal runtime paths and rejects ZIP traversal, links, collisions and bombs", () => {
    const binary = new Uint8Array([1, 2, 3]);
    expect(speechArchiveEntries(zipSync({ "bin/whisper-cli.exe": binary, "LICENSE": binary }))).toHaveLength(2);
    for (const name of ["../outside.exe", "C:/outside.exe", "bin\\outside.exe", "bin/CON.txt", "bin/file.exe:stream"]) {
      expect(() => speechArchiveEntries(zipSync({ [name]: binary }))).toThrow("Unsafe path");
    }
    expect(() => speechArchiveEntries(zipSync({ "link": [binary, { attrs: 0xa1ff0000 }] }))).toThrow("linked entry");
    expect(() => speechArchiveEntries(zipSync({ "A.exe": binary, "a.exe": binary }))).toThrow("Duplicate path");
    const bomb = zipSync({ "bomb": new Uint8Array(2 * 1024 * 1024) });
    expect(() => speechArchiveEntries(bomb)).toThrow("decompression limits");
  });

  it.runIf(process.platform === "win32" && process.arch === "x64")("leaves the previous installation pointer untouched when a pinned download fails", async () => {
    const dir = await temporary();
    const pointer = '{"installation":"previous-working-version"}\n';
    await writeFile(path.join(dir, "current.json"), pointer);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(Buffer.from("untrusted archive"))));
    await expect(installManagedSpeech({ confirmed_download: true, dir })).rejects.toThrow("Integrity check failed");
    expect(await readFile(path.join(dir, "current.json"), "utf8")).toBe(pointer);
    const status = await resourceStatus({ dir });
    expect(status.available).toBe(false);
    expect(status.whisperCli).toBeUndefined();
    expect(status.model).toBeUndefined();
  });
});
