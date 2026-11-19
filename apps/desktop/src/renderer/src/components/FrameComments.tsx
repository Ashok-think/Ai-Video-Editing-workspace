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

export function agentMessage(comment: ReviewComment, names: string[]): string {
  return `Frame comment ${comment.comment_id} at ${ticksToSeconds(comment.tick).toFixed(2)} s on ${names.length ? names.map((n) => `"${n}"`).join(", ") : "an empty area"}: "${comment.text}". Read it with review_comments and look at it with review_frame, then change only the circled layer with review_apply.`;
}

export function FrameComments({ project, comp, scale, tick, active, onDone }: { project: Project; comp: Composition; scale: number; tick: number; active: boolean; onDone(): void }) {
  const backend = useEditor((s) => s.backend);
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [stroke, setStroke] = useState<[number, number][]>();
  const [draft, setDraft] = useState<Draft>();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const layerRef = useRef<HTMLDivElement>(null);

  // Reload after every revision, so resolved comments drop off.
  useEffect(() => {
    let live = true;
    backend?.listComments().then((c) => live && setComments(c), () => undefined);
    return () => {
      live = false;
    };
  }, [backend, project.revision]);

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
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setStroke([toStage(e)]);
  };
  const move = (e: RPointerEvent) => {
    if (!stroke) return;
    const p = toStage(e);
    const last = stroke.at(-1)!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) * scale >= 3) setStroke([...stroke, p]);
  };
  const up = () => {
    if (!stroke) return;
    const xs = stroke.map((p) => p[0]);
    const ys = stroke.map((p) => p[1]);
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * scale;
    // A click or a tiny scribble is not a mark.
    if (stroke.length < 4 || size < 12) return setStroke(undefined);
    const [a, b] = [stroke[0]!, stroke.at(-1)!];
    const closed = Math.hypot(a[0] - b[0], a[1] - b[1]) * scale < Math.max(40, size * 0.35);
    const mark: ReviewMark = { kind: closed ? "circle" : "freehand", points: stroke.slice(0, 2000) };
    const candidates = resolveMarkTargets(project, comp.composition_id, tick, mark);
    setDraft({ mark, candidates, targets: pickTargets(candidates) });
    setStroke(undefined);
  };

  const save = async (ask: boolean) => {
    if (!backend || !draft || !text.trim()) return;
    setSaving(true);
    try {
      const { comment } = await backend.addComment({ composition_id: comp.composition_id, tick, mark: draft.mark, text: text.trim(), targets: draft.targets });
      setComments((c) => [...c, comment]);
      if (ask) await useAgent.getState().send(agentMessage(comment, comment.targets.map(nameOf)), comment.targets);
      useEditor.getState().setNotice({ kind: "info", text: ask ? "Comment sent to the agent." : "Comment saved." });
      onDone();
    } catch (error) {
      useEditor.getState().setNotice({ kind: "error", text: `Could not save the comment: ${(error as Error).message}` });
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

  return (
    <>
      <svg className="comment-marks" viewBox={`0 0 ${comp.stage.width} ${comp.stage.height}`} style={{ width, height }} data-testid="comment-marks">
        {nearby.map((c, i) => (
          <g key={c.comment_id} className="comment-mark saved" data-testid="comment-mark">
            <path d={path(c.mark.points, c.mark.kind !== "freehand")} style={{ strokeWidth: 3 / scale }} />
            <text x={c.mark.points[0]![0]} y={c.mark.points[0]![1]} style={{ fontSize: 14 / scale }}>
              {i + 1}
            </text>
          </g>
        ))}
        {box.map((c) => (
          <rect key={c.node_id} className="comment-target" x={c.bounds.x} y={c.bounds.y} width={c.bounds.width} height={c.bounds.height} style={{ strokeWidth: 1.5 / scale }} />
        ))}
        {shown && <path className="comment-mark drawing" data-testid="comment-stroke" d={path(shown, draft?.mark.kind === "circle")} style={{ strokeWidth: 4 / scale }} />}
      </svg>
      {active && <div ref={layerRef} className="comment-layer" data-testid="comment-layer" style={{ width, height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} />}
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
