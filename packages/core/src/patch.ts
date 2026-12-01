/**
 * Id-addressed, atomic patches.
 *
 * A patch is a list of operations plus the revision it was written against.
 * Every patch is applied to a copy of the project, the result is fully
 * validated, and only then accepted. If any operation fails or the result is
 * invalid, nothing changes. Each accepted patch increments the revision by one
 * and returns an inverse patch (for undo) and a diff (what changed and which
 * compositions will render differently).
 *
 * Agents and the desktop editor use exactly this function, so they cannot
 * disagree about what an edit means.
 */
import { z } from "zod";
import { contentHash } from "./hash.ts";
import { compositionDependencies, findComposition, findNode } from "./query.ts";
import {
  Animation,
  Asset,
  AudioRole,
  Composition as CompositionSchema,
  DottedName,
  HexColor,
  Adjust,
  MediaFrame,
  Id,
  Motion,
  Node,
  Paint,
  Stage,
  Stroke,
  TextContent,
  TextStyle,
  Timing,
  Token,
  Transform,
  Variable,
  type Composition,
  type Node as NodeT,
  type Project,
} from "./schema.ts";
import { validateProject, type ValidationIssue } from "./validate.ts";
import { MAX_DURATION_TICKS } from "./time.ts";

const NodeSet = z.strictObject({
  name: z.string().min(1).max(120).optional(),
  transform: Transform.partial().optional(),
  timing: Timing.optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
  component_id: Id.optional(),
  // text
  text: TextContent.optional(),
  style: TextStyle.partial().optional(),
  // image
  asset_id: Id.optional(),
  fit: z.enum(["contain", "cover", "fill"]).optional(),
  // rect
  fill: Paint.optional(),
  radius: z.number().nonnegative().max(10000).optional(),
  stroke: Stroke.optional(),
  // video and audio
  source_start: z.number().int().nonnegative().max(MAX_DURATION_TICKS).optional(),
  volume: z.number().min(0).max(2).optional(),
  // audio
  role: AudioRole.optional(),
  fade_in: z.number().int().nonnegative().max(MAX_DURATION_TICKS).optional(),
  duck_under_voice: z.boolean().optional(),
  fade_out: z.number().int().nonnegative().max(MAX_DURATION_TICKS).optional(),
  // visual layers in videos: which In, Out and Loop presets made the keyframes
  motion: Motion.optional(),
  // image and video: colour adjustments
  adjust: Adjust.optional(),
  frame: MediaFrame.optional(),
});

const UnsettableNodeKey = z.enum(["timing", "stroke", "component_id", "hidden", "locked", "style.outline", "style.shadow", "style.box", "style.text_case", "motion", "adjust", "frame"]);

export const PatchOp = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("set_project_name"), name: z.string().trim().min(1).max(200) }),
  z.strictObject({ op: z.literal("set_variable"), name: DottedName, variable: Variable }),
  z.strictObject({ op: z.literal("remove_variable"), name: DottedName }),
  z.strictObject({ op: z.literal("set_token"), name: DottedName, token: Token }),
  z.strictObject({ op: z.literal("remove_token"), name: DottedName }),
  z.strictObject({ op: z.literal("add_asset"), asset_id: Id, asset: Asset }),
  z.strictObject({ op: z.literal("remove_asset"), asset_id: Id }),
  z.strictObject({ op: z.literal("add_node"), composition_id: Id, node: Node, index: z.number().int().nonnegative().optional() }),
  z.strictObject({ op: z.literal("remove_node"), node_id: Id }),
  z.strictObject({ op: z.literal("reorder_node"), node_id: Id, index: z.number().int().nonnegative() }),
  z.strictObject({
    op: z.literal("update_node"),
    node_id: Id,
    set: NodeSet.optional(),
    unset: z.array(UnsettableNodeKey).max(10).optional(),
  }),
  z.strictObject({ op: z.literal("set_animations"), node_id: Id, animations: z.array(Animation).max(5) }),
  z.strictObject({ op: z.literal("add_composition"), composition: CompositionSchema, index: z.number().int().nonnegative().optional() }),
  z.strictObject({ op: z.literal("remove_composition"), composition_id: Id }),
  z.strictObject({
    op: z.literal("update_composition"),
    composition_id: Id,
    set: z.strictObject({
      name: z.string().min(1).max(120).optional(),
      stage: Stage.partial().optional(),
      duration: z.number().int().positive().max(MAX_DURATION_TICKS).optional(),
      /** An empty object removes the grade. */
      grade: Adjust.optional(),
    }),
  }),
]);

