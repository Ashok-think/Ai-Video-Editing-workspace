/**
 * Studio reel proofs: two reels built from a spec through the studio_reel_build MCP tool.
 *
 *   A  Demo A again from a spec: "7 AI tools that transform video editing" (25 s), with Demo A's
 *      narration, transcript, music and beat grid, NASA pictures and the person's sound library.
 *   B  "3 habits of editors who finish fast" (about 20 s): narration spoken on this computer
 *      (Kokoro af_heart), music { mood: "upbeat" }, text-only templates.
 *
 * Run from the repository root (the desktop app must be built for its scene renderer):
 *   pnpm exec tsx scripts/studio-reel-proof/run.ts --proof a|b|both [--out <folder>] [--plan] [--smoke]
 *   --plan   prints the plan (segments, subshots, captions, sounds, problems) without building
 *   --smoke  checks the Studio tools in the built MCP server over stdio
 *   --b-narration <file> --b-transcript <file>  use timed narration for proof B when Kokoro is unavailable
 * Inputs: --research (default C:/LayerStage/research): demo-a/, nasa/<id>.jpg, sfx-library/.
 */
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseProject, type Asset } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { ProjectStore, bundledSoundLibrary, readSoundIndex } from "@layerstage/engine";
import { copyFile } from "node:fs/promises";
import { checkReelSpec, eventSound, planReel, summarizeReelPlan, type FocusBox, type ReelSpec } from "../../packages/engine/src/studio-reel.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const desktop = path.join(root, "apps/desktop");
const electron = path.join(desktop, "node_modules/electron/dist", process.platform === "win32" ? "electron.exe" : "electron");
const log = (s: string) => process.stdout.write(`- ${s}\n`);

const { values: args } = parseArgs({ options: { proof: { type: "string", default: "both" }, research: { type: "string", default: "C:/LayerStage/research" }, out: { type: "string" }, "out-root": { type: "string", default: "C:/LayerStage/Studio-Proof" }, plan: { type: "boolean", default: false }, smoke: { type: "boolean", default: false }, "b-narration": { type: "string" }, "b-transcript": { type: "string" } } });
const RS = path.resolve(args.research!);
const DA = path.join(RS, "demo-a");

interface NasaRecord {
  id: string;
  title: string;
  secondary_creator: string | null;
  page: string;
}

async function specA(): Promise<ReelSpec> {
  const prov = JSON.parse(await readFile(path.join(root, "scripts/mars-reel/nasa-provenance.json"), "utf8")) as NasaRecord[];
  const nasa = (id: string, focus?: FocusBox) => {
    const p = prov.find((x) => x.id === id);
    if (!p) throw new Error(`No provenance for ${id}`);
    return { file: path.join(RS, "nasa", `${id}.jpg`), license: "NASA imagery: not copyrighted in the US (NASA media usage guidelines); credit given", author: p.secondary_creator ?? "NASA", source_url: p.page, ...(focus ? { focus } : {}) };
  };
  return {
    title: "7 AI tools that transform video editing",
    duration: 25,
    narration: { file: path.join(DA, "narration.wav"), origin: "Generated on this computer with Kokoro-82M (voice af_heart, speed 1.1); loudness normalised to -16 LUFS with FFmpeg", license: "Kokoro-82M weights Apache-2.0; output free to use" },
    transcript: JSON.parse(await readFile(path.join(DA, "narration.transcript.json"), "utf8")),
    music: { file: path.join(DA, "music.wav"), grid: path.join(DA, "music.grid.json"), origin: "Original music bed synthesised by LayerStage (packages/engine/python/beatbed.py, 120 BPM, seed 7); no samples", license: "CC0-1.0" },
    look: { accent: "#c6ff3d", theme: "midnight", display_font: "space-grotesk-bold.ttf", body_font: "dm-sans-bold.ttf", grade: "none" },
    captions: { style: "pop" },
    sfx: { library_dir: path.join(RS, "sfx-library"), density: "mid" },
    segments: [
      { id: "hook", template: "hook-title", title: "Editing used to take hours.", number: 7, body: "AI tools make it minutes.", emphasis: ["hours", "minutes"] },
      { id: "captions", template: "device-captions", at: "One, auto captions", number: 1, title: "Auto captions", emphasis: ["every"] },
      { id: "text-edit", template: "transcript-edit", at: "Two, edit video", number: 2, title: "Edit by text", kicker: "interview.mp4 — transcript", items: ["So here is the idea.", "~Um, you know, basically,", "you edit the words,", "and the cut follows."], emphasis: ["editing", "text"] },
      { id: "cutout", template: "cutout-reveal", at: "Three, remove", number: 3, title: "Remove background", images: [nasa("PIA00407")], items: ["No green screen", "One click"], emphasis: ["remove", "background"] },
      { id: "voice", template: "voice-wave", at: "Four, an AI voice", number: 4, kicker: "AI voice", title: "Any language.", items: ["English", "Español", "Français", "Deutsch"], emphasis: ["voice", "language"] },
      { id: "reframe", template: "reframe", at: "Five, auto reframe", number: 5, title: "Auto reframe", images: [nasa("PIA24542", [57, 16, 30, 80])], items: ["16:9", "9:16"], emphasis: ["reframe", "vertical"] },
      { id: "broll", template: "search-grid", at: "Six, b-roll", number: 6, title: "Smart B-roll", body: "mars rover", images: ["PIA24542", "PIA23240", "PIA07371", "PIA19400", "PIA25351", "PIA24461"].map((id) => nasa(id)), emphasis: ["finds", "itself"] },
      { id: "beats", template: "beat-timeline", at: "Seven, cuts", number: 7, kicker: "Beat-synced cuts", title: "On the beat.", images: ["PIA25171", "PIA16112", "PIA24461", "PIA15292"].map((id) => nasa(id)), emphasis: ["land", "beat"] },
      { id: "cta", template: "cta-lockup", at: "Now you just direct", body: "Now you just direct.", title: "LayerStage", kicker: "AI Creative Studio", items: ["Captions", "Voice", "Reframe", "B-roll", "Beat cuts"], emphasis: ["direct"] },
    ],
  };
}

