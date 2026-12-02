/**
 * Settings: a guide to how agents work with LayerStage, connections (agents
 * on this computer, API keys, using LayerStage from other apps), skills,
 * appearance, keyboard shortcuts, AI disclosure and about.
 */
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Bot, Cable, Check, ChevronDown, ChevronRight, Copy, Download, ExternalLink, FileUp, Info, KeyRound, Keyboard, Loader2, Palette, Pencil, Play, Plus, RefreshCw, ShieldCheck, Sparkles, Trash2, Wrench, X } from "lucide-react";
import type { AgentId, ApiProviderInfo } from "@layerstage/agents/types";
import type { AgentTestResult, ConnectionInfo, ExternalApp, ExternalResult, McpLaunch, SkillInfo } from "../../../shared/api.ts";
import { useAgent } from "../agent-store.ts";
import { ACCENTS, THEMES, useSettings, type LabelMode, type SettingsTab } from "../settings.ts";
import { SHORTCUTS } from "../shortcuts.ts";
import { useEditor } from "../store.ts";
import { useUpdates } from "../updates.ts";
import { Modal } from "./common.tsx";
import { McpServers } from "./McpServers.tsx";
import { SetupPage } from "./SetupPage.tsx";
import { UpdateSection } from "./UpdateNotice.tsx";

const TABS: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
  { id: "guide", label: "How it works", icon: <BookOpen size={15} /> },
  { id: "connections", label: "Connect agents", icon: <Bot size={15} /> },
  { id: "setup", label: "Better results", icon: <Wrench size={15} /> },
  { id: "api", label: "API keys", icon: <KeyRound size={15} /> },
  { id: "mcp", label: "MCP servers", icon: <Cable size={15} /> },
  { id: "skills", label: "Skills", icon: <Sparkles size={15} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={15} /> },
  { id: "shortcuts", label: "Shortcuts", icon: <Keyboard size={15} /> },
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
          {tab === "guide" && <Guide />}
          {tab === "connections" && <Connections />}
          {tab === "setup" && <SetupPage />}
          {tab === "api" && <ApiKeys />}
          {tab === "mcp" && <McpServers />}
          {tab === "skills" && <Skills />}
          {tab === "appearance" && <Appearance />}
          {tab === "shortcuts" && <Shortcuts />}
          {tab === "ai" && <Disclosure />}
          {tab === "about" && <About />}
        </div>
      </div>
    </Modal>
  );
}