export const Patch = z.strictObject({
  base_revision: z.number().int().nonnegative(),
  ops: z.array(PatchOp).min(1).max(500),
  actor: z.string().max(100).optional(),
  message: z.string().max(500).optional(),
});

export type PatchOp = z.infer<typeof PatchOp>;
export type Patch = z.infer<typeof Patch>;

export interface ProjectDiff {
  nodes: { added: string[]; removed: string[]; changed: string[] };
  variables: string[];
  tokens: string[];
  assets: string[];
  /** Compositions whose own properties (stage, name, duration, node order) changed. */
  compositions: string[];
  /** Compositions whose rendered output may differ after this patch. */
  affected_compositions: string[];
}

export type PatchFailureReason = "conflict" | "invalid_patch" | "op_failed" | "invalid_result";

export type PatchResult =
  | { ok: true; project: Project; revision: number; inverse: Patch; diff: ProjectDiff }
  | { ok: false; reason: PatchFailureReason; current_revision: number; issues: ValidationIssue[] };

class OpError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const TYPE_KEYS: Record<NodeT["type"], readonly string[]> = {
  text: ["text", "style", "transform"],
  image: ["asset_id", "fit", "transform", "adjust", "frame"],
  rect: ["fill", "radius", "stroke", "transform"],
  video: ["asset_id", "fit", "source_start", "volume", "transform", "adjust", "frame"],
  audio: ["asset_id", "source_start", "volume", "role", "fade_in", "fade_out", "duck_under_voice"],
};
const TYPE_SPECIFIC = new Set(Object.values(TYPE_KEYS).flat());

