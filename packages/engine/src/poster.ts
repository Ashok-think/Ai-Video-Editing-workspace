/**
 * Poster Studio (engine): builds a designed poster from a short spec as native, editable layers, exports
 * it, and reviews the real pixels.
 *
 * - Text is fitted with the project's real font files (napi canvas metrics, the same fonts the exporter
 *   draws), so a fitted headline does not overflow when rendered.
 * - posterReview renders the poster twice, with and without its text layers, and measures each text
 *   layer against the pixels actually behind it: WCAG contrast, size, margins, overlaps, overflow
 *   outside the canvas, and how much of the picture is covered by text. Measured numbers only.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Canvas, GlobalFonts } from "@napi-rs/canvas";
import { resolveFont, resolvePaint, type Project } from "@layerstage/core";
import { LAYOUT_TYPE_PAIR, POSTER_FORMATS, POSTER_TYPE_PAIRS, chooseLayout, planPoster, type Measure, type PosterPlan, type PosterSpec } from "@layerstage/edits";
import { exportPng } from "./export.ts";
import { importLibraryFont } from "./fonts.ts";
import { importMediaFile } from "./import.ts";
import { resolveInside } from "./paths.ts";
import { LocalRenderer } from "./renderer.ts";
import type { ProjectStore } from "./store.ts";

const aliases = new Map<string, string>();

/** A Measure backed by the project's own font files for font.heading and font.body. */
export async function posterMeasure(projectDir: string, project: Project): Promise<Measure> {
  const family: Record<"heading" | "body", string> = { heading: "", body: "" };
  for (const role of ["heading", "body"] as const) {
    const f = resolveFont(project, { token: `font.${role}` });
    const asset = project.assets[f.asset_id];
    if (!asset || asset.kind !== "font") throw new Error(`font.${role} does not point to a font asset`);
    const key = `${f.asset_id}:${asset.sha256}`;
    let alias = aliases.get(key);
    if (!alias) {
      alias = `poster-${f.asset_id}-${asset.sha256.slice(0, 8)}`;
      if (!GlobalFonts.registerFromPath(await resolveInside(projectDir, asset.path), alias)) throw new Error(`Font ${asset.path} could not be loaded`);
      aliases.set(key, alias);
    }
    family[role] = alias;
  }
  const ctx = new Canvas(8, 8).getContext("2d");
  return (text, font, size, spacing) => {
    ctx.font = `${size}px "${family[font]}"`;
    ctx.letterSpacing = `${spacing}px`;
    return ctx.measureText(text).width;
  };
}

export interface PosterBuildOptions {
  /** Composition to create (default "poster", or poster-2... when taken). */
  composition_id?: string;
  name?: string;
  /** Library fonts for the headline and the body, by file or id (default Archivo Black + DM Sans Bold). */
  fonts?: { heading?: string; body?: string };
  actor?: string;
  /** Also export a PNG to exports/<composition>.png (default false: building is not exporting). */
  export?: boolean;
  /** "flat" turns the finished design into one image (AI Creative Studio); default "layers", or the saved choice on a rebuild. */
  finish?: "flat" | "layers";
  /** Rebuild a poster that already has layers in this composition (a revision); its layers are replaced. */
  replace?: boolean;
  /** "authored" for templates the person picked (default "agent"). */
  source?: "agent" | "authored";
  tool?: string;
}

export interface PosterBuildResult {
  composition_id: string;
  revision: number;
  plan: Pick<PosterPlan, "layout" | "width" | "height" | "colors" | "texts" | "warnings">;
  /** The rendered poster (creative/posters/<id>.png), a working preview. */
  preview: string;
  finish: "flat" | "layers";
  /** Only when export was asked for. */
  png?: string;
  review: PosterReview;
  /** Legibility corrections made after measuring (none when the first build passed). */
  corrections: { legibility: number; reason: string }[];
}

