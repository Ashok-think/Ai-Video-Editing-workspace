/** Chat state for the agent panel. Events come from the backend (ACP in the desktop app, demo assistant in the browser). */
import { create } from "zustand";
import type { AgentId, AgentInfo, AgentStatus, ToolStatus, TurnModel } from "@layerstage/agents/types";
import { TICKS_PER_SECOND, aspectOf, type ProAspect, type ProCategory, type Project } from "@layerstage/core";
import type { AgentEventEnvelope, ProStartRequest } from "../../shared/api.ts";
import { setAgentTurn, useEditor } from "./store.ts";
import { modelPreference, rememberProjectModelPreference } from "./model-preferences.ts";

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
  model?: TurnModel;
  started_at: number;
  before?: Snapshot;
  changes?: TurnChanges;
  /** The agent waits for the person to allow or refuse a program ("Ask each time" in Settings). */
  permission?: { request_id: string; title: string; detail?: string; options: { id: string; name: string; kind: string }[] };
  /** A Pro production turn: the job and its target, as LayerStage sent them. */
  pro?: { job_id?: string; target: string };
}

/** Chat mode: Native edits with LayerStage's tools, or a Pro production with the agent's own techniques. */
export type ChatMode = "native" | "pro";
export interface ProSettings {
  /** A trained studio style (studio_styles id); undefined: the agent picks. */
  style?: string;
  aspect: ProAspect;
  duration_seconds: number;
  category: ProCategory;
}

/** What the agent is told about the composition the person is looking at, so it keeps its format. */
export function compositionContext(project: Project | undefined, compositionId: string | undefined): string | undefined {
  const c = project?.compositions.find((x) => x.composition_id === compositionId);
  if (!c) return undefined;
  const aspect = aspectOf(c.stage.width, c.stage.height);
  const length = c.kind === "video" ? `, ${Math.round((c.duration / TICKS_PER_SECOND) * 10) / 10} s at ${c.fps.num / c.fps.den} fps` : "";
  return `The person has composition "${c.composition_id}" selected: ${c.kind}, ${c.stage.width}×${c.stage.height}${aspect ? ` (${aspect})` : ""}${length}${c.nodes.length ? "" : ", empty"}. Keep this format for a new video unless the person asks for another.`;
}

/** One conversation. Each project has its own list, so a poster's chat never shows up in a video project. */
export interface Chat {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  turns: ChatTurn[];
}

interface AgentState {
  agents: AgentInfo[];
  agent: AgentChoice;
  status: AgentStatus;
  /** Turns of the open chat. */
  turns: ChatTurn[];
  /** Project folder the chats belong to. */
  dir?: string;
  chatId: string;
  /** Chats of this project, newest first (the open one included). */
  chats: Chat[];
  /** Shows this project's chats; called when a project opens. */
  openProjectChats(dir: string): void;
  newChat(): Promise<void>;
  openChat(id: string): Promise<void>;
  deleteChat(id: string): void;
  load(): Promise<void>;
  choose(agent: AgentChoice): void;
  send(prompt: string, mentions: string[]): Promise<void>;
  mode: ChatMode;
  setMode(mode: ChatMode): void;
  pro: ProSettings;
  setPro(patch: Partial<ProSettings>): void;
  /** Starts a Pro production with the chosen agent and shows it as a chat turn. */
  sendPro(prompt: string, request: Omit<ProStartRequest, "agent" | "prompt">): Promise<{ ok: boolean; error?: string }>;
  cancel(): Promise<void>;
  clear(): Promise<void>;
  handle(event: AgentEventEnvelope): void;
  /** Answers the open permission request of the last turn. No option refuses. */
  answerPermission(optionId?: string): Promise<void>;
}

let nextId = Date.now();

const STORAGE_KEY = "layerstage.chats.v1";
const MAX_CHATS = 30;
const MAX_TURNS = 100;

interface StoredProjectChats {
  active: string;
  chats: Chat[];
}

function readAll(): Record<string, StoredProjectChats> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, StoredProjectChats>) : {};
  } catch {
    return {};
  }
}

/** Saved without project snapshots, and with unfinished turns marked as stopped. */
function storable(chat: Chat): Chat {
  return {
    ...chat,
    turns: chat.turns.slice(-MAX_TURNS).map(({ before: _before, permission: _permission, ...t }) => ({ ...t, ...(t.state === "working" ? { state: "cancelled" as const } : {}) })),
  };
}

