/**
 * Creator panels in the library: word-by-word captions, motion and text
 * effects for the selected layer, and style templates. Each one edits through
 * the same builders the MCP tools use, so a person and an agent get the same
 * results, as native, editable layers.
 */
import { useState } from "react";
import { findComposition, findNode, isVisualNode, resolvePaint, ticksToSeconds, type Project } from "@layerstage/core";
import { MOTION_PRESETS, STYLES, applyMotion, applyStyleToText, buildCaptions, buildStoryboard, type CreatorStyle, type StyleId } from "@layerstage/edits";
import { paintResources } from "../assets.ts";
import { useComposition, useEditor } from "../store.ts";
import { Segmented } from "../ui.tsx";
import { PanelHead } from "./LeftPanel.tsx";

/** A small live sample of a style, drawn with CSS from the same effect values the painter uses. */
function StyleSample({ project, style, text = "Make it pop" }: { project: Project; style: CreatorStyle; text?: string }) {
  const size = 20;
  const e = style.effects(project, size);
  const color = (p: Parameters<typeof resolvePaint>[1]) => {
    try {
      return resolvePaint(project, p);
    } catch {
      return "#ffffff";
    }
  };
  const shadows: string[] = [];
  if (e.outline) {
    const w = e.outline.width;
    const c = color(e.outline.paint);
    for (const [x, y] of [[w, 0], [-w, 0], [0, w], [0, -w], [w, w], [-w, -w], [w, -w], [-w, w]]) shadows.push(`${x}px ${y}px 0 ${c}`);
  }
  if (e.shadow) shadows.push(`${e.shadow.x}px ${e.shadow.y}px ${e.shadow.blur}px ${color(e.shadow.paint)}`);
  const heading = project.tokens["font.heading"];
  const family = heading?.type === "font" ? paintResources(project).fontFamily!(heading.asset_id) : undefined;
  return (
    <span
      className="style-sample-text"
      style={{
        color: color(e.color),
        textShadow: shadows.join(", ") || undefined,
        textTransform: e.text_case === "upper" ? "uppercase" : e.text_case === "lower" ? "lowercase" : undefined,
        background: e.box ? color(e.box.paint) : undefined,
        padding: e.box ? `${e.box.padding / 2}px ${e.box.padding}px` : undefined,
        borderRadius: e.box ? e.box.radius : undefined,
        fontFamily: family ? `"${family}", sans-serif` : undefined,
        fontSize: size,
      }}
    >
      {text}
    </span>
  );
}

function StyleGrid({ project, value, onPick, testId }: { project: Project; value?: StyleId; onPick(id: StyleId): void; testId: string }) {
  return (
    <div className="style-grid" data-testid={testId}>
      {STYLES.map((s) => (
        <button key={s.id} className={`style-card${value === s.id ? " on" : ""}`} data-testid={`${testId}-${s.id}`} title={s.description} onClick={() => onPick(s.id)}>
          <span className="style-sample">
            <StyleSample project={project} style={s} />
          </span>
          <span className="style-name">{s.name}</span>
        </button>
      ))}
    </div>
  );
}

/** The style picker, for the library's Text looks page. */
export const StyleGridPublic = StyleGrid;

export function CaptionsPanel() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const tick = useEditor((s) => s.tick);
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  const setNotice = useEditor((s) => s.setNotice);
  const [text, setText] = useState("");
  const [style, setStyle] = useState<StyleId>("bold");
  const [words, setWords] = useState("2");
  const [position, setPosition] = useState<"top" | "middle" | "bottom">("bottom");
  const [fromPlayhead, setFromPlayhead] = useState(true);
  if (!project || !comp || comp.kind !== "video") return null;
  const add = async () => {
    try {
      const { ops, ids } = buildCaptions(project, comp, { text, style, position, words_per_caption: Number(words), start_seconds: fromPlayhead ? ticksToSeconds(tick) : 0 });
      if (await edit(`Add ${ids.length} captions`, ops)) {
        select(ids[0]);
        setNotice({ kind: "info", text: `Added ${ids.length} captions as text clips. Move or trim any clip on the timeline to match the voice.` });
      }
    } catch (error) {
      setNotice({ kind: "error", text: (error as Error).message });
    }
  };
  return (
    <div className="panel" data-testid="captions-panel">
      <PanelHead title="Captions" />
      <div className="panel-body">
        <label className="field">
          <span className="field-label">Script or voice-over text</span>
          <textarea className="caption-text" data-testid="captions-text" rows={5} placeholder="Stop scrolling. Here is how it works…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <span className="field-label">Style</span>
        <StyleGrid project={project} value={style} onPick={setStyle} testId="caption-style" />
        <div className="field">
          <span className="field-label">Words on screen</span>
          <Segmented value={words} onChange={setWords} options={["1", "2", "3", "4"].map((w) => ({ value: w, label: w }))} />
        </div>
        <div className="field">
          <span className="field-label">Position</span>
          <Segmented<"top" | "middle" | "bottom"> value={position} onChange={setPosition} options={[{ value: "top", label: "Top" }, { value: "middle", label: "Middle" }, { value: "bottom", label: "Bottom" }]} />
        </div>
        <label className="check-row">
          <input type="checkbox" checked={fromPlayhead} onChange={(e) => setFromPlayhead(e.target.checked)} /> Start at the playhead ({ticksToSeconds(tick).toFixed(1)} s)
        </label>
        <button className="btn primary" data-testid="captions-add" disabled={!text.trim()} onClick={() => void add()}>
          Add captions
        </button>
        <p className="panel-foot">Each caption is its own text clip with timing estimated from the words. Ask the agent for captions with a different style or pace.</p>
      </div>
    </div>
  );
}

