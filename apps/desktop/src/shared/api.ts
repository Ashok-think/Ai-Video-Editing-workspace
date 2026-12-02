/**
 * The narrow bridge between the sandboxed renderer and the main process.
 * The renderer never gets filesystem or Node access; it can only call these
 * methods, and the main process validates every argument.
 */
import type { CreativeBrief, CreativeJob, CreativePlan, SceneParam, Patch, PatchResult, ProAspect, ProCategory, ProJob, ProOutput, ProTraceEntry, Project, QaReport, ReferenceFingerprint, ShotCandidate, StudioDecision, summarizeTrace, MarkCandidate, ReviewComment, ReviewMark } from "@layerstage/core";
/** A frame comment drawn in the viewer: what was circled, at which frame, and what should change. */
export interface CommentRequest {
  composition_id: string;
  tick: number;
  mark: ReviewMark;
  text: string;
  /** Layers the person confirmed; default: what the mark resolves to. */
  targets?: string[];
  approval_required?: boolean;
}
export interface CommentOutcome {
  comment: ReviewComment;
  candidates: MarkCandidate[];
}
export type ReviewDecision = { ok: true; comment: ReviewComment; preview?: string; patch?: Extract<PatchResult, { ok: true }> } | { ok: false; error: string };
import type { BriefInput } from "@layerstage/edits";
import type { AgentEvent, AgentId, AgentInfo, ApiProviderInfo, ModelCatalog, ModelSelection, ProgramMode, TurnRequest } from "@layerstage/agents/types";
import type { SetupInstallResult, SetupItem, SetupItemId, SetupProgress } from "./setup.ts";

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
  /** Made with Create with AI: the current stage and the latest job's status. */
  creative?: { stage: string; status: string } | { unreadable: true };
}

export type NewProjectFormat = "9:16" | "4:5" | "1:1" | "16:9";

export interface NewProjectRequest {
  kind: "video" | "image";
  format: NewProjectFormat;
  name?: string;
  /** Video length in seconds (default 10). */
  seconds?: number;
  /** Posters: a Poster Studio template id (POSTER_TEMPLATES) laid out as editable layers. */
  template?: string;
}

/** A Pro production request: the person's brief and the target the agent must produce. */
export interface ProStartRequest {
  agent: AgentId;
  model?: ModelSelection;
  collaborative?: boolean;
  variants?: number;
  prompt: string;
  topic?: string;
  mood?: string;
  audience?: string;
  goal?: string;
  reference_urls?: string[];
  category: ProCategory;
  aspect: ProAspect;
  duration_seconds: number;
  fps?: number;
  output?: ProOutput;
  /** The composition the person has selected; used when it is an empty video of the requested size. */
  composition_id?: string;
  /** Project assets offered to the agent (default: all media). */
  assets?: string[];
  /** Project assets that are references: analysed, never placed. */
  reference_assets?: string[];
  /** Audio files that are the person's own recording (their narration): Whisper times them and the picture is cut to them. */
  own_audio?: string[];
  /** A trained studio style the person picked (studio_styles id); the agent picks one when absent. */
  style?: string;
}

/** Home → Create with AI with a coding agent: a new project with an empty composition of the target size and the picked files. The renderer then starts the Pro job. */
export interface ProCreateRequest {
  style_reference_ids?: string[];
  name: string;
  kind?: "video" | "image";
  agent?: AgentId;
  model?: ModelSelection;
  aspect: ProAspect;
  duration_seconds: number;
  /** Tokens from pickCreativeMedia. */
  footage?: string[];
  music?: string;
  reference?: string;
}

export interface ProState {
  job?: ProJob;
  references?: Pick<ProJob["brief"], "reference_assets" | "reference_urls">;
  trace?: ProTraceEntry[];
  summary?: ReturnType<typeof summarizeTrace>;
  strategy?: string;
  capabilities: { have: string[]; details: Record<string, string>; missing: Record<string, string> };
  techniques: { id: string; name: string; summary: string; available: boolean; missing: string[]; inspired_by: string }[];
  /** The imported production's source files with their declared origin, licence and usage. */
  sources?: { id: string; role: string; origin?: string; license?: string; source_url?: string; author?: string; usage?: string }[];
  running: boolean;
  /** While LayerStage's Quality Director reviews the import and the agent fixes what it found. */
  review?: { pass: number; max: number };
  variants?: NonNullable<ProJob["result"]>[];
  draftScenes?: { id: string; name: string; duration: number }[];
}

