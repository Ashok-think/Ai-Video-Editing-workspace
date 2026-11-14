/**
 * Project-level actions used by the title bar, the home screen, the menu and
 * keyboard shortcuts.
 */
import { evaluateComposition, findComposition, secondsToTicks, type Project } from "@layerstage/core";
import { paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "./assets.ts";
import { exitFullscreen } from "./fullscreen.ts";
import { useEditor } from "./store.ts";

/** A small PNG of what the editor shows, for the home screen's project card. */
function thumbnailOf(project: Project, compositionId: string, tick: number): string | undefined {
  const comp = findComposition(project, compositionId);
  if (!comp) return undefined;
  const k = 320 / Math.max(comp.stage.width, comp.stage.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(comp.stage.width * k));
  canvas.height = Math.max(1, Math.round(comp.stage.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const at = comp.kind === "video" ? (tick > 0 ? tick : Math.min(comp.duration - 1, secondsToTicks(1))) : 0;
  try {
    paintDisplayList(ctx as unknown as Ctx2D, evaluateComposition(project, compositionId, at), paintResources(project));
    return canvas.toDataURL("image/png");
  } catch {
    return undefined;
  }
}

export async function saveThumbnail() {
  const s = useEditor.getState();
  if (!s.backend || !s.project || s.screen !== "editor") return;
  const url = thumbnailOf(s.project, s.compositionId, s.tick);
  if (url) await s.backend.saveThumbnail(url).catch(() => undefined);
}

/** Leaves the editor for the home screen, keeping a fresh thumbnail of the project. */
export async function goHome() {
  await saveThumbnail();
  await exitFullscreen();
  useEditor.getState().goHome();
}

/** "New video" / "New poster" from anywhere: straight into the editor. */
export async function createAndOpen(kind: "video" | "image") {
  const s = useEditor.getState();
  if (!s.backend) return;
  await saveThumbnail();
  try {
    s.openProject(await s.backend.createProject({ kind, format: kind === "video" ? "9:16" : "4:5" }));
  } catch (error) {
    s.setNotice({ kind: "error", text: (error as Error).message });
  }
}

