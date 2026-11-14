import { useState } from "react";
import { Download, RefreshCw, RotateCw } from "lucide-react";
import { RELEASES_URL } from "../../../shared/api.ts";
import { useEditor } from "../store.ts";
import { updateText, useUpdates } from "../updates.ts";

/** Small button in the title bar and on the home screen, shown only when an update needs the person. */
export function UpdateChip() {
  const state = useUpdates((s) => s.state);
  const backend = useEditor((s) => s.backend);
  if (!state || !backend) return null;
  if (state.status === "ready")
    return (
      <button className="update-chip" data-testid="update-restart" title={updateText(state)} onClick={() => void backend.installUpdate()}>
        <RotateCw size={13} /> Restart to update
      </button>
    );
  if (state.status === "available" && state.manual)
    return (
      <a className="update-chip" data-testid="update-download" href={RELEASES_URL} target="_blank" rel="noreferrer" title={updateText(state)}>
        <Download size={13} /> Update {state.version}
      </a>
    );
  return null;
}

/** The update part of Settings → About. */
export function UpdateSection() {
  const state = useUpdates((s) => s.state);
  const backend = useEditor((s) => s.backend);
  const [busy, setBusy] = useState(false);
  if (!state || !backend) return null;
  const off = state.status === "off";
  return (
    <div className="update-section" data-testid="updates">
      <h3>Updates</h3>
      <p data-testid="update-text" className={state.status === "error" ? "err" : undefined}>
        {updateText(state)}
      </p>
      {state.status === "downloading" && (
        <div className="update-progress" aria-label="Download progress">
          <span style={{ width: `${state.percent ?? 0}%` }} />
        </div>
      )}
      <div className="update-actions">
        {state.status === "ready" ? (
          <button className="primary" data-testid="update-install" onClick={() => void backend.installUpdate()}>
            <RotateCw size={14} /> Restart and update
          </button>
        ) : state.status === "available" && state.manual ? (
          <a className="primary" data-testid="update-open-page" href={RELEASES_URL} target="_blank" rel="noreferrer">
            <Download size={14} /> Download {state.version}
          </a>
        ) : (
          <button
            className="btn"
            data-testid="update-check"
            disabled={off || busy || state.status === "checking" || state.status === "downloading"}
            onClick={async () => {
              setBusy(true);
              await backend.checkForUpdates().finally(() => setBusy(false));
            }}
          >
            <RefreshCw size={14} /> Check for updates
          </button>
        )}
        {!off && (
          <label className="check-row">
            <input type="checkbox" data-testid="update-auto" checked={state.auto} onChange={(e) => void backend.setAutoUpdate(e.target.checked)} /> Check automatically
          </label>
        )}
      </div>
      <p className="muted small">
        Updates come from <a href={RELEASES_URL} target="_blank" rel="noreferrer">GitHub releases</a>. Each download is checked against its SHA-512 hash before it is installed. Projects are never sent anywhere.
        {state.manual && !off ? " This build cannot replace itself (unsigned macOS app or Linux .deb), so it shows a download link instead." : ""}
      </p>
    </div>
  );
}
