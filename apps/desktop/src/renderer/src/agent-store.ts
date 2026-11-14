/** Chat state for the agent panel. Events come from the backend (ACP in the desktop app, demo assistant in the browser). */
import { create } from "zustand";
import type { AgentId, AgentInfo, AgentStatus, ToolStatus } from "@layerstage/agents/types";
import type { AgentEventEnvelope } from "../../shared/api.ts";
import { useEditor } from "./store.ts";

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
    const turn: ChatTurn = { id: nextId++, agent: get().agent, prompt, mentions, reply: "", thought: "", steps: [], plan: [], state: "working", started_at: Date.now() };
    set((s) => ({ turns: [...s.turns, turn], status: "working" }));
    const result = await backend.agentPrompt({ agent: get().agent as AgentId, prompt, mentions });
    if (!result.ok) {
      set((s) => ({ status: "idle", turns: s.turns.map((t) => (t.id === turn.id ? { ...t, state: "error", error: result.error } : t)) }));
    }
  },

  async cancel() {
    const backend = useEditor.getState().backend;
    await backend?.agentCancel(get().agent);
    set((s) => ({ status: "idle", turns: s.turns.map((t, i) => (i === s.turns.length - 1 && t.state === "working" ? { ...t, state: "cancelled" } : t)) }));
  },

  async clear() {
    await useEditor.getState().backend?.agentReset(get().agent);
    set({ turns: [], status: "idle" });
  },

  handle(event) {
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
