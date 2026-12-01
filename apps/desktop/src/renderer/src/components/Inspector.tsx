import { useEffect, useMemo, useState } from "react";
import type { SceneFrameResult } from "../../../shared/api.ts";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  Copy,
  Sparkles,
  Trash2,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpToLine,
  ArrowDownToLine,
  FoldVertical,
  Link2,
  Unlink2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Type,
  Image as ImageIcon,
  Square,
  Diamond,
  Film,
  Music,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  agentName,
  computeEditability,
  evaluateNode,
  isTokenRef,
  isVisualNode,
  type AudioNode,
  type ImageNode,
  type VideoNode,
  type VisualNode,
  secondsToTicks,
  snapToFrame,
  ticksPerFrame,
  ticksToSeconds,
  usageOf,
  sampleAnimation,
  type AnimatedProperty,
  type Composition,
  type FontRef,
  type Node,
  type PatchOp,
  type Project,
  type TextNode,
  TICKS_PER_SECOND,
} from "@layerstage/core";
import { layoutText, type Ctx2D } from "@layerstage/render";
import { paintResources } from "../assets.ts";
import {
  LOOKS,
  alignNodes,
  animateComposition,
  applyLook,
  circleFrameOps,
  deleteNodes,
  duplicateNodes,
  keyedTransformOps,
  mediaMaxDuration,
  neighbourKey,
  refreshMotion,
  removeKeyAt,
  setKeyAt,
  textStyleOps,
  transformAt,
  type Alignment,
  type KeyedProperty,
} from "@layerstage/edits";
import { AdjustSliders, LookSwatch } from "./Library.tsx";
import { useComposition, useEditor } from "../store.ts";
import { CommitTextArea, LevelBadge, NumberField, PaintField, Section, Segmented, TextField, paintHex } from "../ui.tsx";
import { IconButton } from "./common.tsx";
import { FontPicker } from "./FontPicker.tsx";
import { EditTabs, MotionPanel } from "./EditTabs.tsx";

type NodeSet = Extract<PatchOp, { op: "update_node" }>["set"];

function compName(project: Project, id: string) {
  return project.compositions.find((c) => c.composition_id === id)?.name ?? id;
}

const TYPE_ICON = { text: <Type size={14} />, image: <ImageIcon size={14} />, rect: <Square size={14} />, video: <Film size={14} />, audio: <Music size={14} /> };

export function Inspector() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const selectedIds = useEditor((s) => s.selectedNodeIds);
  if (!project || !comp) return <aside className="inspector" />;
  const node = selectedNodeId ? comp.nodes.find((n) => n.node_id === selectedNodeId) : undefined;
  const many = comp.nodes.filter((n) => selectedIds.includes(n.node_id));
  if (many.length > 1)
    return (
      <aside className="inspector" data-testid="inspector">
        <div className="panel-head">
          <h2>Inspector</h2>
        </div>
        <div className="inspector-scroll">
          <MultiInspector project={project} nodes={many} />
        </div>
      </aside>
    );
  return (
    <aside className="inspector" data-testid="inspector">
      <div className="panel-head">
        <h2>Inspector</h2>
      </div>
      <div className="inspector-scroll">{node ? <NodeInspector project={project} comp={comp} node={node} /> : <CompositionInspector project={project} comp={comp} />}</div>
    </aside>
  );
}

/** Several layers selected with Shift-click: line them up, or change them together. */
function MultiInspector({ project, nodes }: { project: Project; nodes: Node[] }) {
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  const ids = nodes.map((n) => n.node_id);
  const align = (label: string, how: Alignment) => {
    const ops = alignNodes(project, ids, how);
    if (ops.length) void edit(`${label} (${nodes.length} layers)`, ops);
  };
  const allHidden = nodes.every((n) => n.hidden);
  const allLocked = nodes.every((n) => n.locked);
  const flag = (key: "hidden" | "locked", on: boolean, label: string) =>
    void edit(`${label} ${nodes.length} layers`, nodes.map((n) => (on ? { op: "update_node" as const, node_id: n.node_id, set: { [key]: true } } : { op: "update_node" as const, node_id: n.node_id, unset: [key] })));
  const visual = nodes.filter((n) => n.type !== "audio").length;
  const texts = nodes.filter((n): n is Extract<Node, { type: "text" }> => n.type === "text" && !n.locked);
  return (
    <div data-testid="multi-inspector">
      <div className="node-head">
        <div className="node-title">
          <strong>{nodes.length} layers selected</strong>
          <span className="muted small">{nodes.map((n) => n.name).join(", ")}</span>
        </div>
      </div>
      {visual > 0 && (
        <Section title="Align">
          <div className="align-row">
            <IconButton testId="multi-align-left" icon={<AlignStartVertical size={14} />} label="Align left edges" onClick={() => align("Align left", "left")} />
            <IconButton icon={<AlignCenterVertical size={14} />} label="Align centres" onClick={() => align("Align centre", "center")} />
            <IconButton icon={<AlignEndVertical size={14} />} label="Align right edges" onClick={() => align("Align right", "right")} />
            <span className="vsep" />
            <IconButton icon={<AlignStartHorizontal size={14} />} label="Align top edges" onClick={() => align("Align top", "top")} />
            <IconButton icon={<AlignCenterHorizontal size={14} />} label="Align middles" onClick={() => align("Align middle", "middle")} />
            <IconButton icon={<AlignEndHorizontal size={14} />} label="Align bottom edges" onClick={() => align("Align bottom", "bottom")} />
            <span className="vsep" />
            <IconButton icon={<AlignHorizontalSpaceAround size={14} />} label="Space evenly across (3 or more)" disabled={visual < 3} onClick={() => align("Distribute", "distribute-x")} />
            <IconButton testId="multi-distribute-y" icon={<AlignVerticalSpaceAround size={14} />} label="Space evenly down (3 or more)" disabled={visual < 3} onClick={() => align("Distribute", "distribute-y")} />
          </div>
          <p className="panel-note">Lines them up with the box around them. Locked layers stay put.</p>
        </Section>
      )}
      {texts.length > 0 && (
        <Section title={`Text (${texts.length} layer${texts.length === 1 ? "" : "s"})`} testId="multi-text">
          <FontPicker
            testId="multi-font"
            value={texts[0]!.style.font}
            mixed={new Set(texts.map((t) => JSON.stringify(t.style.font))).size > 1}
            onPick={(font) => void edit(`Font (${texts.length} layers)`, textStyleOps(project, texts, { font }))}
          />
          <PaintField project={project} label="Colour" testId="multi-color" value={texts[0]!.style.color} onCommit={(color) => void edit(`Text colour (${texts.length} layers)`, textStyleOps(project, texts, { color }))} />
          <div className="row-actions">
            <button className="btn small" onClick={() => void edit(`Bigger text (${texts.length} layers)`, textStyleOps(project, texts, { size_scale: 1.1 }))}>A+</button>
            <button className="btn small" onClick={() => void edit(`Smaller text (${texts.length} layers)`, textStyleOps(project, texts, { size_scale: 1 / 1.1 }))}>A−</button>
            <button className="btn small" onClick={() => void edit(`Capitals (${texts.length} layers)`, textStyleOps(project, texts, { text_case: texts.every((t) => t.style.text_case === "upper") ? "none" : "upper" }))}>Aa</button>
          </div>
        </Section>
      )}
      <Section title="Layers">
        <div className="row-actions">
          <button className="btn small" onClick={() => flag("hidden", !allHidden, allHidden ? "Show" : "Hide")}>
            {allHidden ? <Eye size={13} /> : <EyeOff size={13} />} {allHidden ? "Show all" : "Hide all"}
          </button>
          <button className="btn small" onClick={() => flag("locked", !allLocked, allLocked ? "Unlock" : "Lock")}>
            {allLocked ? <Unlock size={13} /> : <Lock size={13} />} {allLocked ? "Unlock all" : "Lock all"}
          </button>
          <button
            className="btn small"
            data-testid="multi-duplicate"
            onClick={() => {
              const r = duplicateNodes(project, ids);
              if (r.ops.length) void edit(`Duplicate ${r.ids.length} layers`, r.ops).then((ok) => ok && (select(r.ids[0]), r.ids.slice(1).forEach((id) => select(id, true))));
            }}
          >
            <Copy size={13} /> Duplicate
          </button>
          <button className="btn small" data-testid="multi-delete" onClick={() => void edit(`Delete ${nodes.length} layers`, deleteNodes(project, ids))}>
            <Trash2 size={13} /> Delete
          </button>
        </div>
        <p className="panel-note">Shift-click or {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}-click a layer to add it or take it out. Arrow keys move them together.</p>
      </Section>
    </div>
  );
}

