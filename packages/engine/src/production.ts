/**
 * Production Package import and source-backed scenes.
 *
 * An agent produces a video in its workspace with the tools it chooses and
 * hands over a package (see @layerstage/core production.ts). The importer
 * keeps the whole package (sources included) in the project, imports the
 * media, renders the HTML creative scenes itself (so it can rerender them),
 * and builds a normal LayerStage composition: footage clips, creative scenes
 * as clips bound to their source, native text layers and separate audio
 * tracks. Everything goes through revision-checked patches.
 *
 * A creative scene stays source-backed: its clip records which source and
 * parameter values made it. Changing a parameter rerenders that scene only
 * (cached by source and parameter hash) and swaps the clip's asset in one
 * undoable patch. Other scenes and audio are untouched.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFile, cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  findComposition,
  resolveSceneParams,
  secondsToTicks,
  ticksPerFrame,
  targetMismatches,
  validateManifest,
  type Motion,
  type ProTarget,
  type Node,
  type PatchOp,
  ProductionManifest,
  type SceneParam,
  type TextNode,
} from "@layerstage/core";
import { motionAnimations, strategyWarnings, styleById } from "@layerstage/edits";
import { resolveProjectFont } from "./build-directed.ts";
import { importMediaFile } from "./import.ts";
import { sampleFrames } from "./analyze.ts";
import { measureSound } from "./sound-library.ts";

/** Loudness of a sound effect's active part after levelling, dBFS: about 10 dB under a narration at -16 to -18 dBFS. */
export const SFX_TARGET_DB = -27;
import { resolveInside } from "./paths.ts";
import type { ProjectStore } from "./store.ts";
import { copySceneTextEvidence } from "./scene-text-evidence.ts";

export const PRODUCTIONS_DIR = "creative/productions";
export const SCENE_CACHE_DIR = "creative/cache";

export interface SceneRenderJob {
  root: string;
  entry: string;
  params: Record<string, unknown>;
  width: number;
  height: number;
  fps: number;
  duration: number;
  out: string;
  poster?: { at: number; file: string };
  text_review?: false | { samples?: number; frames?: number[]; min_text_px?: number };
}

export interface SceneRenderOutcome {
  ok: boolean;
  frames: number;
  ms: number;
  error?: string;
  blocked: string[];
  text_review?: string;
  text_review_error?: string;
}

/** The sandboxed renderer command: LAYERSTAGE_SCENE_RENDERER is a JSON array (set by the desktop app for its MCP servers and agents). */
export function sceneRendererCommand(): string[] | undefined {
  const raw = process.env.LAYERSTAGE_SCENE_RENDERER;
  if (!raw) return undefined;
  try {
    const cmd = JSON.parse(raw) as unknown;
    return Array.isArray(cmd) && cmd.length && cmd.every((c) => typeof c === "string") ? (cmd as string[]) : undefined;
  } catch {
    return undefined;
  }
}

let sceneRenderQueue: Promise<unknown> = Promise.resolve();

/** A workspace client renders one full-resolution scene at a time. */
export function renderSceneProcess(job: SceneRenderJob, options: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<SceneRenderOutcome> {
  const next = sceneRenderQueue.then(() => runSceneProcess(job, options));
  sceneRenderQueue = next.catch(() => undefined);
  return next;
}

/** Renders in a separate sandboxed process and stops it on timeout or abort. */
async function runSceneProcess(job: SceneRenderJob, options: { timeoutMs?: number; signal?: AbortSignal }): Promise<SceneRenderOutcome> {
  if (options.signal?.aborted) return { ok: false, frames: 0, ms: 0, error: "Cancelled", blocked: [] };
  const cmd = sceneRendererCommand();
  if (!cmd) return { ok: false, frames: 0, ms: 0, error: "The scene renderer is not available here: start this from the LayerStage app (it sets LAYERSTAGE_SCENE_RENDERER).", blocked: [] };
  const file = path.join(os.tmpdir(), `layerstage-scene-${randomBytes(6).toString("hex")}.json`);
  await writeFile(file, JSON.stringify(job));
  // Never the Node mode: the renderer needs Chromium.
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(cmd[0]!, [...cmd.slice(1), "--render-scene", file], { stdio: ["ignore", "ignore", "pipe"], env, windowsHide: true });
  let err = "";
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-3000)));
  child.on("error", (error) => { err = error.message; });
  const kill = () => child.kill("SIGKILL");
  options.signal?.addEventListener("abort", kill, { once: true });
  const timer = setTimeout(kill, options.timeoutMs ?? 10 * 60_000);
  await new Promise((r) => child.on("close", r));
  clearTimeout(timer);
  options.signal?.removeEventListener("abort", kill);
  try {
    return JSON.parse(await readFile(`${file}.result.json`, "utf8")) as SceneRenderOutcome;
  } catch {
    return { ok: false, frames: 0, ms: 0, error: options.signal?.aborted ? "Cancelled" : `The renderer stopped without a result${err.trim() ? `: ${err.trim().slice(-500)}` : ""}`, blocked: [] };
  } finally {
    await rm(file, { force: true });
    await rm(`${file}.result.json`, { force: true });
  }
}

