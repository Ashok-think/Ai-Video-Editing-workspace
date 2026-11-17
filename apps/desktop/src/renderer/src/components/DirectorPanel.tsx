/**
 * The Production panel / Director view of a project made with Create with
 * AI. Everything shown is read from the project's creative files: the job's
 * real steps and revisions, the measured shots of each clip, the reference
 * fingerprint, the hooks and storyboard with their score breakdowns, and the
 * QA findings with the contact sheet. Nothing is estimated here.
 */
import { useEffect, useState } from "react";
import { create } from "zustand";
import { Pause, Play, RotateCcw, Square, Check } from "lucide-react";
import { TICKS_PER_SECOND } from "@layerstage/core";
import type { CreativeState } from "../../../shared/api.ts";
import { useEditor } from "../store.ts";
import { Modal } from "./common.tsx";

type Tab = "progress" | "media" | "reference" | "plan" | "qa";

export const useDirectorUi = create<{ tab: Tab | undefined; show(tab?: Tab): void; hide(): void }>((set) => ({
  tab: undefined,
  show: (tab = "progress") => set({ tab }),
  hide: () => set({ tab: undefined }),
}));

const sec = (t: number) => `${(t / TICKS_PER_SECOND).toFixed(1)}s`;

export function DirectorPanel() {
  const backend = useEditor((s) => s.backend);
  const dir = useEditor((s) => s.dir);
  const tab = useDirectorUi((s) => s.tab);
  const show = useDirectorUi((s) => s.show);
  const hide = useDirectorUi((s) => s.hide);
  const [state, setState] = useState<CreativeState | null>();
  const [error, setError] = useState<string>();
  const refresh = () => backend?.creativeState().then(setState, (e: Error) => setError(e.message));
  useEffect(() => {
    if (tab) void refresh();
  }, [tab, dir]);
  useEffect(() => {
    if (!backend || !tab) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    return backend.onDirectorProgress(() => {
      clearTimeout(t);
      t = setTimeout(() => void refresh(), 300);
    });
  }, [backend, tab]);
  if (!tab || !backend) return null;
  const act = async (action: Parameters<typeof backend.directorAction>[0], arg?: unknown) => {
    setError(undefined);
    try {
      await backend.directorAction(action, arg);
      setTimeout(() => void refresh(), 400);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const job = state?.job;
  return (
    <Modal title="AI Director" onClose={hide} testId="director-panel" wide>
      {state === null && <p className="muted">This project was not made with Create with AI.</p>}
      {state && (
        <>
          <div className="director-head">
            <span className={`pill${job?.status === "succeeded" ? " ok" : job?.status === "failed" ? " warn" : ""}`} data-testid="director-status">
              {job ? job.status : "no job"}
            </span>
            <span className="muted small">
              {state.brief.name} · {state.brief.format.replace(/_/g, " ")} · {state.brief.aspect} · {state.brief.duration_seconds}s
            </span>
            <div className="tl-spacer" />
            {state.running && (
              <>
                <button className="btn small" data-testid="director-pause" onClick={() => void act("pause")}>
                  <Pause size={13} /> Pause
                </button>
                <button className="btn small ghost" onClick={() => void act("cancel")}>
                  <Square size={13} /> Cancel
                </button>
              </>
            )}
            {!state.running && job && ["paused", "failed", "interrupted"].includes(job.status) && (
              <button className="btn small" data-testid="director-resume" onClick={() => void act("resume")}>
                <Play size={13} /> Resume
              </button>
            )}
          </div>
          <div className="director-tabs" role="tablist">
            {(["progress", "media", "reference", "plan", "qa"] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={`chip${tab === t ? " on" : ""}`} data-testid={`director-tab-${t}`} onClick={() => show(t)}>
                {t === "qa" ? "Quality check" : t === "plan" ? "Hooks and storyboard" : t[0]!.toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
          {error && <p className="warning">{error}</p>}
          {state.errors?.map((e) => (
            <p key={e} className="warning small">
              Could not read: {e}
            </p>
          ))}
          {tab === "progress" && job && (
            <ol className="director-steps" data-testid="director-steps">
              {job.steps.map((s) => (
                <li key={s.name} className={`step-${s.status}`}>
                  <strong>{s.name.replace(/_/g, " ")}</strong>
                  <span className="pill">{s.status}</span>
                  {s.revision !== undefined && <span className="muted small">revision {s.revision}</span>}
                  <div className="muted small">{s.detail ?? ""}</div>
                </li>
              ))}
              {job.error && <li className="warning">Failed at {job.error.step}: {job.error.message}</li>}
              {job.warnings.length > 0 && (
                <li>
                  <strong>Notes</strong>
                  <ul className="muted small">
                    {job.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </li>
              )}
              <li className="muted small">Saved revisions from this job: {job.revisions.join(", ") || "none yet"}</li>
            </ol>
          )}
          {tab === "media" && (
            <div className="director-media" data-testid="director-media">
              {state.analyses.map((a) => (
                <section key={a.asset_id}>
                  <h3>
                    {a.asset_id} <span className="muted small">{a.kind} · {sec(a.duration)} · {a.frames_inspected} frames inspected at {a.sample_fps} fps</span>
                  </h3>
                  {a.audio && (
                    <p className="muted small">
                      {a.audio.bpm} BPM · {a.audio.beats} beats ({a.audio.strong_beats} strong) · peak {a.audio.peak_dbfs} dBFS · RMS {a.audio.rms_dbfs} dBFS{a.audio.clipped_samples ? ` · ${a.audio.clipped_samples} clipped samples` : ""}
                    </p>
                  )}
                  <div className="shot-grid">
                    {a.shots.map((s) => {
                      const used = state.plan?.storyboard.some((b) => b.shot_id === s.shot_id);
                      const cand = state.plan?.candidates.find((c) => c.shot_id === s.shot_id);
                      return (
                        <div key={s.shot_id} className={`shot-card${used ? " used" : ""}`} title={a.methods.join("\n")}>
                          {s.thumb && state.thumbs[s.thumb] ? <img src={state.thumbs[s.thumb]} alt="" /> : <span className="shot-noimg" />}
                          <span className="small">
                            {sec(s.start)}–{sec(s.end)} {used && <strong>used</strong>}
                          </span>
                          <span className="muted small">
                            light {s.brightness} · sharp {s.sharpness} · motion {s.motion}
                            {s.dark_share ? ` · dark ${Math.round(s.dark_share * 100)}%` : ""}
                          </span>
                          {cand && <span className="muted small">{cand.reason}</span>}
                          {s.tags.length > 0 && <span className="small">tags: {s.tags.join(", ")}</span>}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
              {!state.analyses.length && <p className="muted">No footage or music was analysed.</p>}
            </div>
          )}
          {tab === "reference" && (
            <div data-testid="director-reference">
              {!state.reference && <p className="muted">No reference video was given.</p>}
              {state.reference && (
                <>
                  <p className="muted small">Measured from the reference. Only these numbers are used; none of its frames or sound are copied. Switch a feature off and rebuild to ignore it.</p>
                  <ul className="ref-features">
                    {state.reference.features.map((f) => (
                      <li key={f.id}>
                        <label>
                          <input type="checkbox" checked={f.enabled} onChange={(e) => void act("reference", { [f.id]: e.target.checked })} /> <strong>{f.label}</strong> {f.value}
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="muted small">Not measured: {state.reference.not_measured.join("; ")}.</p>
                  <button className="btn small" disabled={state.running} onClick={() => void act("rebuild")}>
                    <RotateCcw size={13} /> Re-plan with these settings
                  </button>
                </>
              )}
            </div>
          )}
          {tab === "plan" && state.plan && (
            <div data-testid="director-plan">
              <p className="muted small">
                {state.plan.structure.join(" → ")} · {state.plan.storyboard.length} shots · look {state.plan.look}
                {state.plan.letterbox ? " · letterbox" : ""} · {state.plan.search.method} search over {state.plan.search.explored} options{state.plan.search.timed_out ? " (time limit: best plan kept)" : ""}
              </p>
              {!state.plan.approved && (
                <button className="btn" data-testid="director-approve" onClick={() => void act("approve")}>
                  <Check size={14} /> Approve storyboard and build
                </button>
              )}
              <h3>Hooks</h3>
              <p className="muted small">Scores are rule-of-thumb fit (relevance to your topic, clarity, footage available, strength of the opening shot), not a prediction of views.</p>
              <ul className="hook-list" data-testid="director-hooks">
                {state.plan.hooks.map((h) => (
                  <li key={h.hook_id} className={h.chosen ? "chosen" : ""}>
                    <strong>“{h.text}”</strong> <span className="pill">{h.kind.replace(/_/g, " ")}</span>
                    <span className="muted small">
                      total {h.scores.total} · relevance {h.scores.relevance} · clarity {h.scores.clarity} · footage {h.scores.footage} · opening shot {h.scores.visual_strength}
                    </span>
                    {!h.chosen && (
                      <button className="btn small ghost" disabled={state.running} onClick={() => void act("rebuild", h.hook_id)}>
                        Use this hook
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <h3>Storyboard</h3>
              <div className="storyboard" data-testid="director-storyboard">
                {state.plan.storyboard.map((s) => (
                  <div key={s.index} className={`board-shot beat-${s.beat}`}>
                    {s.thumb && state.thumbs[s.thumb] ? <img src={state.thumbs[s.thumb]} alt="" /> : <span className="shot-noimg" />}
                    <div>
                      <strong>
                        {s.index + 1}. {s.beat}
                      </strong>{" "}
                      <span className="muted small">
                        {sec(s.duration)} · in {s.transition}
                        {s.move && s.move !== "none" ? ` · ${s.move}` : ""}
                        {s.enter ? ` · text ${s.enter}` : ""}
                      </span>
                      {s.text && <div>“{s.text}”</div>}
                      {s.sfx.map((x, i) => (
                        <div key={i} className="muted small">
                          sound {x.sound}: {x.why}
                        </div>
                      ))}
                      <div className="muted small">{s.reason}</div>
                    </div>
                  </div>
                ))}
              </div>
              <ul className="muted small">
                {state.plan.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}
          {tab === "qa" && (
            <div data-testid="director-qa">
              {!state.qa && <p className="muted">No quality check has run yet.</p>}
              {state.qa && (
                <>
                  <p className="muted small">
                    Revision {state.qa.revision} · {state.qa.checks.length} checks: {state.qa.checks.join(", ")} · {state.qa.passes} fix pass(es). No problems found means none of these checks failed; it is not a verdict on the edit.
                  </p>
                  <ul className="qa-list">
                    {state.qa.findings.map((f) => (
                      <li key={f.id} className={`qa-${f.severity}`}>
                        <span className="pill">{f.intentional ? "planned" : f.severity}</span> <strong>{f.check}</strong> {f.message}
                      </li>
                    ))}
                    {!state.qa.findings.length && <li>No problems measured.</li>}
                  </ul>
                  {state.qa.export && (
                    <p className="small">
                      Export: {state.qa.export.frames}/{state.qa.export.expected_frames} frames · peak {state.qa.export.peak_dbfs ?? "n/a"} dBFS · mean {state.qa.export.mean_dbfs ?? "n/a"} dBFS
                    </p>
                  )}
                  {state.sheet && <img className="qa-sheet" src={state.sheet} alt="Contact sheet of the video" />}
                </>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
