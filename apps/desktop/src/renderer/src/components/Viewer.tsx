import { dropMediaFiles } from "../drop-media.ts";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Brush, Film, Image as ImageIcon, Maximize, Minimize2, Pause, Play, Repeat, SkipBack, SkipForward, StepBack, StepForward, Grid3x3 } from "lucide-react";
import { exitFullscreen, toggleFullscreen, useFullscreen } from "../fullscreen.ts";
import { MOD } from "../shortcuts.ts";
import {
  TICKS_PER_SECOND,
  evaluateComposition,
  findNode,
  formatTimecode,
  isVisualNode,
  resolveFont,
  resolvePaint,
  resolveText,
  snapToFrame,
  ticksPerFrame,
  type Composition,
  type DisplayItem,
  type DisplayList,
  type Node,
  type Project,
  type Transform,
} from "@layerstage/core";
import { hitTest, itemCorners, paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "../assets.ts";
import { audioPlayhead, onMediaUpdate, playAudio, preloadAudio, settleVideos, stopAudio } from "../media.ts";
import { fitComposition, addAudio, addImage, addVideo, keyedTransformOps, transformAt } from "@layerstage/edits";
import { useComposition, useEditor } from "../store.ts";
import { IconButton, useSize } from "./common.tsx";
import { FrameComments } from "./FrameComments.tsx";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: { id: Handle; hx: number; hy: number }[] = [
  { id: "nw", hx: -1, hy: -1 },
  { id: "n", hx: 0, hy: -1 },
  { id: "ne", hx: 1, hy: -1 },
  { id: "e", hx: 1, hy: 0 },
  { id: "se", hx: 1, hy: 1 },
  { id: "s", hx: 0, hy: 1 },
  { id: "sw", hx: -1, hy: 1 },
  { id: "w", hx: -1, hy: 0 },
];

type Gesture =
  | { kind: "move"; nodeId: string; start: { x: number; y: number }; orig: Transform; moved: boolean }
  | { kind: "resize"; nodeId: string; handle: { hx: number; hy: number }; orig: Transform }
  | { kind: "rotate"; nodeId: string; orig: Transform };

interface Guide {
  axis: "x" | "y";
  at: number;
}

const DEG = Math.PI / 180;
const rot = (x: number, y: number, a: number) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });

/** Copy of the project with one node's transform replaced, for live previews during a gesture. */
function withTransform(project: Project, nodeId: string | undefined, t: Transform | undefined): Project {
  if (!nodeId || !t) return project;
  // `t` already holds the animated position and rotation at the playhead, so those keys are left out while dragging.
  const still = (n: Node) => ("animations" in n && n.animations ? { animations: n.animations.filter((a) => a.property !== "x" && a.property !== "y" && a.property !== "rotation") } : {});
  return {
    ...project,
    compositions: project.compositions.map((c) => ({ ...c, nodes: c.nodes.map((n) => (n.node_id === nodeId ? { ...n, ...still(n), transform: t } : n)) })) as Project["compositions"],
  };
}

/** Time inside a layer for keyframes, or undefined in a still (where animations don't play). */
function localTime(comp: Composition, node: Node, tick: number): number | undefined {
  if (comp.kind !== "video") return undefined;
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  return Math.max(0, Math.min(snapToFrame(tick - start, comp.fps), duration));
}

/** Snaps a moving box to stage edges and centre and to other items. Returns the delta to apply and the guides to draw. */
function snapMove(t: Transform, comp: Composition, others: DisplayItem[], threshold: number): { dx: number; dy: number; guides: Guide[] } {
  const xs = [0, comp.stage.width / 2, comp.stage.width, ...others.flatMap((o) => [o.x, o.x + o.width / 2, o.x + o.width])];
  const ys = [0, comp.stage.height / 2, comp.stage.height, ...others.flatMap((o) => [o.y, o.y + o.height / 2, o.y + o.height])];
  const mine = { x: [t.x, t.x + t.width / 2, t.x + t.width], y: [t.y, t.y + t.height / 2, t.y + t.height] };
  let best = { dx: 0, dy: 0, gx: undefined as number | undefined, gy: undefined as number | undefined, ex: threshold + 1, ey: threshold + 1 };
  for (const target of xs) for (const m of mine.x) if (Math.abs(target - m) < best.ex) best = { ...best, dx: target - m, gx: target, ex: Math.abs(target - m) };
  for (const target of ys) for (const m of mine.y) if (Math.abs(target - m) < best.ey) best = { ...best, dy: target - m, gy: target, ey: Math.abs(target - m) };
  const guides: Guide[] = [];
  if (best.ex <= threshold && best.gx !== undefined) guides.push({ axis: "x", at: best.gx });
  else best.dx = 0;
  if (best.ey <= threshold && best.gy !== undefined) guides.push({ axis: "y", at: best.gy });
  else best.dy = 0;
  return { dx: best.dx, dy: best.dy, guides };
}

