/**
 * Sound libraries: impact and category of synthesised sounds, a folder index
 * with provenance and blocked music, a zip archive with and without a licence
 * file, a plan rendered with FFmpeg and checked against the render, and the
 * Earshot "not available" path.
 */
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { planSoundDesign } from "../../edits/src/sound-design.ts";
import { EARSHOT_INSTALL_HINT, EarshotUnavailableError, detectEarshot, earshotRender, parseEarshotLine, type EarshotRunner } from "../src/earshot.ts";
import { resolveFfmpeg } from "../src/ffmpeg.ts";
import { MUSIC_BLOCK_REASON, NO_LICENCE_FILE, bundledSoundLibrary, classifySound, importSoundArchive, indexSoundFolder, measureSound, readSoundIndex, verifyRenderedSync } from "../src/sound-library.ts";

const run = promisify(execFile);
const dirs: string[] = [];
let lib: string;

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}
/** A zip with stored (uncompressed) entries and UTF-8 names, as Google Drive writes them. */
function storedZip(files: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const crc = zlib.crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(f.data.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(0x21, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(f.data.length, 20);
    entry.writeUInt32LE(f.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, name, f.data);
    central.push(entry, name);
    offset += 30 + name.length + f.data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

const tone = (expr: string, seconds: number, file: string, rate = 44100) => ffmpeg(["-f", "lavfi", "-i", `aevalsrc=${expr}:s=${rate}:d=${seconds}`, "-c:a", "pcm_s16le", file]);

beforeAll(async () => {
  lib = await mkdtemp(path.join(os.tmpdir(), "layerstage-sounds-"));
  dirs.push(lib);
  // A 2 ms click at 0.05 s.
  await tone("if(between(t\\,0.05\\,0.052)\\,0.9*sin(2*PI*3000*t)\\,0)", 0.3, path.join(lib, "ui-click.wav"));
  // A sweep that climbs to a peak at 2.0 s and stops: a riser by its envelope, not its name.
  await tone("if(lt(t\\,2)\\,pow(t/2\\,3)\\,exp(-40*(t-2)))*0.8*sin(2*PI*(220+300*t)*t)", 2.3, path.join(lib, "build-02.wav"));
  // A low thump at 0.1 s with a long decay: a hit by its envelope.
  await tone("if(gte(t\\,0.1)\\,0.9*exp(-6*(t-0.1))*sin(2*PI*90*(t-0.1))\\,0)", 1.2, path.join(lib, "thing-03.wav"));
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:sample_rate=8000:duration=25", "-c:a", "pcm_s16le", path.join(lib, "Bed.wav")]);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=330:sample_rate=8000:duration=1", "-c:a", "pcm_s16le", path.join(lib, "My Type Beat.wav")]);
  await writeFile(path.join(lib, "broken.mp3"), "not a sound");
}, 60_000);

afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true }).catch(() => undefined);
});

describe("measureSound and classifySound", () => {
  it("finds the click at 0.05 s and the riser's late peak", async () => {
    const click = await measureSound(path.join(lib, "ui-click.wav"));
    expect(Math.abs(click.impact - 0.051)).toBeLessThan(0.004);
    expect(click.shape).toBe("impulse");
    expect(click.attack_ms).toBeLessThanOrEqual(10);
    expect(click.seconds).toBeCloseTo(0.3, 2);
    expect(click.peak_db).toBeGreaterThan(-2);
    expect(classifySound("ui-click", click)).toBe("click");

    const riser = await measureSound(path.join(lib, "build-02.wav"));
    expect(riser.shape).toBe("riser");
    expect(Math.abs(riser.impact - 2)).toBeLessThan(0.02);
    expect(riser.attack_ms).toBeGreaterThan(800);
    expect(classifySound("build-02", riser)).toBe("riser");

    const hit = await measureSound(path.join(lib, "thing-03.wav"));
    expect(Math.abs(hit.impact - 0.1)).toBeLessThan(0.015);
    expect(classifySound("thing-03", hit)).toBe("hit");
  });

  it("reads categories from file names first", () => {
    const cases: [string, string][] = [
      ["Sharp Hit 2.mp3", "hit"],
      ["new Impact.mp3", "hit"],
      ["Blade.mp3", "whoosh"],
      ["Riser Lift.mp3", "riser"],
      ["Tension.mp3", "riser"],
      ["shutter 1wav.wav", "shutter"],
      ["Film+Camera.mp3", "shutter"],
      ["Cameraaac.aac", "shutter"],
      ["new click.aac", "click"],
      ["UI confirm.wav", "click"],
      ["glitch-04.wav", "glitch"],
      ['SoFaygo Type Beat - "LORE".mp3', "music"],
      ["menu loop.ogg", "music"],
      ["build.wav", "other"],
      ["quiet.wav", "other"],
    ];
    for (const [name, category] of cases) expect(classifySound(name), name).toBe(category);
    expect(classifySound("long.wav", { seconds: 30, shape: "sustained", attack_ms: 400, tail: 1 })).toBe("music");
  });
});

