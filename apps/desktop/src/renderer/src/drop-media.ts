import { addAudio, addImage, addVideo } from "@layerstage/edits";
import { useEditor } from "./store.ts";

/** Import into this project, then place each imported asset through the normal undoable edit. */
export async function dropMediaFiles(files: File[], position?: {x:number;y:number}) {
  const before = useEditor.getState();
  const id = before.compositionId;
  if (!before.backend || !id) return;
  try {
    const result = await before.backend.importAssets(files);
    if (useEditor.getState().dir !== before.dir) return;
    if (result.project) useEditor.getState().externalChange(result.project);
    for (const assetId of result.imported) {
      const current = useEditor.getState();
      if (current.dir !== before.dir || current.compositionId !== id) return;
      const project = current.project;
      const comp = project?.compositions.find((item) => item.composition_id === id);
      const asset = project?.assets[assetId];
      if (!project || !comp || !asset || asset.kind === "font") continue;
      const built = asset.kind === "image" ? addImage(project,comp,assetId,before.tick,position) : asset.kind === "video" ? addVideo(project,comp,assetId,before.tick) : addAudio(project,comp,assetId,before.tick);
      if (await current.edit("Place dropped media",built.ops)) current.select(built.id);
    }
    if (result.errors.length) before.setNotice({kind:"error",text:result.errors.join(", ")});
  } catch (error) { before.setNotice({kind:"error",text:(error as Error).message}); }
}
