/**
 * Automated quality review of a video composition, by rendering it.
 *
 * Checks (each measured, none guessed):
 * - black frames, told apart from planned fades and dips;
 * - clips that play past the end of their file (they would freeze);
 * - text that does not fit its box, layers off the frame, text in the zones
 *   social apps cover;
 * - the same source moment used twice;
 * - missing or changed media files;
 * - after an export: decoded duration against the composition, audio peak
 *   (clipping) and level, and the exported frame against the renderer
 *   (encoding parity).
 *
 * Zero findings means none of these problems were measured. It does not mean
 * the edit is good; that is for a person to judge.
 */
import { spawn } from "node:child_process";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { TICKS_PER_SECOND, evaluateComposition, findComposition, isMediaNode, nowIso, secondsToTicks, ticksPerFrame, ticksToSeconds, type PatchOp, type Project, type QaFinding, type QaReport } from "@layerstage/core";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { extractFramePng, probeMedia } from "./media.ts";
import { LocalRenderer } from "./renderer.ts";
import type { ProjectStore } from "./store.ts";

const mean = (data: Uint8ClampedArray) => {
  let s = 0;
  for (let i = 0; i < data.length; i += 4) s += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
  return s / (data.length / 4) / 255;
};

function small(c: Canvas, w = 64): Uint8ClampedArray {
  const h = Math.max(1, Math.round((c.height * w) / c.width));
  const s = new Canvas(w, h);
  s.getContext("2d").drawImage(c, 0, 0, w, h);
  return s.getContext("2d").getImageData(0, 0, w, h).data;
}

/** Planned darkness: a fade, dip or flash layer is covering the frame at this moment. */
function intentionalDark(project: Project, compositionId: string, tick: number): boolean {
  const list = evaluateComposition(project, compositionId, tick);
  return list.items.some((i) => i.type === "rect" && /fade|dip|black/i.test(i.name) && i.opacity > 0.4);
}

export interface QaOptions {
  /** Moments to check, in seconds. Default: 16 spread over the video plus every cut. */
  times?: number[];
  /** Write a contact sheet PNG here (relative to the creative folder is the caller's business). */
  sheet?: (png: Buffer) => Promise<string>;
  /** An exported file of this composition to check too. */
  exportFile?: string;
}

