import type { DisplayItem, DisplayList } from "@layerstage/core";

const DEG = Math.PI / 180;

/** Whether a stage point is inside an item's rotated box. */
export function itemContains(item: DisplayItem, x: number, y: number): boolean {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const a = -item.rotation * DEG;
  const dx = x - cx;
  const dy = y - cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= item.width / 2 && Math.abs(ly) <= item.height / 2;
}

/**
 * Topmost item under a stage point. Items whose ids are in `skip` (for
 * example locked nodes) are passed through, like clicking through glass.
 */
export function hitTest(list: DisplayList, x: number, y: number, skip: ReadonlySet<string> = new Set()): DisplayItem | undefined {
  for (let i = list.items.length - 1; i >= 0; i--) {
    const item = list.items[i]!;
    if (skip.has(item.node_id)) continue;
    if (itemContains(item, x, y)) return item;
  }
  return undefined;
}

/** The four corners of an item's rotated box, clockwise from top-left. */
export function itemCorners(item: DisplayItem): [number, number][] {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const a = item.rotation * DEG;
  const hw = item.width / 2;
  const hh = item.height / 2;
  return ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const).map(([px, py]) => [
    cx + px * Math.cos(a) - py * Math.sin(a),
    cy + px * Math.sin(a) + py * Math.cos(a),
  ]);
}
