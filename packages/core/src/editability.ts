/**
 * Editability levels (audit correction C2).
 *
 * A single badge per node is misleading. An imported MP4 clip, for example, is
 * natively editable as a timeline container (trim, move, crop) while the title
 * text burned into its pixels is not editable at all. So editability is
 * reported on three axes:
 *
 * - container: can the node itself be moved, resized, timed, hidden, reordered?
 * - inner_content: can what is inside it be edited (characters of text, pixels of an image)?
 * - properties: per-property level, for UIs and agents that edit one property.
 *
 * Levels never improve silently: they are computed from the node type and its
 * provenance, never read from user- or agent-supplied claims.
 */
import type { Node } from "./schema.ts";

export type EditabilityLevel = "native" | "ai_reconstructed" | "flattened";

export interface Editability {
  container: EditabilityLevel;
  inner_content: EditabilityLevel;
  properties: Record<string, EditabilityLevel>;
  /** One plain sentence a UI can show next to the badges. */
  note: string;
}

const CONTAINER_PROPERTIES = ["transform", "timing", "animations", "hidden", "locked", "name"] as const;

export function computeEditability(node: Node): Editability {
  const reconstructed = node.provenance.source === "ai_reconstructed";
  const containerLevel: EditabilityLevel = "native";
  const properties: Record<string, EditabilityLevel> = {};
  for (const p of CONTAINER_PROPERTIES) properties[p] = containerLevel;

  switch (node.type) {
    case "text": {
      // Recognised text (for example OCR) is real text, but its font and style are a guess.
      const inner: EditabilityLevel = reconstructed ? "ai_reconstructed" : "native";
      properties.text = "native";
      properties["style.font"] = inner;
      properties["style.size"] = inner;
      properties["style.color"] = inner;
      properties["style.align"] = "native";
      properties["style.letter_spacing"] = inner;
      return {
        container: reconstructed ? "ai_reconstructed" : containerLevel,
        inner_content: inner,
        properties,
        note: reconstructed
          ? "Text was recognised from pixels: characters are editable, the original font and style are approximate."
          : "Native text: characters, font, size and colour are fully editable.",
      };
    }
    case "rect": {
      properties.fill = "native";
      properties.radius = "native";
      properties.stroke = "native";
      return {
        container: reconstructed ? "ai_reconstructed" : containerLevel,
        inner_content: reconstructed ? "ai_reconstructed" : "native",
        properties,
        note: "Native shape: fill, corners and stroke are editable.",
      };
    }
    case "image": {
      // A raster image is a native container, but its pixels are flattened:
      // text or objects inside the picture cannot be selected or edited.
      properties.asset_id = "native";
      properties.fit = "native";
      properties.pixels = reconstructed ? "ai_reconstructed" : "flattened";
      return {
        container: reconstructed ? "ai_reconstructed" : containerLevel,
        inner_content: reconstructed ? "ai_reconstructed" : "flattened",
        properties,
        note: reconstructed
          ? "Layer separated from a flat image by AI: hidden areas were invented and edges are approximate."
          : "Image layer: it can be moved, resized or replaced, but anything drawn inside the picture is flattened.",
      };
    }
  }
}
