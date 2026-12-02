/**
 * Pro production panel: the mode that really ran, the target contract, every
 * LayerStage tool the agent called (from the MCP trace, not from the agent's
 * words), the techniques it declared and what this computer can make.
 * When a job succeeds, its composition opens and fits the viewer.
 */
import { useEffect, useState } from "react";
import { create } from "zustand";
import { Check, CircleAlert, Square, X } from "lucide-react";
import type { ProState, SceneFrameResult } from "../../../shared/api.ts";
import { setProRunning, useEditor } from "../store.ts";
import { productionStages } from "../task-state.ts";

import { NO_NARRATION_CHOICE, OWN_SCRIPT_CHOICE } from "@layerstage/edits";
import { ModelReceipt } from "./ModelControls.tsx";
import { Markdown } from "./Markdown.tsx";
import { Modal } from "./common.tsx";
import { useAgent } from "../agent-store.ts";

interface ProUi {
  open: boolean;
  dir: string;
  state: ProState | null | undefined;
  show(): void;
  hide(): void;
  refresh(): Promise<void>;
}

/** Jobs whose result was already opened, so a later refresh does not jump back. */
const opened = new Set<string>();

export const usePro = create<ProUi>((set, get) => ({
  open: false,
  dir: "",
  state: undefined,
  show: () => {
    set({ open: true });
    void get().refresh();
  },
  hide: () => set({ open: false }),
  async refresh() {
    const { backend, dir } = useEditor.getState();
    if (dir !== get().dir) set({ dir, state: undefined });
    if (!backend) return;
    const state = await backend.proState().catch(() => null);
    if (useEditor.getState().dir !== dir) return;
    set({ state });
    // A running production locks editing like an agent turn does; it unlocks when the job ends or is cancelled.
    setProRunning(Boolean(state?.running));
    const job = state?.job;
    if (job?.status === "succeeded" && job.result && !opened.has(job.job_id)) {
      opened.add(job.job_id);
      // The import changed the project on disk; the watcher brings it in. Open the result once it is there.
      const select = (tries: number) => {
        const s = useEditor.getState();
        if (s.dir !== dir) return;
        if (s.compositionId === job.result!.composition_id) return;
        if (s.project?.compositions.some((c) => c.composition_id === job.result!.composition_id)) s.selectComposition(job.result!.composition_id);
        else if (tries > 0) setTimeout(() => select(tries - 1), 300);
      };
      select(20);
    }
  },
}));

