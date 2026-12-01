/** Layout evidence follows immutable rendered assets, so undo selects the matching
 * inspection as well as the matching pixels. This is DOM/SVG evidence, not OCR.
 */
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { evaluateComposition, findComposition, TICKS_PER_SECOND, ticksPerFrame, type Project } from "@layerstage/core";
import type { QualityRequest } from "./quality-director.ts";
import { resolveInside } from "./paths.ts";

interface Rect { x: number; y: number; width: number; height: number }
interface Element {
  element_id: string; identity: string; text: string; font_family: string; font_px: number;
  rendered_text_px: number; bounds: Rect; glyph_boxes: Rect[]; visible_glyphs: number; clipped_glyphs: number;
  visible_glyph_boxes?: Rect[];
  allow_overlap?: string[];
}
interface Finding {
  kind: "clipped_text" | "small_text" | "text_overlap" | "font_load_failure";
  basis: "technical" | "heuristic"; severity: "fix" | "review"; frame: number; time: number;
  element_id: string; related_element_id?: string; message: string; method: string; values: Record<string, number | string>;
}
interface Frame {
  frame: number; time: number; elements: Element[]; font_failures: string[]; findings: Finding[]; truncated: boolean; error?: string;
}
export interface SceneTextReport {
  schema_version: 1; stage: { width: number; height: number; fps: number };
  sampled_frames: Frame[]; findings: Finding[]; limitations: string[];
}
type Status = "missing" | "malformed" | "stale";
interface Stamp { sha256: string; width: number; height: number }
interface Envelope { format: "layerstage.scene-text-evidence"; version: 1; media: Stamp; report?: SceneTextReport; unavailable?: { status: Status; reason: string } }
export type SceneTextEvidence = { status: "complete" | "partial"; report: SceneTextReport } | { status: Status; reason: string };

const suffix = ".text-review.json";
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown, min = 0, max = 1e8): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const text = (value: unknown, max = 500): value is string => typeof value === "string" && value.length <= max;
const list = (value: unknown, max: number): value is unknown[] => Array.isArray(value) && value.length <= max;
const rect = (value: unknown): boolean => object(value) && finite(value.x, -1e8) && finite(value.y, -1e8) && finite(value.width) && finite(value.height);
const finding = (value: unknown): boolean => object(value)
  && ["clipped_text", "small_text", "text_overlap", "font_load_failure"].includes(String(value.kind))
  && ["technical", "heuristic"].includes(String(value.basis)) && ["fix", "review"].includes(String(value.severity))
  && finite(value.frame) && Number.isInteger(value.frame) && finite(value.time) && text(value.element_id, 320)
  && (value.related_element_id === undefined || text(value.related_element_id, 320)) && text(value.message, 1000) && text(value.method, 2000)
  && object(value.values) && Object.keys(value.values).length <= 40 && Object.values(value.values).every((v) => text(v, 1000) || finite(v, -1e8));

