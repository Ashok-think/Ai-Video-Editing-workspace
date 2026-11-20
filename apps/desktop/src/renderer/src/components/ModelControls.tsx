import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { ModelCatalog, ModelSelection, TurnModel } from "@layerstage/agents/types";
import { saveModelPreference, useModelPreferences } from "../model-preferences.ts";
import { useEditor } from "../store.ts";

export function ModelControls({ scope, dir, active, working }: { scope: "chat" | "create"; dir?: string; active?: TurnModel; working?: boolean }) {
  const backend = useEditor((state) => state.backend);
  const value = useModelPreferences((state) => (dir && state.projects[dir]) || state.connection);
  const [catalog, setCatalog] = useState<ModelCatalog>();
  const [request, setRequest] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!backend) return;
    let current = true;
    void backend.agentModels("codex", request > 0).then(
      (result) => { if (current) setCatalog(result); },
      () => { if (current) setCatalog({ status: "error", message: "Could not load Codex models. Refresh to try again." }); },
    );
    return () => { current = false; };
  }, [backend, request]);

  const ready = catalog?.status === "ready" ? catalog : undefined;
  const selected = ready?.models.find((model) => model.id === (value.model ?? ready.defaults.model));
  const missingModel = Boolean(ready && value.model && !selected);
  const missingEffort = Boolean(ready && value.effort && !selected?.efforts.some((effort) => effort.id === value.effort));
  useEffect(() => {
    if (missingModel) {
      saveModelPreference({}, dir);
      setNotice("The saved model is unavailable. Using provider default.");
    } else if (missingEffort) {
      saveModelPreference(value.model ? { model: value.model } : {}, dir);
      setNotice("The saved reasoning effort is unavailable. Using provider default.");
    }
  }, [dir, missingModel, missingEffort, value.model]);

  const choose = (selection: ModelSelection) => {
    setNotice("");
    saveModelPreference(selection, dir);
  };
  const defaultName = ready?.models.find((model) => model.id === ready.defaults.model)?.name;
  const pending = Boolean(working && active && (value.model !== active.requested.model || value.effort !== active.requested.effort));
  return (
    <div className="model-controls" data-testid={`${scope}-model-controls`}>
      <div className="model-fields">
        <label>
          <span>Model</span>
          <select data-testid={`${scope}-model`} value={missingModel ? "" : value.model ?? ""} onChange={(event) => choose(event.target.value ? { model: event.target.value } : {})}>
            <option value="">Provider default{defaultName ? ` · ${defaultName}` : ""}</option>
            {!ready && value.model && <option value={value.model} disabled>{value.model}</option>}
            {ready?.models.map((model) => <option value={model.id} key={model.id}>{model.name}</option>)}
          </select>
        </label>
        <label>
          <span>Reasoning</span>
          <select data-testid={`${scope}-effort`} value={missingEffort ? "" : value.effort ?? ""} onChange={(event) => choose({ ...(value.model ? { model: value.model } : {}), ...(event.target.value ? { effort: event.target.value } : {}) })}>
            <option value="">Provider default</option>
            {!ready && value.effort && <option value={value.effort} disabled>{value.effort}</option>}
            {selected?.efforts.map((effort) => <option value={effort.id} key={effort.id}>{effort.name}</option>)}
          </select>
        </label>
        <button type="button" className="icon-btn model-refresh" aria-label="Refresh Codex models" title="Refresh Codex models" disabled={!catalog} onClick={() => { setCatalog(undefined); setRequest((n) => n + 1); }}>
          <RefreshCw size={13} />
        </button>
      </div>
      {(!catalog || catalog.status !== "ready" || notice || pending) && (
        <p className="muted small model-status" role="status">
          {!catalog ? "Loading Codex models…" : catalog.status !== "ready" ? catalog.message : notice || "Selection applies to the next turn."}
        </p>
      )}
    </div>
  );
}

export function ModelReceipt({ model }: { model: Pick<TurnModel, "requested"> & Partial<TurnModel> }) {
  return <p className="muted small model-receipt" data-testid="turn-model">
    Requested model {model.requested.model ?? "Provider default"}{model.requested.effort ? ` · ${model.requested.effort}` : ""}
    {model.active?.model && <> <span aria-hidden="true">·</span> Active model {model.active.model}{model.active.effort ? ` · ${model.active.effort}` : ""}</>}
  </p>;
}
