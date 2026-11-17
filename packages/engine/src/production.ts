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
  validateManifest,
  type Motion,
  type Node,
  type PatchOp,
  type ProductionManifest,
  type SceneParam,
  type TextNode,
} from "@layerstage/core";
import { motionAnimations, styleById } from "@layerstage/edits";
import { resolveProjectFont } from "./build-directed.ts";
import { importMediaFile } from "./import.ts";
import type { ProjectStore } from "./store.ts";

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
}

export interface SceneRenderOutcome {
  ok: boolean;
  frames: number;
  ms: number;
  error?: string;
  blocked: string[];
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

/** Renders an HTML scene in the separate sandboxed renderer process. Killed on timeout or abort. */
export async function renderSceneProcess(job: SceneRenderJob, options: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<SceneRenderOutcome> {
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
  scenes: SceneBinding[];
  /** Node ids per manifest element, so later tools can find them. */
  nodes: Record<string, string>;
}

/** Cache file of one scene render: keyed by the scene source, its values and the output size, shared by import and rerender. */
async function sceneCacheFile(projectDir: string, sceneId: string, root: string, params: Record<string, unknown>, width: number, height: number, fps: number, duration: number): Promise<{ file: string; key: string }> {
  const key = createHash("sha256").update(await hashTree(root)).update(JSON.stringify(params)).update(`${width}x${height}@${fps}:${duration}`).digest("hex").slice(0, 16);
  return { file: path.join(projectDir, SCENE_CACHE_DIR, `${sceneId}-${key}.mp4`), key };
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
}

export interface ImportProductionResult {
  ok: boolean;
  composition_id?: string;
  production_id?: string;
  revision?: number;
  notes: string[];
  issues: string[];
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
  // Every file the manifest names must exist inside the package.
  const missing: string[] = [];
  const named = [...m.sources.map((s) => s.path), ...m.scenes.flatMap((s) => (s.type === "creative" ? [s.source_dir, ...(s.entry ? [path.posix.join(s.source_dir, s.entry)] : []), ...(s.render ? [s.render] : [])] : [])), ...(m.preview ? [m.preview] : [])];
  for (const rel of named) {
    const p = path.resolve(src, rel);
    if (!inside(src, p) || !(await stat(p).then(() => true, () => false))) missing.push(rel);
  }
  if (missing.length) return { ok: false, notes, issues: missing.map((x) => `missing file in the package: ${x}`), scenes: [] };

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
      const { file: out } = await sceneCacheFile(store.dir, s.id, root, params, m.stage.width, m.stage.height, m.stage.fps, s.duration);
      await mkdir(path.dirname(out), { recursive: true });
      options.onProgress?.(`Rendering scene "${s.name}" (${s.technique})`);
      const r = (await stat(out).then((x) => x.size > 0, () => false)) ? { ok: true, frames: 0, ms: 0, blocked: [] as string[] } : await render({ root, entry: s.entry!, params, width: m.stage.width, height: m.stage.height, fps: m.stage.fps, duration: s.duration, out });
      if (r.ok) ((file = out), (by = "layerstage"), (ms = r.ms));
      else if (s.render) notes.push(`Scene "${s.name}" could not be rendered by LayerStage (${r.error}); used the agent's render, so changing its parameters needs the renderer.`);
      else return { ok: false, notes, issues: [`scene ${s.id}: ${r.error}`], scenes };
      if (r.blocked.length) notes.push(`Scene "${s.name}" tried to load ${r.blocked.length} blocked address(es), for example ${r.blocked[0]}`);
    }
    file ??= path.join(kept, s.render!);
    const imp = await importMediaFile(store, file, { name: `scene-${s.id}` });
    if (!imp.result.ok) return { ok: false, notes, issues: [`scene ${s.id}: ${imp.result.issues[0]?.message ?? imp.result.reason}`], scenes };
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
  const compId = fresh(`pro-${pid.split("-").slice(0, 3).join("-")}`);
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
      if (asset.duration && len > asset.duration) len = Math.max(tpf, Math.floor(asset.duration / tpf) * tpf);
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
    nodes.push({ node_id: id, name: `${a.role[0]!.toUpperCase()}${a.role.slice(1)}: ${a.id}`, type: "audio", asset_id: assetId, source_start: sourceStart, volume: a.volume ?? (a.role === "music" ? 0.8 : 1), role: a.role === "narration" ? "voice" : a.role, fade_in: fi, fade_out: fo, timing: { start, duration: len }, provenance: provenance("production_import") });
  }
  // Draw order: scenes at the back, text on top; audio has no order.
  const ops: PatchOp[] = [{ op: "add_composition", index: 0, composition: { composition_id: compId, name: m.title.slice(0, 120), kind: "video", fps, duration, stage: { width: W, height: H, background: "#000000" }, nodes } }];
  const result = await store.update(() => ops, { actor: options.actor, message: `Production "${m.title}"` });
  if (!result.ok) return { ok: false, notes, issues: result.issues.map((i) => `${i.path}: ${i.message}`), scenes };
  const binding: ProductionBindings = { production_id: pid, title: m.title, producer: m.producer, composition_id: compId, scenes: bindings, nodes: nodeOf };
  await writeFile(path.join(kept, "bindings.json"), JSON.stringify(binding, null, 2));
  return { ok: true, composition_id: compId, production_id: pid, revision: result.revision, notes, issues: [], scenes };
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
  const root = path.join(store.dir, b.root);
  const { file: out, key } = await sceneCacheFile(store.dir, b.scene_id, root, params, b.width, b.height, b.fps, b.duration);
  let cached = await stat(out).then((s) => s.size > 0, () => false);
  if (!cached) {
    await mkdir(path.dirname(out), { recursive: true });
    const tmp = `${out}.${randomBytes(3).toString("hex")}.part.mp4`;
    const r = await (options.render ?? ((job) => renderSceneProcess(job, { ...(options.signal ? { signal: options.signal } : {}) })))({ root, entry: b.entry, params, width: b.width, height: b.height, fps: b.fps, duration: b.duration, out: tmp });
    if (!r.ok) {
      await rm(tmp, { force: true });
      return { ok: false, cached: false, ms: Date.now() - started, error: r.error ?? "Render failed" };
    }
    await copyFile(tmp, out);
    await rm(tmp, { force: true });
  }
  const imp = await importMediaFile(store, out, { name: `scene-${b.scene_id}-${key.slice(0, 6)}` });
  if (!imp.result.ok) return { ok: false, cached, ms: Date.now() - started, error: imp.result.issues[0]?.message ?? imp.result.reason };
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
export async function productionWorkspace(projectDir: string): Promise<string> {
  const dir = path.join(projectDir, "creative", "workspace", `job-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`);
  await mkdir(path.join(dir, "media"), { recursive: true });
  await mkdir(path.join(dir, "scenes"), { recursive: true });
  await mkdir(path.join(dir, "renders"), { recursive: true });
  await writeFile(path.join(dir, "README.md"), PRODUCTION_README);
  return dir;
}

export const PRODUCTION_README = `# LayerStage production workspace

Produce the video here with the tools that suit it, then call the layerstage tool
production_import with this folder. LayerStage turns it into an editable timeline.

Layout:
- manifest.json   (format "layerstage.production", version 1; see production_import's description)
- media/          footage, music, narration and sound effects you use (copy them in)
- scenes/<id>/    the source of each creative scene; for HTML scenes an index.html with its own JS/CSS/assets
- renders/        your renders of external scenes and of the whole video (preview.mp4)

HTML scene contract (LayerStage renders these itself, so the person can change their parameters):
- Size the page to the stage (for example 1080x1920) with a body margin of 0.
- Read parameters from location.hash: JSON.parse(decodeURIComponent(location.hash.replace(/^#params=/, ""))).
- Define window.layerstage = { duration, seek(t) } where seek(t) draws the frame at t seconds (may return a Promise).
  Without seek, CSS animations and Web Animations are paused and set to t.
- No network: only files inside the scene folder load. Bundle any library (GSAP, Three.js, ...) you use as a local file
  whose licence allows it.
- Deterministic: no Math.random() without a fixed seed, no Date.now() for animation.

Keep titles, captions and the call to action as manifest texts (native, editable layers) rather than baking them into a scene,
and keep music, narration and each sound effect as separate audio entries.
`;

export const PRODUCTION_SPEC_SUMMARY =
  'manifest.json: { format:"layerstage.production", version:1, title, stage:{width,height,fps}, duration (s), producer:{agent,tools[]}, sources:[{id,kind:video|audio|image,path:"media/...",role:footage|music|narration|sfx|image,origin?,license?}], scenes:[{id,name,start,duration,type:"footage",source,source_start,move?:none|push-in|pull-out|drift,transition_in?:cut|fade|dip|flash|whip|zoom|slide-up} | {id,name,start,duration,type:"creative",renderer:"html"|"external",source_dir:"scenes/<id>",entry?:"index.html",render?:"renders/<id>.mp4",technique,params:[{key,label,type:color|number|text|boolean|select,default,min?,max?,step?,options?}],transition_in?}], texts:[{id,role:title|kicker|subtitle|caption|cta|label|stat|quote|body,text,start,duration,box?:[x%,y%,w%,h%],font?,size?,color?,align?,style?,enter?,exit?}], audio:[{id,source,role:music|narration|sfx,start,duration,source_start?,volume?,fade_in?,fade_out?}], preview?:"renders/preview.mp4", build? }';