export function Viewer() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const compositionId = useEditor((s) => s.compositionId);
  const selectComposition = useEditor((s) => s.selectComposition);
  const fullscreen = useFullscreen();
  const studio = useEditor((s) => s.workspace === "studio");
  if (!project || !comp) return <div className="viewer" />;
  return (
    <div className="viewer" data-testid="viewer" data-fullscreen-target="preview">
      {fullscreen === "preview" && (
        <button className="fs-exit in-preview" data-testid="exit-preview-fullscreen" onClick={() => void exitFullscreen()} title="Exit full screen (Esc)">
          <Minimize2 size={15} /> Exit full screen <kbd>Esc</kbd>
        </button>
      )}
      <div className="comp-tabs" role="tablist">
        {project.compositions.map((c) => (
          <button key={c.composition_id} role="tab" aria-selected={c.composition_id === compositionId} data-testid={`comp-${c.composition_id}`} className={`comp-tab${c.composition_id === compositionId ? " on" : ""}`} onClick={() => selectComposition(c.composition_id)}>
            {c.kind === "video" ? <Film size={13} /> : <ImageIcon size={13} />}
            <span className="comp-name">{c.name}</span>
            <span className="comp-meta">
              {c.stage.width}×{c.stage.height}
              {c.kind === "video" && !studio ? ` · ${Math.round(c.duration / TICKS_PER_SECOND)}s` : ""}
            </span>
          </button>
        ))}
      </div>
      <StageArea project={project} comp={comp} />
      <Transport comp={comp} />
    </div>
  );
}