/** What a scene clip is bound to. Stored in creative/productions/<id>/bindings.json. */
export interface SceneBinding {
  scene_id: string;
  node_id: string;
  composition_id: string;
  name: string;
  renderer: "html" | "external";
  technique: string;
  /** Scene folder, relative to the project. */
  root: string;
  entry?: string;
  params: SceneParam[];
  /** Parameter values of each rendered asset of this scene. */
  renders: Record<string, Record<string, string | number | boolean>>;
  /** How the clip's asset came about, for the label. */
  origin: Record<string, "layerstage" | "agent">;
  width: number;
  height: number;
  fps: number;
  duration: number;
}

export interface ProductionBindings {
  production_id: string;
  title: string;
  producer: ProductionManifest["producer"];
  composition_id: string;
  /** Project revision the import made. */
  revision?: number;
  scenes: SceneBinding[];
  techniques?: string[];
  category?: string;
  /** Where every source file came from and what it may be used for, as the agent declared it. */
  sources?: { id: string; asset_id: string; role: string; origin?: string; license?: string; source_url?: string; author?: string; usage?: string }[];
  /** Node ids per manifest element, so later tools can find them. */
  nodes: Record<string, string>;
}

/** Cache file of one scene render: keyed by the scene source, its values and the output size, shared by import and rerender. */
async function sceneCacheFile(projectDir: string, sceneId: string, root: string, params: Record<string, unknown>, width: number, height: number, fps: number, duration: number, entry = "index.html"): Promise<{ file: string; key: string }> {
  const sorted = Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
  const key = createHash("sha256").update(await hashTree(root)).update(JSON.stringify(["html-renderer-2-text-review", entry, width, height, fps, duration, sorted])).digest("hex").slice(0, 16);
  return { file: path.join(projectDir, SCENE_CACHE_DIR, `${sceneId}-${key}.mp4`), key };
}

/**
 * Keeps an agent's check render (production_render_scene) as the cached render of that scene, so
 * production_import does not render it again when the scene is imported with the same source,
 * parameter values, size, frame rate and length.
 */
export async function cacheSceneRender(projectDir: string, sceneId: string, root: string, params: Record<string, unknown>, width: number, height: number, fps: number, duration: number, file: string, entry?: string): Promise<string> {
  const { file: out } = await sceneCacheFile(projectDir, sceneId, root, params, width, height, fps, duration, entry);
  await mkdir(path.dirname(out), { recursive: true });
  await copyFile(file, out);
  await copySceneTextEvidence(file, out, { width, height });
  return out;
}

async function hashTree(dir: string): Promise<string> {
  const h = createHash("sha256");
  const walk = async (d: string) => {
    for (const e of (await readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) h.update(path.relative(dir, p)).update(await readFile(p));
    }
  };
  await walk(dir);
  return h.digest("hex");
}