/** Projects are plain JSON, so a JSON round trip is an exact deep copy. */
function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/** Applies one operation in place and returns the operation that undoes it. */
function applyOp(project: Project, op: PatchOp): PatchOp {
  switch (op.op) {
    case "set_project_name": {
      const prev = project.name;
      project.name = op.name;
      return { op: "set_project_name", name: prev };
    }
    case "set_variable": {
      const prev = project.variables[op.name];
      project.variables[op.name] = clone(op.variable);
      return prev ? { op: "set_variable", name: op.name, variable: clone(prev) } : { op: "remove_variable", name: op.name };
    }
    case "remove_variable": {
      const prev = project.variables[op.name];
      if (!prev) throw new OpError("unknown_variable", `Variable "${op.name}" does not exist`);
      delete project.variables[op.name];
      return { op: "set_variable", name: op.name, variable: clone(prev) };
    }
    case "set_token": {
      const prev = project.tokens[op.name];
      project.tokens[op.name] = clone(op.token);
      return prev ? { op: "set_token", name: op.name, token: clone(prev) } : { op: "remove_token", name: op.name };
    }
    case "remove_token": {
      const prev = project.tokens[op.name];
      if (!prev) throw new OpError("unknown_token", `Token "${op.name}" does not exist`);
      delete project.tokens[op.name];
      return { op: "set_token", name: op.name, token: clone(prev) };
    }
    case "add_asset": {
      if (project.assets[op.asset_id]) throw new OpError("duplicate_asset_id", `Asset "${op.asset_id}" already exists`);
      project.assets[op.asset_id] = clone(op.asset);
      return { op: "remove_asset", asset_id: op.asset_id };
    }
    case "remove_asset": {
      const prev = project.assets[op.asset_id];
      if (!prev) throw new OpError("unknown_asset", `Asset "${op.asset_id}" does not exist`);
      delete project.assets[op.asset_id];
      return { op: "add_asset", asset_id: op.asset_id, asset: clone(prev) };
    }
    case "add_node": {
      const comp = findComposition(project, op.composition_id);
      if (!comp) throw new OpError("unknown_composition", `Composition "${op.composition_id}" does not exist`);
      if (findNode(project, op.node.node_id)) throw new OpError("duplicate_node_id", `Node id "${op.node.node_id}" is already used`);
      const index = Math.min(op.index ?? comp.nodes.length, comp.nodes.length);
      comp.nodes.splice(index, 0, clone(op.node));
      return { op: "remove_node", node_id: op.node.node_id };
    }
    case "remove_node": {
      const loc = requireNode(project, op.node_id);
      loc.composition.nodes.splice(loc.nodeIndex, 1);
      return { op: "add_node", composition_id: loc.composition.composition_id, node: clone(loc.node), index: loc.nodeIndex };
    }
    case "reorder_node": {
      const loc = requireNode(project, op.node_id);
      const nodes = loc.composition.nodes;
      const index = Math.min(op.index, nodes.length - 1);
      nodes.splice(loc.nodeIndex, 1);
      nodes.splice(index, 0, loc.node);
      return { op: "reorder_node", node_id: op.node_id, index: loc.nodeIndex };
    }
    case "update_node":
      return updateNode(project, op);
    case "set_animations": {
      const loc = requireNode(project, op.node_id);
      const node = loc.node;
      if (node.type === "audio") throw new OpError("property_not_applicable", `Audio node "${op.node_id}" has no visual animation`);
      const prev = node.animations ?? [];
      if (op.animations.length === 0) delete node.animations;
      else node.animations = clone(op.animations);
      return { op: "set_animations", node_id: op.node_id, animations: clone(prev) };
    }
    case "add_composition": {
      if (findComposition(project, op.composition.composition_id)) {
        throw new OpError("duplicate_composition_id", `Composition "${op.composition.composition_id}" already exists`);
      }
      const index = Math.min(op.index ?? project.compositions.length, project.compositions.length);
      project.compositions.splice(index, 0, clone(op.composition));
      return { op: "remove_composition", composition_id: op.composition.composition_id };
    }
    case "remove_composition": {
      const index = project.compositions.findIndex((c) => c.composition_id === op.composition_id);
      if (index < 0) throw new OpError("unknown_composition", `Composition "${op.composition_id}" does not exist`);
      if (project.compositions.length === 1) throw new OpError("last_composition", "A project needs at least one composition");
      const [removed] = project.compositions.splice(index, 1);
      return { op: "add_composition", composition: clone(removed!), index };
    }
    case "update_composition": {
      const comp = findComposition(project, op.composition_id);
      if (!comp) throw new OpError("unknown_composition", `Composition "${op.composition_id}" does not exist`);
      const inverse: Extract<PatchOp, { op: "update_composition" }> = { op: "update_composition", composition_id: op.composition_id, set: {} };
      if (op.set.name !== undefined) {
        inverse.set.name = comp.name;
        comp.name = op.set.name;
      }
      if (op.set.stage) {
        const prevStage: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(op.set.stage)) {
          if (v === undefined) continue;
          prevStage[k] = clone((comp.stage as Record<string, unknown>)[k]);
          (comp.stage as Record<string, unknown>)[k] = clone(v);
        }
        inverse.set.stage = prevStage as typeof inverse.set.stage;
      }
      if (op.set.duration !== undefined) {
        if (comp.kind !== "video") throw new OpError("not_a_video", `Composition "${comp.composition_id}" is an image and has no duration`);
        inverse.set.duration = comp.duration;
        comp.duration = op.set.duration;
      }
      if (op.set.grade !== undefined) {
        inverse.set.grade = clone(comp.grade ?? {});
        if (Object.keys(op.set.grade).length) comp.grade = clone(op.set.grade);
        else delete comp.grade;
      }
      return inverse;
    }
  }
}