function StageArea({ project, comp }: { project: Project; comp: Composition }) {
  const tick = useEditor((s) => s.tick);
  const selectedIds = useEditor((s) => s.selectedNodeIds);
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const assetsVersion = useEditor((s) => s.assetsVersion);
  const playing = useEditor((s) => s.playing);
  const rate = useEditor((s) => s.rate);
  const loop = useEditor((s) => s.loop);
  const snapping = useEditor((s) => s.snapping);
  const safeArea = useEditor((s) => s.safeArea);
  const editingTextId = useEditor((s) => s.editingTextId);
  const select = useEditor((s) => s.select);
  const edit = useEditor((s) => s.edit);
  const setTick = useEditor((s) => s.setTick);
  const setPlaying = useEditor((s) => s.setPlaying);
  const setEditingText = useEditor((s) => s.setEditingText);

  const [wrapRef, wrap] = useSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gesture, setGesture] = useState<Gesture>();
  const [live, setLive] = useState<Transform>();
  const [guides, setGuides] = useState<Guide[]>([]);
  const [hoverId, setHoverId] = useState<string>();
  const [dropping, setDropping] = useState(false);
  // Comment tool: circle something at this frame and say what should change.
  const [commenting, setCommenting] = useState(false);
  useEffect(() => {
    if (!commenting) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCommenting(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commenting]);

  // Fit to the window, or the zoom the person chose (then the area scrolls).
  // The Comment button and the zoom chip sit about 40 px down from the top, so a fitted canvas keeps
  // 46 px above and below it and is never covered by them.
  const fit = Math.max(0.05, Math.min((wrap.width - 66) / comp.stage.width, (wrap.height - 92) / comp.stage.height));
  const previewZoom = useEditor((s) => s.previewZoom);
  const scale = previewZoom === "fit" ? fit : previewZoom;

  // Ctrl or Cmd + scroll zooms the preview (CapCut and most editors do this).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const s = useEditor.getState();
      const now = s.previewZoom === "fit" ? fit : s.previewZoom;
      const next = now * (e.deltaY < 0 ? 1.15 : 1 / 1.15);
      s.setPreviewZoom(Math.abs(next - fit) < 0.01 ? "fit" : next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wrapRef, fit]);
  const shown = useMemo(() => withTransform(project, gesture?.nodeId, live), [project, gesture?.nodeId, live]);
  const list: DisplayList | undefined = useMemo(() => {
    try {
      return evaluateComposition(shown, comp.composition_id, tick);
    } catch {
      return undefined;
    }
  }, [shown, comp.composition_id, tick]);

  // Repaint when a video frame arrives after a seek.
  const [mediaVersion, setMediaVersion] = useState(0);
  useEffect(() => onMediaUpdate(() => setMediaVersion((v) => v + 1)), []);

  // Paint at device resolution with the same painter the exporter uses.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !list) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(comp.stage.width * scale * dpr));
    const h = Math.max(1, Math.round(comp.stage.height * scale * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const k = w / comp.stage.width;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    // While editing text in place, hide the canvas copy so the editor shows through.
    const visible = editingTextId ? { ...list, items: list.items.filter((i) => i.node_id !== editingTextId) } : list;
    paintDisplayList(ctx as unknown as Ctx2D, visible, paintResources(shown, { playing: playing && rate === 1 }));
    settleVideos(
      new Set(visible.items.filter((i) => i.type === "video").map((i) => i.node_id)),
      new Set(shown.compositions.flatMap((c) => c.nodes.filter((n) => n.type === "video").map((n) => n.node_id))),
    );
  }, [list, shown, assetsVersion, mediaVersion, playing, rate, scale, comp.stage.width, comp.stage.height, editingTextId]);

  // Decode the composition's sound ahead of time so play starts at once.
  useEffect(() => preloadAudio(project, comp.composition_id), [project, comp.composition_id]);

  // Playback in real time. The display clock leads; sound is restarted at the
  // playhead when it drifts, when someone seeks, on loop and after each edit.
  // Sound plays only at normal speed; faster and backwards playback (J, L) is silent.
  useEffect(() => {
    if (!playing || comp.kind !== "video") return;
    let raf = 0;
    let last = performance.now();
    let lastSet = useEditor.getState().tick;
    let lastResync = 0;
    const withSound = rate === 1;
    if (withSound) playAudio(project, comp.composition_id, lastSet);
    const step = (now: number) => {
      const current = useEditor.getState().tick;
      const seeked = current !== lastSet;
      let next = current + ((now - last) / 1000) * TICKS_PER_SECOND * rate;
      let wrapped = false;
      last = now;
      const atEnd = rate > 0 ? next >= comp.duration : next < 0;
      if (atEnd) {
        if (!useEditor.getState().loop) {
          stopAudio();
          setTick(rate > 0 ? comp.duration - 1 : 0);
          setPlaying(false);
          return;
        }
        next = rate > 0 ? 0 : comp.duration - 1;
        wrapped = true;
      }
      if (withSound) {
        const clock = audioPlayhead();
        const drifted = clock !== undefined && Math.abs(clock - next) > 0.08 * TICKS_PER_SECOND && now - lastResync > 500;
        if (seeked || wrapped || drifted) {
          playAudio(project, comp.composition_id, Math.floor(next));
          lastResync = now;
        }
      }
      setTick(Math.floor(next));
      lastSet = useEditor.getState().tick;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      stopAudio();
    };
  }, [playing, rate, project, comp, setTick, setPlaying, loop]);

  const locked = new Set(comp.nodes.filter((n) => n.locked).map((n) => n.node_id));
  const anyNode = selectedNodeId ? comp.nodes.find((n) => n.node_id === selectedNodeId) : undefined;
  // Audio layers are not on the stage: nothing to outline or drag.
  const selectedNode = anyNode && isVisualNode(anyNode) ? anyNode : undefined;
  const selectedItem = list?.items.find((i) => i.node_id === selectedNodeId);
  const alsoSelected = (list?.items ?? []).filter((i) => i.node_id !== selectedNodeId && selectedIds.includes(i.node_id));
  const hoverItem = hoverId && hoverId !== selectedNodeId ? list?.items.find((i) => i.node_id === hoverId) : undefined;
  // Layers that reach past the stage edge: outlined, so they can be found and dragged back.
  const offStage = (list?.items ?? []).filter((i) => i.node_id !== selectedNodeId && (i.x < 0 || i.y < 0 || i.x + i.width > comp.stage.width || i.y + i.height > comp.stage.height));
  // Selected (for example in the timeline) but not drawn right now.
  const notShown = Boolean(anyNode && isVisualNode(anyNode) && !selectedItem && !gesture);
  const animated = new Set(selectedNode?.animations?.map((a) => a.property) ?? []);

  const toStage = (e: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  };

  const beginMove = (e: RPointerEvent) => {
    if (!list || e.button !== 0 || editingTextId) return;
    const p = toStage(e);
    const hit = hitTest(list, p.x, p.y, locked);
    // Shift, Ctrl or Cmd adds the layer to the selection (or takes it out) without dragging.
    if (hit && (e.shiftKey || e.ctrlKey || e.metaKey)) return select(hit.node_id, true);
    select(hit?.node_id);
    if (!hit) return;
    const node = findNode(project, hit.node_id)?.node;
    if (!node || node.locked || !isVisualNode(node)) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setGesture({ kind: "move", nodeId: hit.node_id, start: p, orig: seenTransform(node), moved: false });
  };

  /** The layer's box as seen now: keyframed values at the playhead replace the base ones. */
  const seenTransform = (node: Exclude<Node, { type: "audio" }>) => {
    const at = localTime(comp, node, useEditor.getState().tick);
    return at === undefined ? node.transform : transformAt(node, at);
  };

  const beginHandle = (e: RPointerEvent, kind: "resize" | "rotate", handle?: { hx: number; hy: number }) => {
    e.stopPropagation();
    if (!selectedNode || selectedNode.locked) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const orig = seenTransform(selectedNode);
    setGesture(kind === "rotate" ? { kind, nodeId: selectedNode.node_id, orig } : { kind, nodeId: selectedNode.node_id, handle: handle!, orig });
  };

  const onMove = (e: RPointerEvent) => {
    if (!list) return;
    const p = toStage(e);
    if (!gesture) {
      setHoverId(hitTest(list, p.x, p.y, locked)?.node_id);
      return;
    }
    const o = gesture.orig;
    if (gesture.kind === "move") {
      const dx = p.x - gesture.start.x;
      const dy = p.y - gesture.start.y;
      if (!gesture.moved && Math.hypot(dx, dy) * scale < 3) return;
      if (!gesture.moved) setGesture({ ...gesture, moved: true });
      let t = { ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) };
      if (snapping && !e.altKey) {
        const others = list.items.filter((i) => i.node_id !== gesture.nodeId);
        const s = snapMove(t, comp, others, 6 / scale);
        t = { ...t, x: Math.round(t.x + s.dx), y: Math.round(t.y + s.dy) };
        setGuides(s.guides);
      } else setGuides([]);
      setLive(t);
    } else if (gesture.kind === "resize") {
      const a = o.rotation * DEG;
      const { hx, hy } = gesture.handle;
      const c = { x: o.x + o.width / 2, y: o.y + o.height / 2 };
      const anchorLocal = { x: (-hx * o.width) / 2, y: (-hy * o.height) / 2 };
      const ar = rot(anchorLocal.x, anchorLocal.y, a);
      const anchor = { x: c.x + ar.x, y: c.y + ar.y };
      const d = rot(p.x - anchor.x, p.y - anchor.y, -a);
      let w = hx === 0 ? o.width : Math.max(4, hx * d.x);
      let h = hy === 0 ? o.height : Math.max(4, hy * d.y);
      if (e.shiftKey || (hx !== 0 && hy !== 0 && findNode(project, gesture.nodeId)?.node.type === "image")) {
        const ratio = o.width / o.height;
        if (hx !== 0 && hy !== 0) {
          if (w / h > ratio) h = w / ratio;
          else w = h * ratio;
        } else if (hx !== 0) h = w / ratio;
        else w = h * ratio;
      }
      // The opposite corner (or edge midpoint) stays put; the new centre is half the new size away from it.
      // For an edge handle the offset along the other axis is 0, so the box stays on its centre line.
      const offset = rot((hx * w) / 2, (hy * h) / 2, a);
      const centre = { x: anchor.x + offset.x, y: anchor.y + offset.y };
      setLive({ ...o, width: Math.round(w), height: Math.round(h), x: Math.round(centre.x - w / 2), y: Math.round(centre.y - h / 2) });
    } else {
      const c = { x: o.x + o.width / 2, y: o.y + o.height / 2 };
      let angle = Math.atan2(p.y - c.y, p.x - c.x) / DEG + 90;
      if (e.shiftKey) angle = Math.round(angle / 15) * 15;
      angle = ((Math.round(angle * 10) / 10 + 540) % 360) - 180;
      setLive({ ...o, rotation: angle });
    }
  };

  // A handle and the area around it both see the button go up; the gesture ends once.
  const ended = useRef<Gesture | undefined>(undefined);
  const onUp = () => {
    const g = gesture;
    const t = live;
    if (g && ended.current === g) return;
    ended.current = g;
    setGesture(undefined);
    setLive(undefined);
    setGuides([]);
    if (!g || !t) return;
    const node = findNode(project, g.nodeId)?.node;
    const name = node?.name ?? g.nodeId;
    const set: Partial<Transform> =
      g.kind === "move" ? { x: t.x, y: t.y } : g.kind === "resize" ? { x: t.x, y: t.y, width: t.width, height: t.height } : { rotation: t.rotation };
    // Keyframed properties get a key at the playhead (as in CapCut); the rest change the layer.
    const ops = node && isVisualNode(node) ? keyedTransformOps(node, localTime(comp, node, useEditor.getState().tick), set) : [{ op: "update_node" as const, node_id: g.nodeId, set: { transform: set } }];
    if (ops.length) void edit(`${g.kind === "move" ? "Move" : g.kind === "resize" ? "Resize" : "Rotate"} ${name}`, ops);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (!list) return;
    const p = toStage(e);
    const hit = hitTest(list, p.x, p.y, locked);
    const node = hit && findNode(project, hit.node_id)?.node;
    if (node?.type === "text") setEditingText(node.node_id);
  };

  const onDrop = (e: React.DragEvent) => {
    setDropping(false);
    const assetId = e.dataTransfer.getData("application/x-layerstage-asset");
    if (!assetId && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void dropMediaFiles([...e.dataTransfer.files],toStage(e)); return; }
    if (!assetId) return;
    e.preventDefault();
    const p = toStage(e);
    try {
      const kind = project.assets[assetId]?.kind;
      const tick = useEditor.getState().tick;
      const { ops, id } = kind === "video" ? addVideo(project, comp, assetId, tick) : kind === "audio" ? addAudio(project, comp, assetId, tick) : addImage(project, comp, assetId, tick, p);
      void edit(`Add ${assetId}`, ops).then((ok) => ok && select(id));
    } catch (error) {
      useEditor.getState().setNotice({ kind: "error", text: (error as Error).message });
    }
  };

  const width = comp.stage.width * scale;
  const height = comp.stage.height * scale;
  const poly = (item: DisplayItem) => itemCorners(item).map(([x, y]) => `${x},${y}`).join(" ");
  const sel = selectedItem;
  const handleSize = 9 / scale;

  return (
    <div className="stage-area">
    <div
      className={`stage-wrap${dropping ? " dropping" : ""}${previewZoom === "fit" ? "" : " zoomed"}`}
      ref={wrapRef}
      data-testid="stage"
      // Pointer handling covers the area around the stage too, so a layer that hangs over the edge can still be grabbed there.
      onPointerDown={beginMove}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerLeave={() => !gesture && setHoverId(undefined)}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/x-layerstage-asset") || e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={onDrop}
    >
      <div className="stage" style={{ width, height }}>
        <canvas ref={canvasRef} data-testid="stage-canvas" style={{ width, height }} />
        <svg className="overlay" viewBox={`0 0 ${comp.stage.width} ${comp.stage.height}`} style={{ width, height, overflow: "visible" }}>
          {offStage.map((item) => (
            <polygon key={item.node_id} className="offstage-outline" points={poly(item)} style={{ strokeWidth: 1 / scale }} />
          ))}
          {safeArea && (
            <g className="safe-area" style={{ strokeWidth: 1 / scale }}>
              <rect x={comp.stage.width * 0.05} y={comp.stage.height * 0.05} width={comp.stage.width * 0.9} height={comp.stage.height * 0.9} />
              <rect x={comp.stage.width * 0.1} y={comp.stage.height * 0.1} width={comp.stage.width * 0.8} height={comp.stage.height * 0.8} />
            </g>
          )}
          {guides.map((g, i) =>
            g.axis === "x" ? <line key={i} className="guide" x1={g.at} x2={g.at} y1={0} y2={comp.stage.height} style={{ strokeWidth: 1 / scale }} /> : <line key={i} className="guide" y1={g.at} y2={g.at} x1={0} x2={comp.stage.width} style={{ strokeWidth: 1 / scale }} />,
          )}
          {hoverItem && <polygon className="hover-outline" points={poly(hoverItem)} style={{ strokeWidth: 1.5 / scale }} />}
          {alsoSelected.map((item) => (
            <polygon key={item.node_id} className="select-outline also" data-testid="selection-also" points={poly(item)} style={{ strokeWidth: 1.5 / scale }} />
          ))}
          {sel && <polygon className="select-outline" data-testid="selection" points={poly(sel)} style={{ strokeWidth: 1.5 / scale }} />}
          {!sel && selectedNode && (
            <rect className="select-outline ghost" x={selectedNode.transform.x} y={selectedNode.transform.y} width={selectedNode.transform.width} height={selectedNode.transform.height} style={{ strokeWidth: 1.5 / scale }} />
          )}
        </svg>
        {sel && selectedNode && !selectedNode.locked && !editingTextId && (
          <div
            className="handles"
            style={{
              left: (sel.x + sel.width / 2) * scale,
              top: (sel.y + sel.height / 2) * scale,
              width: sel.width * scale,
              height: sel.height * scale,
              transform: `translate(-50%, -50%) rotate(${sel.rotation}deg)`,
            }}
          >
            {HANDLES.map((h) => (
              <span
                key={h.id}
                className={`handle h-${h.id}`}
                data-testid={`handle-${h.id}`}
                style={{ left: `${(h.hx + 1) * 50}%`, top: `${(h.hy + 1) * 50}%`, width: handleSize * scale, height: handleSize * scale }}
                onPointerDown={(e) => beginHandle(e, "resize", h)}
                onPointerMove={onMove}
                onPointerUp={onUp}
              />
            ))}
            <span className="rotate-stem" />
            <span className="handle rotate" data-testid="handle-rotate" onPointerDown={(e) => beginHandle(e, "rotate")} onPointerMove={onMove} onPointerUp={onUp} title="Rotate (Shift snaps to 15°)" />
            <span className="size-badge" style={{ transform: `rotate(${-sel.rotation}deg)` }}>
              {Math.round(sel.width)} × {Math.round(sel.height)}
              {sel.rotation ? ` · ${Math.round(sel.rotation)}°` : ""}
            </span>
          </div>
        )}
        <FrameComments project={project} comp={comp} scale={scale} tick={tick} active={commenting} onDone={() => setCommenting(false)} />
        {editingTextId && <InlineTextEditor project={project} comp={comp} nodeId={editingTextId} scale={scale} onDone={() => setEditingText(undefined)} />}
        {selectedNode && (animated.has("x") || animated.has("y")) && gesture?.kind === "move" && <div className="stage-hint">Position has keyframes: this sets a key at the playhead.</div>}
        {notShown && anyNode && (
          <div className="stage-hint action" data-testid="not-shown-hint">
            {anyNode.hidden ? "This layer is hidden." : "Not on screen at the playhead."}
            {!anyNode.hidden && comp.kind === "video" && (
              <button className="btn small" data-testid="go-to-clip" onPointerDown={(e) => e.stopPropagation()} onClick={() => setTick((anyNode.timing?.start ?? 0) + Math.min(ticksPerFrame(comp.fps) * 3, (anyNode.timing?.duration ?? comp.duration) - 1))}>
                Go to clip
              </button>
            )}
          </div>
        )}
        {comp.nodes.length === 0 && !dropping && (
          <div className="stage-empty" data-testid="stage-empty">
            <strong>Empty {comp.kind === "video" ? "video" : "poster"}</strong>
            <span>Import media on the left, add text or shapes, or ask the agent to make something.</span>
          </div>
        )}
      </div>
    </div>
      <ZoomControl comp={comp} fit={fit} scale={scale} />
      <button
        className={`stage-meta comment-toggle${commenting ? " on" : ""}`}
        data-testid="comment-tool"
        aria-pressed={commenting}
        title={commenting ? "Stop drawing (Esc)" : "Brush: circle what should change on this frame, write what to change, and send it to the agent"}
        onClick={() => {
          setPlaying(false);
          setCommenting(!commenting);
        }}
      >
        <Brush size={14} aria-hidden="true" />
        <span>{commenting ? "Drawing: circle it" : "Circle to change"}</span>
      </button>
    </div>
  );
}