function writeProject(dir: string, active: string, chats: Chat[]) {
  try {
    const all = readAll();
    const kept = chats.filter((c) => c.turns.length > 0 || c.id === active).slice(0, MAX_CHATS).map(storable);
    all[dir] = { active, chats: kept };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage full or unavailable: chats then last until the app closes.
  }
}

const freshChat = (): Chat => ({ id: `chat-${nextId++}`, title: "New chat", created_at: Date.now(), updated_at: Date.now(), turns: [] });

/** The open chat with the current turns folded in. */
function withTurns(s: Pick<AgentState, "chats" | "chatId" | "turns">): Chat[] {
  return s.chats.map((c) => (c.id === s.chatId ? { ...c, turns: s.turns, updated_at: s.turns.at(-1)?.started_at ?? c.updated_at, title: s.turns[0] ? s.turns[0].prompt.slice(0, 60) : c.title } : c));
}

export const useAgent = create<AgentState>((set, get) => ({
  agents: [],
  agent: "demo",
  status: "idle",
  turns: [],
  chatId: "",
  chats: [],

  openProjectChats(dir) {
    const s = get();
    if (s.dir === dir) return;
    rememberProjectModelPreference(dir);
    if (s.status === "working") void s.cancel();
    if (s.dir) writeProject(s.dir, s.chatId, withTurns(s));
    const stored = readAll()[dir];
    const chats = stored?.chats?.length ? stored.chats : [freshChat()];
    const active = chats.find((c) => c.id === stored?.active) ?? chats[0]!;
    set({ dir, chats, chatId: active.id, turns: active.turns, status: "idle" });
  },

  async newChat() {
    const s = get();
    if (s.status === "working") await s.cancel();
    await useEditor.getState().backend?.agentReset(s.agent);
    const chat = freshChat();
    // An empty chat is reused instead of piling up.
    const chats = withTurns(get()).filter((c) => c.turns.length > 0);
    set({ chats: [chat, ...chats], chatId: chat.id, turns: [], status: "idle" });
    if (get().dir) writeProject(get().dir!, chat.id, get().chats);
  },

  async openChat(id) {
    const s = get();
    if (id === s.chatId) return;
    if (s.status === "working") await s.cancel();
    const chats = withTurns(get());
    const chat = chats.find((c) => c.id === id);
    if (!chat) return;
    // The agent starts a fresh session; the earlier messages stay on screen for reference.
    await useEditor.getState().backend?.agentReset(s.agent);
    set({ chats, chatId: id, turns: chat.turns, status: "idle" });
    if (get().dir) writeProject(get().dir!, id, chats);
  },

  deleteChat(id) {
    const s = get();
    const chats = withTurns(s).filter((c) => c.id !== id);
    if (id === s.chatId) {
      const next = chats[0] ?? freshChat();
      set({ chats: chats.length ? chats : [next], chatId: next.id, turns: next.turns });
      void useEditor.getState().backend?.agentReset(s.agent);
    } else set({ chats });
    if (get().dir) writeProject(get().dir!, get().chatId, get().chats);
  },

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

  mode: "native",
  setMode(mode) {
    set({ mode });
  },
  pro: { aspect: "9:16", duration_seconds: 20, category: "reel_short" },
  setPro(patch) {
    set((s) => ({ pro: { ...s.pro, ...patch } }));
  },

  async sendPro(prompt, request) {
    const backend = useEditor.getState().backend;
    if (!backend || !prompt.trim() || get().status === "working") return { ok: false, error: "The agent is busy" };
    const agent = get().agent;
    const target = `${request.aspect} · ${request.duration_seconds} s · ${request.category.replace(/_/g, " ")}`;
    if (agent === "demo") return { ok: false, error: "Pro production needs Codex, Claude Code or another connected agent. The demo assistant cannot produce videos." };
    const before = snapshot(useEditor.getState().project);
    setAgentTurn(true);
    const turn: ChatTurn = { id: nextId++, agent, prompt, mentions: [], reply: "", thought: "", steps: [], plan: [], state: "working", started_at: Date.now(), pro: { target }, ...(before ? { before } : {}) };
    set((s) => ({ turns: [...s.turns, turn], status: "working" }));
    const model = agent === "codex" ? request.model ?? modelPreference(get().dir) : undefined;
    const result = await backend.proStart({ ...request, agent: agent as AgentId, prompt, model })
      .catch((error: unknown) => ({ ok: false as const, error: error instanceof Error ? error.message : String(error) }));
    if (!result.ok) {
      setAgentTurn(false);
      set((s) => ({ status: "idle", turns: s.turns.map((t) => (t.id === turn.id ? { ...t, state: "error", error: result.error } : t)) }));
      return { ok: false, error: result.error };
    }
    set((s) => ({ turns: s.turns.map((t) => (t.id === turn.id ? { ...t, pro: { target, job_id: result.job.job_id } } : t)) }));
    return { ok: true };
  },

  async send(prompt, mentions) {
    const backend = useEditor.getState().backend;
    if (!backend || !prompt.trim() || get().status === "working") return;
    const before = snapshot(useEditor.getState().project);
    setAgentTurn(true);
    const turn: ChatTurn = { id: nextId++, agent: get().agent, prompt, mentions, reply: "", thought: "", steps: [], plan: [], state: "working", started_at: Date.now(), ...(before ? { before } : {}) };
    set((s) => ({ turns: [...s.turns, turn], status: "working" }));
    const editor = useEditor.getState();
    const context = compositionContext(editor.project, editor.compositionId);
    const result = await backend.agentPrompt({ agent: turn.agent as AgentId, prompt, mentions, ...(context ? { context } : {}), ...(turn.agent === "codex" ? { model: modelPreference(get().dir) } : {}) });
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
    await get().newChat();
  },

  async answerPermission(optionId) {
    const last = get().turns.at(-1);
    const request = last?.permission;
    if (!last || !request) return;
    const chosen = request.options.find((o) => o.id === optionId);
    // The agent reports the outcome as a tool step.
    set((s) => ({ turns: s.turns.map((t) => (t.id === last.id ? { ...t, permission: undefined } : t)) }));
    await useEditor.getState().backend?.agentPermission(last.agent as AgentId, request.request_id, chosen?.id);
  },

  handle(event) {
    // After a turn ends, compare the project with how it was when the person sent the message.
    // Changes made through MCP reach the editor through the file watcher a moment later.
    if (event.type === "done" || event.type === "error") {
      const id = get().turns.at(-1)?.id;
      // The turn is over: editing unlocks now. An edit made before the agent's last file change arrives
      // conflicts on the revision and reloads, so it can never overwrite the agent's work.
      setAgentTurn(false);
      setTimeout(() => {
        const p = useEditor.getState().project;
        set((s) => ({ turns: s.turns.map((t) => (t.id === id && t.before && p ? { ...t, changes: diffSnapshots(t.before, p) } : t)) }));
      }, 700);
    }
    set((s) => {
      const last = s.turns.at(-1);
      if (event.type === "status") return event.status === "idle" && last?.state === "working" ? {} : { status: event.status };
      // A Pro job can continue after the turn ended (LayerStage asks the agent to fix an unfinished import).
      const continuing = last?.pro && last.state === "done" && (event.type === "message" || event.type === "tool" || event.type === "done" || event.type === "model");
      if (!last || (last.state !== "working" && !continuing)) return {};
      const update = (patch: Partial<ChatTurn>) => ({ turns: [...s.turns.slice(0, -1), { ...last, ...patch }] });
      switch (event.type) {
        case "model":
          return last.agent === event.agent ? update({ model: event.model }) : {};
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
        case "permission":
          return update({ permission: { request_id: event.request_id, title: event.title, ...(event.detail ? { detail: event.detail } : {}), options: event.options } });
        case "done":
          return { ...update({ state: event.stop_reason === "cancelled" ? "cancelled" : "done", elapsed_ms: event.elapsed_ms, permission: undefined }), status: "idle" as const };
        case "error":
          return { ...update({ state: "error", error: event.message, permission: undefined }), status: "idle" as const };
        default:
          return {};
      }
    });
  },
}));

// Save the open chat a moment after it changes.
let saveTimer: ReturnType<typeof setTimeout> | undefined;
useAgent.subscribe((s, prev) => {
  if (s.turns === prev.turns || !s.dir) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const now = useAgent.getState();
    if (!now.dir) return;
    const chats = withTurns(now);
    useAgent.setState({ chats });
    writeProject(now.dir, now.chatId, chats);
  }, 400);
});