function NodeInspector({ project, comp, node }: { project: Project; comp: Composition; node: Node }) {
  const edit = useEditor((s) => s.edit);
  const e = computeEditability(node);
  const update = (label: string, set: NodeSet) => edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set }]);
  return (
    <>
      <div className="node-head" data-testid="node-section">
        <span className={`node-icon t-${node.type}`}>{TYPE_ICON[node.type]}</span>
        <div className="node-title">
          <TextField value={node.name} onCommit={(v) => v.trim() && void update("Rename", { name: v.trim() })} />
          <span className="muted small">
            {node.type} · {node.node_id}
          </span>
        </div>
        <IconButton icon={node.hidden ? <EyeOff size={14} /> : <Eye size={14} />} label={node.hidden ? "Show layer" : "Hide layer"} onClick={() => void edit(node.hidden ? `Show ${node.name}` : `Hide ${node.name}`, [node.hidden ? { op: "update_node", node_id: node.node_id, unset: ["hidden"] } : { op: "update_node", node_id: node.node_id, set: { hidden: true } }])} />
        <IconButton icon={node.locked ? <Lock size={14} /> : <Unlock size={14} />} label={node.locked ? "Unlock layer" : "Lock layer"} active={node.locked} onClick={() => void edit(node.locked ? `Unlock ${node.name}` : `Lock ${node.name}`, [node.locked ? { op: "update_node", node_id: node.node_id, unset: ["locked"] } : { op: "update_node", node_id: node.node_id, set: { locked: true } }])} />
      </div>
      <div className="editability" data-testid="editability">
        <LevelBadge level={e.container} prefix="Container" />
        <LevelBadge level={e.inner_content} prefix="Content" />
        <p>{e.note}</p>
        {(node.provenance.source === "agent" || node.provenance.source === "ai_reconstructed") && (
          <p className="made-by" data-testid="made-by">
            <span className="ai-badge">AI</span> Made by {agentName(node.provenance.actor ?? node.provenance.model)}
            {node.provenance.tool ? ` with ${node.provenance.tool}` : ""}. Exports say so in their metadata.
          </p>
        )}
      </div>

      <EditTabs node={node} comp={comp}>
        {(tab) => (
          <>
            {tab === "text" && node.type === "text" && (
              <>
                <TextSections project={project} comp={comp} node={node} />
                <TextEffectsSection project={project} node={node} />
              </>
            )}
            {tab === "video" && node.type === "video" && <SceneSection node={node} />}
            {tab === "video" && node.type === "video" && <MediaSection project={project} comp={comp} node={node} update={update} part="video" />}
            {tab === "video" && node.type === "video" && <FrameSection project={project} comp={comp} node={node} update={update} />}
            {tab === "audio" && node.type === "video" && <MediaSection project={project} comp={comp} node={node} update={update} part="volume" />}
            {tab === "audio" && node.type === "audio" && <MediaSection project={project} comp={comp} node={node} update={update} />}
            {tab === "image" && node.type === "image" && (
              <Section title="Image">
                <label className="field">
                  <span className="field-label">Source</span>
                  <select value={node.asset_id} onChange={(ev) => void update("Replace image", { asset_id: ev.target.value })}>
                    {Object.entries(project.assets)
                      .filter(([, a]) => a.kind === "image")
                      .map(([id, a]) => (
                        <option key={id} value={id}>
                          {id} · {a.width}×{a.height}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="field">
                  <span className="field-label">Fit</span>
                  <Segmented value={node.fit} onChange={(fit) => void update("Fit", { fit })} options={[{ value: "contain", label: "Contain" }, { value: "cover", label: "Cover" }, { value: "fill", label: "Stretch" }]} />
                </div>
              </Section>
            )}
            {tab === "image" && node.type === "image" && <FrameSection project={project} comp={comp} node={node} update={update} />}
            {tab === "shape" && node.type === "rect" && (
              <Section title="Fill and shape">
                <PaintField project={project} label="Fill" value={node.fill} onCommit={(fill) => void update("Fill", { fill })} testId="rect-fill" />
                <div className="grid2">
                  <NumberField label="R" title="Corner radius" value={node.radius} min={0} onCommit={(v) => void update("Corner radius", { radius: Math.max(0, v) })} suffix="px" />
                  <NumberField label="S" title="Stroke width (0 = none)" value={node.stroke?.width ?? 0} min={0} onCommit={(v) => void (v > 0 ? update("Stroke", { stroke: { paint: node.stroke?.paint ?? "#000000", width: v } }) : edit(`Remove stroke (${node.name})`, [{ op: "update_node", node_id: node.node_id, unset: ["stroke"] }]))} suffix="px" />
                </div>
                {node.stroke && <PaintField project={project} label="Stroke" value={node.stroke.paint} onCommit={(paint) => void update("Stroke colour", { stroke: { ...node.stroke!, paint } })} />}
              </Section>
            )}
            {/* Position, size and timing sit in the layer's first tab, like CapCut's "Basic" settings. */}
            {isVisualNode(node) && ["text", "video", "image", "shape"].includes(tab) && <TransformSection comp={comp} node={node} update={update} />}
            {comp.kind === "video" && (["text", "video", "image", "shape"].includes(tab) || (node.type === "audio" && tab === "audio")) && <TimingSection project={project} comp={comp} node={node} />}
            {tab === "adjust" && (node.type === "image" || node.type === "video") && <AdjustTab project={project} comp={comp} node={node} />}
            {tab === "animation" && comp.kind === "video" && isVisualNode(node) && (
              <>
                <MotionPanel comp={comp} node={node} />
                <AnimationSection comp={comp} node={node} />
              </>
            )}
          </>
        )}
      </EditTabs>
    </>
  );
}

const secs = (t: number) => Math.round(ticksToSeconds(t) * 100) / 100;

/** A range input that makes one edit when released, not one per pixel dragged. */
function CommitSlider({ value, min, max, label, testId, onCommit }: { value: number; min: number; max: number; label: string; testId?: string; onCommit(v: number): void }) {
  const [draft, setDraft] = useState<number>();
  const commit = () => {
    if (draft !== undefined && draft !== value) onCommit(draft);
    setDraft(undefined);
  };
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={1}
      value={draft ?? value}
      aria-label={label}
      data-testid={testId}
      onChange={(ev) => setDraft(Number(ev.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
    />
  );
}

/**
 * Circle or rounded frame around a photo or clip: the mask, border, shadow, and zoom and pan of the picture
 * inside it. Preview and export paint it with the same code. On a video it lasts as long as the clip.
 */
function FrameSection({ project, comp, node, update }: { project: Project; comp: Composition; node: ImageNode | VideoNode; update(label: string, set: NodeSet): unknown }) {
  const edit = useEditor((s) => s.edit);
  const frame = node.frame;
  const shape = frame?.shape ?? "none";
  const set = (label: string, next: Partial<NonNullable<ImageNode["frame"]>>) => frame && void update(label, { frame: { ...frame, ...next } });
  const pick = (value: "none" | "circle" | "rounded") => {
    if (value === "none") return void edit(`Remove frame (${node.name})`, [{ op: "update_node", node_id: node.node_id, unset: ["frame"] }]);
    if (value === "circle") return void edit(`Circle frame (${node.name})`, circleFrameOps(project, comp, [node.node_id]));
    const radius = frame?.radius ?? Math.round(Math.min(node.transform.width, node.transform.height) / 8);
    void update("Rounded frame", { frame: { ...(frame ?? {}), shape: "rounded", radius } });
  };
  return (
    <Section title="Frame" testId="frame-section">
      <div className="field">
        <span className="field-label">Shape</span>
        <Segmented
          testId="frame-shape"
          value={shape}
          onChange={pick}
          options={[
            { value: "none", label: "None" },
            { value: "circle", label: "Circle", title: "Round mask; the box becomes a square" },
            { value: "rounded", label: "Rounded", title: "Rounded corners" },
          ]}
        />
      </div>
      {frame && (
        <>
          {frame.shape === "rounded" && <NumberField label="R" title="Corner radius" value={frame.radius ?? 0} min={0} onCommit={(v) => set("Frame radius", { radius: Math.max(0, v) })} suffix="px" testId="frame-radius" />}
          <div className="grid2">
            <NumberField
              label="B"
              title="Border width (0 = none)"
              value={frame.border?.width ?? 0}
              min={0}
              max={500}
              testId="frame-border-width"
              suffix="px"
              onCommit={(v) => {
                if (v > 0) return set("Frame border", { border: { paint: frame.border?.paint ?? "#ffffff", width: v } });
                const { border: _border, ...rest } = frame;
                void update("Remove frame border", { frame: rest });
              }}
            />
            <label className="field check" title="Soft shadow under the frame">
              <input
                type="checkbox"
                data-testid="frame-shadow"
                checked={!!frame.shadow}
                onChange={(ev) => {
                  if (ev.target.checked) return set("Frame shadow", { shadow: { paint: "#00000080", blur: Math.round(comp.stage.width / 40), x: 0, y: Math.round(comp.stage.width / 120) } });
                  const { shadow: _shadow, ...rest } = frame;
                  void update("Remove frame shadow", { frame: rest });
                }}
              />
              <span>Shadow</span>
            </label>
          </div>
          {frame.border && <PaintField project={project} label="Border" value={frame.border.paint} onCommit={(paint) => set("Frame border colour", { border: { ...frame.border!, paint } })} testId="frame-border-colour" />}
          {frame.shadow && <NumberField label="Blur" title="Shadow softness" value={frame.shadow.blur} min={0} max={200} onCommit={(v) => set("Frame shadow blur", { shadow: { ...frame.shadow!, blur: Math.max(0, v) } })} suffix="px" />}
          <label className="field">
            <span className="field-label">Zoom {Math.round((frame.zoom ?? 1) * 100)}%</span>
            <CommitSlider label="Zoom inside the frame" testId="frame-zoom" value={Math.round((frame.zoom ?? 1) * 100)} min={100} max={400} onCommit={(v) => set("Frame zoom", { zoom: v / 100 })} />
          </label>
          {(frame.zoom ?? 1) > 1 && (
            <>
              <label className="field">
                <span className="field-label">Left / right</span>
                <CommitSlider label="Show more of the left or right" testId="frame-pan-x" value={Math.round((frame.pan_x ?? 0) * 100)} min={-100} max={100} onCommit={(v) => set("Frame position", { pan_x: v / 100 })} />
              </label>
              <label className="field">
                <span className="field-label">Up / down</span>
                <CommitSlider label="Show more of the top or bottom" testId="frame-pan-y" value={Math.round((frame.pan_y ?? 0) * 100)} min={-100} max={100} onCommit={(v) => set("Frame position", { pan_y: v / 100 })} />
              </label>
            </>
          )}
          <p className="panel-note">Move and resize the frame on the canvas. Zoom and the sliders choose which part of the {node.type === "video" ? "clip" : "picture"} shows inside it.</p>
        </>
      )}
    </Section>
  );
}

/** Source, trim, volume and (for audio) role and fades of a video or audio clip. */
/** `part`: "video" leaves out the volume (it has its own Audio tab), "volume" shows only the sound. */
function MediaSection({ project, comp, node, update, part = "all" }: { project: Project; comp: Composition; node: VideoNode | AudioNode; update(label: string, set: NodeSet): unknown; part?: "all" | "video" | "volume" }) {
  const asset = project.assets[node.asset_id];
  const sourceLength = asset?.duration;
  const frame = comp.kind === "video" ? ticksPerFrame(comp.fps) : 1;
  const length = node.timing?.duration ?? (comp.kind === "video" ? comp.duration : 0);
  const toFrame = (t: number) => (comp.kind === "video" ? snapToFrame(t, comp.fps) : Math.round(t));
  const volumePct = Math.round(node.volume * 100);
  const setVolume = (pct: number) => void update("Volume", { volume: Math.min(2, Math.max(0, Math.round(pct) / 100)) });
  const volume = (
    <div className="field volume-field">
      <span className="field-label">Volume</span>
      <CommitSlider value={volumePct} min={0} max={200} label="Volume" testId="media-volume-slider" onCommit={setVolume} />
      <NumberField testId="media-volume" label="" value={volumePct} min={0} max={200} suffix="%" onCommit={setVolume} />
    </div>
  );
  if (part === "volume")
    return (
      <Section title="Sound" testId="media-sound">
        {asset?.has_audio === false ? <p className="panel-note">This video file has no sound track.</p> : volume}
        <div className="row-actions">
          <button className="btn small" data-testid="media-mute" onClick={() => setVolume(node.volume > 0 ? 0 : 100)}>
            {node.volume > 0 ? "Mute" : "Unmute"}
          </button>
        </div>
        <p className="panel-note">For music and voice-overs, add them in the Audio tab of the library; they get their own fades.</p>
      </Section>
    );
  return (
    <Section title={node.type === "video" ? "Video" : "Audio"} testId="media-section">
      <label className="field">
        <span className="field-label">Source</span>
        <select value={node.asset_id} data-testid="media-source" onChange={(ev) => void update(node.type === "video" ? "Replace video" : "Replace audio", { asset_id: ev.target.value, source_start: 0 })}>
          {Object.entries(project.assets)
            .filter(([, a]) => a.kind === node.type)
            .map(([id, a]) => (
              <option key={id} value={id}>
                {id}
                {a.duration ? ` · ${secs(a.duration).toFixed(1)}s` : ""}
                {a.width ? ` · ${a.width}×${a.height}` : ""}
              </option>
            ))}
        </select>
      </label>
      <div className="grid2">
        <NumberField
          testId="media-source-start"
          label="From"
          title="Where in the file this clip starts"
          value={secs(node.source_start)}
          step={0.1}
          precision={2}
          min={0}
          suffix="s"
          onCommit={(v) => {
            const max = sourceLength !== undefined ? Math.max(0, sourceLength - frame) : Infinity;
            const start = Math.max(0, Math.min(toFrame(secondsToTicks(v)), max));
            // Keep the clip inside the file: shorten it if the new in-point leaves too little.
            const room = sourceLength !== undefined ? Math.floor((sourceLength - start) / frame) * frame : Infinity;
            void update("Trim source", length > room && node.timing ? { source_start: start, timing: { ...node.timing, duration: Math.max(frame, room) } } : { source_start: start });
          }}
        />
        <span className="muted small media-length">{sourceLength !== undefined ? `File ${secs(sourceLength).toFixed(2)}s` : "Length unknown"}</span>
      </div>
      {part === "all" && volume}
      {node.type === "video" && (
        <div className="row-actions">
          <ReplaceFileButton project={project} comp={comp} node={node} />
        </div>
      )}
      {node.type === "video" && (
        <div className="field">
          <span className="field-label">Fit</span>
          <Segmented value={node.fit} onChange={(fit) => void update("Fit", { fit })} options={[{ value: "contain", label: "Contain" }, { value: "cover", label: "Cover" }, { value: "fill", label: "Stretch" }]} />
        </div>
      )}
      {node.type === "video" && part === "all" && asset?.has_audio === false && <p className="panel-note">This file has no sound track.</p>}
      {node.type === "audio" && (
        <>
          <div className="field">
            <span className="field-label">Role</span>
            <Segmented value={node.role} onChange={(role) => void update("Audio role", { role })} options={[{ value: "music", label: "Music" }, { value: "sfx", label: "Effect" }, { value: "voice", label: "Voice" }]} />
          </div>
          {node.role === "music" && <label className="field"><input type="checkbox" checked={Boolean(node.duck_under_voice)} onChange={(event) => void update("Duck music under narration", { duck_under_voice: event.target.checked })} />Lower music during narration</label>}
          <div className="grid2">
            <NumberField
              testId="media-fade-in"
              label="Fade in"
              value={secs(node.fade_in)}
              step={0.1}
              precision={2}
              min={0}
              suffix="s"
              onCommit={(v) => void update("Fade in", { fade_in: Math.max(0, Math.min(toFrame(secondsToTicks(v)), length - node.fade_out)) })}
            />
            <NumberField
              testId="media-fade-out"
              label="Fade out"
              value={secs(node.fade_out)}
              step={0.1}
              precision={2}
              min={0}
              suffix="s"
              onCommit={(v) => void update("Fade out", { fade_out: Math.max(0, Math.min(toFrame(secondsToTicks(v)), length - node.fade_in)) })}
            />
          </div>
        </>
      )}
    </Section>
  );
}

/** Colour settings of one picture or clip: quick filters and CapCut's Adjust sliders. */
function AdjustTab({ project, comp, node }: { project: Project; comp: Composition; node: ImageNode | VideoNode }) {
  const edit = useEditor((s) => s.edit);
  const current = node.adjust?.look;
  const look = (id: string | undefined, label: string) => void edit(`Filter ${label} (${node.name})`, applyLook(project, { composition_id: comp.composition_id, node_ids: [node.node_id] }, id));
  return (
    <>
      <Section title="Filter" testId="adjust-filter">
        <div className="look-grid small">
          <button className={`look-tile${!current ? " on" : ""}`} data-testid="node-look-none" onClick={() => look(undefined, "none")}>
            <LookSwatch />
            <span>None</span>
          </button>
          {LOOKS.map((l) => (
            <button key={l.id} className={`look-tile${current === l.id ? " on" : ""}`} data-testid={`node-look-${l.id}`} title={l.description} onClick={() => look(l.id, l.label)}>
              <LookSwatch look={l} />
              <span>{l.label}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Adjust" testId="adjust-section">
        <AdjustSliders
          testId="node-adjust"
          value={node.adjust}
          onCommit={(adjust) => void edit(`Adjust (${node.name})`, [Object.keys(adjust).length ? { op: "update_node", node_id: node.node_id, set: { adjust } } : { op: "update_node", node_id: node.node_id, unset: ["adjust"] }])}
        />
        <p className="panel-note">Only this {node.type === "video" ? "clip" : "picture"} changes. To grade everything, use Filters or Adjust in the library.</p>
      </Section>
    </>
  );
}

const KEY_LABEL: Record<KeyedProperty, string> = { x: "X", y: "Y", rotation: "Rotation", opacity: "Opacity", scale: "Scale" };

/**
 * CapCut's keyframe controls next to a property: ◇ adds a key at the playhead
 * (◆ when there is one: click to remove it), and < > jump to the previous or next key.
 */
function KeyButtons({ node, property, keying, value }: { node: VisualNode; property: KeyedProperty; keying: Keying; value: number }) {
  const edit = useEditor((s) => s.edit);
  const setTick = useEditor((s) => s.setTick);
  const anim = node.animations?.find((a) => a.property === property);
  const here = keying.inRange && anim?.keys.some((k) => k.at === keying.local);
  const prev = neighbourKey(node.animations, property, keying.local, -1);
  const next = neighbourKey(node.animations, property, keying.local, 1);
  const go = (at: number | undefined) => at !== undefined && setTick(keying.start + at);
  const toggle = () =>
    void edit(`${here ? "Remove" : "Add"} ${KEY_LABEL[property]} keyframe (${node.name})`, [
      { op: "set_animations", node_id: node.node_id, animations: here ? removeKeyAt(node.animations, property, keying.local) : setKeyAt(node.animations, property, keying.local, value) },
    ]);
  return (
    <span className={`key-buttons${anim ? " on" : ""}`}>
      {anim && (
        <button className="key-nav" data-testid={`key-prev-${property}`} aria-label={`Previous ${KEY_LABEL[property]} keyframe`} disabled={prev === undefined} onClick={() => go(prev)}>
          <ChevronLeft size={11} />
        </button>
      )}
      <button className={`key-toggle${here ? " here" : ""}`} data-testid={`key-${property}`} aria-label={here ? `Remove ${KEY_LABEL[property]} keyframe` : `Add ${KEY_LABEL[property]} keyframe at the playhead`} title={here ? "Remove this keyframe" : "Add a keyframe at the playhead"} disabled={!keying.inRange} onClick={toggle}>
        <Diamond size={11} fill={here ? "currentColor" : "none"} />
      </button>
      {anim && (
        <button className="key-nav" data-testid={`key-next-${property}`} aria-label={`Next ${KEY_LABEL[property]} keyframe`} disabled={next === undefined} onClick={() => go(next)}>
          <ChevronRight size={11} />
        </button>
      )}
    </span>
  );
}

type Keying = { start: number; local: number; inRange: boolean };

/** Where the playhead is inside the layer, for keyframes. Undefined in stills. */
function useKeying(comp: Composition, node: VisualNode): Keying | undefined {
  const tick = useEditor((s) => s.tick);
  if (comp.kind !== "video") return undefined;
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  return { start, local: Math.max(0, Math.min(snapToFrame(tick - start, comp.fps), duration)), inRange: tick >= start && tick < start + duration };
}

function TransformSection({ comp, node, update }: { comp: Composition; node: VisualNode; update(label: string, set: NodeSet): unknown }) {
  const edit = useEditor((s) => s.edit);
  const keying = useKeying(comp, node);
  // In a video the fields show the value at the playhead; keyframed ones set a key there.
  const t = keying ? transformAt(node, keying.local) : node.transform;
  const W = comp.stage.width;
  const H = comp.stage.height;
  const setT = (label: string, set: Partial<typeof t>) => {
    const ops = keyedTransformOps(node, keying?.local, set);
    if (ops.length) void edit(`${label} (${node.name})`, ops);
  };
  const align = setT;
  const scaleAnim = node.animations?.find((a) => a.property === "scale");
  const scalePct = Math.round((scaleAnim && keying ? sampleAnimation(scaleAnim, keying.local) : 1) * 100);
  const setScale = (pct: number) => {
    const v = Math.max(0.01, Math.min(10, pct / 100));
    if (keying) void edit(`Scale (${node.name})`, [{ op: "set_animations", node_id: node.node_id, animations: setKeyAt(node.animations, "scale", keying.local, v) }]);
  };
  const keyed = (p: KeyedProperty, value: number) => (keying ? <KeyButtons node={node} property={p} keying={keying} value={value} /> : null);
  return (
    <Section title="Position and size" testId="transform-section">
      <div className="align-row">
        <IconButton icon={<AlignStartVertical size={14} />} label="Align left" onClick={() => align("Align left", { x: 0 })} />
        <IconButton icon={<AlignCenterVertical size={14} />} label="Align centre" onClick={() => align("Align centre", { x: Math.round((W - t.width) / 2) })} />
        <IconButton icon={<AlignEndVertical size={14} />} label="Align right" onClick={() => align("Align right", { x: W - t.width })} />
        <span className="vsep" />
        <IconButton icon={<AlignStartHorizontal size={14} />} label="Align top" onClick={() => align("Align top", { y: 0 })} />
        <IconButton icon={<AlignCenterHorizontal size={14} />} label="Align middle" onClick={() => align("Align middle", { y: Math.round((H - t.height) / 2) })} />
        <IconButton icon={<AlignEndHorizontal size={14} />} label="Align bottom" onClick={() => align("Align bottom", { y: H - t.height })} />
      </div>
      {keying && (
        <div className="field scale-row" data-testid="scale-row">
          <span className="field-label">Scale</span>
          <CommitSlider value={Math.min(400, Math.max(10, scalePct))} min={10} max={400} label="Scale" testId="scale-slider" onCommit={setScale} />
          <NumberField testId="field-scale" label="" value={scalePct} min={1} max={1000} suffix="%" onCommit={setScale} />
          {keyed("scale", scalePct / 100)}
        </div>
      )}
      <div className="grid2">
        <div className="keyed">
          <NumberField testId="field-x" label="X" value={t.x} onCommit={(v) => setT("Move", { x: v })} />
          {keyed("x", t.x)}
        </div>
        <div className="keyed">
          <NumberField testId="field-y" label="Y" value={t.y} onCommit={(v) => setT("Move", { y: v })} />
          {keyed("y", t.y)}
        </div>
        <NumberField testId="field-w" label="W" value={node.transform.width} min={1} onCommit={(v) => void update("Resize", { transform: { width: v } })} />
        <NumberField testId="field-h" label="H" value={node.transform.height} min={1} onCommit={(v) => void update("Resize", { transform: { height: v } })} />
        <div className="keyed">
          <NumberField testId="field-rotation" label="↻" title="Rotation" value={t.rotation} precision={1} suffix="°" onCommit={(v) => setT("Rotate", { rotation: v })} />
          {keyed("rotation", t.rotation)}
        </div>
        <div className="keyed">
          <NumberField testId="field-opacity" label="◐" title="Opacity" value={Math.round(t.opacity * 100)} min={0} max={100} suffix="%" onCommit={(v) => setT("Opacity", { opacity: Math.min(1, Math.max(0, v / 100)) })} />
          {keyed("opacity", t.opacity)}
        </div>
      </div>
      {keying && <p className="panel-note">◇ adds a keyframe at the playhead. Once a property has keyframes, changing it here or on the canvas sets the key at the playhead.</p>}
    </Section>
  );
}


function TextSections({ project, comp, node }: { project: Project; comp: Composition; node: TextNode }) {
  const edit = useEditor((s) => s.edit);
  const assetsVersion = useEditor((s) => s.assetsVersion);
  const tick = useEditor((s) => s.tick);
  const setEditingText = useEditor((s) => s.setEditingText);
  const update = (label: string, set: NodeSet) => edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set }]);
  const style = node.style;
  const bound = "variable" in node.text ? node.text.variable : undefined;
  const value = bound ? (project.variables[bound]?.value ?? "") : "literal" in node.text ? node.text.literal : "";
  const usedIn = bound ? usageOf(project, "variable", bound) : [];

  // Quality check: does the text fit its box with the real font metrics?
  const overflow = useMemo(() => {
    try {
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) return false;
      const item = evaluateNode(project, comp, node, comp.kind === "video" ? tick : 0);
      return item.type === "text" && layoutText(ctx as unknown as Ctx2D, item, paintResources(project)).overflow;
    } catch {
      return false;
    }
  }, [project, comp, node, tick, assetsVersion]);


  return (
    <>
      <Section title="Text" testId="text-section">
        {bound ? (
          <div className="shared-note" data-testid="shared-note">
            <Link2 size={13} />
            <span>
              Shared copy <strong>{bound}</strong>, used in {usedIn.map((id) => compName(project, id)).join(" and ")}. Editing it updates all of them.
            </span>
          </div>
        ) : (
          <div className="shared-note local">
            <Unlink2 size={13} />
            <span>Local text: only this layer changes.</span>
          </div>
        )}
        <CommitTextArea
          testId="text-content"
          value={value}
          rows={3}
          onCommit={(v) =>
            bound ? void edit(`Edit shared copy "${bound}"`, [{ op: "set_variable", name: bound, variable: { ...project.variables[bound]!, value: v } }]) : void update("Edit text", { text: { literal: v } })
          }
        />
        <div className="row-actions">
          <button className="btn small ghost" onClick={() => setEditingText(node.node_id)}>
            Edit on canvas
          </button>
          {bound ? (
            <button className="btn small ghost" data-testid="unlink-text" onClick={() => void update("Make text local", { text: { literal: value } })}>
              <Unlink2 size={12} /> Unlink
            </button>
          ) : (
            Object.keys(project.variables).length > 0 && (
              <select className="small-select" defaultValue="" onChange={(ev) => ev.target.value && void update("Link text", { text: { variable: ev.target.value } })}>
                <option value="">Link to shared copy…</option>
                {Object.keys(project.variables).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            )
          )}
        </div>
        {overflow && (
          <p className="warning" data-testid="overflow-warning">
            Text does not fit its box. Make the box bigger, the font smaller or the copy shorter.
          </p>
        )}
      </Section>
      <Section title="Typography">
        <FontPicker value={style.font} onPick={(font) => void update("Font", { style: { font } })} />
        <div className="grid3">
          <NumberField testId="font-size" label="Size" value={style.size} min={1} max={2000} onCommit={(v) => v > 0 && void update("Font size", { style: { size: v } })} />
          <NumberField label="LH" title="Line height" value={style.line_height} step={0.05} precision={2} min={0.1} max={10} onCommit={(v) => v > 0 && void update("Line height", { style: { line_height: v } })} />
          <NumberField label="LS" title="Letter spacing" value={style.letter_spacing} precision={1} suffix="px" onCommit={(v) => void update("Letter spacing", { style: { letter_spacing: v } })} />
        </div>
        <div className="grid2">
          <Segmented
            value={style.align}
            onChange={(align) => void update("Align", { style: { align } })}
            options={[
              { value: "left", label: <AlignLeft size={14} />, title: "Left" },
              { value: "center", label: <AlignCenter size={14} />, title: "Centre" },
              { value: "right", label: <AlignRight size={14} />, title: "Right" },
            ]}
          />
          <Segmented
            value={style.vertical_align}
            onChange={(vertical_align) => void update("Vertical align", { style: { vertical_align } })}
            options={[
              { value: "top", label: <ArrowUpToLine size={14} />, title: "Top" },
              { value: "middle", label: <FoldVertical size={14} />, title: "Middle" },
              { value: "bottom", label: <ArrowDownToLine size={14} />, title: "Bottom" },
            ]}
          />
        </div>
        <PaintField project={project} label="Colour" value={style.color} onCommit={(color) => void update("Text colour", { style: { color } })} testId="text-color" />
      </Section>
    </>
  );
}

/** Outline, shadow or glow, box and capitals for a text layer. Each can be switched on and tuned. */
function TextEffectsSection({ project, node }: { project: Project; node: TextNode }) {
  const edit = useEditor((s) => s.edit);
  const st = node.style;
  const size = st.size;
  const set = (label: string, style: Partial<TextNode["style"]>) => void edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set: { style } }]);
  const off = (label: string, key: "outline" | "shadow" | "box" | "text_case") => void edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, unset: [`style.${key}`] }]);
  const toggle = (on: boolean, label: string, key: "outline" | "shadow" | "box", value: NonNullable<TextNode["style"][typeof key]>) => (on ? set(label, { [key]: value }) : off(`Remove ${label.toLowerCase()}`, key));
  return (
    <Section title="Effects" testId="text-effects">
      <label className="check-row">
        <input type="checkbox" data-testid="fx-outline" checked={Boolean(st.outline)} onChange={(e) => toggle(e.target.checked, "Outline", "outline", { paint: "#000000", width: Math.max(2, Math.round(size * 0.06)) })} /> Outline
      </label>
      {st.outline && (
        <div className="grid2">
          <PaintField project={project} label="Colour" value={st.outline.paint} onCommit={(paint) => set("Outline colour", { outline: { ...st.outline!, paint } })} />
          <NumberField label="W" title="Outline width" value={st.outline.width} min={1} max={200} suffix="px" onCommit={(v) => set("Outline width", { outline: { ...st.outline!, width: Math.min(200, Math.max(1, v)) } })} />
        </div>
      )}
      <label className="check-row">
        <input type="checkbox" data-testid="fx-shadow" checked={Boolean(st.shadow)} onChange={(e) => toggle(e.target.checked, "Shadow", "shadow", { paint: "#00000099", blur: Math.round(size * 0.12), x: 0, y: Math.round(size * 0.05) })} /> Shadow or glow
      </label>
      {st.shadow && (
        <>
          <PaintField project={project} label="Colour" value={st.shadow.paint} onCommit={(paint) => set("Shadow colour", { shadow: { ...st.shadow!, paint } })} />
          <div className="grid3">
            <NumberField label="Blur" value={st.shadow.blur} min={0} max={200} onCommit={(v) => set("Shadow blur", { shadow: { ...st.shadow!, blur: Math.min(200, Math.max(0, v)) } })} />
            <NumberField label="X" value={st.shadow.x} onCommit={(v) => set("Shadow offset", { shadow: { ...st.shadow!, x: v } })} />
            <NumberField label="Y" value={st.shadow.y} onCommit={(v) => set("Shadow offset", { shadow: { ...st.shadow!, y: v } })} />
          </div>
        </>
      )}
      <label className="check-row">
        <input type="checkbox" data-testid="fx-box" checked={Boolean(st.box)} onChange={(e) => toggle(e.target.checked, "Box", "box", { paint: { token: "brand.primary" }, padding: Math.round(size * 0.2), radius: Math.round(size * 0.15) })} /> Box behind the text
      </label>
      {st.box && (
        <>
          <PaintField project={project} label="Colour" value={st.box.paint} onCommit={(paint) => set("Box colour", { box: { ...st.box!, paint } })} />
          <div className="grid2">
            <NumberField label="Pad" value={st.box.padding} min={0} max={500} onCommit={(v) => set("Box padding", { box: { ...st.box!, padding: Math.min(500, Math.max(0, v)) } })} />
            <NumberField label="R" title="Corner radius" value={st.box.radius} min={0} max={1000} onCommit={(v) => set("Box corners", { box: { ...st.box!, radius: Math.min(1000, Math.max(0, v)) } })} />
          </div>
        </>
      )}
      <div className="field">
        <span className="field-label">Letters</span>
        <Segmented<"as-typed" | "upper" | "lower">
          value={st.text_case ?? "as-typed"}
          onChange={(v) => (v === "as-typed" ? off("As typed", "text_case") : set(v === "upper" ? "Capitals" : "Small letters", { text_case: v }))}
          options={[{ value: "as-typed", label: "As typed" }, { value: "upper", label: "AA" }, { value: "lower", label: "aa" }]}
        />
      </div>
    </Section>
  );
}

