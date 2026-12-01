/**
 * Project format, schema version 1 (audit corrections C1, C2, C5, C6).
 *
 * - One project holds several compositions (C1). Each composition has its own
 *   kind (image or video), stage, frame rate and duration.
 * - Copy text lives in project-level content variables and colours and fonts
 *   live in project-level style tokens, so one edit can update every
 *   composition that references them (C1).
 * - Editability is not stored. It is computed per node from type and
 *   provenance, and reported separately for the container, the inner content
 *   and each property (C2). See editability.ts.
 * - There are no code islands and no scripts in v1. Every node is declarative
 *   data (C5).
 * - All times are integer ticks (C6). See time.ts.
 *
 * Objects are strict: unknown or misspelled keys are validation errors, not
 * silently ignored.
 */
import { z } from "zod";
import { MAX_DURATION_TICKS } from "./time.ts";

export const PROJECT_FORMAT = "layerstage.project";
export const SCHEMA_VERSION = 1;

export const MAX_STAGE_SIZE = 8192;
export const MAX_NODES_PER_COMPOSITION = 2000;
export const MAX_TEXT_LENGTH = 4000;

/** Lowercase identifier used for project, composition, node, asset and component ids. */
export const Id = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,63}$/, "must be lowercase letters, digits, '_' or '-', starting with a letter, max 64 chars");

/** Dotted name such as "brand.primary" or "headline". */
export const DottedName = z
  .string()
  .regex(/^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)*$/, "must be dotted lowercase words, for example brand.primary")
  .max(96);

export const HexColor = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "must be #rrggbb or #rrggbbaa");

const Finite = z.number().refine(Number.isFinite, "must be a finite number");
const Ticks = z.number().int().nonnegative().max(MAX_DURATION_TICKS);
const PositiveTicks = z.number().int().positive().max(MAX_DURATION_TICKS);

export const TokenRef = z.strictObject({ token: DottedName });

/** A colour value: a literal hex colour or a reference to a colour token. */
export const Paint = z.union([HexColor, TokenRef]);

/** A font: a reference to a font token or directly to a font asset. System fonts are not allowed. */
export const FontRef = z.union([TokenRef, z.strictObject({ asset_id: Id })]);

export const TextContent = z.union([
  z.strictObject({ literal: z.string().max(MAX_TEXT_LENGTH) }),
  z.strictObject({ variable: DottedName }),
]);

/** Asset files live directly inside the project's assets/ folder. No subfolders, no traversal. */
export const AssetPath = z
  .string()
  .regex(/^assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/, "must be assets/<file name> with no subfolders");

export const AssetLicense = z.strictObject({
  name: z.string().min(1).max(200),
  notice_path: AssetPath.optional(),
  source_url: z.string().url().optional(),
});

export const AssetKind = z.enum(["image", "font", "audio", "video"]);

export const Asset = z.strictObject({
  kind: AssetKind,
  path: AssetPath,
  mime: z.string().min(1).max(100),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  family: z.string().min(1).max(100).optional(),
  /** Audio and video assets: length of the media in ticks. */
  duration: PositiveTicks.optional(),
  /** Video assets: whether the file has an audio stream (as probed on import). */
  has_audio: z.boolean().optional(),
  license: AssetLicense.optional(),
});

export const Token = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("color"), value: HexColor }),
  z.strictObject({ type: z.literal("font"), asset_id: Id }),
  z.strictObject({ type: z.literal("number"), value: Finite }),
]);

export const Variable = z.strictObject({
  type: z.literal("text"),
  value: z.string().max(MAX_TEXT_LENGTH),
  description: z.string().max(300).optional(),
});

export const Transform = z.strictObject({
  x: Finite,
  y: Finite,
  width: Finite.refine((v) => v > 0, "must be > 0"),
  height: Finite.refine((v) => v > 0, "must be > 0"),
  rotation: Finite,
  opacity: z.number().min(0).max(1),
  /** Mirrored left to right (CapCut's Mirror), around the box centre. */
  flip_x: z.boolean().optional(),
  /** Upside down, around the box centre. */
  flip_y: z.boolean().optional(),
});

