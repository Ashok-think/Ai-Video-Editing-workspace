/** Chat state for the agent panel. Events come from the backend (ACP in the desktop app, demo assistant in the browser). */
import { create } from "zustand";
import type { AgentId, AgentInfo, AgentStatus, ToolStatus } from "@layerstage/agents/types";
import type { Project } from "@layerstage/core";
import type { AgentEventEnvelope } from "../../shared/api.ts";
import { setAgentTurn, useEditor } from "./store.ts";

/** What one turn changed in the project, so the person can see and click it. */
export interface TurnChanges {
  from: number;
  to: number;
  layers: { id: string; name: string; composition_id: string; kind: "added" | "changed" | "removed" }[];
  compositions: { id: string; name: string }[];
  /** Shared copy (variables) and brand values (tokens) that changed. */
  variables: string[];
  tokens: string[];
  assets: string[];
}

interface Snapshot {
  revision: number;
  nodes: Map<string, { json: string; name: string; composition_id: string }>;
  compositions: Set<string>;
  variables: Record<string, string>;
  tokens: Record<string, string>;
  assets: Set<string>;
}

function snapshot(p: Project | undefined): Snapshot | undefined {
  if (!p) return undefined;
  const nodes = new Map<string, { json: string; name: string; composition_id: string }>();
  for (const c of p.compositions) for (const n of c.nodes) nodes.set(n.node_id, { json: JSON.stringify(n), name: n.name, composition_id: c.composition_id });
  const flat = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, JSON.stringify(v)]));
  return { revision: p.revision, nodes, compositions: new Set(p.compositions.map((c) => c.composition_id)), variables: flat(p.variables), tokens: flat(p.tokens), assets: new Set(Object.keys(p.assets)) };
}

export function diffSnapshots(before: Snapshot, after: Project): TurnChanges {
  const now = snapshot(after)!;
  const layers: TurnChanges["layers"] = [];
  for (const [id, n] of now.nodes) {
    const old = before.nodes.get(id);
    if (!old) layers.push({ id, name: n.name, composition_id: n.composition_id, kind: "added" });
    else if (old.json !== n.json) layers.push({ id, name: n.name, composition_id: n.composition_id, kind: "changed" });
  }
  for (const [id, n] of before.nodes) if (!now.nodes.has(id)) layers.push({ id, name: n.name, composition_id: n.composition_id, kind: "removed" });
  const compositions = after.compositions.filter((c) => !before.compositions.has(c.composition_id)).map((c) => ({ id: c.composition_id, name: c.name }));
  const changed = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
  return {
    from: before.revision,
    to: after.revision,
    layers,
    compositions,
    variables: changed(before.variables, now.variables),
    tokens: changed(before.tokens, now.tokens),
    assets: [...now.assets].filter((a) => !before.assets.has(a)),
  };
}

export type AgentChoice = AgentId | "demo";

export interface ToolStep {
  id: string;
  title: string;
  status: ToolStatus;
  kind?: string;
}

export interface ChatTurn {
  id: number;
  agent: AgentChoice;
  prompt: string;
  mentions: string[];
  reply: string;
  thought: string;
  steps: ToolStep[];
  plan: { content: string; status: string }[];
  state: "working" | "done" | "error" | "cancelled";
  error?: string;
  elapsed_ms?: number;
  started_at: number;
  before?: Snapshot;
  changes?: TurnChanges;
}

interface AgentState {
  agents: AgentInfo[];
  agent: AgentChoice;
  status: AgentStatus;
  turns: ChatTurn[];
  load(): Promise<void>;
  choose(agent: AgentChoice): void;
  send(prompt: string, mentions: string[]): Promise<void>;
  cancel(): Promise<void>;
  clear(): Promise<void>;
  handle(event: AgentEventEnvelope): void;
}

let nextId = 1;

export const useAgent = create<AgentState>((set, get) => ({
  agents: [],
  agent: "demo",
  status: "idle",
  turns: [],

  async load() {
    const backend = useEditor.getState().backend;
    if (!backend) return;
    const agents = await backend.listAgents();
    const ready = (id: AgentChoice) => agents.some((a) => a.id === id && a.available);
    // Keep the person's choice if it still works; otherwise pick the first agent that does.
    const current = get().agent;
    const preferred = current !== "demo" && ready(current) ? current : ((["claude", "codex", "gemini", "copilot", "demo"] as AgentChoice[]).find(ready) ?? "demo");
    set({ agents, agent: preferred });
  },

  choose(agent) {
    set({ agent });
  },

  async send(prompt, mentions) {
    const backend = useEditor.getState().backend;
    if (!backend || !prompt.trim() || get().status === "working") return;
    const before = snapshot(useEditor.getState().project);
    setAgentTurn(true);
    const turn: ChatTurn = { id: nextId++, agent: get().agent, prompt, mentions, reply: "", thought: "", steps: [], plan: [], state: "working", started_at: Date.now(), ...(before ? { before } : {}) };
    set((s) => ({ turns: [...s.turns, turn], status: "working" }));
    const result = await backend.agentPrompt({ agent: get().agent as AgentId, prompt, mentions });
    if (!result.ok) {
      setAgentTurn(false);
      set((s) => ({ status: "idle", turns: s.turns.map((t) => (t.id === turn.id ? { ...t, state: "error", error: result.error } : t)) }));
    }
  },

  async cancel() {
    const backend = useEditor.getState().backend;
    await backend?.agentCancel(get().agent);
    setTimeout(() => setAgentTurn(false), 700);
    set((s) => ({ status: "idle", turns: s.turns.map((t, i) => (i === s.turns.length - 1 && t.state === "working" ? { ...t, state: "cancelled" } : t)) }));
  },

  async clear() {
    await useEditor.getState().backend?.agentReset(get().agent);
    set({ turns: [], status: "idle" });
  },

  handle(event) {
    // After a turn ends, compare the project with how it was when the person sent the message.
    // Changes made through MCP reach the editor through the file watcher a moment later.
    if (event.type === "done" || event.type === "error") {
      const id = get().turns.at(-1)?.id;
      setTimeout(() => {
        setAgentTurn(false);
        const p = useEditor.getState().project;
        set((s) => ({ turns: s.turns.map((t) => (t.id === id && t.before && p ? { ...t, changes: diffSnapshots(t.before, p) } : t)) }));
      }, 700);
    }
    set((s) => {
      const last = s.turns.at(-1);
      if (event.type === "status") return { status: event.status };
      if (!last || last.state !== "working") return {};
      const update = (patch: Partial<ChatTurn>) => ({ turns: [...s.turns.slice(0, -1), { ...last, ...patch }] });
      switch (event.type) {
        case "message":
          return update({ reply: last.reply + event.text });
        case "thought":
          return update({ thought: last.thought + event.text });
        case "plan":
          return update({ plan: event.entries });
        case "tool": {
          const existing = last.steps.find((x) => x.id === event.id);
          const steps = existing
            ? last.steps.map((x) => (x.id === event.id ? { ...x, status: event.status, title: event.title || x.title } : x))
            : [...last.steps, { id: event.id, title: event.title, status: event.status, ...(event.kind ? { kind: event.kind } : {}) }];
          return update({ steps });
        }
        case "done":
          return { ...update({ state: event.stop_reason === "cancelled" ? "cancelled" : "done", elapsed_ms: event.elapsed_ms }), status: "idle" as const };
        case "error":
          return { ...update({ state: "error", error: event.message }), status: "idle" as const };
        default:
          return {};
      }
    });
  },
}));
