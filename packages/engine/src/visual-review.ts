/**
 * Visual review of a rendered video composition. Deterministic, CPU only, no models.
 *
 * Three kinds of result, kept apart:
 *   technical   failures and warnings measured from the rendered frames and the layers:
 *               blank or frozen stretches, text leaving the safe zone, text too small, too brief
 *               to read, or low in contrast against the pixels actually behind it.
 *   comparison  the video against a Reference Style Profile: cut rate, shot lengths, energy
 *               over time, camera movement share, opening. Plain differences, not scores.
 *   editorial   heuristic suggestions (scenes that share a composition, long still scenes,
 *               crowded frames, a short ending), each with the measurement behind it.
 *
 * Nothing here judges whether a video is "good" or predicts performance.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Canvas } from "@napi-rs/canvas";
import { evaluateComposition, findComposition, ticksPerFrame, type DisplayItem, type Project, type ReferenceStyleProfile } from "@layerstage/core";
import { LocalRenderer } from "./renderer.ts";

export interface VisualReviewScene {
  id: string;
  start: number;
  end: number;
  name?: string;
}
export interface TechnicalFinding {
  check: "blank_frame" | "frozen_stretch" | "text_outside_safe_zone" | "text_low_contrast" | "text_too_small" | "text_too_brief";
  severity: "error" | "warning";
  at: number;
  detail: string;
  node_id?: string;
}
export interface SceneSimilarity {
  a: string;
  b: string;
  /** 0..1; 1 = the same composition. */
  similarity: number;
}
export interface ReferenceComparison {
  metric: string;
  reference: number;
  video: number;
  note: string;
}
export interface EditorialNote {
  scene?: string;
  at?: number;
  note: string;
  basis: string;
}
export interface VisualReview {
  composition_id: string;
  seconds: number;
  frames_sampled: number;
  method: string[];
  technical: TechnicalFinding[];
  scene_signatures: { id: string; at: number; nearest: string | null; similarity: number | null }[];
  repeated_compositions: SceneSimilarity[];
  reference?: ReferenceComparison[];
  editorial: EditorialNote[];
  contact_sheet?: string;
}

const SW = 64;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function lin(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function relLum(r: number, g: number, b: number): number {
  return 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
}
function hexLum(color: string): number | undefined {
  const m = /^#?([0-9a-f]{6})/i.exec(color.trim());
  if (!m) {
    const rgb = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(color);
    return rgb ? relLum(Number(rgb[1]), Number(rgb[2]), Number(rgb[3])) : undefined;
  }
  const v = parseInt(m[1]!, 16);
  return relLum((v >> 16) & 255, (v >> 8) & 255, v & 255);
}
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

interface Frame {
  t: number;
  luma: Float32Array;
  w: number;
  h: number;
  mean: number;
  std: number;
}

function toLuma(canvas: Canvas, w: number, h: number): Frame["luma"] {
  const small = new Canvas(w, h);
  small.getContext("2d").drawImage(canvas, 0, 0, w, h);
  const d = small.getContext("2d").getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = (0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!) / 255;
  return out;
}

/** 8x8 mean luma + 8x8 edge energy, each normalised to 0..1. */
function signature(f: Frame): Float32Array {
  const sig = new Float32Array(128);
  const cnt = new Float32Array(64);
  for (let y = 1; y < f.h - 1; y++)
    for (let x = 1; x < f.w - 1; x++) {
      const i = y * f.w + x;
      const c = Math.min(7, Math.floor((y / f.h) * 8)) * 8 + Math.min(7, Math.floor((x / f.w) * 8));
      sig[c] = sig[c]! + f.luma[i]!;
      sig[64 + c] = sig[64 + c]! + Math.abs(f.luma[i + 1]! - f.luma[i - 1]!) + Math.abs(f.luma[i + f.w]! - f.luma[i - f.w]!);
      cnt[c] = cnt[c]! + 1;
    }
  let maxE = 1e-6;
  for (let c = 0; c < 64; c++) {
    sig[c] = cnt[c] ? sig[c]! / cnt[c]! : 0;
    sig[64 + c] = cnt[c] ? sig[64 + c]! / cnt[c]! : 0;
    maxE = Math.max(maxE, sig[64 + c]!);
  }
  for (let c = 0; c < 64; c++) sig[64 + c] = sig[64 + c]! / maxE;
  return sig;
}
function similarity(a: Float32Array, b: Float32Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i]! - b[i]!);
  // Mean absolute difference of values in 0..1; 0.25 apart reads as unrelated.
  return Math.max(0, 1 - d / a.length / 0.25);
}

