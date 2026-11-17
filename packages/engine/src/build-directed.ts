/**
 * Builds a directed video (a shot list, see @layerstage/edits direct.ts) into
 * a project: resolves fonts from the bundled library, adds only the sound
 * effects the video uses, fits text with the real fonts and applies the
 * result as one revision-checked patch. Shared by the MCP `video_build` tool
 * and the AI Director, so both make exactly the same layers.
 */
import type { FontRef, PatchOp, PatchResult, Project } from "@layerstage/core";
import { buildDirectedVideo, directedFonts, type DirectedVideoInput, type DirectedVideoResult } from "@layerstage/edits";
import { findLibraryFont } from "@layerstage/fonts";
import { fontsDir, importLibraryFont, importLibrarySound } from "./fonts.ts";
import { LocalRenderer } from "./renderer.ts";
import type { ProjectStore } from "./store.ts";

export interface BuildDirectedOptions {
  actor: string;
  /** Recorded as provenance.tool on every new node. */
  tool: string;
  message?: string;
  fontsDir?: string;
  sfxDir?: string;
  /** Replace this composition (same id) instead of adding a new one: a rebuild keeps node ids. */
  replace?: string;
  /** Put a new composition first, so the project opens on it. */
  first?: boolean;
}

/** A font named by an agent or a plan: a font token, a project font asset, its family, or a library font (added if needed). */
export async function resolveProjectFont(store: ProjectStore, font: string, actor: string, dir?: string): Promise<{ font: FontRef; added?: string }> {
  const project = store.project;
  if (project.tokens[font]?.type === "font") return { font: { token: font } };
  if (project.assets[font]?.kind === "font") return { font: { asset_id: font } };
  const byFamily = Object.entries(project.assets).find(([, a]) => a.kind === "font" && a.family?.toLowerCase() === font.toLowerCase());
  if (byFamily) return { font: { asset_id: byFamily[0] } };
  if (!findLibraryFont(font)) throw new Error(`Unknown font "${font}". Call fonts_list for the fonts you can use.`);
  const libDir = dir ?? fontsDir();
  const imported = await importLibraryFont(store, font, { actor, ...(libDir ? { dir: libDir } : {}) });
  if (imported.result && !imported.result.ok) throw new Error(imported.result.issues[0]?.message ?? "Could not add the font");
  return { font: { asset_id: imported.asset_id }, ...(imported.existing ? {} : { added: imported.font.name }) };
}

export async function buildDirectedInStore(store: ProjectStore, input: DirectedVideoInput, options: BuildDirectedOptions): Promise<{ result: PatchResult; built?: DirectedVideoResult; notes: string[] }> {
  await store.reload();
  const fonts: Record<string, FontRef> = {};
  const notes: string[] = [];
  for (const name of directedFonts(input)) {
    try {
      fonts[name] = (await resolveProjectFont(store, name, options.actor, options.fontsDir)).font;
    } catch (error) {
      notes.push(error instanceof Error ? error.message : String(error));
    }
  }
  await store.reload();
  // A project without any font gets a clean library font, so text can render.
  if (!Object.values(store.project.assets).some((a) => a.kind === "font") && !Object.keys(fonts).length) fonts["Montserrat ExtraBold"] = (await resolveProjectFont(store, "Montserrat ExtraBold", options.actor, options.fontsDir)).font;
  // A dry run finds which sounds the video uses, so only those are added to the project.
  const wanted = buildDirectedVideo(store.project, input, { fonts, sounds: {} }).sounds_wanted;
  const sounds: Record<string, string> = {};
  for (const id of wanted) {
    const r = await importLibrarySound(store, id, { actor: options.actor, ...(options.sfxDir ? { dir: options.sfxDir } : {}) });
    if (r.result && !r.result.ok) return { result: r.result, notes };
    sounds[id] = r.asset_id;
  }
  const renderer = new LocalRenderer(store.dir);
  let built: DirectedVideoResult | undefined;
  try {
    await renderer.prepare(await store.reload());
    const result = await store.update(
      (p: Project) => {
        const replacing = options.replace ? p.compositions.find((c) => c.composition_id === options.replace) : undefined;
        // Rebuilding: build against the project without the old composition, so ids come out the same.
        const base = replacing ? { ...p, compositions: p.compositions.filter((c) => c !== replacing) } : p;
        built = buildDirectedVideo(base, input, { fonts, sounds, measure: (line, font, size, spacing) => renderer.measureLine(p, font, line, size, spacing) });
        const provenance = { source: "agent" as const, actor: options.actor, tool: options.tool };
        const ops: PatchOp[] = built.ops;
        for (const op of ops) if (op.op === "add_composition") for (const n of op.composition.nodes) n.provenance = provenance;
        if (!replacing && options.first && ops[0]?.op === "add_composition") ops[0].index = 0;
        if (replacing) {
          const add = ops[0];
          if (add?.op === "add_composition") {
            add.composition.composition_id = replacing.composition_id;
            add.index = p.compositions.indexOf(replacing);
          }
          built.composition_id = replacing.composition_id;
          return [{ op: "remove_composition", composition_id: replacing.composition_id }, ...ops];
        }
        return ops;
      },
      { actor: options.actor, message: options.message ?? `Directed video "${input.name ?? "video"}"` },
    );
    return { result, ...(built ? { built } : {}), notes };
  } finally {
    renderer.dispose();
  }
}
