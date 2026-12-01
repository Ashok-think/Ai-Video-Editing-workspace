/**
 * Turns a composition at a given tick into a flat display list with every
 * reference resolved (tokens, variables, fonts) and every animation sampled.
 * Pure and deterministic: the same project, composition and tick always give
 * the same display list. The preview and the exporter both paint from this.
 */
import { findComposition } from "./query.ts";
import {
  isTokenRef,
  type Adjust,
  type Animation,
  type AnimatedProperty,
  type Composition,
  type Easing,
  type FontRef,
  type MediaFrame,
  type Node,
  type Paint,
  type Project,
  type VisualNode,
} from "./schema.ts";

export interface ResolvedFont {
  asset_id: string;
  family: string;
}

interface DisplayBase {
  node_id: string;
  name: string;
  /** Box after animation, in stage pixels. x and y are the top-left corner before rotation. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise, around the box centre. */
  rotation: number;
  opacity: number;
  /** Mirrored left to right / upside down, around the box centre. */
  flip_x?: boolean;
  flip_y?: boolean;
}

/** Applies a text case for display; the stored text keeps its own case. */
export function casedText(text: string, textCase: "upper" | "lower" | undefined): string {
  return textCase === "upper" ? text.toLocaleUpperCase() : textCase === "lower" ? text.toLocaleLowerCase() : text;
}

export interface DisplayText extends DisplayBase {
  type: "text";
  content: string;
  font: ResolvedFont;
  size: number;
  color: string;
  align: "left" | "center" | "right";
  vertical_align: "top" | "middle" | "bottom";
  line_height: number;
  letter_spacing: number;
  /** Effects, already scaled with the box. */
  outline?: { color: string; width: number };
  shadow?: { color: string; blur: number; x: number; y: number };
  box?: { color: string; padding: number; radius: number };
  /** Share of characters shown (typewriter), 0 to 1. Absent means all. Layout is always for the full text. */
  reveal?: number;
}

/** A resolved media frame (circle or rounded mask, border, shadow), sizes already scaled with the box. */
export interface DisplayFrame {
  shape: "circle" | "rounded";
  radius: number;
  border?: { color: string; width: number };
  shadow?: { color: string; blur: number; x: number; y: number };
  /** Zoom of the picture inside the frame, and which part shows (-1 to 1). Unitless. */
  zoom?: number;
  pan_x?: number;
  pan_y?: number;
}
export interface DisplayImage extends DisplayBase {
  type: "image";
  adjust?: Adjust;
  frame?: DisplayFrame;
  asset_id: string;
  fit: "contain" | "cover" | "fill";
  intrinsic_width: number;
  intrinsic_height: number;
}

export interface DisplayRect extends DisplayBase {
  type: "rect";
  fill: string;
  radius: number;
  stroke?: { color: string; width: number };
  /** Soft edge in pixels, already scaled with the box. */
  blur?: number;
}

export interface DisplayVideo extends DisplayBase {
  type: "video";
  adjust?: Adjust;
  frame?: DisplayFrame;
  asset_id: string;
  fit: "contain" | "cover" | "fill";
  intrinsic_width: number;
  intrinsic_height: number;
  /** Position in the source file to show, in ticks (held at the last frame past the end). */
  source_time: number;
}

export type DisplayItem = DisplayText | DisplayImage | DisplayRect | DisplayVideo;

export interface DisplayList {
  composition_id: string;
  width: number;
  height: number;
  background: string;
  tick: number;
  items: DisplayItem[];
  /** Colour grade over the whole frame. */
  grade?: Adjust;
}

export class EvaluationError extends Error {
  override name = "EvaluationError";
}

export function resolvePaint(project: Project, paint: Paint): string {
  if (!isTokenRef(paint)) return paint;
  const token = project.tokens[paint.token];
  if (token?.type !== "color") throw new EvaluationError(`Colour token "${paint.token}" not found`);
  return token.value;
}