export function EffectsPanel() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const edit = useEditor((s) => s.edit);
  if (!project || !comp) return null;
  const node = selectedNodeId ? findNode(project, selectedNodeId)?.node : undefined;
  const visual = node && isVisualNode(node) ? node : undefined;
  return (
    <div className="panel" data-testid="effects-panel">
      <PanelHead title="Effects" />
      <div className="panel-body">
        {!visual ? (
          <p className="empty">Select a layer on the canvas or the timeline to animate it or change its look.</p>
        ) : (
          <>
            <span className="field-label">Animation for “{visual.name}”</span>
            <div className="motion-grid">
              {MOTION_PRESETS.map((m) => (
                <button key={m.id} className="chip" data-testid={`motion-${m.id}`} disabled={comp.kind !== "video"} onClick={() => void edit(`${m.label} (${visual.name})`, applyMotion(comp, visual, m.id))}>
                  {m.label}
                </button>
              ))}
            </div>
            {comp.kind !== "video" && <p className="panel-note">Animations are for video compositions.</p>}
            {visual.type === "text" && (
              <>
                <span className="field-label">Text look</span>
                <StyleGrid project={project} onPick={(id) => void edit(`Style ${id} (${visual.name})`, applyStyleToText(project, visual, id))} testId="text-style" />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const ASPECT: [number, "9:16" | "4:5" | "1:1" | "16:9"][] = [
  [9 / 16, "9:16"],
  [4 / 5, "4:5"],
  [1, "1:1"],
  [16 / 9, "16:9"],
];

export function TemplatesPanel() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const edit = useEditor((s) => s.edit);
  const selectComposition = useEditor((s) => s.selectComposition);
  const setNotice = useEditor((s) => s.setNotice);
  const [title, setTitle] = useState("");
  const [points, setPoints] = useState("");
  const [cta, setCta] = useState("");
  if (!project || !comp) return null;
  const ratio = comp.stage.width / comp.stage.height;
  const format = ASPECT.reduce((best, a) => (Math.abs(a[0] - ratio) < Math.abs(best[0] - ratio) ? a : best))[1];

  const generate = async (style: StyleId) => {
    try {
      const built = buildStoryboard(project, {
        title: title.trim() || "Your title here",
        points: points.split("\n").map((p) => p.trim()).filter(Boolean).slice(0, 5),
        ...(cta.trim() ? { cta: cta.trim() } : {}),
        format,
        style,
      });
      if (await edit(`New video in ${style} style`, built.ops)) {
        selectComposition(built.composition_id);
        setNotice({ kind: "info", text: "Made a new editable video from the template. Every layer is on the timeline." });
      }
    } catch (error) {
      setNotice({ kind: "error", text: (error as Error).message });
    }
  };
  const restyleAll = async (style: StyleId) => {
    const current = findComposition(project, comp.composition_id);
    const ops = (current?.nodes ?? []).flatMap((n) => (n.type === "text" ? applyStyleToText(project, n, style) : []));
    if (ops.length) await edit(`Style ${style} on all text`, ops);
  };

  return (
    <div className="panel" data-testid="templates-panel">
      <PanelHead title={comp.kind === "video" ? "Templates" : "Styles"} />
      <div className="panel-body">
        {comp.kind === "video" && (
          <>
            <p className="panel-note">Write your copy, then pick a look. LayerStage builds a new {format} video with real layers you can edit.</p>
            <input className="tpl-input" data-testid="tpl-title" placeholder="Title, for example 5 facts about the ocean" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            <textarea className="tpl-input" data-testid="tpl-points" rows={3} placeholder={"One point per line (up to 5)"} value={points} onChange={(e) => setPoints(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            <input className="tpl-input" placeholder="Call to action (optional)" value={cta} onChange={(e) => setCta(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            <StyleGrid project={project} onPick={(id) => void generate(id)} testId="template" />
          </>
        )}
        <span className="field-label">Restyle every text layer in “{comp.name}”</span>
        <StyleGrid project={project} onPick={(id) => void restyleAll(id)} testId="restyle" />
      </div>
    </div>
  );
}
