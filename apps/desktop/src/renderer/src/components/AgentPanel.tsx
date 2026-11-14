import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Bot, Check, ChevronDown, ChevronRight, CircleAlert, KeyRound, Loader2, RotateCcw, Settings2, Square, X, Sparkles, Wrench } from "lucide-react";
import { useSettings } from "../settings.ts";
import { useAgent, type AgentChoice, type ChatTurn } from "../agent-store.ts";
import { useComposition, useEditor } from "../store.ts";
import { MenuButton } from "./common.tsx";

const SUGGESTIONS = ["Make a video about our summer sale: up to 50% off; free shipping; ends Sunday", "Change the headline to Launch day", "Make the brand colour blue", "Add a fade in to the reel headline"];

function agentName(agents: ReturnType<typeof useAgent.getState>["agents"], id: AgentChoice) {
  return agents.find((a) => a.id === id)?.name ?? id;
}

export function AgentPanel() {
  const agents = useAgent((s) => s.agents);
  const agent = useAgent((s) => s.agent);
  const status = useAgent((s) => s.status);
  const turns = useAgent((s) => s.turns);
  const load = useAgent((s) => s.load);
  const choose = useAgent((s) => s.choose);
  const send = useAgent((s) => s.send);
  const cancel = useAgent((s) => s.cancel);
  const clear = useAgent((s) => s.clear);
  const handle = useAgent((s) => s.handle);
  const backend = useEditor((s) => s.backend);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!backend) return;
    void load();
    return backend.onAgentEvent(handle);
  }, [backend, load, handle]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  const current = agents.find((a) => a.id === agent);
  const working = status === "working" || status === "connecting";

  return (
    <aside className="agent-panel" data-testid="agent-panel">
      <div className="panel-head agent-head">
        <MenuButton
          className="agent-picker"
          testId="agent-picker"
          label={
            <>
              <span className={`agent-dot ${current?.available ? "ok" : "off"}`} />
              <span>{current?.name ?? "Choose an agent"}</span>
              <ChevronDown size={13} />
            </>
          }
        >
          {(close) => (
            <>
              <div className="menu-title">Your agents run on this computer with your own account</div>
              {agents.map((a, i) => (
                <div key={a.id}>
                  {a.id.startsWith("api:") && !agents[i - 1]?.id.startsWith("api:") && <div className="menu-title">Your API connections</div>}
                <button
                  className="menu-item agent-option"
                  data-testid={`agent-${a.id}`}
                  disabled={!a.available}
                  onClick={() => {
                    choose(a.id);
                    close();
                  }}
                >
                  <span className={`agent-dot ${a.available ? "ok" : "off"}`} />
                  <span className="agent-option-text">
                    <span>{a.name}</span>
                    <span className="menu-hint">{a.detail}</span>
                  </span>
                  {a.id === agent && <Check size={13} />}
                </button>
                </div>
              ))}
              <button
                className="menu-item"
                data-testid="picker-setup"
                onClick={() => {
                  close();
                  useSettings.getState().openSettings("connections");
                }}
              >
                <Settings2 size={14} /> Set up and test agents…
              </button>
              <button
                className="menu-item"
                data-testid="picker-api"
                onClick={() => {
                  close();
                  useSettings.getState().openSettings("api");
                }}
              >
                <KeyRound size={14} /> Add an API key (OpenAI-compatible)…
              </button>
              <div className="menu-foot">LayerStage starts the agent with its own MCP server attached, so it edits this project through checked, undoable patches.</div>
            </>
          )}
        </MenuButton>
        <div className="panel-head-actions">
          <button className="icon-button" aria-label="New conversation" title="New conversation" onClick={() => void clear()} disabled={working}>
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="chat-scroll" ref={scrollRef} data-testid="chat">
        {turns.length === 0 && (
          <div className="chat-empty">
            <Sparkles size={22} />
            <h3>Direct your edit</h3>
            <p>Describe a change and the agent edits this project. Every change appears in the editor, as a numbered revision you can undo.</p>
            {agent === "demo" && (
              <p className="demo-note" data-testid="demo-note">
                This is the offline demo assistant: a few fixed commands, not AI. In the desktop app, connect Claude Code, Codex or an API key (Settings → Connections) for real agent work.
              </p>
            )}
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="chip" onClick={() => void send(s, [])} disabled={working || !current?.available}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t) => (
          <Turn key={t.id} turn={t} name={agentName(agents, t.agent)} />
        ))}
      </div>

      <Composer disabled={!current?.available} working={working} onSend={(text, mentions) => void send(text, mentions)} onStop={() => void cancel()} agentLabel={current?.name ?? ""} />
    </aside>
  );
}