export async function reviewComposition(store: ProjectStore, compositionId: string, options: QaOptions = {}): Promise<QaReport> {
  const project = await store.reload();
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") throw new Error(`"${compositionId}" is not a video composition`);
  const findings: QaFinding[] = [];
  const add = (f: Omit<QaFinding, "id" | "fixed">) => findings.push({ ...f, id: `qa-${findings.length + 1}`, fixed: false });
  const total = ticksToSeconds(comp.duration);
  const tpf = ticksPerFrame(comp.fps);

  // Media files present and unchanged.
  for (const issue of await store.verifyAssets()) add({ severity: "defect", check: "media", message: issue.message, intentional: false });

  // Clips past the end of their file, and the same source moment used twice.
  const ranges = new Map<string, { node: string; a: number; b: number }[]>();
  for (const n of comp.nodes) {
    if (!isMediaNode(n)) continue;
    const asset = project.assets[n.asset_id];
    const dur = n.timing?.duration ?? comp.duration;
    if (asset?.duration && n.source_start + dur > asset.duration + tpf) add({ severity: "defect", check: "freeze", message: `${n.name} plays ${(ticksToSeconds(n.source_start + dur - asset.duration)).toFixed(2)} s past the end of ${n.asset_id}, so its last frame freezes`, at_seconds: ticksToSeconds((n.timing?.start ?? 0) + asset.duration - n.source_start), node_ids: [n.node_id], intentional: false });
    if (n.type === "video") {
      const list = ranges.get(n.asset_id) ?? [];
      for (const r of list) {
        const overlap = Math.min(r.b, n.source_start + dur) - Math.max(r.a, n.source_start);
        if (overlap > Math.min(dur, r.b - r.a) * 0.5) add({ severity: "warning", check: "repeat", message: `${n.name} reuses ${ticksToSeconds(overlap).toFixed(1)} s of footage already shown in ${r.node}`, node_ids: [n.node_id, r.node], intentional: false });
      }
      list.push({ node: n.node_id, a: n.source_start, b: n.source_start + dur });
      ranges.set(n.asset_id, list);
    }
  }

  // Rendered moments: black frames, layout and safe zones.
  const cuts = comp.nodes.filter((n) => n.type === "video" || (n.type === "rect" && /background/i.test(n.name))).map((n) => ticksToSeconds(n.timing?.start ?? 0));
  const times = options.times ?? [...new Set([...Array.from({ length: 16 }, (_, i) => ((i + 0.5) * total) / 16), ...cuts.map((c) => c + 0.2)].map((t) => Math.round(Math.min(total - 1 / 30, Math.max(0, t)) * 100) / 100))].sort((a, b) => a - b).slice(0, 48);
  const renderer = new LocalRenderer(store.dir);
  const tiles: { t: number; c: Canvas }[] = [];
  const portrait = comp.stage.height > comp.stage.width;
  const seenLayout = new Set<string>();
  try {
    await renderer.prepare(project);
    for (const t of times) {
      const tick = Math.round(secondsToTicks(t) / tpf) * tpf;
      const frame = await renderer.renderFrame(project, compositionId, tick);
      const luma = mean(small(frame));
      // Text on a dark frame is a design choice (an end card, a dark title), not an empty frame.
      const words = luma < 0.025 ? renderer.layoutReport(project, compositionId, tick).visible.filter((v) => v.type === "text" && v.opacity > 0.5) : [];
      if (luma < 0.025 && words.length) add({ severity: "info", check: "black", message: `Dark frame at ${t.toFixed(2)} s with text on it ("${(words[0]!.text ?? "").slice(0, 30)}")`, at_seconds: t, intentional: true });
      else if (luma < 0.025) {
        const planned = intentionalDark(project, compositionId, tick);
        add({ severity: planned ? "info" : "defect", check: "black", message: planned ? `Black at ${t.toFixed(2)} s, from a planned fade or dip` : `The frame at ${t.toFixed(2)} s is black (mean luma ${luma.toFixed(3)}) with no fade planned`, at_seconds: t, intentional: planned });
      }
      if (tiles.length < 16 && times.indexOf(t) % Math.max(1, Math.ceil(times.length / 16)) === 0) {
        const c = new Canvas(frame.width, frame.height);
        c.getContext("2d").drawImage(frame, 0, 0);
        tiles.push({ t, c });
      }
      const r = renderer.layoutReport(project, compositionId, tick);
      for (const issue of r.issues) {
        const key = issue.replace(/\d+(\.\d+)?/g, "#");
        if (seenLayout.has(key)) continue;
        seenLayout.add(key);
        const node = /\(([a-z][a-z0-9_-]*)\)|([a-z][a-z0-9_-]{2,}) is partly/.exec(issue);
        const id = node ? (node[1] ?? node[2]!) : undefined;
        const check = issue.includes("outside the frame") ? "frame" : "text_fit";
        if (check === "frame" && id) {
          // A layer that only leaves the frame while it moves (a slide or a zoom) is a motion choice; its resting box decides.
          const n = comp.nodes.find((x) => x.node_id === id);
          if (n && n.type !== "audio") {
            const r0 = n.transform;
            const inside = r0.x >= -comp.stage.width * 0.02 && r0.y >= -comp.stage.height * 0.02 && r0.x + r0.width <= comp.stage.width * 1.02 && r0.y + r0.height <= comp.stage.height * 1.02;
            if (inside && n.animations?.some((a) => ["x", "y", "scale"].includes(a.property))) {
              seenLayout.add(key);
              add({ severity: "info", check: "frame", message: `${id} moves partly off the frame during its animation at ${t.toFixed(2)} s and rests inside it`, at_seconds: t, node_ids: [id], intentional: true });
              continue;
            }
          }
        }
        add({ severity: "defect", check, message: issue, at_seconds: t, ...(id ? { node_ids: [id] } : {}), intentional: false });
      }
      if (portrait) {
        for (const v of r.visible) {
          if (v.type !== "text") continue;
          const [, y, , h] = v.box;
          const key = `safe:${v.node_id}`;
          if (seenLayout.has(key)) continue;
          if (y + h > comp.stage.height * 0.88 || y < comp.stage.height * 0.05) {
            seenLayout.add(key);
            add({ severity: "warning", check: "safe_zone", message: `Text "${(v.text ?? "").slice(0, 40)}" sits where Reels and Shorts show their buttons and captions (top 5% or bottom 12%)`, at_seconds: t, node_ids: [v.node_id], intentional: false });
          }
        }
      }
    }
  } finally {
    renderer.dispose();
  }

  let sheet: string | undefined;
  if (options.sheet && tiles.length) {
    const cols = Math.min(4, tiles.length);
    const tw = portrait ? 200 : 320;
    const th = Math.round((tw * comp.stage.height) / comp.stage.width);
    const rows = Math.ceil(tiles.length / cols);
    const out = new Canvas(cols * (tw + 6) + 6, rows * (th + 26) + 6);
    const g = out.getContext("2d");
    g.fillStyle = "#16161c";
    g.fillRect(0, 0, out.width, out.height);
    tiles.forEach(({ t, c }, i) => {
      const x = 6 + (i % cols) * (tw + 6);
      const y = 6 + Math.floor(i / cols) * (th + 26);
      g.drawImage(c, x, y, tw, th);
      g.fillStyle = "#e8e8f0";
      g.font = "13px sans-serif";
      g.fillText(`${t.toFixed(2)}s`, x + 4, y + th + 17);
    });
    sheet = await options.sheet(await out.encode("png"));
  }

  let exp: QaReport["export"];
  if (options.exportFile) {
    const info = await probeMedia(options.exportFile);
    const expected = Math.round(ticksToSeconds(comp.duration) * (comp.fps.num / comp.fps.den));
    const frames = await countFrames(options.exportFile);
    if (Math.abs(frames - expected) > 1) add({ severity: "defect", check: "timing", message: `The export has ${frames} frames; the composition has ${expected}`, intentional: false });
    const vol = info.audio ? await volume(options.exportFile) : { peak: null, mean: null };
    if (vol.peak !== null && vol.peak >= -0.1) add({ severity: "defect", check: "clipping", message: `The exported sound reaches ${vol.peak} dBFS: it clips`, intentional: false });
    if (vol.mean !== null && vol.mean < -45) add({ severity: "warning", check: "silence", message: `The exported sound is very quiet (mean ${vol.mean} dBFS)`, intentional: false });
    if (!info.audio && comp.nodes.some((n) => n.type === "audio" && !n.hidden)) add({ severity: "defect", check: "audio", message: "The composition has sound but the export has no audio stream", intentional: false });
    // Encoding parity: the exported frame against the renderer's frame at the same moment.
    const t = Math.min(total - 0.1, total / 2);
    try {
      const renderer2 = new LocalRenderer(store.dir);
      await renderer2.prepare(project);
      const ref = small(await renderer2.renderFrame(project, compositionId, Math.round(secondsToTicks(t) / tpf) * tpf), 96);
      renderer2.dispose();
      const img = await loadImage(await extractFramePng(options.exportFile, t, 400));
      const c = new Canvas(img.width, img.height);
      c.getContext("2d").drawImage(img, 0, 0);
      const got = small(c, 96);
      let d = 0;
      for (let i = 0; i < Math.min(ref.length, got.length); i += 4) d += (Math.abs(ref[i]! - got[i]!) + Math.abs(ref[i + 1]! - got[i + 1]!) + Math.abs(ref[i + 2]! - got[i + 2]!)) / 3;
      const diff = d / (Math.min(ref.length, got.length) / 4) / 255;
      if (diff > 0.06) add({ severity: "defect", check: "parity", message: `The exported frame at ${t.toFixed(2)} s differs from the renderer by ${(diff * 100).toFixed(1)}% (mean pixel difference)`, at_seconds: t, intentional: false });
      else add({ severity: "info", check: "parity", message: `Exported frame at ${t.toFixed(2)} s matches the renderer within ${(diff * 100).toFixed(1)}% (encoding loss)`, at_seconds: t, intentional: false });
    } catch (error) {
      add({ severity: "warning", check: "parity", message: `Could not compare the export with the renderer: ${(error as Error).message}`, intentional: false });
    }
    exp = { file: options.exportFile, frames, expected_frames: expected, peak_dbfs: vol.peak, mean_dbfs: vol.mean };
  }

  return {
    schema_version: 1,
    composition_id: compositionId,
    revision: project.revision,
    checks: ["media", "freeze", "repeat", "black", "text_fit", "frame", ...(portrait ? ["safe_zone"] : []), ...(options.exportFile ? ["timing", "clipping", "silence", "parity"] : [])],
    findings: findings.slice(0, 500),
    passes: 0,
    ...(sheet ? { sheet } : {}),
    ...(exp ? { export: exp } : {}),
    created_at: nowIso(),
  };
}