function TimingSection({ project, comp, node }: { project: Project; comp: Extract<Composition, { kind: "video" }>; node: Node }) {
  const edit = useEditor((s) => s.edit);
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  const setTiming = (label: string, nextStart: number, nextDuration: number) => {
    const frame = ticksPerFrame(comp.fps);
    const s = Math.max(0, Math.min(snapToFrame(nextStart, comp.fps), comp.duration - frame));
    // Media clips also stop at the end of their file.
    const max = Math.floor(mediaMaxDuration(project, comp, node, s) / frame) * frame;
    const d = Math.max(frame, Math.min(snapToFrame(nextDuration, comp.fps), max));
    // An Out animation moves with the new end of the clip.
    const motion = isVisualNode(node) && d !== duration ? refreshMotion(comp, node, d) : [];
    void edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set: { timing: { start: s, duration: d } } }, ...motion]);
  };
  const sec = (t: number) => Math.round(ticksToSeconds(t) * 100) / 100;
  return (
    <Section title="Timing">
      <div className="grid3">
        <NumberField testId="timing-start" label="In" value={sec(start)} step={0.1} precision={2} min={0} suffix="s" onCommit={(v) => setTiming("Move in time", secondsToTicks(v), duration)} />
        <NumberField label="Out" value={sec(start + duration)} step={0.1} precision={2} min={0} suffix="s" onCommit={(v) => setTiming("Trim", start, secondsToTicks(v) - start)} />
        <NumberField label="Dur" value={sec(duration)} step={0.1} precision={2} min={0} suffix="s" onCommit={(v) => setTiming("Trim", start, secondsToTicks(v))} />
      </div>
    </Section>
  );
}