/** Text with `code` spans. */
export function Rich({ text }: { text: string }) {
  return <>{text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</>;
}

// ------------------------------------------------------------------ guide

function Guide() {
  const openSettings = useSettings((s) => s.openSettings);
  const faq: { q: string; a: string }[] = [
    {
      q: "I ran `claude` in a terminal and it works. How do I use it inside LayerStage?",
      a: "That was the only setup step. Open a project, open Connect agents and press Test next to Claude Code. When it says Ready, choose Claude Code at the top of the chat panel and type your request. LayerStage starts Claude Code for you in the background, every time; you do not keep a terminal open.",
    },
    {
      q: "I ran the `npx … claude-agent-acp` command and it only says Parse error.",
      a: "That command is the small adapter LayerStage talks to. It only understands messages from LayerStage, not typing, so Parse error is expected. Close that window; LayerStage runs it itself.",
    },
    {
      q: "Do I need Claude Code, or can I use an API key?",
      a: "Either. Agents on this computer (Claude Code, Codex, Gemini CLI, Copilot) use your existing subscription. Or add any OpenAI-compatible API under API keys: OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Google Gemini, or a local model with Ollama or LM Studio. You pay that provider for what you use.",
    },
    {
      q: "Which models work?",
      a: "Models that support tool calling (function calling). Without it the model can only chat and cannot edit. Most current models from OpenAI, Anthropic through OpenRouter, Google, Mistral, Qwen and Llama 3.1+ do.",
    },
    {
      q: "Can the agent make voice-overs or AI video clips (ElevenLabs, Higgsfield, Kling, Veo)?",
      a: "Yes, with your own account. LayerStage does not build these services in: you connect their MCP servers (MCP servers page) and the agent uses them. It brings each voice-over or clip into the project with `media_import`, places it on the timeline, and can time captions to the spoken words. Generated clips are pictures without layers, so the agent keeps titles and captions as editable text on top.",
    },
    {
      q: "Can the agent see the video?",
      a: "It can render a preview frame with render_preview. Claude Code and Codex look at it. For API models, turn on “Model accepts images” for vision models; others check the layout from the project summary instead.",
    },
    {
      q: "Can I use LayerStage from Claude Desktop, Claude Code or Codex instead?",
      a: "Yes: Connect agents → “Use LayerStage from your agent app”. One click adds LayerStage to that app. It then always works on the project open in LayerStage, so keep LayerStage open.",
    },
    {
      q: "Where are my API keys kept?",
      a: "On this computer only, encrypted by Windows (or macOS Keychain, or the Linux keyring). The editor window never sees them. LayerStage sends them only to the base URL you entered.",
    },
    {
      q: "What are skills?",
      a: "Instructions you want every agent to follow, for example your brand voice or “make 9:16 ads with 3 scenes and captions”. They use the SKILL.md format from Claude Code, so you can reuse skills you already have.",
    },
    {
      q: "Why are my exports labelled AI?",
      a: "Every agent change is recorded, and exports say in their metadata that AI helped. A small visible label is optional: AI disclosure.",
    },
  ];
  return (
    <div className="guide" data-testid="guide">
      <h3>What happens when you ask the agent for a video</h3>
      <ol className="flow">
        <li>
          <strong>You type</strong> in the chat panel, for example “Make a 10 second video about our summer sale”.
        </li>
        <li>
          <strong>LayerStage starts your agent</strong> on this computer (Claude Code, Codex, … or the API model you added) and gives it LayerStage's tools for the open project. It cannot touch other files.
        </li>
        <li>
          <strong>The agent builds the video as layers</strong>: it reads the project, writes the copy, then calls tools such as storyboard_create, which create real text, shape, image, video and music layers with timing and animation, using your brand colours and fonts.
        </li>
        <li>
          <strong>Every change is checked and saved</strong> as a numbered revision. You see it appear in the editor and the timeline at once, and Ctrl+Z undoes it.
        </li>
        <li>
          <strong>You keep editing</strong> by hand or by asking again. Nothing is flattened into pixels until you export, and the export says it was made with AI.
        </li>
      </ol>

      <h3>Three ways to connect</h3>
      <div className="ways">
        <button className="way" onClick={() => openSettings("connections")}>
          <Bot size={18} />
          <strong>An agent on this computer</strong>
          <span>Claude Code, Codex, Gemini CLI or GitHub Copilot, with your own sign-in. Chat inside LayerStage.</span>
        </button>
        <button className="way" onClick={() => openSettings("api")}>
          <KeyRound size={18} />
          <strong>An API key</strong>
          <span>Any OpenAI-compatible provider or local model. Enter a base URL and key, pick a model.</span>
        </button>
        <button className="way" onClick={() => openSettings("connections")}>
          <ExternalLink size={18} />
          <strong>From your agent's own app</strong>
          <span>Add LayerStage to Claude Desktop, Claude Code or Codex and work there.</span>
        </button>
      </div>

      <h3>Questions</h3>
      <div className="faq">
        {faq.map((f) => (
          <details key={f.q}>
            <summary>
              <Rich text={f.q} />
            </summary>
            <p>
              <Rich text={f.a} />
            </p>
          </details>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ connections

export function CopyBlock({ label, text, testId }: { label: string; text: string; testId?: string }) {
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
    claudeCode: `claude mcp add --scope user ${envFlags} --transport stdio layerstage -- ${cmd}`,
    codex: `codex mcp add layerstage ${envFlags} -- ${cmd}`,
    vscode: JSON.stringify({ servers: { layerstage: { type: "stdio", command: mcp.command, args: mcp.args, env: mcp.env } } }, null, 2),
  };
}

export function TestResult({ result }: { result: AgentTestResult | ExternalResult | undefined }) {
  if (!result) return null;
  return (
    <div className={`test-result ${result.ok ? "ok" : "bad"}`} data-testid="test-result">
      {result.ok ? <Check size={13} /> : <X size={13} />}
      <span>
        {result.message.split("\n").map((line, i) => (
          <span key={i} className="line">
            <Rich text={line} />
          </span>
        ))}
        {"output" in result && result.output && <pre>{result.output.slice(0, 1500)}</pre>}
      </span>
    </div>
  );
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
  const [tests, setTests] = useState<Record<string, AgentTestResult | "running">>({});
  const [external, setExternal] = useState<Record<string, ExternalResult | "running">>({});
  const [manual, setManual] = useState(false);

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

  const test = async (id: AgentId) => {
    if (!backend) return;
    setTests((t) => ({ ...t, [id]: "running" }));
    const result = await backend.testAgent(id).catch((e: Error) => ({ ok: false, message: e.message, ms: 0 }));
    setTests((t) => ({ ...t, [id]: result }));
    void loadAgents();
  };
  const connect = async (app: ExternalApp) => {
    if (!backend?.connectExternal) return;
    setExternal((x) => ({ ...x, [app]: "running" }));
    const result = await backend.connectExternal(app).catch((e: Error) => ({ ok: false, message: e.message }));
    setExternal((x) => ({ ...x, [app]: result }));
  };
  const useInChat = (id: AgentId) => {
    choose(id);
    setLayout({ showAgent: true });
    close();
  };

  const web = info?.platform === "web";
  const snippets = info?.follow ? mcpSnippets(info.follow, info.platform) : undefined;
  const externalApps: { id: ExternalApp; name: string; text: string }[] = [
    { id: "claude-desktop", name: "Claude Desktop", text: "Adds LayerStage to Claude Desktop's settings file (a backup is kept). Quit and reopen Claude Desktop afterwards." },
    { id: "claude-code", name: "Claude Code", text: "Runs `claude mcp add --scope user …` for you. Start a new `claude` session and type `/mcp` to check." },
    { id: "codex", name: "Codex", text: "Runs `codex mcp add …` for you. Start a new `codex` session and type `/mcp` to check." },
  ];

  return (
    <div className="connections" data-testid="connections">
      <div className="explainer">
        <strong>How this works:</strong> you install and sign in to your agent once, in a terminal, the way its maker describes. After that LayerStage starts it for you in the background whenever you chat, connected to the open project. You do not type into a terminal again.
      </div>

      <div className="connect-head">
        <h3>1 · Agents on this computer (chat inside LayerStage)</h3>
        <button className="btn small ghost" data-testid="connections-recheck" disabled={checking} onClick={() => void refresh()}>
          <RefreshCw size={12} className={checking ? "spin" : ""} /> Check again
        </button>
      </div>
      {!info && <p className="muted">Checking what is installed…</p>}
      <div className="agent-cards">
        {info?.agents.map((a) => {
          const t = tests[a.id];
          const passed = t !== undefined && t !== "running" && t.ok;
          return (
            <div key={a.id} className={`agent-card${a.available ? " ready" : ""}`} data-testid={`connection-${a.id}`}>
              <div className="agent-card-head">
                <span className={`status-dot${passed ? " ok" : a.available ? " found" : ""}`} />
                <strong>{a.name}</strong>
                <span className={`pill${passed ? " ok" : ""}`}>{passed ? "Ready" : a.available ? "Installed · press Test" : "Not set up"}</span>
                <div className="tl-spacer" />
                {!a.available && (
                  <a className="btn small ghost" href={a.install_url} target="_blank" rel="noreferrer">
                    <ExternalLink size={12} /> Get {a.name}
                  </a>
                )}
                {!web && (
                  <button className="btn small ghost" data-testid={`test-${a.id}`} disabled={t === "running" || !a.available} onClick={() => void test(a.id)}>
                    {t === "running" ? <Loader2 size={12} className="spin" /> : <Play size={12} />} {t === "running" ? "Testing…" : "Test"}
                  </button>
                )}
                {a.available && screen === "editor" && (
                  <button className="btn small" data-testid={`use-${a.id}`} onClick={() => useInChat(a.id)}>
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
              {t && t !== "running" && <TestResult result={t} />}
              {t === "running" && <p className="muted small">Starting {a.name}. The first time can take up to a minute while the adapter downloads.</p>}
              <details className="setup-details" open={!a.available}>
                <summary>Steps</summary>
                <ol className="setup-steps">
                  {a.setup.map((s) => (
                    <li key={s}>
                      <Rich text={s} />
                    </li>
                  ))}
                </ol>
              </details>
            </div>
          );
        })}
      </div>
      {screen !== "editor" && !web && <p className="panel-note">Open or create a project to test an agent: the test connects it to that project.</p>}

      <h3>2 · An API key instead</h3>
      <p className="panel-note">
        No agent program? Use OpenAI, OpenRouter, Groq, Gemini, a local Ollama model and others with a base URL and key: <a href="#" onClick={(e) => (e.preventDefault(), useSettings.getState().openSettings("api"))}>API keys</a>.
      </p>

      <h3>3 · Use LayerStage from your agent app</h3>
      {web ? (
        <p className="muted">The desktop app can add LayerStage to Claude Desktop, Claude Code and Codex with one click.</p>
      ) : (
        <>
          <p className="panel-note">
            Set up once. The agent app then always works on the project that is open in LayerStage, so keep LayerStage open while you use it. The server runs inside LayerStage's own program; nothing else to install.
          </p>
          <div className="agent-cards">
            {externalApps.map((x) => {
              const r = external[x.id];
              return (
                <div key={x.id} className="agent-card" data-testid={`external-${x.id}`}>
                  <div className="agent-card-head">
                    <strong>{x.name}</strong>
                    <div className="tl-spacer" />
                    <button className="btn small" data-testid={`connect-${x.id}`} disabled={r === "running"} onClick={() => void connect(x.id)}>
                      {r === "running" ? <Loader2 size={12} className="spin" /> : <Plus size={12} />} Add LayerStage to {x.name}
                    </button>
                  </div>
                  <p className="muted small">
                    <Rich text={x.text} />
                  </p>
                  {r && r !== "running" && <TestResult result={r} />}
                </div>
              );
            })}
          </div>
          <button className="text-btn disclosure-toggle" data-testid="manual-setup" onClick={() => setManual(!manual)}>
            {manual ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Set it up by hand instead
          </button>
          {manual && snippets && (
            <>
              <CopyBlock testId="snippet-claude-desktop" label={`Claude Desktop: Settings → Developer → Edit config (${info!.claude_desktop_config}), merge under "mcpServers"`} text={snippets.claudeDesktop} />
              <CopyBlock testId="snippet-claude-code" label="Claude Code: run in a terminal" text={snippets.claudeCode} />
              <CopyBlock label="Codex: run in a terminal" text={snippets.codex} />
              <CopyBlock label="VS Code (GitHub Copilot): .vscode/mcp.json" text={snippets.vscode} />
            </>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ API keys

const PRESETS: { name: string; base_url: string; key_url?: string; local?: boolean }[] = [
  { name: "OpenAI", base_url: "https://api.openai.com/v1", key_url: "https://platform.openai.com/api-keys" },
  { name: "OpenRouter", base_url: "https://openrouter.ai/api/v1", key_url: "https://openrouter.ai/keys" },
  { name: "Google Gemini", base_url: "https://generativelanguage.googleapis.com/v1beta/openai", key_url: "https://aistudio.google.com/apikey" },
  { name: "Groq", base_url: "https://api.groq.com/openai/v1", key_url: "https://console.groq.com/keys" },
  { name: "DeepSeek", base_url: "https://api.deepseek.com/v1", key_url: "https://platform.deepseek.com/api_keys" },
  { name: "Mistral", base_url: "https://api.mistral.ai/v1", key_url: "https://console.mistral.ai/api-keys" },
  { name: "Together", base_url: "https://api.together.xyz/v1", key_url: "https://api.together.xyz/settings/api-keys" },
  { name: "Ollama (this computer)", base_url: "http://localhost:11434/v1", local: true },
  { name: "LM Studio (this computer)", base_url: "http://localhost:1234/v1", local: true },
];

interface Draft {
  id?: string;
  name: string;
  base_url: string;
  api_key: string;
  model: string;
  vision: boolean;
  has_key: boolean;
}

const EMPTY: Draft = { name: "", base_url: "", api_key: "", model: "", vision: false, has_key: false };

function ApiKeys() {
  const backend = useEditor((s) => s.backend);
  const screen = useEditor((s) => s.screen);
  const loadAgents = useAgent((s) => s.load);
  const choose = useAgent((s) => s.choose);
  const setLayout = useEditor((s) => s.setLayout);
  const close = useSettings((s) => s.closeSettings);
  const [list, setList] = useState<ApiProviderInfo[]>([]);
  const [draft, setDraft] = useState<Draft>();
  const [models, setModels] = useState<string[]>();
  const [status, setStatus] = useState<{ kind: "ok" | "bad" | "busy"; text: string }>();
  const [tests, setTests] = useState<Record<string, AgentTestResult | "running">>({});
  const [web, setWeb] = useState(false);

  const refresh = useCallback(async () => {
    if (!backend) return;
    setWeb(backend.kind === "web");
    setList(await backend.listProviders());
    void loadAgents();
  }, [backend, loadAgents]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...(d ?? EMPTY), ...patch }));

  const check = async () => {
    if (!backend || !draft) return;
    setStatus({ kind: "busy", text: "Checking the connection…" });
    try {
      const r = await backend.checkProvider({ base_url: draft.base_url, ...(draft.api_key ? { api_key: draft.api_key } : {}), ...(draft.id ? { id: draft.id } : {}) });
      setModels(r.models);
      set({ base_url: r.base_url, model: draft.model || r.models[0] || "" });
      setStatus({ kind: "ok", text: r.models.length ? `Connected. ${r.models.length} models available. Pick one below.` : "Connected, but no models were listed. Type the model name." });
    } catch (e) {
      setModels(undefined);
      setStatus({ kind: "bad", text: (e as Error).message });
    }
  };

  const save = async () => {
    if (!backend || !draft) return;
    try {
      const saved = await backend.saveProvider({
        ...(draft.id ? { id: draft.id } : {}),
        name: draft.name || new URL(draft.base_url).host,
        base_url: draft.base_url,
        model: draft.model,
        vision: draft.vision,
        // Only send a key when one was typed; editing other fields keeps the saved key.
        ...(draft.api_key ? { api_key: draft.api_key } : {}),
      });
      setDraft(undefined);
      setModels(undefined);
      setStatus(undefined);
      await refresh();
      setTests((t) => ({ ...t, [`api:${saved.id}`]: { ok: true, message: `Saved. Choose “${saved.name}” at the top of the chat panel.`, ms: 0 } }));
    } catch (e) {
      setStatus({ kind: "bad", text: (e as Error).message });
    }
  };

  const test = async (id: AgentId) => {
    if (!backend) return;
    setTests((t) => ({ ...t, [id]: "running" }));
    const result = await backend.testAgent(id).catch((e: Error) => ({ ok: false, message: e.message, ms: 0 }));
    setTests((t) => ({ ...t, [id]: result }));
  };

  return (
    <div className="api-keys" data-testid="api-keys">
      <p>
        Use any service that speaks the OpenAI chat API, or a model running on your own computer. LayerStage runs the conversation, gives the model its editing tools, and shows the steps in the chat. The model must support <strong>tool calling</strong>.
      </p>
      <p className="muted small" data-testid="api-keys-voice-note">
        ElevenLabs (voice-overs) is not added here. If it is connected in Codex or Claude Code, AI Studio already uses it. Otherwise add it under{" "}
        <button className="link" type="button" onClick={() => useSettings.getState().openSettings("mcp")}>MCP servers</button>.
      </p>
      {web && <p className="warning">API keys work in the desktop app, which keeps them on your computer. The browser preview cannot add them.</p>}

      {list.length > 0 && (
        <div className="agent-cards">
          {list.map((p) => {
            const id = `api:${p.id}` as AgentId;
            const t = tests[id];
            return (
              <div key={p.id} className="agent-card ready" data-testid={`provider-${p.name}`}>
                <div className="agent-card-head">
                  <span className={`status-dot${t && t !== "running" ? (t.ok ? " ok" : "") : " found"}`} />
                  <strong>{p.name}</strong>
                  <span className="muted small">
                    {p.model} · {new URL(p.base_url).host}
                    {p.has_key ? " · key saved" : " · no key"}
                  </span>
                  <div className="tl-spacer" />
                  <button className="btn small ghost" disabled={t === "running"} onClick={() => void test(id)}>
                    {t === "running" ? <Loader2 size={12} className="spin" /> : <Play size={12} />} Test
                  </button>
                  <button className="icon-button" aria-label={`Edit ${p.name}`} onClick={() => (setDraft({ id: p.id, name: p.name, base_url: p.base_url, api_key: "", model: p.model, vision: p.vision, has_key: p.has_key }), setModels(undefined), setStatus(undefined))}>
                    <Pencil size={13} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Remove ${p.name}`}
                    onClick={async () => {
                      await backend?.removeProvider(p.id);
                      void refresh();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                  {screen === "editor" && (
                    <button className="btn small" onClick={() => (choose(id), setLayout({ showAgent: true }), close())}>
                      Use in chat
                    </button>
                  )}
                </div>
                {t && t !== "running" && <TestResult result={t} />}
              </div>
            );
          })}
        </div>
      )}

      {!draft ? (
        <button className="btn" data-testid="add-provider" disabled={web} onClick={() => (setDraft(EMPTY), setModels(undefined), setStatus(undefined))}>
          <Plus size={13} /> Add an API connection
        </button>
      ) : (
        <div className="provider-form" data-testid="provider-form">
          <h3>{draft.id ? `Edit ${draft.name}` : "New API connection"}</h3>
          <div className="preset-chips">
            {PRESETS.map((p) => (
              <button key={p.name} className={`chip${draft.base_url === p.base_url ? " on" : ""}`} data-testid={`preset-${p.name}`} onClick={() => (set({ name: draft.name || p.name.replace(/ \(this computer\)/, ""), base_url: p.base_url }), setModels(undefined), setStatus(undefined))}>
                {p.name}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Base URL</span>
            <input data-testid="provider-url" placeholder="https://api.example.com/v1" value={draft.base_url} onChange={(e) => (set({ base_url: e.target.value }), setModels(undefined))} />
          </label>
          <label className="field">
            <span className="field-label">
              API key {draft.has_key && <span className="muted">(saved; leave empty to keep it)</span>}
              {PRESETS.find((p) => p.base_url === draft.base_url)?.key_url && (
                <a href={PRESETS.find((p) => p.base_url === draft.base_url)!.key_url} target="_blank" rel="noreferrer">
                  {" "}
                  Get a key
                </a>
              )}
            </span>
            <input data-testid="provider-key" type="password" autoComplete="off" placeholder={PRESETS.find((p) => p.base_url === draft.base_url)?.local ? "Not needed for a local model" : "sk-…"} value={draft.api_key} onChange={(e) => set({ api_key: e.target.value })} />
          </label>
          <button className="btn" data-testid="provider-check" disabled={!draft.base_url || status?.kind === "busy"} onClick={() => void check()}>
            {status?.kind === "busy" ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Check connection and load models
          </button>
          {status && status.kind !== "busy" && <TestResult result={{ ok: status.kind === "ok", message: status.text, ms: 0 }} />}
          <label className="field">
            <span className="field-label">Model</span>
            <input data-testid="provider-model" list="provider-models" placeholder={models ? "Search or pick a model" : "Check the connection to list models, or type one"} value={draft.model} onChange={(e) => set({ model: e.target.value })} />
            <datalist id="provider-models">
              {models?.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
          {models && models.length > 0 && models.length <= 60 && (
            <div className="model-list" data-testid="model-list">
              {models.map((m) => (
                <button key={m} className={`chip${draft.model === m ? " on" : ""}`} onClick={() => set({ model: m })}>
                  {m}
                </button>
              ))}
            </div>
          )}
          <label className="field">
            <span className="field-label">Name in the chat</span>
            <input data-testid="provider-name" placeholder="OpenAI" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={draft.vision} onChange={(e) => set({ vision: e.target.checked })} /> Model accepts images (lets it look at preview frames)
          </label>
          <div className="row-actions">
            <button className="btn primary" data-testid="provider-save" disabled={!draft.base_url || !draft.model} onClick={() => void save()}>
              <Check size={13} /> Save
            </button>
            <button className="btn ghost" onClick={() => (setDraft(undefined), setStatus(undefined))}>
              Cancel
            </button>
          </div>
          <p className="panel-note">Your key is encrypted on this computer and only sent to this base URL. You pay the provider for what the model uses.</p>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ skills

const SKILL_TEMPLATE = `---
name: my-brand-ads
description: Use when making ads or social videos for our brand
---

# Our ads

- Format 9:16, 8 to 12 seconds, three scenes and a call to action.
- Headlines in capitals, at most 6 words. Friendly, no exclamation marks.
- Always use the brand colours and fonts; never invent new colours.
- End on the logo with "Shop now".
`;

function Skills() {
  const backend = useEditor((s) => s.backend);
  const [skills, setSkills] = useState<SkillInfo[]>([]);
  const [open, setOpen] = useState<string>();
  const [editor, setEditor] = useState<string>();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  const refresh = useCallback(async () => backend && setSkills(await backend.listSkills()), [backend]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (task: () => Promise<unknown>, ok?: string) => {
    try {
      await task();
      if (ok) setMessage({ ok: true, text: ok });
      await refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <div className="skills" data-testid="skills">
      <p>
        Skills are instructions every agent follows in LayerStage, in Claude Code's <code>SKILL.md</code> format: a short <code>name</code> and <code>description</code>, then plain instructions. Use them for your brand voice, video formats, or how you like captions. Enabled skills are sent to the agent with the first message of each conversation.
      </p>
      <div className="row-actions">
        <button className="btn" data-testid="skill-write" onClick={() => setEditor(SKILL_TEMPLATE)}>
          <Plus size={13} /> Write a skill
        </button>
        {backend?.kind === "desktop" && (
          <button className="btn ghost" data-testid="skill-import" onClick={() => void run(async () => (await backend.addSkill()) ?? undefined, "Skill added.")}>
            <FileUp size={13} /> Import a SKILL.md file
          </button>
        )}
      </div>
      {message && <TestResult result={{ ok: message.ok, message: message.text, ms: 0 }} />}
      {editor !== undefined && (
        <div className="skill-editor">
          <textarea data-testid="skill-text" rows={12} value={editor} onChange={(e) => setEditor(e.target.value)} spellCheck={false} />
          <div className="row-actions">
            <button className="btn primary" data-testid="skill-save" onClick={() => void run(async () => (await backend!.addSkill(editor), setEditor(undefined)), "Skill saved. New conversations use it.")}>
              <Check size={13} /> Save skill
            </button>
            <button className="btn ghost" onClick={() => setEditor(undefined)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <div className="agent-cards">
        {skills.map((s) => (
          <div key={s.name} className="agent-card" data-testid={`skill-${s.name}`}>
            <div className="agent-card-head">
              <label className="switch" title={s.enabled ? "On: agents use this skill" : "Off"}>
                <input type="checkbox" checked={s.enabled} data-testid={`skill-toggle-${s.name}`} onChange={(e) => void run(() => backend!.setSkillEnabled(s.name, e.target.checked))} />
                <span />
              </label>
              <strong>{s.name}</strong>
              {s.builtin && <span className="pill">built in</span>}
              <div className="tl-spacer" />
              <button className="btn small ghost" onClick={() => setOpen(open === s.name ? undefined : s.name)}>
                {open === s.name ? "Hide" : "View"}
              </button>
              {backend?.installSkillInClaudeCode && (
                <button className="btn small ghost" title="Write it to ~/.claude/skills so Claude Code uses it outside LayerStage too" onClick={() => void run(async () => setMessage({ ok: true, text: `Installed in Claude Code: ${await backend.installSkillInClaudeCode!(s.name)}` }))}>
                  <Download size={12} /> Install in Claude Code
                </button>
              )}
              {!s.builtin && (
                <>
                  <button className="icon-button" aria-label={`Edit ${s.name}`} onClick={() => setEditor(`---\nname: ${s.name}\ndescription: ${s.description}\n---\n\n${s.body}\n`)}>
                    <Pencil size={13} />
                  </button>
                  <button className="icon-button" aria-label={`Delete ${s.name}`} onClick={() => void run(() => backend!.removeSkill(s.name))}>
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
            <p className="muted small">{s.description}</p>
            {open === s.name && <pre className="skill-body">{s.body}</pre>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ other pages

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
        LayerStage records who made every change: you, or an AI agent (Claude Code, Codex, or the API model you chose, by name). Exports say so: the file metadata always reads, for example, <em>“Created with LayerStage. AI-assisted by Claude Code (5 layers generated).”</em>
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
  const version = useUpdates((s) => s.state?.current);
  return (
    <div>
      <p>
        <strong data-testid="about-version">LayerStage {version && version !== "preview" ? version : "preview"}</strong>: a local editor for AI-made videos and images that stay editable layer by layer.
      </p>
      <p className="muted">Your projects, renders and exports stay on this computer. Agents run as your own programs with your own accounts, or through the API keys you add.</p>
      <p className="muted">
        Video export needs FFmpeg on this computer. <button className="link" type="button" data-testid="about-setup" onClick={() => useSettings.getState().openSettings("setup")}>Better results</button> checks for it and for the optional speech and sound tools, and installs them when you press Install.
      </p>
      <UpdateSection />
    </div>
  );
}