const inside = (root: string, file: string) => {
  const rel = path.relative(root, file);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

export interface ImportProductionOptions {
  actor: string;
  /** Default: renderSceneProcess. Tests and the desktop app can pass their own. */
  render?: (job: SceneRenderJob) => Promise<SceneRenderOutcome>;
  fontsDir?: string;
  sfxDir?: string;
  onProgress?: (detail: string) => void;
  /**
   * The Pro job's target. The package must match its size, frame rate and length, and the
   * timeline goes into target.composition_id: an empty composition there is replaced, a
   * missing one is created. Without a target, a new composition is added.
   */
  target?: ProTarget;
}

export interface ImportProductionResult {
  ok: boolean;
  composition_id?: string;
  production_id?: string;
  revision?: number;
  notes: string[];
  issues: string[];
  /** Where the production does not follow its creative strategy (it is still imported). */
  warnings?: string[];
  techniques?: string[];
  creative_scenes?: number;
  scenes: { id: string; node_id: string; renderer: string; rendered_by: "layerstage" | "agent"; ms?: number }[];
}

/**
 * Imports a production package folder into the project as a new video
 * composition. The package is copied into creative/productions/<id>/ first,
 * so its sources stay with the project.
 */
export async function importProduction(store: ProjectStore, packageDir: string, options: ImportProductionOptions): Promise<ImportProductionResult> {
  const notes: string[] = [];
  const src = path.resolve(packageDir);
  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse((await readFile(path.join(src, "manifest.json"), "utf8")).replace(/^\uFEFF/, ""));
  } catch (error) {
    return { ok: false, notes, issues: [`manifest.json: ${(error as Error).message}`], scenes: [] };
  }
  const v = validateManifest(manifestRaw);
  if (!v.ok) return { ok: false, notes, issues: v.issues, scenes: [] };
  const m = v.manifest;
  const target = options.target;
  if (target) {
    const wrong = targetMismatches(target, { width: m.stage.width, height: m.stage.height, fps: m.stage.fps, duration_seconds: m.duration });
    if (wrong.length) return { ok: false, notes, issues: wrong.map((w) => `The package does not match the requested video: ${w}. Rebuild it for ${target.width}×${target.height} at ${target.fps} fps, ${target.duration_seconds} s.`), scenes: [] };
    const into = findComposition(await store.reload(), target.composition_id);
    // An agent may re-import an improved package over its own earlier import; anything else is the person's work.
    const earlier = into ? (await sceneBindings(store.dir)).filter((b) => b.production.composition_id === target.composition_id && typeof b.production.revision === "number").sort((a, b) => b.production.revision! - a.production.revision!)[0] : undefined;
    const touchedByPerson = earlier ? (await store.history()).some((h) => h.revision > earlier.production.revision! && !h.actor.startsWith("mcp:") && h.compositions.includes(target.composition_id)) : true;
    const ownEarlier = Boolean(into && earlier && !touchedByPerson && into.nodes.every((n) => n.provenance?.source === "agent"));
    if (into && into.nodes.length && !ownEarlier) return { ok: false, notes, issues: [`The target composition "${target.composition_id}" is not empty; LayerStage will not overwrite the person's work.`], scenes: [] };
    if (ownEarlier) notes.push(`Replaced the earlier production in "${target.composition_id}" (undo restores it).`);
    if (into && into.kind !== "video") return { ok: false, notes, issues: [`The target composition "${target.composition_id}" is an image, not a video.`], scenes: [] };
    if (into && into.kind === "video" && into.fps.num / into.fps.den !== target.fps) return { ok: false, notes, issues: [`The target composition "${target.composition_id}" runs at ${into.fps.num / into.fps.den} fps, not ${target.fps} fps.`], scenes: [] };
  }
  // Every file the manifest names must exist inside the package.
  const missing: string[] = [];
  const named = [...m.sources.map((s) => s.path), ...m.scenes.flatMap((s) => (s.type === "creative" ? [s.source_dir, ...(s.entry ? [path.posix.join(s.source_dir, s.entry)] : []), ...(s.render ? [s.render] : [])] : []))];
  // The preview is only for comparison: a missing one is noted, not fatal.
  if (m.preview && !(await stat(path.resolve(src, m.preview)).then(() => true, () => false))) notes.push(`The preview ${m.preview} is not in the package; imported without it.`);
  for (const rel of named) {
    const p = path.resolve(src, rel);
    if (!inside(src, p) || !(await stat(p).then(() => true, () => false))) missing.push(rel);
  }
  if (missing.length) return { ok: false, notes, issues: missing.map((x) => `missing file in the package: ${x} (write it with production_write_file, copy it with production_add_media, or remove it from manifest.json, then call production_import again)`), scenes: [] };

  const pid = `${m.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "production"}-${Date.now().toString(36)}`;
  const kept = path.join(store.dir, PRODUCTIONS_DIR, pid);
  await mkdir(path.dirname(kept), { recursive: true });
  await cp(src, kept, { recursive: true });
  options.onProgress?.(`Kept the package in ${PRODUCTIONS_DIR}/${pid}`);

  // Media.
  const assetOf = new Map<string, string>();
  for (const s of m.sources) {
    const r = await importMediaFile(store, path.join(kept, s.path), { name: s.id });
    if (!r.result.ok) return { ok: false, notes, issues: [`${s.path}: ${r.result.issues[0]?.message ?? r.result.reason}`], scenes: [] };
    assetOf.set(s.id, r.asset_id);
  }
  options.onProgress?.(`Imported ${m.sources.length} source file(s)`);

  // Creative scenes: rendered here when LayerStage can rerender them later.
  const render = options.render ?? ((job: SceneRenderJob) => renderSceneProcess(job));
  const scenes: ImportProductionResult["scenes"] = [];
  const sceneAsset = new Map<string, { asset_id: string; by: "layerstage" | "agent"; params: Record<string, string | number | boolean> }>();
  for (const s of m.scenes) {
    if (s.type !== "creative") continue;
    const params = resolveSceneParams(s.params);
    let file: string | undefined;
    let by: "layerstage" | "agent" = "agent";
    let ms: number | undefined;
    if (s.renderer === "html") {
      const root = path.join(kept, s.source_dir);
      const { file: out } = await sceneCacheFile(store.dir, s.id, root, params, m.stage.width, m.stage.height, m.stage.fps, s.duration, s.entry);
      await mkdir(path.dirname(out), { recursive: true });
      options.onProgress?.(`Rendering scene "${s.name}" (${s.technique})`);
      const r = (await stat(out).then((x) => x.size > 0, () => false)) ? { ok: true, frames: 0, ms: 0, blocked: [] as string[] } : await render({ root, entry: s.entry!, params, width: m.stage.width, height: m.stage.height, fps: m.stage.fps, duration: s.duration, out });
      if (r.ok) ((file = out), (by = "layerstage"), (ms = r.ms));
      else if (s.render) notes.push(`Scene "${s.name}" could not be rendered by LayerStage (${r.error}); used the agent's render, so changing its parameters needs the renderer.`);
      else return { ok: false, notes, issues: [`scene ${s.id}: ${r.error}`], scenes };
      if (r.blocked.length) notes.push(`Scene "${s.name}" tried to load ${r.blocked.length} blocked address(es), for example ${r.blocked[0]}`);
    }
    file ??= path.join(kept, s.render!);
    await copySceneTextEvidence(file, file, { width: m.stage.width, height: m.stage.height });
    const imp = await importMediaFile(store, file, { name: `scene-${s.id}` });
    if (!imp.result.ok) return { ok: false, notes, issues: [`scene ${s.id}: ${imp.result.issues[0]?.message ?? imp.result.reason}`], scenes };
    const importedAsset = imp.result.project.assets[imp.asset_id]!;
    await copySceneTextEvidence(file, await resolveInside(store.dir, importedAsset.path), { width: importedAsset.width ?? m.stage.width, height: importedAsset.height ?? m.stage.height });
    sceneAsset.set(s.id, { asset_id: imp.asset_id, by, params });
    scenes.push({ id: s.id, node_id: "", renderer: s.renderer, rendered_by: by, ...(ms !== undefined ? { ms } : {}) });
  }

  // Fonts and sounds the texts need.
  const fonts = new Map<string, Awaited<ReturnType<typeof resolveProjectFont>>["font"]>();
  for (const name of new Set(m.texts.map((t) => t.font).filter((f): f is string => Boolean(f)))) {
    try {
      fonts.set(name, (await resolveProjectFont(store, name, options.actor, options.fontsDir)).font);
    } catch (error) {
      notes.push((error as Error).message);
    }
  }

  const project = await store.reload();
  const fps = { num: m.stage.fps, den: 1 };
  const tpf = ticksPerFrame(fps);
  const T = (s: number) => Math.round(secondsToTicks(s) / tpf) * tpf;
  const duration = Math.max(tpf, T(m.duration));
  const W = m.stage.width;
  const H = m.stage.height;
  const taken = new Set([...project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)])]);
  const fresh = (base: string) => {
    const b = base.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 56) || "node";
    let id = b;
    for (let i = 2; taken.has(id); i++) id = `${b}-${i}`;
    taken.add(id);
    return id;
  };
  const existingIndex = target ? project.compositions.findIndex((c) => c.composition_id === target.composition_id) : -1;
  const compId = target ? target.composition_id : fresh(`pro-${pid.split("-").slice(0, 3).join("-")}`);
  taken.add(compId);
  const provenance = (tool: string) => ({ source: "agent" as const, actor: options.actor.slice(0, 100), tool });
  const stage = { width: W, height: H };
  const withMotion = (node: Exclude<Node, { type: "audio" }>, motion: Motion) => {
    const anim = motionAnimations(node, motion, node.timing!.duration, fps, stage);
    if (anim.length) Object.assign(node, { motion, animations: anim });
    return node;
  };
  const nodes: Node[] = [];
  const nodeOf: Record<string, string> = {};
  const bindings: SceneBinding[] = [];
  for (const s of m.scenes) {
    const start = T(s.start);
    let len = Math.max(tpf, Math.min(duration - start, T(s.duration)));
    const id = fresh(`${compId}-${s.id}`);
    nodeOf[s.id] = id;
    const transform = { x: 0, y: 0, width: W, height: H, rotation: 0, opacity: 1 };
    const motion: Motion = { ...(s.transition_in === "fade" || s.transition_in === "dip" ? { in: { preset: "fade", seconds: 0.35 } } : s.transition_in === "zoom" ? { in: { preset: "zoom-out", seconds: 0.4 } } : s.transition_in === "slide-up" ? { in: { preset: "slide-up", seconds: 0.35 } } : {}) };
    if (s.type === "footage") {
      const assetId = assetOf.get(s.source)!;
      const asset = project.assets[assetId]!;
      const sourceStart = T(s.source_start);
      if (asset.duration && sourceStart + len > asset.duration) {
        len = Math.max(tpf, Math.floor((asset.duration - sourceStart) / tpf) * tpf);
        notes.push(`Scene ${s.id} was shortened to the end of ${s.source}.`);
      }
      if (s.move && s.move !== "none") motion.loop = { preset: s.move, seconds: len / secondsToTicks(1) };
      nodes.push(withMotion({ node_id: id, name: s.name, type: "video", asset_id: assetId, source_start: sourceStart, volume: 0, fit: "cover", transform, timing: { start, duration: len }, provenance: provenance("production_import") }, motion));
    } else {
      const a = sceneAsset.get(s.id)!;
      const asset = project.assets[a.asset_id]!;
      // A scene render has exactly duration x fps frames, but its probed length can read a frame short; a clip that runs
      // past its file holds the last frame, so only shorten when the render is really shorter (more than a frame and a half).
      if (asset.duration && len > asset.duration + Math.round(tpf * 1.5)) len = Math.max(tpf, Math.floor(asset.duration / tpf) * tpf);
      nodes.push(withMotion({ node_id: id, name: `Scene: ${s.name}`, type: "video", asset_id: a.asset_id, source_start: 0, volume: 0, fit: "cover", transform, timing: { start, duration: len }, provenance: provenance(`creative_scene:${s.id}`) }, motion));
      bindings.push({ scene_id: s.id, node_id: id, composition_id: compId, name: s.name, renderer: s.renderer, technique: s.technique, root: path.posix.join(PRODUCTIONS_DIR, pid, s.source_dir), ...(s.entry ? { entry: s.entry } : {}), params: s.params, renders: { [a.asset_id]: a.params }, origin: { [a.asset_id]: a.by }, width: W, height: H, fps: m.stage.fps, duration: s.duration });
      const sc = scenes.find((x) => x.id === s.id);
      if (sc) sc.node_id = id;
    }
  }
  const fontToken = (["font.heading", "font.body"] as const).find((t) => project.tokens[t]?.type === "font");
  const anyFont = Object.entries(project.assets).find(([, a]) => a.kind === "font")?.[0];
  for (const t of m.texts) {
    const id = fresh(`${compId}-${t.id}`);
    nodeOf[t.id] = id;
    const box = t.box ?? (t.role === "title" ? [8, 38, 84, 18] : t.role === "cta" ? [14, 70, 72, 8] : t.role === "kicker" ? [8, 33, 84, 4] : [8, 62, 84, 12]);
    const start = T(t.start);
    const font = (t.font && fonts.get(t.font)) || (fontToken ? { token: fontToken } : anyFont ? { asset_id: anyFont } : undefined);
    if (!font) return { ok: false, notes, issues: ["The project has no font for the text layers"], scenes };
    const size = t.size ?? ({ title: 120, stat: 220, cta: 64, kicker: 40, subtitle: 56, caption: 52, label: 34, quote: 80, body: 48 } as const)[t.role];
    const node: TextNode = {
      node_id: id,
      name: `${t.role[0]!.toUpperCase()}${t.role.slice(1)}: ${t.text.slice(0, 40)}`,
      type: "text",
      transform: { x: Math.round((box[0] / 100) * W), y: Math.round((box[1] / 100) * H), width: Math.max(4, Math.round((box[2] / 100) * W)), height: Math.max(4, Math.round((box[3] / 100) * H)), rotation: 0, opacity: 1 },
      timing: { start, duration: Math.max(tpf, Math.min(duration - start, T(t.duration))) },
      text: { literal: t.text },
      style: { font, size, color: t.color ?? "#ffffff", align: t.align ?? "center", vertical_align: "middle", line_height: 1.1, letter_spacing: 0, ...(t.role === "kicker" || t.role === "label" ? { text_case: "upper" as const } : {}) },
      provenance: provenance("production_import"),
    };
    if (t.style) {
      const e = styleById(t.style)?.effects(project, size);
      if (e) node.style = { ...node.style, ...(t.color ? {} : { color: e.color }), ...(e.outline ? { outline: e.outline } : {}), ...(e.shadow ? { shadow: e.shadow } : {}), ...(e.box ? { box: e.box } : {}) };
    }
    const motion: Motion = { ...(t.enter ? { in: { preset: t.enter, seconds: 0.5 } } : { in: { preset: "fade", seconds: 0.4 } }), ...(t.exit ? { out: { preset: t.exit, seconds: 0.3 } } : {}) };
    try {
      nodes.push(withMotion(node, motion));
    } catch {
      nodes.push(node);
      notes.push(`Text ${t.id}: unknown animation "${t.enter ?? t.exit}", left without animation.`);
    }
  }
  // Sound effects are levelled from their measured loudness: files differ by 20 dB or more, so a volume the agent
  // guessed is too loud for one file and inaudible for another. The agent's volumes keep their relative strength.
  const sfxLevel = new Map<string, number>();
  const sfx = m.audio.filter((a) => a.role === "sfx");
  if (sfx.length) {
    const asked = sfx.map((a) => a.volume ?? 1).sort((x, y) => x - y);
    const mid = asked[Math.floor(asked.length / 2)] || 1;
    for (const a of sfx) {
      try {
        const file = await store.assetPath(assetOf.get(a.source)!);
        const loud = (await measureSound(file)).loudness_db;
        if (!Number.isFinite(loud)) continue;
        const rel = Math.min(2, Math.max(0.5, (a.volume ?? mid) / mid));
        sfxLevel.set(a.id, Math.round(Math.min(1.5, Math.max(0.02, 10 ** ((SFX_TARGET_DB - loud) / 20) * rel)) * 1000) / 1000);
      } catch {
        // Not measurable: the agent's volume stands.
      }
    }
    if (sfxLevel.size) notes.push(`Sound effects levelled to about ${SFX_TARGET_DB} dBFS (roughly 10 dB under the voice), keeping their relative strength.`);
  }
  for (const a of m.audio) {
    const assetId = assetOf.get(a.source)!;
    const asset = project.assets[assetId]!;
    const start = T(a.start);
    const sourceStart = T(a.source_start ?? 0);
    let len = Math.max(tpf, Math.min(duration - start, T(a.duration)));
    if (asset.duration && sourceStart + len > asset.duration) len = Math.max(tpf, Math.floor((asset.duration - sourceStart) / tpf) * tpf);
    const fi = Math.min(T(a.fade_in ?? 0), Math.floor(len / 2 / tpf) * tpf);
    const fo = Math.min(T(a.fade_out ?? 0), Math.floor(len / 2 / tpf) * tpf);
    const id = fresh(`${compId}-${a.id}`);
    nodeOf[a.id] = id;
    nodes.push({ node_id: id, name: `${a.role[0]!.toUpperCase()}${a.role.slice(1)}: ${a.id}`, type: "audio", asset_id: assetId, source_start: sourceStart, volume: sfxLevel.get(a.id) ?? a.volume ?? (a.role === "music" ? 0.8 : 1), role: a.role === "narration" ? "voice" : a.role === "ambient" ? "music" : a.role, fade_in: fi, fade_out: fo, timing: { start, duration: len }, provenance: provenance("production_import") });
  }
  // Draw order: scenes at the back, text on top; audio has no order.
  const composition = { composition_id: compId, name: m.title.slice(0, 120), kind: "video" as const, fps, duration, stage: { width: W, height: H, background: "#000000" }, nodes };
  // Into an existing composition: resize it to the target and replace its (empty or the agent's own) layers,
  // so it keeps its place and id even when it is the project's only composition.
  const existing = existingIndex >= 0 ? project.compositions[existingIndex]! : undefined;
  const ops: PatchOp[] = existing
    ? [
        { op: "update_composition", composition_id: compId, set: { name: m.title.slice(0, 120), stage: { width: W, height: H, background: "#000000" }, duration } },
        ...existing.nodes.map((n): PatchOp => ({ op: "remove_node", node_id: n.node_id })),
        ...nodes.map((node): PatchOp => ({ op: "add_node", composition_id: compId, node })),
      ]
    : [{ op: "add_composition", index: 0, composition }];
  const sfxNoCue = m.audio.filter((a) => a.role === "sfx" && !a.cue).map((a) => a.id);
  const warnings = [
    ...(target ? strategyWarnings(target, m, Object.values(project.assets).some((a) => a.kind === "video" && !a.path.includes(PRODUCTIONS_DIR))) : []),
    ...(sfxNoCue.length ? [`Sound effects without a stated reason (cue): ${sfxNoCue.join(", ")}.`] : []),
  ];
  const result = await store.update(() => ops, { actor: options.actor, message: `Production "${m.title}"` });
  if (!result.ok) return { ok: false, notes, issues: result.issues.map((i) => `${i.path}: ${i.message}`), scenes };
  // Look at the pixels each scene really shows: mostly black scenes are reported (dust or light-leak textures are overlays, not shots).
  for (const n of nodes) {
    if (n.type !== "video") continue;
    const asset = result.project.assets[n.asset_id];
    if (!asset) continue;
    try {
      const file = await resolveInside(store.dir, asset.path);
      const { frames } = await sampleFrames(file, (asset.duration ?? 0) / secondsToTicks(1) || 10, W / H, { fps: 2, maxFrames: 120 });
      const from = n.source_start / secondsToTicks(1);
      const to = from + n.timing!.duration / secondsToTicks(1);
      const inRange = frames.filter((f) => f.t >= from - 0.01 && f.t <= to + 0.01);
      const dark = inRange.filter((f) => f.brightness < 0.06).length;
      if (inRange.length >= 2 && dark / inRange.length > 0.6) warnings.push(`Scene "${n.name}" is nearly black for ${Math.round((dark / inRange.length) * 100)}% of its length (at ${(n.timing!.start / secondsToTicks(1)).toFixed(1)} s). Give it a subject, or use that texture inside a brighter creative scene.`);
    } catch {
      // No FFmpeg or an unreadable file: the check is skipped.
    }
  }
  const binding: ProductionBindings = { production_id: pid, title: m.title, producer: m.producer, composition_id: compId, revision: result.revision, scenes: bindings, nodes: nodeOf, sources: m.sources.map((s) => ({ id: s.id, asset_id: assetOf.get(s.id)!, role: s.role, ...(s.origin ? { origin: s.origin } : {}), ...(s.license ? { license: s.license } : {}), ...(s.source_url ? { source_url: s.source_url } : {}), ...(s.author ? { author: s.author } : {}), usage: s.usage ?? "undeclared" })), ...(m.techniques ? { techniques: m.techniques } : {}), ...(m.category ? { category: m.category } : {}) };
  await writeFile(path.join(kept, "bindings.json"), JSON.stringify(binding, null, 2));
  return { ok: true, composition_id: compId, production_id: pid, revision: result.revision, notes, issues: [], scenes, warnings, techniques: m.techniques ?? [], creative_scenes: m.scenes.filter((s) => s.type === "creative").length };
}

