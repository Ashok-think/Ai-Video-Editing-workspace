/**
 * The narrow bridge between the sandboxed renderer and the main process.
 * The renderer never gets filesystem or Node access; it can only call these
 * methods, and the main process validates every argument.
 */
import type { Patch, PatchResult, Project } from "@layerstage/core";
import type { AgentEvent, AgentId, AgentInfo, TurnRequest } from "@layerstage/agents/types";

export interface OpenedProject {
  project: Project;
  /** Display-only folder path. The renderer cannot use it to read files. */
  dir: string;
}

export type ExportFormat = "png" | "mp4" | "webm";

export interface ExportRequest {
  composition_id: string;
  format: ExportFormat;
  /** For PNG of a video composition: which frame. */
  tick?: number;
}

export type ExportOutcome =
  | { ok: true; output: string; frames: number; seconds: number; encoder?: string; licensing_note?: string }
  | { ok: false; error: string };

export interface ExportProgress {
  composition_id: string;
  frame: number;
  total: number;
}

export type AgentEventEnvelope = AgentEvent & { agent: AgentId | "demo" };

export interface ImportOutcome {
  imported: string[];
  errors: string[];
  project?: Project;
}

export interface WorkspaceBridge {
  /** Opens the bundled example project (copied to app data on first use). */
  openExample(): Promise<OpenedProject>;
  /** Shows a folder picker. Resolves to null if the user cancels. */
  openProjectDialog(): Promise<OpenedProject | null>;
  applyPatch(patch: Patch): Promise<PatchResult>;
  /** Re-reads project.json from disk. */
  reload(): Promise<Project>;
  exportComposition(request: ExportRequest): Promise<ExportOutcome>;
  revealInFolder(file: string): Promise<void>;
  /** Shows a file picker for images and fonts and copies the chosen files into the project. */
  importAssets(): Promise<ImportOutcome>;
  listAgents(): Promise<AgentInfo[]>;
  /** Starts or continues a conversation with the person's own agent. Events arrive through onAgentEvent. */
  agentPrompt(request: TurnRequest): Promise<{ ok: true } | { ok: false; error: string }>;
  agentCancel(agent: AgentId): Promise<void>;
  agentReset(agent: AgentId): Promise<void>;
  /** Fires when another process (for example the MCP server) writes project.json. Returns an unsubscribe function. */
  onExternalChange(listener: (project: Project) => void): () => void;
  onExportProgress(listener: (progress: ExportProgress) => void): () => void;
  onAgentEvent(listener: (event: AgentEventEnvelope) => void): () => void;
}

export const ASSET_SCHEME = "layerstage-asset";

/** URL the renderer uses to load a project asset through the main process. */
export function assetUrl(path: string, sha256: string): string {
  return `${ASSET_SCHEME}://project/${path.split("/").map(encodeURIComponent).join("/")}?v=${sha256.slice(0, 12)}`;
}

export const IPC = {
  openExample: "layerstage:open-example",
  openDialog: "layerstage:open-dialog",
  apply: "layerstage:apply",
  reload: "layerstage:reload",
  export: "layerstage:export",
  reveal: "layerstage:reveal",
  importAssets: "layerstage:import-assets",
  listAgents: "layerstage:list-agents",
  agentPrompt: "layerstage:agent-prompt",
  agentCancel: "layerstage:agent-cancel",
  agentReset: "layerstage:agent-reset",
  externalChange: "layerstage:external-change",
  exportProgress: "layerstage:export-progress",
  agentEvent: "layerstage:agent-event",
} as const;
