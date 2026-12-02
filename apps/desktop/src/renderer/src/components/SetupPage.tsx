/**
 * Settings → Setup Center: what LayerStage can use on this computer, in three
 * groups (Essential, AI connections, Optional extras). Each row shows its real
 * status (green: found, red: missing) and one action the person may take:
 * Install (only on a press, with its download size), Connect (opens the
 * Settings page that owns it) or Choose folder. Nothing installs by itself.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, Download, ExternalLink, FolderPlus, Link2, Loader2, RefreshCw, X } from "lucide-react";
import { SETUP_GROUPS, SETUP_ITEMS, type SetupItem, type SetupItemId, type SetupItemInfo, type SetupProgress } from "../../../shared/setup.ts";
import { useSettings } from "../settings.ts";
import { useEditor } from "../store.ts";

type ById<T> = Partial<Record<SetupItemId, T>>;

/** The status word for a row: what the person sees in the pill. */
export function setupStatus(info: SetupItemInfo, item: SetupItem | undefined, state: { checking?: boolean; installing?: boolean; failed?: boolean }): { text: string; tone: "ok" | "bad" | "busy" } {
  if (state.installing) return { text: info.action === "choose" ? "Choosing…" : "Installing…", tone: "busy" };
  if (!item) return { text: "Checking…", tone: "busy" };
  if (item.installed) return { text: info.action === "install" ? "Installed" : "Configured", tone: "ok" };
  if (state.failed && info.action === "install") return { text: "Installation failed", tone: "bad" };
  if (info.action === "connect") return { text: "Not connected", tone: "bad" };
  if (info.action === "choose") return { text: "Not set", tone: "bad" };
  return { text: info.required ? "Missing · needed to export" : "Missing", tone: "bad" };
}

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
    // Cancelling a folder picker is not a failure.
    else if (!(id === "sounds" && /No folder was chosen/.test(result.error))) setErrors((x) => ({ ...x, [id]: result.error }));
    setInstalling(undefined);
    setProgress(undefined);
    // What needed this one (Python) can be installed now.
    for (const other of SETUP_ITEMS) if (other.needs === id) void checkOne(other.id);
  };

  const anyChecking = SETUP_ITEMS.some((i) => checking[i.id]);
  const ffmpeg = items.ffmpeg;
  const agentsReady = (["codex", "claude"] as const).filter((id) => items[id]?.installed).length;
  const extras = SETUP_ITEMS.filter((i) => i.group === "extras");
  const extrasReady = extras.filter((i) => items[i.id]?.installed).length;
  return (
    <div className="setup-page" data-testid="setup-page">
      <div className="explainer">
        <strong>Setup Center:</strong> what LayerStage can use on this computer. <span className="setup-key ok">Green</span> means it is here, <span className="setup-key bad">red</span> means it is missing or not connected. Nothing installs unless you press Install, and each one shows how much it downloads. Accounts you connect (Codex, Claude Code, ElevenLabs) are yours, with their own limits and costs.
      </div>
      <div className="connect-head">
        <h3 data-testid="setup-summary">{!ffmpeg ? "Checking this computer…" : ffmpeg.installed ? "Ready to export video" : "Install FFmpeg to export video"}</h3>
        <button className="btn small ghost" data-testid="setup-recheck" disabled={anyChecking || Boolean(installing)} onClick={checkAll}>
          <RefreshCw size={12} className={anyChecking ? "spin" : ""} /> Check again
        </button>
      </div>
      {SETUP_GROUPS.map((group) => (
        <section key={group.id} className="setup-group" data-testid={`setup-group-${group.id}`}>
          <div className="setup-group-head">
            <h4>{group.title}</h4>
            <span className="muted small">
              {group.id === "agents" ? `${agentsReady ? `${agentsReady} of 2 agents ready for AI Studio` : "No AI Studio agent yet"}` : group.id === "extras" ? `${extrasReady} of ${extras.length} set up` : ""}
            </span>
          </div>
          <p className="muted small setup-group-note">{group.note}</p>
          <div className="agent-cards">
            {SETUP_ITEMS.filter((i) => i.group === group.id).map((info) => (
              <SetupRow
                key={info.id}
                info={info}
                item={items[info.id]}
                checking={Boolean(checking[info.id])}
                running={installing === info.id}
                locked={Boolean(installing)}
                progress={installing === info.id && progress?.id === info.id ? progress : undefined}
                error={errors[info.id]}
                justInstalled={Boolean(installed[info.id])}
                onInstall={() => void install(info.id)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function SetupRow({ info, item, checking, running, locked, progress, error, justInstalled, onInstall }: { info: SetupItemInfo; item: SetupItem | undefined; checking: boolean; running: boolean; locked: boolean; progress: SetupProgress | undefined; error: string | undefined; justInstalled: boolean; onInstall(): void }) {
  const openSettings = useSettings((s) => s.openSettings);
  const busy = checking && !item;
  const here = item?.installed === true;
  const status = setupStatus(info, item, { installing: running, failed: Boolean(error) });
  const state = running ? "installing" : busy ? "checking" : here ? "installed" : error && info.action === "install" ? "failed" : "missing";
  return (
    <div className={`agent-card setup-item${here ? " ready" : item ? " missing" : ""}`} data-testid={`setup-${info.id}`} data-state={state}>
      <div className="agent-card-head">
        <span className={`status-dot${status.tone === "ok" ? " ok" : status.tone === "bad" ? " bad" : ""}`} />
        <strong>{info.name}</strong>
        <span className={`pill${status.tone === "ok" ? " ok" : status.tone === "bad" ? " bad" : ""}`} data-testid={`setup-status-${info.id}`}>
          {status.text}
        </span>
        <div className="tl-spacer" />
        {item && info.action === "install" && !here && item.installable && (
          <button className="btn small" data-testid={`setup-install-${info.id}`} disabled={locked} onClick={onInstall}>
            {running ? <Loader2 size={12} className="spin" /> : <Download size={12} />} {running ? "Installing…" : "Install"}
          </button>
        )}
        {item && info.action === "install" && !here && !item.installable && (
          <a className="btn small ghost" href={info.url} target="_blank" rel="noreferrer">
            <ExternalLink size={12} /> Download page
          </a>
        )}
        {item && info.action === "connect" && info.connect_tab && (
          <button className={`btn small${here ? " ghost" : ""}`} data-testid={`setup-connect-${info.id}`} onClick={() => openSettings(info.connect_tab!)}>
            <Link2 size={12} /> {here ? "Manage" : "Connect"}
          </button>
        )}
        {item && info.action === "choose" && item.installable && (
          <button className={`btn small${here ? " ghost" : ""}`} data-testid={`setup-install-${info.id}`} disabled={locked} onClick={onInstall}>
            <FolderPlus size={12} /> {here ? "Add folder" : "Choose folder"}
          </button>
        )}
      </div>
      <p className="setup-purpose">{info.purpose}</p>
      {item && (
        <p className="muted small setup-detail" data-testid={`setup-detail-${info.id}`}>
          {item.detail}
          {!here && item.blocked ? ` ${item.blocked}` : ""}
        </p>
      )}
      {!here && info.size && <p className="muted small">Download: {info.size}.</p>}
      {info.account && <p className="muted small">Account: {info.account}</p>}
      {running && info.action === "install" && (
        <div className="setup-progress" data-testid={`setup-progress-${info.id}`}>
          <div className={`update-progress${progress?.percent === undefined ? " busy" : ""}`}>
            <span style={{ width: `${progress?.percent ?? 100}%` }} />
          </div>
          <span className="muted small">{progress?.line ?? "Starting…"}</span>
        </div>
      )}
      {error && (
        <div className="test-result bad">
          <X size={13} />
          <span>{error}</span>
        </div>
      )}
      {justInstalled && here && (
        <div className="test-result ok">
          <Check size={13} />
          <span>{info.action === "choose" ? "Saved. Agents look in it from their next conversation." : "Installed. LayerStage uses it from now on."}</span>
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
}