/** Every scene binding in the project. */
export async function sceneBindings(projectDir: string): Promise<{ file: string; production: ProductionBindings }[]> {
  const root = path.join(projectDir, PRODUCTIONS_DIR);
  const out: { file: string; production: ProductionBindings }[] = [];
  for (const d of await readdir(root).catch(() => [] as string[])) {
    const file = path.join(root, d, "bindings.json");
    try {
      out.push({ file, production: JSON.parse(await readFile(file, "utf8")) as ProductionBindings });
    } catch {
      // Not a finished import.
    }
  }
  return out;
}

export interface SceneInfo {
  scene_id: string;
  name: string;
  renderer: "html" | "external";
  technique: string;
  producer: string;
  params: SceneParam[];
  /** Values of the clip's current render (undo-aware: read from the asset the clip shows now). */
  values: Record<string, string | number | boolean>;
  rendered_by: "layerstage" | "agent" | "unknown";
  /** Can LayerStage rerender it with new values? */
  rerenderable: boolean;
  source_files: string[];
}

export async function scenePreviewInput(store: ProjectStore, nodeId: string, values: Record<string, unknown>, seconds: number) {
  const bindings = await sceneBindings(store.dir);
  const binding = bindings.flatMap(({ production }) => production.scenes).find((item) => item.node_id === nodeId);
  if (!binding || binding.renderer !== "html" || !binding.entry) return undefined;
  const node = findComposition(store.project, binding.composition_id)?.nodes.find((item) => item.node_id === nodeId);
  if (node?.type !== "video" || !Number.isFinite(binding.fps) || binding.fps <= 0 || !Number.isFinite(binding.duration)) return undefined;
  const root = await resolveInside(store.dir, binding.root);
  const entry = await resolveInside(root, binding.entry);
  const frame = Math.min(Math.max(0, Math.round(binding.duration * binding.fps) - 1), Math.max(0, Math.round(seconds * binding.fps)));
  return {
    root, entry, frame, fps: binding.fps, width: binding.width, height: binding.height,
    params: resolveSceneParams(binding.params, { ...binding.renders[node.asset_id], ...values }),
  };
}

