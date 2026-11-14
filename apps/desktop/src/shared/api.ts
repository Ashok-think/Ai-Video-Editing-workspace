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
  /** Visible "Made with AI · LayerStage" label. Metadata is written either way. */
  label?: "never" | "ai" | "always";
}

export type ExportOutcome =
  | { ok: true; output: string; frames: number; seconds: number; encoder?: string; licensing_note?: string; credits?: string; label?: string }
  | { ok: false; error: string };

/** A project on the home screen. */
export interface RecentProject {
  /** Folder on disk (display and identity; the renderer cannot read it). */
  dir: string;
  name: string;
  kind: "video" | "image" | "mixed";
  compositions: number;
  /** Longest video composition, in seconds. */
  duration_seconds?: number;
  /** Size of the folder on disk. */
  bytes: number;
  opened_at: string;
  /** PNG data URL of the last view, if one was saved. */
  thumbnail?: string;
  /** The bundled example. */
  example?: boolean;
  /** The folder no longer exists or no longer holds a valid project. */
  missing?: boolean;
}

export type NewProjectFormat = "9:16" | "4:5" | "1:1" | "16:9";

export interface NewProjectRequest {
  kind: "video" | "image";
  format: NewProjectFormat;
  name?: string;
}

export interface ConnectionCheck {
  label: string;
  ok: boolean;
  /** What to do when it is not ok. */
  fix?: string;
}

export interface AgentConnection {
  id: AgentId;
  name: string;
  available: boolean;
  detail: string;
  install_url: string;
  /** Steps to install and sign in, in order. */
  setup: string[];
  checks: ConnectionCheck[];
}

/** How to reach the open project's MCP server from an agent outside LayerStage. */
export interface McpLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
  project_dir: string;
}

export interface ConnectionInfo {
  agents: AgentConnection[];
  /** Undefined when no project is open. */
  mcp?: McpLaunch;
  /** Where Claude Desktop keeps its MCP server list on this computer. */
  claude_desktop_config?: string;
  platform: "win32" | "darwin" | "linux" | "web";
}

/** AI disclosure for one composition, as it will be written into exports. */
export interface CreditsSummary {
  ai_involved: boolean;
  agents: string[];
  ai_created: number;
  ai_edited: number;
  text: string;
}

/** Commands sent from the native menu to the editor. */
export type MenuCommand =
  | "home"
  | "new-video"
  | "new-poster"
  | "open"
  | "export"
  | "undo"
  | "redo"
  | "settings"
  | "connections"
  | "shortcuts"
  | "fullscreen"
  | "preview-fullscreen";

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
  /** Projects for the home screen, most recent first, with the example last. */
  listRecent(): Promise<RecentProject[]>;
  /** Opens a project from the recent list (only folders in that list, or the example). */
  openRecent(dir: string): Promise<OpenedProject>;
  /** Creates a new project in Documents/LayerStage and opens it. */
  createProject(request: NewProjectRequest): Promise<OpenedProject>;
  removeRecent(dir: string): Promise<void>;
  /** Stores a small PNG of the open project for the home screen. */
  saveThumbnail(dataUrl: string): Promise<void>;
  connectionInfo(): Promise<ConnectionInfo>;
  credits(compositionId: string): Promise<CreditsSummary>;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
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
  listRecent: "layerstage:list-recent",
  openRecent: "layerstage:open-recent",
  createProject: "layerstage:create-project",
  removeRecent: "layerstage:remove-recent",
  saveThumbnail: "layerstage:save-thumbnail",
  connectionInfo: "layerstage:connection-info",
  credits: "layerstage:credits",
  menuCommand: "layerstage:menu-command",
} as const;
