/**
 * Sound libraries for event-synced sound design: measuring where each sound
 * hits, sorting sounds into categories, indexing a folder or a zip archive the
 * person supplies, and checking a rendered mix against the plan.
 *
 * Impact: the time of the loudest 10 ms (RMS of 10 ms windows every 1 ms)
 * from the start of the file. A sound whose energy climbs to a late peak is a
 * riser, and its impact is that peak. Placements line the impact up with the
 * event (planSoundDesign in @layerstage/edits), and verifyRenderedSync measures
 * the same thing in the rendered audio, so the plan and the check agree.
 *
 * Provenance is recorded for every file (origin, licence, sha256), and files
 * that look like music (longer than 20 s, or "type beat" in the name) are
 * blocked until the person confirms the rights. Nothing here uploads anything.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { TICKS_PER_SECOND, nowIso } from "@layerstage/core";
import { OFFERED_SFX, SFX_LIBRARY, SFX_LICENSE, soundAssetId } from "@layerstage/sfx";
// Source path until @layerstage/edits exports sound-design.ts from its index.
import type { SoundAsset, SoundCategory, SoundSource } from "@layerstage/edits";
import { sfxDir } from "./fonts.ts";
import { AUDIO_EXTENSIONS } from "./import.ts";
import { MediaProbeError, decodeAudioMono, probeMedia } from "./media.ts";
import { writeAtomic } from "./store.ts";

const RATE = 32000;
const WINDOW = 0.01;
const HOP = 0.001;
export const MUSIC_BLOCK_REASON = "music-length file with unknown rights; confirm the licence before use";
export const NO_LICENCE_FILE = "unknown (user-supplied archive, no licence file)";
const MUSIC_SECONDS = 20;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r1 = (v: number) => Math.round(v * 10) / 10;
const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -120);

// ------------------------------------------------------------------ measuring

export interface SoundMeasurement {
  /** Length of the file in seconds. */
  seconds: number;
  /** Seconds from the start to the loudest 10 ms; for a riser, its late peak. */
  impact: number;
  /** The loudest 10 ms near the top of the smoothed envelope in the second half of the sound (used for sounds named as risers). */
  late_peak: number;
  /** Where the sound first comes within 20 dB of its impact, walking back from it. */
  onset: number;
  attack_ms: number;
  /** Seconds from the impact until the sound falls 40 dB below it. */
  tail: number;
  /** Sample peak, dBFS. */
  peak_db: number;
  /** Mean level of the 10 ms windows within 30 dB of the loudest one, dBFS. */
  loudness_db: number;
  /** impulse: attack of 30 ms or less; swell: rises then falls (a whoosh); riser: climbs to a late peak; sustained: long and even. */
  shape: "impulse" | "swell" | "riser" | "sustained" | "silent";
  /** Seconds that were decoded and measured (at most the first 60 s). */
  measured_seconds: number;
}

/** RMS of 10 ms windows centred every 1 ms: rms[k] is centred at k ms. */
export function soundEnvelope(samples: Float32Array, rate: number): Float64Array {
  const prefix = new Float64Array(samples.length + 1);
  for (let i = 0; i < samples.length; i++) prefix[i + 1] = prefix[i]! + samples[i]! * samples[i]!;
  const half = Math.max(1, Math.round((rate * WINDOW) / 2));
  const count = Math.max(0, Math.floor(samples.length / (rate * HOP)) + 1);
  const rms = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    const c = Math.round(k * rate * HOP);
    const a = Math.max(0, c - half);
    const b = Math.min(samples.length, c + half);
    rms[k] = b > a ? Math.sqrt((prefix[b]! - prefix[a]!) / (b - a)) : 0;
  }
  return rms;
}

/** The middle of the run of near-equal values around the maximum in [from, to]. */
function peakIndex(rms: Float64Array, from = 0, to = rms.length - 1): number {
  let k = from;
  for (let i = from; i <= to; i++) if (rms[i]! > rms[k]!) k = i;
  let a = k;
  let b = k;
  while (a > from && rms[a - 1]! >= rms[k]! * 0.995) a--;
  while (b < to && rms[b + 1]! >= rms[k]! * 0.995) b++;
  return Math.round((a + b) / 2);
}