const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2];

/** Preview zoom: Fit, fixed sizes, and smaller or bigger steps. */
function ZoomControl({ comp, fit, scale }: { comp: Composition; fit: number; scale: number }) {
  const zoom = useEditor((s) => s.previewZoom);
  const setZoom = useEditor((s) => s.setPreviewZoom);
  const step = (dir: 1 | -1) => {
    const next = dir > 0 ? ZOOM_STEPS.find((z) => z > scale + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < scale - 0.001);
    if (next !== undefined) setZoom(next);
  };
  return (
    <div className="stage-meta zoom-control" data-testid="zoom-control">
      <span className="zoom-size">
        {comp.stage.width} × {comp.stage.height}
      </span>
      <button className="zoom-btn" aria-label="Zoom out" title="Zoom out (Ctrl + scroll)" data-testid="zoom-out" onClick={() => step(-1)}>
        −
      </button>
      <select
        className="zoom-select"
        data-testid="zoom-select"
        aria-label="Preview zoom"
        value={zoom === "fit" ? "fit" : String(zoom)}
        onChange={(e) => setZoom(e.target.value === "fit" ? "fit" : Number(e.target.value))}
      >
        <option value="fit">Fit · {Math.round(fit * 100)}%</option>
        {zoom !== "fit" && !ZOOM_STEPS.includes(zoom) && <option value={String(zoom)}>{Math.round(zoom * 100)}%</option>}
        {ZOOM_STEPS.map((z) => (
          <option key={z} value={String(z)}>
            {Math.round(z * 100)}%
          </option>
        ))}
      </select>
      <button className="zoom-btn" aria-label="Zoom in" title="Zoom in (Ctrl + scroll)" data-testid="zoom-in" onClick={() => step(1)}>
        +
      </button>
    </div>
  );
}

