import { Download, FolderOpen, PanelBottom, PanelLeft, PanelRight, MessageSquare, Redo2, Undo2, ChevronDown, Image as ImageIcon, Film } from "lucide-react";
import { evaluateComposition } from "@layerstage/core";
import { paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "../assets.ts";
import { useComposition, useEditor } from "../store.ts";
import type { ExportFormat } from "../../../shared/api.ts";
import { IconButton, MenuButton } from "./common.tsx";

export function TitleBar() {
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
  const layout = useEditor((s) => s.layout);
  const setLayout = useEditor((s) => s.setLayout);

  if (!project || !backend || !comp) return <header className="titlebar" />;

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
    const outcome = await backend.exportComposition({ composition_id: comp.composition_id, format, ...(format === "png" && comp.kind === "video" ? { tick } : {}) }, renderPng);
    setExporting(undefined);
    setNotice(
      outcome.ok
        ? { kind: "info", text: `Exported ${outcome.output}${outcome.frames > 1 ? ` (${outcome.frames} frames in ${outcome.seconds}s${outcome.encoder ? `, ${outcome.encoder}` : ""})` : ""}.${outcome.licensing_note ? ` ${outcome.licensing_note}` : ""}` }
        : { kind: "error", text: outcome.error },
    );
    if (outcome.ok && backend.revealInFolder && backend.kind === "desktop") void backend.revealInFolder(outcome.output);
  };

  const progress = exporting?.total ? Math.round(((exporting.frame ?? 0) / exporting.total) * 100) : undefined;
  const isVideo = comp.kind === "video";

  return (
    <header className="titlebar">
      <div className="tb-left">
        <span className="app-mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M12 3 21 7.5 12 12 3 7.5Z" fill="#ffffff" opacity=".95" />
            <path d="M12 8.2 21 12.7 12 17.2 3 12.7Z" fill="var(--accent-2)" opacity=".85" />
            <path d="M12 13.4 21 17.9 12 22.4 3 17.9Z" fill="var(--accent)" />
          </svg>
        </span>
        <span className="app-name">LayerStage</span>
        <span className="tb-sep" />
        {backend.openOther && (
          <IconButton
            icon={<FolderOpen size={15} />}
            label="Open project folder"
            onClick={async () => {
              const opened = await backend.openOther!();
              if (opened) setProject(opened.project, opened.dir);
            }}
          />
        )}
        <IconButton icon={<Undo2 size={15} />} label={undoStack.at(-1) ? `Undo ${undoStack.at(-1)!.label}` : "Undo"} shortcut="Ctrl+Z" testId="undo" disabled={!undoStack.length || busy} onClick={() => void undo()} />
        <IconButton icon={<Redo2 size={15} />} label={redoStack.at(-1) ? `Redo ${redoStack.at(-1)!.label}` : "Redo"} shortcut="Ctrl+Shift+Z" testId="redo" disabled={!redoStack.length || busy} onClick={() => void redo()} />
      </div>

      <div className="tb-center">
        <strong data-testid="project-name">{project.name}</strong>
        <span className="tb-dot">·</span>
        <span className="muted">{comp.name}</span>
        <span className="revision" data-testid="revision" title="Every edit is saved immediately as a new revision">
          saved · r{project.revision}
        </span>
        {backend.kind === "web" && <span className="pill warn">Browser preview · not saved to disk</span>}
      </div>

      <div className="tb-right">
        <IconButton icon={<PanelLeft size={15} />} label="Toggle media panel" active={layout.showLeft} onClick={() => setLayout({ showLeft: !layout.showLeft })} />
        <IconButton icon={<PanelRight size={15} />} label="Toggle inspector" active={layout.showInspector} onClick={() => setLayout({ showInspector: !layout.showInspector })} />
        <IconButton icon={<MessageSquare size={15} />} label="Toggle agent chat" testId="toggle-agent" active={layout.showAgent} onClick={() => setLayout({ showAgent: !layout.showAgent })} />
        {isVideo && <IconButton icon={<PanelBottom size={15} />} label="Timeline" active onClick={() => setLayout({ timeline: layout.timeline < 120 ? 260 : 96 })} />}
        <span className="tb-sep" />
        <MenuButton
          align="right"
          className="primary export-btn"
          testId="export-menu"
          label={
            <>
              <Download size={14} />
              {exporting ? (progress !== undefined ? `Exporting ${progress}%` : "Exporting…") : "Export"}
              <ChevronDown size={13} />
            </>
          }
        >
          {(close) => (
            <>
              <div className="menu-title">Export “{comp.name}”</div>
              <button
                className="menu-item"
                data-testid="export-png"
                disabled={Boolean(exporting)}
                onClick={() => {
                  close();
                  void runExport("png");
                }}
              >
                <ImageIcon size={14} /> PNG image{isVideo ? " (current frame)" : ""}
                <span className="menu-hint">
                  {comp.stage.width}×{comp.stage.height}
                </span>
              </button>
              {isVideo && (
                <>
                  <button
                    className="menu-item"
                    data-testid="export-mp4"
                    disabled={Boolean(exporting) || backend.kind === "web"}
                    onClick={() => {
                      close();
                      void runExport("mp4");
                    }}
                  >
                    <Film size={14} /> MP4 video · H.264
                    <span className="menu-hint">{backend.kind === "web" ? "desktop app" : "local"}</span>
                  </button>
                  <button
                    className="menu-item"
                    data-testid="export-webm"
                    disabled={Boolean(exporting) || backend.kind === "web"}
                    onClick={() => {
                      close();
                      void runExport("webm");
                    }}
                  >
                    <Film size={14} /> WebM video · VP9
                    <span className="menu-hint">{backend.kind === "web" ? "desktop app" : "local"}</span>
                  </button>
                </>
              )}
              <div className="menu-foot">Rendered on this computer. Nothing is uploaded.</div>
            </>
          )}
        </MenuButton>
      </div>
    </header>
  );
}
