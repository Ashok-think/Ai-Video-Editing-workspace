/** Shared between the Node connector, the Electron main process and the editor UI. No Node imports here. */

export type AgentId = "claude" | "codex" | "gemini" | "copilot";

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
