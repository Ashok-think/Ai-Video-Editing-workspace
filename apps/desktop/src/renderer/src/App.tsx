import { useEffect } from "react";
import { findNode } from "@layerstage/core";
import { prepareAssets } from "./assets.ts";
import { Inspector } from "./Inspector.tsx";
import { CompositionList, LayersPanel } from "./LayersPanel.tsx";
import { Stage } from "./Stage.tsx";
import { useComposition, useEditor } from "./store.ts";
import { Timeline } from "./Timeline.tsx";
import { TopBar } from "./TopBar.tsx";

function isEditingText(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export function App() {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const notice = useEditor((s) => s.notice);
  const setNotice = useEditor((s) => s.setNotice);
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

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditingText(e.target)) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void (e.shiftKey ? s.redo() : s.undo());
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        void s.redo();
      } else if (e.key === " " && comp?.kind === "video") {
        e.preventDefault();
        s.setPlaying(!s.playing);
      } else if (e.key === "Escape") {
        s.select(undefined);
      } else if (e.key.startsWith("Arrow") && s.selectedNodeId && s.project) {
        const node = findNode(s.project, s.selectedNodeId)?.node;
        if (!node || node.locked) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        void s.edit(`Nudge ${node.name}`, [{ op: "update_node", node_id: node.node_id, set: { transform: { x: node.transform.x + dx, y: node.transform.y + dy } } }]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [comp?.kind]);

  if (!project) {
    return (
      <div className="loading">
        {notice ? <p className="warning">{notice.text}</p> : <p>Opening project…</p>}
      </div>
    );
  }

  return (
    <div className={`app${comp?.kind === "video" ? " has-timeline" : ""}`}>
      <TopBar />
      <aside className="left">
        <div className="panel-title">Compositions</div>
        <CompositionList />
        <LayersPanel />
      </aside>
      <main className="center">
        {notice && (
          <div className={`notice notice-${notice.kind}`} data-testid="notice" role="status">
            <span>{notice.text}</span>
            <button className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(undefined)}>
              ×
            </button>
          </div>
        )}
        <Stage />
      </main>
      <Inspector />
      <Timeline />
    </div>
  );
}
