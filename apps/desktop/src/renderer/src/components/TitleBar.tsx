import { useEffect, useState } from "react";
import { Download, FolderOpen, House, Maximize2, Minimize2, PanelBottom, PanelLeft, PanelRight, MessageSquare, Redo2, Settings, ShieldCheck, Undo2, ChevronDown, Image as ImageIcon, Film, Sparkles } from "lucide-react";
import { evaluateComposition } from "@layerstage/core";
import { CREDIT_LABEL, CREDIT_LABEL_AI, paintCreditLabel, paintDisplayList, type Ctx2D } from "@layerstage/render";
import { goHome } from "../actions.ts";
import { paintResources } from "../assets.ts";
import { toggleFullscreen, useFullscreen } from "../fullscreen.ts";
import { useSettings, type LabelMode } from "../settings.ts";
import { MOD } from "../shortcuts.ts";
import { useComposition, useEditor } from "../store.ts";
import type { CreditsSummary, ExportFormat } from "../../../shared/api.ts";
import { AppMark, IconButton, MenuButton } from "./common.tsx";
import { UpdateChip } from "./UpdateNotice.tsx";
import { useDirectorUi } from "./DirectorPanel.tsx";
import { StylePresets } from "./StylePresets.tsx";
import { usePro } from "./ProPanel.tsx";