/** A file the person picked for Create with AI. The renderer only ever holds the token. */
export interface PickedMedia {
  token: string;
  name: string;
  kind: "video" | "audio" | "image";
  bytes: number;
}

export interface SavedSound { id: string; name: string; purpose: "voice" | "music" | "ambient" | "whoosh" | "impact" | "riser" | "sfx" }

export interface StyleReference { id: string; name: string }

export type PickKind = "footage" | "music" | "reference";

export interface CreateWithAiRequest {
  /** The brief as entered; unset fields get the format's defaults. */
  brief: BriefInput;
  footage?: { token: string; tags?: string[] }[];
  music?: string;
  reference?: string;
}

export type DirectorAction = "pause" | "cancel" | "resume" | "approve" | "rebuild" | "reference";

export interface DirectorProgress {
  dir: string;
  job_id: string;
  step: string;
  detail: string;
  status: string;
}

/** A source-backed creative scene, as the Inspector shows it. */
export interface SceneInfoView {
  scene_id: string;
  name: string;
  renderer: "html" | "external";
  technique: string;
  producer: string;
  params: SceneParam[];
  values: Record<string, string | number | boolean>;
  rendered_by: "layerstage" | "agent" | "unknown";
  rerenderable: boolean;
  source_files: string[];
}
export interface SceneElement {
  id: string;
  label: string;
  parameter?: string;
}
export type SceneFrameResult = { ok: true; url: string; frame: number; cached: boolean; ms: number; timing?: Record<string, number>; elements?: SceneElement[] } | { ok: false; error: string };