/** Edits a text layer's characters directly on the canvas, styled like the rendered text. */
function InlineTextEditor({ project, comp, nodeId, scale, onDone }: { project: Project; comp: Composition; nodeId: string; scale: number; onDone(): void }) {
  const node = comp.nodes.find((n) => n.node_id === nodeId) as Extract<Node, { type: "text" }> | undefined;
  const edit = useEditor((s) => s.edit);
  const ref = useRef<HTMLTextAreaElement>(null);
  const initial = node ? resolveText(project, node) : "";
  const [value, setValue] = useState(initial);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  if (!node) return null;
  const font = resolveFont(project, node.style.font);
  const family = paintResources(project).fontFamily!(font.asset_id);
  const commit = () => {
    onDone();
    if (value === initial) return;
    const bound = "variable" in node.text ? node.text.variable : undefined;
    if (bound) void edit(`Edit shared copy "${bound}"`, [{ op: "set_variable", name: bound, variable: { ...project.variables[bound]!, value } }]);
    else void edit(`Edit text (${node.name})`, [{ op: "update_node", node_id: node.node_id, set: { text: { literal: value } } }]);
  };
  const t = node.transform;
  return (
    <textarea
      ref={ref}
      className="inline-text"
      data-testid="inline-text"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          setValue(initial);
          onDone();
        }
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) ref.current?.blur();
      }}
      style={{
        left: t.x * scale,
        top: t.y * scale,
        width: t.width * scale,
        height: t.height * scale,
        transform: `rotate(${t.rotation}deg)`,
        fontFamily: `"${family}"`,
        fontSize: node.style.size * scale,
        lineHeight: node.style.line_height,
        letterSpacing: node.style.letter_spacing * scale,
        textAlign: node.style.align,
        color: resolvePaint(project, node.style.color),
        alignContent: node.style.vertical_align === "middle" ? "center" : node.style.vertical_align === "bottom" ? "end" : "start",
      }}
    />
  );
}

