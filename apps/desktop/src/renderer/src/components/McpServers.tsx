/**
 * Settings → MCP servers: bring your own generators (voice, music, video,
 * images). LayerStage does not integrate those services; it gives their MCP
 * servers to the agents in the chat, which bring the results in as layers.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Pencil, Play, Plus, Trash2 } from "lucide-react";
import type { McpServerCheck, McpServerInfo, McpServerInput, McpServersInfo } from "../../../shared/api.ts";
import { useEditor } from "../store.ts";
import { CopyBlock, TestResult } from "./Settings.tsx";

/** Hosted generator servers that sign in with OAuth: set them up in Claude Code or Codex. */
const HOSTED: { name: string; what: string; id: string; url: string }[] = [
  { name: "ElevenLabs", what: "voice-overs, sound effects and music", id: "elevenlabs", url: "https://api.elevenlabs.io/v1/mcp" },
  { name: "Higgsfield", what: "video clips and images from models such as Kling, Veo and Sora", id: "higgsfield", url: "https://mcp.higgsfield.ai/mcp" },
];

interface Draft {
  id?: string;
  name: string;
  transport: "stdio" | "http";
  commandLine: string;
  url: string;
  /** "NAME=value" lines (program) or "Name: value" lines (web). */
  secrets: string;
  savedKeys: string[];
}

const EMPTY: Draft = { name: "", transport: "stdio", commandLine: "", url: "", secrets: "", savedKeys: [] };

const PRESETS: { name: string; draft: Partial<Draft>; note: string }[] = [
  {
    name: "ElevenLabs (API key)",
    draft: { name: "ElevenLabs", transport: "stdio", commandLine: "uvx elevenlabs-mcp", secrets: "ELEVENLABS_API_KEY=" },
    note: "ElevenLabs' local server. Needs uv (docs.astral.sh/uv) and an API key from elevenlabs.io → Developers. ElevenLabs no longer updates it; the hosted server above is their current one.",
  },
  {
    name: "Composio (API key)",
    draft: { name: "Composio", transport: "http", url: "https://connect.composio.dev/mcp", secrets: "x-consumer-api-key: " },
    note: "Composio connects 1000+ apps (Gmail, Slack, Notion, Google Drive, YouTube, ...) through one server. The free plan is enough to start. Copy your consumer API key from the Composio dashboard, connect the apps you want there, then paste the key here. Composio does not generate video or voice itself; use ElevenLabs or Higgsfield for that.",
  },
  { name: "Web server with a token", draft: { transport: "http", url: "https://", secrets: "Authorization: Bearer " }, note: "For web MCP servers that accept an API key or token in a header." },
];

/** "npx -y pkg 'a b'" → ["npx", "-y", "pkg", "a b"]. */
export function splitLine(line: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let m = re.exec(line); m; m = re.exec(line)) out.push(m[1] ?? m[2] ?? m[3]!);
  return out;
}