/** What the Production panel shows for a project made with Create with AI. */
export interface CreativeState {
  brief: CreativeBrief;
  job?: CreativeJob;
  plan?: CreativePlan;
  reference?: ReferenceFingerprint;
  qa?: QaReport;
  analyses: {
    asset_id: string;
    kind: string;
    frames_inspected: number;
    sample_fps: number;
    duration: number;
    methods: string[];
    shots: ShotCandidate[];
    audio?: { bpm: number; beats: number; strong_beats: number; peak_dbfs: number; rms_dbfs: number; clipped_samples: number; envelope: number[] };
  }[];
  /** Thumbnail path (thumbs/...) → data URL. */
  thumbs: Record<string, string>;
  /** QA contact sheet as a data URL. */
  sheet?: string;
  running: boolean;
  /** Creative files that could not be read. */
  errors?: string[];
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
  savedSounds(): Promise<SavedSound[]>;
  addSavedSound(id: string): Promise<ImportOutcome>;
  importSoundPack(kind: "folder" | "zip"): Promise<ImportOutcome>;
  importAssets(files?: File[]): Promise<ImportOutcome>;
  listAgents(): Promise<AgentInfo[]>;
  agentModels(agent: AgentId, refresh?: boolean): Promise<ModelCatalog>;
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
  /** Shows a file picker for Create with AI. Resolves to tokens for the chosen files. */
  styleReferences(pick?: boolean): Promise<StyleReference[]>;
  pickCreativeMedia(kind: PickKind): Promise<PickedMedia[]>;
  dropCreativeMedia(files: File[]): Promise<PickedMedia[]>;
  /** Creates the project, saves the brief and runs the AI Director. Resolves when the job ends; progress arrives through onDirectorProgress. */
  createWithAi(request: CreateWithAiRequest): Promise<OpenedProject & { ok: boolean; composition_id?: string; error?: string }>;
  /** The open project's Create with AI data, or null when it was not made that way. */
  creativeState(): Promise<CreativeState | null>;
  directorAction(action: DirectorAction, arg?: unknown): Promise<void>;
  onDirectorProgress(listener: (progress: DirectorProgress) => void): () => void;
  /** The source-backed creative scene a clip shows, or null. */
  sceneInfo(nodeId: string): Promise<SceneInfoView | null>;
  sceneFrame(nodeId: string, values: Record<string, string | number | boolean>, seconds: number, resolution: 540 | 720): Promise<SceneFrameResult>;
  /** Rerenders that scene with new parameter values and points the clip at it (one undoable revision). */
  sceneRerender(nodeId: string, values: Record<string, string | number | boolean>): Promise<{ ok: boolean; project?: Project; cached?: boolean; ms?: number; error?: string }>;
  /** Starts a Pro production on the open project with the chosen coding agent. */
  proStart(request: ProStartRequest): Promise<{ ok: true; job: ProJob } | { ok: false; error: string }>;
  /** Creates a project for Create with AI with an empty composition of the target size, and imports the picked files. */
  proCreate(request: ProCreateRequest): Promise<OpenedProject & { composition_id: string; assets: string[]; reference_assets: string[]; errors: string[] }>;
  proState(): Promise<ProState | null>;
  proCancel(): Promise<void>;
  proResume(): Promise<{ ok: true } | { ok: false; error: string }>;
  proApprove(direction: string, decision?: StudioDecision): Promise<{ ok: true } | { ok: false; error: string }>;
  proDraftFrame(scene: string, seconds: number, resolution: 540 | 720): Promise<SceneFrameResult>;
  /** Auto captions: the voice's words on the composition's timeline, transcribed with Whisper on this computer. */
  captionWords(compositionId: string, nodeId?: string, language?: string): Promise<{ ok: true; words: { text: string; start: number; end: number }[]; engine: string; layer: string } | { ok: false; error: string }>;
  /** A Pro job of the open project changed (tool call, finish). */
  onProChanged(listener: (dir: string) => void): () => void;
  /** Stops the running export. */
  exportCancel(): Promise<void>;
  /** Stores a small PNG of the open project for the home screen. */
  saveThumbnail(dataUrl: string): Promise<void>;
  connectionInfo(): Promise<ConnectionInfo>;
  credits(compositionId: string): Promise<CreditsSummary>;
  /** Saves a frame comment in reviews/comments.json next to the project (never changes the project). */
  addComment(request: CommentRequest): Promise<CommentOutcome>;
  listComments(): Promise<ReviewComment[]>;
  reviewDecision(commentId: string, action: "preview" | "accept" | "reject"): Promise<ReviewDecision>;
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
  /** Settings → Better results: whether one optional program is on this computer. Looks only. */
  setupCheck(id: SetupItemId): Promise<SetupItem>;
  /** Installs one optional program. Only called when the person presses its Install button. */
  setupInstall(id: SetupItemId): Promise<SetupInstallResult>;
  onSetupProgress(listener: (progress: SetupProgress) => void): () => void;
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
  savedSounds: "layerstage:saved-sounds",
  addSavedSound: "layerstage:add-saved-sound",
  importSoundPack: "layerstage:import-sound-pack",
  importAssets: "layerstage:import-assets",
  listAgents: "layerstage:list-agents",
  agentModels: "layerstage:agent-models",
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
  addComment: "layerstage:add-comment",
  listComments: "layerstage:list-comments",
  reviewDecision: "layerstage:review-decision",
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
  styleReferences: "layerstage:style-references",
  pickCreativeMedia: "layerstage:pick-creative-media",
  dropCreativeMedia: "layerstage:drop-creative-media",
  createWithAi: "layerstage:create-with-ai",
  creativeState: "layerstage:creative-state",
  directorAction: "layerstage:director-action",
  directorProgress: "layerstage:director-progress",
  sceneInfo: "layerstage:scene-info",
  sceneFrame: "layerstage:scene-frame",
  sceneRerender: "layerstage:scene-rerender",
  proStart: "layerstage:pro-start",
  proCreate: "layerstage:pro-create",
  proState: "layerstage:pro-state",
  proCancel: "layerstage:pro-cancel",
  proResume: "layerstage:pro-resume",
  proApprove: "layerstage:pro-approve",
  proDraftFrame: "layerstage:pro-draft-frame",
  captionWords: "layerstage:caption-words",
  proChanged: "layerstage:pro-changed",
  exportCancel: "layerstage:export-cancel",
  setupCheck: "layerstage:setup-check",
  setupInstall: "layerstage:setup-install",
  setupProgress: "layerstage:setup-progress",
} as const;
