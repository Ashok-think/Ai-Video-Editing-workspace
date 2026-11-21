import { randomUUID } from "node:crypto";
import { copyFile, lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from "@layerstage/engine";

const pattern = /^([\da-f-]{36})--(.+)$/i;

export async function styleReferences(root: string) {
  const items = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return items.flatMap((item) => {
    const match = item.isFile() ? item.name.match(pattern) : undefined;
    return match ? [{ id: match[1]!, name: match[2]! }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function addStyleReferences(root: string, paths: string[]) {
  await mkdir(root, { recursive: true });
  for (const file of paths.slice(0, 8)) {
    const info = await lstat(file);
    if (!info.isFile() || ![...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS].some((ext) => ext === path.extname(file).toLowerCase())) {
      throw new Error("Choose a local image or video for the style reference.");
    }
    const original = path.basename(file);
    const ext = path.extname(original);
    const name = path.basename(original, ext).slice(0, 100) + ext.toLowerCase();
    const id = randomUUID();
    const staged = path.join(root, id + ".importing");
    try {
      await copyFile(file, staged);
      await rename(staged, path.join(root, id + "--" + name));
    } finally {
      await rm(staged, { force: true });
    }
  }
  return styleReferences(root);
}

export async function styleReferencePaths(root: string, ids: unknown) {
  if (ids === undefined) return [];
  if (!Array.isArray(ids) || ids.length > 8 || ids.some((id) => typeof id !== "string")) throw new Error("Invalid style references.");
  return (await styleReferences(root)).filter((item) => ids.includes(item.id)).map((item) => path.join(root, item.id + "--" + item.name));
}
