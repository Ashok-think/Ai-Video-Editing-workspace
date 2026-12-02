import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkLocalFile, checkPublicUrl, downloadMedia, importFolders, isPrivateAddress } from "../src/media-import.ts";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});
const temp = async () => {
  const d = await mkdtemp(path.join(os.tmpdir(), "ls-import-"));
  dirs.push(d);
  return d;
};
const publicDns = async () => ["93.184.215.14"];

describe("local files", () => {
  it("lists the generator output folders and LAYERSTAGE_IMPORT_DIRS", () => {
    const folders = importFolders("/p", { LAYERSTAGE_IMPORT_DIRS: ["/a", "/b"].join(path.delimiter) }, "/home/x", "/tmp");
    // The bundled sound effects folder comes last, so sound_plan's bundled placements can be imported.
    expect(folders.slice(0, 9)).toEqual(["/p", "/tmp", "/home/x/Downloads", "/home/x/Desktop", "/home/x/Movies", "/home/x/Videos", "/home/x/Music", "/a", "/b"].map((d) => path.resolve(d)));
    expect(folders[9]).toMatch(/[\\/]sfx[\\/]files$/);
  });

  it("accepts media inside an allowed folder and refuses everything else", async () => {
    const allowed = await temp();
    const other = await temp();
    await writeFile(path.join(allowed, "clip.mp4"), "x");
    await writeFile(path.join(other, "clip.mp4"), "x");
    await writeFile(path.join(allowed, "notes.txt"), "x");
    expect(await checkLocalFile(path.join(allowed, "clip.mp4"), [allowed])).toMatch(/clip\.mp4$/);
    await expect(checkLocalFile(path.join(other, "clip.mp4"), [allowed])).rejects.toThrow(/only from these folders/);
    await expect(checkLocalFile(path.join(allowed, "notes.txt"), [allowed])).rejects.toThrow(/image, video and audio/);
    await expect(checkLocalFile("clip.mp4", [allowed])).rejects.toThrow(/full path/);
    await expect(checkLocalFile(path.join(allowed, "missing.mp4"), [allowed])).rejects.toThrow(/not found/);
  });

  it.skipIf(process.platform === "win32")("follows links before checking the folder", async () => {
    const allowed = await temp();
    const other = await temp();
    await writeFile(path.join(other, "private.png"), "x");
    await symlink(path.join(other, "private.png"), path.join(allowed, "innocent.png"));
    await expect(checkLocalFile(path.join(allowed, "innocent.png"), [allowed])).rejects.toThrow(/only from these folders/);
    await mkdir(path.join(allowed, "sub"));
    await writeFile(path.join(allowed, "sub", "ok.png"), "x");
    expect(await checkLocalFile(path.join(allowed, "sub", "ok.png"), [allowed])).toMatch(/ok\.png$/);
  });
});

describe("links", () => {
  it("recognises addresses on this computer and the local network", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:192.168.1.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["93.184.215.14", "8.8.8.8", "2606:4700::1111", "172.32.0.1"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("accepts only public https links", async () => {
    expect((await checkPublicUrl("https://cdn.example.com/v.mp4", publicDns)).hostname).toBe("cdn.example.com");
    await expect(checkPublicUrl("http://cdn.example.com/v.mp4", publicDns)).rejects.toThrow(/https/);
    await expect(checkPublicUrl("https://localhost/v.mp4", publicDns)).rejects.toThrow(/local network/);
    await expect(checkPublicUrl("https://192.168.1.4/v.mp4", publicDns)).rejects.toThrow(/local network/);
    await expect(checkPublicUrl("https://user:pw@cdn.example.com/v.mp4", publicDns)).rejects.toThrow(/password/);
    await expect(checkPublicUrl("https://sneaky.example.com/v.mp4", async () => ["10.0.0.5"])).rejects.toThrow(/local network/);
  });
});

describe("downloads", () => {
  const respond = (body: string | null, init: ResponseInit & { headers?: Record<string, string> }) => new Response(body, init);

  it("downloads to a temporary file named from the link, then cleans up", async () => {
    const got = await downloadMedia("https://cdn.example.com/out/voice%20over.mp3?sig=1", { resolve: publicDns, fetch: (async () => respond("audio-bytes", { status: 200, headers: { "content-type": "audio/mpeg" } })) as typeof fetch });
    expect(path.basename(got.file)).toBe("voice-over.mp3");
    expect(await readFile(got.file, "utf8")).toBe("audio-bytes");
    await got.cleanup();
    await expect(readFile(got.file)).rejects.toThrow();
  });

  it("uses the content type when the link has no extension", async () => {
    const got = await downloadMedia("https://api.example.com/generations/123", { resolve: publicDns, fetch: (async () => respond("v", { status: 200, headers: { "content-type": "video/mp4" } })) as typeof fetch });
    expect(got.file.endsWith(".mp4")).toBe(true);
    await got.cleanup();
  });

  it("checks every redirect and refuses one to the local network", async () => {
    const fetchFake = (async (url: URL) => (url.hostname === "cdn.example.com" ? respond(null, { status: 302, headers: { location: "https://internal.example.com/x.mp4" } }) : respond("v", { status: 200 }))) as unknown as typeof fetch;
    const resolve = async (host: string) => (host === "internal.example.com" ? ["10.0.0.1"] : ["93.184.215.14"]);
    await expect(downloadMedia("https://cdn.example.com/x.mp4", { resolve, fetch: fetchFake })).rejects.toThrow(/local network/);
  });

  it("stops at the size limit and refuses non-media", async () => {
    const big = (async () => respond("x".repeat(2000), { status: 200, headers: { "content-type": "video/mp4" } })) as typeof fetch;
    await expect(downloadMedia("https://cdn.example.com/a.mp4", { resolve: publicDns, fetch: big, maxBytes: 1000 })).rejects.toThrow(/larger than/);
    const html = (async () => respond("<html>", { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch;
    await expect(downloadMedia("https://cdn.example.com/page", { resolve: publicDns, fetch: html })).rejects.toThrow(/Not an image, video or audio/);
    const missing = (async () => respond("no", { status: 404 })) as typeof fetch;
    await expect(downloadMedia("https://cdn.example.com/a.mp4", { resolve: publicDns, fetch: missing })).rejects.toThrow(/HTTP 404/);
  });
});