/** Builds a poster into the project as native layers, exports it and reviews it. */
export async function buildPoster(store: ProjectStore, spec: PosterSpec, opts: PosterBuildOptions = {}): Promise<PosterBuildResult> {
  const actor = opts.actor ?? "layerstage-poster-studio";
  const { width, height } = POSTER_FORMATS[spec.format];
  await store.reload();
  const taken = new Set(store.project.compositions.map((c) => c.composition_id));
  let id = opts.composition_id ?? "poster";
  if (!opts.composition_id) for (let n = 2; taken.has(id); n++) id = `poster-${n}`;
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(id)) throw new Error("Invalid composition id");
  const existing = store.project.compositions.find((c) => c.composition_id === id);
  if (existing && existing.nodes.length && !opts.replace) throw new Error(`Composition "${id}" already has layers; pass replace to rebuild it, or choose a new composition_id`);
  if (existing && existing.kind !== "image") throw new Error(`Composition "${id}" is a video; posters go into image compositions`);
  // Fonts: library files with their licences, pointed to by the font tokens the layers use.
  // Fonts: the pairing the layout is designed around, unless the spec or the caller names others.
  const pair = POSTER_TYPE_PAIRS[spec.type_pair ?? LAYOUT_TYPE_PAIR[chooseLayout(spec)]];
  const heading = await importLibraryFont(store, opts.fonts?.heading ?? pair.heading, { actor });
  const body = await importLibraryFont(store, opts.fonts?.body ?? pair.body, { actor });
  await store.reload();
  const setup = [
    ...(existing ? [{ op: "update_composition", composition_id: id, set: { stage: { width, height } } }] : [{ op: "add_composition", composition: { composition_id: id, name: opts.name ?? "Poster", kind: "image", stage: { width, height, background: "#000000" }, nodes: [] } }]),
    { op: "set_token", name: "font.heading", token: { type: "font", asset_id: heading.asset_id } },
    { op: "set_token", name: "font.body", token: { type: "font", asset_id: body.asset_id } },
  ];
  const first = await store.apply({ base_revision: store.project.revision, actor, message: "Poster Studio: canvas and fonts", ops: setup });
  if (!first.ok) throw new Error(`Poster canvas: ${first.reason} ${JSON.stringify(first.issues).slice(0, 600)}`);
  await store.reload();
  for (const img of [spec.image, ...(spec.gallery ?? [])]) if (img && !store.project.assets[img.asset_id]) throw new Error(`Image asset "${img.asset_id}" is not in the project; import it first`);
  const measure = await posterMeasure(store.dir, store.project);
  // Build, measure, correct: when the measured review finds text that is hard to read on the photo, rebuild the
  // layers with stronger scrims (legibility 1), then soft boxes behind small text (2). Bounded to two corrections.
  let plan: PosterPlan | undefined;
  let review: PosterReview | undefined;
  let revision = store.project.revision;
  const corrections: PosterBuildResult["corrections"] = [];
  for (let legibility = 0; legibility <= 2; legibility++) {
    plan = planPoster(spec, id, measure, { prefix: id, actor, legibility, ...(opts.source ? { source: opts.source } : {}), ...(opts.tool ? { tool: opts.tool } : {}) });
    const comp = store.project.compositions.find((c) => c.composition_id === id)!;
    const clear = comp.nodes.map((n) => ({ op: "remove_node" as const, node_id: n.node_id }));
    const result = await store.apply({ base_revision: store.project.revision, actor, message: legibility ? `Poster Studio: legibility correction ${legibility}` : `Poster Studio: ${plan.layout} layout`, ops: [...clear, ...plan.ops] });
    if (!result.ok) throw new Error(`Poster layers: ${result.reason} ${JSON.stringify(result.issues).slice(0, 600)}`);
    revision = result.revision;
    await store.reload();
    review = await posterReview(store.dir, store.project, id);
    const hard = review.findings.filter((f) => f.severity === "fix" && f.check === "contrast");
    if (!hard.length || !plan.ops.some((o) => o.op === "add_node" && (o as { node: { type: string } }).node.type === "image")) break;
    if (legibility < 2) corrections.push({ legibility: legibility + 1, reason: hard.map((f) => `${f.node_id}: ${f.values.contrast!.toFixed(2)}:1`).join(", ") });
  }
  // A preview the agent and the person look at (not an export: exports happen only when the person asks).
  const postersDir = await resolveInside(store.dir, "creative/posters");
  await mkdir(postersDir, { recursive: true });
  const preview = path.join(postersDir, `${id}.png`);
  await writeFile(preview, await renderPosterPng(store.dir, store.project, id));
  const previous = await readFile(path.join(postersDir, `${id}.json`), "utf8").then((s) => JSON.parse(s) as { finish?: string; render_asset?: string }, () => undefined);
  const finish = opts.finish ?? (previous?.finish === "flat" ? "flat" : "layers");
  let renderAsset: string | undefined;
  if (finish === "flat") {
    // AI Creative Studio: the measured design becomes one finished image; the person revises it by circling and
    // prompting (poster_revise rebuilds it from the saved spec), not by editing layers.
    const imported = await importMediaFile(store, preview, { name: `${id}-render-r${revision}`, actor, kinds: ["image"], license: { name: "Generated by LayerStage AI Creative Studio from its own design and the licensed media credited on it" } });
    if (!imported.result.ok) throw new Error(`Could not keep the finished poster: ${imported.result.reason}`);
    renderAsset = imported.asset_id;
    await store.reload();
    const comp = store.project.compositions.find((c) => c.composition_id === id)!;
    const stale = previous?.render_asset && previous.render_asset !== renderAsset && store.project.assets[previous.render_asset] ? [{ op: "remove_asset" as const, asset_id: previous.render_asset }] : [];
    const flat = await store.apply({
      base_revision: store.project.revision, actor, message: "AI Creative Studio: finished poster",
      ops: [
        ...comp.nodes.map((n) => ({ op: "remove_node" as const, node_id: n.node_id })),
        ...stale,
        { op: "add_node", composition_id: id, node: { node_id: `${id}-finished`, name: "Finished poster (AI Studio)", provenance: { source: "agent", actor, tool: "poster_build" }, locked: true, transform: { x: 0, y: 0, width, height, rotation: 0, opacity: 1 }, type: "image", asset_id: renderAsset, fit: "fill" } },
      ] as never,
    });
    if (!flat.ok) throw new Error(`Could not keep the finished poster: ${flat.reason}`);
    revision = flat.revision;
    await store.reload();
  }
  let png: string | undefined;
  if (opts.export) {
    const dir = await resolveInside(store.dir, "exports");
    await mkdir(dir, { recursive: true });
    png = path.join(dir, `${id}.png`);
    await exportPng(store.dir, store.project, id, png);
  }
  // The spec is kept with the project, so a revision (a circled comment, a prompt) can change it and rebuild.
  await writeFile(path.join(postersDir, `${id}.json`), JSON.stringify({ format: "layerstage.poster", version: 1, composition_id: id, spec, fonts: { heading: heading.asset_id, body: body.asset_id }, layout: plan!.layout, finish, ...(renderAsset ? { render_asset: renderAsset } : {}), revision, built_at: new Date().toISOString(), review: { texts: review!.texts, findings: review!.findings, text_coverage: review!.text_coverage }, corrections }, null, 2));
  const { ops: _ops, ...summary } = plan!;
  return { composition_id: id, revision, plan: summary, preview, finish, ...(png ? { png } : {}), review: review!, corrections };
}

