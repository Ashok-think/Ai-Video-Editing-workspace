/**
 * Keyframe edits from the timeline: every property keyed at the same time is
 * one diamond, so moving or deleting a diamond acts on all of them.
 */
import { findNode, isVisualNode, sampleAnimation, type Animation, type PatchOp, type Project, type Transform, type VisualNode } from "@layerstage/core";

/** Times (relative to the layer start) that have at least one key, in order. */
export function keyTimes(animations: Animation[] | undefined): number[] {
  return [...new Set((animations ?? []).flatMap((a) => a.keys.map((k) => k.at)))].sort((a, b) => a - b);
}

/** Moves every key at `from` to `to`. Fails (returns []) if another key of the same property is already at `to`. */
export function moveKeyframe(project: Project, nodeId: string, from: number, to: number): PatchOp[] {
  const node = findNode(project, nodeId)?.node;
  if (!node || !isVisualNode(node) || from === to || to < 0) return [];
  const animations = node.animations ?? [];
  if (animations.some((a) => a.keys.some((k) => k.at === from) && a.keys.some((k) => k.at === to))) return [];
  const next = animations.map((a) => ({ ...a, keys: a.keys.map((k) => (k.at === from ? { ...k, at: to } : k)).sort((x, y) => x.at - y.at) }));
  return [{ op: "set_animations", node_id: nodeId, animations: next }];
}

/** Removes every key at `at`. A property left with no keys loses its animation. */
export function deleteKeyframe(project: Project, nodeId: string, at: number): PatchOp[] {
  const node = findNode(project, nodeId)?.node;
  if (!node || !isVisualNode(node)) return [];
  const animations = node.animations ?? [];
  if (!animations.some((a) => a.keys.some((k) => k.at === at))) return [];
  const next = animations.map((a) => ({ ...a, keys: a.keys.filter((k) => k.at !== at) })).filter((a) => a.keys.length >= 1);
  return [{ op: "set_animations", node_id: nodeId, animations: next }];
}

/** Properties the inspector can keyframe (CapCut's ◇ buttons). */
export type KeyedProperty = "x" | "y" | "rotation" | "opacity" | "scale";

/**
 * Sets the value of one property at `at` (relative to the layer start):
 * updates the key there, or adds one. The first key of a property holds its
 * value for the whole clip; later keys animate between them.
 */
export function setKeyAt(animations: Animation[] | undefined, property: Animation["property"], at: number, value: number): Animation[] {
  const list = animations ?? [];
  const existing = list.find((a) => a.property === property);
  if (!existing) return [...list, { property, keys: [{ at, value, easing: "ease-in-out" }] }];
  const keys = existing.keys.filter((k) => k.at !== at);
  const old = existing.keys.find((k) => k.at === at);
  keys.push({ at, value, easing: old?.easing ?? "ease-in-out" });
  keys.sort((a, b) => a.at - b.at);
  return list.map((a) => (a === existing ? { ...a, keys } : a));
}

/** Removes the key of one property at `at`; the property loses its animation when no key is left. */
export function removeKeyAt(animations: Animation[] | undefined, property: Animation["property"], at: number): Animation[] {
  return (animations ?? []).map((a) => (a.property === property ? { ...a, keys: a.keys.filter((k) => k.at !== at) } : a)).filter((a) => a.keys.length >= 1);
}

const TRANSFORM_KEYED = ["x", "y", "rotation", "opacity"] as const;

/** The transform as seen at `at` (relative to the layer start): animated values replace the base ones. */
export function transformAt(node: VisualNode, at: number): Transform {
  const t = { ...node.transform };
  for (const p of TRANSFORM_KEYED) {
    const a = node.animations?.find((x) => x.property === p);
    if (a) t[p] = sampleAnimation(a, at);
  }
  return t;
}

/**
 * Edits for a change of position, size, rotation or opacity made at `at`
 * (relative to the layer start). Properties that have keyframes get a key at
 * that time, as CapCut does; the others change the layer itself.
 */
export function keyedTransformOps(node: VisualNode, at: number | undefined, set: Partial<Transform>): PatchOp[] {
  const animated = new Set(at === undefined ? [] : (node.animations ?? []).map((a) => a.property));
  const base: Partial<Transform> = {};
  let animations = node.animations;
  for (const [k, v] of Object.entries(set) as [keyof Transform, number][]) {
    if (v === undefined) continue;
    if ((TRANSFORM_KEYED as readonly string[]).includes(k) && animated.has(k as KeyedProperty)) animations = setKeyAt(animations, k as KeyedProperty, at!, v);
    else (base as Record<string, number>)[k] = v;
  }
  const ops: PatchOp[] = [];
  if (Object.keys(base).length) ops.push({ op: "update_node", node_id: node.node_id, set: { transform: base } });
  if (animations !== node.animations) ops.push({ op: "set_animations", node_id: node.node_id, animations: animations ?? [] });
  return ops;
}

/** The key time of a property just before or after `at`, if any. */
export function neighbourKey(animations: Animation[] | undefined, property: Animation["property"], at: number, dir: -1 | 1): number | undefined {
  const times = (animations ?? []).find((a) => a.property === property)?.keys.map((k) => k.at) ?? [];
  return dir < 0 ? times.filter((t) => t < at).pop() : times.find((t) => t > at);
}
