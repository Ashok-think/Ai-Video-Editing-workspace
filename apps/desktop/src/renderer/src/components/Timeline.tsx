import { useMusicBeats } from "../music-beats.ts";
import { dropMediaFiles } from "../drop-media.ts";
import { addAudio as dropAudio, addVideo as dropVideo, addImage as dropImage } from "@layerstage/edits";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Magnet,
  MousePointer2,
  Scissors,
  Trash2,
  ZoomIn,
  ZoomOut,
  Type,
  Image as ImageIcon,
  Square,
  GripVertical,
  Maximize2,
  Film,
  Music,
  Volume2,
  VolumeX,
  SquareSplitHorizontal,
  Undo2,
  Redo2,
  FlipHorizontal2,
  RotateCw,
} from "lucide-react";
import {
  TICKS_PER_SECOND,
  agentName,
  computeEditability,
  formatTimecode,
  isMediaNode,
  isVisualNode,
  resolveText,
  snapToFrame,
  ticksPerFrame,
  secondsToTicks,
  ticksToSeconds,
  type AudioNode,
  type Composition,
  type Node,
  type Project,
} from "@layerstage/core";
import { deleteNode, duplicateNode, keyTimes, keyedTransformOps, moveKeyframe, transformAt, refreshMotion, splitNode } from "@layerstage/edits";
import { FILM_STEP, filmFrame, onMediaUpdate, waveformOf } from "../media.ts";
import { useComposition, useEditor } from "../store.ts";
import { LevelBadge } from "../ui.tsx";
import { IconButton, useSize } from "./common.tsx";
import { useAssetUrl } from "./hooks.ts";

type VideoComp = Extract<Composition, { kind: "video" }>;

const HEAD_W = 190;
const RULER_H = 28;
/** Picture clips are tall, with a film strip, as in CapCut; text and shapes are slim; sound shows its waveform. */
const CLIP_HEAD = 17;
function rowHeight(node: Node): number {
  return node.type === "video" || node.type === "image" ? 64 : node.type === "audio" ? 44 : 34;
}