function specB(): ReelSpec {
  return {
    title: "3 habits of editors who finish fast",
    narration: {
      text: "Three habits of editors who finish fast. One: cut the first draft long, then trim it in a single pass. Two: name every clip the moment you import it. Three: export a rough version before lunch. Ship it, then make it better.",
      voice: "af_heart",
      speed: 1.1,
    },
    music: { mood: "upbeat", seed: 11 },
    look: { theme: "midnight", accent: "#ffb547", display_font: "space-grotesk-bold.ttf", body_font: "dm-sans-bold.ttf" },
    captions: { style: "pop" },
    sfx: { density: "mid" },
    segments: [
      { id: "hook", template: "hook-title", title: "Editors who finish fast", kicker: "3 habits", number: 3, body: "habits. Steal them.", emphasis: ["fast"] },
      { id: "one", template: "list-badge", at: "One: cut the first draft long", number: 1, kicker: "Cut long", title: "Cut the first draft long", body: "Then trim it in a single pass.", emphasis: ["long", "single"] },
      { id: "two", template: "chips-list", at: "Two: name every clip", number: 2, kicker: "Name it", title: "Name every clip on import", items: ["Name", "Every clip", "On import"] },
      { id: "three", template: "stat-counter", at: "Three: export a rough version", kicker: "Habit 3", stat: { value: 1, suffix: " rough cut", label: "exported before lunch" }, title: "Export early", emphasis: ["rough", "lunch"] },
      { id: "cta", template: "cta-lockup", at: "Ship it", body: "Ship it, then make it better.", title: "Finish fast", kicker: "Save this for your next edit", items: ["Cut long", "Name clips", "Export early"], emphasis: ["better"] },
    ],
  };
}

