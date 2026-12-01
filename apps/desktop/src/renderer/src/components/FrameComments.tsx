/**
 * Frame comments in the viewer: circle something on the current frame, say
 * what should change, and hand it to the agent.
 *
 * The overlay sits above the stage only while the Comment tool is on, so the
 * Layer Editor's own select, move, resize and rotate handling is untouched.
 * The mark is stored in stage pixels at the frame shown; the main process
 * resolves it to layers and saves it in reviews/comments.json (the project
 * itself does not change). "Ask agent" sends a short message to the chat; the
 * agent reads the full request with the review_comments MCP tool and can only
 * change the circled layers (review_apply).
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { pickTargets, resolveMarkTargets, ticksToSeconds, type Composition, type MarkCandidate, type Project, type ReviewComment, type ReviewMark } from "@layerstage/core";
import { useEditor } from "../store.ts";
import { useAgent } from "../agent-store.ts";

interface Draft {
  mark: ReviewMark;
  candidates: MarkCandidate[];
  targets: string[];
}

/** Comments drawn within this many seconds of the playhead are shown. */
const SHOW_WITHIN = 0.5;

const path = (points: [number, number][], close: boolean) => (points.length ? `M${points.map(([x, y]) => `${x},${y}`).join("L")}${close ? "Z" : ""}` : "");

export function agentMessage(comment: ReviewComment, names: string[], kind: "video" | "image" = "video"): string {
  const where = names.length ? names.map((n) => `"${n}"`).join(", ") : "an empty area";
  if (kind === "image") {
    // Posters made by Poster Studio are rebuilt from their spec, so a circled change keeps the design consistent.
    return `Poster comment ${comment.comment_id} on ${where}: "${comment.text}". Read it with review_comments. If this poster was built by Poster Studio, change only what was asked with poster_revise and comment_id ${comment.comment_id} (it rebuilds, measures, corrects legibility and resolves the comment; the person can undo it); otherwise submit the targeted patch through review_apply${comment.approval_required ? " for the person's approval" : ""}. Then look at it with render_preview and say what changed. Keep everything else as it is.`;
  }
  return `Frame comment ${comment.comment_id} at ${ticksToSeconds(comment.tick).toFixed(2)} s on ${where}: "${comment.text}". Read it with review_comments and review_frame. Submit the targeted patch through review_apply${comment.approval_required ? " for the person's approval" : ""}. Keep all other layers and audio intact.`;
}

