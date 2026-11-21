import { copyFile, mkdir, mkdtemp, readdir, rename, rm, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { AUDIO_EXTENSIONS, resolveInside } from "@layerstage/engine";
import type { SavedSound } from "../shared/api.ts";

const contentId = /^[a-f0-9]{64}$/;

function classify(name: string): SavedSound["purpose"] {
  const text = name.toLowerCase();
  if (/voice|narration|dialog/.test(text)) return "voice";
  if (/music|score|song|music-bed/.test(text)) return "music";
  if (/ambi(en|ent)|room[- _]?tone/.test(text)) return "ambient";
  if (/whoosh|swoosh|sweep/.test(text)) return "whoosh";
  if (/impact|hit|boom/.test(text)) return "impact";
  if (/rise|riser/.test(text)) return "riser";
  return "sfx";
}

async function listFiles(root: string) {
  return readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
}

export async function savedSounds(root: string): Promise<SavedSound[]> {
  const entries = await listFiles(root);
  const sounds = await Promise.all(entries.filter((entry) => entry.isDirectory() && contentId.test(entry.name)).map(async (entry) => {
    const name = (await listFiles(path.join(root, entry.name))).find((file) => file.isFile() && AUDIO_EXTENSIONS.includes(path.extname(file.name).toLowerCase()))?.name;
    return name ? { id: entry.name, name, purpose: classify(name) } : undefined;
  }));
  return sounds.filter((sound): sound is SavedSound => Boolean(sound)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function retainSoundPack(root: string, paths: string[]) {
  await mkdir(root, { recursive: true });
  for (const file of paths) {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const folder = path.join(root, hash.digest("hex"));
    if ((await listFiles(folder)).some((item) => item.isFile())) continue;
    const staging = await mkdtemp(path.join(root, ".import-"));
    try {
      await copyFile(file, path.join(staging, path.basename(file)));
      await rename(staging, folder).catch(async (error: NodeJS.ErrnoException) => {
        if (!(await listFiles(folder)).some((item) => item.isFile())) throw error;
      });
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
}

export async function savedSoundPath(root: string, id: string) {
  if (typeof id !== "string" || !contentId.test(id)) return undefined;
  const folder = await resolveInside(root, id);
  const item = (await listFiles(folder)).find((entry) => entry.isFile() && AUDIO_EXTENSIONS.includes(path.extname(entry.name).toLowerCase()));
  if (!item) return undefined;
  const file = await resolveInside(folder, item.name);
  return (await stat(file)).isFile() ? file : undefined;
}
