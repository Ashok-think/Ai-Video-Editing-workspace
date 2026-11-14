/**
 * Settings: appearance (themes and accent colour), keyboard shortcuts,
 * connections to AI agents, AI disclosure on exports, and about.
 */
import { useCallback, useEffect, useState } from "react";
import { Bot, Check, Copy, ExternalLink, Info, Keyboard, Palette, RefreshCw, ShieldCheck, X } from "lucide-react";
import type { AgentId } from "@layerstage/agents/types";
import type { ConnectionInfo, McpLaunch } from "../../../shared/api.ts";
import { useAgent } from "../agent-store.ts";
import { ACCENTS, THEMES, useSettings, type LabelMode, type SettingsTab } from "../settings.ts";
import { MOD, SHORTCUTS } from "../shortcuts.ts";
import { useEditor } from "../store.ts";
import { Modal } from "./common.tsx";

const TABS: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
  { id: "appearance", label: "Appearance", icon: <Palette size={15} /> },
  { id: "shortcuts", label: "Shortcuts", icon: <Keyboard size={15} /> },
  { id: "connections", label: "Connections", icon: <Bot size={15} /> },
  { id: "ai", label: "AI disclosure", icon: <ShieldCheck size={15} /> },
  { id: "about", label: "About", icon: <Info size={15} /> },
];

export function SettingsDialog() {
  const tab = useSettings((s) => s.open);
  const close = useSettings((s) => s.closeSettings);
  const openSettings = useSettings((s) => s.openSettings);
  if (!tab) return null;
  return (
    <Modal title="Settings" onClose={close} testId="settings" wide>
      <div className="settings">
        <nav className="settings-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} data-testid={`settings-tab-${t.id}`} className={`settings-tab${tab === t.id ? " on" : ""}`} onClick={() => openSettings(t.id)}>
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
        <div className="settings-page">
          {tab === "appearance" && <Appearance />}
          {tab === "shortcuts" && <Shortcuts />}
          {tab === "connections" && <Connections />}
          {tab === "ai" && <Disclosure />}
          {tab === "about" && <About />}
        </div>
      </div>
    </Modal>
  );
}

function Appearance() {
  const theme = useSettings((s) => s.theme);
  const accent = useSettings((s) => s.accent);
  const setTheme = useSettings((s) => s.setTheme);
  const setAccent = useSettings((s) => s.setAccent);
  return (
    <>
      <h3>Theme</h3>
      <div className="theme-grid">
        {THEMES.map((t) => (
          <button key={t.id} className={`theme-card${theme === t.id ? " on" : ""}`} data-testid={`theme-${t.id}`} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>
            <span className="theme-preview" style={{ background: t.swatch[0] }}>
              <span style={{ background: t.swatch[1] }} />
              <span style={{ background: t.swatch[2] }} />
            </span>
            <span>{t.label}</span>
            {theme === t.id && <Check size={13} className="theme-check" />}
          </button>
        ))}
      </div>
      <h3>Accent colour</h3>
      <div className="accent-row">
        {ACCENTS.map((a) => (
          <button key={a.id} className={`accent-swatch${accent === a.id ? " on" : ""}`} data-testid={`accent-${a.id}`} aria-label={a.label} title={a.label} aria-pressed={accent === a.id} style={{ background: a.color }} onClick={() => setAccent(a.id)}>
            {accent === a.id && <Check size={14} />}
          </button>
        ))}
      </div>
      <p className="panel-note">Saved on this computer. Themes change the editor only, never your project's colours.</p>
    </>
  );
}

