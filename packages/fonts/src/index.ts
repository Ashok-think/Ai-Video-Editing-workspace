/**
 * The font library: open-licence fonts that ship with LayerStage, so text can
 * use CapCut-style caption and title faces without system fonts. Every font is
 * under the SIL Open Font License 1.1 or the Apache License 2.0, which allow
 * bundling and embedding in exported projects. This module has no I/O, so the
 * editor (browser) and the engine (Node) share it.
 */
import catalog from "../catalog.json" with { type: "json" };

export type FontCategory = "bold" | "fun" | "clean" | "elegant" | "handwritten" | "retro" | "indian";

export interface LibraryFont {
  /** Stable id, for example "montserrat-extrabold". */
  id: string;
  family: string;
  /** Family and style, for example "Montserrat ExtraBold". */
  name: string;
  weight: number;
  category: FontCategory;
  /** Writing systems it covers. */
  scripts: string[];
  /** Paths relative to the library folder. */
  file: string;
  license: "OFL-1.1" | "Apache-2.0";
  license_file: string;
  source: string;
  bytes: number;
}

export const FONT_LIBRARY: LibraryFont[] = catalog as LibraryFont[];

export const FONT_CATEGORIES: { id: FontCategory; label: string }[] = [
  { id: "bold", label: "Bold" },
  { id: "fun", label: "Fun" },
  { id: "clean", label: "Clean" },
  { id: "elegant", label: "Elegant" },
  { id: "handwritten", label: "Handwritten" },
  { id: "retro", label: "Retro" },
  { id: "indian", label: "Hindi" },
];

/** Asset id a library font gets inside a project. */
export const libraryAssetId = (font: LibraryFont) => `font-${font.id}`;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * Finds a library font by id ("bebas-neue"), name ("Montserrat ExtraBold") or
 * family ("Poppins", which picks the boldest style). Case and spaces do not matter.
 */
export function findLibraryFont(query: string): LibraryFont | undefined {
  const q = norm(query);
  if (!q) return undefined;
  return (
    FONT_LIBRARY.find((f) => norm(f.id) === q || norm(f.name) === q || norm(libraryAssetId(f)) === q) ??
    FONT_LIBRARY.filter((f) => norm(f.family) === q).sort((a, b) => b.weight - a.weight)[0]
  );
}

export function licenseName(font: LibraryFont): string {
  return font.license === "OFL-1.1" ? "SIL Open Font License 1.1" : "Apache License 2.0";
}