/** The source-backed scene a clip shows, or undefined for ordinary clips. */
export async function sceneInfo(store: ProjectStore, nodeId: string): Promise<SceneInfo | undefined> {
  for (const { production } of await sceneBindings(store.dir)) {
    const b = production.scenes.find((s) => s.node_id === nodeId);
    if (!b) continue;
    const node = findComposition(store.project, b.composition_id)?.nodes.find((n) => n.node_id === nodeId);
    const asset = node && node.type === "video" ? node.asset_id : "";
    const files: string[] = [];
    const walk = async (d: string, rel = "") => {
      for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
        if (e.isDirectory()) await walk(path.join(d, e.name), `${rel}${e.name}/`);
        else files.push(`${rel}${e.name}`);
      }
    };
    await walk(path.join(store.dir, b.root));
    return {
      scene_id: b.scene_id,
      name: b.name,
      renderer: b.renderer,
      technique: b.technique,
      producer: production.producer.agent,
      params: b.params,
      values: b.renders[asset] ?? resolveSceneParams(b.params),
      rendered_by: b.origin[asset] ?? "unknown",
      rerenderable: b.renderer === "html" && Boolean(b.entry) && Boolean(sceneRendererCommand()),
      source_files: files.slice(0, 200),
    };
  }
  return undefined;
}