/** Where a node came from. Drives the computed editability levels. */
export const Provenance = z.strictObject({
  source: z.enum(["authored", "agent", "imported", "ai_reconstructed"]),
  actor: z.string().max(100).optional(),
  tool: z.string().max(100).optional(),
  model: z.string().max(200).optional(),
  confidence: z.number().min(0).max(1).optional(),
});

export const Timing = z.strictObject({
  start: Ticks,
  duration: PositiveTicks,
});

export const Easing = z.enum(["linear", "ease-in", "ease-out", "ease-in-out", "hold"]);
/** "reveal" (text only) is the share of characters shown, 0 to 1: a typewriter effect. */
export const AnimatedProperty = z.enum(["opacity", "x", "y", "rotation", "scale", "reveal"]);

export const Keyframe = z.strictObject({
  /** Ticks relative to the node's start, so moving a node moves its animation. */
  at: Ticks,
  value: Finite,
  /** Easing used from this key to the next one. */
  easing: Easing,
});

export const Animation = z.strictObject({
  property: AnimatedProperty,
  /** One key holds that value for the whole clip (as in CapCut); two or more animate between them. */
  keys: z.array(Keyframe).min(1).max(200),
});

/** Fields every node has, visual or not. */
const commonBase = {
  node_id: Id,
  name: z.string().min(1).max(120),
  /** Video compositions only. If absent, the node spans the whole composition. */
  timing: Timing.optional(),
  /** For audio nodes, hidden means muted. */
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
  /** Reusable component this node is an instance of (for example one logo lockup used in two compositions). */
  component_id: Id.optional(),
  provenance: Provenance,
};

/** Fields of nodes that are drawn on the stage. */
/**
 * The In, Out and Loop animations chosen in the editor (CapCut style). The
 * keyframes in `animations` are what plays; this records which presets made
 * them, so the editor can show and change the choice.
 */
export const MotionChoice = z.strictObject({
  preset: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  /** Length of an In or Out animation, or one cycle of a Loop. */
  seconds: z.number().positive().max(30),
});
export const Motion = z.strictObject({
  in: MotionChoice.optional(),
  out: MotionChoice.optional(),
  loop: MotionChoice.optional(),
});

const nodeBase = {
  ...commonBase,
  transform: Transform,
  /** Video compositions only. */
  animations: z.array(Animation).max(5).optional(),
  motion: Motion.optional(),
};

/** Fields of nodes that play a media file (video and audio). */
const mediaFields = {
  asset_id: Id,
  /** Where in the source file playback starts, in ticks. Trimming the start of a clip moves this. */
  source_start: Ticks,
  /** Linear gain: 0 is silent, 1 is unchanged, up to 2 (+6 dB). */
  volume: z.number().min(0).max(2),
};

/** Outline drawn around each letter, behind the fill (captions, bold titles). */
export const TextOutline = z.strictObject({
  paint: Paint,
  width: z.number().positive().max(200),
});

/** Drop shadow or glow (a glow is a shadow with no offset and a bright colour). */
export const TextShadow = z.strictObject({
  paint: Paint,
  blur: z.number().min(0).max(200),
  x: Finite,
  y: Finite,
});

/** A filled box behind each line of text (caption boxes, labels, lower thirds). */
export const TextBox = z.strictObject({
  paint: Paint,
  padding: z.number().min(0).max(500),
  radius: z.number().min(0).max(1000),
});

export const TextStyle = z.strictObject({
  font: FontRef,
  size: z.number().positive().max(2000),
  color: Paint,
  align: z.enum(["left", "center", "right"]),
  vertical_align: z.enum(["top", "middle", "bottom"]),
  line_height: z.number().positive().max(10),
  letter_spacing: Finite,
  outline: TextOutline.optional(),
  shadow: TextShadow.optional(),
  box: TextBox.optional(),
  /** Shown in capitals or small letters; the stored text is unchanged. */
  text_case: z.enum(["upper", "lower"]).optional(),
});

