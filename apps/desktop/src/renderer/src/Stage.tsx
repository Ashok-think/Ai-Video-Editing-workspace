import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { TICKS_PER_SECOND, evaluateComposition, findNode, type DisplayList, type Project } from "@layerstage/core";
import { hitTest, itemCorners, paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "./assets.ts";
import { useComposition, useEditor } from "./store.ts";

interface Drag {
  nodeId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  dx: number;
  dy: number;
}

/** Copy of the project with one node moved, for live drag preview without committing a patch per pixel. */
function withOffset(project: Project, drag: Drag | undefined): Project {
  if (!drag || (drag.dx === 0 && drag.dy === 0)) return project;
  return {
    ...project,
    compositions: project.compositions.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => (n.node_id === drag.nodeId ? { ...n, transform: { ...n.transform, x: drag.origX + drag.dx, y: drag.origY + drag.dy } } : n)),
    })) as Project["compositions"],
  };
}

export function Stage() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const tick = useEditor((s) => s.tick);
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const assetsVersion = useEditor((s) => s.assetsVersion);
  const playing = useEditor((s) => s.playing);
  const select = useEditor((s) => s.select);
  const edit = useEditor((s) => s.edit);
  const setTick = useEditor((s) => s.setTick);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [scale, setScale] = useState(0.4);
  const [drag, setDrag] = useState<Drag>();
  const [hoverId, setHoverId] = useState<string>();

  const shown = useMemo(() => (project ? withOffset(project, drag) : undefined), [project, drag]);
  const list: DisplayList | undefined = useMemo(() => {
    if (!shown || !comp) return undefined;
    try {
      return evaluateComposition(shown, comp.composition_id, tick);
    } catch {
      return undefined;
    }
  }, [shown, comp, tick]);

  // Fit the stage into the available space.
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !comp) return;
    const fit = () => {
      const pad = 48;
      const s = Math.min((el.clientWidth - pad) / comp.stage.width, (el.clientHeight - pad) / comp.stage.height);
      setScale(Math.max(0.05, s));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [comp?.stage.width, comp?.stage.height]);

  // Paint with the same painter the exporter uses.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !list || !shown) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    paintDisplayList(ctx as unknown as Ctx2D, list, paintResources(shown));
  }, [list, shown, assetsVersion]);

  // Playback: advance the playhead in real time and loop.
  useEffect(() => {
    if (!playing || !comp || comp.kind !== "video") return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const current = useEditor.getState().tick;
      let next = current + ((now - last) / 1000) * TICKS_PER_SECOND;
      last = now;
      if (next >= comp.duration) next = 0;
      setTick(Math.floor(next));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, comp, setTick]);

  if (!project || !comp) return <div className="stage-wrap" ref={wrapRef} />;

  const locked = new Set(comp.nodes.filter((n) => n.locked).map((n) => n.node_id));
  const toStage = (e: RPointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  };

  const onPointerDown = (e: RPointerEvent) => {
    if (!list || e.button !== 0) return;
    const p = toStage(e);
    const hit = hitTest(list, p.x, p.y, locked);
    select(hit?.node_id);
    if (!hit) return;
    const node = findNode(project, hit.node_id)?.node;
    if (!node) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    setDrag({ nodeId: hit.node_id, startX: p.x, startY: p.y, origX: node.transform.x, origY: node.transform.y, dx: 0, dy: 0 });
  };

  const onPointerMove = (e: RPointerEvent) => {
    if (!list) return;
    const p = toStage(e);
    if (drag) {
      setDrag({ ...drag, dx: Math.round(p.x - drag.startX), dy: Math.round(p.y - drag.startY) });
      return;
    }
    setHoverId(hitTest(list, p.x, p.y, locked)?.node_id);
  };

  const onPointerUp = () => {
    if (!drag) return;
    const d = drag;
    setDrag(undefined);
    if (d.dx === 0 && d.dy === 0) return;
    const name = findNode(project, d.nodeId)?.node.name ?? d.nodeId;
    void edit(`Move ${name}`, [{ op: "update_node", node_id: d.nodeId, set: { transform: { x: d.origX + d.dx, y: d.origY + d.dy } } }]);
  };

  const selectedItem = list?.items.find((i) => i.node_id === selectedNodeId);
  const hoverItem = hoverId && hoverId !== selectedNodeId ? list?.items.find((i) => i.node_id === hoverId) : undefined;
  const selectedNode = selectedNodeId ? comp.nodes.find((n) => n.node_id === selectedNodeId) : undefined;
  const width = comp.stage.width * scale;
  const height = comp.stage.height * scale;
  const poly = (item: NonNullable<typeof selectedItem>) => itemCorners(item).map(([x, y]) => `${x},${y}`).join(" ");

  return (
    <div className="stage-wrap" ref={wrapRef} data-testid="stage">
      <div className="stage" style={{ width, height }}>
        <canvas
          ref={canvasRef}
          data-testid="stage-canvas"
          width={comp.stage.width}
          height={comp.stage.height}
          style={{ width, height }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setHoverId(undefined)}
        />
        <svg className="overlay" viewBox={`0 0 ${comp.stage.width} ${comp.stage.height}`} style={{ width, height }}>
          {hoverItem && <polygon className="hover-outline" points={poly(hoverItem)} style={{ strokeWidth: 1.5 / scale }} />}
          {selectedItem && <polygon className="select-outline" data-testid="selection" points={poly(selectedItem)} style={{ strokeWidth: 2 / scale }} />}
          {!selectedItem && selectedNode && (
            // Selected but not visible at this time (outside its timing, hidden or fully transparent).
            <rect
              className="select-outline ghost"
              x={selectedNode.transform.x}
              y={selectedNode.transform.y}
              width={selectedNode.transform.width}
              height={selectedNode.transform.height}
              style={{ strokeWidth: 2 / scale }}
            />
          )}
        </svg>
      </div>
      <div className="stage-meta">
        {comp.stage.width} × {comp.stage.height} · {Math.round(scale * 100)}%
      </div>
    </div>
  );
}
