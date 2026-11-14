/**
 * Edits on several layers at once (Shift-click selection): duplicate, delete,
 * align and distribute. Each returns the ops for one patch, so one undo step
 * reverts the whole change.
 */
import { applyPatch, findNode, isVisualNode, type PatchOp, type Project } from "@layerstage/core";
import { deleteNode, duplicateNode } from "./operations.ts";

/** Duplicates layers in order; the copies get unique ids even when several share a name. */
export function duplicateNodes(project: Project, nodeIds: string[]): { ops: PatchOp[]; ids: string[] } {
  let scratch = project;
  const ops: PatchOp[] = [];
  const ids: string[] = [];
  for (const id of nodeIds) {
    const r = duplicateNode(scratch, id);
    if (!r) continue;
    const applied = applyPatch(scratch, { base_revision: scratch.revision, ops: r.ops });
    if (!applied.ok) continue;
    scratch = applied.project;
    ops.push(...r.ops);
    ids.push(r.id);
  }
  return { ops, ids };
}

export function deleteNodes(project: Project, nodeIds: string[]): PatchOp[] {
  return [...new Set(nodeIds)].flatMap((id) => deleteNode(project, id));
}

export type Alignment = "left" | "center" | "right" | "top" | "middle" | "bottom" | "distribute-x" | "distribute-y";

/**
 * Lines layers up. One layer aligns to the stage; several align to the box
 * around them. Distributing (three or more) spaces them evenly between the
 * first and the last. Locked, hidden-from-stage (audio) and unknown layers
 * are left alone. Rotation is ignored: boxes are the layers' own rectangles.
 */
export function alignNodes(project: Project, nodeIds: string[], how: Alignment): PatchOp[] {
  const nodes = nodeIds
    .map((id) => findNode(project, id))
    .filter((l): l is NonNullable<typeof l> => Boolean(l))
    .map((l) => ({ comp: l.composition, node: l.node }))
    .filter((x) => isVisualNode(x.node) && !x.node.locked);
  if (!nodes.length) return [];
  const comp = nodes[0]!.comp;
  const boxes = nodes.filter((x) => x.comp === comp).map((x) => ({ id: x.node.node_id, t: (x.node as Extract<typeof x.node, { transform: unknown }>).transform }));
  const single = boxes.length === 1;
  const left = single ? 0 : Math.min(...boxes.map((b) => b.t.x));
  const top = single ? 0 : Math.min(...boxes.map((b) => b.t.y));
  const right = single ? comp.stage.width : Math.max(...boxes.map((b) => b.t.x + b.t.width));
  const bottom = single ? comp.stage.height : Math.max(...boxes.map((b) => b.t.y + b.t.height));
  const moves = new Map<string, { x?: number; y?: number }>();
  if (how === "distribute-x" || how === "distribute-y") {
    if (boxes.length < 3) return [];
    const horizontal = how === "distribute-x";
    const sorted = [...boxes].sort((a, b) => (horizontal ? a.t.x + a.t.width / 2 - (b.t.x + b.t.width / 2) : a.t.y + a.t.height / 2 - (b.t.y + b.t.height / 2)));
    const size = sorted.reduce((n, b) => n + (horizontal ? b.t.width : b.t.height), 0);
    const span = horizontal ? right - left : bottom - top;
    const gap = (span - size) / (sorted.length - 1);
    let at = horizontal ? left : top;
    for (const b of sorted) {
      moves.set(b.id, horizontal ? { x: Math.round(at) } : { y: Math.round(at) });
      at += (horizontal ? b.t.width : b.t.height) + gap;
    }
  } else {
    for (const b of boxes) {
      const x = how === "left" ? left : how === "center" ? (left + right - b.t.width) / 2 : how === "right" ? right - b.t.width : undefined;
      const y = how === "top" ? top : how === "middle" ? (top + bottom - b.t.height) / 2 : how === "bottom" ? bottom - b.t.height : undefined;
      moves.set(b.id, { ...(x !== undefined ? { x: Math.round(x) } : {}), ...(y !== undefined ? { y: Math.round(y) } : {}) });
    }
  }
  const ops: PatchOp[] = [];
  for (const b of boxes) {
    const m = moves.get(b.id);
    if (!m) continue;
    const next = { ...b.t, ...m };
    if (next.x === b.t.x && next.y === b.t.y) continue;
    ops.push({ op: "update_node", node_id: b.id, set: { transform: next } });
  }
  return ops;
}