async function ffmpegStderr(args: string[]): Promise<string> {
  const ff = await resolveFfmpeg();
  const child = spawn(ff.path, args, { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-20000)));
  await new Promise((r) => child.on("close", r));
  return err;
}

/** Decoded video frames of a file. */
export async function countFrames(file: string): Promise<number> {
  const err = await ffmpegStderr(["-hide_banner", "-nostdin", "-i", file, "-map", "0:v:0", "-f", "null", "-"]);
  const all = [...err.matchAll(/frame=\s*(\d+)/g)];
  return all.length ? Number(all.at(-1)![1]) : 0;
}

/** Peak and mean level of a file's sound, in dBFS, from FFmpeg's volumedetect. */
export async function volume(file: string): Promise<{ peak: number | null; mean: number | null }> {
  const err = await ffmpegStderr(["-hide_banner", "-nostdin", "-i", file, "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"]);
  const peak = /max_volume:\s*(-?[\d.]+) dB/.exec(err);
  const m = /mean_volume:\s*(-?[\d.]+) dB/.exec(err);
  return { peak: peak ? Number(peak[1]) : null, mean: m ? Number(m[1]) : null };
}

/**
 * Targeted fixes for what QA found: shrink text that does not fit, pull
 * layers back into the frame and inside the safe zone, trim clips that run
 * past their file. Only the named nodes change.
 */