/** The composition rendered as PNG bytes (no disclosure label: this is a working preview, not an export). */
export async function renderPosterPng(projectDir: string, project: Project, compositionId: string, maxWidth?: number): Promise<Buffer> {
  const renderer = new LocalRenderer(projectDir);
  await renderer.prepare(project);
  const canvas = await renderer.renderFrame(project, compositionId, 0);
  if (!maxWidth || canvas.width <= maxWidth) return canvas.encode("png");
  const k = maxWidth / canvas.width;
  const small = new Canvas(Math.round(canvas.width * k), Math.round(canvas.height * k));
  small.getContext("2d").drawImage(canvas as never, 0, 0, small.width, small.height);
  return small.encode("png");
}

export interface PosterFinding {
  severity: "fix" | "improve";
  check: "contrast" | "text_size" | "margin" | "overlap" | "outside" | "coverage";
  node_id?: string;
  message: string;
  values: Record<string, number>;
}

export interface PosterReview {
  composition_id: string;
  width: number;
  height: number;
  texts: { node_id: string; name: string; size: number; contrast: number; box: [number, number, number, number] }[];
  /** Share of the canvas covered by text boxes. */
  text_coverage: number;
  findings: PosterFinding[];
  method: string[];
}

const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hexLum = (hex: string) => {
  const h = hex.replace("#", "");
  return lum(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
};

/** Measures a poster's text against the real pixels behind it. */
export async function posterReview(projectDir: string, project: Project, compositionId: string): Promise<PosterReview> {
  const comp = project.compositions.find((c) => c.composition_id === compositionId);
  if (!comp) throw new Error(`Composition "${compositionId}" not found`);
  const { width: W, height: H } = comp.stage;
  const unit = Math.min(W, H);
  const textNodes = comp.nodes.filter((n) => n.type === "text" && !n.hidden);
  const bare: Project = { ...project, compositions: project.compositions.map((c) => (c.composition_id !== compositionId ? c : { ...c, nodes: c.nodes.map((n) => (n.type === "text" ? { ...n, hidden: true } : n)) })) };
  const renderer = new LocalRenderer(projectDir);
  await renderer.prepare(project);
  const behind = (await renderer.renderFrame(bare, compositionId, 0)).getContext("2d").getImageData(0, 0, W, H).data;
  const measure = await posterMeasure(projectDir, project);
  const findings: PosterFinding[] = [];
  const texts: PosterReview["texts"] = [];
  let covered = 0;
  for (const n of textNodes) {
    if (n.type !== "text") continue;
    const t = n.transform;
    const content = "literal" in n.text ? n.text.literal : String(project.variables?.[n.text.variable]?.value ?? "");
    const font = (n.style.font as { token?: string }).token === "font.body" ? "body" : "heading";
    const shown = n.style.text_case === "upper" ? content.toUpperCase() : n.style.text_case === "lower" ? content.toLowerCase() : content;
    // The real ink area: wrapped line widths at the node's size, aligned inside the node box.
    const words = shown.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = words[0] ?? "";
    for (const w of words.slice(1)) {
      const next = `${cur} ${w}`;
      if (measure(next, font, n.style.size, n.style.letter_spacing) <= t.width) cur = next;
      else (lines.push(cur), (cur = w));
    }
    if (cur) lines.push(cur);
    const inkW = Math.max(1, ...lines.map((l) => measure(l, font, n.style.size, n.style.letter_spacing)));
    const inkH = lines.length * n.style.size * n.style.line_height;
    const x0 = n.style.align === "center" ? t.x + (t.width - inkW) / 2 : n.style.align === "right" ? t.x + t.width - inkW : t.x;
    const box: [number, number, number, number] = [Math.round(x0), Math.round(t.y), Math.round(inkW), Math.round(inkH)];
    covered += inkW * inkH;
    // Contrast: text colour against the 10th and 90th percentile luminance behind the ink box
    // (or against the text's own box paint when it has one).
    const fg = hexLum(resolvePaint(project, n.style.color).slice(0, 7));
    let worst: number;
    if (n.style.box) worst = ratio(fg, hexLum(resolvePaint(project, n.style.box.paint).slice(0, 7)));
    else {
      const ls: number[] = [];
      const step = Math.max(1, Math.round(Math.min(inkW, inkH) / 40));
      for (let y = Math.max(0, box[1]); y < Math.min(H, box[1] + box[3]); y += step)
        for (let x = Math.max(0, box[0]); x < Math.min(W, box[0] + box[2]); x += step) {
          const i = (y * W + x) * 4;
          ls.push(lum(behind[i]!, behind[i + 1]!, behind[i + 2]!));
        }
      ls.sort((a, b) => a - b);
      const p10 = ls[Math.floor(ls.length * 0.1)] ?? 0;
      const p90 = ls[Math.floor(ls.length * 0.9)] ?? 0;
      worst = Math.min(ratio(fg, p10), ratio(fg, p90));
    }
    const large = n.style.size >= unit * 0.045;
    const need = large ? 3 : 4.5;
    const isCredit = /credit/i.test(n.name);
    texts.push({ node_id: n.node_id, name: n.name, size: n.style.size, contrast: Math.round(worst * 100) / 100, box });
    if (worst < need && !(isCredit && worst >= 3)) findings.push({ severity: "fix", check: "contrast", node_id: n.node_id, message: `"${n.name}" has contrast ${worst.toFixed(2)}:1 against what is behind it; it needs ${need}:1. Darken the area behind it, add a box, or change the colour.`, values: { contrast: worst, required: need } });
    const minSize = isCredit ? Math.max(14, unit * 0.013) : unit * 0.02;
    if (n.style.size < minSize) findings.push({ severity: "fix", check: "text_size", node_id: n.node_id, message: `"${n.name}" is ${n.style.size}px; at least ${Math.round(minSize)}px stays readable on a phone.`, values: { size: n.style.size, min: minSize } });
    const margin = unit * 0.04;
    if (box[0] < margin || box[1] < margin || box[0] + box[2] > W - margin || box[1] + box[3] > H - margin * 0.6)
      findings.push({ severity: box[0] < 0 || box[1] < 0 || box[0] + box[2] > W || box[1] + box[3] > H ? "fix" : "improve", check: box[0] < 0 || box[0] + box[2] > W ? "outside" : "margin", node_id: n.node_id, message: `"${n.name}" comes within ${Math.round(Math.min(box[0], box[1], W - box[0] - box[2], H - box[1] - box[3]))}px of the edge; keep ${Math.round(margin)}px.`, values: { x: box[0], y: box[1], width: box[2], height: box[3] } });
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i]!.box;
      const b = texts[j]!.box;
      const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
      const oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      if (ox > 2 && oy > 2) findings.push({ severity: "fix", check: "overlap", node_id: texts[j]!.node_id, message: `"${texts[i]!.name}" and "${texts[j]!.name}" overlap by ${Math.round(ox)}x${Math.round(oy)}px.`, values: { width: ox, height: oy } });
    }
  const coverage = covered / (W * H);
  if (coverage < 0.04) findings.push({ severity: "improve", check: "coverage", message: `Text covers only ${(coverage * 100).toFixed(1)}% of the poster; the headline may read too small from a distance.`, values: { coverage } });
  if (coverage > 0.5) findings.push({ severity: "improve", check: "coverage", message: `Text covers ${(coverage * 100).toFixed(1)}% of the poster; give it room to breathe.`, values: { coverage } });
  return {
    composition_id: compositionId,
    width: W,
    height: H,
    texts,
    text_coverage: Math.round(coverage * 1000) / 1000,
    findings,
    method: [
      "Rendered with LayerStage's exporter painter, once with the text layers hidden; contrast = WCAG ratio of the text colour against the 10th/90th percentile luminance behind each line box (or its own box paint)",
      "Line boxes from the project's font files at the layer's size, wrapped at the layer width",
      "Thresholds: contrast 4.5:1 (3:1 for text at least 4.5% of the short side), size at least 2% of the short side (credits 1.3%), margins 4% of the short side",
    ],
  };
}

/** The spec a poster was last built from (creative/posters/<composition>.json), if Poster Studio made it. */
export async function savedPosterSpec(projectDir: string, compositionId: string): Promise<PosterSpec | undefined> {
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(compositionId)) return undefined;
  const file = await resolveInside(projectDir, `creative/posters/${compositionId}.json`);
  return readFile(file, "utf8").then((s) => (JSON.parse(s) as { spec?: PosterSpec }).spec, () => undefined);
}