const PROPERTY_LABEL: Record<AnimatedProperty, string> = { opacity: "Opacity", x: "X", y: "Y", rotation: "Rotation", scale: "Scale", reveal: "Typewriter" };

function AnimationSection({ comp, node }: { comp: Extract<Composition, { kind: "video" }>; node: VisualNode }) {
  const edit = useEditor((s) => s.edit);
  const tick = useEditor((s) => s.tick);
  const setTick = useEditor((s) => s.setTick);
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  const local = Math.max(0, Math.min(snapToFrame(tick - start, comp.fps), duration));
  const inRange = tick >= start && tick < start + duration;

  /** Adds or updates a keyframe for a property at the playhead, using the current visible value. */
  const keyAtPlayhead = (property: AnimatedProperty) => {
    const animations = node.animations ?? [];
    const existing = animations.find((a) => a.property === property);
    const base = property === "opacity" ? node.transform.opacity : property === "scale" || property === "reveal" ? 1 : property === "rotation" ? node.transform.rotation : node.transform[property];
    const value = existing ? sampleAnimation(existing, local) : base;
    const next = setKeyAt(animations, property, local, value);
    void edit(`Keyframe ${PROPERTY_LABEL[property]} (${node.name})`, [{ op: "set_animations", node_id: node.node_id, animations: next }]);
  };

  const removeProperty = (property: AnimatedProperty) =>
    void edit(`Remove ${PROPERTY_LABEL[property]} animation (${node.name})`, [{ op: "set_animations", node_id: node.node_id, animations: (node.animations ?? []).filter((a) => a.property !== property) }]);

  return (
    <Section title="Keyframes" testId="animation-section" defaultOpen={Boolean(node.animations?.length && !node.motion)}>
      <div className="anim-list">
        {(["opacity", "x", "y", "scale", "rotation", ...(node.type === "text" ? ["reveal"] : [])] as AnimatedProperty[]).map((property) => {
          const anim = node.animations?.find((a) => a.property === property);
          return (
            <div key={property} className={`anim-row${anim ? " on" : ""}`}>
              <span className="anim-name">{PROPERTY_LABEL[property]}</span>
              <div className="anim-track">
                {anim?.keys.map((k, i) => (
                  <button
                    key={i}
                    className={`kf${k.at === local ? " here" : ""}`}
                    style={{ left: `${(k.at / duration) * 100}%` }}
                    title={`${ticksToSeconds(k.at).toFixed(2)}s = ${Math.round(k.value * 100) / 100} (${k.easing})`}
                    onClick={() => (setTick(start + k.at), useEditor.getState().setSelectedKeyframe({ nodeId: node.node_id, at: k.at }))}
                  />
                ))}
                <span className="anim-head" style={{ left: `${(local / duration) * 100}%` }} />
              </div>
              <IconButton icon={<Diamond size={12} />} label={`Keyframe ${PROPERTY_LABEL[property]} at playhead`} disabled={!inRange} onClick={() => keyAtPlayhead(property)} />
              {anim && (
                <button className="text-btn" onClick={() => removeProperty(property)} aria-label={`Remove ${property} animation`}>
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="panel-note">Move the playhead, then press ◆ to keyframe the current value. Change the value in Position and size to set it.</p>
    </Section>
  );
}

function CompositionInspector({ project, comp }: { project: Project; comp: Composition }) {
  const edit = useEditor((s) => s.edit);
  const update = (label: string, set: Extract<PatchOp, { op: "update_composition" }>["set"]) => void edit(label, [{ op: "update_composition", composition_id: comp.composition_id, set }]);
  return (
    <>
      <div className="node-head">
        <span className="node-icon">{comp.kind === "video" ? "▶" : "◻"}</span>
        <div className="node-title">
          <TextField value={comp.name} onCommit={(v) => v.trim() && update("Rename composition", { name: v.trim() })} />
          <span className="muted small">
            {comp.kind === "video" ? "Video composition" : "Still image"} · {comp.nodes.length} layers
          </span>
        </div>
      </div>
      <p className="hint">Click a layer on the canvas, in the timeline or in the layers list to edit it. Double-click text to type on the canvas.</p>
      <Section title="Animate" testId="animate-section">
        <p className="panel-note">
          {comp.kind === "image"
            ? "Make a short video from this still: the layers enter one after another, and everything stays editable."
            : "Give every layer that is not animated yet an entrance (pop, slide, zoom)."}
        </p>
        <button
          className="btn primary"
          data-testid="animate-composition"
          onClick={() => {
            try {
              const r = animateComposition(project, comp.composition_id);
              if (!r.ops.length) return useEditor.getState().setNotice({ kind: "info", text: "Every layer is animated already." });
              void edit(comp.kind === "image" ? `Animate ${comp.name}` : `Animate all layers`, r.ops).then((ok) => ok && r.created && useEditor.getState().selectComposition(r.composition_id));
            } catch (e) {
              useEditor.getState().setNotice({ kind: "error", text: (e as Error).message });
            }
          }}
        >
          <Sparkles size={13} /> {comp.kind === "image" ? "Animate into a video" : "Animate all layers"}
        </button>
      </Section>
      <Section title="Canvas">
        <div className="grid2">
          <NumberField label="W" value={comp.stage.width} min={16} max={8192} onCommit={(v) => update("Canvas width", { stage: { width: Math.round(v) } })} suffix="px" />
          <NumberField label="H" value={comp.stage.height} min={16} max={8192} onCommit={(v) => update("Canvas height", { stage: { height: Math.round(v) } })} suffix="px" />
        </div>
        <PaintField project={project} label="Background" value={comp.stage.background} onCommit={(background) => update("Background", { stage: { background } })} />
        <span className="muted small">Background {paintHex(project, comp.stage.background)}</span>
      </Section>
      {comp.kind === "video" && (
        <Section title="Duration">
          <NumberField
            label="Length"
            value={Math.round(ticksToSeconds(comp.duration) * 100) / 100}
            precision={2}
            step={0.5}
            min={0.1}
            max={3600}
            suffix="s"
            onCommit={(v) => {
              const d = Math.max(ticksPerFrame(comp.fps), snapToFrame(secondsToTicks(v), comp.fps));
              const latest = Math.max(0, ...comp.nodes.map((n) => (n.timing ? n.timing.start + n.timing.duration : 0)));
              if (d < latest) useEditor.getState().setNotice({ kind: "error", text: `Some layers end at ${ticksToSeconds(latest).toFixed(2)}s. Trim them first.` });
              else update("Duration", { duration: d });
            }}
          />
          <span className="muted small">
            {comp.fps.num}/{comp.fps.den} fps
          </span>
        </Section>
      )}
    </>
  );
}

/**
 * A source-backed creative scene: a clip rendered from code (HTML/JS, WebGL, ...)
 * that keeps its source. Its declared settings are edited here; LayerStage
 * rerenders only this scene and the change is one undoable revision.
 */
export function SceneSection({ node }: { node: VideoNode }) {
  const backend = useEditor((s) => s.backend);
  const assetsVersion = useEditor((s) => s.project?.revision);
  const [info, setInfo] = useState<Awaited<ReturnType<NonNullable<typeof backend>["sceneInfo"]>>>();
  const [values, setValues] = useState<Record<string, string | number | boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let live = true;
    void backend?.sceneInfo(node.node_id).then((i) => {
      if (!live) return;
      setInfo(i);
      setValues(i?.values ?? {});
    });
    return () => void (live = false);
  }, [backend, node.node_id, node.asset_id, assetsVersion]);
  if (!info || !backend) return null;
  const changed = info.params.some((p) => values[p.key] !== info.values[p.key]);
  const rerender = async () => {
    setBusy(true);
    setMessage(undefined);
    const before = useEditor.getState().project!;
    const old = before.compositions.flatMap((c) => c.nodes).find((n) => n.node_id === node.node_id);
    const r = await backend.sceneRerender(node.node_id, values);
    setBusy(false);
    if (!r.ok || !r.project) return setMessage(r.error ?? "The scene could not be rendered");
    // Undo puts the previous render back.
    if (old && old.type === "video") useEditor.setState((s) => ({ undoStack: [...s.undoStack, { label: `Scene settings (${info.name})`, ops: [{ op: "update_node", node_id: node.node_id, set: { asset_id: old.asset_id, source_start: old.source_start, timing: old.timing! } }] }], redoStack: [] }));
    useEditor.getState().adopt(r.project);
    useEditor.getState().bumpAssets();
    setMessage(`${r.cached ? "Used the saved render" : "Rerendered"} in ${((r.ms ?? 0) / 1000).toFixed(1)} s. Only this scene changed.`);
  };
  return (
    <Section title="Creative scene" testId="scene-section">
      <p className="panel-note" data-testid="scene-label">
        Source-backed scene made by {info.producer} with {info.technique}. Its picture is rendered from code, so it is edited through these settings{info.rerenderable ? "" : " (rerendering needs the agent or the LayerStage desktop renderer)"}; titles and sound are separate layers.
      </p>
      {info.params.map((p) => (
        <label key={p.key} className="field" data-testid={`scene-param-${p.key}`}>
          <span className="field-label">{p.label}</span>
          {p.type === "color" && <input type="color" value={String(values[p.key] ?? p.default)} onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.value }))} />}
          {p.type === "number" && <input type="number" min={p.min} max={p.max} step={p.step ?? "any"} value={Number(values[p.key] ?? p.default)} onChange={(e) => setValues((v) => ({ ...v, [p.key]: Number(e.target.value) }))} />}
          {p.type === "text" && <input type="text" maxLength={p.max_length ?? 200} value={String(values[p.key] ?? p.default)} onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.value }))} />}
          {p.type === "boolean" && <input type="checkbox" checked={Boolean(values[p.key] ?? p.default)} onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.checked }))} />}
          {p.type === "select" && (
            <select value={String(values[p.key] ?? p.default)} onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.value }))}>
              {p.options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          )}
        </label>
      ))}
      <div className="row-actions">
        {info.renderer === "html" && backend.kind === "desktop" && <button className="btn small ghost" data-testid="scene-live" aria-expanded={live} onClick={() => setLive(!live)}>{live ? "Hide live preview" : "Live preview"}</button>}
        <button className="btn small" data-testid="scene-rerender" disabled={!changed || busy || !info.rerenderable} onClick={() => void rerender()}>
          {busy ? "Rendering…" : "Apply and rerender"}
        </button>
        {changed && !busy && (
          <button className="btn small ghost" onClick={() => setValues(info.values)}>
            Reset
          </button>
        )}
      </div>
      {live && info.renderer === "html" && <LiveSceneFrame node={node} values={values} />}
      {message && (
        <p className="panel-note" data-testid="scene-message">
          {message}
        </p>
      )}
      <details className="muted small">
        <summary>Source files ({info.source_files.length})</summary>
        <ul>
          {info.source_files.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        For changes the settings do not cover, ask the agent in the chat to modify this scene.
      </details>
    </Section>
  );
}

