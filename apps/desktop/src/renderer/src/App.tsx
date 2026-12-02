import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { findComposition, findNode, isVisualNode, secondsToTicks, ticksPerFrame, type Project } from "@layerstage/core";
import { deleteKeyframe, deleteNode, deleteNodes, duplicateNode, duplicateNodes, pasteNode, splitNode, trimToPlayhead } from "@layerstage/edits";
import type { MenuCommand } from "../../shared/api.ts";
import { prepareAssets } from "./assets.ts";
import { onMediaError } from "./media.ts";
import { AgentPanel } from "./components/AgentPanel.tsx";
import { Splitter } from "./components/common.tsx";
import { FullscreenHint } from "./components/FullscreenHint.tsx";
import { Home } from "./components/Home.tsx";
import { DirectorPanel } from "./components/DirectorPanel.tsx";
import { ProPanel, ScriptChoicePopup, usePro } from "./components/ProPanel.tsx";
import { ChoicePopup } from "./components/ChoicePopup.tsx";
import { Inspector } from "./components/Inspector.tsx";
import { LeftPanel, Rail } from "./components/LeftPanel.tsx";
import { SettingsDialog } from "./components/Settings.tsx";
import { BottomPanel } from "./components/Timeline.tsx";
import { TitleBar } from "./components/TitleBar.tsx";
import { StudioPreview } from "./components/StudioPreview.tsx";
import { Viewer } from "./components/Viewer.tsx";
import { createAndOpen, goHome, saveThumbnail } from "./actions.ts";
import { exitFullscreen, fullscreenMode, toggleFullscreen } from "./fullscreen.ts";
import { useSettings } from "./settings.ts";
import { watchUpdates } from "./updates.ts";
import { useComposition, useEditor } from "./store.ts";
import { useAgent } from "./agent-store.ts";

