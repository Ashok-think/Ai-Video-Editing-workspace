/**
 * Adds fonts from the bundled library (@layerstage/fonts) to a project: the
 * font file and its licence notice are copied into assets/, so the project
 * stays self-contained and renders the same on any computer.
 */
import { existsSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { TICKS_PER_SECOND, type PatchResult } from "@layerstage/core";
import { SFX_LICENSE, SFX_LIBRARY, findSound, soundAssetId } from "@layerstage/sfx";
import { FONT_LIBRARY, findLibraryFont, libraryAssetId, licenseName, type LibraryFont } from "@layerstage/fonts";
import { resolveInside } from "./paths.ts";
import type { ProjectStore } from "./store.ts";

/**
 * The folder with catalog.json and the font files: LAYERSTAGE_FONTS_DIR (set
 * by the desktop app, whose installers ship the library as a resource), else
 * packages/fonts found by walking up from `start` (development and tests).
 */
export function fontsDir(start: string = import.meta.dirname): string | undefined {
  const env = process.env.LAYERSTAGE_FONTS_DIR;
  if (env && existsSync(path.join(env, "catalog.json"))) return path.resolve(env);
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    for (const candidate of [path.join(dir, "packages", "fonts"), path.join(dir, "fonts")]) {
      if (existsSync(path.join(candidate, "catalog.json")) && existsSync(path.join(candidate, "files"))) return candidate;
    }
    if (path.dirname(dir) === dir) return undefined;
  }
}

export interface LibraryFontImport {
  asset_id: string;
  font: LibraryFont;
  /** True when the project already had it; no change was made. */
  existing: boolean;
  result?: PatchResult;
}

/** Adds a library font (by id, name or family) to the project, unless it is there already. */
export async function importLibraryFont(store: ProjectStore, query: string, options: { dir?: string; actor?: string } = {}): Promise<LibraryFontImport> {
  const font = findLibraryFont(query);
  if (!font) throw new Error(`"${query}" is not in the font library. Choose one of: ${FONT_LIBRARY.map((f) => f.id).join(", ")}`);
  const asset_id = libraryAssetId(font);
  if (store.project.assets[asset_id]) return { asset_id, font, existing: true };
  const dir = options.dir ?? fontsDir();
  if (!dir) throw new Error("The font library was not found. Set LAYERSTAGE_FONTS_DIR to the folder with catalog.json.");
  const notice = `assets/${path.basename(font.license_file, ".txt")}-${font.license === "OFL-1.1" ? "OFL" : "LICENSE"}.txt`;
  await copyFile(path.join(dir, font.license_file), await resolveInside(store.dir, notice));
  const result = await store.importAsset(path.join(dir, font.file), {
    asset_id,
    kind: "font",
    mime: "font/ttf",
    family: font.name,
    license: { name: licenseName(font), notice_path: notice, source_url: font.source },
    ...(options.actor ? { actor: options.actor } : {}),
    message: `Add font ${font.name}`,
  });
  return { asset_id, font, existing: false, result };
}

/** The folder with the bundled sound effects (catalog.json and files/), found like the font library. */
export function sfxDir(start: string = import.meta.dirname): string | undefined {
  const env = process.env.LAYERSTAGE_SFX_DIR;
  if (env && existsSync(path.join(env, "catalog.json"))) return path.resolve(env);
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    for (const candidate of [path.join(dir, "packages", "sfx"), path.join(dir, "sfx")]) {
      if (existsSync(path.join(candidate, "catalog.json")) && existsSync(path.join(candidate, "files"))) return candidate;
    }
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** Adds a bundled sound effect to the project, unless it is there already. */
export async function importLibrarySound(store: ProjectStore, query: string, options: { dir?: string; actor?: string } = {}): Promise<{ asset_id: string; existing: boolean; result?: PatchResult }> {
  const sound = findSound(query);
  if (!sound) throw new Error(`"${query}" is not a bundled sound. Sounds: ${SFX_LIBRARY.map((s) => s.id).join(", ")}`);
  const asset_id = soundAssetId(sound);
  if (store.project.assets[asset_id]) return { asset_id, existing: true };
  const dir = options.dir ?? sfxDir();
  if (!dir) throw new Error("The sound library was not found. Set LAYERSTAGE_SFX_DIR to the folder with catalog.json.");
  const result = await store.importAsset(path.join(dir, sound.file), {
    asset_id,
    kind: "audio",
    mime: "audio/wav",
    duration: Math.round(sound.seconds * TICKS_PER_SECOND),
    license: { name: SFX_LICENSE },
    ...(options.actor ? { actor: options.actor } : {}),
    message: `Add sound ${sound.label}`,
  });
  return { asset_id, existing: false, result };
}