/**
 * Rerenders one source-backed scene with new parameter values and points its
 * clip at the new render in one patch (undo puts the old render back). Renders
 * are cached by scene source and values, so going back to earlier values is
 * instant. Nothing else in the project changes.
 */
export async function rerenderScene(store: ProjectStore, nodeId: string, values: Record<string, unknown>, options: { actor: string; render?: (job: SceneRenderJob) => Promise<SceneRenderOutcome>; signal?: AbortSignal }): Promise<{ ok: boolean; revision?: number; cached: boolean; ms: number; error?: string; values?: Record<string, string | number | boolean> }> {
  const started = Date.now();
  const all = await sceneBindings(store.dir);
  const hit = all.find(({ production }) => production.scenes.some((s) => s.node_id === nodeId));
  if (!hit) return { ok: false, cached: false, ms: 0, error: "This clip is not a source-backed scene" };
  const b = hit.production.scenes.find((s) => s.node_id === nodeId)!;
  if (b.renderer !== "html" || !b.entry) return { ok: false, cached: false, ms: 0, error: `"${b.name}" was rendered by the agent with ${b.technique}; ask the agent to change it (Modify with AI).` };
  const params = resolveSceneParams(b.params, values);
  const root = await resolveInside(store.dir, b.root);
  await resolveInside(root, b.entry);
  const { file: out, key } = await sceneCacheFile(store.dir, b.scene_id, root, params, b.width, b.height, b.fps, b.duration, b.entry);
  let cached = await stat(out).then((s) => s.size > 0, () => false);
  if (!cached) {
    await mkdir(path.dirname(out), { recursive: true });
    const tmp = `${out}.${randomBytes(3).toString("hex")}.part.mp4`;
    const r = await (options.render ?? ((job) => renderSceneProcess(job, { ...(options.signal ? { signal: options.signal } : {}) })))({ root, entry: b.entry, params, width: b.width, height: b.height, fps: b.fps, duration: b.duration, out: tmp });
    if (!r.ok) {
      await rm(tmp, { force: true });
      await rm(`${tmp}.text-review.json`, { force: true });
      return { ok: false, cached: false, ms: Date.now() - started, error: r.error ?? "Render failed" };
    }
    await copyFile(tmp, out);
    await copySceneTextEvidence(tmp, out, { width: b.width, height: b.height });
    await rm(tmp, { force: true });
    await rm(`${tmp}.text-review.json`, { force: true });
  }
  await copySceneTextEvidence(out, out, { width: b.width, height: b.height });
  const imp = await importMediaFile(store, out, { name: `scene-${b.scene_id}-${key.slice(0, 6)}` });
  if (!imp.result.ok) return { ok: false, cached, ms: Date.now() - started, error: imp.result.issues[0]?.message ?? imp.result.reason };
  const importedAsset = imp.result.project.assets[imp.asset_id]!;
  await copySceneTextEvidence(out, await resolveInside(store.dir, importedAsset.path), { width: importedAsset.width ?? b.width, height: importedAsset.height ?? b.height });
  const result = await store.update(
    (p) => {
      const node = findComposition(p, b.composition_id)?.nodes.find((n) => n.node_id === nodeId);
      if (!node || node.type !== "video") throw new Error("The scene clip was deleted");
      const asset = p.assets[imp.asset_id]!;
      const tpf = ticksPerFrame(findComposition(p, b.composition_id)!.kind === "video" ? (findComposition(p, b.composition_id) as { fps: { num: number; den: number } }).fps : { num: 30, den: 1 });
      const len = asset.duration ? Math.min(node.timing!.duration, Math.max(tpf, Math.floor(asset.duration / tpf) * tpf)) : node.timing!.duration;
      return [{ op: "update_node", node_id: nodeId, set: { asset_id: imp.asset_id, source_start: 0, timing: { start: node.timing!.start, duration: len } } }];
    },
    { actor: options.actor, message: `Rerender scene "${b.name}"` },
  );
  if (!result.ok) return { ok: false, cached, ms: Date.now() - started, error: result.issues[0]?.message ?? result.reason };
  b.renders[imp.asset_id] = params;
  b.origin[imp.asset_id] = "layerstage";
  await writeFile(hit.file, JSON.stringify(hit.production, null, 2));
  return { ok: true, revision: result.revision, cached, ms: Date.now() - started, values: params };
}