/** Labelled, so it is easy to find: full screen preview, or back out of it. */
function FullscreenButton() {
  const mode = useFullscreen();
  const on = mode === "preview";
  return (
    <button className={`text-tool${on ? " on" : ""}`} data-testid="preview-fullscreen" title={on ? "Exit full screen (Esc)" : `Full screen preview (${MOD}+Shift+F)`} onClick={() => void toggleFullscreen("preview")}>
      {on ? <Minimize2 size={14} /> : <Maximize size={14} />}
      {on ? "Exit" : "Full screen"}
    </button>
  );
}

function StageRatio({ comp }: { comp: Composition }) {
  const sizes = { "16:9": [1920,1080], "9:16": [1080,1920], "4:5": [1080,1350], "1:1": [1080,1080] } as const;
  const selected = Object.entries(sizes).find(([, [w,h]]) => w * comp.stage.height === h * comp.stage.width)?.[0] ?? "";
  return <select aria-label="Canvas aspect ratio" data-testid="canvas-ratio" value={selected} onChange={(event) => {
    const ratio = event.target.value as keyof typeof sizes;
    const [width,height] = sizes[ratio];
    void useEditor.getState().edit("Change canvas aspect ratio", fitComposition(comp,width,height)).then((ok) => { if (ok) localStorage.setItem("layerstage.ratio." + comp.kind, ratio); });
  }}>{!selected && <option value="">Custom</option>}{Object.keys(sizes).map((ratio) => <option key={ratio}>{ratio}</option>)}</select>;
}