function LiveSceneFrame({ node, values }: { node: VideoNode; values: Record<string, string | number | boolean> }) {
  const backend = useEditor((state) => state.backend);
  const tick = useEditor((state) => state.playing ? undefined : state.tick);
  const [resolution, setResolution] = useState<540 | 720>(540);
  const [frame, setFrame] = useState<SceneFrameResult>();
  const position = ticksToSeconds(Math.max(0, (tick ?? 0) - (node.timing?.start ?? 0)) + (node.source_start ?? 0));
  useEffect(() => {
    if (!backend || tick === undefined) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const result = await backend.sceneFrame(node.node_id, values, position, resolution);
        if (!stopped) setFrame(result);
      } catch (error) {
        if (!stopped) setFrame({ ok: false, error: (error as Error).message });
      } finally {
        if (!stopped) timer = setTimeout(() => void refresh(), 900);
      }
    };
    timer = setTimeout(() => void refresh(), 75);
    return () => { stopped = true; clearTimeout(timer); };
  }, [backend, node.node_id, position, resolution, tick, values]);

  return <div className="live-scene-preview">
    <label className="field"><span className="field-label">Preview resolution</span>
      <select value={resolution} onChange={(event) => setResolution(Number(event.target.value) === 720 ? 720 : 540)}>
        <option value={540}>540p</option><option value={720}>720p</option>
      </select>
    </label>
    {frame?.ok && <img data-testid="scene-live-frame" src={frame.url} alt="Live scene at the current playhead" />}
    {frame?.ok && Boolean(frame.elements?.length) && <label className="field"><span className="field-label">Source elements</span>
      <select data-testid="scene-elements" defaultValue="" onChange={(event) => {
        const parameter = frame.elements?.find((element) => element.id === event.target.value)?.parameter;
        if (parameter) document.querySelector<HTMLElement>(`[data-testid="scene-param-${CSS.escape(parameter)}"] :is(input, select)`)?.focus();
      }}>
        <option value="">Choose an element</option>
        {frame.elements?.map((element) => <option value={element.id} key={element.id}>{element.label}{element.parameter ? "" : " · source only"}</option>)}
      </select>
    </label>}
    <p className="muted small" role="status">
      {tick === undefined ? "Pause playback to inspect a source frame." : !frame ? "Loading live scene…" : frame.ok ? `Source frame ${frame.frame} · ${Math.round(frame.ms)} ms` : frame.error}
    </p>
  </div>;
}

