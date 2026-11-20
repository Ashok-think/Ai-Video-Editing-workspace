/**
 * Frame review: a person circles something on one frame of a video, writes
 * what should change, and an agent makes exactly that change.
 *
 *   ReviewComment   where (composition, tick), what was circled (a mark in
 *                   stage pixels), the words, and the layers the mark
 *                   resolved to at that frame.
 *   EditRequest     everything the agent needs for a targeted revision:
 *                   the target layers with their state at that frame, the
 *                   other layers on screen (context only), the scope it may
 *                   touch and guardrails. Structured JSON plus a prompt text.
 *   checkPatchScope enforces the scope: a patch that touches any layer,
 *                   shared copy, brand token or composition setting outside
 *                   the circled layers is rejected before it is applied.
 *
 * Comments live next to project.json (reviews/comments.json), not in it, so
 * the project format stays unchanged and reviewing never changes a render.
 * Pure TypeScript, no I/O.
 */
import { z } from "zod";
import { evaluateComposition, resolveText, type DisplayItem } from "./evaluate.ts";
import { PatchOp } from "./patch.ts";
import { findComposition, findNode, usageOf } from "./query.ts";
import { Id, type Composition, type Node, type Project, type VideoComposition } from "./schema.ts";
import { formatTimecode, ticksToFrame, ticksToSeconds, MAX_DURATION_TICKS } from "./time.ts";

export const REVIEW_FORMAT = "layerstage.reviews";
export const EDIT_REQUEST_FORMAT = "layerstage.edit-request";

const Coord = z.number().min(-100_000).max(100_000);
export const ReviewPoint = z.tuple([Coord, Coord]);

/**
 * What the person drew, in stage pixels of the composition.
 * - "circle": a closed freehand loop (the usual "circle it" gesture);
 * - "freehand": an open stroke, closed for hit testing;
 * - "box": two corners.
 */
export const ReviewMark = z.strictObject({
  kind: z.enum(["circle", "freehand", "box", "arrow", "pin", "select"]),
  points: z.array(ReviewPoint).min(1).max(2000),
}).refine(({ kind, points }) => kind === "pin" || kind === "select" ? points.length === 1 : points.length >= 2, "Invalid point count for this mark");

export const ReviewAuthor = z.strictObject({
  kind: z.enum(["person", "agent"]),
  name: z.string().min(1).max(100),
});

export const ReviewResolution = z.strictObject({
  revision: z.number().int().nonnegative(),
  actor: z.string().max(100),
  at: z.string().max(40),
  summary: z.string().max(1000).optional(),
  changed_nodes: z.array(Id).max(500),
});

export const ReviewComment = z.strictObject({
  comment_id: Id,
  composition_id: Id,
  /** The frame the person was looking at, in ticks (frame-aligned). */
  tick: z.number().int().nonnegative().max(MAX_DURATION_TICKS),
  mark: ReviewMark,
  text: z.string().trim().min(1).max(2000),
  author: ReviewAuthor,
  created_at: z.string().max(40),
  /** Project revision the person was looking at. */
  base_revision: z.number().int().nonnegative(),
  /** Layers the mark resolved to at that frame, primary first. Empty when the mark is on empty stage. */
  targets: z.array(Id).max(20),
  status: z.enum(["open", "resolved", "rejected"]),
  resolution: ReviewResolution.optional(),
  approval_required: z.boolean().optional(),
  proposal: z.strictObject({
    base_revision: z.number().int().nonnegative(),
    ops: z.array(PatchOp).min(1).max(100),
    actor: z.string().max(100),
    summary: z.string().max(1000).optional(),
  }).optional(),
});

export const ReviewFile = z.strictObject({
  format: z.literal(REVIEW_FORMAT),
  version: z.literal(1),
  comments: z.array(ReviewComment).max(5000),
});

export type ReviewPoint = z.infer<typeof ReviewPoint>;
export type ReviewMark = z.infer<typeof ReviewMark>;
export type ReviewAuthor = z.infer<typeof ReviewAuthor>;
export type ReviewResolution = z.infer<typeof ReviewResolution>;
export type ReviewComment = z.infer<typeof ReviewComment>;
export type ReviewFile = z.infer<typeof ReviewFile>;