export function resolveFont(project: Project, font: FontRef): ResolvedFont {
  const assetId = isTokenRef(font)
    ? (() => {
        const token = project.tokens[font.token];
        if (token?.type !== "font") throw new EvaluationError(`Font token "${font.token}" not found`);
        return token.asset_id;
      })()
    : font.asset_id;
  const asset = project.assets[assetId];
  if (!asset || asset.kind !== "font") throw new EvaluationError(`Font asset "${assetId}" not found`);
  return { asset_id: assetId, family: asset.family ?? assetId };
}

export function resolveText(project: Project, node: Extract<Node, { type: "text" }>): string {
  if ("literal" in node.text) return node.text.literal;
  const variable = project.variables[node.text.variable];
  if (!variable) throw new EvaluationError(`Variable "${node.text.variable}" not found`);
  return variable.value;
}

function ease(easing: Easing, t: number): number {
  switch (easing) {
    case "linear":
      return t;
    case "ease-in":
      return t * t * t;
    case "ease-out":
      return 1 - (1 - t) ** 3;
    case "ease-in-out":
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case "hold":
      return 0;
  }
}

/** Samples an animation at a time relative to the node start. Holds the first and last values outside the keys. */
export function sampleAnimation(animation: Animation, localTicks: number): number {
  const keys = animation.keys;
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  if (localTicks <= first.at) return first.value;
  if (localTicks >= last.at) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (localTicks >= a.at && localTicks < b.at) {
      const t = (localTicks - a.at) / (b.at - a.at);
      return a.value + (b.value - a.value) * ease(a.easing, t);
    }
  }
  return last.value;
}

/** Whether a node is showing at a tick. Visible from start (inclusive) to start + duration (exclusive). */
export function isNodeActive(composition: Composition, node: Node, tick: number): boolean {
  if (node.hidden) return false;
  if (composition.kind === "image" || !node.timing) return true;
  return tick >= node.timing.start && tick < node.timing.start + node.timing.duration;
}

function animatedValues(node: VisualNode, localTicks: number): Partial<Record<AnimatedProperty, number>> {
  const out: Partial<Record<AnimatedProperty, number>> = {};
  for (const anim of node.animations ?? []) out[anim.property] = sampleAnimation(anim, localTicks);
  return out;
}