/** Keeps the Pro state fresh while the app runs. */
export function useProUpdates() {
  const backend = useEditor((s) => s.backend);
  const dir = useEditor((s) => s.dir);
  useEffect(() => {
    if (!backend) return;
    void usePro.getState().refresh();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = backend.onProChanged(() => {
      clearTimeout(t);
      t = setTimeout(() => void usePro.getState().refresh(), 250);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  }, [backend, dir]);
}

/**
 * Every stage of the production as it really is: done, running now, still to come, skipped or failed; the
 * current action, the providers in use, and the audio layers the production added. No estimated times.
 */
function ProductionStages({ state, compositionId }: { state: ProState; compositionId: string }) {
  const project = useEditor((s) => s.project);
  const trace = state.trace ?? [];
  const stages = productionStages(trace, state.job, Boolean(state.running));
  const last = trace.at(-1);
  const comp = project?.compositions.find((c) => c.composition_id === compositionId);
  const audio = comp?.nodes.filter((n) => n.type === "audio") ?? [];
  const caps = state.capabilities;
  const providers = [caps?.details["voice-provider"] ? `Voice: ${caps.details["voice-provider"]}` : caps?.missing["voice-provider"] ? "Voice: ElevenLabs not connected (the agent asks before using another voice)" : "", caps?.details["caption-provider"] ? `Captions: ${caps.details["caption-provider"]}` : ""].filter(Boolean);
  return (
    <section className="production-stages" data-testid="production-stages" aria-label="Production stages">
      <ol>
        {stages.map((s) => (
          <li key={s.id} className={`stage-${s.state}`} data-testid={`stage-${s.id}`} data-state={s.state}>
            <span className="stage-dot" aria-hidden="true">{s.state === "done" ? "✓" : s.state === "failed" ? "!" : s.state === "active" ? "●" : s.state === "skipped" ? "–" : "○"}</span>
            <span>{s.label}</span>
            {s.state === "active" && <span className="muted small"> · now</span>}
          </li>
        ))}
      </ol>
      <p className="muted small" data-testid="stage-count">{stages.filter((s) => s.state === "done").length} of {stages.filter((s) => s.state !== "skipped").length} stages done</p>
      {state.running && last && <p className="small" data-testid="stage-current">Now: {last.tool.replace(/_/g, " ")}{last.ok ? "" : " (failed, the agent is retrying)"}</p>}
      {providers.length > 0 && <p className="muted small" data-testid="stage-providers">{providers.join(" · ")}</p>}
      {audio.length > 0 && <p className="muted small" data-testid="stage-audio">Audio layers in this cut: {audio.map((n) => n.name).join(", ")}</p>}
    </section>
  );
}
export function ProPanel() {
  const backend = useEditor((s) => s.backend);
  const project = useEditor((s) => s.project);
  const [resumeError, setResumeError] = useState("");
  const open = usePro((s) => s.open);
  const state = usePro((s) => s.state);
  const hide = usePro((s) => s.hide);
  useProUpdates();
  if (!open || !backend) return null;
  const job = state?.job;
  const t = job?.target;
  const references = state?.references ?? job?.brief;
  const canRetry = job?.status === "failed" && (state?.summary?.pro_tools_used.includes("production_workspace") || state?.summary?.tools.includes("studio_reel_build"));
  return (
    <aside className="activity-drawer" aria-label="Production activity" data-testid="pro-panel"><header><h2>Production activity</h2><button aria-label="Close activity" data-testid="modal-close" className="icon-btn" onClick={hide}><X size={18}/></button></header>
      {!job && <p className="muted">No Pro production in this project yet. Choose Pro in the chat, or Create with AI with Codex or Claude Code.</p>}
      {job && t && (
        <>
          <div className="director-head">
            <span className="pill" data-testid="pro-mode">
              Mode: Pro production
            </span>
            <span className={`pill${job.status === "succeeded" ? " ok" : job.status === "failed" ? " warn" : ""}`} data-testid="pro-status">
              {job.status}
            </span>
            <span className="muted small" data-testid="pro-target">
              {t.new_composition ? "New video" : "Selected video"} · {state.strategy}
            </span>
            <div className="tl-spacer" />
            {(job.status === "running" || job.status === "paused") && (
              <button className="btn small ghost" data-testid="pro-cancel" onClick={() => void backend.proCancel().then(() => usePro.getState().refresh())}>
                <Square size={13} /> Cancel
              </button>
            )}
          </div>
          {!state.running && (canRetry || job.status === "running" || (job.status === "succeeded" && job.variant && job.variant.index < job.variant.count)) && <button className="btn small" onClick={() => { setResumeError(""); void backend.proResume().then(async (result) => { if (!result.ok) setResumeError(result.error); await usePro.getState().refresh(); }).catch((error: Error) => setResumeError(error.message)); }}>{canRetry ? "Retry saved production" : "Resume saved production"}</button>}
          {resumeError && <p role="alert" className="warning">{resumeError}</p>}
          {job.model && <ModelReceipt model={job.model} />}
          <ProductionStages state={state} compositionId={t.composition_id} />
          {job.status === "paused" && job.collaboration?.storyboard && <StoryboardApproval key={`approval-${job.job_id}`} job={job} storyboard={job.collaboration.storyboard} />}
          {Boolean(state.draftScenes?.length) && <DraftScenePreview key={`draft-${job.job_id}`} scenes={state.draftScenes!} fps={t.fps} />}
          {Boolean(state.variants?.length) && <div className="row-actions" aria-label="Finished variants">
            {state.variants?.map((variant, i) => {
              const composition = project?.compositions.find((item) => item.composition_id === variant.composition_id);
              const clip = composition?.nodes.find((node) => node.type === "video" && !node.hidden);
              const url = project && clip?.type === "video" ? backend.assetUrl(project, clip.asset_id) : undefined;
              return <div className="variant-preview" key={variant.composition_id}>
                {url && <video src={url} muted preload="metadata" controls aria-label={`Opening scene of variant ${i + 1}`} />}
                <button className="btn small ghost" onClick={() => { useEditor.getState().selectComposition(variant.composition_id); hide(); }}>Open variant {i + 1}</button>
              </div>;
            })}
          </div>}
          <details className="activity-brief"><summary>Creative brief</summary><p className="small"> {job.brief.prompt.slice(0, 400)}
            {job.brief.prompt.length > 400 ? "…" : ""}
          </p></details>
          {job.status === "failed" && (
            <p className="warning" data-testid="pro-error">
              <CircleAlert size={13} /> Pro production failed: {job.error}
            </p>
          )}
          {job.status === "succeeded" && job.result && (
            <p className="small" data-testid="pro-result">
              <Check size={13} /> Imported production {job.result.production_id} into “{job.result.composition_id}” with {job.result.creative_scenes} source-backed creative scene(s).
              {job.result.techniques.length ? ` Techniques the agent declared: ${job.result.techniques.join(", ")}.` : " The agent declared no techniques."}{" "}
              <button className="link" onClick={() => useEditor.getState().selectComposition(job.result!.composition_id)}>
                Open it
              </button>
            </p>
          )}
          {state.summary && (
            <p className="muted small" data-testid="pro-summary">
              Pro tools used: {state.summary.pro_tools_used.join(", ") || "none"} · scenes rendered: {state.summary.scenes_rendered}
              {state.summary.native_builders_tried.length ? ` · native builders refused: ${state.summary.native_builders_tried.join(", ")}` : ""}
            </p>
          )}
          <section aria-label="Reference and credits">
            <h4>Reference and credits</h4>
            {Boolean(references?.reference_assets?.length || references?.reference_urls?.length) && <ul className="small" data-testid="pro-references">
              {references?.reference_assets?.map((id) => {
                const asset = project?.assets[id];
                return <li key={id}>{asset?.path.split("/").at(-1) ?? id}{asset?.license ? ` · ${asset.license.name}` : ""}</li>;
              })}
              {references?.reference_urls?.map((url) => <li key={url}>{url}</li>)}
            </ul>}
            {state.sources?.length ? (
              <ul className="small" data-testid="pro-sources">
                {state.sources.map((s) => (
                  <li key={s.id}>
                    <strong>{s.id}</strong> ({s.role}) · usage: {s.usage ?? "undeclared"}
                    {s.license ? ` · licence: ${s.license}` : " · licence: not stated"}
                    {s.author ? ` · by ${s.author}` : ""}
                    {s.source_url ? ` · ${s.source_url}` : s.origin ? ` · ${s.origin}` : ""}
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">Source credits appear after the cut is imported.</p>}
          </section>
          <details className="activity-trace"><summary>Tool trace ({state.trace?.length ?? 0})</summary>
          <ol className="pro-trace" data-testid="pro-trace">
            {(state.trace ?? []).map((e, i) => (
              <li key={i} className={e.ok ? "" : "warn"}>
                {e.ok ? <Check size={12} /> : <X size={12} />} <code>{e.tool}</code> <span className="muted small">{e.ok && e.tool === "production_render_scene" ? e.detail?.replace(/\s+in \d+ ms$/, "") : e.detail}</span>
              </li>
            ))}
            {!state.trace?.length && <li className="muted small">No LayerStage tool calls yet.</li>}
          </ol></details>
        </>
      )}
      {state && (
        <>
          <details><summary>Techniques and local tools</summary>
          <ul className="pro-techniques" data-testid="pro-techniques">
            {state.techniques.map((x) => (
              <li key={x.id} className={x.available ? "" : "muted"}>
                <strong>{x.name}</strong> {job?.result?.techniques.includes(x.id) && <span className="pill ok">used</span>} <span className="small">{x.summary}</span>
                {!x.available && <span className="small warning"> Needs: {x.missing.join(", ")}</span>}
              </li>
            ))}
          </ul>
          <h4>This computer</h4>
          <ul className="small" data-testid="pro-capabilities">
            {Object.entries(state.capabilities.details).map(([k, v]) => (
              <li key={k}>
                <Check size={11} /> <strong>{k}</strong>: {v}
              </li>
            ))}
            {Object.entries(state.capabilities.missing).map(([k, v]) => (
              <li key={k} className="muted">
                <X size={11} /> <strong>{k}</strong>: {v}
              </li>
            ))}
          </ul>
          </details>
        </>
      )}
    </aside>
  );
}

export function DraftScenePreview({ scenes, fps }: { scenes: NonNullable<ProState["draftScenes"]>; fps: number }) {
  const backend = useEditor((state) => state.backend);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [resolution, setResolution] = useState<540 | 720>(540);
  const [position, setPosition] = useState(0);
  const [frame, setFrame] = useState<SceneFrameResult>();
  const selected = scenes.find((scene) => scene.id === id) ?? scenes[0]!;
  const last = Math.max(0, Math.round(selected.duration * fps) - 1);
  const seek = Math.min(position, last);
  useEffect(() => {
    if (!backend || !open) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const update = async () => {
      try {
        const result = await backend.proDraftFrame(selected.id, seek / fps, resolution);
        if (active) setFrame(result);
      } catch (error) {
        if (active) setFrame({ ok: false, error: (error as Error).message });
      } finally {
        if (active) timer = setTimeout(() => void update(), 900);
      }
    };
    timer = setTimeout(() => void update(), 75);
    return () => { active = false; clearTimeout(timer); };
  }, [backend, selected.id, seek, fps, resolution, open]);
  return <details className="live-scene-preview" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Live draft preview</summary>
    <div className="ai-row">
      <label className="field"><span className="field-label">Draft scene</span>
        <select value={selected.id} onChange={(event) => { setId(event.target.value); setPosition(0); setFrame(undefined); }}>
          {scenes.map((scene) => <option key={scene.id} value={scene.id}>{scene.name}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Resolution</span>
        <select value={resolution} onChange={(event) => setResolution(Number(event.target.value) === 720 ? 720 : 540)}>
          <option value={540}>540p</option><option value={720}>720p</option>
        </select>
      </label>
    </div>
    {frame?.ok && <img src={frame.url} alt="Live draft scene" data-testid="draft-scene-frame" />}
    <input aria-label="Draft scene frame" type="range" min={0} max={last} step={1} value={seek} onChange={(event) => setPosition(Number(event.target.value))} />
    <p className="muted small" role="status">{!frame ? "Loading scene source…" : frame.ok ? `Frame ${frame.frame}` : frame.error}</p>
  </details>;
}

/**
 * The script and direction choice as a pop-up: it opens by itself when a production pauses for the person, so the
 * question is never hidden in a side panel. Closing it keeps the choice waiting in the Activity panel.
 */
export function ScriptChoicePopup() {
  const job = usePro((s) => s.state?.job);
  const open = usePro((s) => s.open);
  const [closed, setClosed] = useState<string>();
  if (!job || job.status !== "paused" || !job.collaboration?.storyboard || open || closed === job.job_id) return null;
  const scripts = job.collaboration.options?.directions.some((d) => d.script);
  return (
    <Modal title={scripts ? "Choose the script" : "Choose the direction"} onClose={() => setClosed(job.job_id)} testId="script-choice" wide>
      <div className="script-choice-scroll">
        <StoryboardApproval key={`popup-${job.job_id}`} job={job} storyboard={job.collaboration.storyboard} />
      </div>
    </Modal>
  );
}

function StoryboardApproval({ job, storyboard }: { job: NonNullable<ProState["job"]>; storyboard: string }) {
  const [direction, setDirection] = useState("");
  const [selected, setSelected] = useState(job.collaboration?.options?.recommended ?? "auto");
  const [answer, setAnswer] = useState("");
  const [ownScript, setOwnScript] = useState("");
  const hasScripts = Boolean(job.collaboration?.options?.directions.some((d) => d.script));
  const [frames, setFrames] = useState<Record<string, SceneFrameResult>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = job.collaboration?.options;
  const first = options?.directions[0].preview_scene;
  const second = options?.directions[1].preview_scene;
  useEffect(() => {
    const backend = useEditor.getState().backend;
    if (!backend || !first || !second) return;
    let current = true;
    void (async () => {
      for (const scene of [first, second]) {
        if (!current) return;
        try {
          const frame = await backend.proDraftFrame(scene, .5, 540);
          if (current) setFrames((saved) => ({ ...saved, [scene]: frame }));
        } catch (problem) {
          if (current) setFrames((saved) => ({ ...saved, [scene]: { ok: false, error: (problem as Error).message } }));
        }
      }
    })();
    return () => { current = false; };
  }, [first, second]);
  const approve = async () => {
    setBusy(true);
    setError("");
    try {
      // "My own script" and "No narration" travel in the direction text; the picture follows the recommended direction.
      const text = selected === "own" ? `${OWN_SCRIPT_CHOICE} ${ownScript.trim()}${direction.trim() ? `\n${direction.trim()}` : ""}` : selected === "none" ? `${NO_NARRATION_CHOICE}${direction.trim() ? `\n${direction.trim()}` : ""}` : direction;
      const picked = selected === "own" || selected === "none" ? "auto" : selected;
      const result = await useEditor.getState().backend!.proApprove(text.slice(0, 2000), options ? { direction: picked, ...(answer && { answer }) } : undefined);
      if (!result.ok) setError(result.error);
      await usePro.getState().refresh();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <section className="storyboard-approval" data-testid="storyboard-approval">
    <h3>Review storyboard</h3>
    {options ? <>
      <fieldset className="studio-directions" disabled={busy}>
        <legend>Visual direction</legend>
        {options.directions.map((item) => {
          const frame = frames[item.preview_scene];
          return <label key={item.id} className="studio-direction">
            <span><input type="radio" name="studio-direction" aria-label={item.title} data-testid={`studio-direction-${item.id}`} value={item.id} checked={selected === item.id} onChange={() => setSelected(item.id)} /> <strong>{item.title}</strong></span>
            {item.id === options.recommended && <span className="choice-recommended">Recommended</span>}
            {frame?.ok ? <img src={frame.url} alt={`Rendered preview for ${item.title}`} /> : <span className="muted small" role="status">{frame ? "Preview unavailable" : "Rendering preview…"}</span>}
            <span>{item.concept}</span><small className="muted">{item.pacing}{item.style ? ` · style: ${item.style}` : ""}</small>
            {item.script && <p className="direction-script" data-testid={`studio-script-${item.id}`}>{item.script}</p>}
          </label>;
        })}
        {hasScripts && <label className="studio-direction">
          <span><input type="radio" name="studio-direction" data-testid="studio-direction-own" checked={selected === "own"} onChange={() => setSelected("own")} /> <strong>My own script</strong></span>
          {selected === "own" && <textarea rows={5} maxLength={1900} value={ownScript} onChange={(e) => setOwnScript(e.target.value)} placeholder="Type or paste the narration, word for word" data-testid="studio-own-script" />}
        </label>}
        {hasScripts && <label><input type="radio" name="studio-direction" data-testid="studio-direction-none" checked={selected === "none"} onChange={() => setSelected("none")} /> No narration (music, sound effects and on-screen words)</label>}
        <label><input type="radio" name="studio-direction" checked={selected === "auto"} onChange={() => setSelected("auto")} /> Let the agent decide</label>
      </fieldset>
      {options.question && <label className="field studio-question"><span>{options.question.prompt}</span>
        <select value={answer} onChange={(event) => setAnswer(event.currentTarget.value)} disabled={busy}>
          <option value="">Auto decide</option>{options.question.options.map((text) => <option key={text}>{text}</option>)}
        </select>
      </label>}
      <details><summary>Read the timed plan</summary><Markdown text={storyboard} /></details>
    </> : <Markdown text={storyboard} />}
    <label className="field"><span className="field-label">Direction or notes for {job.agent}</span>
      <textarea value={direction} onChange={(event) => setDirection(event.target.value)} maxLength={2000} rows={2} />
    </label>
    {error && <p className="warning" role="alert">{error}</p>}
    <button className="btn primary" data-testid="storyboard-approve" disabled={busy || (selected === "own" && !ownScript.trim())} onClick={() => { useAgent.getState().choose(job.agent as Parameters<ReturnType<typeof useAgent.getState>["choose"]>[0]); void approve(); }}>
      {busy ? "Resuming…" : hasScripts ? "Use this and make the video" : "Approve and produce"}
    </button>
  </section>;
}
