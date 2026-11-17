/**
 * Creative Production Package (layerstage.production v1).
 *
 * What an agent hands to LayerStage after producing a video with whatever
 * tools fit (HTML/CSS/JS, Canvas, WebGL, SVG, FFmpeg, Python, ...). The
 * package keeps the sources, so LayerStage can rebuild an editable timeline
 * instead of guessing layers from a finished MP4:
 *
 *   manifest.json        this document
 *   media/               source footage, music, narration, SFX (or paths into the project)
 *   scenes/<id>/         generation source of each creative scene (index.html + assets)
 *   renders/             what the agent rendered (scene clips, the full preview)
 *
 * Scenes are either footage (a range of a source clip) or creative scenes:
 * code-generated animation, kept with its source and the parameters the user
 * may change. Titles, captions and audio are listed separately so they become
 * native text and audio tracks.
 */
import { z } from "zod";

export const PRODUCTION_FORMAT = "layerstage.production";

/** Paths inside the package: relative, forward slashes, no `..`. */
export const PackagePath = z
  .string()
  .min(1)
  .max(300)
  .regex(/^(?!\/)(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9._\-/ ]+$/, "must be a relative path inside the package");

const Seconds = z.number().min(0).max(3600);
const Id = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/, "lowercase letters, digits, _ and -, starting with a letter");
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const SceneParam = z.discriminatedUnion("type", [
  z.strictObject({ key: Id, label: z.string().min(1).max(60), type: z.literal("color"), default: Hex }),
  z.strictObject({ key: Id, label: z.string().min(1).max(60), type: z.literal("number"), default: z.number(), min: z.number(), max: z.number(), step: z.number().positive().optional() }),
  z.strictObject({ key: Id, label: z.string().min(1).max(60), type: z.literal("text"), default: z.string().max(200), max_length: z.number().int().min(1).max(200).optional() }),
  z.strictObject({ key: Id, label: z.string().min(1).max(60), type: z.literal("boolean"), default: z.boolean() }),
  z.strictObject({ key: Id, label: z.string().min(1).max(60), type: z.literal("select"), default: z.string().max(60), options: z.array(z.string().min(1).max(60)).min(1).max(20) }),
]);

export const ProductionSource = z.strictObject({
  id: Id,
  kind: z.enum(["video", "audio", "image"]),
  /** File in the package (media/...). */
  path: PackagePath,
  role: z.enum(["footage", "music", "narration", "sfx", "ambient", "image", "reference"]),
  /** Where the file came from (the person's original file, a generator), for the record. */
  origin: z.string().max(400).optional(),
  license: z.string().max(200).optional(),
  /** Where it was downloaded from, and who made it. */
  source_url: z.string().max(1000).optional(),
  author: z.string().max(200).optional(),
  /**
   * What the video may do with it. "reference-only" files (a reel used for its style, a search
   * result without a reuse licence) can be studied but never placed in the video.
   */
  usage: z.enum(["user-supplied", "original", "generated", "licensed", "public-domain", "reference-only"]).optional(),
});

const SceneBase = { id: Id, name: z.string().min(1).max(80), start: Seconds, duration: z.number().positive().max(600) };

export const FootageScene = z.strictObject({
  ...SceneBase,
  type: z.literal("footage"),
  source: Id,
  source_start: Seconds,
  /** CapCut-style move on the clip. */
  move: z.enum(["none", "push-in", "pull-out", "drift"]).optional(),
  transition_in: z.enum(["cut", "fade", "dip", "flash", "whip", "zoom", "slide-up"]).optional(),
});

export const CreativeScene = z.strictObject({
  ...SceneBase,
  type: z.literal("creative"),
  /**
   * "html": an HTML page LayerStage renders itself in a sandboxed Chromium window, so it can rerender
   * it when the user changes a parameter. "external": rendered by the agent with another tool; the
   * source is kept, and changes go through the agent.
   */
  renderer: z.enum(["html", "external"]),
  /** Scene source folder (scenes/<id>/) and, for html, its entry page. */
  source_dir: PackagePath,
  entry: PackagePath.optional(),
  /** The agent's own render of the scene (required for external, optional for html). */
  render: PackagePath.optional(),
  params: z.array(SceneParam).max(24),
  /** What the agent used, for the record: "html+canvas", "webgl", "python+pillow", ... */
  technique: z.string().max(80),
  transition_in: z.enum(["cut", "fade", "dip", "flash", "whip", "zoom", "slide-up"]).optional(),
});

