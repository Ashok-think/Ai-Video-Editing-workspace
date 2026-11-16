/**
 * The narrow bridge between the sandboxed renderer and the main process.
 * The renderer never gets filesystem or Node access; it can only call these
 * methods, and the main process validates every argument.
 */
import type { Patch, PatchResult, Project } from "@layerstage/core";
import type { AgentEvent, AgentId, AgentInfo, ApiProviderInfo, ProgramMode, TurnRequest } from "@layerstage/agents/types";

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

/** Add or update an OpenAI-compatible connection. `api_key` undefined keeps the saved key; "" removes it. */
export interface ProviderInput {
  id?: string;
  name: string;
  base_url: string;
  api_key?: string;
  model: string;
  vision?: boolean;
}

/** Check a base URL and list its models, with a typed key or the saved key of `id`. */
export interface ProviderCheck {
  id?: string;
  base_url: string;
  api_key?: string;
}

export interface SkillInfo {
  name: string;
  description: string;
  body: string;
  builtin: boolean;
  enabled: boolean;
}

export type ExternalApp = "claude-code" | "codex" | "claude-desktop";

export interface ExternalResult {
  ok: boolean;
  message: string;
  output?: string;
}

/** Result of really starting an agent and opening a session, without sending a message. */
export interface AgentTestResult {
  ok: boolean;
  message: string;
  ms: number;
}

export interface ConnectionInfo {
  agents: AgentConnection[];
  /** Server for the open project only. Undefined when no project is open. */
  mcp?: McpLaunch;
  /** Server that follows whichever project is open in LayerStage: set up once, works for every project. */
  follow?: McpLaunch;
  /** False on some Linux setups: API keys are then kept only until LayerStage closes. */
  keys_saved_securely?: boolean;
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
  /** Adds a font from the bundled library to the open project (once). */
  addLibraryFont(fontId: string): Promise<{ asset_id: string; project: Project }>;
  /** Adds a bundled sound effect to the open project (once). */
  addLibrarySound(soundId: string): Promise<{ asset_id: string; project: Project }>;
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
  /** Renames a project in the recent list. Resolves to the new name. */
  renameProject(dir: string, name: string): Promise<string>;
  /** Copies a project in the recent list. Resolves to the new folder. */
  duplicateProject(dir: string): Promise<string>;
  /** Moves a project folder to the Recycle Bin or Trash, where it can be restored. */
  deleteProject(dir: string): Promise<void>;
  /** Stores a small PNG of the open project for the home screen. */
  saveThumbnail(dataUrl: string): Promise<void>;
  connectionInfo(): Promise<ConnectionInfo>;
  credits(compositionId: string): Promise<CreditsSummary>;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
  /** Starts the agent for real (no message is sent) and reports whether it connected. */
  testAgent(agent: AgentId): Promise<AgentTestResult>;
  listProviders(): Promise<ApiProviderInfo[]>;
  checkProvider(check: ProviderCheck): Promise<{ base_url: string; models: string[] }>;
  saveProvider(input: ProviderInput): Promise<ApiProviderInfo>;
  removeProvider(id: string): Promise<void>;
  listSkills(): Promise<SkillInfo[]>;
  /** Adds a skill from SKILL.md text, or (without text) from a file the person picks. Resolves null if cancelled. */
  addSkill(text?: string): Promise<SkillInfo | null>;
  removeSkill(name: string): Promise<void>;
  setSkillEnabled(name: string, enabled: boolean): Promise<void>;
  installSkillInClaudeCode(name: string): Promise<string>;
  connectExternal(app: ExternalApp): Promise<ExternalResult>;
  listMcpServers(): Promise<McpServersInfo>;
  saveMcpServer(input: McpServerInput): Promise<McpServerInfo>;
  removeMcpServer(id: string): Promise<void>;
  /** Starts the server, lists its tools and stops it. */
  testMcpServer(id: string): Promise<McpServerCheck>;
  setAllowAgentMcp(allow: boolean): Promise<McpServersInfo>;
  setRunPrograms(mode: ProgramMode): Promise<McpServersInfo>;
  /** Answers an agent's permission event ("Ask each time"). No option rejects. */
  agentPermission(agent: AgentId, requestId: string, optionId?: string): Promise<void>;
  updateState(): Promise<UpdateState>;
  /** Looks for a newer version now. */
  checkForUpdates(): Promise<UpdateState>;
  /** Restarts LayerStage and installs the downloaded update. */
  installUpdate(): Promise<void>;
  setAutoUpdate(auto: boolean): Promise<UpdateState>;
  onUpdateChange(listener: (state: UpdateState) => void): () => void;
}