function requireNode(project: Project, nodeId: string) {
  const loc = findNode(project, nodeId);
  if (!loc) throw new OpError("unknown_node", `Node "${nodeId}" does not exist`);
  return loc;
}

function updateNode(project: Project, op: Extract<PatchOp, { op: "update_node" }>): PatchOp {
  const loc = requireNode(project, op.node_id);
  const node = loc.node as unknown as Record<string, unknown>;
  const allowed = TYPE_KEYS[loc.node.type];
  const inverseSet: Record<string, unknown> = {};
  const inverseUnset: string[] = [];

  for (const [key, value] of Object.entries(op.set ?? {})) {
    if (value === undefined) continue;
    if (TYPE_SPECIFIC.has(key) && !allowed.includes(key)) {
      throw new OpError("property_not_applicable", `Property "${key}" does not apply to ${loc.node.type} node "${op.node_id}"`);
    }
    if (key === "transform" || key === "style") {
      const target = node[key] as Record<string, unknown>;
      const prev: Record<string, unknown> = {};
      for (const [sub, subValue] of Object.entries(value as Record<string, unknown>)) {
        if (subValue === undefined) continue;
        // A text effect that was not there before is removed again by the inverse.
        if (target[sub] === undefined && key === "style") inverseUnset.push(`style.${sub}`);
        else prev[sub] = clone(target[sub]);
        target[sub] = clone(subValue);
      }
      if (Object.keys(prev).length) inverseSet[key] = prev;
    } else {
      if (node[key] === undefined) inverseUnset.push(key);
      else inverseSet[key] = clone(node[key]);
      node[key] = clone(value);
    }
  }

  for (const key of op.unset ?? []) {
    if (key.startsWith("style.")) {
      // Text effects are removed one by one; the inverse puts the old value back.
      if (loc.node.type !== "text") throw new OpError("property_not_applicable", `"${key}" applies to text nodes only`);
      const sub = key.slice(6);
      const style = node.style as Record<string, unknown>;
      if (style[sub] === undefined) continue;
      inverseSet.style = { ...((inverseSet.style as Record<string, unknown>) ?? {}), [sub]: clone(style[sub]) };
      delete style[sub];
      continue;
    }
    if (node[key] === undefined) continue;
    inverseSet[key] = clone(node[key]);
    delete node[key];
  }

  const inverse: Extract<PatchOp, { op: "update_node" }> = { op: "update_node", node_id: op.node_id };
  if (Object.keys(inverseSet).length) inverse.set = inverseSet as typeof inverse.set;
  if (inverseUnset.length) inverse.unset = inverseUnset as typeof inverse.unset;
  return inverse;
}

/**
 * Applies a patch atomically. Accepts unknown input so agent-supplied JSON can
 * be passed straight in: the patch itself is validated first.
 */