export const TextNode = z.strictObject({
  ...nodeBase,
  type: z.literal("text"),
  text: TextContent,
  style: TextStyle,
});

/**
 * Colour adjustments (CapCut's Adjust panel), each -100 to 100 with 0 as
 * unchanged; vignette, fade and grain 0 to 100. `look` names the filter preset
 * the values came from, for display only.
 */
const AdjustValue = z.number().min(-100).max(100);
export const Adjust = z.strictObject({
  look: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/).optional(),
  brightness: AdjustValue.optional(),
  exposure: AdjustValue.optional(),
  contrast: AdjustValue.optional(),
  saturation: AdjustValue.optional(),
  temperature: AdjustValue.optional(),
  tint: AdjustValue.optional(),
  fade: z.number().min(0).max(100).optional(),
  vignette: z.number().min(0).max(100).optional(),
});

/**
 * A frame around a photo or video: a circle (an ellipse when the box is not square) or rounded corners that
 * mask the picture, with an optional border and drop shadow. Preview and export draw it the same way.
 */
export const MediaFrame = z.strictObject({
  shape: z.enum(["circle", "rounded"]),
  /** Corner radius in pixels for "rounded". */
  radius: z.number().min(0).max(10000).optional(),
  border: z.strictObject({ paint: Paint, width: z.number().min(0).max(500) }).optional(),
  shadow: z.strictObject({ paint: Paint, blur: z.number().min(0).max(200), x: z.number().min(-500).max(500), y: z.number().min(-500).max(500) }).optional(),
  /** Zoom of the picture inside the frame (1 = fitted). */
  zoom: z.number().min(1).max(8).optional(),
  /** Which part of a zoomed picture shows: -1 = left or top edge, 0 = centre, 1 = right or bottom edge. */
  pan_x: z.number().min(-1).max(1).optional(),
  pan_y: z.number().min(-1).max(1).optional(),
});

export const ImageNode = z.strictObject({
  ...nodeBase,
  type: z.literal("image"),
  asset_id: Id,
  fit: z.enum(["contain", "cover", "fill"]),
  adjust: Adjust.optional(),
  frame: MediaFrame.optional(),
});

export const Stroke = z.strictObject({
  paint: Paint,
  width: z.number().positive().max(500),
});

export const RectNode = z.strictObject({
  ...nodeBase,
  type: z.literal("rect"),
  fill: Paint,
  radius: z.number().nonnegative().max(10000),
  stroke: Stroke.optional(),
  /** Soft edge in pixels: a blurred shape makes a glow or a pool of light. */
  blur: z.number().min(0).max(1000).optional(),
});

/** A video clip drawn on the stage. Its pixels are flattened; its timing, trim, size and volume are native. */
export const VideoNode = z.strictObject({
  ...nodeBase,
  ...mediaFields,
  type: z.literal("video"),
  fit: z.enum(["contain", "cover", "fill"]),
  adjust: Adjust.optional(),
  frame: MediaFrame.optional(),
});

export const AudioRole = z.enum(["music", "sfx", "voice"]);

/** Sound with no picture: music, sound effects or voice-over. Video compositions only. */
export const AudioNode = z.strictObject({
  ...commonBase,
  ...mediaFields,
  type: z.literal("audio"),
  role: AudioRole,
  duck_under_voice: z.boolean().optional(),
  /** Fade in and fade out lengths in ticks. */
  fade_in: Ticks,
  fade_out: Ticks,
});

export const Node = z.discriminatedUnion("type", [TextNode, ImageNode, RectNode, VideoNode, AudioNode]);

export const Stage = z.strictObject({
  width: z.number().int().min(16).max(MAX_STAGE_SIZE),
  height: z.number().int().min(16).max(MAX_STAGE_SIZE),
  background: Paint,
});