/** Folder an agent may write a production into, inside the project. */
export async function productionWorkspace(projectDir: string, jobId?: string): Promise<string> {
  if (jobId && !/^pro-[a-z0-9-]{4,60}$/.test(jobId)) throw new Error("Invalid production job ID.");
  const creative = await resolveInside(projectDir, "creative");
  await mkdir(creative, { recursive: true });
  const workspace = await resolveInside(creative, "workspace");
  await mkdir(workspace, { recursive: true });
  const dir = await resolveInside(workspace, jobId ?? `job-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`);
  await mkdir(path.join(dir, "media"), { recursive: true });
  await mkdir(path.join(dir, "scenes"), { recursive: true });
  await mkdir(path.join(dir, "renders"), { recursive: true });
  await writeFile(path.join(dir, "README.md"), PRODUCTION_README);
  return dir;
}

export async function draftSceneSources(projectDir: string, jobId: string, seconds: number) {
  if (!/^pro-[a-z0-9-]{4,60}$/.test(jobId)) return [];
  const workspace = await resolveInside(projectDir, `creative/workspace/${jobId}`);
  const parsedManifest = await readFile(path.join(workspace, "manifest.json"), "utf8")
    .then((contents) => ProductionManifest.safeParse(JSON.parse(contents)), () => undefined).catch(() => undefined);
  const manifest = parsedManifest?.success ? parsedManifest.data : undefined;
  const directories = await readdir(path.join(workspace, "scenes"), { withFileTypes: true }).catch(() => []);
  const sources = await Promise.all(directories.filter((item) => item.isDirectory()).slice(0, 100).map(async ({ name: id }) => {
    const declared = manifest?.scenes.find((scene) => scene.type === "creative" && scene.source_dir === `scenes/${id}`);
    if (declared?.type === "creative" && declared.renderer !== "html") return undefined;
    try {
      const root = await resolveInside(workspace, `scenes/${id}`);
      const entry = await resolveInside(root, declared?.type === "creative" ? declared.entry ?? "index.html" : "index.html");
      if (!(await stat(entry)).isFile()) return undefined;
      return {
        id, name: declared?.name ?? id, duration: Math.min(seconds, declared?.duration ?? (/^direction-[ab]$/.test(id) ? 2 : seconds)),
        root, entry, params: resolveSceneParams(declared?.type === "creative" ? declared.params ?? [] : []),
      };
    } catch {
      return undefined;
    }
  }));
  return sources.filter((item) => item !== undefined);
}