function report(value: unknown): value is SceneTextReport {
  if (!object(value) || value.schema_version !== 1 || !object(value.stage) || !finite(value.stage.width, 1, 65536) || !finite(value.stage.height, 1, 65536) || !finite(value.stage.fps, 1, 240)) return false;
  if (!list(value.sampled_frames, 12) || !value.sampled_frames.length || !list(value.findings, 1920) || !value.findings.every(finding) || !list(value.limitations, 32) || !value.limitations.every((v) => text(v, 2000))) return false;
  const times = new Set<number>();
  for (const frame of value.sampled_frames) {
    if (!object(frame) || !finite(frame.frame) || !Number.isInteger(frame.frame) || times.has(frame.frame) || !finite(frame.time) || Math.abs(frame.time - frame.frame / value.stage.fps) > 0.0001 || typeof frame.truncated !== "boolean" || (frame.error !== undefined && !text(frame.error, 1000))) return false;
    times.add(frame.frame);
    if (!list(frame.elements, 120) || !list(frame.font_failures, 32) || !frame.font_failures.every((v) => text(v, 240)) || !list(frame.findings, 160) || !frame.findings.every(finding)) return false;
    let glyphs = 0;
    for (const element of frame.elements) {
      if (!object(element) || !text(element.element_id, 320) || !["declared", "html-id", "dom-path"].includes(String(element.identity)) || !text(element.text, 400) || !text(element.font_family, 240) || !finite(element.font_px) || !finite(element.rendered_text_px) || !rect(element.bounds) || !finite(element.visible_glyphs) || !finite(element.clipped_glyphs) || !list(element.glyph_boxes, 2048) || !element.glyph_boxes.every(rect)) return false;
      if (element.allow_overlap !== undefined && (!list(element.allow_overlap, 40) || !element.allow_overlap.every((v) => text(v, 320)))) return false;
      if (element.visible_glyph_boxes !== undefined && (!list(element.visible_glyph_boxes, 2048) || !element.visible_glyph_boxes.every(rect) || element.visible_glyph_boxes.length > element.glyph_boxes.length)) return false;
      glyphs += element.glyph_boxes.length;
    }
    if (glyphs > 2048 || frame.findings.some((item) => !object(item) || item.frame !== frame.frame || item.time !== frame.time)) return false;
  }
  return true;
}

async function hash(file: string): Promise<string> {
  const sum = createHash("sha256");
  for await (const bytes of createReadStream(file)) sum.update(bytes);
  return sum.digest("hex");
}
async function json(file: string): Promise<unknown> {
  if ((await stat(file)).size > 8 * 1024 * 1024) throw new Error("The text inspection exceeds its 8 MiB limit.");
  return JSON.parse(await readFile(file, "utf8"));
}
const partial = (value: SceneTextReport) => value.sampled_frames.some((frame) => frame.truncated || Boolean(frame.error));

/** Raw renderer sidecars are stamped once they follow a render into the cache. */
export async function copySceneTextEvidence(sourceVideo: string, targetVideo: string, dimensions: { width: number; height: number }): Promise<void> {
  let unavailable: Envelope["unavailable"];
  let inspected: SceneTextReport | undefined;
  let sourceDigest: string | undefined;
  try {
    const value = await json(sourceVideo + suffix);
    const sourceHash = await hash(sourceVideo);
    sourceDigest = sourceHash;
    if (object(value) && value.format === "layerstage.scene-text-evidence") {
      const media = value.media;
      if (value.version !== 1 || !object(media) || media.sha256 !== sourceHash || media.width !== dimensions.width || media.height !== dimensions.height) unavailable = { status: "stale", reason: "The saved inspection does not match these rendered media bytes or dimensions." };
      else if (object(value.unavailable) && ["missing", "malformed", "stale"].includes(String(value.unavailable.status)) && text(value.unavailable.reason, 1000)) unavailable = value.unavailable as Envelope["unavailable"];
      else if (report(value.report)) inspected = value.report;
      else unavailable = { status: "malformed", reason: "The saved inspection has an invalid report." };
    } else if (report(value)) {
      const [videoInfo, evidenceInfo] = await Promise.all([stat(sourceVideo), stat(sourceVideo + suffix)]);
      if (evidenceInfo.mtimeMs + 2000 < videoInfo.mtimeMs) unavailable = { status: "stale", reason: "The unstamped inspection predates the rendered media." };
      else inspected = value;
    } else unavailable = { status: "malformed", reason: "The renderer inspection has an invalid or unbounded format." };
    if (inspected && (inspected.stage.width !== dimensions.width || inspected.stage.height !== dimensions.height)) { inspected = undefined; unavailable = { status: "stale", reason: "The inspected stage does not match the rendered media dimensions." }; }
  } catch (error) {
    unavailable = { status: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "malformed", reason: (error as Error).message.slice(0, 1000) };
  }
  const temp = targetVideo + suffix + "." + randomBytes(4).toString("hex") + ".tmp";
  try {
    const targetHash = await hash(targetVideo);
    if (inspected && targetHash !== sourceDigest) { inspected = undefined; unavailable = { status: "stale", reason: "The copied media differs from the inspected source video." }; }
    const envelope: Envelope = { format: "layerstage.scene-text-evidence", version: 1, media: { sha256: targetHash, ...dimensions }, ...(inspected ? { report: inspected } : { unavailable: unavailable ?? { status: "missing", reason: "No inspection is available." } }) };
    await writeFile(temp, JSON.stringify(envelope));
    await rename(temp, targetVideo + suffix);
  } catch {
    // Rendering/import remains valid. An absent or stale sidecar is a QA finding.
  } finally {
    await rm(temp, { force: true });
  }
}