/** Swaps the clip's file for one the person picks; the clip keeps its place and is shortened to fit the new file. */
export function ReplaceFileButton({ project, comp, node }: { project: Project; comp: Composition; node: VideoNode }) {
  const backend = useEditor((s) => s.backend);
  const edit = useEditor((s) => s.edit);
  if (!backend) return null;
  return (
    <button
      className="btn small"
      data-testid="media-replace-file"
      onClick={async () => {
        const r = await backend.importAssets();
        if (r.project) useEditor.getState().adopt(r.project);
        const p = r.project ?? project;
        const id = r.imported.find((a) => p.assets[a]?.kind === "video");
        if (!id) return r.errors.length && useEditor.getState().setNotice({ kind: "error", text: r.errors.join("; ") });
        const asset = p.assets[id]!;
        const tpf = comp.kind === "video" ? ticksPerFrame(comp.fps) : 1;
        const timing = node.timing ? { ...node.timing, duration: asset.duration ? Math.min(node.timing.duration, Math.max(tpf, Math.floor(asset.duration / tpf) * tpf)) : node.timing.duration } : undefined;
        await edit(`Replace footage (${node.name})`, [{ op: "update_node", node_id: node.node_id, set: { asset_id: id, source_start: 0, ...(timing ? { timing } : {}) } }]);
      }}
    >
      Replace with a file…
    </button>
  );
}