function smooth(rms: Float64Array, radius: number): Float64Array {
  const out = new Float64Array(rms.length);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < Math.min(rms.length, radius); i++) (sum += rms[i]! ** 2), n++;
  for (let i = 0; i < rms.length; i++) {
    if (i + radius < rms.length) (sum += rms[i + radius]! ** 2), n++;
    if (i - radius - 1 >= 0) (sum -= rms[i - radius - 1]! ** 2), n--;
    out[i] = Math.sqrt(Math.max(0, sum) / Math.max(1, n));
  }
  return out;
}

/** Measures decoded mono samples. Exported for tests. */
export function measureSamples(samples: Float32Array, rate: number, seconds = samples.length / rate): SoundMeasurement {
  const measured_seconds = r3(samples.length / rate);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!));
  const rms = soundEnvelope(samples, rate);
  const silent: SoundMeasurement = { seconds: r3(seconds), impact: 0, late_peak: 0, onset: 0, attack_ms: 0, tail: 0, peak_db: r1(db(peak)), loudness_db: -120, shape: "silent", measured_seconds };
  if (!rms.length) return silent;
  const kMax = peakIndex(rms);
  const eMax = rms[kMax]!;
  if (eMax < 1e-5) return silent;
  const t = (k: number) => k * HOP;
  let startK = 0;
  while (startK < rms.length - 1 && rms[startK]! < eMax * 0.01) startK++;
  let endK = rms.length - 1;
  while (endK > 0 && rms[endK]! < eMax * 0.01) endK--;
  let gated = 0;
  let gn = 0;
  for (let k = 0; k < rms.length; k += 10) {
    if (rms[k]! >= eMax * 10 ** (-30 / 20)) {
      gated += rms[k]! ** 2;
      gn++;
    }
  }
  const loudness_db = r1(db(Math.sqrt(gated / Math.max(1, gn))));

  // Smoothed envelope (100 ms) for the overall shape.
  const s = smooth(rms, 50);
  const lateFrom = startK + Math.floor((endK - startK) / 2);
  const sLate = peakIndex(s, lateFrom, endK);
  const lateK = peakIndex(rms, Math.max(0, sLate - 60), Math.min(rms.length - 1, sLate + 60));
  const sTop = peakIndex(s, startK, endK);
  const span = endK - startK;
  const at = (f: number) => db(s[Math.round(startK + (sTop - startK) * f)]!);
  const riser =
    span * HOP >= 0.6 &&
    (sTop - startK) / Math.max(1, span) >= 0.55 &&
    (sTop - startK) * HOP >= 0.8 &&
    at(0.25) <= db(s[sTop]!) - 6 &&
    at(0.5) >= at(0.25) - 1 &&
    at(0.75) >= at(0.5) - 1;
  const impactK = riser ? peakIndex(rms, Math.max(0, sTop - 60), Math.min(rms.length - 1, sTop + 60)) : kMax;
  let onsetK = impactK;
  while (onsetK > 0 && rms[onsetK - 1]! >= rms[impactK]! * 0.1) onsetK--;
  let tailK = impactK;
  while (tailK < rms.length - 1 && !(rms[tailK]! < rms[impactK]! * 0.01 && tailK > impactK)) tailK++;
  const attack_ms = Math.round((impactK - onsetK) * HOP * 1000);
  const crest = db(eMax) - loudness_db;
  const shape: SoundMeasurement["shape"] = riser ? "riser" : attack_ms <= 30 ? "impulse" : span * HOP > 6 && crest < 12 ? "sustained" : "swell";
  return { seconds: r3(seconds), impact: r3(t(impactK)), late_peak: r3(t(lateK)), onset: r3(t(onsetK)), attack_ms, tail: r3((tailK - impactK) * HOP), peak_db: r1(db(peak)), loudness_db, shape, measured_seconds };
}