export function applyPatch(project: Project, patchInput: unknown): PatchResult {
  const parsed = Patch.safeParse(patchInput);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_patch",
      current_revision: project.revision,
      issues: parsed.error.issues.map((i) => ({
        code: "invalid_patch",
        path: i.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
        message: i.message,
      })),
    };
  }
  const patch = parsed.data;
  if (patch.base_revision !== project.revision) {
    return {
      ok: false,
      reason: "conflict",
      current_revision: project.revision,
      issues: [
        {
          code: "revision_conflict",
          path: ["base_revision"],
          message: `Patch was written against revision ${patch.base_revision} but the project is at revision ${project.revision}. Re-read the project and retry.`,
        },
      ],
    };
  }

  const draft = clone(project);
  const inverseOps: PatchOp[] = [];
  for (let i = 0; i < patch.ops.length; i++) {
    try {
      inverseOps.unshift(applyOp(draft, patch.ops[i]!));
    } catch (error) {
      const code = error instanceof OpError ? error.code : "op_failed";
      return {
        ok: false,
        reason: "op_failed",
        current_revision: project.revision,
        issues: [{ code, path: ["ops", i], message: error instanceof Error ? error.message : String(error) }],
      };
    }
  }

  draft.revision = project.revision + 1;
  const validation = validateProject(draft);
  if (!validation.ok) {
    return { ok: false, reason: "invalid_result", current_revision: project.revision, issues: validation.issues };
  }

  const next = validation.project;
  return {
    ok: true,
    project: next,
    revision: next.revision,
    inverse: { base_revision: next.revision, ops: inverseOps, message: patch.message ? `Undo: ${patch.message}` : "Undo" },
    diff: computeDiff(project, next),
  };
}

function nodeHashes(project: Project): Map<string, string> {
  const map = new Map<string, string>();
  for (const comp of project.compositions) {
    for (const node of comp.nodes) map.set(node.node_id, contentHash({ c: comp.composition_id, node }));
  }
  return map;
}

function compositionShellHash(comp: Composition): string {
  const { nodes, ...shell } = comp;
  return contentHash({ shell, order: nodes.map((n) => n.node_id) });
}

function changedKeys<T>(a: Record<string, T>, b: Record<string, T>): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => contentHash(a[k] ?? null) !== contentHash(b[k] ?? null)).sort();
}

/** Describes what differs between two versions of a project. */
export function computeDiff(before: Project, after: Project): ProjectDiff {
  const hb = nodeHashes(before);
  const ha = nodeHashes(after);
  const added = [...ha.keys()].filter((k) => !hb.has(k));
  const removed = [...hb.keys()].filter((k) => !ha.has(k));
  const changed = [...ha.keys()].filter((k) => hb.has(k) && hb.get(k) !== ha.get(k));
  const variables = changedKeys(before.variables, after.variables);
  const tokens = changedKeys(before.tokens, after.tokens);
  const assets = changedKeys(before.assets, after.assets);

  const beforeComps = new Map(before.compositions.map((c) => [c.composition_id, c]));
  const compositions: string[] = [];
  const affected = new Set<string>();
  const touchedNodes = new Set([...added, ...removed, ...changed]);

  for (const comp of after.compositions) {
    const prev = beforeComps.get(comp.composition_id);
    if (!prev || compositionShellHash(prev) !== compositionShellHash(comp)) {
      compositions.push(comp.composition_id);
      affected.add(comp.composition_id);
    }
    const nodeIds = new Set([...comp.nodes, ...(prev?.nodes ?? [])].map((n) => n.node_id));
    if ([...nodeIds].some((id) => touchedNodes.has(id))) affected.add(comp.composition_id);
    const deps = [compositionDependencies(after, comp), ...(prev ? [compositionDependencies(before, prev)] : [])];
    if (
      deps.some(
        (d) =>
          variables.some((v) => d.variables.has(v)) ||
          tokens.some((t) => d.tokens.has(t)) ||
          assets.some((a) => d.assets.has(a)),
      )
    ) {
      affected.add(comp.composition_id);
    }
  }
  for (const id of beforeComps.keys()) {
    if (!after.compositions.some((c) => c.composition_id === id)) compositions.push(id);
  }

  return {
    nodes: { added: added.sort(), removed: removed.sort(), changed: changed.sort() },
    variables,
    tokens,
    assets,
    compositions: compositions.sort(),
    affected_compositions: [...affected].sort(),
  };
}

/** Convenience for building a colour token value in patches. */
export function colorToken(value: string): z.infer<typeof Token> {
  return { type: "color", value: HexColor.parse(value) };
}