async function newReelProject(out: string, title: string, seconds: number) {
  const exampleDir = path.join(root, "examples/launch-kit");
  const example = parseProject(JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(out, "assets"), { recursive: true });
  for (const [, a] of [fonts.heading, fonts.body]) for (const rel of [a.path, a.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(exampleDir, rel), path.join(out, rel));
  return ProjectStore.create(out, newProject({ kind: "video", format: "9:16", name: title, seconds: Math.ceil(seconds), fonts }));
}

/** Plans proof A from the inputs without building (the transcript and grid are read as the build reads them). */
async function dryRunA() {
  const spec = await specA();
  const check = checkReelSpec(spec);
  if (!check.ok) throw new Error(check.problems.map((p) => p.message).join("\n"));
  const raw = spec.transcript as { duration: number; segments: { words: { word: string; start: number; end: number }[] }[] };
  const words = raw.segments.flatMap((s) => s.words).map((w) => ({ text: w.word.trim(), start: w.start, end: w.end }));
  const grid = JSON.parse(await readFile(path.join(DA, "music.grid.json"), "utf8")) as { bpm: number; beats: number[]; downbeats: number[]; stinger: number; drop: number };
  const dir = path.join(RS, "sfx-library");
  const library = [...((await readSoundIndex(dir)) ?? []).filter(eventSound), ...(await bundledSoundLibrary())];
  const plan = planReel(spec, { words, timing: "measured", narration_seconds: raw.duration, music: grid, library });
  const sum = summarizeReelPlan(plan);
  process.stdout.write(`${JSON.stringify({ stats: sum.stats, segments: sum.segments, problems: sum.problems, notes: sum.notes, captions: sum.captions, sound: sum.sound }, null, 1)}\n`);
}

async function connect(dir: string) {
  const client = new Client({ name: "studio-reel-proof", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [path.join(root, "packages/mcp-server/dist/server.js"), "--project", dir],
    env: { ...process.env, LAYERSTAGE_IMPORT_DIRS: [RS, ...(args["b-narration"] ? [path.dirname(path.resolve(args["b-narration"]))] : [])].join(path.delimiter), LAYERSTAGE_SCENE_RENDERER: JSON.stringify([electron, desktop]) } as Record<string, string>,
    stderr: "inherit",
  }));
  return client;
}

async function smoke() {
  const dir = path.join(path.resolve(args["out-root"]!), `smoke-${Date.now().toString(36)}`);
  await newReelProject(dir, "Smoke", 25);
  const client = await connect(dir);
  try {
    const { tools } = await client.listTools();
    for (const name of ["studio_templates", "studio_reel_plan", "studio_reel_build", "studio_skills", "studio_quality_review"]) {
      if (!tools.some((t) => t.name === name)) throw new Error(`Missing tool: ${name}`);
    }
    log(`${tools.length} tools served`);
    const spec = await specA();
    const result = await client.callTool({ name: "studio_reel_plan", arguments: { spec } });
    const plan = JSON.parse(result.content.find((c) => c.type === "text")!.text!);
    if (result.isError || !plan.ok) throw new Error(JSON.stringify(plan));
    log(`studio_reel_plan: ${plan.stats.cuts_per_minute} cuts/min, ${plan.problems.length} findings`);
  } finally {
    await client.close();
  }
}

async function proof(which: "a" | "b") {
  const out = path.resolve(args.out ?? path.join(args["out-root"]!, which === "a" ? "reel-proof-a" : "reel-proof-b"));
  if (existsSync(out)) throw new Error(`${out} exists; choose a new folder with --out`);
  const spec = which === "a" ? await specA() : specB();
  if (which === "b" && (args["b-narration"] || args["b-transcript"])) {
    if (!args["b-narration"] || !args["b-transcript"]) throw new Error("Supply both --b-narration and --b-transcript.");
    spec.narration = { file: path.resolve(args["b-narration"]), origin: "Locally synthesized speech used in the reel proof", license: "Local proof audio; distribution rights not asserted" };
    spec.transcript = JSON.parse(await readFile(args["b-transcript"], "utf8"));
  }
  await newReelProject(out, spec.title, spec.duration ?? 25);
  const client = await connect(out);
  try {
    const result = await client.callTool({ name: "studio_reel_build", arguments: { spec, export: true } }, { timeout: 30 * 60_000 });
    const report = JSON.parse(result.content.find((c) => c.type === "text")!.text!);
    if (result.isError || !report.ok) throw new Error(JSON.stringify(report));
    log(JSON.stringify(report, null, 2));
  } finally {
    await client.close();
  }
}

async function main() {
  if (args.smoke) return smoke();
  if (args.plan) return dryRunA();
  const which = args.proof === "both" ? (["a", "b"] as const) : ([args.proof as "a" | "b"] as const);
  for (const w of which) {
    log(`Proof ${w.toUpperCase()}`);
    await proof(w);
  }
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