export const ProductionScene = z.discriminatedUnion("type", [FootageScene, CreativeScene]);

export const ProductionText = z.strictObject({
  id: Id,
  role: z.enum(["title", "kicker", "subtitle", "caption", "cta", "label", "stat", "quote", "body"]),
  text: z.string().min(1).max(400),
  start: Seconds,
  duration: z.number().positive().max(600),
  /** [x, y, width, height] in percent of the frame. */
  box: z.tuple([z.number().min(-20).max(120), z.number().min(-20).max(120), z.number().min(1).max(120), z.number().min(1).max(120)]).optional(),
  font: z.string().max(80).optional(),
  size: z.number().positive().max(800).optional(),
  color: Hex.optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  style: z.enum(["bold", "neon", "explainer", "minimal", "retro", "news", "highlight"]).optional(),
  enter: z.string().max(30).optional(),
  exit: z.string().max(30).optional(),
});

export const ProductionAudio = z.strictObject({
  id: Id,
  source: Id,
  role: z.enum(["music", "narration", "sfx", "ambient"]),
  /** Why this sound is here, at this moment (required for sound effects): "impact on the price reveal". */
  cue: z.string().max(200).optional(),
  start: Seconds,
  duration: z.number().positive().max(3600),
  source_start: Seconds.optional(),
  volume: z.number().min(0).max(2).optional(),
  fade_in: z.number().min(0).max(30).optional(),
  fade_out: z.number().min(0).max(30).optional(),
});

export const ProductionManifest = z.strictObject({
  format: z.literal(PRODUCTION_FORMAT),
  version: z.literal(1),
  title: z.string().min(1).max(120),
  stage: z.strictObject({ width: z.number().int().min(16).max(4096), height: z.number().int().min(16).max(4096), fps: z.number().int().min(1).max(60) }),
  duration: z.number().positive().max(600),
  sources: z.array(ProductionSource).max(200),
  scenes: z.array(ProductionScene).min(1).max(100),
  texts: z.array(ProductionText).max(200),
  audio: z.array(ProductionAudio).max(200),
  /** The agent's full render, to compare against. */
  preview: PackagePath.optional(),
  producer: z.strictObject({ agent: z.string().max(80), tools: z.array(z.string().max(80)).max(30) }),
  /** How to rebuild the external scenes and the preview, in words and commands. */
  build: z.string().max(4000).optional(),
  /** Technique registry ids the agent really used (production_workspace lists them). */
  techniques: z.array(z.string().regex(/^[a-z][a-z0-9-]{1,59}$/)).max(40).optional(),
  /** The creative strategy (Create with AI format) the production followed. */
  category: z.string().max(40).optional(),
  /** The soundtrack plan: what each layer of sound is for, and where silence is intended. */
  soundtrack: z
    .strictObject({
      narration: z.string().max(300).optional(),
      music: z.string().max(300).optional(),
      ambient: z.string().max(300).optional(),
      sfx: z.string().max(300).optional(),
      silences: z.array(z.strictObject({ start: Seconds, duration: z.number().positive().max(60), reason: z.string().min(1).max(200) })).max(40).optional(),
    })
    .optional(),
});

export type SceneParam = z.infer<typeof SceneParam>;
export type ProductionSource = z.infer<typeof ProductionSource>;
export type FootageScene = z.infer<typeof FootageScene>;
export type CreativeScene = z.infer<typeof CreativeScene>;
export type ProductionScene = z.infer<typeof ProductionScene>;
export type ProductionText = z.infer<typeof ProductionText>;
export type ProductionAudio = z.infer<typeof ProductionAudio>;
export type ProductionManifest = z.infer<typeof ProductionManifest>;

/**
 * Fixes slips agents often make that have one obvious meaning, so a good package is not refused
 * for its spelling: numbers written as strings ("12%"), short or alpha hex colours ("#fff",
 * "#ffffffcc"), and an HTML scene without an entry (index.html). Anything else is left for
 * validation to report.
 */