export async function readSceneTextEvidence(video: string, expected: Stamp, sidecar = video + suffix): Promise<SceneTextEvidence> {
  try {
    const value = await json(sidecar);
    if (!object(value) || value.format !== "layerstage.scene-text-evidence" || value.version !== 1 || !object(value.media)) return { status: "malformed", reason: "The inspection has no valid media stamp." };
    if (value.media.sha256 !== expected.sha256 || value.media.width !== expected.width || value.media.height !== expected.height || await hash(video) !== expected.sha256) return { status: "stale", reason: "The inspection does not match the active asset's bytes and dimensions." };
    if (object(value.unavailable) && ["missing", "malformed", "stale"].includes(String(value.unavailable.status)) && text(value.unavailable.reason, 1000)) return value.unavailable as { status: Status; reason: string };
    if (!report(value.report)) return { status: "malformed", reason: "The saved inspection has an invalid or empty report." };
    if (value.report.stage.width !== expected.width || value.report.stage.height !== expected.height) return { status: "stale", reason: "The report stage differs from the active asset." };
    return { status: partial(value.report) ? "partial" : "complete", report: value.report };
  } catch (error) {
    return { status: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "malformed", reason: (error as Error).message.slice(0, 1000) };
  }
}

export interface NativeSceneTextBox extends Rect { node_id: string; text: string; caption: boolean; rotation?: number; opacity?: number }
export interface SceneTextQuality {
  requests: QualityRequest[]; notes: string[];
  measured: { scenes: number; complete: number; partial: number; unavailable: number; sampled_frames: number; technical: number; heuristic: number; caption_overlaps: number };
}
const normalized = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const sec = (ticks: number) => ticks / TICKS_PER_SECOND;
const rounded = (value: number) => Math.round(value * 1000) / 1000;

