/**
 * Changes the look of many text layers at once ("make all the text blue",
 * "use Bebas Neue for the titles"). One patch, so one undo step.
 */
import { findComposition, type FontRef, type Node, type Paint, type PatchOp, type Project, type TextNode, type TextStyle } from "@layerstage/core";
import { applyStyleToText, type StyleId } from "./creator.ts";

export interface TextStyleChange {
  color?: Paint;
  font?: FontRef;
  /** New size in pixels. */
  size?: number;
  /** Multiply the current size, for example 1.2 for 20% bigger. */
  size_scale?: number;
  align?: TextStyle["align"];
  text_case?: "upper" | "lower" | "none";
  letter_spacing?: number;
  line_height?: number;
  /** A creator style (outline, glow, box, colour) applied first. */
  style?: StyleId;
}

export interface TextTargets {
  node_ids?: string[];
  /** Every text layer of these compositions. */
  composition_ids?: string[];
  /** Every text layer in the project. */
  all?: boolean;
}

/** The text layers a request is about. Unknown ids and layers that are not text are reported, not skipped silently. */
export function textTargets(project: Project, targets: TextTargets): { nodes: TextNode[]; problems: string[] } {
  const problems: string[] = [];
  const nodes = new Map<string, TextNode>();
  const add = (n: Node) => n.type === "text" && !n.locked && nodes.set(n.node_id, n);
  if (targets.all) project.compositions.forEach((c) => c.nodes.forEach(add));
  for (const id of targets.composition_ids ?? []) {
    const c = findComposition(project, id);
    if (!c) problems.push(`Unknown composition "${id}"`);
    else c.nodes.forEach(add);
  }
  for (const id of targets.node_ids ?? []) {
    const n = project.compositions.flatMap((c) => c.nodes).find((x) => x.node_id === id);
    if (!n) problems.push(`Unknown layer "${id}"`);
    else if (n.type !== "text") problems.push(`"${id}" is ${/^[aeiou]/.test(n.type) ? "an" : "a"} ${n.type} layer, not text`);
    else if (n.locked) problems.push(`"${id}" is locked`);
    else nodes.set(id, n);
  }
  return { nodes: [...nodes.values()], problems };
}

export function textStyleOps(project: Project, nodes: TextNode[], change: TextStyleChange): PatchOp[] {
  const ops: PatchOp[] = [];
  for (const node of nodes) {
    if (change.style) ops.push(...applyStyleToText(project, node, change.style));
    const set: Partial<TextStyle> = {};
    if (change.color !== undefined) set.color = change.color;
    if (change.font !== undefined) set.font = change.font;
    if (change.size !== undefined) set.size = Math.max(1, Math.min(2000, change.size));
    else if (change.size_scale !== undefined) set.size = Math.max(1, Math.min(2000, Math.round(node.style.size * change.size_scale)));
    if (change.align !== undefined) set.align = change.align;
    if (change.text_case === "upper" || change.text_case === "lower") set.text_case = change.text_case;
    if (change.letter_spacing !== undefined) set.letter_spacing = change.letter_spacing;
    if (change.line_height !== undefined) set.line_height = change.line_height;
    const unset = change.text_case === "none" && node.style.text_case ? (["style.text_case"] as const) : undefined;
    if (Object.keys(set).length || unset) ops.push({ op: "update_node", node_id: node.node_id, ...(Object.keys(set).length ? { set: { style: set } } : {}), ...(unset ? { unset: [...unset] } : {}) });
  }
  return ops;
}
