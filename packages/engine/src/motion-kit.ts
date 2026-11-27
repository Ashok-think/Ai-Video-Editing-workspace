/**
 * Motion kit v2: the deterministic HTML motion vocabulary (window.LSM) that
 * creative scenes use. A scene folder may only load its own files, so the kit
 * (motion.js + motion.css) and any library fonts are copied into each scene.
 */
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FONT_LIBRARY } from "@layerstage/fonts";
import { fontsDir } from "./fonts.ts";

/** Locate the kit from source, a bundled development server, or an installed application. */
function motionKitDir(): string {
  const override = process.env.LAYERSTAGE_MOTION_KIT_DIR;
  if (override && existsSync(path.join(override, "motion.js"))) return path.resolve(override);
  const local = fileURLToPath(new URL("../motion-kit/", import.meta.url));
  for (let dir = path.dirname(fileURLToPath(import.meta.url)); ; dir = path.dirname(dir)) {
    for (const candidate of [path.join(dir, "motion-kit"), path.join(dir, "packages", "engine", "motion-kit")]) {
      if (existsSync(path.join(candidate, "motion.js"))) return candidate;
    }
    if (path.dirname(dir) === dir) return local;
  }
}

export const MOTION_KIT_DIR = motionKitDir();

export const MOTION_KIT_FILES = ["motion.js", "motion.css"] as const;

export interface MotionKitParam {
  key: string;
  type: string;
  default?: unknown;
  note?: string;
}
export interface MotionKitComponent {
  id: string;
  fn: string;
  description: string;
  good_for: string[];
  params: MotionKitParam[];
}
export interface MotionKitCatalog {
  format: "layerstage.motion-kit";
  version: 2;
  components: MotionKitComponent[];
  easing: string[];
  transitions: string[];
  [key: string]: unknown;
}

/** The kit's catalog.json: every component with its parameters, the easing names and transition kinds. */
export function motionKitCatalog(): MotionKitCatalog {
  const catalog = JSON.parse(readFileSync(path.join(MOTION_KIT_DIR, "catalog.json"), "utf8")) as MotionKitCatalog;
  if (catalog.format !== "layerstage.motion-kit" || catalog.version !== 2) throw new Error("motion-kit/catalog.json is not a version 2 motion kit catalog");
  return catalog;
}

export interface CopiedMotionKit {
  js: string;
  css: string;
  /** Files written now; a file that was already identical is left alone. */
  written: string[];
}

/**
 * Copies motion.js and motion.css into a scene folder. A different file of the
 * same name is not overwritten unless `force` is set.
 */
export async function copyMotionKit(sceneDir: string, options: { force?: boolean } = {}): Promise<CopiedMotionKit> {
  const dir = path.resolve(sceneDir);
  await mkdir(dir, { recursive: true });
  const plan = await Promise.all(
    MOTION_KIT_FILES.map(async (name) => {
      const src = path.join(MOTION_KIT_DIR, name);
      const dest = path.join(dir, name);
      const want = await readFile(src);
      const have = await readFile(dest).catch(() => undefined);
      if (have && !have.equals(want) && !options.force) {
        throw new Error(`${dest} already exists and differs from the motion kit's ${name}. Pass force to overwrite it.`);
      }
      return { src, dest, write: !have || !have.equals(want) };
    }),
  );
  const written: string[] = [];
  for (const item of plan) {
    if (!item.write) continue;
    await copyFile(item.src, item.dest);
    written.push(item.dest);
  }
  return { js: path.join(dir, "motion.js"), css: path.join(dir, "motion.css"), written };
}

export interface KitFont {
  family: string;
  /** Relative to the scene folder, for LSM.scene({ fonts }). */
  url: string;
  weight: number;
}

/**
 * Copies library fonts (by file name such as "space-grotesk-bold.ttf", or by
 * id) into `<sceneDir>/fonts/` with their licence notices, and returns the
 * entries for LSM.scene({ fonts }).
 */
export async function copyKitFonts(sceneDir: string, files: string[], options: { dir?: string } = {}): Promise<KitFont[]> {
  const lib = options.dir ?? fontsDir();
  if (!lib) throw new Error("The font library was not found. Set LAYERSTAGE_FONTS_DIR to the folder with catalog.json.");
  const out = path.join(path.resolve(sceneDir), "fonts");
  await mkdir(out, { recursive: true });
  const result: KitFont[] = [];
  for (const query of files) {
    const base = path.basename(query.trim()).toLowerCase();
    const font = FONT_LIBRARY.find((f) => path.basename(f.file).toLowerCase() === base || f.id === base || f.id === base.replace(/\.ttf$/, ""));
    if (!font) throw new Error(`"${query}" is not in the font library. Files: ${FONT_LIBRARY.map((f) => path.basename(f.file)).join(", ")}`);
    const name = path.basename(font.file);
    await copyFile(path.join(lib, font.file), path.join(out, name));
    await copyFile(path.join(lib, font.license_file), path.join(out, `${path.basename(font.license_file, ".txt")}-${font.license === "OFL-1.1" ? "OFL" : "LICENSE"}.txt`));
    result.push({ family: font.family, url: `fonts/${name}`, weight: font.weight });
  }
  return result;
}
