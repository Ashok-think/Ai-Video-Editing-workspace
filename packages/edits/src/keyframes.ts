/**
 * Keyframe edits from the timeline: every property keyed at the same time is
 * one diamond, so moving or deleting a diamond acts on all of them.
 */
import { findNode, isVisualNode, type Animation, type PatchOp, type Project } from "@layerstage/core";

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

/** Removes every key at `at`. A property left with fewer than two keys loses its animation. */
export function deleteKeyframe(project: Project, nodeId: string, at: number): PatchOp[] {
  const node = findNode(project, nodeId)?.node;
  if (!node || !isVisualNode(node)) return [];
  const animations = node.animations ?? [];
  if (!animations.some((a) => a.keys.some((k) => k.at === at))) return [];
  const next = animations.map((a) => ({ ...a, keys: a.keys.filter((k) => k.at !== at) })).filter((a) => a.keys.length >= 2);
  return [{ op: "set_animations", node_id: nodeId, animations: next }];
}
