/**
 * Sound effects that ship with LayerStage. They are synthesised by
 * scripts/make-sfx.mjs (no recorded samples), and released as CC0, so they can
 * be used in any video. No I/O here: the editor and the engine share it.
 */
import catalog from "../catalog.json" with { type: "json" };

export interface LibrarySound {
  id: string;
  label: string;
  category: "transition" | "hit" | "build-up" | "ui";
  file: string;
  seconds: number;
  bytes: number;
}

export const SFX_LIBRARY: LibrarySound[] = catalog as LibrarySound[];

export const SFX_LICENSE = "CC0 1.0: made for LayerStage, free to use for anything";

/** Asset id a library sound gets inside a project. */
export const soundAssetId = (s: LibrarySound) => `sound-${s.id}`;

export function findSound(query: string): LibrarySound | undefined {
  const q = query.toLowerCase().replace(/^sound-/, "").replace(/[^a-z0-9-]+/g, "-");
  return SFX_LIBRARY.find((s) => s.id === q || s.label.toLowerCase().replace(/[^a-z0-9-]+/g, "-") === q);
}