/** A length as CapCut writes it on a clip: hh:mm:ss:ff. */
function clipTimecode(ticks: number, fps: { num: number; den: number }) {
  const tc = formatTimecode(ticks, fps);
  const [mm, ss, ff] = tc.split(":").map(Number) as [number, number, number];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(mm / 60))}:${pad(mm % 60)}:${pad(ss)}:${pad(ff)}`;
}
const SNAP_PX = 7;

const TYPE_ICON: Record<Node["type"], React.ReactNode> = {
  text: <Type size={13} />,
  image: <ImageIcon size={13} />,
  rect: <Square size={13} />,
  video: <Film size={13} />,
  audio: <Music size={13} />,
};

/** Ruler labels as in CapCut: mm:ss on whole seconds, frames (10f) in between. */
function rulerLabel(seconds: number, fps: { num: number; den: number }): string {
  const whole = Math.round(seconds);
  if (Math.abs(seconds - whole) < 1e-4) return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
  return `${Math.round((seconds - Math.floor(seconds)) * (fps.num / fps.den))}f`;
}

/** Made by an AI agent (generated, or reconstructed from a flat file). */
export const isAiMade = (node: Node) => node.provenance.source === "agent" || node.provenance.source === "ai_reconstructed";

function nodeLabel(project: Project, node: Node) {
  if (node.type === "text") {
    try {
      return resolveText(project, node).replace(/\s+/g, " ");
    } catch {
      return node.name;
    }
  }
  return node.name;
}

/** Bottom panel: a multi-track timeline for video compositions and a layer stack for stills. */
export function BottomPanel() {
  const comp = useComposition();
  if (!comp) return null;
  return comp.kind === "video" ? <VideoTimeline comp={comp} /> : <LayerStack comp={comp} />;
}

function useLayerActions() {
  const project = useEditor((s) => s.project);
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  return {
    toggleHidden: (node: Node) => void edit(node.hidden ? `Show ${node.name}` : `Hide ${node.name}`, [node.hidden ? { op: "update_node", node_id: node.node_id, unset: ["hidden"] } : { op: "update_node", node_id: node.node_id, set: { hidden: true } }]),
    toggleLocked: (node: Node) => void edit(node.locked ? `Unlock ${node.name}` : `Lock ${node.name}`, [node.locked ? { op: "update_node", node_id: node.node_id, unset: ["locked"] } : { op: "update_node", node_id: node.node_id, set: { locked: true } }]),
    reorder: (node: Node, index: number) => void edit(`Reorder ${node.name}`, [{ op: "reorder_node", node_id: node.node_id, index }]),
    duplicate: (nodeId: string) => {
      if (!project) return;
      const r = duplicateNode(project, nodeId);
      if (r) void edit("Duplicate layer", r.ops).then((ok) => ok && select(r.id));
    },
    remove: (nodeId: string) => project && void edit("Delete layer", deleteNode(project, nodeId)),
    setVolume: (node: Node, volume: number) => void edit(`${volume === 0 ? "Mute" : "Unmute"} ${node.name}`, [{ op: "update_node", node_id: node.node_id, set: { volume } }]),
  };
}

/** One row header used by both views: drag to reorder, eye (or mute for audio), lock, editability. */
function LayerHeader({ project, comp, node, index, selected, onSelect, dragState, showBadges = false }: {
  showBadges?: boolean;
  project: Project;
  comp: Composition;
  node: Node;
  /** Position of the node in comp.nodes (bottom of the stack is 0). */
  index: number;
  selected: boolean;
  onSelect(additive: boolean): void;
  dragState: { from: number | undefined; setFrom(i: number | undefined): void; over: number | undefined; setOver(i: number | undefined): void };
}) {
  const actions = useLayerActions();
  const e = computeEditability(node);
  const shared = node.type === "text" && "variable" in node.text ? node.text.variable : undefined;
  return (
    <div
      className={`track-head${selected ? " selected" : ""}${node.hidden ? " is-hidden" : ""}${dragState.over === index ? " drop-target" : ""}`}
      data-testid={`layer-${node.node_id}`}
      onClick={(ev) => onSelect(ev.shiftKey || ev.ctrlKey || ev.metaKey)}
      draggable
      onDragStart={(ev) => {
        dragState.setFrom(index);
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", node.node_id);
      }}
      onDragOver={(ev) => {
        if (dragState.from === undefined) return;
        ev.preventDefault();
        dragState.setOver(index);
      }}
      onDragEnd={() => {
        dragState.setFrom(undefined);
        dragState.setOver(undefined);
      }}
      onDrop={(ev) => {
        ev.preventDefault();
        const from = dragState.from;
        dragState.setFrom(undefined);
        dragState.setOver(undefined);
        if (from === undefined || from === index) return;
        const moving = comp.nodes[from];
        if (moving) actions.reorder(moving, index);
      }}
      title={e.note}
    >
      <GripVertical size={12} className="grip" />
      <span className={`track-icon t-${node.type}`}>{TYPE_ICON[node.type]}</span>
      <span className="track-name">
        <span className="track-title">{node.name}</span>
        {isAiMade(node) && (
          <span className="ai-badge" data-testid={`ai-${node.node_id}`} title={`Made by ${agentName(node.provenance.actor ?? node.provenance.model)}. Exports say this was AI-assisted.`}>
            AI
          </span>
        )}
        {shared && <span className="shared-chip" title={`Shared copy: ${shared}`}>{shared}</span>}
      </span>
      {showBadges ? (
        <span className="track-badges">
          <LevelBadge level={e.container} compact prefix="Container" />
          <LevelBadge level={e.inner_content} compact prefix="Content" />
        </span>
      ) : (
        <span />
      )}
      {node.type === "video" && project.assets[node.asset_id]?.has_audio ? (
        <button className={`row-toggle${node.volume === 0 ? " on" : ""}`} data-testid={`mute-${node.node_id}`} aria-label={node.volume === 0 ? "Turn the clip's sound on" : "Mute the clip's sound"} onClick={(ev) => (ev.stopPropagation(), actions.setVolume(node, node.volume === 0 ? 1 : 0))}>
          {node.volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
      ) : null}
      {node.type === "audio" ? (
        <button className={`row-toggle${node.hidden ? " on" : ""}`} data-testid={`mute-${node.node_id}`} aria-label={node.hidden ? "Unmute track" : "Mute track"} onClick={(ev) => (ev.stopPropagation(), actions.toggleHidden(node))}>
          {node.hidden ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
      ) : (
        <button className={`row-toggle${node.hidden ? " on" : ""}`} aria-label={node.hidden ? "Show layer" : "Hide layer"} onClick={(ev) => (ev.stopPropagation(), actions.toggleHidden(node))}>
          {node.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      )}
      <button className={`row-toggle${node.locked ? " on" : ""}`} aria-label={node.locked ? "Unlock layer" : "Lock layer"} onClick={(ev) => (ev.stopPropagation(), actions.toggleLocked(node))}>
        {node.locked ? <Lock size={13} /> : <Unlock size={13} />}
      </button>
    </div>
  );
}

function LayerStack({ comp }: { comp: Extract<Composition, { kind: "image" }> }) {
  const project = useEditor((s) => s.project)!;
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const selectedIds = useEditor((s) => s.selectedNodeIds);
  const select = useEditor((s) => s.select);
  const actions = useLayerActions();
  const [from, setFrom] = useState<number>();
  const [over, setOver] = useState<number>();
  const nodes = [...comp.nodes].reverse();
  return (
    <div className="timeline layers-view" data-testid="layers">
      <div className="tl-toolbar">
        <span className="tl-title">Layers</span>
        <span className="muted small">{comp.nodes.length} layers · top of the list is in front · drag to reorder</span>
        <div className="tl-spacer" />
        <IconButton icon={<Copy size={14} />} label="Duplicate" shortcut="Ctrl+D" disabled={!selectedNodeId} onClick={() => selectedNodeId && actions.duplicate(selectedNodeId)} />
        <IconButton icon={<Trash2 size={14} />} label="Delete" shortcut="Del" disabled={!selectedNodeId} onClick={() => selectedNodeId && actions.remove(selectedNodeId)} />
      </div>
      <div className="layer-rows">
        {nodes.map((node, i) => (
          <div key={node.node_id} className="layer-row">
            <LayerHeader project={project} comp={comp} node={node} index={comp.nodes.length - 1 - i} selected={selectedIds.includes(node.node_id)} onSelect={(add) => select(node.node_id, add)} dragState={{ from, setFrom, over, setOver }} showBadges />
            <div className={`layer-preview t-${node.type}`} onClick={(ev) => select(node.node_id, ev.shiftKey || ev.ctrlKey || ev.metaKey)}>
              <span className="muted">{nodeLabel(project, node)}</span>
              {isVisualNode(node) && (
                <span className="muted small">
                  {Math.round(node.transform.width)}×{Math.round(node.transform.height)} at {Math.round(node.transform.x)}, {Math.round(node.transform.y)}
                </span>
              )}
            </div>
          </div>
        ))}
        {nodes.length === 0 && <p className="empty">This composition is empty. Add text, shapes or media from the left panel.</p>}
      </div>
    </div>
  );
}

interface ClipDrag {
  nodeId: string;
  mode: "move" | "trim-start" | "trim-end";
  startX: number;
  origStart: number;
  origDuration: number;
  start: number;
  duration: number;
  /** Media clips: where the clip starts in its source file, and how long that file is. */
  origSourceStart?: number;
  sourceDuration?: number;
}

function ImageStrip({ project, assetId }: { project: Project; assetId: string }) {
  const url = useAssetUrl(project, assetId);
  return url ? <span className="clip-strip film" style={{ backgroundImage: `url("${url}")` }} /> : null;
}

/** Frames of the part of the file a video clip plays, side by side (CapCut's film strip). */
function FilmStrip({ project, node, sourceStart, duration, width, height }: { project: Project; node: Extract<Node, { type: "video" }>; sourceStart: number; duration: number; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => onMediaUpdate(() => setVersion((v) => v + 1)), []);
  const asset = project.assets[node.asset_id];
  const aspect = asset?.width && asset.height ? asset.width / asset.height : 16 / 9;
  const w = Math.max(1, Math.min(4096, Math.round(width)));
  const h = Math.max(8, Math.round(height));
  const fileSeconds = asset?.duration ? ticksToSeconds(asset.duration) : Infinity;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const tileW = Math.max(18, h * aspect);
    for (let x0 = 0, i = 0; x0 < w; x0 += tileW, i++) {
      const seconds = Math.min(fileSeconds - FILM_STEP / 2, ticksToSeconds(sourceStart + ((x0 + tileW / 2) / w) * duration));
      const frame = filmFrame(project, node.asset_id, Math.max(0, seconds));
      if (frame) ctx.drawImage(frame, x0, 0, tileW, h);
      else {
        ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.09)";
        ctx.fillRect(x0, 0, tileW, h);
      }
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(Math.round(x0 + tileW) - 1, 0, 1, h);
    }
  }, [version, w, h, aspect, sourceStart, duration, project, node.asset_id, fileSeconds]);
  return <canvas ref={ref} className="clip-film" data-testid={`film-${node.node_id}`} style={{ width: w, height: h }} />;
}

/**
 * Waveform of the part of the source file a clip plays, shaped by its volume
 * and fades, so a fade or a gain change is visible on the clip itself.
 */
function ClipWaveform({ project, node, sourceStart, duration, width, height }: { project: Project; node: AudioNode | Extract<Node, { type: "video" }>; sourceStart: number; duration: number; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => onMediaUpdate(() => setVersion((v) => v + 1)), []);
  const wave = waveformOf(project, node.asset_id);
  const w = Math.max(1, Math.min(4096, Math.round(width)));
  const h = Math.max(6, Math.round(height));
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !wave) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(canvas).color;
    const fadeIn = node.type === "audio" ? Math.min(node.fade_in, duration) : 0;
    const fadeOut = node.type === "audio" ? Math.min(node.fade_out, duration) : 0;
    const mid = h / 2;
    for (let px = 0; px < w; px++) {
      const local = (px / w) * duration;
      const from = Math.floor(((sourceStart + local) / TICKS_PER_SECOND) * wave.rate);
      const to = Math.max(from + 1, Math.floor(((sourceStart + local + duration / w) / TICKS_PER_SECOND) * wave.rate));
      let peak = 0;
      for (let b = from; b < to && b < wave.peaks.length; b++) peak = Math.max(peak, wave.peaks[b]!);
      // Peaks are normalised per file; volume above 100% is drawn at full height.
      let gain = Math.min(1, node.volume);
      if (fadeIn > 0 && local < fadeIn) gain *= local / fadeIn;
      if (fadeOut > 0 && local > duration - fadeOut) gain *= (duration - local) / fadeOut;
      const amp = Math.max(0.5, peak * gain * (h / 2 - 1));
      ctx.fillRect(px, mid - amp, 1, amp * 2);
    }
  }, [wave, version, w, h, sourceStart, duration, node]);
  return <canvas ref={ref} className="clip-wave" data-testid={`wave-${node.node_id}`} data-ready={wave ? "1" : "0"} style={{ width: w, height: h }} />;
}

function VideoTimeline({ comp }: { comp: VideoComp }) {
  const project = useEditor((s) => s.project)!;
  const [showBeats, setShowBeats] = useState(false);
  const selectedMusic = useEditor((s) => s.selectedNodeId);
  const beats = useMusicBeats(project, comp, selectedMusic, showBeats);
  const tick = useEditor((s) => s.tick);
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const selectedIds = useEditor((s) => s.selectedNodeIds);
  const pxPerSecond = useEditor((s) => s.pxPerSecond);
  const snapping = useEditor((s) => s.snapping);
  const setTick = useEditor((s) => s.setTick);
  const setPlaying = useEditor((s) => s.setPlaying);
  const select = useEditor((s) => s.select);
  const edit = useEditor((s) => s.edit);
  const setZoom = useEditor((s) => s.setZoom);
  const setSnapping = useEditor((s) => s.setSnapping);
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const actions = useLayerActions();
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const canUndo = useEditor((s) => s.undoStack.length > 0);
  const canRedo = useEditor((s) => s.redoStack.length > 0);
  const [drag, setDrag] = useState<ClipDrag>();
  const selectedKeyframe = useEditor((s) => s.selectedKeyframe);
  const setSelectedKeyframe = useEditor((s) => s.setSelectedKeyframe);
  const [kfDrag, setKfDrag] = useState<{ nodeId: string; from: number; to: number; startX: number; duration: number; start: number }>();
  const [snapLine, setSnapLine] = useState<number>();
  const [scrubbing, setScrubbing] = useState(false);
  const [from, setFrom] = useState<number>();
  const [over, setOver] = useState<number>();
  const [bodyRef, body] = useSize<HTMLDivElement>();
  const scrollRef = useRef<HTMLDivElement>(null);

  const tpf = ticksPerFrame(comp.fps);
  const pxPerTick = pxPerSecond / TICKS_PER_SECOND;
  const contentWidth = Math.max(comp.duration * pxPerTick + 120, body.width - HEAD_W);
  const x = (t: number) => t * pxPerTick;
  // Picture tracks top of stack first, then sound tracks underneath, as in most editors.
  const indexed = comp.nodes.map((node, index) => ({ node, index }));
  const rows = [...indexed.filter((r) => r.node.type !== "audio").reverse(), ...indexed.filter((r) => r.node.type === "audio")];
  const nodes = rows.map((r) => r.node);
  // CapCut's main track: the picture layer at the back.
  const mainId = comp.nodes.find((n) => n.type === "video" || n.type === "image")?.node_id;

  // Fit the whole composition into view the first time it opens.
  const fittedFor = useRef<string>("");
  useEffect(() => {
    if (body.width > 0 && fittedFor.current !== comp.composition_id) {
      fittedFor.current = comp.composition_id;
      setZoom(((body.width - HEAD_W - 60) / comp.duration) * TICKS_PER_SECOND);
    }
  }, [body.width, comp.composition_id, comp.duration, setZoom]);

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const px = x(tick);
    if (px < el.scrollLeft || px > el.scrollLeft + el.clientWidth - HEAD_W - 40) el.scrollLeft = Math.max(0, px - 80);
  }, [tick]);

  const tickAt = (clientX: number) => {
    const el = scrollRef.current!;
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left - HEAD_W + el.scrollLeft;
    return Math.max(0, Math.min(comp.duration - 1, snapToFrame(px / pxPerTick, comp.fps)));
  };

  /** Snap candidates: playhead, 0, end and every other clip's edges. */
  const snapTargets = (exclude: string) => [0, comp.duration, tick, ...comp.nodes.filter((n) => n.node_id !== exclude).flatMap((n) => [n.timing?.start ?? 0, (n.timing?.start ?? 0) + (n.timing?.duration ?? comp.duration)])];
  const snapValue = (value: number, exclude: string): { value: number; line?: number } => {
    if (!snapping) return { value };
    let best: number | undefined;
    for (const t of snapTargets(exclude)) if (Math.abs(x(t) - x(value)) <= SNAP_PX && (best === undefined || Math.abs(t - value) < Math.abs(best - value))) best = t;
    return best === undefined ? { value } : { value: best, line: best };
  };

  /** A keyframe diamond: click selects it and moves the playhead there; drag moves it in time. */
  const beginKeyframe = (e: RPointerEvent, node: Node, at: number) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    select(node.node_id);
    setSelectedKeyframe({ nodeId: node.node_id, at });
    const start = node.timing?.start ?? 0;
    setTick(start + at);
    if (node.locked) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setKfDrag({ nodeId: node.node_id, from: at, to: at, startX: e.clientX, duration: node.timing?.duration ?? comp.duration, start });
  };
  const moveKeyframeDrag = (e: RPointerEvent) => {
    if (!kfDrag) return;
    const tpf = ticksPerFrame(comp.fps);
    const raw = kfDrag.from + (e.clientX - kfDrag.startX) / pxPerTick;
    const to = Math.max(0, Math.min(kfDrag.duration, Math.round(raw / tpf) * tpf));
    if (to !== kfDrag.to) {
      setKfDrag({ ...kfDrag, to });
      setTick(kfDrag.start + to);
    }
  };
  const endKeyframe = (e: RPointerEvent, node: Node) => {
    e.stopPropagation();
    const d = kfDrag;
    setKfDrag(undefined);
    if (!d || d.to === d.from) return;
    const ops = moveKeyframe(project, node.node_id, d.from, d.to);
    if (!ops.length) return useEditor.getState().setNotice({ kind: "info", text: "There is already a keyframe of the same property there." });
    void edit("Move keyframe", ops).then((ok) => ok && setSelectedKeyframe({ nodeId: node.node_id, at: d.to }));
  };

  const beginClip = (e: RPointerEvent, node: Node, mode: ClipDrag["mode"]) => {
    e.stopPropagation();
    // Shift, Ctrl or Cmd adds the clip to the selection (or takes it out) without dragging.
    if (e.shiftKey || e.ctrlKey || e.metaKey) return select(node.node_id, true);
    select(node.node_id);
    if (e.button !== 0) return;
    // Split tool: cut the clip where it was clicked.
    if (tool === "blade" && mode === "move" && !node.locked) {
      const r = splitNode(project, node.node_id, tickAt(e.clientX));
      if (r) void edit("Split", r.ops).then((ok) => ok && select(r.id));
      return;
    }
    if (node.locked) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const start = node.timing?.start ?? 0;
    const duration = node.timing?.duration ?? comp.duration;
    const media = isMediaNode(node) ? { origSourceStart: node.source_start, sourceDuration: project.assets[node.asset_id]?.duration } : {};
    setDrag({ nodeId: node.node_id, mode, startX: e.clientX, origStart: start, origDuration: duration, start, duration, ...media });
  };

  const moveClip = (e: RPointerEvent) => {
    if (!drag) return;
    const delta = snapToFrame((e.clientX - drag.startX) / pxPerTick, comp.fps);
    if (drag.mode === "move") {
      let start = Math.max(0, Math.min(drag.origStart + delta, comp.duration - drag.origDuration));
      const a = snapValue(start, drag.nodeId);
      const b = snapValue(start + drag.origDuration, drag.nodeId);
      let line: number | undefined;
      if (a.line !== undefined) ((start = a.value), (line = a.line));
      else if (b.line !== undefined) ((start = b.value - drag.origDuration), (line = b.line));
      start = Math.max(0, Math.min(start, comp.duration - drag.origDuration));
      setSnapLine(line);
      setDrag({ ...drag, start });
    } else if (drag.mode === "trim-end") {
      const s = snapValue(drag.origStart + drag.origDuration + delta, drag.nodeId);
      // A media clip cannot be stretched past the end of its file.
      const sourceEnd = drag.sourceDuration !== undefined ? drag.origStart + drag.sourceDuration - (drag.origSourceStart ?? 0) : Infinity;
      const end = Math.max(drag.origStart + tpf, Math.min(s.value, comp.duration, Math.floor(sourceEnd / tpf) * tpf));
      setSnapLine(s.value === end ? s.line : undefined);
      setDrag({ ...drag, duration: end - drag.origStart });
    } else {
      const s = snapValue(drag.origStart + delta, drag.nodeId);
      // Trimming the start of a media clip moves its in-point; it cannot go before the start of the file.
      const earliest = drag.origSourceStart !== undefined ? drag.origStart - drag.origSourceStart : 0;
      const start = Math.max(0, earliest, Math.min(s.value, drag.origStart + drag.origDuration - tpf));
      setSnapLine(s.value === start ? s.line : undefined);
      setDrag({ ...drag, start, duration: drag.origStart + drag.origDuration - start });
    }
  };

  // The trim handle and the clip both see the button go up; the drag ends once.
  const endedDrag = useRef<ClipDrag | undefined>(undefined);
  const endClip = (e?: RPointerEvent) => {
    const d = drag;
    if (d && endedDrag.current === d) return;
    endedDrag.current = d;
    setDrag(undefined);
    setSnapLine(undefined);
    if (!d) return;
    if (d.start === d.origStart && d.duration === d.origDuration) {
      // A plain click on a clip selects it and brings the playhead to the clicked point, as in CapCut.
      if (e && d.mode === "move") setTick(tickAt(e.clientX));
      return;
    }
    const node = comp.nodes.find((n) => n.node_id === d.nodeId);
    const sourceStart = d.mode === "trim-start" && d.origSourceStart !== undefined ? { source_start: d.origSourceStart + (d.start - d.origStart) } : {};
    // A trimmed clip keeps its Out animation at its new end.
    const motion = node && isVisualNode(node) && d.duration !== d.origDuration ? refreshMotion(comp, node, d.duration) : [];
    void edit(`${d.mode === "move" ? "Move in time" : "Trim"} (${node?.name ?? d.nodeId})`, [{ op: "update_node", node_id: d.nodeId, set: { timing: { start: d.start, duration: d.duration }, ...sourceStart } }, ...motion]);
  };

  const selectedAny = selectedNodeId ? comp.nodes.find((n) => n.node_id === selectedNodeId) : undefined;
  const selectedVisual = selectedAny && isVisualNode(selectedAny) && !selectedAny.locked ? selectedAny : undefined;
  const mirror = () => {
    if (!selectedVisual) return;
    void edit(`Mirror (${selectedVisual.name})`, [{ op: "update_node", node_id: selectedVisual.node_id, set: { transform: { flip_x: !selectedVisual.transform.flip_x } } }]);
  };
  const rotate = () => {
    if (!selectedVisual) return;
    const start = selectedVisual.timing?.start ?? 0;
    const at = Math.max(0, Math.min(snapToFrame(tick - start, comp.fps), selectedVisual.timing?.duration ?? comp.duration));
    const now = transformAt(selectedVisual, at).rotation;
    const next = ((((Math.round(now / 90) * 90 + 90 + 180) % 360) + 360) % 360) - 180;
    void edit(`Rotate (${selectedVisual.name})`, keyedTransformOps(selectedVisual, at, { rotation: next }));
  };

  const split = () => {
    if (!selectedNodeId) return;
    const r = splitNode(project, selectedNodeId, tick);
    if (r) void edit("Split at playhead", r.ops).then((ok) => ok && select(r.id));
    else useEditor.getState().setNotice({ kind: "info", text: "Move the playhead inside the selected clip to split it." });
  };

  // Ruler labels adapt to zoom.
  const seconds = ticksToSeconds(comp.duration);
  const fpsN = comp.fps.num / comp.fps.den;
  // Whole frames below a second, so labels read 00:01, 10f, 20f... as in CapCut.
  const frameSteps = [1, 2, 5, 10, 15].map((f) => f / fpsN).filter((s) => s < 1);
  const stepSec = [...frameSteps, 1, 2, 3, 5, 10, 15, 30, 60].find((s) => s * pxPerSecond >= 100) ?? 60;
  const marks: number[] = [];
  for (let i = 0; i * stepSec <= seconds + 1e-6; i++) marks.push(Math.round(i * stepSec * 10000) / 10000);
  const minor = Math.max(tpf, Math.round((stepSec * TICKS_PER_SECOND) / (stepSec >= 1 ? 5 : 2) / tpf) * tpf);

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom(pxPerSecond * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    }
  };

  return (
    <div className="timeline" data-testid="timeline" ref={bodyRef}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-layerstage-asset") || e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.currentTarget.dataset.assetDrop = "true"; } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) delete e.currentTarget.dataset.assetDrop; }}
      onDrop={(e) => {
        delete e.currentTarget.dataset.assetDrop;
        const id = e.dataTransfer.getData("application/x-layerstage-asset");
        if (!id && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void dropMediaFiles([...e.dataTransfer.files]); return; }
        const asset = project.assets[id];
        if (!asset || asset.kind === "font") return;
        e.preventDefault();
        try {
          const add = asset.kind === "audio" ? dropAudio : asset.kind === "video" ? dropVideo : dropImage;
          const inserted = add(project, comp, id, tick);
          void edit("Insert media at playhead", inserted.ops).then((ok) => { if (ok) select(inserted.id); });
        } catch (error) { useEditor.getState().setNotice({ kind: "error", text: (error as Error).message }); }
      }}>
      <div className="tl-toolbar">
        <IconButton icon={<Music size={14}/>} label="Show music beat markers" testId="beat-guide" active={showBeats} onClick={() => setShowBeats((value) => !value)}/>
        <IconButton icon={<MousePointer2 size={14} />} label="Select tool" shortcut="A" testId="tool-select" active={tool === "select"} onClick={() => setTool("select")} />
        <IconButton icon={<SquareSplitHorizontal size={14} />} label="Split tool: click a clip to cut it there" shortcut="B" testId="tool-blade" active={tool === "blade"} onClick={() => setTool(tool === "blade" ? "select" : "blade")} />
        <span className="vsep" />
        <IconButton icon={<Undo2 size={15} />} label="Undo" shortcut="Ctrl+Z" testId="tl-undo" disabled={!canUndo} onClick={() => void undo()} />
        <IconButton icon={<Redo2 size={15} />} label="Redo" shortcut="Ctrl+Shift+Z" testId="tl-redo" disabled={!canRedo} onClick={() => void redo()} />
        <span className="vsep" />
        <IconButton icon={<Scissors size={15} />} label="Split" shortcut="Ctrl+B" testId="split" disabled={!selectedNodeId} onClick={split} />
        <IconButton icon={<Trash2 size={15} />} label="Delete" shortcut="Del" testId="delete" disabled={!selectedNodeId} onClick={() => selectedNodeId && actions.remove(selectedNodeId)} />
        <IconButton icon={<Copy size={15} />} label="Duplicate" shortcut="Ctrl+D" disabled={!selectedNodeId} onClick={() => selectedNodeId && actions.duplicate(selectedNodeId)} />
        <span className="vsep" />
        <IconButton icon={<FlipHorizontal2 size={15} />} label="Mirror" testId="mirror" active={Boolean(selectedVisual?.transform.flip_x)} disabled={!selectedVisual} onClick={mirror} />
        <IconButton icon={<RotateCw size={15} />} label="Rotate 90°" testId="rotate" disabled={!selectedVisual} onClick={rotate} />
        <div className="tl-spacer" />
        <IconButton icon={<Magnet size={15} />} label="Auto snapping" shortcut="N" testId="snap" active={snapping} onClick={() => setSnapping(!snapping)} />
        <span className="vsep" />
        <span className="tc small" data-testid="timeline-timecode">
          {formatTimecode(tick, comp.fps)}
        </span>
        <span className="vsep" />
        <IconButton icon={<ZoomOut size={14} />} label="Zoom out" onClick={() => setZoom(pxPerSecond / 1.4)} />
        <input className="zoom" type="range" min={20} max={800} value={Math.round(pxPerSecond)} aria-label="Timeline zoom" onChange={(e) => setZoom(Number(e.target.value))} />
        <IconButton icon={<ZoomIn size={14} />} label="Zoom in" onClick={() => setZoom(pxPerSecond * 1.4)} />
        <IconButton icon={<Maximize2 size={14} />} label="Fit timeline" shortcut="Shift+Z" testId="fit-timeline" onClick={() => setZoom(((body.width - HEAD_W - 60) / comp.duration) * TICKS_PER_SECOND)} />
      </div>
      <div className="tl-scroll" ref={scrollRef} onWheel={onWheel}>
        <div
          className="tl-content"
          data-testid="tl-content"
          style={{ width: HEAD_W + contentWidth }}
          // As in CapCut: pressing anywhere on the tracks outside a clip moves the playhead there, and dragging scrubs.
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as Element).closest(".clip, .tl-head-cell, .tl-ruler-row")) return;
            const el = scrollRef.current;
            if (el && e.clientX - el.getBoundingClientRect().left < HEAD_W) return;
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            setScrubbing(true);
            setPlaying(false);
            setTick(tickAt(e.clientX));
          }}
          onPointerMove={(e) => scrubbing && setTick(tickAt(e.clientX))}
          onPointerUp={() => setScrubbing(false)}
          onPointerCancel={() => setScrubbing(false)}
        >
          <div className="tl-ruler-row" style={{ height: RULER_H }}>
            <div className="tl-corner" style={{ width: HEAD_W }}>
              <span className="muted small">
                {nodes.length} tracks · {comp.fps.num}/{comp.fps.den} fps
              </span>
            </div>
            <div
              className="tl-ruler"
              data-testid="ruler"
              style={{ width: contentWidth }}
              onPointerDown={(e) => {
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                setScrubbing(true);
                setPlaying(false);
                setTick(tickAt(e.clientX));
              }}
              onPointerMove={(e) => scrubbing && setTick(tickAt(e.clientX))}
              onPointerUp={() => setScrubbing(false)}
            >
              {Array.from({ length: Math.ceil(comp.duration / minor) + 1 }, (_, i) => (
                <span key={`m${i}`} className="minor-tick" style={{ left: x(i * minor) }} />
              ))}
              {marks.map((s) => (
                <span key={s} className="tick-mark" style={{ left: x(s * TICKS_PER_SECOND) }}>
                  {rulerLabel(s, comp.fps)}
                </span>
              ))}
              {beats.map((beat, index) => <span key={index} className={beat.strong ? "beat-marker strong" : "beat-marker"} data-testid="music-beat" style={{ left:x(beat.tick) }} title={formatTimecode(beat.tick, comp.fps)} />)}
              <span className="comp-end" style={{ left: x(comp.duration) }} />
            </div>
          </div>
          {rows.map(({ node, index }, i) => {
            const live = drag?.nodeId === node.node_id ? drag : undefined;
            const start = live ? live.start : (node.timing?.start ?? 0);
            const duration = live ? live.duration : (node.timing?.duration ?? comp.duration);
            const sourceStart = isMediaNode(node) ? (live?.origSourceStart !== undefined ? live.origSourceStart + (live.start - live.origStart) : node.source_start) : 0;
            const audible = node.type === "audio" || (node.type === "video" && project.assets[node.asset_id]?.has_audio === true);
            const selected = selectedIds.includes(node.node_id);
            const firstAudio = node.type === "audio" && rows[i - 1]?.node.type !== "audio";
            const rowH = rowHeight(node);
            const clipW = Math.max(6, x(duration));
            const picture = node.type === "video" || node.type === "image";
            const main = node.node_id === mainId;
            return (
              <div key={node.node_id} className={`tl-row t-${node.type}${selected ? " selected" : ""}${node.type === "audio" ? " audio-row" : ""}${firstAudio ? " first-audio" : ""}${main ? " main-track" : ""}`} style={{ height: rowH }}>
                <div className="tl-head-cell" style={{ width: HEAD_W }}>
                  <LayerHeader project={project} comp={comp} node={node} index={index} selected={selected} onSelect={(add) => select(node.node_id, add)} dragState={{ from, setFrom, over, setOver }} />
                </div>
                <div className="tl-lane" style={{ width: contentWidth }} onPointerDown={() => select(undefined)}>
                  <div
                    className={`clip t-${node.type}${node.locked ? " locked" : ""}${node.hidden ? " is-hidden" : ""}${selected ? " selected" : ""}${tool === "blade" ? " blade" : ""}`}
                    data-testid={`clip-${node.node_id}`}
                    style={{ left: x(start), width: Math.max(6, x(duration)) }}
                    onPointerDown={(e) => beginClip(e, node, "move")}
                    onPointerMove={moveClip}
                    onPointerUp={(e) => endClip(e)}
                    title={`${node.name}: ${ticksToSeconds(start).toFixed(2)}s to ${ticksToSeconds(start + duration).toFixed(2)}s`}
                  >
                    {picture && (
                      <span className="clip-body" style={{ top: CLIP_HEAD }}>
                        {node.type === "image" && <ImageStrip project={project} assetId={node.asset_id} />}
                        {node.type === "video" && <FilmStrip project={project} node={node} sourceStart={sourceStart} duration={duration} width={clipW} height={rowH - 6 - CLIP_HEAD} />}
                      </span>
                    )}
                    {node.type === "video" && audible && <ClipWaveform project={project} node={node} sourceStart={sourceStart} duration={duration} width={clipW} height={12} />}
                    {node.type === "audio" && <ClipWaveform project={project} node={node} sourceStart={sourceStart} duration={duration} width={clipW} height={rowH - 10 - 14} />}
                    <span className="clip-label">
                      {!picture && TYPE_ICON[node.type]}
                      {isAiMade(node) && (
                        <span className="ai-badge" title={`Made by ${agentName(node.provenance.actor ?? node.provenance.model)}`}>
                          AI
                        </span>
                      )}
                      <span className="clip-name">{node.type === "image" || node.type === "video" ? (project.assets[node.asset_id]?.path.split("/").pop() ?? node.name) : nodeLabel(project, node)}</span>
                      {isMediaNode(node) && node.volume !== 1 && <span className="clip-dur">{node.volume === 0 ? "muted" : `${Math.round(node.volume * 100)}%`}</span>}
                      <span className="clip-dur">{picture ? clipTimecode(duration, comp.fps) : `${ticksToSeconds(duration).toFixed(1)}s`}</span>
                    </span>
                    {node.type === "audio" && node.fade_in > 0 && <span className="fade fade-in" style={{ width: x(Math.min(node.fade_in, duration)) }} />}
                    {node.type === "audio" && node.fade_out > 0 && <span className="fade fade-out" style={{ width: x(Math.min(node.fade_out, duration)) }} />}
                    {isVisualNode(node) && node.motion?.in && <span className="motion-band in" style={{ width: Math.min(x(duration) / 2, x(secondsToTicks(node.motion.in.seconds))) }} title={`In: ${node.motion.in.preset}`} />}
                    {isVisualNode(node) && node.motion?.out && <span className="motion-band out" style={{ width: Math.min(x(duration) / 2, x(secondsToTicks(node.motion.out.seconds))) }} title={`Out: ${node.motion.out.preset}`} />}
                    {isVisualNode(node) &&
                      keyTimes(node.animations).map((at) => {
                        const shownAt = kfDrag?.nodeId === node.node_id && kfDrag.from === at ? kfDrag.to : at;
                        const props = (node.animations ?? []).filter((a) => a.keys.some((k) => k.at === at)).map((a) => a.property);
                        const on = selectedKeyframe?.nodeId === node.node_id && selectedKeyframe.at === at;
                        return (
                          <button
                            key={at}
                            className={`keyframe${on ? " on" : ""}`}
                            data-testid={`kf-${node.node_id}-${at}`}
                            style={{ left: x(shownAt) }}
                            title={`Keyframe at ${ticksToSeconds(at).toFixed(2)}s: ${props.join(", ")}. Drag to move, Delete to remove.`}
                            onPointerDown={(e) => beginKeyframe(e, node, at)}
                            onPointerMove={moveKeyframeDrag}
                            onPointerUp={(e) => endKeyframe(e, node)}
                          />
                        );
                      })}
                    <span className="trim trim-start" data-testid={`trim-start-${node.node_id}`} onPointerDown={(e) => beginClip(e, node, "trim-start")} onPointerMove={moveClip} onPointerUp={() => endClip()} />
                    <span className="trim trim-end" data-testid={`trim-end-${node.node_id}`} onPointerDown={(e) => beginClip(e, node, "trim-end")} onPointerMove={moveClip} onPointerUp={() => endClip()} />
                  </div>
                </div>
              </div>
            );
          })}
          <div className="tl-overlay" style={{ left: HEAD_W, width: contentWidth }}>
            <span className="playhead" style={{ left: x(tick) }}>
              <span className="playhead-cap" />
            </span>
            {snapLine !== undefined && <span className="snap-line" style={{ left: x(snapLine) }} />}
          </div>
        </div>
      </div>
    </div>
  );
}