/** In the export menu: what the file will say about AI involvement, and the visible label choice. */
function ExportCredits({ compositionId }: { compositionId: string }) {
  const backend = useEditor((s) => s.backend);
  const revision = useEditor((s) => s.project?.revision);
  const label = useSettings((s) => s.label);
  const setLabel = useSettings((s) => s.setLabel);
  const [credits, setCredits] = useState<CreditsSummary>();
  useEffect(() => {
    void backend?.credits(compositionId).then(setCredits, () => setCredits(undefined));
  }, [backend, compositionId, revision]);
  const labels: { id: LabelMode; text: string }[] = [
    { id: "ai", text: "Label if AI helped" },
    { id: "always", text: "Always label" },
    { id: "never", text: "No label" },
  ];
  return (
    <div className="export-credits" data-testid="export-credits">
      <div className="credit-line">
        <ShieldCheck size={13} />
        <span>{credits ? credits.text : "Checking who made this…"}</span>
      </div>
      <div className="segmented small" role="radiogroup" aria-label="Visible label">
        {labels.map((l) => (
          <button key={l.id} role="radio" aria-checked={label === l.id} data-testid={`export-label-${l.id}`} className={label === l.id ? "on" : ""} onClick={() => setLabel(l.id)}>
            {l.text}
          </button>
        ))}
      </div>
    </div>
  );
}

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
  const studio = useEditor((s) => s.workspace === "studio");
  const setLayout = useEditor((s) => s.setLayout);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [focus, setFocus] = useState<"split" | "chat" | "canvas">("split");
  const [split, setSplit] = useState(layout);
  const changeFocus = (mode: typeof focus) => {
    if (mode === "split") setLayout(split);
    else { if (focus === "split") setSplit(layout); setLayout({showLeft:false, showInspector:false, showAgent:mode === "chat", ...(mode === "chat" ? {agent:Math.min(720,Math.round(window.innerWidth*.48))} : {})}); }
    setFocus(mode);
  };
  const openSettings = useSettings((s) => s.openSettings);
  const fullscreen = useFullscreen();

  if (!project || !backend || !comp) return <header className="titlebar" />;

  /** PNG rendered in the page with the shared painter (used by the browser build). */
  const renderPng = async (label?: string): Promise<Blob> => {
    const canvas = document.createElement("canvas");
    canvas.width = comp.stage.width;
    canvas.height = comp.stage.height;
    const list = evaluateComposition(project, comp.composition_id, comp.kind === "video" ? tick : 0);
    const resources = paintResources(project);
    const ctx = canvas.getContext("2d") as unknown as Ctx2D;
    paintDisplayList(ctx, list, resources);
    const body = project.tokens["font.body"];
    if (label && body?.type === "font") paintCreditLabel(ctx, canvas.width, canvas.height, label, resources.fontFamily!(body.asset_id));
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
  };

  const runExport = async (format: ExportFormat) => {
    setExporting({ composition_id: comp.composition_id, format });
    const label = useSettings.getState().label;
    // The browser build renders PNGs in the page, so it paints the same label itself.
    const credits = format === "png" && backend.kind === "web" ? await backend.credits(comp.composition_id) : undefined;
    const labelText = credits && (label === "always" ? (credits.ai_involved ? CREDIT_LABEL_AI : CREDIT_LABEL) : label === "ai" && credits.ai_involved ? CREDIT_LABEL_AI : undefined);
    const outcome = await backend.exportComposition({ composition_id: comp.composition_id, format, label, ...(format === "png" && comp.kind === "video" ? { tick } : {}) }, () => renderPng(labelText));
    setExporting(undefined);
    setNotice(
      outcome.ok
        ? { kind: "info", text: `Exported ${outcome.output}${outcome.frames > 1 ? ` (${outcome.frames} frames in ${outcome.seconds}s${outcome.encoder ? `, ${outcome.encoder}` : ""})` : ""}.${outcome.credits ? ` ${outcome.credits}` : ""}${outcome.licensing_note ? ` ${outcome.licensing_note}` : ""}` }
        : { kind: "error", text: outcome.error },
    );
    if (outcome.ok && backend.revealInFolder && backend.kind === "desktop") void backend.revealInFolder(outcome.output);
  };

  const progress = exporting?.total ? Math.round(((exporting.frame ?? 0) / exporting.total) * 100) : undefined;
  const isVideo = comp.kind === "video";

  return (
    <><header className="titlebar">
      <div className="tb-left">
        <AppMark />
        <span className="app-name">LayerStage</span>
        <span className="tb-sep" />
        <IconButton icon={<House size={15} />} label="Home: all projects, new video, new poster" shortcut={`${MOD}+Shift+H`} testId="go-home" onClick={() => void goHome()} />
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
        <UpdateChip />
        <select aria-label="Workspace focus" value={focus} onChange={(e) => changeFocus(e.target.value as typeof focus)}>
          <option value="split">Split view</option><option value="chat">Focus chat</option><option value="canvas">Focus canvas</option>
        </select>
        <IconButton icon={<PanelLeft size={15} />} label="Toggle media panel" active={layout.showLeft} onClick={() => setLayout({ showLeft: !layout.showLeft })} />
        <IconButton icon={<PanelRight size={15} />} label="Toggle inspector" active={layout.showInspector} onClick={() => setLayout({ showInspector: !layout.showInspector, ...(!studio && window.innerWidth < 1400 && !layout.showInspector ? { showAgent:false } : {}) })} />
        <IconButton icon={<MessageSquare size={15} />} label="Toggle agent chat" testId="toggle-agent" active={layout.showAgent} onClick={() => setLayout({ showAgent: !layout.showAgent, ...(!studio && window.innerWidth < 1400 && !layout.showAgent ? { showInspector:false } : {}) })} />
        <DirectorButton />
        <ProButton />
        <IconButton icon={<Sparkles size={15} />} label="Style library" onClick={() => setStylesOpen(true)} />
        {isVideo && <IconButton icon={<PanelBottom size={15} />} label="Timeline" active={!layout.timelineCollapsed} onClick={() => setLayout(studio ? { timelineCollapsed: !layout.timelineCollapsed } : { timeline: layout.timeline < 120 ? 260 : 96 })} />}
        <span className="tb-sep" />
        <IconButton icon={fullscreen === "app" ? <Minimize2 size={15} /> : <Maximize2 size={15} />} label={fullscreen === "app" ? "Exit full screen (Esc)" : "Full screen"} shortcut="F11" testId="app-fullscreen" active={fullscreen === "app"} onClick={() => void toggleFullscreen("app")} />
        <IconButton icon={<Settings size={15} />} label="Settings, themes and connections" shortcut={`${MOD}+,`} testId="open-settings" onClick={() => openSettings("appearance")} />
        <span className="tb-sep" />
        {exporting && backend.kind === "desktop" && (
          <button className="btn small ghost" data-testid="export-cancel" title="Stop the export" onClick={() => void backend.exportCancel()}>
            Cancel export
          </button>
        )}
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
              <ExportCredits compositionId={comp.composition_id} />
              <div className="menu-foot">Rendered on this computer. Nothing is uploaded.</div>
            </>
          )}
        </MenuButton>
      </div>
    </header>{stylesOpen && <StylePresets onClose={() => setStylesOpen(false)} />}</>
  );
}


/** Opens the Pro production panel, shown once the project has a Pro job. */
function ProButton() {
  const state = usePro((s) => s.state);
  const show = usePro((s) => s.show);
  const job = state?.job;
  return <IconButton icon={<Film size={15} />} label={job ? `Production activity: ${job.status}` : "Production activity"} testId="open-pro" active={job?.status === "running"} onClick={show} />;
}

/** Opens the AI Director view, shown only for projects made with Create with AI. */
function DirectorButton() {
  const backend = useEditor((s) => s.backend);
  const dir = useEditor((s) => s.dir);
  const show = useDirectorUi((s) => s.show);
  const [creative, setCreative] = useState(false);
  useEffect(() => {
    let live = true;
    void backend?.creativeState().then((c) => live && setCreative(Boolean(c)), () => live && setCreative(false));
    return () => void (live = false);
  }, [backend, dir]);
  return creative ? <IconButton icon={<Sparkles size={15} />} label="AI Director: progress, analysed shots, storyboard and quality check" testId="open-director" onClick={() => show("progress")} /> : null;
}
