import { preferredRatio } from "./studio-target.ts";
/**
 * Project-level actions used by the title bar, the home screen, the menu and
 * keyboard shortcuts.
 */
import { evaluateComposition, findComposition, secondsToTicks, type Project } from "@layerstage/core";
import { paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "./assets.ts";
import { STYLES, buildStoryboard, type StyleId } from "@layerstage/edits";
import { exitFullscreen } from "./fullscreen.ts";
import { useEditor } from "./store.ts";

/**
 * The moment of a video with the most layers on screen, fully shown. A
 * thumbnail of the first frame is often empty, because layers animate in.
 */
function busiestFrame(project: Project, compositionId: string, duration: number): number {
  let best = Math.min(duration - 1, secondsToTicks(1));
  let bestScore = -1;
  for (let i = 1; i <= 16; i++) {
    const t = Math.min(duration - 1, Math.round((duration * i) / 17));
    try {
      const items = evaluateComposition(project, compositionId, t).items;
      const score = items.reduce((n, it) => n + it.opacity * (it.type === "text" ? 2 : 1), 0);
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    } catch {
      // A frame that cannot be evaluated (missing media) is skipped.
    }
  }
  return best;
}

/** A small PNG of the composition open in the editor, for the home screen's project card. */
export function thumbnailOf(project: Project, compositionId: string, tick: number): string | undefined {
  const comp = findComposition(project, compositionId);
  if (!comp) return undefined;
  const k = 320 / Math.max(comp.stage.width, comp.stage.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(comp.stage.width * k));
  canvas.height = Math.max(1, Math.round(comp.stage.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const at = comp.kind === "video" ? busiestFrame(project, compositionId, comp.duration) : 0;
  void tick;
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
    s.openProject(await s.backend.createProject({ kind, format: preferredRatio(kind) }));
  } catch (error) {
    s.setNotice({ kind: "error", text: (error as Error).message });
  }
}


/** Sample copy for each template, replaced by the person (or an agent) after it opens. */
export const TEMPLATE_COPY: Record<StyleId, { title: string; points: string[]; cta: string }> = {
  bold: { title: "3 habits that changed my mornings", points: ["Same wake-up time, every day", "No phone for 30 minutes", "Walk before coffee"], cta: "Follow for more" },
  highlight: { title: "Stop making these 3 ad mistakes", points: ["No hook in the first second", "Text too small to read", "No clear next step"], cta: "Save this" },
  neon: { title: "Top 3 games this month", points: ["A cosy farming sim", "A fast co-op shooter", "A puzzle you cannot put down"], cta: "Which one first?" },
  explainer: { title: "How rockets land themselves", points: ["Engines restart on the way down", "Grid fins steer the fall", "Legs open seconds before touchdown"], cta: "Learn more" },
  minimal: { title: "A slower morning", points: ["Open the window", "Make the bed", "Write one line"], cta: "Try it tomorrow" },
  retro: { title: "Summer sale is back", points: ["Up to 50% off", "Free shipping", "Ends Sunday"], cta: "Shop now" },
  news: { title: "Today in tech", points: ["A new phone was announced", "Chip prices are falling", "A big app update ships"], cta: "Follow for daily news" },
};

/** Home → template: a new 9:16 project with a finished, editable video in that style. */
export async function createFromTemplate(style: StyleId) {
  const s = useEditor.getState();
  if (!s.backend) return;
  try {
    const opened = await s.backend.createProject({ kind: "video", format: "9:16", name: STYLES.find((x) => x.id === style)?.name ?? "Template" });
    s.openProject(opened);
    const empty = opened.project.compositions[0]!;
    const built = buildStoryboard(opened.project, { ...TEMPLATE_COPY[style], style, format: "9:16", seconds: 9, name: "Video" });
    await useEditor.getState().edit("Start from template", [...built.ops, { op: "remove_composition", composition_id: empty.composition_id }]);
    useEditor.getState().selectComposition(built.composition_id);
  } catch (error) {
    s.setNotice({ kind: "error", text: (error as Error).message });
  }
}