const joinLine = (parts: string[]) => parts.map((p) => (/[\s"']/.test(p) || p === "" ? `"${p}"` : p)).join(" ");

/** Secret lines → values to save. A saved name with an empty value keeps the saved value (null). */
export function parseSecrets(text: string, transport: Draft["transport"], saved: string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = transport === "http" ? line.indexOf(":") : line.indexOf("=");
    if (at <= 0) throw new Error(transport === "http" ? `Write headers as "Name: value" ("${line}")` : `Write variables as NAME=value ("${line}")`);
    const name = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    out[name] = value === "" && saved.includes(name) ? null : value;
  }
  return out;
}

export function McpServers() {
  const backend = useEditor((s) => s.backend);
  const [info, setInfo] = useState<McpServersInfo>();
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const [tests, setTests] = useState<Record<string, McpServerCheck | "running">>({});

  const refresh = useCallback(async () => {
    if (backend) setInfo(await backend.listMcpServers());
  }, [backend]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  if (!backend || !info) return null;
  const web = backend.kind === "web";
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...(d ?? EMPTY), ...patch }));

  const edit = (s: McpServerInfo) => {
    setError(undefined);
    setNote(undefined);
    setDraft({
      id: s.id,
      name: s.name,
      transport: s.transport,
      commandLine: s.command ? joinLine([s.command, ...(s.args ?? [])]) : "",
      url: s.url ?? "",
      secrets: (s.transport === "http" ? s.header_keys.map((k) => `${k}: `) : s.env_keys.map((k) => `${k}=`)).join("\n"),
      savedKeys: s.transport === "http" ? s.header_keys : s.env_keys,
    });
  };

  const save = async () => {
    if (!draft) return;
    try {
      const secrets = parseSecrets(draft.secrets, draft.transport, draft.savedKeys);
      const [command, ...args] = splitLine(draft.commandLine);
      const input: McpServerInput =
        draft.transport === "stdio"
          ? { ...(draft.id ? { id: draft.id } : {}), name: draft.name, transport: "stdio", command: command ?? "", args, env: secrets }
          : { ...(draft.id ? { id: draft.id } : {}), name: draft.name, transport: "http", url: draft.url.trim(), headers: secrets };
      const saved = await backend.saveMcpServer(input);
      setDraft(undefined);
      setError(undefined);
      await refresh();
      void test(saved.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const test = async (id: string) => {
    setTests((t) => ({ ...t, [id]: "running" }));
    const result = await backend.testMcpServer(id).catch((e: Error) => ({ ok: false, message: e.message, tools: [], ms: 0 }));
    setTests((t) => ({ ...t, [id]: result }));
  };

  return (
    <div className="mcp-servers" data-testid="mcp-servers">
      <p>
        Bring your own generators for voice-overs, music, video clips and images: ElevenLabs, Higgsfield, or any other MCP server. LayerStage does not resell or build these services. The agent in the chat uses them with your account, then brings each result into the project with <code>media_import</code>, where it becomes an
        editable layer on the timeline. Captions can follow the voice-over word by word.
      </p>
      {web && <p className="warning">MCP servers run in the desktop app. In the browser preview you can try the form, but nothing starts.</p>}

      <h3>Programs on this computer</h3>
      <div className="programs-setting" data-testid="run-programs">
        <p className="muted">
          Let Claude Code, Codex and the other agents run programs such as HyperFrames (<code>npx hyperframes</code>), FFmpeg or Remotion to render a clip LayerStage can't make itself. The agent saves the clip in the project's <code>renders</code> folder and places it on the timeline, with titles kept as editable text. It can never
          edit <code>project.json</code> directly.
        </p>
        <div className="segmented" role="radiogroup" aria-label="Let agents run programs">
          {(
            [
              ["never", "Never"],
              ["ask", "Ask each time"],
              ["always", "Always"],
            ] as const
          ).map(([mode, label]) => (
            <button key={mode} role="radio" aria-checked={info.run_programs === mode} className={info.run_programs === mode ? "on" : ""} data-testid={`run-programs-${mode}`} onClick={async () => setInfo(await backend.setRunPrograms(mode))}>
              {label}
            </button>
          ))}
        </div>
        {info.run_programs === "always" && <p className="warning">Agents can then run any command with your user account, including deleting files. Use “Ask each time” unless you trust the agent and the request.</p>}
        <p className="panel-note">Remotion needs a company licence for teams above its free tier; HyperFrames and FFmpeg are free. Changing this starts a fresh chat session.</p>
      </div>

      <h3>Servers you sign in to (ElevenLabs, Higgsfield)</h3>
      <p className="muted">
        These hosted servers sign in with your account in the browser (OAuth). Add them to Claude Code or Codex once, sign in there, and the Claude Code and Codex chats inside LayerStage can use them.
      </p>
      <label className="check-row" data-testid="allow-agent-mcp">
        <input type="checkbox" checked={info.allow_agent_mcp} onChange={async (e) => setInfo(await backend.setAllowAgentMcp(e.target.checked))} /> Let Claude Code and Codex in LayerStage use the MCP servers you added to them
      </label>
      <div className="hosted-servers">
        {HOSTED.map((h) => (
          <details key={h.id} className="hosted" data-testid={`hosted-${h.id}`}>
            <summary>
              <strong>{h.name}</strong> <span className="muted">· {h.what}</span>
            </summary>
            <ol className="hosted-steps">
              <li>
                In a terminal, add it to Claude Code:
                <CopyBlock label="Claude Code" text={`claude mcp add --transport http --scope user ${h.id} ${h.url}`} />
                Then run <code>claude</code>, type <code>/mcp</code>, choose {h.id} and sign in.
              </li>
              <li>
                Or add it to Codex:
                <CopyBlock label="Codex" text={`codex mcp add ${h.id} --url ${h.url}\ncodex mcp login ${h.id}`} />
              </li>
              <li>In LayerStage, start a new chat with Claude Code or Codex and ask, for example, “add a voice-over that reads the script, with captions”.</li>
            </ol>
            <p className="panel-note">Generating uses your credits with {h.name}. Check their terms for how you may use what you make.</p>
          </details>
        ))}
      </div>

      <h3>Servers LayerStage starts for every agent</h3>
      <p className="muted">These work with every agent in the chat, including API models. Use them for servers that take an API key, or that run on this computer.</p>
      {info.servers.length > 0 && (
        <div className="agent-cards">
          {info.servers.map((s) => {
            const t = tests[s.id];
            return (
              <div key={s.id} className="agent-card ready" data-testid={`mcp-server-${s.id}`}>
                <div className="agent-card-head">
                  <input
                    type="checkbox"
                    aria-label={`Use ${s.name}`}
                    checked={s.enabled}
                    onChange={async (e) => {
                      await backend.saveMcpServer({ id: s.id, name: s.name, transport: s.transport, ...(s.transport === "stdio" ? { command: s.command, args: s.args, env: Object.fromEntries(s.env_keys.map((k) => [k, null])) } : { url: s.url, headers: Object.fromEntries(s.header_keys.map((k) => [k, null])) }), enabled: e.target.checked });
                      void refresh();
                    }}
                  />
                  <strong>{s.name}</strong>
                  <span className="muted small">
                    {s.transport === "http" ? s.url : joinLine([s.command ?? "", ...(s.args ?? [])])}
                    {(s.transport === "http" ? s.header_keys : s.env_keys).length ? ` · ${(s.transport === "http" ? s.header_keys : s.env_keys).join(", ")} saved` : ""}
                  </span>
                  <div className="tl-spacer" />
                  <button className="btn small ghost" data-testid={`mcp-test-${s.id}`} disabled={t === "running"} onClick={() => void test(s.id)}>
                    {t === "running" ? <Loader2 size={12} className="spin" /> : <Play size={12} />} Test
                  </button>
                  <button className="icon-button" aria-label={`Edit ${s.name}`} onClick={() => edit(s)}>
                    <Pencil size={13} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Remove ${s.name}`}
                    onClick={async () => {
                      await backend.removeMcpServer(s.id);
                      void refresh();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                {t && t !== "running" && <TestResult result={t} />}
              </div>
            );
          })}
        </div>
      )}

      {!draft ? (
        <button className="btn" data-testid="add-mcp-server" onClick={() => (setDraft(EMPTY), setError(undefined), setNote(undefined))}>
          <Plus size={13} /> Add an MCP server
        </button>
      ) : (
        <div className="provider-form" data-testid="mcp-form">
          <h3>{draft.id ? `Edit ${draft.name}` : "New MCP server"}</h3>
          {!draft.id && (
            <div className="preset-chips">
              {PRESETS.map((p) => (
                <button key={p.name} className="chip" data-testid={`mcp-preset-${p.name}`} onClick={() => (setDraft({ ...EMPTY, ...p.draft }), setNote(p.note))}>
                  {p.name}
                </button>
              ))}
            </div>
          )}
          {note && <p className="panel-note">{note}</p>}
          <label className="field">
            <span className="field-label">Name</span>
            <input data-testid="mcp-name" placeholder="ElevenLabs" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <div className="segmented small" role="radiogroup" aria-label="Kind of server">
            <button role="radio" aria-checked={draft.transport === "stdio"} className={draft.transport === "stdio" ? "on" : ""} data-testid="mcp-kind-stdio" onClick={() => set({ transport: "stdio", secrets: "" })}>
              Program on this computer
            </button>
            <button role="radio" aria-checked={draft.transport === "http"} className={draft.transport === "http" ? "on" : ""} data-testid="mcp-kind-http" onClick={() => set({ transport: "http", secrets: "" })}>
              Web server (URL)
            </button>
          </div>
          {draft.transport === "stdio" ? (
            <label className="field">
              <span className="field-label">Command</span>
              <input data-testid="mcp-command" placeholder="npx -y @example/mcp-server" value={draft.commandLine} onChange={(e) => set({ commandLine: e.target.value })} />
            </label>
          ) : (
            <label className="field">
              <span className="field-label">URL</span>
              <input data-testid="mcp-url" placeholder="https://mcp.example.com/mcp" value={draft.url} onChange={(e) => set({ url: e.target.value })} />
            </label>
          )}
          <label className="field">
            <span className="field-label">
              {draft.transport === "stdio" ? "Environment variables, one NAME=value per line" : "Headers, one Name: value per line"}
              {draft.savedKeys.length > 0 && <span className="muted"> (leave a value empty to keep the saved one)</span>}
            </span>
            <textarea data-testid="mcp-secrets" rows={3} spellCheck={false} placeholder={draft.transport === "stdio" ? "API_KEY=…" : "Authorization: Bearer …"} value={draft.secrets} onChange={(e) => set({ secrets: e.target.value })} />
          </label>
          {error && <TestResult result={{ ok: false, message: error, ms: 0 }} />}
          <div className="row-actions">
            <button className="btn primary" data-testid="mcp-save" disabled={!draft.name.trim() || (draft.transport === "stdio" ? !draft.commandLine.trim() : !draft.url.trim())} onClick={() => void save()}>
              <Check size={13} /> Save and test
            </button>
            <button className="btn ghost" onClick={() => (setDraft(undefined), setError(undefined))}>
              Cancel
            </button>
          </div>
          <p className="panel-note">Values are encrypted on this computer and never shown again. Agents in the chat may use every tool of this server; only add servers you trust.</p>
        </div>
      )}
    </div>
  );
}
