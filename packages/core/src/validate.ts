import type { z } from "zod";
import {
  Project as ProjectSchema,
  isTokenRef,
  type Composition,
  type FontRef,
  type Node,
  type Paint,
  type Project,
} from "./schema.ts";
import { isFrameAligned, isSupportedFrameRate } from "./time.ts";

export type IssuePath = (string | number)[];

export interface ValidationIssue {
  /** Stable machine-readable code, for example "unknown_token" or "schema". */
  code: string;
  /** Path into the project JSON. */
  path: IssuePath;
  message: string;
}

export type ValidationResult =
  | { ok: true; project: Project; issues: [] }
  | { ok: false; issues: ValidationIssue[] };

function fromZod(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    code: "schema",
    path: issue.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
    message: issue.message,
  }));
}

/** Parses and validates a project. Never throws for bad input. */
export function validateProject(input: unknown): ValidationResult {
  const parsed = ProjectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: fromZod(parsed.error) };
  const issues = semanticIssues(parsed.data);
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, project: parsed.data, issues: [] };
}

/** Rules that a JSON schema cannot express: references, uniqueness and time consistency. */
export function semanticIssues(project: Project): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (code: string, path: IssuePath, message: string) => issues.push({ code, path, message });

  for (const [tokenName, token] of Object.entries(project.tokens)) {
    if (token.type === "font") {
      const asset = project.assets[token.asset_id];
      if (!asset) add("unknown_asset", ["tokens", tokenName, "asset_id"], `Font token "${tokenName}" references missing asset "${token.asset_id}"`);
      else if (asset.kind !== "font") add("asset_kind_mismatch", ["tokens", tokenName, "asset_id"], `Asset "${token.asset_id}" is ${asset.kind}, expected font`);
    }
  }

  for (const [assetId, asset] of Object.entries(project.assets)) {
    if (asset.kind === "font" && !asset.family) add("font_family_missing", ["assets", assetId, "family"], `Font asset "${assetId}" needs a family name`);
    if (asset.kind === "image" && (!asset.width || !asset.height)) add("image_size_missing", ["assets", assetId], `Image asset "${assetId}" needs width and height`);
    if (asset.kind === "video" && (!asset.width || !asset.height)) add("video_size_missing", ["assets", assetId], `Video asset "${assetId}" needs width and height`);
    if ((asset.kind === "video" || asset.kind === "audio") && !asset.duration) add("media_duration_missing", ["assets", assetId], `${asset.kind} asset "${assetId}" needs a duration`);
  }

  const checkPaint = (paint: Paint, path: IssuePath) => {
    if (!isTokenRef(paint)) return;
    const token = project.tokens[paint.token];
    if (!token) add("unknown_token", [...path, "token"], `Unknown token "${paint.token}"`);
    else if (token.type !== "color") add("token_type_mismatch", [...path, "token"], `Token "${paint.token}" is ${token.type}, expected color`);
  };

  const checkFont = (font: FontRef, path: IssuePath) => {
    if (isTokenRef(font)) {
      const token = project.tokens[font.token];
      if (!token) add("unknown_token", [...path, "token"], `Unknown token "${font.token}"`);
      else if (token.type !== "font") add("token_type_mismatch", [...path, "token"], `Token "${font.token}" is ${token.type}, expected font`);
      return;
    }
    const asset = project.assets[font.asset_id];
    if (!asset) add("unknown_asset", [...path, "asset_id"], `Unknown font asset "${font.asset_id}"`);
    else if (asset.kind !== "font") add("asset_kind_mismatch", [...path, "asset_id"], `Asset "${font.asset_id}" is ${asset.kind}, expected font`);
  };

  const compositionIds = new Set<string>();
  const nodeIds = new Map<string, IssuePath>();
  const componentTypes = new Map<string, Node["type"]>();

  project.compositions.forEach((comp, ci) => {
    const compPath: IssuePath = ["compositions", ci];
    if (compositionIds.has(comp.composition_id)) add("duplicate_composition_id", [...compPath, "composition_id"], `Duplicate composition id "${comp.composition_id}"`);
    compositionIds.add(comp.composition_id);
    checkPaint(comp.stage.background, [...compPath, "stage", "background"]);

    if (comp.kind === "video") {
      if (!isSupportedFrameRate(comp.fps)) {
        add("unsupported_frame_rate", [...compPath, "fps"], `Frame rate ${comp.fps.num}/${comp.fps.den} is not exactly representable`);
      } else if (!isFrameAligned(comp.duration, comp.fps)) {
        add("duration_not_frame_aligned", [...compPath, "duration"], "Duration must be a whole number of frames");
      }
    }

    comp.nodes.forEach((node, ni) => {
      const nodePath: IssuePath = [...compPath, "nodes", ni];
      const seen = nodeIds.get(node.node_id);
      if (seen) add("duplicate_node_id", [...nodePath, "node_id"], `Node id "${node.node_id}" is already used at ${seen.join(".")}; node ids are unique across the project`);
      else nodeIds.set(node.node_id, nodePath);

      if (node.component_id) {
        const known = componentTypes.get(node.component_id);
        if (known && known !== node.type) add("component_type_mismatch", [...nodePath, "component_id"], `Component "${node.component_id}" is used by ${known} and ${node.type} nodes`);
        componentTypes.set(node.component_id, node.type);
      }

      checkNodeTime(comp, node, nodePath, add);

      switch (node.type) {
        case "text":
          if ("variable" in node.text && !project.variables[node.text.variable]) {
            add("unknown_variable", [...nodePath, "text", "variable"], `Unknown content variable "${node.text.variable}"`);
          }
          checkFont(node.style.font, [...nodePath, "style", "font"]);
          checkPaint(node.style.color, [...nodePath, "style", "color"]);
          if (node.style.outline) checkPaint(node.style.outline.paint, [...nodePath, "style", "outline", "paint"]);
          if (node.style.shadow) checkPaint(node.style.shadow.paint, [...nodePath, "style", "shadow", "paint"]);
          if (node.style.box) checkPaint(node.style.box.paint, [...nodePath, "style", "box", "paint"]);
          break;
        case "image": {
          const asset = project.assets[node.asset_id];
          if (!asset) add("unknown_asset", [...nodePath, "asset_id"], `Unknown asset "${node.asset_id}"`);
          else if (asset.kind !== "image") add("asset_kind_mismatch", [...nodePath, "asset_id"], `Asset "${node.asset_id}" is ${asset.kind}, expected image`);
          break;
        }
        case "rect":
          checkPaint(node.fill, [...nodePath, "fill"]);
          if (node.stroke) checkPaint(node.stroke.paint, [...nodePath, "stroke", "paint"]);
          break;
        case "video":
        case "audio": {
          if (comp.kind !== "video") {
            add("media_in_image", nodePath, `${node.type} layers belong in video compositions`);
            break;
          }
          const asset = project.assets[node.asset_id];
          if (!asset) add("unknown_asset", [...nodePath, "asset_id"], `Unknown asset "${node.asset_id}"`);
          else if (asset.kind !== node.type) add("asset_kind_mismatch", [...nodePath, "asset_id"], `Asset "${node.asset_id}" is ${asset.kind}, expected ${node.type}`);
          else if (asset.duration !== undefined && node.source_start >= asset.duration) add("source_out_of_range", [...nodePath, "source_start"], "Source start is after the end of the media file");
          if (node.type === "audio") {
            const length = node.timing?.duration ?? comp.duration;
            if (node.fade_in + node.fade_out > length) add("fades_too_long", [...nodePath, "fade_in"], "Fade in plus fade out is longer than the clip");
          }
          break;
        }
      }
    });
  });

  return issues;
}

