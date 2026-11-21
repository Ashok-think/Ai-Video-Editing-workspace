import { Adjust, type Composition } from "@layerstage/core";

export const styleFields = {
  typography: "Typography", composition: "Composition", transitions: "Transitions", motion: "Motion",
  colour: "Colour and texture", scenes: "Scene construction", captions: "Captions", sound: "Sound design",
} as const;

type StyleField = keyof typeof styleFields;
export interface SavedStyle {
  id: string;
  name: string;
  thumbnail?: string;
  notes: Partial<Record<StyleField, string>>;
  references: string[];
  grade?: Adjust;
}

const storageKey = "layerstage.saved-styles.v1";
export const styleKeys = Object.keys(styleFields) as StyleField[];

export function readStyles(): SavedStyle[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => typeof item?.id === "string" && typeof item.name === "string" && item.notes && Array.isArray(item.references));
  } catch { return []; }
}

export function writeStyles(styles: SavedStyle[]) {
  localStorage.setItem(storageKey, JSON.stringify(styles));
}

export function styleFromComposition(comp: Composition, thumbnail?: string): SavedStyle {
  const text = comp.nodes.filter((node) => node.type === "text");
  const animated = comp.nodes.filter((node) => "animations" in node && node.animations?.length).length;
  const shots = comp.nodes.filter((node) => node.type === "video" && node.timing).length;
  const roles = [...new Set(comp.nodes.flatMap((node) => node.type === "audio" ? [node.role] : []))];
  return {
    id: crypto.randomUUID(), name: comp.name.slice(0, 70), thumbnail, references: [], grade: comp.grade,
    notes: {
      typography: text.slice(0, 4).map((node) => {
        const font = node.style.font;
        return ("family" in font ? font.family : "token" in font ? font.token : font.asset_id) + " at " + node.style.size + " px";
      }).join(", "),
      composition: comp.stage.width + " × " + comp.stage.height + " original frame",
      scenes: shots ? shots + " placed motion clips. Vary layouts to fit each subject." : "",
      motion: animated ? animated + " animated native layers" : "",
      sound: roles.length ? "Separate tracks for " + roles.join(", ") + "." : "",
    },
  };
}

export function styleDirection(style?: SavedStyle) {
  if (!style) return "";
  const notes = styleKeys.flatMap((key) => style.notes[key]?.trim() ? [styleFields[key] + " — " + style.notes[key]!.trim()] : []);
  const grade = Adjust.safeParse(style.grade);
  if (grade.success && Object.keys(grade.data).length) notes.push("Composition grade — " + JSON.stringify(grade.data));
  return ["Original style direction: " + style.name + ".", ...notes, "Adapt the visual grammar to this subject. Use reference media for analysis and build original scenes with authorized source assets."].join("\n");
}