export function fixOps(project: Project, compositionId: string, findings: QaFinding[]): { ops: PatchOp[]; fixed: string[] } {
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") return { ops: [], fixed: [] };
  const ops: PatchOp[] = [];
  const fixed: string[] = [];
  const done = new Set<string>();
  const tpf = ticksPerFrame(comp.fps);
  for (const f of findings) {
    if (f.intentional || f.fixed || f.severity === "info") continue;
    for (const id of f.node_ids ?? []) {
      const n = comp.nodes.find((x) => x.node_id === id);
      if (!n || n.locked || done.has(`${f.check}:${id}`)) continue;
      if (f.check === "text_fit" && n.type === "text") {
        ops.push({ op: "update_node", node_id: id, set: { style: { size: Math.max(8, Math.floor(n.style.size * 0.86)) } } });
      } else if ((f.check === "frame" || f.check === "safe_zone") && n.type !== "audio") {
        const t = n.transform;
        const H = comp.stage.height;
        const W = comp.stage.width;
        const top = f.check === "safe_zone" ? H * 0.06 : 0;
        const bottom = f.check === "safe_zone" ? H * 0.86 : H;
        const height = Math.min(t.height, bottom - top);
        const y = Math.min(Math.max(t.y, top), bottom - height);
        const width = Math.min(t.width, W);
        const x = Math.min(Math.max(t.x, 0), W - width);
        // Keyframed positions keep their shape, moved by the same amount.
        const dy = y - t.y;
        const dx = x - t.x;
        ops.push({ op: "update_node", node_id: id, set: { transform: { x, y, width, height } } });
        if ((dx || dy) && n.animations?.some((a) => a.property === "x" || a.property === "y")) ops.push({ op: "set_animations", node_id: id, animations: n.animations.map((a) => (a.property === "y" ? { ...a, keys: a.keys.map((k) => ({ ...k, value: k.value + dy })) } : a.property === "x" ? { ...a, keys: a.keys.map((k) => ({ ...k, value: k.value + dx })) } : a)) });
      } else if (f.check === "freeze" && isMediaNode(n)) {
        const asset = project.assets[n.asset_id];
        if (!asset?.duration || !n.timing) continue;
        const duration = Math.max(tpf, Math.floor((asset.duration - n.source_start) / tpf) * tpf);
        ops.push({ op: "update_node", node_id: id, set: { timing: { start: n.timing.start, duration } } });
      } else continue;
      done.add(`${f.check}:${id}`);
      fixed.push(f.id);
    }
  }
  return { ops, fixed: [...new Set(fixed)] };
}

export const QA_SECONDS = (s: number) => Math.round(s * TICKS_PER_SECOND);