/** Decodes a sound file with FFmpeg and measures it (the first 60 s at most). */
export async function measureSound(file: string, options: { ffmpegPath?: string; maxSeconds?: number } = {}): Promise<SoundMeasurement> {
  const max = options.maxSeconds ?? 60;
  const samples = await decodeAudioMono(file, RATE, max, options.ffmpegPath);
  if (!samples.length) throw new MediaProbeError(`${path.basename(file)} has no sound`);
  // A file cut short by the limit gets its real length from the container.
  const seconds = samples.length >= (max - 0.05) * RATE ? (await probeMedia(file, options.ffmpegPath)).duration / TICKS_PER_SECOND : samples.length / RATE;
  return measureSamples(samples, RATE, seconds);
}

// ------------------------------------------------------------------ categories

const KEYWORDS: [RegExp, SoundCategory][] = [
  [/\btype beat\b/, "music"],
  [/\b(impact|hit|boom)/, "hit"],
  [/\b(whoosh|swoosh|swish|blade|swipe)/, "whoosh"],
  [/\b(riser|rise|lift|tension)/, "riser"],
  [/\b(shutter|camera)/, "shutter"],
  [/\b(click|tick)|\bui\b/, "click"],
  [/\bglitch/, "glitch"],
  [/\bpop/, "pop"],
  [/\b(chime|bell|ding|note)/, "tonal"],
  [/\b(ambience|ambient|atmos|room tone|drone)/, "ambience"],
  [/\b(beat|music|song|loop)/, "music"],
];

/** Words of a file name: "newGears.wav" → "new gears", "Film+Camera" → "film camera". */
export function soundWords(name: string): string {
  return path
    .basename(name, path.extname(name))
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Category from the file name, else from the envelope. */
export function classifySound(name: string, m?: Pick<SoundMeasurement, "seconds" | "shape" | "attack_ms" | "tail">): SoundCategory {
  const words = soundWords(name);
  for (const [re, category] of KEYWORDS) if (re.test(words)) return category;
  if (!m) return "other";
  if (m.seconds > MUSIC_SECONDS) return "music";
  if (m.shape === "riser") return "riser";
  if (m.shape === "sustained") return m.seconds > 6 ? "ambience" : "other";
  if (m.shape === "impulse") {
    const active = m.attack_ms / 1000 + m.tail;
    return active <= 0.08 ? "click" : active <= 0.35 ? "pop" : "hit";
  }
  if (m.shape === "swell") return m.seconds <= 3 ? "whoosh" : "other";
  return "other";
}

// ------------------------------------------------------------------ indexing

export interface SoundIndexOptions {
  source: SoundSource;
  license: string;
  origin: string;
  /** Write <dir>/index.json (default true). */
  write?: boolean;
  /** A note for every file's provenance, or per file (relative path). */
  note?: string | ((relativePath: string) => string | undefined);
  ffmpegPath?: string;
}

export interface SoundIndexFile {
  format: "layerstage.sound-index";
  version: 1;
  indexed_at: string;
  source: SoundSource;
  origin: string;
  license: string;
  method: string;
  /** `file` is relative to the folder of index.json, with forward slashes. */
  sounds: SoundAsset[];
}

const INDEX_METHOD = "Decoded with FFmpeg to mono 32 kHz; impact = loudest 10 ms RMS window (1 ms steps), or the late peak of a sound that climbs to it (riser); categories from file-name keywords, else the envelope.";

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

async function audioFiles(dir: string, limit = 2000): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string) => {
    for (const e of (await readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= limit) return;
      if (e.name.startsWith(".") || e.name === "__MACOSX") continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && AUDIO_EXTENSIONS.includes(path.extname(e.name).toLowerCase())) out.push(full);
    }
  };
  await walk(dir);
  return out;
}

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "sound";

/** Why a file may not be used without asking, or undefined. */
export function musicBlock(label: string, seconds: number): string | undefined {
  return seconds > MUSIC_SECONDS || /type\s*beat/i.test(label) ? MUSIC_BLOCK_REASON : undefined;
}

