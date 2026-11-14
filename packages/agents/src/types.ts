/** Shared between the Node connector, the Electron main process and the editor UI. No Node imports here. */

/** Agents LayerStage starts as programs over ACP. */
export type CliAgentId = "claude" | "codex" | "gemini" | "copilot";
/** An OpenAI-compatible API the person added in Settings → Connections: "api:<provider id>". */
export type ApiAgentId = `api:${string}`;
export type AgentId = CliAgentId | ApiAgentId;

export const CLI_AGENT_IDS: readonly CliAgentId[] = ["claude", "codex", "gemini", "copilot"];

export function isCliAgent(id: string): id is CliAgentId {
  return (CLI_AGENT_IDS as readonly string[]).includes(id);
}

export function isApiAgent(id: string): id is ApiAgentId {
  return /^api:[a-z0-9-]{1,40}$/.test(id);
}

/** An OpenAI-compatible endpoint, as the editor sees it. The API key never leaves the main process. */
export interface ApiProviderInfo {
  id: string;
  name: string;
  base_url: string;
  model: string;
  /** Send preview images to the model (only for models that accept images). */
  vision: boolean;
  has_key: boolean;
}

export interface AgentInfo {
  id: AgentId | "demo";
  name: string;
  /** True when the program was found on this computer (or can be fetched with npx). */
  available: boolean;
  /** How it will be started, or why it is unavailable. */
  detail: string;
  install_url?: string;
}

export type AgentStatus = "connecting" | "working" | "idle" | "error";

export type ToolStatus = "pending" | "in_progress" | "completed" | "failed";

export type AgentEvent =
  | { type: "status"; status: AgentStatus; detail?: string }
  | { type: "message"; text: string }
  | { type: "thought"; text: string }
  | { type: "tool"; id: string; title: string; status: ToolStatus; kind?: string }
  | { type: "plan"; entries: { content: string; status: string }[] }
  | { type: "permission"; request_id: string; title: string; options: { id: string; name: string; kind: string }[] }
  | { type: "done"; stop_reason: string; elapsed_ms: number }
  | { type: "error"; message: string };

export interface TurnRequest {
  agent: AgentId;
  prompt: string;
  /** Layer, asset or composition ids the person pointed at with @. */
  mentions?: string[];
}