describe("indexSoundFolder", () => {
  it("indexes every sound with provenance, blocks music-length files and writes index.json", async () => {
    const sounds = await indexSoundFolder(lib, { source: "user-library", license: "test licence", origin: "test folder" });
    const by = Object.fromEntries(sounds.map((s) => [s.label, s]));
    expect(Object.keys(by).sort()).toEqual(["Bed", "My Type Beat", "broken", "build-02", "thing-03", "ui-click"]);
    expect(by["ui-click"]).toMatchObject({ id: "ui-click", category: "click", usable: true, source: "user-library" });
    expect(by["build-02"]).toMatchObject({ category: "riser", usable: true });
    expect(by["thing-03"]!.category).toBe("hit");
    expect(by.Bed).toMatchObject({ category: "music", usable: false, blocked_reason: MUSIC_BLOCK_REASON });
    expect(by["My Type Beat"]).toMatchObject({ category: "music", usable: false, blocked_reason: MUSIC_BLOCK_REASON });
    expect(by.broken!.usable).toBe(false);
    expect(by.broken!.blocked_reason).toMatch(/could not be decoded/);
    for (const s of sounds) {
      expect(s.provenance).toMatchObject({ origin: "test folder", license: "test licence" });
      expect(s.provenance.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(path.isAbsolute(s.file)).toBe(true);
    }
    const index = JSON.parse(await readFile(path.join(lib, "index.json"), "utf8"));
    expect(index.format).toBe("layerstage.sound-index");
    expect(index.sounds.find((s: { id: string }) => s.id === "ui-click").file).toBe("ui-click.wav");
    const again = await readSoundIndex(lib);
    expect(again!.map((s) => s.file)).toEqual(sounds.map((s) => s.file));
  }, 60_000);

  it("measures the bundled CC0 sounds", async () => {
    const bundled = await bundledSoundLibrary();
    const by = Object.fromEntries(bundled.map((s) => [s.id, s]));
    expect(by["sound-impact"]!.category).toBe("hit");
    expect(by["sound-riser"]!.category).toBe("riser");
    expect(by["sound-riser"]!.impact).toBeGreaterThan(1.2);
    expect(by["sound-whoosh"]!.category).toBe("whoosh");
    expect(bundled.every((s) => s.source === "bundled" && s.usable && s.impact >= 0 && s.impact <= s.seconds)).toBe(true);
  }, 60_000);
});

describe("importSoundArchive", () => {
  const tar = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  it("records a licence file when the archive has one, and says so when it does not", async (ctx) => {
    const work = await mkdtemp(path.join(os.tmpdir(), "layerstage-zip-"));
    dirs.push(work);
    const src = path.join(work, "src");
    await mkdir(path.join(src, "hits"), { recursive: true });
    await writeFile(path.join(src, "hits", "ui-click.wav"), await readFile(path.join(lib, "ui-click.wav")));
    await writeFile(path.join(src, "LICENSE.txt"), "These sounds are released under CC0 1.0 (public domain dedication).\n");
    const licensed = path.join(work, "licensed.zip");
    const made = await run(tar, ["-a", "-cf", licensed, "-C", src, "hits", "LICENSE.txt"]).then(
      () => true,
      () => false,
    );
    if (!made || !existsSync(licensed)) return ctx.skip();
    const a = await importSoundArchive(licensed, path.join(work, "out-a"), { source: "user-library", origin: "test archive" });
    expect(a.licence_files).toEqual(["LICENSE.txt"]);
    expect(a.license).toMatch(/CC0-1.0 \(LICENSE.txt\)/);
    expect(a.failed).toEqual([]);
    expect(a.sounds.map((s) => [s.id, s.category, s.usable])).toEqual([["ui-click", "click", true]]);
    expect(a.sounds[0]!.provenance.note).toMatch(/from archive licensed.zip \(sha256 [0-9a-f]{16}\)/);
    expect(a.archive.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(existsSync(path.join(work, "out-a", "index.json"))).toBe(true);

    if (process.platform === "win32") {
      // Names Windows cannot create (a folder ending in a space, a quote) and curly quotes, as in the person's archive.
      const click = await readFile(path.join(lib, "ui-click.wav"));
      const odd = path.join(work, "odd.zip");
      await writeFile(odd, storedZip([{ name: "Odd folder /hit.wav", data: click }, { name: 'Odd folder /say "hi".wav', data: click }, { name: "Odd folder /“q”.wav", data: click }]));
      const o = await importSoundArchive(odd, path.join(work, "out-odd"), { source: "user-library", origin: "test archive" });
      expect(o.failed).toEqual([]);
      expect(o.renamed.map((r) => r.to).sort()).toEqual(["Odd folder/hit.wav", "Odd folder/say _hi_.wav", "Odd folder/“q”.wav"]);
      expect(o.sounds.map((s) => s.label).sort()).toEqual(["hit", "say _hi_", "“q”"]);
      expect(o.sounds.find((s) => s.label === "hit")!.provenance.note).toMatch(/saved as Odd folder\/hit.wav because "Odd folder \/hit.wav" is not a valid name here/);
    }

    const bare = path.join(work, "bare.zip");
    await run(tar, ["-a", "-cf", bare, "-C", src, "hits"]);
    const b = await importSoundArchive(bare, path.join(work, "out-b"), { source: "user-library", origin: "test archive" });
    expect(b.license).toBe(NO_LICENCE_FILE);
    expect(b.sounds[0]!.provenance.license).toBe(NO_LICENCE_FILE);
  }, 60_000);
});

describe("verifyRenderedSync", () => {
  it("measures each placement's offset in a rendered mix", async () => {
    const mix = path.join(lib, "..", `${path.basename(lib)}-mix.wav`);
    dirs.push(mix);
    await tone("0.05*sin(2*PI*110*t)+if(between(t\\,0.5\\,0.502)+between(t\\,1.2\\,1.202)+between(t\\,2\\,2.002)\\,0.8*sin(2*PI*3000*t)\\,0)", 2.5, mix);
    const r = await verifyRenderedSync(mix, [
      { id: "a", anchor_t: 0.501 },
      { id: "b", anchor_t: 1.201 },
      { id: "c", anchor_t: 2.041 },
    ]);
    const by = Object.fromEntries(r.placements.map((p) => [p.id, p]));
    expect(Math.abs(by.a!.offset_ms!)).toBeLessThanOrEqual(2);
    expect(Math.abs(by.b!.offset_ms!)).toBeLessThanOrEqual(2);
    expect(by.c!.offset_ms!).toBeGreaterThan(-43);
    expect(by.c!.offset_ms!).toBeLessThan(-37);
    expect(r.summary).toMatchObject({ count: 3, found: 3, within_frame: 2, within_half_frame: 2 });
    expect(r.summary.max_abs_ms).toBeGreaterThan(37);
  }, 30_000);

  it("a plan rendered with FFmpeg lands within 2 ms of every event", async () => {
    const sounds = (await readSoundIndex(lib))!;
    const plan = planSoundDesign(
      [
        { t: 0.6, kind: "click", strength: 0.8, ref: "button" },
        { t: 2.5, kind: "riser-to", strength: 1, ref: "title" },
      ],
      sounds,
    );
    expect(plan.placements.map((p) => p.sound)).toEqual(["ui-click", "build-02"]);
    const out = path.join(lib, "..", `${path.basename(lib)}-plan.wav`);
    dirs.push(out);
    const inputs = plan.placements.flatMap((p) => ["-i", p.file]);
    const chains = plan.placements.map((p, i) => `[${i}]aresample=44100,atrim=start=${p.source_start},asetpts=PTS-STARTPTS,adelay=${Math.round(p.start * 44100)}S:all=1,volume=${p.gain_db}dB[s${i}]`);
    await ffmpeg([...inputs, "-filter_complex", `${chains.join(";")};${plan.placements.map((_, i) => `[s${i}]`).join("")}amix=inputs=${plan.placements.length}:normalize=0:duration=longest[out]`, "-map", "[out]", "-c:a", "pcm_s16le", out]);
    const r = await verifyRenderedSync(out, plan.placements);
    for (const p of r.placements) expect(Math.abs(p.offset_ms!), p.id).toBeLessThanOrEqual(2);
    expect(r.summary.within_half_frame).toBe(2);
  }, 30_000);
});

describe("Earshot", () => {
  const fake =
    (answers: Record<string, { ok: boolean; out: string }>): EarshotRunner =>
    async (cmd, args) =>
      answers[`${cmd} ${args.includes("-c") ? (args.at(-1)!.includes("earshot") ? "probe" : "version") : args.join(" ")}`] ?? { ok: false, out: "not found" };

  it("is not available here, and says how it could be installed", async () => {
    const status = await detectEarshot();
    expect(status.install_hint).toBe(EARSHOT_INSTALL_HINT);
    // A GitHub archive at a fixed commit: pip needs no git, and the version cannot change under the person.
    expect(status.install_hint).toMatch(/pip install "earshot @ https:\/\/github.com\/Leonxlnx\/earshot\/archive\/[0-9a-f]{40}\.zip"/);
    expect(status.install_hint).toMatch(/Settings → Better results/);
    expect(status.install_hint).toMatch(/350 MB/);
    if (!status.available) expect(status.reason).toBeTruthy();
  }, 60_000);

  it("ignores the Microsoft Store placeholder and old Pythons", async () => {
    const stubOnly = await detectEarshot({ platform: "win32", extraPythons: [], find: async (n) => (n === "python" || n === "python3" ? [`C:\\Users\\x\\AppData\\Local\\Microsoft\\WindowsApps\\${n}.exe`] : []), run: fake({}) });
    expect(stubOnly).toMatchObject({ available: false });
    expect(stubOnly.reason).toMatch(/Python was not found on PATH \(only the Microsoft Store placeholder/);

    const old = await detectEarshot({ platform: "linux", find: async (n) => (n === "python3" ? ["/usr/bin/python3"] : []), run: fake({ "/usr/bin/python3 version": { ok: true, out: "3.9.18" } }) });
    expect(old.reason).toMatch(/needs Python 3.10 or newer; \/usr\/bin\/python3 is Python 3.9.18/);

    const missing = await detectEarshot({ platform: "linux", find: async (n) => (n === "python3" ? ["/usr/bin/python3"] : []), run: fake({ "/usr/bin/python3 version": { ok: true, out: "3.12.4" }, "/usr/bin/python3 probe": { ok: false, out: "ModuleNotFoundError: No module named 'earshot'" } }) });
    expect(missing).toMatchObject({ available: false, python: "/usr/bin/python3", python_version: "3.12.4" });
    expect(missing.reason).toMatch(/not installed in Python 3.12.4/);

    const ready = await detectEarshot({ platform: "linux", find: async (n) => (n === "python3" ? ["/usr/bin/python3"] : []), run: fake({ "/usr/bin/python3 version": { ok: true, out: "3.12.4" }, "/usr/bin/python3 probe": { ok: true, out: "earshot 0.2.1" } }) });
    expect(ready).toMatchObject({ available: true, version: "0.2.1", command: ["/usr/bin/python3", "-m", "earshot"] });
  });

  it("refuses to render without Earshot and names the install and the permission it needs", async () => {
    const status = { available: false, reason: "Python was not found on PATH.", install_hint: EARSHOT_INSTALL_HINT };
    const error = await earshotRender({ request: "a soft whoosh" }, path.join(lib, "w.wav"), { status }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EarshotUnavailableError);
    expect((error as Error).message).toMatch(/pip install/);
    expect((error as Error).message).toMatch(/permission \(Python plus about 350 MB of dependencies\)/);
  });

  it("reads Earshot's report line", () => {
    expect(parseEarshotLine("success.ogg: success/shutter (0.36 s, peak at 0.10 s, -15 LUFS, clean) [success]\nalso: complete/shutter")).toEqual({ design: "success/shutter", seconds: 0.36, peak_at: 0.1, lufs: -15 });
  });
});