export interface MarkBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function markBounds(mark: ReviewMark): MarkBounds {
  const xs = mark.points.map((p) => p[0]);
  const ys = mark.points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Whether a stage point is inside the mark (even-odd rule; open strokes are closed). */
export function markContains(mark: ReviewMark, x: number, y: number): boolean {
  if (mark.kind === "box" || mark.points.length < 3) {
    const b = markBounds(mark);
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  }
  const pts = mark.points;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const DEG = Math.PI / 180;

/** Point of an item's rotated box at local fractions (u, v) in 0..1. */
function itemPoint(item: DisplayItem, u: number, v: number): [number, number] {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const a = item.rotation * DEG;
  const px = (u - 0.5) * item.width;
  const py = (v - 0.5) * item.height;
  return [cx + px * Math.cos(a) - py * Math.sin(a), cy + px * Math.sin(a) + py * Math.cos(a)];
}

function itemContainsPoint(item: DisplayItem, x: number, y: number): boolean {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const a = -item.rotation * DEG;
  const dx = x - cx;
  const dy = y - cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= item.width / 2 && Math.abs(ly) <= item.height / 2;
}

export interface MarkCandidate {
  node_id: string;
  name: string;
  type: DisplayItem["type"];
  /** Share of the layer's box inside the mark, 0..1. Circling a layer gives values near 1. */
  coverage: number;
  /** Share of the mark covered by the layer's box, 0..1. A background layer covers the whole mark. */
  fill: number;
  /** Layer box at that frame, after animation. */
  bounds: MarkBounds;
  rotation: number;
  opacity: number;
  /** Index in paint order at that frame (higher is on top). */
  z: number;
  score: number;
}

const GRID = 24;

/**
 * Layers under a mark at one frame, best first. A layer counts when a
 * meaningful part of its visible box is inside the mark, or when the mark sits
 * mostly inside a layer that is not a full-frame background. Hidden and fully
 * transparent layers at that frame are ignored, so a person can only target
 * what they could see.
 */
export function resolveMarkTargets(project: Project, compositionId: string, tick: number, mark: ReviewMark): MarkCandidate[] {
  const list = evaluateComposition(project, compositionId, tick);
  const stageArea = list.width * list.height;
  const b = markBounds(mark);
  // Samples of the mark area, for "how much of the mark does this layer fill".
  const markSamples: [number, number][] = [];
  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const x = b.x + ((i + 0.5) / GRID) * Math.max(1, b.width);
      const y = b.y + ((j + 0.5) / GRID) * Math.max(1, b.height);
      if (markContains(mark, x, y)) markSamples.push([x, y]);
    }
  const out: MarkCandidate[] = [];
  const point = ["arrow", "pin", "select"].includes(mark.kind) ? mark.points.at(-1) : undefined;
  list.items.forEach((item, z) => {
    if (item.opacity <= 0.02 || item.width <= 0 || item.height <= 0) return;
    let inside = 0;
    let total = 0;
    if (point && !itemContainsPoint(item, point[0], point[1])) return;
    for (let i = 0; !point && i < GRID; i++)
      for (let j = 0; j < GRID; j++) {
        // Only the part of the box on stage counts: a person cannot circle what is off frame.
        const [x, y] = itemPoint(item, (i + 0.5) / GRID, (j + 0.5) / GRID);
        if (x < 0 || y < 0 || x > list.width || y > list.height) continue;
        total++;
        if (markContains(mark, x, y)) inside++;
      }
    if (!point && !total) return;
    const coverage = point ? 0 : inside / total;
    const fill = point ? 1 : markSamples.length ? markSamples.filter(([x, y]) => itemContainsPoint(item, x, y)).length / markSamples.length : 0;
    const area = item.width * item.height;
    const background = area >= stageArea * 0.85;
    if (coverage < 0.25 && (fill < 0.6 || (background && item.type !== "video" && !point))) return;
    // Circling around a layer (high coverage) beats a layer the mark merely sits on;
    // backgrounds lose to anything drawn on top; ties go to the top layer.
    const score = coverage * 1 + (background ? 0 : fill * 0.35) - (background ? 0.6 : 0) + z * 1e-4;
    out.push({
      node_id: item.node_id,
      name: item.name,
      type: item.type,
      coverage: Math.round(coverage * 1000) / 1000,
      fill: Math.round(fill * 1000) / 1000,
      bounds: { x: Math.round(item.x), y: Math.round(item.y), width: Math.round(item.width), height: Math.round(item.height) },
      rotation: item.rotation,
      opacity: Math.round(item.opacity * 1000) / 1000,
      z,
      score: Math.round(score * 1000) / 1000,
    });
  });
  return out.sort((x, y) => y.score - x.score);
}

/** The layers a comment should target: the best candidate, plus others circled almost as completely. */
export function pickTargets(candidates: MarkCandidate[], max = 3): string[] {
  const best = candidates[0];
  if (!best) return [];
  return candidates.filter((c) => c === best || (c.coverage >= 0.8 && c.score >= best.score - 0.15)).slice(0, max).map((c) => c.node_id);
}

export interface EditScope {
  /** Layers the patch may change. */
  node_ids: string[];
  /** Shared copy the patch may change: only variables used by nothing but the target layers. */
  variables: string[];
  /** Whether the patch may add new layers (for example a highlight behind the target). Default false. */
  allow_new_nodes?: boolean;
}

export interface ScopeViolation {
  op_index: number;
  op: PatchOp["op"];
  reason: string;
}

/** Variables that only the given nodes use, anywhere in the project. */
export function privateVariables(project: Project, nodeIds: readonly string[]): string[] {
  const ids = new Set(nodeIds);
  const used = new Map<string, Set<string>>();
  for (const c of project.compositions)
    for (const n of c.nodes)
      if (n.type === "text" && "variable" in n.text) {
        const set = used.get(n.text.variable) ?? new Set<string>();
        set.add(n.node_id);
        used.set(n.text.variable, set);
      }
  return [...used].filter(([, users]) => [...users].every((u) => ids.has(u))).map(([name]) => name);
}

/**
 * Checks that every operation stays inside the scope. Token, composition,
 * project and asset removals are always outside a targeted revision because
 * they restyle or retime other layers. Adding an asset is allowed (swapping a
 * picture needs one) because an unused asset changes no frame.
 */
export function checkPatchScope(ops: readonly PatchOp[], scope: EditScope): ScopeViolation[] {
  const nodes = new Set(scope.node_ids);
  const vars = new Set(scope.variables);
  const out: ScopeViolation[] = [];
  ops.forEach((op, op_index) => {
    const bad = (reason: string) => out.push({ op_index, op: op.op, reason });
    switch (op.op) {
      case "update_node":
      case "set_animations":
      case "remove_node":
      case "reorder_node":
        if (!nodes.has(op.node_id)) bad(`layer "${op.node_id}" is not part of this comment (allowed: ${[...nodes].join(", ") || "none"})`);
        else if (op.op === "update_node" && !Object.keys(op.set ?? {}).length && !op.unset?.length) bad(`update_node needs "set" (and/or "unset"), for example {"op":"update_node","node_id":"${op.node_id}","set":{"style":{"color":"#ff0000"}}}`);
        break;
      case "add_node":
        if (!scope.allow_new_nodes) bad("adding layers is not allowed for this comment");
        break;
      case "set_variable":
      case "remove_variable":
        if (!vars.has(op.name)) bad(`shared copy "${op.name}" is used by layers outside this comment; give the target its own text instead`);
        break;
      case "add_asset":
        break;
      case "set_token":
      case "remove_token":
        bad(`brand token "${op.name}" restyles every layer that uses it; set the colour or font on the target layer instead`);
        break;
      default:
        bad(`"${op.op}" changes more than the circled layers`);
    }
  });
  return out;
}

export interface EditRequestTarget {
  node_id: string;
  name: string;
  type: Node["type"];
  /** Box at the commented frame, after animation, in stage pixels. */
  bounds_at_frame?: MarkBounds;
  /** How much of the layer the person circled, 0..1. */
  coverage?: number;
  timing: { start_seconds: number; end_seconds: number };
  /** The node as stored: edit these fields. */
  node: Node;
  /** Words on screen for text layers. */
  text?: string;
  /** Shared copy this text layer uses, and the compositions that use it. */
  variable?: { name: string; used_in: string[]; private: boolean };
}

export interface EditRequest {
  format: typeof EDIT_REQUEST_FORMAT;
  version: 1;
  comment_id: string;
  instruction: string;
  base_revision: number;
  current_revision: number;
  composition: { composition_id: string; name: string; width: number; height: number; fps?: string; duration_seconds?: number };
  at: { tick: number; seconds: number; frame?: number; timecode?: string };
  mark: { kind: ReviewMark["kind"]; bounds: MarkBounds };
  targets: EditRequestTarget[];
  /** Everything else on screen at that frame: context, not to be changed. */
  on_screen: { node_id: string; name: string; type: string; bounds: MarkBounds; text?: string }[];
  scope: EditScope & { allowed_ops: string[] };
  /** The exact operation shape for review_apply, filled with the first target's current values: change what the comment asks. */
  example_ops: PatchOp[];
  guardrails: string[];
  /** The same request as text, for agents that read prose. */
  prompt: string;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

function nodeRange(composition: Composition, node: Node): { start_seconds: number; end_seconds: number } {
  if (composition.kind !== "video") return { start_seconds: 0, end_seconds: 0 };
  const start = node.timing?.start ?? 0;
  const dur = node.timing?.duration ?? composition.duration - start;
  return { start_seconds: round(ticksToSeconds(start)), end_seconds: round(ticksToSeconds(start + dur)) };
}

export const REVIEW_GUARDRAILS = [
  "Change only the target layers listed in scope.node_ids. Everything else on screen is context.",
  "Keep the target's timing, position and animation unless the comment asks to change them.",
  "Do not change brand tokens, shared copy used elsewhere, other layers, the music or the composition settings.",
  "If the comment cannot be done within the scope, say so instead of editing other layers.",
  "Apply the change with review_apply (comment_id, base_revision, ops). Out-of-scope operations are rejected and nothing is written.",
];

/** An update_node template with the node's current editable values, so an agent sees the exact shape. */
function exampleOps(node: Node | undefined): PatchOp[] {
  if (!node) return [];
  switch (node.type) {
    case "text":
      return [{ op: "update_node", node_id: node.node_id, set: { text: node.text, style: { color: node.style.color, size: node.style.size } } }];
    case "rect":
      return [{ op: "update_node", node_id: node.node_id, set: { fill: node.fill } }];
    case "image":
    case "video":
      return [{ op: "update_node", node_id: node.node_id, set: { transform: { opacity: node.transform.opacity } } }];
    case "audio":
      return [{ op: "update_node", node_id: node.node_id, set: { volume: node.volume } }];
  }
}

/** Builds the agent-facing request for one comment from the current project. */
export function buildEditRequest(project: Project, comment: ReviewComment): EditRequest {
  const composition = findComposition(project, comment.composition_id);
  if (!composition) throw new Error(`Unknown composition "${comment.composition_id}"`);
  const video = composition.kind === "video" ? (composition as VideoComposition) : undefined;
  const candidates = resolveMarkTargets(project, composition.composition_id, comment.tick, comment.mark);
  const byId = new Map(candidates.map((c) => [c.node_id, c]));
  const list = evaluateComposition(project, composition.composition_id, comment.tick);
  const targets: EditRequestTarget[] = [];
  for (const id of comment.targets) {
    const loc = findNode(project, id);
    if (!loc) continue;
    const c = byId.get(id);
    const item = list.items.find((i) => i.node_id === id);
    const t: EditRequestTarget = {
      node_id: id,
      name: loc.node.name,
      type: loc.node.type,
      ...(item ? { bounds_at_frame: { x: Math.round(item.x), y: Math.round(item.y), width: Math.round(item.width), height: Math.round(item.height) } } : {}),
      ...(c ? { coverage: c.coverage } : {}),
      timing: nodeRange(composition, loc.node),
      node: loc.node,
    };
    if (loc.node.type === "text") {
      t.text = resolveText(project, loc.node);
      if ("variable" in loc.node.text) {
        const name = loc.node.text.variable;
        t.variable = { name, used_in: usageOf(project, "variable", name), private: privateVariables(project, comment.targets).includes(name) };
      }
    }
    targets.push(t);
  }
  const targetIds = new Set(comment.targets);
  const on_screen = list.items
    .filter((i) => !targetIds.has(i.node_id) && i.opacity > 0.02)
    .map((i) => ({
      node_id: i.node_id,
      name: i.name,
      type: i.type,
      bounds: { x: Math.round(i.x), y: Math.round(i.y), width: Math.round(i.width), height: Math.round(i.height) },
      ...(i.type === "text" ? { text: i.content } : {}),
    }));
  const scope = { node_ids: [...comment.targets], variables: privateVariables(project, comment.targets), allow_new_nodes: false, allowed_ops: ["update_node", "set_animations", "add_asset", "set_variable (private variables only)"] };
  const at = {
    tick: comment.tick,
    seconds: round(ticksToSeconds(comment.tick)),
    ...(video ? { frame: ticksToFrame(comment.tick, video.fps), timecode: formatTimecode(comment.tick, video.fps) } : {}),
  };
  const example_ops = exampleOps(targets[0]?.node);
  const mark = { kind: comment.mark.kind, bounds: (() => { const b = markBounds(comment.mark); return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })() };
  const lines = [
    "## LayerStage frame comment (edit request v1)",
    "",
    comment.text,
    "",
    `Comment: ${comment.comment_id}`,
    `Composition: ${composition.composition_id} (${composition.name}), ${composition.stage.width}x${composition.stage.height}`,
    `Frame: ${at.seconds.toFixed(3)} s${at.timecode ? ` (${at.timecode}, frame ${at.frame})` : ""}`,
    `Circled area: x=${mark.bounds.x}, y=${mark.bounds.y}, width=${mark.bounds.width}, height=${mark.bounds.height}`,
    `Project revision: ${project.revision} (comment made at ${comment.base_revision})`,
    "",
    targets.length ? "Target layers:" : "No layer is under the mark. Ask the person what to change, or add a layer only if they asked for one.",
    ...targets.map((t) => `- ${t.node_id} "${t.name}" (${t.type})${t.text !== undefined ? ` text=${JSON.stringify(t.text)}` : ""}${t.bounds_at_frame ? ` at x=${t.bounds_at_frame.x}, y=${t.bounds_at_frame.y}, ${t.bounds_at_frame.width}x${t.bounds_at_frame.height}` : ""}, on screen ${t.timing.start_seconds}-${t.timing.end_seconds} s${t.variable ? `, uses shared copy "${t.variable.name}" (${t.variable.private ? "only here" : `also in ${t.variable.used_in.join(", ")}`})` : ""}`),
    "",
    "Also on screen (do not change):",
    ...on_screen.slice(0, 30).map((o) => `- ${o.node_id} "${o.name}" (${o.type})${o.text ? ` ${JSON.stringify(o.text.slice(0, 60))}` : ""}`),
    "",
    ...(example_ops.length
      ? ["", "Operation format for review_apply (these are the target's current values; change only what the comment asks):", JSON.stringify(example_ops)]
      : []),
    "",
    "Guardrails:",
    ...REVIEW_GUARDRAILS.map((g) => `- ${g}`),
  ];
  return {
    format: EDIT_REQUEST_FORMAT,
    version: 1,
    comment_id: comment.comment_id,
    instruction: comment.text,
    base_revision: comment.base_revision,
    current_revision: project.revision,
    composition: {
      composition_id: composition.composition_id,
      name: composition.name,
      width: composition.stage.width,
      height: composition.stage.height,
      ...(video ? { fps: `${video.fps.num}/${video.fps.den}`, duration_seconds: round(ticksToSeconds(video.duration)) } : {}),
    },
    at,
    mark,
    targets,
    on_screen,
    scope,
    example_ops,
    guardrails: REVIEW_GUARDRAILS,
    prompt: lines.join("\n"),
  };
}