function isEditingText(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Times where clips start or end: where ↑ and ↓ jump to. */
function cutPoints(project: Project, compositionId: string): number[] {
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") return [];
  const set = new Set<number>([0, comp.duration - 1]);
  for (const n of comp.nodes) {
    const start = n.timing?.start ?? 0;
    set.add(start);
    set.add(Math.min(comp.duration - 1, start + (n.timing?.duration ?? comp.duration)));
  }
  return [...set].sort((a, b) => a - b);
}

function runMenuCommand(command: MenuCommand) {
  const s = useEditor.getState();
  const settings = useSettings.getState();
  switch (command) {
    case "home":
      return void goHome();
    case "new-video":
      return void createAndOpen("video");
    case "new-poster":
      return void createAndOpen("image");
    case "open":
      return void (async () => {
        // The thumbnail is of the project open now, so save it before another one opens.
        await saveThumbnail();
        const opened = await s.backend?.openOther?.();
        if (opened) s.openProject(opened);
      })();
    case "export":
      if (s.screen === "editor") document.querySelector<HTMLButtonElement>("[data-testid='export-menu']")?.click();
      return;
    case "undo":
      return void s.undo();
    case "redo":
      return void s.redo();
    case "settings":
      return settings.openSettings("appearance");
    case "connections":
      return settings.openSettings("connections");
    case "shortcuts":
      return settings.openSettings("shortcuts");
    case "fullscreen":
      return void toggleFullscreen("app");
    case "preview-fullscreen":
      if (s.screen === "editor") void toggleFullscreen("preview");
      return;
  }
}

/** Handles one key press in the editor. Returns true if it was a shortcut. */
function handleEditorKey(e: KeyboardEvent): boolean {
  const s = useEditor.getState();
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  const project = s.project;
  const current = project ? findComposition(project, s.compositionId) : undefined;
  const isVideo = current?.kind === "video";
  const selected = s.selectedNodeId && project ? findNode(project, s.selectedNodeId)?.node : undefined;
  const tpf = isVideo ? ticksPerFrame(current.fps) : 0;

  if (mod && key === "z") return void (e.shiftKey ? s.redo() : s.undo()), true;
  if (mod && key === "y") return void s.redo(), true;
  const many = project && s.selectedNodeIds.length > 1 ? s.selectedNodeIds : undefined;
  if (mod && key === "d" && many && project) {
    const r = duplicateNodes(project, many);
    if (r.ops.length) void s.edit(`Duplicate ${r.ids.length} layers`, r.ops).then((ok) => ok && (s.select(r.ids[0]), r.ids.slice(1).forEach((id) => s.select(id, true))));
    return true;
  }
  if (mod && key === "d" && selected && project) {
    const r = duplicateNode(project, selected.node_id);
    if (r) void s.edit("Duplicate layer", r.ops).then((ok) => ok && s.select(r.id));
    return true;
  }
  if (mod && key === "a" && !e.shiftKey && current) {
    const ids = current.nodes.filter((n) => !n.locked).map((n) => n.node_id);
    if (!ids.length) return true;
    s.select(ids[0]);
    for (const id of ids.slice(1)) s.select(id, true);
    return true;
  }
  if (mod && key === "b" && !e.shiftKey) return split(), true;
  if (mod && (e.key === "=" || e.key === "+")) return s.setZoom(s.pxPerSecond * 1.25), true;
  if (mod && e.key === "-") return s.setZoom(s.pxPerSecond / 1.25), true;
  if (mod) return false;

  if ((e.key === "Delete" || e.key === "Backspace") && s.selectedKeyframe && project) {
    const k = s.selectedKeyframe;
    const ops = deleteKeyframe(project, k.nodeId, k.at);
    s.setSelectedKeyframe(undefined);
    if (ops.length) void s.edit("Delete keyframe", ops);
    return true;
  }
  if (e.key === "Delete" || e.key === "Backspace") {
    if (many && project) void s.edit(`Delete ${many.length} layers`, deleteNodes(project, many));
    else if (selected && project) void s.edit("Delete layer", deleteNode(project, selected.node_id));
    return Boolean(selected);
  }
  if (e.key === " " && isVideo) return s.setPlaying(!s.playing), true;
  if (key === "l" && isVideo) return s.shuttle(1), true;
  if (key === "k" && isVideo) return s.setPlaying(false), true;
  if (key === "j" && isVideo) return s.shuttle(-1), true;
  if (key === "s" && !e.shiftKey) return split(), true;
  if ((key === "q" || key === "w") && selected && project && isVideo) {
    const ops = trimToPlayhead(project, selected.node_id, s.tick, key === "q" ? "left" : "right");
    if (ops) void s.edit(key === "q" ? "Delete left of playhead" : "Delete right of playhead", ops);
    else s.setNotice({ kind: "info", text: "Move the playhead inside the selected clip first." });
    return true;
  }
  if (key === "a" && !e.shiftKey) return s.setTool("select"), true;
  if (key === "b" && !e.shiftKey && isVideo) return s.setTool("blade"), true;
  if (key === "v" && selected) {
    void s.edit(selected.hidden ? `Show ${selected.name}` : `Hide ${selected.name}`, [selected.hidden ? { op: "update_node", node_id: selected.node_id, unset: ["hidden"] } : { op: "update_node", node_id: selected.node_id, set: { hidden: true } }]);
    return true;
  }
  if (key === "n") return s.setSnapping(!s.snapping), true;
  if (key === "z" && e.shiftKey) return void document.querySelector<HTMLButtonElement>("[data-testid='fit-timeline']")?.click(), true;
  if (e.key === "Home") return s.setTick(0), true;
  if (e.key === "End" && isVideo) return s.setTick(current.duration - 1), true;
  if (e.key === "Escape") {
    if (s.selectedKeyframe) s.setSelectedKeyframe(undefined);
    else if (s.tool === "blade") s.setTool("select");
    else s.select(undefined);
    return true;
  }
  if (e.key === "Enter" && selected?.type === "text") return s.setEditingText(selected.node_id), true;

  if (e.key.startsWith("Arrow")) {
    // Alt+arrows nudge the selected layer (plain arrows too in still images); otherwise ← → step frames and ↑ ↓ jump between cut points.
    const nudge = selected && isVisualNode(selected) && !selected.locked && (e.altKey || !isVideo);
    if (nudge) {
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      // Every selected layer moves together.
      const moving = (many ?? [selected.node_id]).map((id) => findNode(project!, id)?.node).filter((n): n is Extract<NonNullable<typeof n>, { transform: unknown }> => Boolean(n && isVisualNode(n) && !n.locked));
      void s.edit(moving.length > 1 ? `Nudge ${moving.length} layers` : `Nudge ${selected.name}`, moving.map((n) => ({ op: "update_node" as const, node_id: n.node_id, set: { transform: { x: n.transform.x + dx, y: n.transform.y + dy } } })));
      return true;
    }
    if (!isVideo || !project) return false;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") return s.setTick(s.tick + (e.key === "ArrowLeft" ? -tpf : tpf) * (e.shiftKey ? 10 : 1)), true;
    const points = cutPoints(project, s.compositionId);
    const target = e.key === "ArrowUp" ? [...points].reverse().find((t) => t < s.tick - tpf / 2) : points.find((t) => t > s.tick + tpf / 2);
    if (target !== undefined) s.setTick(target);
    return true;
  }
  return false;

  function split() {
    if (!selected || !project) return;
    const r = splitNode(project, selected.node_id, s.tick);
    if (r) void s.edit("Split at playhead", r.ops).then((ok) => ok && s.select(r.id));
    else s.setNotice({ kind: "info", text: "Move the playhead inside the selected clip to split it." });
  }
}

const CLIP_TEXT = (name: string) => `LayerStage layer: ${name}`;

const PANEL_MIN = { left: 170, inspector: 215, agent: 310 };
/** Width the preview keeps before the side panels start to shrink. */
const CENTER_MIN = 360;

/**
 * Side panel widths that fit the window. On small screens (for example a
 * 1024 px laptop) the panels shrink together down to a minimum, instead of
 * pushing the chat past the edge of the window.
 */
export function fitPanels(viewport: number, want: { rail: number; left: number; inspector: number; agent: number }) {
  const shown = (["left", "inspector", "agent"] as const).filter((k) => want[k] > 0);
  const room = viewport - want.rail - shown.length * 5 - CENTER_MIN;
  const total = shown.reduce((n, k) => n + want[k], 0);
  const out = { left: want.left, inspector: want.inspector, agent: want.agent };
  if (total <= room || total === 0) return out;
  const mins = shown.reduce((n, k) => n + Math.min(PANEL_MIN[k], want[k]), 0);
  const k = Math.max(0, (room - mins) / Math.max(1, total - mins));
  for (const key of shown) {
    const min = Math.min(PANEL_MIN[key], want[key]);
    out[key] = Math.round(min + (want[key] - min) * Math.min(1, k));
  }
  return out;
}

/**
 * While the agent (or a production) works on this project, editing is locked so the two cannot conflict.
 * The bar says so and offers Stop; it disappears when the work ends, fails or is cancelled.
 */
function AgentLockBar() {
  const lock = useEditor((s) => s.agentLock);
  const backend = useEditor((s) => s.backend);
  const running = usePro((s) => Boolean(s.state?.running));
  const review = usePro((s) => s.state?.review);
  if (!lock) return null;
  const stop = async () => {
    await useAgent.getState().cancel();
    if (running) await backend?.proCancel().catch(() => undefined);
    void usePro.getState().refresh();
  };
  return (
    <div className="agent-lock" role="status" data-testid="agent-lock">
      <Loader2 size={13} className="spin" />
      <span><strong>{running && review ? `Agent working · reviewing, pass ${review.pass} of ${review.max}` : lock.label}</strong> · the timeline unlocks when it finishes</span>
      <button className="btn small" data-testid="agent-lock-stop" onClick={() => void stop()}>Stop</button>
    </div>
  );
}
export function App() {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const screen = useEditor((s) => s.screen);
  const studio = useEditor((s) => s.workspace === "studio");
  const dir = useEditor((s) => s.dir);
  const notice = useEditor((s) => s.notice);
  const setNotice = useEditor((s) => s.setNotice);
  const layout = useEditor((s) => s.layout);
  const setLayout = useEditor((s) => s.setLayout);
  const comp = useComposition();
  const thumbTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const activityOpen = usePro((state) => state.open);
  const [activityWidth, setActivityWidth] = useState(345);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    if (!studio || !dir || screen !== "editor") return;
    const key = "layerstage.studio.playhead." + dir;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let playhead = { id: useEditor.getState().compositionId, tick: useEditor.getState().tick };
    const persist = () => localStorage.setItem(key, JSON.stringify(playhead));
    const unsubscribe = useEditor.subscribe((state, previous) => {
      if (state.dir !== dir || state.workspace !== "studio") return;
      playhead = { id: state.compositionId, tick: state.tick };
      if (state.playing || (state.tick === previous.tick && state.compositionId === previous.compositionId && state.playing === previous.playing)) return;
      clearTimeout(timer);
      timer = setTimeout(persist, 240);
    });
    window.addEventListener("pagehide", persist);
    return () => { unsubscribe(); clearTimeout(timer); window.removeEventListener("pagehide", persist); persist(); };
  }, [studio, dir, screen]);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Load fonts and images whenever the asset set changes, then repaint.
  useEffect(() => {
    if (!project || !backend) return;
    let cancelled = false;
    void prepareAssets(project, backend).then((failures) => {
      if (cancelled) return;
      useEditor.getState().bumpAssets();
      if (failures.length) setNotice({ kind: "error", text: `Could not load ${failures.join(", ")}` });
    });
    return () => {
      cancelled = true;
    };
  }, [project?.assets, backend, setNotice]);

  // A video the preview cannot show: say why instead of leaving an empty layer.
  useEffect(() => onMediaError((text) => setNotice({ kind: "error", text })), [setNotice]);

  // Keep the home screen thumbnail current, a moment after edits settle.
  useEffect(() => {
    if (screen !== "editor" || !project) return;
    clearTimeout(thumbTimer.current);
    thumbTimer.current = setTimeout(() => void saveThumbnail(), 2500);
    return () => clearTimeout(thumbTimer.current);
  }, [project?.revision, screen, comp?.composition_id]);

  // Changes written by other processes (for example an agent through MCP), and native menu commands.
  useEffect(() => {
    if (!backend) return;
    const offChange = backend.onExternalChange((p) => useEditor.getState().externalChange(p));
    const offProgress = backend.onExportProgress((p) => {
      const current = useEditor.getState().exporting;
      if (current) useEditor.getState().setExporting({ ...current, frame: p.frame, total: p.total });
    });
    const offMenu = backend.onMenuCommand(runMenuCommand);
    const offUpdates = watchUpdates(backend);
    return () => {
      offChange();
      offProgress();
      offMenu();
      offUpdates();
    };
  }, [backend]);

  // Info and "changed outside" notices fade out by themselves; errors stay until dismissed.
  useEffect(() => {
    if (!notice || notice.kind === "error") return;
    const timer = setTimeout(() => useEditor.getState().notice === notice && setNotice(undefined), 6000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  // Keyboard shortcuts (see shortcuts.ts for the list shown in Settings).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useSettings.getState().open) return; // a dialog is open: it handles its own keys
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      // Work everywhere, also while typing.
      if (e.key === "F11") return e.preventDefault(), void toggleFullscreen("app");
      if (mod && e.shiftKey && key === "f") return e.preventDefault(), void toggleFullscreen("preview");
      if (mod && !e.shiftKey && e.key === ",") return e.preventDefault(), useSettings.getState().openSettings("appearance");
      if (mod && e.key === "/") return e.preventDefault(), useSettings.getState().openSettings("shortcuts");
      if (mod && !e.shiftKey && key === "n") return e.preventDefault(), void createAndOpen("video");
      if (mod && e.shiftKey && key === "n") return e.preventDefault(), void createAndOpen("image");
      if (mod && !e.shiftKey && key === "o") return e.preventDefault(), runMenuCommand("open");
      if (mod && e.shiftKey && key === "h") return e.preventDefault(), void goHome();
      if (e.key === "Escape" && fullscreenMode()) return e.preventDefault(), void exitFullscreen();
      if (isEditingText(e.target)) return;
      const s = useEditor.getState();
      if (s.screen !== "editor") return;
      if (mod && key === "e") return e.preventDefault(), runMenuCommand("export");
      if (handleEditorKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Copy, cut and paste layers. These arrive as clipboard events, so they work from the keyboard and from Edit in the menu bar.
  useEffect(() => {
    const onCopy = (e: ClipboardEvent, cut: boolean) => {
      const s = useEditor.getState();
      if (isEditingText(e.target) || s.screen !== "editor" || !s.project || !s.selectedNodeId) return;
      const node = findNode(s.project, s.selectedNodeId)?.node;
      if (!node) return;
      e.preventDefault();
      s.setCopied(structuredClone(node));
      e.clipboardData?.setData("text/plain", CLIP_TEXT(node.name));
      if (cut) void s.edit(`Cut ${node.name}`, deleteNode(s.project, node.node_id));
    };
    const onPaste = (e: ClipboardEvent) => {
      const s = useEditor.getState();
      if (isEditingText(e.target) || s.screen !== "editor" || !s.project || !s.copied) return;
      const text = e.clipboardData?.getData("text/plain");
      // Something else was copied since (text from another app): leave the paste alone.
      if (text && text !== CLIP_TEXT(s.copied.name)) return;
      const target = findComposition(s.project, s.compositionId);
      if (!target) return;
      e.preventDefault();
      try {
        const r = pasteNode(s.project, target, s.copied, s.tick);
        void s.edit(`Paste ${s.copied.name}`, r.ops).then((ok) => ok && s.select(r.id));
      } catch (error) {
        s.setNotice({ kind: "error", text: (error as Error).message });
      }
    };
    const copy = (e: ClipboardEvent) => onCopy(e, false);
    const cut = (e: ClipboardEvent) => onCopy(e, true);
    document.addEventListener("copy", copy);
    document.addEventListener("cut", cut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", cut);
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  if (screen === "home") {
    return (
      <>
        <Home />
        <SettingsDialog />
        <FullscreenHint />
        <ChoicePopup />
      </>
    );
  }

  if (!project) {
    return (
      <div className="loading">
        <div className="loader-mark" />
        {notice ? <p className="warning">{notice.text}</p> : <p>Opening project…</p>}
      </div>
    );
  }

  // Stills: Canva-style side rail. Videos: CapCut-style tab strip inside the library, no rail.
  const video = comp?.kind === "video";
  const activity = activityOpen ? Math.min(activityWidth, Math.max(250, viewportWidth * .26)) : 0;
  const showInspector = layout.showInspector && !activityOpen && (!studio || !layout.showAgent || viewportWidth >= 1150);
  const showMedia = layout.showLeft && !(activityOpen && viewportWidth < 1120);
  const sides = fitPanels(viewportWidth - (activity ? activity + 5 : 0), {
    rail: video ? 0 : 52,
    left: showMedia ? layout.left : 0,
    inspector: showInspector ? layout.inspector : 0,
    agent: layout.showAgent ? layout.agent : 0,
  });
  const columns = [
    video ? null : "52px",
    showMedia ? `${sides.left}px` : null,
    showMedia ? "5px" : null,
    "minmax(0, 1fr)",
    showInspector ? "5px" : null,
    showInspector ? `${sides.inspector}px` : null,
    activity ? "5px" : null,
    activity ? `${activity}px` : null,
    layout.showAgent ? "5px" : null,
    layout.showAgent ? `${sides.agent}px` : null,
  ].filter(Boolean);

  return (
    <div className={`app${video ? " video-app" : ""}${studio ? " studio-app" : ""}`} style={{ gridTemplateRows: `40px minmax(0, 1fr) ${layout.timelineCollapsed ? "0px 0px" : `5px ${layout.timeline}px`}` }}>
      <TitleBar />
      <div className="workspace" style={{ gridTemplateColumns: columns.join(" ") }}>
        {!video && <Rail />}
        {showMedia && <LeftPanel />}
        {showMedia && <Splitter axis="x" onDrag={(d) => setLayout({ left: clamp(layout.left + d, 220, 520) })} />}
        <main className="center">
          {notice && (
            <div className={`notice notice-${notice.kind}`} data-testid="notice" role="status">
              <span>{notice.text}</span>
              {/Better results|FFmpeg not found/.test(notice.text) && (
                <button className="btn small" data-testid="notice-setup" onClick={() => useSettings.getState().openSettings("setup")}>
                  Open Better results
                </button>
              )}
              <button className="icon-button" aria-label="Dismiss" onClick={() => setNotice(undefined)}>
                <X size={13} />
              </button>
            </div>
          )}
          <AgentLockBar />
          {studio ? <StudioPreview key={dir} dir={dir} /> : <Viewer />}
        </main>
        {showInspector && <Splitter axis="x" onDrag={(d) => setLayout({ inspector: clamp(layout.inspector - d, 250, 480) })} />}
        {showInspector && <Inspector />}
        {activity > 0 && <Splitter axis="x" onDrag={(delta) => setActivityWidth((width) => clamp(width - delta, 260, 520))} />}
        <ProPanel />
        <ScriptChoicePopup />
        <ChoicePopup />
        {layout.showAgent && <Splitter axis="x" testId={studio ? "studio-chat-splitter" : undefined} onDrag={(d) => setLayout({ agent: clamp(layout.agent - d, 280, 560) })} />}
        {layout.showAgent && <AgentPanel />}
      </div>
      {!layout.timelineCollapsed && <Splitter axis="y" testId="timeline-splitter" onDrag={(d) => setLayout({ timeline: clamp(layout.timeline - d, 96, 560) })} onDoubleClick={() => setLayout({ timeline: studio ? 238 : 260 })} />}
      <section className="bottom" data-kind={comp?.kind} hidden={layout.timelineCollapsed}>
        <BottomPanel />
      </section>
      <SettingsDialog />
      <DirectorPanel />
      <FullscreenHint />
    </div>
  );
}