export function normalizeManifest(input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const m = JSON.parse(JSON.stringify(input)) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "string" && /^\s*-?\d+(\.\d+)?\s*%?\s*$/.test(v) ? Number(v.replace(/[%\s]/g, "")) : v);
  const hex = (v: unknown) => {
    if (typeof v !== "string") return v;
    const s = v.trim();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return `#${s.slice(1).split("").map((c) => c + c).join("")}`;
    if (/^#[0-9a-fA-F]{8}$/.test(s)) return s.slice(0, 7);
    return s;
  };
  const list = (k: string) => (Array.isArray(m[k]) ? (m[k] as Record<string, unknown>[]).filter((x) => x && typeof x === "object") : []);
  for (const t of list("texts")) {
    if (Array.isArray(t.box)) t.box = t.box.map(num);
    for (const k of ["start", "duration", "size"]) if (k in t) t[k] = num(t[k]);
    if ("color" in t) t.color = hex(t.color);
  }
  for (const s of list("scenes")) {
    for (const k of ["start", "duration", "source_start"]) if (k in s) s[k] = num(s[k]);
    if (s.type === "creative" && s.renderer === "html" && !s.entry) s.entry = "index.html";
    if (Array.isArray(s.params)) for (const p of s.params as Record<string, unknown>[]) if (p && p.type === "color") p.default = hex(p.default);
  }
  for (const a of list("audio")) for (const k of ["start", "duration", "source_start", "volume", "fade_in", "fade_out"]) if (k in a) a[k] = num(a[k]);
  if ("duration" in m) m.duration = num(m.duration);
  return m;
}

/** Validates a manifest and its cross references (sources named by scenes and audio exist, scenes fit the duration). */
export function validateManifest(input: unknown): { ok: true; manifest: ProductionManifest } | { ok: false; issues: string[] } {
  const r = ProductionManifest.safeParse(normalizeManifest(input));
  if (!r.success) return { ok: false, issues: r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const m = r.data;
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const x of [...m.sources, ...m.scenes, ...m.texts, ...m.audio]) {
    if (ids.has(x.id)) issues.push(`id "${x.id}" is used twice`);
    ids.add(x.id);
  }
  const src = new Map(m.sources.map((s) => [s.id, s]));
  for (const s of m.scenes) {
    if (s.start + s.duration > m.duration + 0.05) issues.push(`scene ${s.id} ends after the video (${(s.start + s.duration).toFixed(2)} s > ${m.duration} s)`);
    if (s.type === "footage") {
      const f = src.get(s.source);
      if (!f) issues.push(`scene ${s.id} uses unknown source "${s.source}"`);
      else if (f.kind === "audio") issues.push(`scene ${s.id} uses audio source "${s.source}" as footage`);
      else if (f.usage === "reference-only" || f.role === "reference") issues.push(`scene ${s.id} places "${s.source}", which is reference-only: study it, do not put it in the video`);
    } else {
      if (s.renderer === "html" && !s.entry) issues.push(`html scene ${s.id} needs an entry page`);
      if (s.renderer === "external" && !s.render) issues.push(`external scene ${s.id} needs its render`);
      const keys = new Set<string>();
      for (const p of s.params) {
        if (keys.has(p.key)) issues.push(`scene ${s.id} has parameter "${p.key}" twice`);
        keys.add(p.key);
        if (p.type === "number" && (p.default < p.min || p.default > p.max || p.min >= p.max)) issues.push(`scene ${s.id} parameter ${p.key}: default must be within min..max`);
        if (p.type === "select" && !p.options.includes(p.default)) issues.push(`scene ${s.id} parameter ${p.key}: default must be one of the options`);
      }
    }
  }
  for (const a of m.audio) {
    const f = src.get(a.source);
    if (!f) issues.push(`audio ${a.id} uses unknown source "${a.source}"`);
    else if (f.kind !== "audio") issues.push(`audio ${a.id} uses ${f.kind} source "${a.source}"`);
    else if (f.usage === "reference-only" || f.role === "reference") issues.push(`audio ${a.id} places "${a.source}", which is reference-only`);
  }
  for (const t of m.texts) if (t.start + t.duration > m.duration + 0.05) issues.push(`text ${t.id} ends after the video`);
  return issues.length ? { ok: false, issues } : { ok: true, manifest: m };
}

/** Parameter values with defaults filled in and every value checked against its declaration. */
export function resolveSceneParams(params: SceneParam[], values: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const p of params) {
    const v = values[p.key];
    switch (p.type) {
      case "color":
        out[p.key] = typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : p.default;
        break;
      case "number":
        out[p.key] = typeof v === "number" && Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.default;
        break;
      case "text":
        out[p.key] = typeof v === "string" ? v.slice(0, p.max_length ?? 200) : p.default;
        break;
      case "boolean":
        out[p.key] = typeof v === "boolean" ? v : p.default;
        break;
      case "select":
        out[p.key] = typeof v === "string" && p.options.includes(v) ? v : p.default;
        break;
    }
  }
  return out;
}