function Turn({ turn, name }: { turn: ChatTurn; name: string }) {
  const [open, setOpen] = useState(turn.state === "working");
  useEffect(() => {
    if (turn.state !== "working") setOpen(false);
  }, [turn.state]);
  const done = turn.steps.filter((s) => s.status === "completed").length;
  const failed = turn.steps.filter((s) => s.status === "failed").length;
  return (
    <div className="turn" data-testid="turn">
      <div className="bubble user">
        {turn.prompt}
        {turn.mentions.length > 0 && (
          <div className="mention-row">
            {turn.mentions.map((m) => (
              <span key={m} className="mention">
                @{m}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="agent-reply">
        <button className="steps-head" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="steps-toggle">
          {turn.state === "working" ? <Loader2 size={13} className="spin" /> : turn.state === "error" ? <CircleAlert size={13} className="err" /> : <Wrench size={13} />}
          <span>
            {turn.state === "working" ? `${name} is working` : turn.state === "error" ? `${name} hit a problem` : turn.state === "cancelled" ? "Stopped" : `Worked ${((turn.elapsed_ms ?? 0) / 1000).toFixed(1)}s`}
            {turn.steps.length > 0 && ` · ${turn.steps.length} step${turn.steps.length === 1 ? "" : "s"}`}
            {failed > 0 && ` · ${failed} failed`}
          </span>
          {turn.steps.length > 0 && (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
        </button>
        {open && turn.steps.length > 0 && (
          <ol className="steps" data-testid="steps">
            {turn.steps.map((s) => (
              <li key={s.id} className={`step ${s.status}`}>
                {s.status === "completed" ? <Check size={12} /> : s.status === "failed" ? <X size={12} /> : <Loader2 size={12} className="spin" />}
                <span>{s.title || "Tool call"}</span>
              </li>
            ))}
            {done > 0 && turn.state !== "working" && <li className="step-sum muted">{done} completed</li>}
          </ol>
        )}
        {turn.plan.length > 0 && (
          <ul className="plan">
            {turn.plan.map((p, i) => (
              <li key={i} className={p.status}>
                {p.content}
              </li>
            ))}
          </ul>
        )}
        {turn.reply && (
          <div className="bubble agent" data-testid="agent-reply">
            {turn.reply}
          </div>
        )}
        {turn.error && (
          <div className="bubble error" data-testid="agent-error">
            {turn.error}
            <button className="btn small error-fix" data-testid="error-open-connections" onClick={() => useSettings.getState().openSettings(turn.agent.startsWith("api:") ? "api" : "connections")}>
              Check the connection
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface MentionOption {
  id: string;
  label: string;
  kind: string;
}

function Composer({ disabled, working, onSend, onStop, agentLabel }: { disabled: boolean; working: boolean; onSend(text: string, mentions: string[]): void; onStop(): void; agentLabel: string }) {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [query, setQuery] = useState<string | undefined>(undefined);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);

  const options: MentionOption[] = useMemo(() => {
    if (!project) return [];
    return [
      ...project.compositions.map((c) => ({ id: c.composition_id, label: c.name, kind: c.kind === "video" ? "video" : "still" })),
      ...(comp?.nodes ?? []).map((n) => ({ id: n.node_id, label: n.name, kind: n.type })),
      ...Object.keys(project.assets).map((a) => ({ id: a, label: a, kind: project.assets[a]!.kind })),
    ];
  }, [project, comp]);
  const filtered = query === undefined ? [] : options.filter((o) => `${o.id} ${o.label}`.toLowerCase().includes(query.toLowerCase())).slice(0, 8);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled || working) return;
    onSend(trimmed, mentions);
    setText("");
    setMentions([]);
    setQuery(undefined);
  };

  const pick = (o: MentionOption) => {
    setMentions((m) => (m.includes(o.id) ? m : [...m, o.id]));
    setText((t) => t.replace(/@[\w.-]*$/, ""));
    setQuery(undefined);
    ref.current?.focus();
  };

  return (
    <div className="composer">
      {(mentions.length > 0 || selectedNodeId) && (
        <div className="mention-row">
          {mentions.map((m) => (
            <span key={m} className="mention">
              @{m}
              <button aria-label={`Remove ${m}`} onClick={() => setMentions((x) => x.filter((y) => y !== m))}>
                <X size={10} />
              </button>
            </span>
          ))}
          {selectedNodeId && !mentions.includes(selectedNodeId) && (
            <button className="mention add" onClick={() => setMentions((x) => [...x, selectedNodeId])} title="Point the agent at the selected layer">
              + @{selectedNodeId}
            </button>
          )}
        </div>
      )}
      {filtered.length > 0 && (
        <div className="mention-menu" role="listbox">
          {filtered.map((o, i) => (
            <button key={`${o.kind}-${o.id}`} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseDown={(e) => (e.preventDefault(), pick(o))}>
              <span className="mention-kind">{o.kind}</span>
              <span>{o.label}</span>
              <span className="muted small">{o.id}</span>
            </button>
          ))}
        </div>
      )}
      <div className={`composer-box${disabled ? " disabled" : ""}`}>
        <textarea
          ref={ref}
          data-testid="composer"
          rows={2}
          value={text}
          disabled={disabled}
          placeholder={disabled ? "Choose an available agent above" : "Describe a change. Type @ to point at a layer or file."}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            const m = v.match(/@([\w.-]*)$/);
            setQuery(m ? m[1] : undefined);
            setActive(0);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (filtered.length) {
              if (e.key === "ArrowDown") return (e.preventDefault(), setActive((a) => (a + 1) % filtered.length));
              if (e.key === "ArrowUp") return (e.preventDefault(), setActive((a) => (a - 1 + filtered.length) % filtered.length));
              if (e.key === "Enter" || e.key === "Tab") return (e.preventDefault(), pick(filtered[active]!));
              if (e.key === "Escape") return setQuery(undefined);
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-foot">
          <span className="muted small">
            <Bot size={12} /> {agentLabel}
          </span>
          {working ? (
            <button className="send stop" aria-label="Stop" data-testid="stop" onClick={onStop}>
              <Square size={12} />
            </button>
          ) : (
            <button className="send" aria-label="Send" data-testid="send" disabled={disabled || !text.trim()} onClick={submit}>
              <ArrowUp size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