function Transport({ comp }: { comp: Composition }) {
  const tick = useEditor((s) => s.tick);
  const playing = useEditor((s) => s.playing);
  const rate = useEditor((s) => s.rate);
  const loop = useEditor((s) => s.loop);
  const safeArea = useEditor((s) => s.safeArea);
  const setTick = useEditor((s) => s.setTick);
  const setPlaying = useEditor((s) => s.setPlaying);
  const setLoop = useEditor((s) => s.setLoop);
  const setSafeArea = useEditor((s) => s.setSafeArea);
  if (comp.kind !== "video") {
    return (
      <div className="transport">
        <span className="tc muted">Still image · {comp.stage.width} × {comp.stage.height}</span>
        <div className="transport-mid" />
        <div className="transport-right">
          <IconButton icon={<Grid3x3 size={15} />} label="Safe area guides" active={safeArea} onClick={() => setSafeArea(!safeArea)} />
          <StageRatio comp={comp} /><FullscreenButton />
        </div>
      </div>
    );
  }
  const tpf = ticksPerFrame(comp.fps);
  return (
    <div className="transport">
      <span className="tc" data-testid="timecode">
        {formatTimecode(tick, comp.fps)} <span className="muted">/ {formatTimecode(comp.duration, comp.fps)}</span>
      </span>
      <div className="transport-mid">
        <IconButton icon={<SkipBack size={15} />} label="Go to start" shortcut="Home" onClick={() => setTick(0)} />
        <IconButton icon={<StepBack size={15} />} label="Previous frame" shortcut="←" onClick={() => setTick(tick - tpf)} />
        <IconButton className="play" testId="play" icon={playing ? <Pause size={17} /> : <Play size={17} />} label={playing ? "Pause" : "Play"} shortcut="Space" onClick={() => setPlaying(!playing)} />
        {playing && rate !== 1 && (
          <span className="rate-badge" data-testid="play-rate" title="J and L change speed and direction, K stops">
            {rate < 0 ? "◀ " : ""}
            {Math.abs(rate)}×
          </span>
        )}
        <IconButton icon={<StepForward size={15} />} label="Next frame" shortcut="→" onClick={() => setTick(tick + tpf)} />
        <IconButton icon={<SkipForward size={15} />} label="Go to end" shortcut="End" onClick={() => setTick(comp.duration - 1)} />
      </div>
      <div className="transport-right">
        <span className="muted small frame-info">
          frame {Math.floor(tick / tpf)} · {Math.round(comp.fps.num / comp.fps.den)} fps
        </span>
        <IconButton icon={<Repeat size={15} />} label="Loop playback" active={loop} onClick={() => setLoop(!loop)} />
        <IconButton icon={<Grid3x3 size={15} />} label="Safe area guides" active={safeArea} onClick={() => setSafeArea(!safeArea)} />
        <StageRatio comp={comp} /><FullscreenButton />
      </div>
    </div>
  );
}
