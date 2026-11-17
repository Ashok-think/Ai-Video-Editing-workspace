/**
 * Pro production panel: the mode that really ran, the target contract, every
 * LayerStage tool the agent called (from the MCP trace, not from the agent's
 * words), the techniques it declared and what this computer can make.
 * When a job succeeds, its composition opens and fits the viewer.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { Check, CircleAlert, Clapperboard, Square, X } from "lucide-react";
import type { ProState } from "../../../shared/api.ts";
import { useEditor } from "../store.ts";
import { Modal } from "./common.tsx";

interface ProUi {
  open: boolean;
  state: ProState | null | undefined;
  show(): void;
  hide(): void;
  refresh(): Promise<void>;
}

/** Jobs whose result was already opened, so a later refresh does not jump back. */
const opened = new Set<string>();

export const usePro = create<ProUi>((set, get) => ({
  open: false,
  state: undefined,
  show: () => {
    set({ open: true });
    void get().refresh();
  },
  hide: () => set({ open: false }),
  async refresh() {
    const backend = useEditor.getState().backend;
    if (!backend) return;
    const state = await backend.proState().catch(() => null);
    set({ state });
    const job = state?.job;
    if (job?.status === "succeeded" && job.result && !opened.has(job.job_id)) {
      opened.add(job.job_id);
      // The import changed the project on disk; the watcher brings it in. Open the result once it is there.
      const select = (tries: number) => {
        const s = useEditor.getState();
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

export function ProPanel() {
  const backend = useEditor((s) => s.backend);
  const open = usePro((s) => s.open);
  const state = usePro((s) => s.state);
  const hide = usePro((s) => s.hide);
  useProUpdates();
  if (!open || !backend) return null;
  const job = state?.job;
  const t = job?.target;
  return (
    <Modal title="Pro production" onClose={hide} testId="pro-panel" wide>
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
              {job.agent} → “{t.composition_id}”{t.new_composition ? " (new)" : ""} · {t.width}×{t.height} ({t.aspect}) · {t.fps} fps · {t.duration_seconds} s · {state.strategy}
            </span>
            <div className="tl-spacer" />
            {job.status === "running" && (
              <button className="btn small ghost" data-testid="pro-cancel" onClick={() => void backend.proCancel().then(() => usePro.getState().refresh())}>
                <Square size={13} /> Cancel
              </button>
            )}
          </div>
          <p className="small">
            <strong>Brief:</strong> {job.brief.prompt.slice(0, 400)}
            {job.brief.prompt.length > 400 ? "…" : ""}
          </p>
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
          {state.sources && (
            <>
              <h4>Sources and licences</h4>
              <ul className="small" data-testid="pro-sources">
                {state.sources.map((s) => (
                  <li key={s.id}>
                    <strong>{s.id}</strong> ({s.role}) · usage: {s.usage ?? "undeclared"}
                    {s.license ? ` · licence: ${s.license}` : " · licence: not stated"}
                    {s.author ? ` · by ${s.author}` : ""}
                    {s.source_url ? ` · ${s.source_url}` : s.origin ? ` · ${s.origin}` : ""}
                  </li>
                ))}
                {!state.sources.length && <li className="muted">No source files: every picture was made by the agent's scenes.</li>}
              </ul>
            </>
          )}
          <h4>Tool trace</h4>
          <ol className="pro-trace" data-testid="pro-trace">
            {(state.trace ?? []).map((e, i) => (
              <li key={i} className={e.ok ? "" : "warn"}>
                {e.ok ? <Check size={12} /> : <X size={12} />} <code>{e.tool}</code> <span className="muted small">{e.detail}</span> <span className="muted small">{(e.ms / 1000).toFixed(1)} s</span>
              </li>
            ))}
            {!state.trace?.length && <li className="muted small">No LayerStage tool calls yet.</li>}
          </ol>
        </>
      )}
      {state && (
        <>
          <h4>
            <Clapperboard size={13} /> Techniques {t ? `for ${state.strategy}` : ""}
          </h4>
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
        </>
      )}
    </Modal>
  );
}
