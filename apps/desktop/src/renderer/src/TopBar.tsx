import { evaluateComposition } from "@layerstage/core";
import { paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "./assets.ts";
import { useComposition, useEditor } from "./store.ts";
import type { ExportFormat } from "../../shared/api.ts";

export function TopBar() {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const comp = useComposition();
  const tick = useEditor((s) => s.tick);
  const undoStack = useEditor((s) => s.undoStack);
  const redoStack = useEditor((s) => s.redoStack);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const busy = useEditor((s) => s.busy);
  const exporting = useEditor((s) => s.exporting);
  const setExporting = useEditor((s) => s.setExporting);
  const setNotice = useEditor((s) => s.setNotice);
  const setProject = useEditor((s) => s.setProject);

  if (!project || !backend || !comp) return <header className="topbar" />;

  /** PNG rendered in the page with the shared painter (used by the browser build). */
  const renderPng = async (): Promise<Blob> => {
    const canvas = document.createElement("canvas");
    canvas.width = comp.stage.width;
    canvas.height = comp.stage.height;
    const list = evaluateComposition(project, comp.composition_id, comp.kind === "video" ? tick : 0);
    paintDisplayList(canvas.getContext("2d") as unknown as Ctx2D, list, paintResources(project));
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
  };

  const runExport = async (format: ExportFormat) => {
    setExporting({ composition_id: comp.composition_id, format });
    const outcome = await backend.exportComposition(
      { composition_id: comp.composition_id, format, ...(format === "png" && comp.kind === "video" ? { tick } : {}) },
      renderPng,
    );
    setExporting(undefined);
    setNotice(
      outcome.ok
        ? { kind: "info", text: `Exported ${outcome.output}${outcome.frames > 1 ? ` (${outcome.frames} frames in ${outcome.seconds}s${outcome.encoder ? `, ${outcome.encoder}` : ""})` : ""}.${outcome.licensing_note ? ` ${outcome.licensing_note}` : ""}` }
        : { kind: "error", text: outcome.error },
    );
    if (outcome.ok && backend.revealInFolder && backend.kind === "desktop") void backend.revealInFolder(outcome.output);
  };

  const exportLabel = (format: ExportFormat) =>
    exporting?.format === format ? (exporting.total ? `${Math.round(((exporting.frame ?? 0) / exporting.total) * 100)}%` : "…") : format.toUpperCase();

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo-dot" />
        <span className="app-name">LayerStage</span>
        <span className="muted">preview</span>
      </div>
      <div className="project-title">
        <strong data-testid="project-name">{project.name}</strong>
        <span className="revision" data-testid="revision" title="Every edit is saved immediately as a new revision">
          saved · r{project.revision}
        </span>
        {backend.kind === "web" && <span className="badge level-flattened">browser preview: changes are not saved to disk</span>}
      </div>
      <div className="actions">
        {backend.openOther && (
          <button
            onClick={async () => {
              const opened = await backend.openOther!();
              if (opened) setProject(opened.project, opened.dir);
            }}
          >
            Open…
          </button>
        )}
        <button data-testid="undo" disabled={!undoStack.length || busy} onClick={() => void undo()} title={undoStack.at(-1) ? `Undo ${undoStack.at(-1)!.label}` : "Nothing to undo"}>
          Undo
        </button>
        <button data-testid="redo" disabled={!redoStack.length || busy} onClick={() => void redo()} title={redoStack.at(-1) ? `Redo ${redoStack.at(-1)!.label}` : "Nothing to redo"}>
          Redo
        </button>
        <span className="sep" />
        <button className="primary" data-testid="export-png" disabled={Boolean(exporting)} onClick={() => void runExport("png")}>
          Export {exportLabel("png")}
        </button>
        {comp.kind === "video" && (
          <>
            <button className="primary" data-testid="export-mp4" disabled={Boolean(exporting) || backend.kind === "web"} title={backend.kind === "web" ? "Video export runs in the desktop app" : "H.264 MP4, encoded locally"} onClick={() => void runExport("mp4")}>
              {exportLabel("mp4")}
            </button>
            <button disabled={Boolean(exporting) || backend.kind === "web"} title="VP9 WebM, encoded locally" onClick={() => void runExport("webm")}>
              {exportLabel("webm")}
            </button>
          </>
        )}
      </div>
    </header>
  );
}
