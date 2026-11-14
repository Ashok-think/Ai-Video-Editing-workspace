/**
 * Starting point for "New video" and "New poster" on the home screen: an
 * empty composition in the chosen format, plus a small brand kit (colours and
 * two fonts) so text can be added at once.
 */
import { parseProject, secondsToTicks, type Asset, type Composition, type Project } from "@layerstage/core";
import { FORMAT_PRESETS, type FormatPreset } from "./operations.ts";

export type NewProjectKind = "video" | "image";
export type FormatId = "9:16" | "4:5" | "1:1" | "16:9";

export const FORMAT_IDS: Record<FormatId, FormatPreset> = {
  "9:16": FORMAT_PRESETS[0]!,
  "4:5": FORMAT_PRESETS[1]!,
  "1:1": FORMAT_PRESETS[2]!,
  "16:9": FORMAT_PRESETS[3]!,
};

export interface NewProjectOptions {
  kind: NewProjectKind;
  format: FormatId;
  name: string;
  /** Lowercase id for the project; derived from the name if omitted. */
  project_id?: string;
  /** Video length in seconds (default 10). */
  seconds?: number;
  /** Font assets to start with, already copied into the project's assets folder. */
  fonts: { heading: [id: string, asset: Asset]; body: [id: string, asset: Asset] };
}

export function slugify(name: string, fallback = "project"): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/, "").slice(0, 40) || fallback;
}

/** A valid project with one empty composition. */
export function newProject(options: NewProjectOptions): Project {
  const preset = FORMAT_IDS[options.format];
  const name = options.name.trim().slice(0, 120) || (options.kind === "video" ? "Untitled video" : "Untitled poster");
  const compId = options.kind === "video" ? "video" : "poster";
  const fps = { num: 30, den: 1 };
  const seconds = Math.min(600, Math.max(1, Math.round(options.seconds ?? 10)));
  const base = { composition_id: compId, name: `${preset.label.split(" ").slice(-1)[0]} ${options.kind === "video" ? "video" : "poster"}`, stage: { width: preset.width, height: preset.height, background: { token: "brand.paper" } }, nodes: [] };
  const composition: Composition = options.kind === "video" ? { ...base, kind: "video", fps, duration: secondsToTicks(seconds) } : { ...base, kind: "image" };
  const [headingId, headingAsset] = options.fonts.heading;
  const [bodyId, bodyAsset] = options.fonts.body;
  return parseProject({
    format: "layerstage.project",
    schema_version: 1,
    project_id: options.project_id ?? slugify(name),
    name,
    revision: 0,
    assets: { [headingId]: headingAsset, [bodyId]: bodyAsset },
    tokens: {
      "brand.primary": { type: "color", value: "#8b7bff" },
      // Ink is the text colour and paper the background: light text on a dark video, dark text on a white poster.
      "brand.ink": { type: "color", value: options.kind === "video" ? "#ffffff" : "#111111" },
      "brand.paper": { type: "color", value: options.kind === "video" ? "#111111" : "#ffffff" },
      "font.heading": { type: "font", asset_id: headingId },
      "font.body": { type: "font", asset_id: bodyId },
    },
    variables: {},
    compositions: [composition],
  });
}