/** Measures, classifies and hashes every sound file in a folder (and its subfolders). Writes <dir>/index.json. */
export async function indexSoundFolder(dir: string, opts: SoundIndexOptions): Promise<SoundAsset[]> {
  const root = path.resolve(dir);
  const files = await audioFiles(root);
  const taken = new Set<string>();
  const sounds: SoundAsset[] = [];
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const label = path.basename(file, path.extname(file));
    let id = slug(label);
    if (taken.has(id)) id = slug(`${path.basename(path.dirname(file))}-${label}`);
    for (let n = 2; taken.has(id); n++) id = `${slug(label).slice(0, 55)}-${n}`;
    taken.add(id);
    const note = typeof opts.note === "function" ? opts.note(rel) : opts.note;
    const provenance = { origin: opts.origin, license: opts.license, sha256: await sha256File(file), ...(note ? { note } : {}) };
    try {
      const m = await measureSound(file, opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {});
      const category = classifySound(label, m);
      const blocked = m.shape === "silent" ? "the file is silent" : musicBlock(label, m.seconds);
      sounds.push({
        id,
        file,
        label,
        category,
        seconds: m.seconds,
        impact: category === "riser" && m.shape !== "riser" ? m.late_peak : m.impact,
        peak_db: m.peak_db,
        loudness_db: m.loudness_db,
        attack_ms: Math.round(m.attack_ms),
        source: opts.source,
        provenance,
        usable: !blocked,
        ...(blocked ? { blocked_reason: blocked } : {}),
      });
    } catch (error) {
      sounds.push({ id, file, label, category: classifySound(label), seconds: 0, impact: 0, source: opts.source, provenance, usable: false, blocked_reason: `could not be decoded: ${(error as Error).message.split("\n")[0]!.slice(0, 200)}` });
    }
  }
  if (opts.write !== false) {
    const index: SoundIndexFile = { format: "layerstage.sound-index", version: 1, indexed_at: nowIso(), source: opts.source, origin: opts.origin, license: opts.license, method: INDEX_METHOD, sounds: sounds.map((s) => ({ ...s, file: path.relative(root, s.file).split(path.sep).join("/") })) };
    await writeAtomic(path.join(root, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
  }
  return sounds;
}

/** The sounds of a folder's index.json with absolute file paths, or undefined when it has none. */
export async function readSoundIndex(dir: string): Promise<SoundAsset[] | undefined> {
  const root = path.resolve(dir);
  const raw = await readFile(path.join(root, "index.json"), "utf8").catch(() => undefined);
  if (raw === undefined) return undefined;
  const index = JSON.parse(raw.replace(/^\uFEFF/, "")) as Partial<SoundIndexFile>;
  if (index.format !== "layerstage.sound-index" || !Array.isArray(index.sounds)) throw new Error(`${path.join(root, "index.json")} is not a LayerStage sound index`);
  return index.sounds.map((s) => {
    const file = path.resolve(root, s.file);
    if (!insideDir(file, root)) throw new Error(`Sound index entry "${s.id}" points outside ${root}`);
    return { ...s, file };
  });
}

let bundledCache: Map<string, Promise<SoundAsset[]>> | undefined;

/** The bundled CC0 sounds (@layerstage/sfx), measured, as the "bundled" source. Ids are their project asset ids (sound-<id>). */
export function bundledSoundLibrary(options: { dir?: string; ffmpegPath?: string } = {}): Promise<SoundAsset[]> {
  const dir = options.dir ?? sfxDir();
  if (!dir) return Promise.reject(new Error("The sound library was not found. Set LAYERSTAGE_SFX_DIR to the folder with catalog.json."));
  bundledCache ??= new Map();
  // In the desktop app (which always sets LAYERSTAGE_AVOID_SOUNDS) retired sounds such as the whooshes are left out.
  const offered = process.env.LAYERSTAGE_AVOID_SOUNDS !== undefined;
  const key = `${dir}|${offered}`;
  let cached = bundledCache.get(key);
  if (!cached) {
    cached = (async () => {
      const out: SoundAsset[] = [];
      for (const s of offered ? OFFERED_SFX : SFX_LIBRARY) {
        const file = path.join(dir, s.file);
        const m = await measureSound(file, options.ffmpegPath ? { ffmpegPath: options.ffmpegPath } : {});
        const category = classifySound(s.id, m);
        out.push({ id: soundAssetId(s), file, label: s.label, category, seconds: m.seconds, attack_ms: Math.round(m.attack_ms), impact: category === "riser" && m.shape !== "riser" ? m.late_peak : m.impact, peak_db: m.peak_db, loudness_db: m.loudness_db, source: "bundled", provenance: { origin: "LayerStage bundled sound (synthesised by scripts/make-sfx.mjs)", license: SFX_LICENSE }, usable: true });
      }
      return out;
    })();
    cached.catch(() => bundledCache?.delete(dir));
    bundledCache.set(key, cached);
  }
  return cached;
}

// ------------------------------------------------------------------ archives

export interface SoundArchiveImport {
  dir: string;
  index_file: string;
  archive: { file: string; sha256: string; entries: number; bytes: number };
  license: string;
  /** Licence or readme files found in the archive, relative to dir. */
  licence_files: string[];
  extracted: string[];
  /** Entries saved under another name because theirs is not valid on this system. */
  renamed: { from: string; to: string }[];
  failed: { entry: string; reason: string }[];
  sounds: SoundAsset[];
}

function tarCommand(): string {
  if (process.platform === "win32") {
    // Windows' own bsdtar reads zip files; a GNU tar from Git or MSYS earlier on PATH does not.
    const own = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
    return existsSync(own) ? own : "tar";
  }
  return "tar";
}

function runTar(args: string[], maxBytes = 64 * 1024 * 1024): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(tarCommand(), args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => {
      size += c.length;
      if (size > maxBytes) child.kill("SIGKILL");
      else chunks.push(c);
    });
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-4000)));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: size > maxBytes ? -2 : (code ?? -1), stdout: Buffer.concat(chunks), stderr }));
  });
}