function checkNodeTime(
  comp: Composition,
  node: Node,
  nodePath: IssuePath,
  add: (code: string, path: IssuePath, message: string) => void,
) {
  const animations = node.type === "audio" ? undefined : node.animations;
  if (comp.kind === "image") {
    if (node.timing) add("timing_in_image", [...nodePath, "timing"], "Image compositions are still: nodes cannot have timing");
    if (animations?.length) add("animation_in_image", [...nodePath, "animations"], "Image compositions are still: nodes cannot have animations");
    return;
  }

  const nodeDuration = node.timing ? node.timing.duration : comp.duration;
  if (node.timing && node.timing.start + node.timing.duration > comp.duration) {
    add("timing_out_of_range", [...nodePath, "timing"], "Node ends after the composition ends");
  }

  const seenProps = new Set<string>();
  animations?.forEach((anim, ai) => {
    const animPath: IssuePath = [...nodePath, "animations", ai];
    if (seenProps.has(anim.property)) add("duplicate_animation", [...animPath, "property"], `Property "${anim.property}" is animated twice`);
    seenProps.add(anim.property);
    anim.keys.forEach((key, ki) => {
      const prev = anim.keys[ki - 1];
      if (prev && key.at <= prev.at) add("keyframes_not_increasing", [...animPath, "keys", ki, "at"], "Keyframe times must strictly increase");
      if (key.at > nodeDuration) add("keyframe_out_of_range", [...animPath, "keys", ki, "at"], "Keyframe is after the node ends");
      if (anim.property === "opacity" && (key.value < 0 || key.value > 1)) add("keyframe_value_out_of_range", [...animPath, "keys", ki, "value"], "Opacity must be between 0 and 1");
      if (anim.property === "scale" && key.value <= 0) add("keyframe_value_out_of_range", [...animPath, "keys", ki, "value"], "Scale must be > 0");
    });
  });
}

export class ProjectValidationError extends Error {
  override name = "ProjectValidationError";
  constructor(public readonly issues: ValidationIssue[]) {
    super(`Project is invalid: ${issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}${issues.length > 3 ? ` (+${issues.length - 3} more)` : ""}`);
  }
}

/** Validates and returns the project, or throws ProjectValidationError. */
export function parseProject(input: unknown): Project {
  const result = validateProject(input);
  if (!result.ok) throw new ProjectValidationError(result.issues);
  return result.project;
}
