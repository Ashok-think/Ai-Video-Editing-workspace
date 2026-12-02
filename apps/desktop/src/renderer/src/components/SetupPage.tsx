/**
 * Settings → Better results: the optional programs that make LayerStage work
 * better, each checked on this computer (green: found, red: missing) with an
 * Install button the person may press. Nothing installs by itself.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, Download, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { SETUP_ITEMS, type SetupItem, type SetupItemId, type SetupProgress } from "../../../shared/setup.ts";
import { useEditor } from "../store.ts";

type ById<T> = Partial<Record<SetupItemId, T>>;

export function SetupPage() {
  const backend = useEditor((s) => s.backend);
  const [items, setItems] = useState<ById<SetupItem>>({});
  const [checking, setChecking] = useState<ById<boolean>>({});
  const [installing, setInstalling] = useState<SetupItemId>();
  const [progress, setProgress] = useState<SetupProgress>();
  const [errors, setErrors] = useState<ById<string>>({});
  const [installed, setInstalled] = useState<ById<boolean>>({});

  const checkOne = useCallback(
    async (id: SetupItemId) => {
      if (!backend) return;
      setChecking((c) => ({ ...c, [id]: true }));
      try {
        const item = await backend.setupCheck(id);
        setItems((x) => ({ ...x, [id]: item }));
      } catch (error) {
        setErrors((x) => ({ ...x, [id]: (error as Error).message }));
      } finally {
        setChecking((c) => ({ ...c, [id]: false }));
      }
    },
    [backend],
  );
  const checkAll = useCallback(() => {
    setErrors({});
    for (const item of SETUP_ITEMS) void checkOne(item.id);
  }, [checkOne]);
  useEffect(() => checkAll(), [checkAll]);
  useEffect(() => backend?.onSetupProgress((p) => setProgress(p)), [backend]);

  const install = async (id: SetupItemId) => {
    if (!backend || installing) return;
    setInstalling(id);
    setProgress({ id });
    setErrors((x) => ({ ...x, [id]: undefined }));
    const result = await backend.setupInstall(id).catch((error: Error) => ({ ok: false as const, error: error.message }));
    const item = "item" in result ? result.item : undefined;
    if (item) setItems((x) => ({ ...x, [id]: item }));
    if (result.ok) setInstalled((x) => ({ ...x, [id]: true }));
    else setErrors((x) => ({ ...x, [id]: result.error }));
    setInstalling(undefined);
    setProgress(undefined);
    // What needed this one (Python) can be installed now.
    for (const item of SETUP_ITEMS) if (item.needs === id) void checkOne(item.id);
  };

  const ready = SETUP_ITEMS.filter((i) => items[i.id]?.installed).length;
  const anyChecking = SETUP_ITEMS.some((i) => checking[i.id]);
  return (
    <div className="setup-page" data-testid="setup-page">
      <div className="explainer">
        <strong>Better results:</strong> LayerStage edits without these. FFmpeg is the one you need to export video; the others make captions, timing and sound better. <span className="setup-key ok">Green</span> means it is on this computer. <span className="setup-key bad">Red</span> means it is missing. Nothing installs unless you press Install, and each one shows how much it downloads.
      </div>
      <div className="connect-head">
        <h3 data-testid="setup-summary">{anyChecking && !ready ? "Checking this computer…" : `${ready} of ${SETUP_ITEMS.length} ready on this computer`}</h3>
        <button className="btn small ghost" data-testid="setup-recheck" disabled={anyChecking || Boolean(installing)} onClick={checkAll}>
          <RefreshCw size={12} className={anyChecking ? "spin" : ""} /> Check again
        </button>
      </div>
      <div className="agent-cards">
        {SETUP_ITEMS.map((info) => {
          const item = items[info.id];
          const busy = checking[info.id] && !item;
          const here = item?.installed === true;
          const running = installing === info.id;
          const error = errors[info.id];
          const p = running && progress?.id === info.id ? progress : undefined;
          return (
            <div key={info.id} className={`agent-card setup-item${here ? " ready" : item ? " missing" : ""}`} data-testid={`setup-${info.id}`} data-state={busy ? "checking" : here ? "installed" : "missing"}>
              <div className="agent-card-head">
                <span className={`status-dot${busy ? "" : here ? " ok" : " bad"}`} />
                <strong>{info.name}</strong>
                <span className={`pill${here ? " ok" : busy ? "" : " bad"}`}>{busy ? "Checking…" : here ? "Installed" : info.required ? "Missing · needed to export" : "Not installed"}</span>
                <div className="tl-spacer" />
                {item && !here && item.installable && (
                  <button className="btn small" data-testid={`setup-install-${info.id}`} disabled={Boolean(installing)} onClick={() => void install(info.id)}>
                    {running ? <Loader2 size={12} className="spin" /> : <Download size={12} />} {running ? "Installing…" : "Install"}
                  </button>
                )}
                {item && !here && !item.installable && (
                  <a className="btn small ghost" href={info.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={12} /> Download page
                  </a>
                )}
              </div>
              <p className="setup-purpose">{info.purpose}</p>
              {item && (
                <p className="muted small setup-detail" data-testid={`setup-detail-${info.id}`}>
                  {item.detail}
                  {!here && item.blocked ? ` ${item.blocked}` : ""}
                </p>
              )}
              {!here && <p className="muted small">Download: {info.size}.</p>}
              {running && (
                <div className="setup-progress" data-testid={`setup-progress-${info.id}`}>
                  <div className={`update-progress${p?.percent === undefined ? " busy" : ""}`}>
                    <span style={{ width: `${p?.percent ?? 100}%` }} />
                  </div>
                  <span className="muted small">{p?.line ?? "Starting…"}</span>
                </div>
              )}
              {error && (
                <div className="test-result bad">
                  <X size={13} />
                  <span>{error}</span>
                </div>
              )}
              {installed[info.id] && here && (
                <div className="test-result ok">
                  <Check size={13} />
                  <span>Installed. LayerStage uses it from now on.</span>
                </div>
              )}
              <details className="setup-details">
                <summary>Where it comes from</summary>
                <p className="muted small">
                  {info.source}{" "}
                  <a href={info.url} target="_blank" rel="noreferrer">
                    {info.url.replace(/^https:\/\//, "")}
                  </a>
                </p>
              </details>
            </div>
          );
        })}
      </div>
    </div>
  );
}
