import { useEffect } from "react";
import { X } from "lucide-react";
import { findNode, isVisualNode } from "@layerstage/core";
import { prepareAssets } from "./assets.ts";
import { AgentPanel } from "./components/AgentPanel.tsx";
import { Splitter } from "./components/common.tsx";
import { Inspector } from "./components/Inspector.tsx";
import { LeftPanel, Rail } from "./components/LeftPanel.tsx";
import { BottomPanel } from "./components/Timeline.tsx";
import { TitleBar } from "./components/TitleBar.tsx";
import { Viewer } from "./components/Viewer.tsx";
import { deleteNode, duplicateNode, splitNode } from "@layerstage/edits";
import { useComposition, useEditor } from "./store.ts";

function isEditingText(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function App() {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const notice = useEditor((s) => s.notice);
  const setNotice = useEditor((s) => s.setNotice);
  const layout = useEditor((s) => s.layout);
  const setLayout = useEditor((s) => s.setLayout);
  const comp = useComposition();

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

  // Changes written by other processes (for example an agent through MCP).
  useEffect(() => {
    if (!backend) return;
    const offChange = backend.onExternalChange((p) => useEditor.getState().externalChange(p));
    const offProgress = backend.onExportProgress((p) => {
      const current = useEditor.getState().exporting;
      if (current) useEditor.getState().setExporting({ ...current, frame: p.frame, total: p.total });
    });
    return () => {
      offChange();
      offProgress();
    };
  }, [backend]);

  // Info and "changed outside" notices fade out by themselves; errors stay until dismissed.
  useEffect(() => {
    if (!notice || notice.kind === "error") return;
    const timer = setTimeout(() => useEditor.getState().notice === notice && setNotice(undefined), 6000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditingText(e.target)) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const current = s.project && s.project.compositions.find((c) => c.composition_id === s.compositionId);
      if (mod && key === "z") {
        e.preventDefault();
        void (e.shiftKey ? s.redo() : s.undo());
      } else if (mod && key === "y") {
        e.preventDefault();
        void s.redo();
      } else if (mod && key === "d" && s.selectedNodeId && s.project) {
        e.preventDefault();
        const r = duplicateNode(s.project, s.selectedNodeId);
        if (r) void s.edit("Duplicate layer", r.ops).then((ok) => ok && s.select(r.id));
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selectedNodeId && s.project) {
        e.preventDefault();
        void s.edit("Delete layer", deleteNode(s.project, s.selectedNodeId));
      } else if (key === "s" && !mod && s.selectedNodeId && s.project) {
        const r = splitNode(s.project, s.selectedNodeId, s.tick);
        if (r) void s.edit("Split at playhead", r.ops).then((ok) => ok && s.select(r.id));
      } else if (key === "n" && !mod) {
        s.setSnapping(!s.snapping);
      } else if (e.key === " " && current?.kind === "video") {
        e.preventDefault();
        s.setPlaying(!s.playing);
      } else if (e.key === "Home") {
        s.setTick(0);
      } else if (e.key === "End" && current?.kind === "video") {
        s.setTick(current.duration - 1);
      } else if (e.key === "Escape") {
        s.select(undefined);
      } else if (e.key === "Enter" && s.selectedNodeId && s.project && findNode(s.project, s.selectedNodeId)?.node.type === "text") {
        e.preventDefault();
        s.setEditingText(s.selectedNodeId);
      } else if (e.key.startsWith("Arrow") && s.selectedNodeId && s.project) {
        const node = findNode(s.project, s.selectedNodeId)?.node;
        if (!node || node.locked || !isVisualNode(node)) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        void s.edit(`Nudge ${node.name}`, [{ op: "update_node", node_id: node.node_id, set: { transform: { x: node.transform.x + dx, y: node.transform.y + dy } } }]);
      } else if (e.key.startsWith("Arrow") && current?.kind === "video" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        const tpf = (705_600_000 * current.fps.den) / current.fps.num;
        s.setTick(s.tick + (e.key === "ArrowLeft" ? -tpf : tpf) * (e.shiftKey ? 10 : 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!project) {
    return (
      <div className="loading">
        <div className="loader-mark" />
        {notice ? <p className="warning">{notice.text}</p> : <p>Opening project…</p>}
      </div>
    );
  }

  const columns = [
    "52px",
    layout.showLeft ? `${layout.left}px` : null,
    layout.showLeft ? "5px" : null,
    "minmax(380px, 1fr)",
    layout.showInspector ? "5px" : null,
    layout.showInspector ? `${layout.inspector}px` : null,
    layout.showAgent ? "5px" : null,
    layout.showAgent ? `${layout.agent}px` : null,
  ].filter(Boolean);

  return (
    <div className="app" style={{ gridTemplateRows: `40px minmax(0, 1fr) 5px ${layout.timeline}px` }}>
      <TitleBar />
      <div className="workspace" style={{ gridTemplateColumns: columns.join(" ") }}>
        <Rail />
        {layout.showLeft && <LeftPanel />}
        {layout.showLeft && <Splitter axis="x" onDrag={(d) => setLayout({ left: clamp(layout.left + d, 220, 520) })} />}
        <main className="center">
          {notice && (
            <div className={`notice notice-${notice.kind}`} data-testid="notice" role="status">
              <span>{notice.text}</span>
              <button className="icon-button" aria-label="Dismiss" onClick={() => setNotice(undefined)}>
                <X size={13} />
              </button>
            </div>
          )}
          <Viewer />
        </main>
        {layout.showInspector && <Splitter axis="x" onDrag={(d) => setLayout({ inspector: clamp(layout.inspector - d, 250, 480) })} />}
        {layout.showInspector && <Inspector />}
        {layout.showAgent && <Splitter axis="x" onDrag={(d) => setLayout({ agent: clamp(layout.agent - d, 280, 560) })} />}
        {layout.showAgent && <AgentPanel />}
      </div>
      <Splitter axis="y" testId="timeline-splitter" onDrag={(d) => setLayout({ timeline: clamp(layout.timeline - d, 96, 560) })} onDoubleClick={() => setLayout({ timeline: 260 })} />
      <section className="bottom" data-kind={comp?.kind}>
        <BottomPanel />
      </section>
    </div>
  );
}