const CP1252: Record<number, string> = { 0x80: "€", 0x82: "‚", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ" };

/**
 * tar prints names in the system's encoding: UTF-8 on macOS and Linux, the
 * ANSI code page on Windows (Windows-1252 for Western languages). Other code
 * pages give a garbled but still extractable name.
 */
function decodeName(raw: string): string {
  const bytes = Buffer.from(raw, "latin1");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return [...raw].map((c) => CP1252[c.charCodeAt(0)] ?? c).join("");
  }
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** True when `child` is `dir` or inside it (case-insensitive on Windows and macOS). */
function insideDir(child: string, dir: string): boolean {
  const fold = (p: string) => (process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p);
  const rel = path.relative(fold(dir), fold(child));
  return !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** A path segment that is valid on this system. */
function safeSegment(seg: string): string {
  let s = seg.replace(/[\u0000-\u001f]/g, "_");
  if (process.platform === "win32") {
    s = s.replace(/[<>:"|?*\\]/g, "_").replace(/[ .]+$/, "");
    if (RESERVED.test(s)) s = `_${s}`;
  }
  return s || "_";
}

interface ArchiveEntry {
  /** Name as tar prints it, one character per byte. */
  raw: string;
  name: string;
  size?: number;
}

async function listArchive(zip: string): Promise<ArchiveEntry[]> {
  const verbose = await runTar(["-tvf", zip]);
  if (verbose.code !== 0) throw new Error(`Could not read ${path.basename(zip)} as an archive${verbose.stderr.trim() ? `: ${verbose.stderr.trim().split("\n")[0]}` : ""}. On Linux, install bsdtar (libarchive-tools) to read zip files.`);
  const lines = verbose.stdout.toString("latin1").split(/\r?\n/).filter(Boolean);
  const re = /^([-dlbcps][-rwxsStT]{9})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S{3}\s+\d{1,2}\s+(?:\d{1,2}:\d{2}|\d{4})\s(.*)$/;
  const parsed = lines.map((l) => re.exec(l));
  if (parsed.every(Boolean)) return parsed.filter((m) => !m![1]!.startsWith("d") && !m![3]!.endsWith("/")).map((m) => ({ raw: m![3]!, name: decodeName(m![3]!), size: Number(m![2]) }));
  const plain = await runTar(["-tf", zip]);
  return plain.stdout
    .toString("latin1")
    .split(/\r?\n/)
    .filter((l) => l && !l.endsWith("/"))
    .map((raw) => ({ raw, name: decodeName(raw) }));
}

const LICENCE_NAME = /^(licen[cs]e|copying|readme|read me|credits|attribution|terms)([ ._-].*)?$/i;

function licenceFromText(text: string): string | undefined {
  if (/\bCC[- ]?BY[- ]?NC\b|non[- ]?commercial/i.test(text)) return "non-commercial licence (CC BY-NC or similar)";
  if (/\bCC0\b|creative commons zero|public domain dedication/i.test(text)) return "CC0-1.0";
  if (/\bCC[- ]?BY\b|creative commons attribution/i.test(text)) return "CC BY (credit required)";
  if (/royalty[- ]free/i.test(text)) return "royalty-free (terms in the licence file)";
  if (/\bMIT License\b/i.test(text)) return "MIT";
  return undefined;
}

/**
 * Extracts a zip of sounds with tar (Windows' bsdtar reads zip), records the
 * archive's licence or readme files (none: the licence is unknown), then
 * indexes the folder. Entries whose names are not valid here (a folder name
 * ending in a space, a quote) are extracted one by one under a safe name.
 */
export async function importSoundArchive(zipPath: string, destDir: string, opts: { source: SoundSource; origin: string; license?: string; ffmpegPath?: string; maxBytes?: number }): Promise<SoundArchiveImport> {
  const zip = path.resolve(zipPath);
  const dest = path.resolve(destDir);
  const maxBytes = opts.maxBytes ?? 2 * 1024 * 1024 * 1024;
  const sha256 = await sha256File(zip);
  const entries = await listArchive(zip);
  if (entries.length > 5000) throw new Error(`${path.basename(zip)} has ${entries.length} files; at most 5000 can be imported at once`);
  const bytes = entries.reduce((t, e) => t + (e.size ?? 0), 0);
  if (bytes > maxBytes) throw new Error(`${path.basename(zip)} unpacks to ${Math.round(bytes / 1024 / 1024)} MB, more than ${Math.round(maxBytes / 1024 / 1024)} MB`);
  await mkdir(dest, { recursive: true });
  const destReal = await realpath(dest);
  // Fast path: everything at once. Entries it could not write are retried below.
  await runTar(["-xf", zip, "-C", dest]);

  const extracted: string[] = [];
  const renamed: SoundArchiveImport["renamed"] = [];
  const failed: SoundArchiveImport["failed"] = [];
  for (const e of entries) {
    const segs = e.name.split("/").filter((s) => s !== "" && s !== ".");
    if (!segs.length || segs.includes("..") || /^[a-zA-Z]:/.test(e.name) || e.name.startsWith("/") || e.name.includes("\\")) {
      failed.push({ entry: e.name, reason: "unsafe path in the archive; skipped" });
      continue;
    }
    if (segs[0] === "__MACOSX" || segs.at(-1) === ".DS_Store") continue;
    const safe = segs.map(safeSegment);
    const target = path.join(dest, ...safe);
    const rel = safe.join("/");
    if (!insideDir(target, dest) || target === dest) {
      failed.push({ entry: e.name, reason: "unsafe path in the archive; skipped" });
      continue;
    }
    const done = () => {
      extracted.push(rel);
      if (rel !== segs.join("/")) renamed.push({ from: e.name, to: rel });
    };
    const have = await stat(target).catch(() => undefined);
    if (have?.isFile() && (e.size === undefined || have.size === e.size)) {
      done();
      continue;
    }
    // Never write through a link the archive may have created.
    await mkdir(path.dirname(target), { recursive: true });
    const parent = await realpath(path.dirname(target));
    if (!insideDir(parent, destReal)) {
      failed.push({ entry: e.name, reason: "its folder is a link out of the destination; skipped" });
      continue;
    }
    // One entry to stdout, matched with a pattern: bytes tar cannot be given on the command line become "?".
    const patterns = [e.raw.replace(/[^\x20-\x7e]|[*?[\]\\]/g, "?"), e.raw.replace(/(?:[^\x20-\x7e]|[*?[\]\\])+/g, "*")];
    let saved = false;
    let reason = "";
    for (const pattern of [...new Set(patterns)]) {
      const r = await runTar(["-xOf", zip, pattern], Math.min(maxBytes, 1024 * 1024 * 1024));
      if (r.code !== 0) {
        reason = r.stderr.trim().split("\n")[0] ?? `tar exited ${r.code}`;
        continue;
      }
      if (e.size !== undefined && r.stdout.length !== e.size) {
        reason = `extracted ${r.stdout.length} bytes, expected ${e.size}`;
        continue;
      }
      await writeFile(target, r.stdout);
      saved = true;
      break;
    }
    if (!saved) {
      failed.push({ entry: e.name, reason: reason || "could not be extracted" });
      continue;
    }
    done();
  }

  const licence_files = extracted.filter((rel) => LICENCE_NAME.test(path.basename(rel)) && !AUDIO_EXTENSIONS.includes(path.extname(rel).toLowerCase()));
  const found: string[] = [];
  for (const rel of licence_files) {
    const ext = path.extname(rel).toLowerCase();
    const text = ["", ".txt", ".md", ".html", ".htm", ".rtf"].includes(ext) ? (await readFile(path.join(dest, rel), "utf8").catch(() => "")).slice(0, 16_000) : "";
    found.push(`${licenceFromText(text) ?? "see the licence file"} (${rel})`);
  }
  const license = opts.license ?? (found.length ? found.join("; ") : NO_LICENCE_FILE);
  const renamedTo = new Map(renamed.map((r) => [r.to, r.from]));
  const archiveNote = `from archive ${path.basename(zip)} (sha256 ${sha256.slice(0, 16)})`;
  const sounds = await indexSoundFolder(dest, {
    source: opts.source,
    origin: opts.origin,
    license,
    note: (rel) => (renamedTo.has(rel) ? `${archiveNote}; saved as ${rel} because "${renamedTo.get(rel)}" is not a valid name here` : archiveNote),
    ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}),
  });
  return { dir: dest, index_file: path.join(dest, "index.json"), archive: { file: zip, sha256, entries: entries.length, bytes }, license, licence_files, extracted, renamed, failed, sounds };
}

// ------------------------------------------------------------------ checking a render

export interface SyncMeasurement {
  id: string;
  sound?: string;
  anchor_t: number;
  found: boolean;
  /** Where the loudest 10 ms nearest the anchor is, seconds (the same measure as a sound's impact). */
  measured_t?: number;
  /** measured_t - anchor_t, ms. Negative: the hit comes early. */
  offset_ms?: number;
  /** Steepest rise before that peak, relative to the anchor, ms. */
  onset_ms?: number;
  /** Peak level over the quietest tenth of the search window, dB. Near 0: no clear peak there. */
  prominence_db?: number;
  within_frame: boolean;
  note?: string;
}

export interface SyncReport {
  file: string;
  fps: number;
  window_ms: number;
  method: string;
  placements: SyncMeasurement[];
  summary: { count: number; found: number; median_abs_ms: number | null; max_abs_ms: number | null; within_half_frame: number; within_frame: number; frame_ms: number };
}

/**
 * Measures a rendered mix or sound-effects stem near each placement's anchor
 * (±120 ms by default): the loudest 10 ms nearest the anchor, and how far it is
 * from the anchor. `offset` is where the composition's 0 is in the file.
 */
export async function verifyRenderedSync(audioFile: string, placements: { id: string; anchor_t: number; sound?: string }[], opts: { fps?: number; window_ms?: number; offset?: number; ffmpegPath?: string } = {}): Promise<SyncReport> {
  const fps = opts.fps ?? 30;
  const windowMs = opts.window_ms ?? 120;
  const offset = opts.offset ?? 0;
  const last = Math.max(0, ...placements.map((p) => p.anchor_t));
  const samples = await decodeAudioMono(audioFile, RATE, Math.ceil(last + offset + 2), opts.ffmpegPath);
  const rms = soundEnvelope(samples, RATE);
  const frameMs = 1000 / fps;
  const W = Math.round(windowMs / 1000 / HOP);
  const rows: SyncMeasurement[] = placements.map((p) => {
    const kA = Math.round((p.anchor_t + offset) / HOP);
    const lo = Math.max(1, kA - W);
    const hi = Math.min(rms.length - 2, kA + W);
    const base = { id: p.id, ...(p.sound ? { sound: p.sound } : {}), anchor_t: p.anchor_t };
    if (hi <= lo) return { ...base, found: false, within_frame: false, note: "the anchor is past the end of the file" };
    const top = peakIndex(rms, lo, hi);
    const M = rms[top]!;
    if (M < 10 ** (-70 / 20)) return { ...base, found: false, within_frame: false, note: "silence around the anchor" };
    // Local peaks within 6 dB of the loudest; the one nearest the anchor wins.
    let best = -1;
    for (let k = lo; k <= hi; k++) {
      if (rms[k]! < M * 0.5 || rms[k]! < rms[k - 1]! || rms[k]! < rms[k + 1]!) continue;
      const k2 = peakIndex(rms, Math.max(lo, k - 3), Math.min(hi, k + 3));
      if (best < 0 || Math.abs(k2 - kA) < Math.abs(best - kA)) best = k2;
    }
    const edge = best < 0;
    if (edge) best = top;
    const sorted = rms.slice(lo, hi + 1).sort();
    const floor = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
    let steep = best;
    let rise = -Infinity;
    for (let k = Math.max(lo + 5, best - W); k <= best; k++) {
      const d = db(rms[k]!) - db(rms[k - 5]!);
      if (d > rise) {
        rise = d;
        steep = k;
      }
    }
    const measured = best * HOP - offset;
    const offset_ms = Math.round((measured - p.anchor_t) * 10000) / 10;
    const prominence_db = r1(db(rms[best]!) - db(floor));
    return {
      ...base,
      found: true,
      measured_t: r3(measured),
      offset_ms,
      onset_ms: Math.round((steep * HOP - offset - p.anchor_t) * 10000) / 10,
      prominence_db,
      within_frame: Math.abs(offset_ms) <= frameMs,
      ...(edge ? { note: `the level keeps rising to the edge of the ±${windowMs} ms window; the sound may be further off` } : prominence_db < 1 ? { note: "no clear peak here (a riser's body or a dense mix); the offset is the loudest point" } : {}),
    };
  });
  const abs = rows.filter((r) => r.found).map((r) => Math.abs(r.offset_ms!)).sort((a, b) => a - b);
  const median = abs.length ? (abs.length % 2 ? abs[(abs.length - 1) / 2]! : (abs[abs.length / 2 - 1]! + abs[abs.length / 2]!) / 2) : null;
  return {
    file: audioFile,
    fps,
    window_ms: windowMs,
    method: "Mono 32 kHz decode; RMS of 10 ms windows every 1 ms; within the window, the local peak within 6 dB of the loudest that is nearest the anchor. Same measure as the sounds' impact.",
    placements: rows,
    summary: { count: rows.length, found: abs.length, median_abs_ms: median === null ? null : r1(median), max_abs_ms: abs.length ? r1(abs.at(-1)!) : null, within_half_frame: abs.filter((a) => a <= frameMs / 2).length, within_frame: abs.filter((a) => a <= frameMs).length, frame_ms: r1(frameMs) },
  };
}