/** Only the asset currently selected by a source-backed clip is inspected. */
export async function reviewSceneTextEvidence(projectDir: string, project: Project, compositionId: string, sceneNodeIds: readonly string[], nativeBoxes?: (tick: number) => NativeSceneTextBox[]): Promise<SceneTextQuality> {
  const result: SceneTextQuality = { requests: [], notes: [], measured: { scenes: 0, complete: 0, partial: 0, unavailable: 0, sampled_frames: 0, technical: 0, heuristic: 0, caption_overlaps: 0 } };
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") return result;
  const ids = new Set(sceneNodeIds), step = ticksPerFrame(comp.fps);
  const seen = new Map<string, QualityRequest>();
  const add = (key: string, request: QualityRequest) => {
    const known = seen.get(key);
    if (known) { known.until = Math.max(known.until ?? known.at, request.at); known.evidence.values.samples = Number(known.evidence.values.samples ?? 1) + 1; return; }
    seen.set(key, request); result.requests.push(request);
  };
  for (const node of comp.nodes) {
    if (node.type !== "video" || !node.timing || node.hidden || node.transform.opacity <= 0 || !ids.has(node.node_id)) continue;
    const asset = project.assets[node.asset_id];
    if (!asset || asset.kind !== "video") continue;
    result.measured.scenes++;
    let evidence: SceneTextEvidence;
    try {
      const file = await resolveInside(projectDir, asset.path), sidecar = await resolveInside(projectDir, asset.path + suffix);
      evidence = await readSceneTextEvidence(file, { sha256: asset.sha256, width: asset.width ?? 0, height: asset.height ?? 0 }, sidecar);
    } catch (error) { evidence = { status: "missing", reason: (error as Error).message }; }
    const start = sec(node.timing.start), end = sec(node.timing.start + node.timing.duration), offset = start - sec(node.source_start);
    if (!("report" in evidence)) {
      result.measured.unavailable++;
      result.requests.push({ id: `scene_text_unavailable:${node.node_id}`, at: start, skill: "quality", severity: "fix", check: "scene_text_unavailable", node_id: node.node_id, issue: `Text inspection for ${node.name} is ${evidence.status}: ${evidence.reason}`, evidence: { values: { asset_id: node.asset_id, status: evidence.status }, method: "Bounded DOM/SVG sidecar validated against the active rendered asset's SHA-256 and dimensions." }, request: "Render this source scene with the current LayerStage renderer and inspect its text layout before marking this check complete.", tool_hint: "production_render_scene" });
      continue;
    }
    const report = evidence.report;
    if (evidence.status === "partial") result.requests.push({ id: `scene_text_incomplete:${node.node_id}`, at: start, skill: "quality", severity: "fix", check: "scene_text_incomplete", node_id: node.node_id, issue: `Text inspection for ${node.name} is incomplete or reached its inspection limit.`, evidence: { values: { failed_frames: report.sampled_frames.filter((f) => f.error).length, truncated_frames: report.sampled_frames.filter((f) => f.truncated).length }, method: "The renderer explicitly reported a failed or truncated sampled-frame inspection." }, request: "Inspect the affected source scene in smaller sections or reduce its text inspection workload, then rerun the review.", tool_hint: "production_render_scene" });
    result.notes.push(...report.limitations.map((note) => `Scene text: ${note}`));
    let geometryNoted = false, visibleSamples = 0;
    for (const frame of report.sampled_frames) {
      const at = frame.time + offset;
      if (at < start - 1e-6 || at >= end - 1e-6 || at < 0 || at >= sec(comp.duration)) continue;
      result.measured.sampled_frames++;
      const tick = Math.max(0, Math.min(comp.duration - step, Math.round(at * TICKS_PER_SECOND / step) * step));
      const displayed = evaluateComposition(project, compositionId, tick).items.find((item) => item.node_id === node.node_id && item.type === "video");
      if (!displayed || displayed.opacity < .1) continue;
      visibleSamples++;
      for (const item of frame.findings) {
        const technical = item.kind === "clipped_text" || item.kind === "font_load_failure";
        result.measured[technical ? "technical" : "heuristic"]++;
        add(`${node.node_id}:${item.kind}:${item.element_id}:${item.related_element_id ?? ""}`, {
          id: `scene_${item.kind}@${rounded(at)}:${node.node_id}:${item.element_id}`, at: rounded(at), skill: "motion", severity: technical ? "fix" : "improve", check: `scene_${item.kind}`, node_id: node.node_id,
          issue: `${node.name}, element ${item.element_id}: ${item.message}`,
          evidence: { values: { ...item.values, element_id: item.element_id, container_node_id: node.node_id, ...(item.related_element_id ? { related_element_id: item.related_element_id } : {}), basis: item.basis, source_frame: frame.frame, source_time: frame.time, samples: 1 }, method: item.method },
          request: `Review and edit source element ${item.element_id} inside scene clip ${node.node_id}; ${technical ? "correct the clipped layout or failed font" : "confirm the intended layout and improve readability"}. Keep the scene's stable identifiers and the person's other edits.`, tool_hint: "production_write_file",
        });
      }
      if (!nativeBoxes || frame.error) continue;
      const straightforward = displayed.type === "video" && Math.abs(displayed.x) < .01 && Math.abs(displayed.y) < .01 && Math.abs(displayed.width - comp.stage.width) < .01 && Math.abs(displayed.height - comp.stage.height) < .01 && !displayed.rotation && !displayed.flip_x && !displayed.flip_y && report.stage.width === comp.stage.width && report.stage.height === comp.stage.height && Math.abs(sec(displayed.source_time) - frame.time) < 1 / report.stage.fps;
      if (!straightforward) {
        if (!geometryNoted) { result.notes.push(`${node.name}: DOM/native text overlap was not mapped through a crop, transformed scene or unmatched source frame.`); geometryNoted = true; }
        continue;
      }
      for (const native of nativeBoxes(tick)) {
        if (native.rotation) { result.notes.push(`Native text ${native.node_id}: DOM/native overlap was not mapped through rotated text.`); continue; }
        if ((native.opacity ?? 1) < .1) continue;
        for (const element of frame.elements) {
          if (!element.visible_glyphs || element.allow_overlap?.some((id) => id === "*" || id === native.node_id || id === `native:${native.node_id}`)) continue;
          let hit: { w: number; h: number } | undefined;
          for (const glyph of element.visible_glyph_boxes ?? (element.clipped_glyphs ? [] : element.glyph_boxes)) {
            const x = Math.min(native.x + native.width, glyph.x + glyph.width) - Math.max(native.x, glyph.x), y = Math.min(native.y + native.height, glyph.y + glyph.height) - Math.max(native.y, glyph.y);
            if (x >= 3 && y >= 3) { hit = { w: x, h: y }; break; }
          }
          if (!hit) continue;
          const sameWords = normalized(native.text).length >= 4 && normalized(native.text) === normalized(element.text);
          result.measured.caption_overlaps++;
          add(`${node.node_id}:native:${native.node_id}:${element.element_id}`, {
            id: `scene_native_text_overlap@${rounded(at)}:${node.node_id}:${native.node_id}:${element.element_id}`, at: rounded(at), skill: native.caption ? "caption" : "motion", severity: "improve", check: "scene_native_text_overlap", node_id: node.node_id,
            issue: `${native.caption ? "Caption" : "Native text"} ${native.node_id} ${sameWords ? "repeats the same words as" : "intersects"} rendered scene element ${element.element_id} in ${node.name}.`,
            evidence: { values: { element_id: element.element_id, container_node_id: node.node_id, native_node_id: native.node_id, native_text: native.text.slice(0, 400), scene_text: element.text, normalized_native_text: normalized(native.text).slice(0, 400), normalized_scene_text: normalized(element.text).slice(0, 400), same_normalized_words: sameWords, overlap_width_px: rounded(hit.w), overlap_height_px: rounded(hit.h), source_time: frame.time, samples: 1, basis: "heuristic" }, method: "DOM character Range boxes intersect the native layer's measured text box at the matching timeline frame, for an unrotated full-stage source scene. This does not infer compositional intent." },
            request: `Check native text layer ${native.node_id} against source element ${element.element_id} in scene clip ${node.node_id}. Move or remove competing copy, or explicitly allow the intended overlap.`, tool_hint: "project_apply_patch",
          });
        }
      }
    }
    if (!visibleSamples) {
      result.measured.partial++;
      result.requests.push({ id: `scene_text_coverage:${node.node_id}`, at: start, skill: "quality", severity: "fix", check: "scene_text_incomplete", node_id: node.node_id,
        issue: `No inspected frame covers the visible part of ${node.name} at its current source trim.`,
        evidence: { values: { source_start_seconds: sec(node.source_start), clip_duration_seconds: sec(node.timing.duration), available_samples: report.sampled_frames.length }, method: "Sidecar sample times were mapped to the clip timeline and checked against the active video layer's visibility." },
        request: "Render or inspect frames inside this clip's current source interval before marking its text layout check complete.", tool_hint: "production_render_scene" });
    } else result.measured[evidence.status]++;
  }
  result.notes = [...new Set(result.notes)];
  return result;
}