/** An MCP server the person adds in Settings → MCP servers, for example a voice or video generator. */
export interface McpServerInput {
  /** Set when editing an existing server. */
  id?: string;
  name: string;
  transport: "stdio" | "http";
  command?: string;
  args?: string[];
  url?: string;
  /** Environment variables (stdio) and headers (http). A null value keeps the saved one. */
  env?: Record<string, string | null>;
  headers?: Record<string, string | null>;
  enabled?: boolean;
}

/** What the editor sees: secret values are never sent to it, only their names. */
export interface McpServerInfo {
  id: string;
  name: string;
  transport: "stdio" | "http";
  command?: string;
  args?: string[];
  url?: string;
  env_keys: string[];
  header_keys: string[];
  enabled: boolean;
}

export interface McpServersInfo {
  servers: McpServerInfo[];
  /** Let Claude Code and Codex in LayerStage's chat use the MCP servers set up in those programs. */
  allow_agent_mcp: boolean;
  /** Let agents run programs on this computer (HyperFrames, FFmpeg, Remotion): never, ask each time, or always. */
  run_programs: ProgramMode;
}

export interface McpServerCheck {
  ok: boolean;
  message: string;
  tools: string[];
  ms: number;
}

/** Public page with installers. The source repository is private, so releases live in their own public repository. */
export const RELEASES_URL = "https://github.com/Ashok-think/layerstage-releases/releases/latest";

export type UpdateStatus = "off" | "idle" | "checking" | "latest" | "available" | "downloading" | "ready" | "error";

export interface UpdateState {
  status: UpdateStatus;
  /** Version that is running now. */
  current: string;
  /** Newer version that was found. */
  version?: string;
  /** Download progress, 0–100. */
  percent?: number;
  /** Short, plain message for "error" and "off". */
  message?: string;
  /** True when this build cannot install updates by itself (unsigned macOS, Linux .deb): show a download link instead. */
  manual: boolean;
  /** Check for updates when the app starts and every few hours. */
  auto: boolean;
  checked_at?: number;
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
  testAgent: "layerstage:test-agent",
  listProviders: "layerstage:list-providers",
  checkProvider: "layerstage:check-provider",
  saveProvider: "layerstage:save-provider",
  removeProvider: "layerstage:remove-provider",
  listSkills: "layerstage:list-skills",
  addSkill: "layerstage:add-skill",
  removeSkill: "layerstage:remove-skill",
  setSkillEnabled: "layerstage:set-skill-enabled",
  installSkill: "layerstage:install-skill",
  connectExternal: "layerstage:connect-external",
  renameProject: "layerstage:rename-project",
  duplicateProject: "layerstage:duplicate-project",
  deleteProject: "layerstage:delete-project",
  addLibraryFont: "layerstage:add-library-font",
  addLibrarySound: "layerstage:add-library-sound",
  listMcpServers: "layerstage:list-mcp-servers",
  saveMcpServer: "layerstage:save-mcp-server",
  removeMcpServer: "layerstage:remove-mcp-server",
  testMcpServer: "layerstage:test-mcp-server",
  setAllowAgentMcp: "layerstage:set-allow-agent-mcp",
  setRunPrograms: "layerstage:set-run-programs",
  agentPermission: "layerstage:agent-permission",
  updateState: "layerstage:update-state",
  updateCheck: "layerstage:update-check",
  updateInstall: "layerstage:update-install",
  updateSetAuto: "layerstage:update-set-auto",
  updateChanged: "layerstage:update-changed",
} as const;
