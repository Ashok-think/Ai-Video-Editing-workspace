/**
 * The person's sound preferences, kept in <userData>/sound-prefs.json:
 *   folders  sound and media folders agents may read and use first (their own sound effects library)
 *   avoid    sound categories never to use (whoosh by default: the person asked for none)
 *
 * They reach the agents' LayerStage MCP server through LAYERSTAGE_IMPORT_DIRS and LAYERSTAGE_AVOID_SOUNDS.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface SoundPrefs {
  folders: string[];
  avoid: string[];
}

export const DEFAULT_SOUND_PREFS: SoundPrefs = { folders: [], avoid: ["whoosh"] };

const file = (userData: string) => path.join(userData, "sound-prefs.json");

/** Reads the preferences; missing or broken files give the defaults. Folders that no longer exist are left out. */
export async function loadSoundPrefs(userData: string): Promise<SoundPrefs> {
  try {
    const raw = JSON.parse((await readFile(file(userData), "utf8")).replace(/^\uFEFF/, "")) as Partial<SoundPrefs>;
    const folders = (Array.isArray(raw.folders) ? raw.folders : []).filter((f): f is string => typeof f === "string" && path.isAbsolute(f) && existsSync(f));
    const avoid = Array.isArray(raw.avoid) ? raw.avoid.filter((a): a is string => typeof a === "string").map((a) => a.toLowerCase()) : DEFAULT_SOUND_PREFS.avoid;
    return { folders, avoid };
  } catch {
    return { ...DEFAULT_SOUND_PREFS };
  }
}

export async function saveSoundPrefs(userData: string, prefs: SoundPrefs): Promise<void> {
  await mkdir(userData, { recursive: true });
  await writeFile(file(userData), `${JSON.stringify({ folders: prefs.folders, avoid: prefs.avoid }, null, 2)}\n`);
}

/** Puts the preferences into the environment the agents' MCP servers start with. Keeps folders already set there. */
export function applySoundPrefs(prefs: SoundPrefs, env: NodeJS.ProcessEnv = process.env): void {
  const base = (env.LAYERSTAGE_IMPORT_DIRS_BASE ??= env.LAYERSTAGE_IMPORT_DIRS ?? "");
  const dirs = [...base.split(path.delimiter).filter(Boolean), ...prefs.folders];
  if (dirs.length) env.LAYERSTAGE_IMPORT_DIRS = [...new Set(dirs)].join(path.delimiter);
  else delete env.LAYERSTAGE_IMPORT_DIRS;
  env.LAYERSTAGE_AVOID_SOUNDS = prefs.avoid.join(",");
}
