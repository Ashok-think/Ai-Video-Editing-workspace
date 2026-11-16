/**
 * Filters (CapCut's Filters tab): named colour grades. A look is applied to
 * picture and video layers as their adjustment, or to a whole composition as
 * its grade, which works like CapCut's adjustment layer over everything.
 */
import { findComposition, findNode, type Adjust, type PatchOp, type Project } from "@layerstage/core";

export interface Look {
  id: string;
  label: string;
  description: string;
  adjust: Omit<Adjust, "look">;
}

export const LOOKS: Look[] = [
  { id: "cinematic", label: "Cinematic", description: "Teal shadows, warm skin, deep contrast and a soft vignette, like a film trailer.", adjust: { contrast: 22, saturation: -10, temperature: 10, tint: -6, fade: 6, vignette: 38 } },
  { id: "moody", label: "Moody", description: "Darker, colder and less colourful, for night and drama.", adjust: { brightness: -12, contrast: 16, saturation: -28, temperature: -14, vignette: 48 } },
  { id: "warm-film", label: "Warm film", description: "Soft warm tones with lifted blacks, like old film stock.", adjust: { temperature: 30, fade: 20, contrast: -6, saturation: -6, vignette: 22 } },
  { id: "golden-hour", label: "Golden hour", description: "Sunset warmth and glow.", adjust: { temperature: 42, brightness: 6, saturation: 12, vignette: 16 } },
  { id: "cool-blue", label: "Cool blue", description: "Clean cold daylight.", adjust: { temperature: -32, contrast: 10, saturation: -6 } },
  { id: "noir", label: "Noir", description: "Black and white with hard contrast.", adjust: { saturation: -100, contrast: 32, brightness: -4, vignette: 42 } },
  { id: "vintage", label: "Vintage", description: "Faded colours with a warm, pink cast.", adjust: { fade: 32, saturation: -22, temperature: 18, tint: 10, contrast: -10, vignette: 26 } },
  { id: "vivid", label: "Vivid", description: "Punchy colours for food, travel and products.", adjust: { saturation: 36, contrast: 12, brightness: 4 } },
  { id: "matte", label: "Matte", description: "Low contrast and soft blacks, calm and modern.", adjust: { fade: 36, contrast: -14, saturation: -10 } },
  { id: "dramatic", label: "Dramatic", description: "Hard light, heavy vignette.", adjust: { contrast: 38, brightness: -8, saturation: -16, vignette: 55 } },
];

export function lookById(id: string): Look | undefined {
  return LOOKS.find((l) => l.id === id);
}

/** The adjustment for a look at a strength from 0 to 100 (100 = as designed). */
export function lookAdjust(look: Look, strength = 100): Adjust {
  const k = Math.max(0, Math.min(100, strength)) / 100;
  const out: Adjust = { look: look.id };
  for (const [key, value] of Object.entries(look.adjust) as [keyof Omit<Adjust, "look">, number][]) out[key] = Math.round(value * k);
  return out;
}

/**
 * Ops that apply a look (or remove it, with `undefined`) to picture and video
 * layers, or, when no layer is given, to the whole composition.
 */
export function applyLook(project: Project, target: { composition_id: string; node_ids?: string[] }, lookId: string | undefined, strength = 100): PatchOp[] {
  const look = lookId ? lookById(lookId) : undefined;
  if (lookId && !look) throw new Error(`Unknown filter "${lookId}". Filters: ${LOOKS.map((l) => l.id).join(", ")}`);
  const adjust = look ? lookAdjust(look, strength) : undefined;
  if (!target.node_ids?.length) {
    if (!findComposition(project, target.composition_id)) throw new Error(`Unknown composition "${target.composition_id}"`);
    return [{ op: "update_composition", composition_id: target.composition_id, set: { grade: adjust ?? {} } }];
  }
  return target.node_ids.map((id) => {
    const node = findNode(project, id)?.node;
    if (!node) throw new Error(`Unknown layer "${id}"`);
    if (node.type !== "image" && node.type !== "video") throw new Error(`Filters apply to pictures and videos, and "${node.name}" is ${node.type === "text" ? "text" : `a ${node.type}`}. Leave out the layers to grade the whole video.`);
    return adjust ? { op: "update_node", node_id: id, set: { adjust } } : { op: "update_node", node_id: id, unset: ["adjust"] };
  });
}