export function FrameComments({ project, comp, scale, tick, active, onDone }: { project: Project; comp: Composition; scale: number; tick: number; active: boolean; onDone(): void }) {
  const backend = useEditor((s) => s.backend);
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [stroke, setStroke] = useState<[number, number][]>();
  const [draft, setDraft] = useState<Draft>();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [tool, setTool] = useState<"circle" | "freehand" | "arrow" | "pin" | "select">("circle");
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<{ id: string; src: string }>();
  const agentStatus = useAgent((state) => state.status);
  const dir = useEditor((state) => state.dir);
  const layerRef = useRef<HTMLDivElement>(null);

  // Reload after every revision, so resolved comments drop off.
  useEffect(() => {
    let live = true;
    backend?.listComments().then((c) => live && setComments(c), () => undefined);
    return () => {
      live = false;
    };
  }, [backend, dir, project.revision, agentStatus]);

  useEffect(() => {
    if (!active) {
      setStroke(undefined);
      setDraft(undefined);
      setText("");
    }
  }, [active]);

  const nearby = useMemo(
    () => comments.filter((c) => c.status === "open" && c.composition_id === comp.composition_id && Math.abs(ticksToSeconds(c.tick - tick)) <= SHOW_WITHIN),
    [comments, comp.composition_id, tick],
  );
  const nameOf = (id: string) => comp.nodes.find((n) => n.node_id === id)?.name ?? id;

  const toStage = (e: { clientX: number; clientY: number }): [number, number] => {
    const rect = layerRef.current!.getBoundingClientRect();
    return [Math.round((e.clientX - rect.left) / scale), Math.round((e.clientY - rect.top) / scale)];
  };
  const down = (e: RPointerEvent) => {
    if (e.button !== 0 || draft) return;
    e.stopPropagation();
    if (tool === "pin" || tool === "select") {
      setMark({ kind: tool, points: [toStage(e)] });
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setStroke([toStage(e)]);
  };
  const move = (e: RPointerEvent) => {
    if (!stroke) return;
    const p = toStage(e);
    const last = stroke.at(-1)!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) * scale >= 3) setStroke(tool === "arrow" ? [stroke[0]!, p] : [...stroke, p].slice(0, 2000));
  };
  const setMark = (mark: ReviewMark) => {
    const candidates = resolveMarkTargets(project, comp.composition_id, tick, mark);
    setDraft({ mark, candidates, targets: pickTargets(candidates) });
    setStroke(undefined);
  };
  const up = (e: RPointerEvent) => {
    if (!stroke) return;
    if (tool === "arrow") {
      const [start, end] = [stroke[0]!, toStage(e)];
      return Math.hypot(start[0] - end[0], start[1] - end[1]) * scale >= 8
        ? setMark({ kind: "arrow", points: [start, end] })
        : setStroke(undefined);
    }
    const xs = stroke.map((p) => p[0]);
    const ys = stroke.map((p) => p[1]);
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * scale;
    // A click or a tiny scribble is not a mark.
    if (stroke.length < 4 || size < 12) return setStroke(undefined);
    const [a, b] = [stroke[0]!, stroke.at(-1)!];
    const closed = Math.hypot(a[0] - b[0], a[1] - b[1]) * scale < Math.max(40, size * 0.35);
    setMark({ kind: tool === "circle" && closed ? "circle" : "freehand", points: stroke });
  };

  const save = async (ask: boolean) => {
    if (!backend || !draft || !text.trim()) return;
    setSaving(true);
    try {
      const { comment } = await backend.addComment({ composition_id: comp.composition_id, tick, mark: draft.mark, text: text.trim(), targets: draft.targets, approval_required: backend.kind === "desktop" });
      setComments((c) => [...c, comment]);
      if (ask) await useAgent.getState().send(agentMessage(comment, comment.targets.map(nameOf), comp.kind), comment.targets);
      useEditor.getState().setNotice({ kind: "info", text: ask ? "Comment sent to the agent." : "Comment saved." });
      onDone();
    } catch (error) {
      useEditor.getState().setNotice({ kind: "error", text: `Could not save the comment: ${(error as Error).message}` });
    } finally {
      setSaving(false);
    }
  };

  const decide = async (comment: ReviewComment, action: "preview" | "accept" | "reject") => {
    if (!backend || saving) return;
    setSaving(true);
    try {
      const result = await backend.reviewDecision(comment.comment_id, action);
      if (useEditor.getState().dir !== dir) return;
      if (!result.ok) throw new Error(result.error);
      if (result.preview) setPreview({ id: comment.comment_id, src: result.preview });
      else {
        setPreview(undefined);
        setComments((items) => items.map((item) => item.comment_id === comment.comment_id ? result.comment : item));
      }
      if (result.patch) {
        const { inverse, project: edited } = result.patch;
        useEditor.setState((state) => ({ undoStack: [...state.undoStack, { label: "Accept frame revision", ops: inverse.ops }], redoStack: [] }));
        useEditor.getState().adopt(edited);
      }
    } catch (error) {
      useEditor.getState().setNotice({ kind: "error", text: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const width = comp.stage.width * scale;
  const height = comp.stage.height * scale;
  const shown = draft?.mark.points ?? stroke;
  const box = draft ? draft.candidates.filter((c) => draft.targets.includes(c.node_id)) : [];
  const bottom = draft ? Math.max(...draft.mark.points.map((p) => p[1])) * scale : 0;
  const left = draft ? Math.min(...draft.mark.points.map((p) => p[0])) * scale : 0;
  const historyItems = comments.filter((comment) => comment.composition_id === comp.composition_id);
  const pending = historyItems.filter((comment) => comment.proposal).length;

  const draw = (points: [number, number][], kind: ReviewMark["kind"]) => {
    const tip = points.at(-1)!;
    if (kind === "pin" || kind === "select") return <circle cx={tip[0]} cy={tip[1]} r={8 / scale} />;
    if (kind === "arrow" && points.length >= 2) {
      const tail = points[0]!;
      const angle = Math.atan2(tip[1] - tail[1], tip[0] - tail[0]);
      const end = (offset: number) => `${tip[0] - Math.cos(angle + offset) * 12 / scale},${tip[1] - Math.sin(angle + offset) * 12 / scale}`;
      return <path d={`M${tail}L${tip}M${end(-0.5)}L${tip}L${end(0.5)}`} />;
    }
    return <path d={path(points, kind === "circle" || kind === "box")} />;
  };

  return (
    <>
      <svg className="comment-marks" viewBox={`0 0 ${comp.stage.width} ${comp.stage.height}`} style={{ width, height }} data-testid="comment-marks">
        {nearby.map((c, i) => (
          <g key={c.comment_id} className="comment-mark saved" data-testid="comment-mark">
            <g style={{ strokeWidth: 3 / scale }}>{draw(c.mark.points, c.mark.kind)}</g>
            <text x={c.mark.points[0]![0]} y={c.mark.points[0]![1]} style={{ fontSize: 14 / scale }}>
              {i + 1}
            </text>
          </g>
        ))}
        {box.map((c) => (
          <rect key={c.node_id} className="comment-target" x={c.bounds.x} y={c.bounds.y} width={c.bounds.width} height={c.bounds.height} style={{ strokeWidth: 1.5 / scale }} />
        ))}
        {shown && <g className="comment-mark drawing" data-testid="comment-stroke" style={{ strokeWidth: 4 / scale }}>{draw(shown, draft?.mark.kind ?? tool)}</g>}
      </svg>
      {active && <div ref={layerRef} className="comment-layer" data-testid="comment-layer" style={{ width, height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} />}
      {(active || pending > 0 || history) && <div className="comment-tools" onPointerDown={(event) => event.stopPropagation()}>
        {active && <label>
          <span className="sr-only">Annotation tool</span>
          <select aria-label="Annotation tool" value={tool} onChange={(event) => { setTool(event.target.value as typeof tool); setDraft(undefined); }}>
            <option value="circle">Circle</option><option value="select">Select layer</option><option value="arrow">Arrow</option><option value="pin">Pin</option><option value="freehand">Freehand</option>
          </select>
        </label>}
        <button className="btn small" aria-expanded={history} data-testid="comment-history-toggle" onClick={() => setHistory(!history)}>Comments{pending > 0 ? ` (${pending} pending)` : ""}</button>
      </div>}
      {history && <section className="comment-popover comment-history" aria-label="Frame comments" data-testid="comment-history-panel" onPointerDown={(event) => event.stopPropagation()}>
        {historyItems.length === 0 && <p className="muted">No comments on this composition.</p>}
        {historyItems.map((comment) => <article key={comment.comment_id}>
          <button className="link" onClick={() => useEditor.getState().setTick(comment.tick)}>{ticksToSeconds(comment.tick).toFixed(2)} s</button> <span className="muted">{comment.proposal ? "Awaiting approval" : comment.status}</span>
          <p>{comment.text}</p>
          {comment.proposal && <>
            {comment.proposal.summary && <p className="muted">{comment.proposal.summary}</p>}
            {preview?.id === comment.comment_id && <img src={preview.src} data-testid="review-preview" alt="Proposed change at the annotated frame" />}
            <div className="row-actions">
              <button className="btn small ghost" disabled={saving} onClick={() => void decide(comment, "preview")}>Preview</button>
              <button className="btn small" disabled={saving} onClick={() => void decide(comment, "accept")}>Accept</button>
              <button className="btn small ghost" disabled={saving} onClick={() => void decide(comment, "reject")}>Reject</button>
            </div>
          </>}
        </article>)}
      </section>}
      {active && draft && (
        <div className="comment-popover" data-testid="comment-popover" style={{ left: Math.max(0, Math.min(left, width - 280)), top: Math.min(bottom + 12, height - 10) }} onPointerDown={(e) => e.stopPropagation()}>
          <div className="comment-targets" data-testid="comment-targets">
            {draft.candidates.length === 0 ? (
              "Nothing is drawn there at this frame."
            ) : (
              <>
                Changes:{" "}
                {draft.candidates.slice(0, 4).map((c) => (
                  <label key={c.node_id} className="comment-target-choice">
                    <input
                      type="checkbox"
                      checked={draft.targets.includes(c.node_id)}
                      onChange={(e) => setDraft({ ...draft, targets: e.target.checked ? [...draft.targets, c.node_id] : draft.targets.filter((t) => t !== c.node_id) })}
                    />
                    {c.name}
                  </label>
                ))}
              </>
            )}
          </div>
          <textarea autoFocus data-testid="comment-text" placeholder="What should change here?" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onDone()} />
          <div className="comment-actions">
            <button className="btn small" onClick={() => setDraft(undefined)} data-testid="comment-redraw">
              Redraw
            </button>
            <button className="btn small" disabled={!text.trim() || saving} onClick={() => void save(false)} data-testid="comment-save">
              Save
            </button>
            <button className="btn small primary" disabled={!text.trim() || saving || !draft.targets.length} onClick={() => void save(true)} data-testid="comment-ask-agent">
              Ask agent
            </button>
          </div>
        </div>
      )}
    </>
  );
}