function without(project: Project, compositionId: string, nodeId: string): Project {
  return { ...project, compositions: project.compositions.map((c) => (c.composition_id === compositionId ? { ...c, nodes: c.nodes.filter((n) => n.node_id !== nodeId) } : c)) as Project["compositions"] };
}

export interface VisualReviewOptions {
  scenes?: VisualReviewScene[];
  profile?: ReferenceStyleProfile;
  /** Folder for the contact sheet. */
  outDir?: string;
  /** Sampling rate, default 6 per second. */
  fps?: number;
  ffmpegPath?: string;
}

export async function visualReview(projectDir: string, project: Project, compositionId: string, options: VisualReviewOptions = {}): Promise<VisualReview> {
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") throw new Error(`Video composition "${compositionId}" not found`);
  const T = 705_600_000;
  const seconds = comp.duration / T;
  const tpf = ticksPerFrame(comp.fps);
  const W = comp.stage.width;
  const H = comp.stage.height;
  const sh = Math.max(8, Math.round((SW * H) / W));
  const fps = options.fps ?? 6;
  const tickAt = (t: number) => Math.min(comp.duration - tpf, Math.max(0, Math.round((t * T) / tpf) * tpf));
  const renderer = new LocalRenderer(projectDir, options.ffmpegPath);
  const technical: TechnicalFinding[] = [];
  const frames: Frame[] = [];
  const sceneFrames = new Map<string, { at: number; canvas: Canvas }>();
  try {
    await renderer.prepare(project);
    const n = Math.max(2, Math.floor(seconds * fps));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / fps;
      const canvas = await renderer.renderFrame(project, compositionId, tickAt(t));
      const luma = toLuma(canvas, SW, sh);
      let sum = 0;
      for (const v of luma) sum += v;
      const mean = sum / luma.length;
      let v2 = 0;
      for (const v of luma) v2 += (v - mean) ** 2;
      frames.push({ t, luma, w: SW, h: sh, mean, std: Math.sqrt(v2 / luma.length) });
    }
    // Blank stretches (3+ samples), outside the first and last half second.
    for (let i = 0; i < frames.length; ) {
      const blank = (f: Frame) => (f.mean < 0.03 || f.mean > 0.97) && f.std < 0.02 && f.t > 0.5 && f.t < seconds - 0.5;
      if (!blank(frames[i]!)) {
        i++;
        continue;
      }
      let j = i;
      while (j < frames.length && blank(frames[j]!)) j++;
      if (j - i >= 3) technical.push({ check: "blank_frame", severity: "error", at: r2(frames[i]!.t), detail: `${r2((j - i) / fps)} s of ${frames[i]!.mean < 0.5 ? "black" : "white"} frames` });
      i = j;
    }
    // Frozen stretches over 3 s.
    let still = 0;
    let from = 0;
    for (let i = 1; i < frames.length; i++) {
      let d = 0;
      for (let k = 0; k < frames[i]!.luma.length; k++) d += Math.abs(frames[i]!.luma[k]! - frames[i - 1]!.luma[k]!);
      d /= frames[i]!.luma.length;
      if (d < 0.002) {
        if (!still) from = frames[i - 1]!.t;
        still += 1 / fps;
      } else {
        if (still > 3) technical.push({ check: "frozen_stretch", severity: "warning", at: r2(from), detail: `${r2(still)} s with no visible change` });
        still = 0;
      }
    }
    if (still > 3) technical.push({ check: "frozen_stretch", severity: "warning", at: r2(from), detail: `${r2(still)} s with no visible change` });

    // Text: safe zone, size, time to read, contrast against what is behind it.
    const minPx = Math.round((28 / 1920) * H);
    for (const node of comp.nodes) {
      if (node.type !== "text" || node.hidden) continue;
      const start = (node.timing?.start ?? 0) / T;
      const dur = (node.timing?.duration ?? comp.duration) / T;
      const mid = start + dur / 2;
      const list = evaluateComposition(project, compositionId, tickAt(mid));
      const item = list.items.find((i): i is Extract<DisplayItem, { type: "text" }> => i.node_id === node.node_id && i.type === "text");
      const words = (item?.content ?? "").split(/\s+/).filter(Boolean).length;
      const need = 0.5 + 0.3 * words;
      if (dur < need) technical.push({ check: "text_too_brief", severity: "warning", at: r2(start), node_id: node.node_id, detail: `"${(item?.content ?? node.name).slice(0, 40)}" is on screen ${r2(dur)} s; ${words} word(s) need about ${r2(need)} s` });
      if (!item || item.opacity < 0.5) continue;
      // The glyphs, not the layout box: centre a box of the text's real height in its layer box.
      const lines = Math.max(1, item.content.split("\n").length);
      const gh = Math.min(item.height, item.size * item.line_height * lines);
      const gy = item.vertical_align === "top" ? item.y : item.vertical_align === "bottom" ? item.y + item.height - gh : item.y + (item.height - gh) / 2;
      if (item.x < W * 0.05 - 1 || item.x + item.width > W * 0.95 + 1 || gy < H * 0.05 - 1 || gy + gh > H * 0.92 + 1) technical.push({ check: "text_outside_safe_zone", severity: "warning", at: r2(mid), node_id: node.node_id, detail: `"${item.content.slice(0, 40)}" reaches outside the safe zone (5% sides, 5% top, 8% bottom)` });
      if (item.size < minPx) technical.push({ check: "text_too_small", severity: "warning", at: r2(mid), node_id: node.node_id, detail: `"${item.content.slice(0, 40)}" is ${Math.round(item.size)} px; under ${minPx} px is hard to read on a phone` });
      const fg = hexLum(item.color);
      if (fg === undefined) continue;
      const behind = await renderer.renderFrame(without(project, compositionId, node.node_id), compositionId, tickAt(mid));
      const x0 = Math.max(0, Math.floor(item.x));
      const y0 = Math.max(0, Math.floor(gy));
      const bw = Math.max(1, Math.min(W - x0, Math.ceil(item.width)));
      const bh = Math.max(1, Math.min(H - y0, Math.ceil(gh)));
      const d = behind.getContext("2d").getImageData(x0, y0, bw, bh).data;
      const lums: number[] = [];
      for (let i = 0; i < d.length; i += 16) lums.push(relLum(d[i]!, d[i + 1]!, d[i + 2]!));
      lums.sort((a, b) => a - b);
      // The worst quarter of the background decides: text must read over its brightest (or darkest) parts too.
      const bg = fg > 0.5 ? lums[Math.floor(lums.length * 0.1)]! : lums[Math.floor(lums.length * 0.9)]!;
      const c = ratio(fg, bg);
      const glow = Boolean(item.shadow && item.shadow.blur > 0) || Boolean(item.outline) || Boolean(item.box);
      if (c < 3) technical.push({ check: "text_low_contrast", severity: glow && c >= 2 ? "warning" : c < 2 ? "error" : "warning", at: r2(mid), node_id: node.node_id, detail: `"${item.content.slice(0, 40)}" contrast ${r2(c)}:1 against the picture behind it${glow ? " (has a glow, outline or box that helps)" : ""}` });
    }

    // Scene composition signatures, at each scene's middle, with text hidden (the picture's composition).
    const scenes = options.scenes ?? [];
    const textIds = new Set(comp.nodes.filter((n) => n.type === "text").map((n) => n.node_id));
    const picture: Project = { ...project, compositions: project.compositions.map((c) => (c.composition_id === compositionId ? { ...c, nodes: c.nodes.filter((n) => !textIds.has(n.node_id)) } : c)) as Project["compositions"] };
    const sigs: { id: string; at: number; sig: Float32Array }[] = [];
    for (const s of scenes) {
      const at = (s.start + s.end) / 2;
      const full = await renderer.renderFrame(project, compositionId, tickAt(at));
      const copy = new Canvas(full.width, full.height);
      copy.getContext("2d").drawImage(full, 0, 0);
      sceneFrames.set(s.id, { at, canvas: copy });
      const pic = await renderer.renderFrame(picture, compositionId, tickAt(at));
      sigs.push({ id: s.id, at, sig: signature({ t: at, luma: toLuma(pic, SW, sh), w: SW, h: sh, mean: 0, std: 0 }) });
    }
    const repeated: SceneSimilarity[] = [];
    const nearest = sigs.map((a) => {
      let best: { id: string; s: number } | undefined;
      for (const b of sigs) {
        if (a === b) continue;
        const s = similarity(a.sig, b.sig);
        if (!best || s > best.s) best = { id: b.id, s };
      }
      return { id: a.id, at: r2(a.at), nearest: best?.id ?? null, similarity: best ? r3(best.s) : null };
    });
    for (let i = 0; i < sigs.length; i++)
      for (let j = i + 1; j < sigs.length; j++) {
        const s = similarity(sigs[i]!.sig, sigs[j]!.sig);
        if (s >= 0.92) repeated.push({ a: sigs[i]!.id, b: sigs[j]!.id, similarity: r3(s) });
      }

    // Editorial suggestions (heuristics, each with its basis).
    const editorial: EditorialNote[] = [];
    for (const p of repeated) editorial.push({ scene: p.b, note: `Scenes "${p.a}" and "${p.b}" share nearly the same composition; change the framing, scale or layout of one.`, basis: `layout and edge signature similarity ${p.similarity}` });
    for (const s of scenes) {
      const inside = frames.filter((f) => f.t >= s.start && f.t < s.end);
      if (s.end - s.start > 3 && inside.length > 2) {
        let m = 0;
        for (let i = 1; i < inside.length; i++) for (let k = 0; k < inside[i]!.luma.length; k += 4) m += Math.abs(inside[i]!.luma[k]! - inside[i - 1]!.luma[k]!);
        m /= (inside.length - 1) * (inside[0]!.luma.length / 4);
        if (m < 0.004) editorial.push({ scene: s.id, note: `"${s.id}" holds ${r2(s.end - s.start)} s with very little movement; a slow move or a second beat would keep it alive.`, basis: `mean frame change ${r3(m)}` });
      }
    }
    for (const f of frames) {
      const list = evaluateComposition(project, compositionId, tickAt(f.t));
      const words = list.items.filter((i): i is Extract<DisplayItem, { type: "text" }> => i.type === "text" && i.opacity > 0.5).reduce((a, i) => a + i.content.split(/\s+/).filter(Boolean).length, 0);
      if (words > 12) {
        editorial.push({ at: r2(f.t), note: "Many words on screen at once; split them over time or cut some.", basis: `${words} words visible` });
        break;
      }
    }
    if (scenes.length && scenes.at(-1)!.end - scenes.at(-1)!.start < 1.5) editorial.push({ scene: scenes.at(-1)!.id, note: "The last shot is short; an ending usually holds long enough to land.", basis: `${r2(scenes.at(-1)!.end - scenes.at(-1)!.start)} s` });

    // Against the reference: plain differences.
    let reference: ReferenceComparison[] | undefined;
    if (options.profile && scenes.length) {
      const m = options.profile.measured;
      // Internal cuts: histogram-free luma jumps between samples inside a scene.
      const internal: number[] = [];
      for (let i = 1; i < frames.length; i++) {
        const t = frames[i]!.t;
        if (scenes.some((s) => Math.abs(s.start - t) < 1 / fps + 0.01)) continue;
        let d = 0;
        for (let k = 0; k < frames[i]!.luma.length; k++) d += Math.abs(frames[i]!.luma[k]! - frames[i - 1]!.luma[k]!);
        if (d / frames[i]!.luma.length > 0.12) internal.push(t);
      }
      const cuts = [...scenes.slice(1).map((s) => s.start), ...internal].sort((a, b) => a - b);
      const shots = [0, ...cuts, seconds].slice(1).map((e, i, arr) => e - (i ? arr[i - 1]! : 0));
      const med = [...shots].sort((a, b) => a - b)[Math.floor(shots.length / 2)] ?? seconds;
      const cpm = (cuts.length / seconds) * 60;
      const quarter = (q: number) => (cuts.filter((c) => c >= (seconds * q) / 4 && c < (seconds * (q + 1)) / 4).length / (seconds / 4)) * 60;
      const rq = m.energy.map((e) => e.cuts_per_minute);
      const vq = [0, 1, 2, 3].map(quarter);
      const shape = (v: number[]) => v.map((x, i) => (i === 0 ? "" : x > v[i - 1]! * 1.15 ? "up" : x < v[i - 1]! * 0.85 ? "down" : "level")).slice(1).join("/");
      const moving = scenes.filter((s) => {
        const inside = frames.filter((f) => f.t >= s.start && f.t < s.end);
        if (inside.length < 2) return false;
        let d = 0;
        for (let i = 1; i < inside.length; i++) for (let k = 0; k < inside[i]!.luma.length; k += 4) d += Math.abs(inside[i]!.luma[k]! - inside[i - 1]!.luma[k]!);
        return d / ((inside.length - 1) * (inside[0]!.luma.length / 4)) > 0.004;
      }).length / scenes.length;
      const refMoving = 1 - (m.camera_mix.static ?? 0) - (m.camera_mix.unknown ?? 0);
      const diff = (a: number, b: number, more: string, less: string) => (a > b * 1.2 ? more : a < b * 0.8 ? less : "close to the reference");
      reference = [
        { metric: "cuts per minute", reference: m.cuts_per_minute, video: r2(cpm), note: `video ${diff(cpm, m.cuts_per_minute, "cuts faster than", "cuts slower than")}${diff(cpm, m.cuts_per_minute, "x", "y") === "close to the reference" ? "" : " the reference"} (${r2(cpm)} vs ${m.cuts_per_minute})` },
        { metric: "median shot seconds", reference: m.shot_seconds.median, video: r2(med), note: `median shot ${r2(med)} s vs ${m.shot_seconds.median} s` },
        { metric: "first cut seconds", reference: m.hook.first_cut ?? 0, video: r2(cuts[0] ?? seconds), note: `first cut at ${r2(cuts[0] ?? seconds)} s vs ${m.hook.first_cut ?? "none"} s` },
        { metric: "share of shots with movement", reference: r2(refMoving), video: r2(moving), note: `${Math.round(moving * 100)}% of scenes move vs ${Math.round(refMoving * 100)}% of the reference's running time` },
        { metric: "energy shape (cuts/min per quarter)", reference: rq.length, video: vq.length, note: `reference ${rq.map((x) => Math.round(x)).join(", ")} (${shape(rq)}); video ${vq.map((x) => Math.round(x)).join(", ")} (${shape(vq)})` },
      ];
    }

    let contact: string | undefined;
    if (options.outDir) {
      await mkdir(options.outDir, { recursive: true });
      const shots = scenes.length ? scenes.map((s) => sceneFrames.get(s.id)!) : await Promise.all(Array.from({ length: Math.ceil(seconds / 2) }, async (_, i) => {
        const at = i * 2 + 1;
        const c = await renderer.renderFrame(project, compositionId, tickAt(at));
        const copy = new Canvas(c.width, c.height);
        copy.getContext("2d").drawImage(c, 0, 0);
        return { at, canvas: copy };
      }));
      const cw = 270;
      const ch = Math.round((cw * H) / W);
      const cols = Math.min(6, shots.length);
      const rows = Math.ceil(shots.length / cols);
      const sheet = new Canvas(cols * (cw + 8) + 8, rows * (ch + 8) + 8);
      const g = sheet.getContext("2d");
      g.fillStyle = "#111";
      g.fillRect(0, 0, sheet.width, sheet.height);
      shots.forEach((s, i) => {
        const x = 8 + (i % cols) * (cw + 8);
        const y = 8 + Math.floor(i / cols) * (ch + 8);
        g.drawImage(s.canvas, x, y, cw, ch);
        g.fillStyle = "rgba(0,0,0,0.6)";
        g.fillRect(x, y, 74, 24);
        g.fillStyle = "#fff";
        g.font = "16px sans-serif";
        g.fillText(`${s.at.toFixed(2)}s`, x + 6, y + 17);
      });
      contact = path.join(options.outDir, "visual-review-contact.jpg");
      await writeFile(contact, await sheet.encode("jpeg", 85));
    }

    return {
      composition_id: compositionId,
      seconds: r2(seconds),
      frames_sampled: frames.length,
      method: [
        `Rendered with LayerStage's exporter painter at ${fps} samples/s; analysed at ${SW}x${sh} luma`,
        "Blank: mean luma < 0.03 or > 0.97 with std < 0.02 for 3+ samples; frozen: mean change < 0.002 for over 3 s",
        "Text: glyph box centred in its layer; safe zone 5% sides/top, 8% bottom; contrast = WCAG ratio of the text colour against the 10th/90th percentile of the pixels behind it, rendered with the text layer removed",
        "Composition similarity: 8x8 luma and edge-energy grids of each scene's middle frame with text hidden; 0.92 and above counts as the same composition",
        "Reference: scene starts plus luma jumps over 0.12 inside scenes count as cuts",
      ],
      technical,
      scene_signatures: nearest,
      repeated_compositions: repeated,
      ...(reference ? { reference } : {}),
      editorial,
      ...(contact ? { contact_sheet: contact } : {}),
    };
  } finally {
    renderer.dispose();
  }
}