export const PRODUCTION_README = `# LayerStage production workspace

Produce the video here with the tools that suit it, then call the layerstage tool
production_import with this folder. LayerStage turns it into an editable timeline.

Layout:
- manifest.json   (format "layerstage.production", version 1; see production_import's description)
- media/          footage, music, narration and sound effects you use (copy them in)
- scenes/<id>/    the source of each creative scene; for HTML scenes an index.html with its own JS/CSS/assets
  Give editable HTML or SVG elements a stable data-layerstage-id and link them to a declared parameter using data-layerstage-param. They appear in the live scene inspector. Canvas content is represented by its scene parameters.
- renders/        your renders of external scenes and of the whole video (preview.mp4)

HTML scene contract (LayerStage renders these itself, so the person can change their parameters):
- Size the page to the stage (for example 1080x1920) with a body margin of 0.
- Read parameters from location.hash: JSON.parse(decodeURIComponent(location.hash.replace(/^#params=/, ""))).
- Define window.layerstage = { duration, seek(t) } where seek(t) draws the frame at t seconds (may return a Promise).
  Without seek, CSS animations and Web Animations are paused and set to t.
- If the page loads images, fonts or data first, set window.layerstage at once with ready: a Promise that resolves when it
  can draw; LayerStage waits for it before the first frame (otherwise the first frame can come out empty).
- No network: only files inside the scene folder load. Bundle any library (GSAP, Three.js, ...) you use as a local file
  whose licence allows it.
- Deterministic: no Math.random() without a fixed seed, no Date.now() for animation.

WebGL works (software rendering): write shaders directly. Canvas 2D, SVG and CSS 3D transforms work too.

Keep titles, captions and the call to action as manifest texts (native, editable layers) rather than baking them into a scene,
and keep music, narration and each sound effect as separate audio entries.
`;

export const PRODUCTION_SPEC_SUMMARY =
  'manifest.json: { format:"layerstage.production", version:1, title, stage:{width,height,fps}, duration (s), producer:{agent,tools[]}, sources:[{id,kind:video|audio|image,path:"media/...",role:footage|music|narration|sfx|ambient|image,origin?,license?,source_url?,author?,usage?:user-supplied|original|generated|licensed|public-domain|reference-only}], scenes:[{id,name,start,duration,type:"footage",source,source_start,move?:none|push-in|pull-out|drift,transition_in?:cut|fade|dip|flash|whip|zoom|slide-up} | {id,name,start,duration,type:"creative",renderer:"html"|"external",source_dir:"scenes/<id>",entry?:"index.html",render?:"renders/<id>.mp4",technique,params:[{key,label,type:color|number|text|boolean|select,default,min?,max?,step?,options?}],transition_in?}], texts:[{id,role:title|kicker|subtitle|caption|cta|label|stat|quote|body,text,start,duration,box?:[x%,y%,w%,h%],font?,size?,color?,align?,style?,enter?,exit?}], audio:[{id,source,role:music|narration|sfx|ambient,cue? (required reason for each sfx),start,duration,source_start?,volume?,fade_in?,fade_out?}], soundtrack?:{narration?,music?,ambient?,sfx?,silences?:[{start,duration,reason}]}, techniques?:[registry ids you really used], category?, preview?:"renders/preview.mp4" (only if you rendered one), build? }';