export function evaluateNode(project: Project, composition: Composition, node: VisualNode, tick: number): DisplayItem {
  const local = composition.kind === "video" ? tick - (node.timing?.start ?? 0) : 0;
  const anim = composition.kind === "video" ? animatedValues(node, local) : {};
  const t = node.transform;
  const scale = anim.scale ?? 1;
  const width = t.width * scale;
  const height = t.height * scale;
  const base: DisplayBase = {
    node_id: node.node_id,
    name: node.name,
    // Scale around the box centre.
    x: (anim.x ?? t.x) + (t.width - width) / 2,
    y: (anim.y ?? t.y) + (t.height - height) / 2,
    width,
    height,
    rotation: anim.rotation ?? t.rotation,
    opacity: Math.min(1, Math.max(0, (anim.opacity ?? 1) * t.opacity)),
    ...(t.flip_x ? { flip_x: true } : {}),
    ...(t.flip_y ? { flip_y: true } : {}),
  };
  switch (node.type) {
    case "text":
      return {
        ...base,
        type: "text",
        content: casedText(resolveText(project, node), node.style.text_case),
        font: resolveFont(project, node.style.font),
        // Text size scales with the box so a scale animation scales the type.
        size: node.style.size * scale,
        color: resolvePaint(project, node.style.color),
        align: node.style.align,
        vertical_align: node.style.vertical_align,
        line_height: node.style.line_height,
        letter_spacing: node.style.letter_spacing * scale,
        ...(node.style.outline ? { outline: { color: resolvePaint(project, node.style.outline.paint), width: node.style.outline.width * scale } } : {}),
        ...(node.style.shadow
          ? { shadow: { color: resolvePaint(project, node.style.shadow.paint), blur: node.style.shadow.blur * scale, x: node.style.shadow.x * scale, y: node.style.shadow.y * scale } }
          : {}),
        ...(node.style.box ? { box: { color: resolvePaint(project, node.style.box.paint), padding: node.style.box.padding * scale, radius: node.style.box.radius * scale } } : {}),
        ...(anim.reveal !== undefined && anim.reveal < 1 ? { reveal: Math.max(0, anim.reveal) } : {}),
      };
    case "image": {
      const asset = project.assets[node.asset_id];
      if (!asset || asset.kind !== "image") throw new EvaluationError(`Image asset "${node.asset_id}" not found`);
      return {
        ...base,
        type: "image",
        ...(node.adjust ? { adjust: node.adjust } : {}),
        ...(node.frame ? { frame: displayFrame(project, node.frame, scale) } : {}),
        asset_id: node.asset_id,
        fit: node.fit,
        intrinsic_width: asset.width ?? 1,
        intrinsic_height: asset.height ?? 1,
      };
    }
    case "rect":
      return {
        ...base,
        type: "rect",
        fill: resolvePaint(project, node.fill),
        radius: node.radius * scale,
        ...(node.stroke ? { stroke: { color: resolvePaint(project, node.stroke.paint), width: node.stroke.width } } : {}),
        ...(node.blur ? { blur: node.blur * scale } : {}),
      };
    case "video": {
      const asset = project.assets[node.asset_id];
      if (!asset || asset.kind !== "video") throw new EvaluationError(`Video asset "${node.asset_id}" not found`);
      const length = asset.duration ?? 0;
      return {
        ...base,
        type: "video",
        ...(node.adjust ? { adjust: node.adjust } : {}),
        ...(node.frame ? { frame: displayFrame(project, node.frame, scale) } : {}),
        asset_id: node.asset_id,
        fit: node.fit,
        intrinsic_width: asset.width ?? 1,
        intrinsic_height: asset.height ?? 1,
        source_time: Math.max(0, Math.min(node.source_start + Math.max(0, local), Math.max(0, length - 1))),
      };
    }
  }
}

export function evaluateComposition(project: Project, compositionId: string, tick = 0): DisplayList {
  const composition = findComposition(project, compositionId);
  if (!composition) throw new EvaluationError(`Composition "${compositionId}" not found`);
  const items: DisplayItem[] = [];
  for (const node of composition.nodes) {
    if (node.type === "audio" || !isNodeActive(composition, node, tick)) continue;
    const item = evaluateNode(project, composition, node, tick);
    if (item.opacity > 0) items.push(item);
  }
  return {
    composition_id: compositionId,
    width: composition.stage.width,
    height: composition.stage.height,
    background: resolvePaint(project, composition.stage.background),
    tick,
    items,
    ...(composition.grade && Object.keys(composition.grade).some((k) => k !== "look") ? { grade: composition.grade } : {}),
  };
}

function displayFrame(project: Project, frame: MediaFrame, scale: number): DisplayFrame {
  return {
    shape: frame.shape,
    radius: (frame.radius ?? 0) * scale,
    ...(frame.border && frame.border.width > 0 ? { border: { color: resolvePaint(project, frame.border.paint), width: frame.border.width * scale } } : {}),
    ...(frame.shadow ? { shadow: { color: resolvePaint(project, frame.shadow.paint), blur: frame.shadow.blur * scale, x: frame.shadow.x * scale, y: frame.shadow.y * scale } } : {}),
    ...(frame.zoom && frame.zoom > 1 ? { zoom: frame.zoom } : {}),
    ...(frame.pan_x ? { pan_x: frame.pan_x } : {}),
    ...(frame.pan_y ? { pan_y: frame.pan_y } : {}),
  };
}