function Shortcuts() {
  return (
    <div className="shortcut-groups" data-testid="shortcut-list">
      {SHORTCUTS.map((g) => (
        <section key={g.title}>
          <h3>{g.title}</h3>
          <table className="shortcut-table">
            <tbody>
              {g.items.map((s) => (
                <tr key={s.action}>
                  <td>{s.action}</td>
                  <td>
                    {s.keys.map((k, i) => (
                      <span key={k}>
                        {i > 0 && <span className="muted"> or </span>}
                        <kbd>{k}</kbd>
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p className="panel-note">Keys follow CapCut's desktop defaults where the same action exists.</p>
    </div>
  );
}

function CopyBlock({ label, text, testId }: { label: string; text: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-block" data-testid={testId}>
      <div className="copy-head">
        <span>{label}</span>
        <button
          className="btn small ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(text).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>{text}</pre>
    </div>
  );
}

/** Quotes a command-line argument for the shell the person will paste it into. */
function quote(arg: string, platform: ConnectionInfo["platform"]): string {
  if (/^[\w./:=@-]+$/.test(arg)) return arg;
  return platform === "win32" ? `"${arg.replace(/"/g, '\\"')}"` : `'${arg.replace(/'/g, "'\\''")}'`;
}

export function mcpSnippets(mcp: McpLaunch, platform: ConnectionInfo["platform"]) {
  const env = Object.entries(mcp.env);
  const json = JSON.stringify({ mcpServers: { layerstage: { command: mcp.command, args: mcp.args, env: mcp.env } } }, null, 2);
  const cmd = [mcp.command, ...mcp.args].map((a) => quote(a, platform)).join(" ");
  const envFlags = env.map(([k, v]) => `--env ${k}=${v}`).join(" ");
  return {
    claudeDesktop: json,
    claudeCode: `claude mcp add layerstage ${envFlags} -- ${cmd}`,
    codex: `codex mcp add layerstage ${envFlags} -- ${cmd}`,
    vscode: JSON.stringify({ servers: { layerstage: { type: "stdio", command: mcp.command, args: mcp.args, env: mcp.env } } }, null, 2),
  };
}

function Connections() {
  const backend = useEditor((s) => s.backend);
  const screen = useEditor((s) => s.screen);
  const choose = useAgent((s) => s.choose);
  const loadAgents = useAgent((s) => s.load);
  const close = useSettings((s) => s.closeSettings);
  const setLayout = useEditor((s) => s.setLayout);
  const [info, setInfo] = useState<ConnectionInfo>();
  const [checking, setChecking] = useState(false);
  const refresh = useCallback(async () => {
    if (!backend) return;
    setChecking(true);
    try {
      setInfo(await backend.connectionInfo());
      void loadAgents();
    } finally {
      setChecking(false);
    }
  }, [backend, loadAgents]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const snippets = info?.mcp ? mcpSnippets(info.mcp, info.platform) : undefined;
  return (
    <div className="connections" data-testid="connections">
      <p>
        LayerStage works with the AI agent you already use, signed in with your own account. LayerStage never sees your password or API key. There are two ways to connect:
      </p>
      <ol className="connect-ways">
        <li>
          <strong>Chat inside LayerStage.</strong> Pick the agent at the top of the chat panel. It edits the open project through LayerStage's tools while you watch.
        </li>
        <li>
          <strong>Use LayerStage from your agent's own app</strong> (Claude Desktop, Claude Code, Codex, VS Code). Add the server below once per project.
        </li>
      </ol>

      <div className="connect-head">
        <h3>Agents on this computer</h3>
        <button className="btn small ghost" data-testid="connections-recheck" disabled={checking} onClick={() => void refresh()}>
          <RefreshCw size={12} className={checking ? "spin" : ""} /> Check again
        </button>
      </div>
      {!info && <p className="muted">Checking…</p>}
      <div className="agent-cards">
        {info?.agents.map((a) => (
          <div key={a.id} className={`agent-card${a.available ? " ready" : ""}`} data-testid={`connection-${a.id}`}>
            <div className="agent-card-head">
              <span className={`status-dot${a.available ? " ok" : ""}`} />
              <strong>{a.name}</strong>
              <span className={`pill${a.available ? " ok" : ""}`}>{a.available ? "Ready" : "Not set up"}</span>
              <div className="tl-spacer" />
              <a className="btn small ghost" href={a.install_url} target="_blank" rel="noreferrer">
                <ExternalLink size={12} /> Get {a.name}
              </a>
              {a.available && screen === "editor" && (
                <button
                  className="btn small"
                  data-testid={`use-${a.id}`}
                  onClick={() => {
                    choose(a.id as AgentId);
                    setLayout({ showAgent: true });
                    close();
                  }}
                >
                  Use in chat
                </button>
              )}
            </div>
            <ul className="checks">
              {a.checks.map((c) => (
                <li key={c.label} className={c.ok ? "ok" : "bad"}>
                  {c.ok ? <Check size={12} /> : <X size={12} />}
                  <span>
                    {c.label}
                    {!c.ok && c.fix && <span className="muted"> · {c.fix}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {!a.available && (
              <ol className="setup-steps">
                {a.setup.map((s) => (
                  <li key={s}>{s.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>

      <h3>Use LayerStage from Claude Desktop, Claude Code, Codex or VS Code</h3>
      {info?.platform === "web" ? (
        <p className="muted">In the desktop app this section shows the exact command for the open project.</p>
      ) : !snippets ? (
        <p className="muted">Open a project first: the command is specific to its folder.</p>
      ) : (
        <>
          <p className="panel-note">
            The server only works on <code>{info!.mcp!.project_dir}</code>. It runs inside LayerStage's own program, so you do not need to install anything else. Restart the agent's app after adding it.
          </p>
          <CopyBlock testId="snippet-claude-desktop" label={`Claude Desktop: add to ${info!.claude_desktop_config} (Settings → Developer → Edit config)`} text={snippets.claudeDesktop} />
          <CopyBlock testId="snippet-claude-code" label="Claude Code: run in a terminal" text={snippets.claudeCode} />
          <CopyBlock label="Codex: run in a terminal" text={snippets.codex} />
          <CopyBlock label="VS Code (GitHub Copilot): .vscode/mcp.json" text={snippets.vscode} />
        </>
      )}
      <p className="panel-note">
        Shortcut: {MOD}+/ lists every key. Agent changes are recorded as AI-assisted; see AI disclosure.
      </p>
    </div>
  );
}

function Disclosure() {
  const label = useSettings((s) => s.label);
  const setLabel = useSettings((s) => s.setLabel);
  const options: { id: LabelMode; title: string; text: string }[] = [
    { id: "ai", title: "When an AI was involved (recommended)", text: "Adds a small “Made with AI · LayerStage” label to the corner of videos and images that an AI agent generated or edited." },
    { id: "always", title: "Always", text: "Every export gets a label: “Made with AI · LayerStage” or “Made with LayerStage”." },
    { id: "never", title: "Never", text: "No visible label. The file metadata still says that AI was involved." },
  ];
  return (
    <div data-testid="disclosure">
      <p>
        LayerStage records who made every change: you, or an AI agent through MCP or the chat. Exports say so: the file metadata always reads, for example, <em>“Created with LayerStage. AI-assisted by Claude Code (5 layers generated).”</em> Platforms and laws increasingly ask for this.
      </p>
      <h3>Visible label on exports</h3>
      <div className="radio-cards">
        {options.map((o) => (
          <label key={o.id} className={`radio-card${label === o.id ? " on" : ""}`} data-testid={`label-${o.id}`}>
            <input type="radio" name="label" checked={label === o.id} onChange={() => setLabel(o.id)} />
            <span>
              <strong>{o.title}</strong>
              <span className="muted">{o.text}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

function About() {
  return (
    <div>
      <p>
        <strong>LayerStage 0.1.0</strong>: a local editor for AI-made videos and images that stay editable layer by layer.
      </p>
      <p className="muted">Your projects, renders and exports stay on this computer. AI agents run as your own programs with your own accounts.</p>
      <p className="muted">Video export needs FFmpeg on this computer: on Windows run winget install ffmpeg.</p>
    </div>
  );
}
