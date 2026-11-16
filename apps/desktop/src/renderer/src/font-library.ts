/**
 * Previews of the bundled font library in the editor. The font files are
 * bundled with the editor (Vite emits them as assets), so the picker can show
 * every font in its own face before it is added to a project.
 */
import { FONT_LIBRARY, type LibraryFont } from "@layerstage/fonts";

const urls = import.meta.glob("../../../../../packages/fonts/files/*.ttf", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const byFile = new Map(Object.entries(urls).map(([k, v]) => [k.split("/").pop()!, v]));

/** URL of a library font file inside the editor bundle. */
export function libraryFontUrl(font: LibraryFont): string | undefined {
  return byFile.get(font.file.split("/").pop()!);
}

/** CSS family name used for a library font's preview. */
export const previewFamily = (font: LibraryFont) => `ls-lib-${font.id}`;

const loading = new Map<string, Promise<void>>();

/** Loads the preview face of each font once. */
export function loadPreviews(fonts: LibraryFont[] = FONT_LIBRARY): Promise<void> {
  return Promise.all(
    fonts.map((f) => {
      let job = loading.get(f.id);
      const url = libraryFontUrl(f);
      if (!job && url) {
        const face = new FontFace(previewFamily(f), `url("${url}")`);
        job = face.load().then(
          () => void document.fonts.add(face),
          () => undefined,
        );
        loading.set(f.id, job);
      }
      return job;
    }),
  ).then(() => undefined);
}

// ---------------------------------------------------------------- sound effects

const soundUrls = import.meta.glob("../../../../../packages/sfx/files/*.wav", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const soundByFile = new Map(Object.entries(soundUrls).map(([k, v]) => [k.split("/").pop()!, v]));

/** URL of a bundled sound effect inside the editor bundle, for previews and the browser build. */
export function librarySoundUrl(sound: { file: string }): string | undefined {
  return soundByFile.get(sound.file.split("/").pop()!);
}