export const FrameRate = z.strictObject({
  num: z.number().int().positive().max(1_000_000),
  den: z.number().int().positive().max(1_000_000),
});

const compositionBase = {
  composition_id: Id,
  name: z.string().min(1).max(120),
  stage: Stage,
  /** Colour grade of the whole composition, on top of every layer (CapCut's adjustment layer). */
  grade: Adjust.optional(),
  /** Bottom to top: the first node is drawn first. */
  nodes: z.array(Node).max(MAX_NODES_PER_COMPOSITION),
};

export const ImageComposition = z.strictObject({
  ...compositionBase,
  kind: z.literal("image"),
});

export const VideoComposition = z.strictObject({
  ...compositionBase,
  kind: z.literal("video"),
  fps: FrameRate,
  duration: PositiveTicks,
});

export const Composition = z.discriminatedUnion("kind", [ImageComposition, VideoComposition]);

export const Project = z.strictObject({
  format: z.literal(PROJECT_FORMAT),
  schema_version: z.literal(SCHEMA_VERSION),
  project_id: Id,
  name: z.string().min(1).max(200),
  /** Incremented by exactly one on every accepted patch. Used for optimistic concurrency. */
  revision: z.number().int().nonnegative(),
  assets: z.record(Id, Asset),
  tokens: z.record(DottedName, Token),
  variables: z.record(DottedName, Variable),
  compositions: z.array(Composition).min(1).max(100),
});

export type TokenRef = z.infer<typeof TokenRef>;
export type Paint = z.infer<typeof Paint>;
export type FontRef = z.infer<typeof FontRef>;
export type TextContent = z.infer<typeof TextContent>;
export type Asset = z.infer<typeof Asset>;
export type Token = z.infer<typeof Token>;
export type Variable = z.infer<typeof Variable>;
export type Transform = z.infer<typeof Transform>;
export type Provenance = z.infer<typeof Provenance>;
export type Timing = z.infer<typeof Timing>;
export type Easing = z.infer<typeof Easing>;
export type AnimatedProperty = z.infer<typeof AnimatedProperty>;
export type Keyframe = z.infer<typeof Keyframe>;
export type Animation = z.infer<typeof Animation>;
export type Motion = z.infer<typeof Motion>;
export type Adjust = z.infer<typeof Adjust>;
export type MediaFrame = z.infer<typeof MediaFrame>;
export type MotionChoice = z.infer<typeof MotionChoice>;
export type TextStyle = z.infer<typeof TextStyle>;
export type TextOutline = z.infer<typeof TextOutline>;
export type TextShadow = z.infer<typeof TextShadow>;
export type TextBox = z.infer<typeof TextBox>;
export type TextNode = z.infer<typeof TextNode>;
export type ImageNode = z.infer<typeof ImageNode>;
export type RectNode = z.infer<typeof RectNode>;
export type VideoNode = z.infer<typeof VideoNode>;
export type AudioNode = z.infer<typeof AudioNode>;
export type AudioRole = z.infer<typeof AudioRole>;
export type AssetKind = z.infer<typeof AssetKind>;
/** Nodes drawn on the stage (everything except audio). */
export type VisualNode = Exclude<Node, AudioNode>;
export type Node = z.infer<typeof Node>;
export type NodeType = Node["type"];
export type Stage = z.infer<typeof Stage>;
export type ImageComposition = z.infer<typeof ImageComposition>;
export type VideoComposition = z.infer<typeof VideoComposition>;
export type Composition = z.infer<typeof Composition>;
export type Project = z.infer<typeof Project>;

export function isVisualNode(node: Node): node is VisualNode {
  return node.type !== "audio";
}

export function isMediaNode(node: Node): node is VideoNode | AudioNode {
  return node.type === "video" || node.type === "audio";
}

export function isTokenRef(value: unknown): value is TokenRef {
  return typeof value === "object" && value !== null && "token" in value;
}
