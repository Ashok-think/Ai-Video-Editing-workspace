/**
 * The editor talks to a Backend. In the desktop app it is the main-process
 * bridge (real files, local FFmpeg export, agents over ACP, MCP changes picked
 * up from disk). In the browser build it is an in-memory copy of the example
 * project with an offline demo assistant, used for UI development and
 * end-to-end tests. Both apply edits with the same @layerstage/core patch engine.
 */
import { TICKS_PER_SECOND, ReviewMark, applyPatch, creditsFor, findComposition, parseProject, pickTargets, resolveMarkTargets, ticksPerFrame, ticksToSeconds, type Asset, type HistoryEntry, type Patch, type PatchOp, type PatchResult, type ProJob, type Project, type ReviewComment } from "@layerstage/core";
import { newProject, slugify } from "@layerstage/edits";
import type { AgentId, AgentInfo, ApiProviderInfo, ModelCatalog, ProgramMode, TurnRequest } from "@layerstage/agents/types";
import { parseSkill } from "@layerstage/agents/skills";
import {
  assetUrl,
  type AgentEventEnvelope,
  type AgentTestResult,
  type ConnectionInfo,
  type CommentOutcome,
  type CommentRequest,
  type CreditsSummary,
  type ExportOutcome,
  type ExportProgress,
  type ExportRequest,
  type ExternalApp,
  type ExternalResult,
  type ImportOutcome,
  type MenuCommand,
  type NewProjectRequest,
  type ProviderCheck,
  type ProviderInput,
  type RecentProject,
  type McpServerCheck,
  type McpServerInfo,
  type McpServerInput,
  type McpServersInfo,
  type SkillInfo,
  type UpdateState,
  type CreateWithAiRequest,
  type CreativeState,
  type ProCreateRequest,
  type ProStartRequest,
  type ProState,
  type DirectorAction,
  type DirectorProgress,
  type PickKind,
  type PickedMedia,
  type SceneInfoView,
  type WorkspaceBridge,
} from "../../shared/api.ts";
import { SETUP_ITEMS } from "../../shared/setup.ts";
import { runDemoTurn } from "./demo-agent.ts";
import { libraryFontUrl, librarySoundUrl } from "./font-library.ts";
import { SFX_LICENSE, findSound, soundAssetId } from "@layerstage/sfx";
import { findLibraryFont, libraryAssetId, licenseName } from "@layerstage/fonts";

export interface Backend {
  kind: "desktop" | "web";
  open(): Promise<{ project: Project; dir: string }>;
  openOther?(): Promise<{ project: Project; dir: string } | null>;
  apply(patch: Patch): Promise<PatchResult>;
  reload(): Promise<Project>;
  assetUrl(project: Project, assetId: string): string | undefined;
  exportComposition(request: ExportRequest, renderPng?: () => Promise<Blob>): Promise<ExportOutcome>;
  revealInFolder?(file: string): Promise<void>;
  savedSounds?: WorkspaceBridge["savedSounds"];
  addSavedSound?: WorkspaceBridge["addSavedSound"];
  importSoundPack?: WorkspaceBridge["importSoundPack"];
  importAssets(files?: File[]): Promise<ImportOutcome>;
  /** Adds a font from the bundled library to the open project, once. */
  addLibraryFont(fontId: string): Promise<{ asset_id: string; project: Project }>;
  addLibrarySound(soundId: string): Promise<{ asset_id: string; project: Project }>;
  listAgents(): Promise<AgentInfo[]>;
  agentModels(agent: AgentId, refresh?: boolean): Promise<ModelCatalog>;
  agentPrompt(request: TurnRequest | (Omit<TurnRequest, "agent"> & { agent: "demo" })): Promise<{ ok: true } | { ok: false; error: string }>;
  agentCancel(agent: AgentId | "demo"): Promise<void>;
  agentReset(agent: AgentId | "demo"): Promise<void>;
  onExternalChange(listener: (project: Project) => void): () => void;
  onExportProgress(listener: (progress: ExportProgress) => void): () => void;
  onAgentEvent(listener: (event: AgentEventEnvelope) => void): () => void;
  listRecent(): Promise<RecentProject[]>;
  openRecent(dir: string): Promise<{ project: Project; dir: string }>;
  createProject(request: NewProjectRequest): Promise<{ project: Project; dir: string }>;
  removeRecent(dir: string): Promise<void>;
  renameProject(dir: string, name: string): Promise<string>;
  duplicateProject(dir: string): Promise<string>;
  deleteProject(dir: string): Promise<void>;
  saveThumbnail(dataUrl: string): Promise<void>;
  connectionInfo(): Promise<ConnectionInfo>;
  credits(compositionId: string): Promise<CreditsSummary>;
  addComment(request: CommentRequest): Promise<CommentOutcome>;
  listComments(): Promise<ReviewComment[]>;
  reviewDecision: WorkspaceBridge["reviewDecision"];
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
  testAgent(agent: AgentId): Promise<AgentTestResult>;
  listProviders(): Promise<ApiProviderInfo[]>;
  checkProvider(check: ProviderCheck): Promise<{ base_url: string; models: string[] }>;
  saveProvider(input: ProviderInput): Promise<ApiProviderInfo>;
  removeProvider(id: string): Promise<void>;
  listSkills(): Promise<SkillInfo[]>;
  addSkill(text?: string): Promise<SkillInfo | null>;
  removeSkill(name: string): Promise<void>;
  setSkillEnabled(name: string, enabled: boolean): Promise<void>;
  installSkillInClaudeCode?(name: string): Promise<string>;
  connectExternal?(app: ExternalApp): Promise<ExternalResult>;
  listMcpServers(): Promise<McpServersInfo>;
  saveMcpServer(input: McpServerInput): Promise<McpServerInfo>;
  removeMcpServer(id: string): Promise<void>;
  testMcpServer(id: string): Promise<McpServerCheck>;
  setAllowAgentMcp(allow: boolean): Promise<McpServersInfo>;
  setRunPrograms(mode: ProgramMode): Promise<McpServersInfo>;
  agentPermission(agent: AgentId, requestId: string, optionId?: string): Promise<void>;
  updateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  installUpdate(): Promise<void>;
  setAutoUpdate(auto: boolean): Promise<UpdateState>;
  onUpdateChange(listener: (state: UpdateState) => void): () => void;
  styleReferences?: WorkspaceBridge["styleReferences"];
  pickCreativeMedia(kind: PickKind): Promise<PickedMedia[]>;
  dropCreativeMedia?: WorkspaceBridge["dropCreativeMedia"];
  createWithAi(request: CreateWithAiRequest): Promise<{ project: Project; dir: string; ok: boolean; composition_id?: string; error?: string }>;
  creativeState(): Promise<CreativeState | null>;
  directorAction(action: DirectorAction, arg?: unknown): Promise<void>;
  onDirectorProgress(listener: (progress: DirectorProgress) => void): () => void;
  sceneInfo(nodeId: string): Promise<SceneInfoView | null>;
  sceneFrame: WorkspaceBridge["sceneFrame"];
  sceneRerender(nodeId: string, values: Record<string, string | number | boolean>): Promise<{ ok: boolean; project?: Project; cached?: boolean; ms?: number; error?: string }>;
  proStart(request: ProStartRequest): Promise<{ ok: true; job: ProJob } | { ok: false; error: string }>;
  proCreate(request: ProCreateRequest): Promise<{ project: Project; dir: string; composition_id: string; assets: string[]; reference_assets: string[]; errors: string[] }>;
  proState(): Promise<ProState | null>;
  proCancel(): Promise<void>;
  proResume: WorkspaceBridge["proResume"];
  proApprove: WorkspaceBridge["proApprove"];
  proDraftFrame: WorkspaceBridge["proDraftFrame"];
  captionWords: WorkspaceBridge["captionWords"];
  onProChanged(listener: (dir: string) => void): () => void;
  exportCancel(): Promise<void>;
  setupCheck: WorkspaceBridge["setupCheck"];
  setupInstall: WorkspaceBridge["setupInstall"];
  onSetupProgress: WorkspaceBridge["onSetupProgress"];
}

/** Said wherever Pro production is asked for outside the desktop app. */
export const PRO_DESKTOP_ONLY = "Pro production runs your coding agent on this computer, so it needs the desktop app.";

/** Said wherever the browser build cannot do what the desktop app does. */
export const CREATE_WITH_AI_DESKTOP_ONLY = "Create with AI analyses your files with FFmpeg and saves the project to disk, so it runs in the desktop app. This browser preview keeps projects in memory only.";

export function desktopBackend(): Backend | undefined {
  const bridge = window.layerstage;
  if (!bridge) return undefined;
  return {
    kind: "desktop",
    open: () => bridge.openExample(),
    openOther: () => bridge.openProjectDialog(),
    apply: (patch) => bridge.applyPatch(patch),
    reload: () => bridge.reload(),
    assetUrl: (project, assetId) => {
      const asset = project.assets[assetId];
      return asset ? assetUrl(asset.path, asset.sha256) : undefined;
    },
    exportComposition: (request) => bridge.exportComposition(request),
    revealInFolder: (file) => bridge.revealInFolder(file),
    savedSounds: () => bridge.savedSounds(),
    addSavedSound: (id) => bridge.addSavedSound(id),
    importSoundPack: (kind) => bridge.importSoundPack(kind),
    importAssets: (files) => bridge.importAssets(files),
    addLibraryFont: (fontId) => bridge.addLibraryFont(fontId),
    addLibrarySound: (soundId) => bridge.addLibrarySound(soundId),
    listAgents: () => bridge.listAgents(),
    agentModels: (agent, refresh) => bridge.agentModels(agent, refresh),
    agentPrompt: (request) => (request.agent === "demo" ? Promise.resolve({ ok: false as const, error: "The demo assistant runs only in the browser preview" }) : bridge.agentPrompt(request as TurnRequest)),
    agentCancel: (agent) => (agent === "demo" ? Promise.resolve() : bridge.agentCancel(agent)),
    agentReset: (agent) => (agent === "demo" ? Promise.resolve() : bridge.agentReset(agent)),
    onExternalChange: (listener) => bridge.onExternalChange(listener),
    onExportProgress: (listener) => bridge.onExportProgress(listener),
    onAgentEvent: (listener) => bridge.onAgentEvent(listener),
    listRecent: () => bridge.listRecent(),
    openRecent: (dir) => bridge.openRecent(dir),
    createProject: (request) => bridge.createProject(request),
    styleReferences: (pick) => bridge.styleReferences(pick),
    pickCreativeMedia: (kind) => bridge.pickCreativeMedia(kind),
    dropCreativeMedia: (files) => bridge.dropCreativeMedia(files),
    createWithAi: (request) => bridge.createWithAi(request),
    creativeState: () => bridge.creativeState(),
    directorAction: (action, arg) => bridge.directorAction(action, arg),
    onDirectorProgress: (listener) => bridge.onDirectorProgress(listener),
    sceneInfo: (nodeId) => bridge.sceneInfo(nodeId),
    sceneFrame: (node, values, seconds, resolution) => bridge.sceneFrame(node, values, seconds, resolution),
    sceneRerender: (nodeId, values) => bridge.sceneRerender(nodeId, values),
    proStart: (request) => bridge.proStart(request),
    proCreate: (request) => bridge.proCreate(request),
    proState: () => bridge.proState(),
    proCancel: () => bridge.proCancel(),
    proResume: () => bridge.proResume(),
    proApprove: (direction, decision) => bridge.proApprove(direction, decision),
    proDraftFrame: (id, seconds, resolution) => bridge.proDraftFrame(id, seconds, resolution),
    captionWords: (compositionId, nodeId, language) => bridge.captionWords(compositionId, nodeId, language),
    onProChanged: (listener) => bridge.onProChanged(listener),
    exportCancel: () => bridge.exportCancel(),
    setupCheck: (id) => bridge.setupCheck(id),
    setupInstall: (id) => bridge.setupInstall(id),
    onSetupProgress: (listener) => bridge.onSetupProgress(listener),
    removeRecent: (dir) => bridge.removeRecent(dir),
    renameProject: (dir, name) => bridge.renameProject(dir, name),
    duplicateProject: (dir) => bridge.duplicateProject(dir),
    deleteProject: (dir) => bridge.deleteProject(dir),
    saveThumbnail: (dataUrl) => bridge.saveThumbnail(dataUrl),
    connectionInfo: () => bridge.connectionInfo(),
    credits: (compositionId) => bridge.credits(compositionId),
    addComment: (request) => bridge.addComment(request),
    listComments: () => bridge.listComments(),
    reviewDecision: (id, action) => bridge.reviewDecision(id, action),
    onMenuCommand: (listener) => bridge.onMenuCommand(listener),
    testAgent: (agent) => bridge.testAgent(agent),
    listProviders: () => bridge.listProviders(),
    checkProvider: (check) => bridge.checkProvider(check),
    saveProvider: (input) => bridge.saveProvider(input),
    removeProvider: (id) => bridge.removeProvider(id),
    listSkills: () => bridge.listSkills(),
    addSkill: (text) => bridge.addSkill(text),
    removeSkill: (name) => bridge.removeSkill(name),
    setSkillEnabled: (name, enabled) => bridge.setSkillEnabled(name, enabled),
    installSkillInClaudeCode: (name) => bridge.installSkillInClaudeCode(name),
    connectExternal: (app) => bridge.connectExternal(app),
    listMcpServers: () => bridge.listMcpServers(),
    saveMcpServer: (input) => bridge.saveMcpServer(input),
    removeMcpServer: (id) => bridge.removeMcpServer(id),
    testMcpServer: (id) => bridge.testMcpServer(id),
    setAllowAgentMcp: (allow) => bridge.setAllowAgentMcp(allow),
    setRunPrograms: (mode) => bridge.setRunPrograms(mode),
    agentPermission: (agent, requestId, optionId) => bridge.agentPermission(agent, requestId, optionId),
    updateState: () => bridge.updateState(),
    checkForUpdates: () => bridge.checkForUpdates(),
    installUpdate: () => bridge.installUpdate(),
    setAutoUpdate: (auto) => bridge.setAutoUpdate(auto),
    onUpdateChange: (listener) => bridge.onUpdateChange(listener),
  };
}

/** Test hook for the browser build: lets end-to-end tests act like an external agent. */
export interface WebTestHooks {
  externalPatch(patch: Patch): PatchResult;
  current(): Project | undefined;
  /** Pretends the updater reported something, to test the update notices. */
  setUpdate(state: Partial<UpdateState>): void;
  /** Pretends an agent sent an event, for example a permission request. */
  agentEvent(event: AgentEventEnvelope): void;
  /** Answers given to permission requests in the chat. */
  permissionAnswers: { request_id: string; option_id?: string }[];
  /** When true, a message to the demo assistant starts a turn but nothing answers it (tests send the events). */
  holdAgent?: boolean;
}

declare global {
  interface Window {
    __layerstageWeb?: WebTestHooks;
  }
}

async function imageSize(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

const WEB_IMAGE = ["png", "jpg", "jpeg", "webp"];
const WEB_FONT = ["ttf", "otf"];
const WEB_VIDEO = ["mp4", "webm", "mov", "m4v"];
const WEB_AUDIO = ["mp3", "wav", "m4a", "aac", "ogg", "opus", "flac"];
/** File types the browser preview can import (it reads media metadata with a media element instead of FFmpeg). */
export const WEB_IMPORT_ACCEPT = [...WEB_IMAGE, ...WEB_FONT, ...WEB_VIDEO, ...WEB_AUDIO].map((e) => `.${e}`).join(",");

/** Duration (and size, for video) of a media file, read by the browser's own decoder. */
function mediaInfo(url: string, kind: "video" | "audio"): Promise<{ duration: number; width?: number; height?: number; has_audio?: boolean }> {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind);
    el.preload = "metadata";
    el.muted = true;
    const timer = setTimeout(() => reject(new Error("timed out reading the file")), 15000);
    el.onloadedmetadata = () => {
      clearTimeout(timer);
      if (!Number.isFinite(el.duration) || el.duration <= 0) return reject(new Error("unknown length"));
      const duration = Math.max(1, Math.floor(el.duration * TICKS_PER_SECOND));
      if (el instanceof HTMLVideoElement) {
        if (!el.videoWidth) return reject(new Error("no video stream"));
        // Only Firefox exposes whether a file has sound before playing it. Unknown (undefined)
        // is valid: the editor then tries to decode the sound, and the exporter probes the file.
        const tracks = (el as HTMLVideoElement & { mozHasAudio?: boolean }).mozHasAudio;
        resolve({ duration, width: el.videoWidth, height: el.videoHeight, ...(tracks !== undefined ? { has_audio: tracks } : {}) });
      } else resolve({ duration });
    };
    el.onerror = () => {
      clearTimeout(timer);
      reject(new Error("this browser cannot play the file"));
    };
    el.src = url;
  });
}

async function sha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Name of the example in the browser preview's in-memory project list. */
export const WEB_EXAMPLE_DIR = "examples/launch-kit (in memory)";

interface MemoryProject {
  project: Project;
  history: HistoryEntry[];
  thumbnail?: string;
  opened_at: string;
  /** Frame comments (the desktop app keeps them in reviews/comments.json). */
  comments?: ReviewComment[];
}

const bytesOf = (p: Project) => JSON.stringify(p).length + Object.values(p.assets).reduce((n, a) => n + a.bytes, 0);

function describe(dir: string, m: MemoryProject, example: boolean): RecentProject {
  const kinds = new Set(m.project.compositions.map((c) => c.kind));
  const longest = Math.max(0, ...m.project.compositions.map((c) => (c.kind === "video" ? c.duration : 0)));
  return {
    dir,
    name: m.project.name,
    kind: kinds.size > 1 ? "mixed" : m.project.compositions[0]!.kind,
    compositions: m.project.compositions.length,
    ...(longest ? { duration_seconds: Math.round(ticksToSeconds(longest) * 10) / 10 } : {}),
    bytes: bytesOf(m.project),
    opened_at: m.opened_at,
    ...(m.thumbnail ? { thumbnail: m.thumbnail } : {}),
    ...(example ? { example } : {}),
  };
}

let webSkills: SkillInfo[] = [
  { name: "layerstage", description: "Create and edit structured, editable image and video projects.", body: "Built into the desktop app.", builtin: true, enabled: true },
];

export function webBackend(): Backend {
  /** Projects of this browser session; nothing is written to disk. */
  const memory = new Map<string, MemoryProject>();
  let activeDir = WEB_EXAMPLE_DIR;
  let project: Project | undefined;
  let pristineExample: Project | undefined;
  const listeners = new Set<(p: Project) => void>();
  const agentListeners = new Set<(e: AgentEventEnvelope) => void>();
  /** Files imported in this browser session, served from blob URLs. */
  const blobs = new Map<string, string>();

  const notify = (p: Project) => listeners.forEach((l) => l(p));
  // The browser preview never updates itself; tests drive this state through the hooks.
  let update: UpdateState = { status: "off", current: "preview", manual: true, auto: false, message: "Updates work in the installed app." };
  const updateListeners = new Set<(s: UpdateState) => void>();
  /** MCP servers added in this browser session (they only run in the desktop app). */
  const mcp = new Map<string, McpServerInfo>();
  let allowAgentMcp = true;
  let runPrograms: ProgramMode = "never";

  const loadExample = async () => {
    if (!pristineExample) pristineExample = parseProject(await (await fetch("./project.json")).json());
    return structuredClone(pristineExample);
  };
  const activate = (dir: string, entry: MemoryProject) => {
    entry.opened_at = new Date().toISOString();
    memory.set(dir, entry);
    activeDir = dir;
    project = entry.project;
    return { project: entry.project, dir };
  };
  /** Applies a patch to the open project and records who made it, like the desktop app's history.jsonl. */
  const commit = (patch: Patch, fallbackActor: string): PatchResult => {
    if (!project) throw new Error("No project loaded");
    const result = applyPatch(project, patch);
    if (result.ok) {
      project = result.project;
      const entry = memory.get(activeDir);
      if (entry) {
        entry.project = result.project;
        entry.history.push({
          revision: result.revision,
          actor: patch.actor ?? fallbackActor,
          at: new Date().toISOString(),
          nodes: [...result.diff.nodes.added, ...result.diff.nodes.changed],
          compositions: result.diff.affected_compositions,
        });
      }
    }
    return result;
  };

  const hooks: WebTestHooks = {
    externalPatch(patch) {
      const result = commit({ ...patch, actor: patch.actor ?? "mcp:external" }, "mcp:external");
      if (result.ok) notify(result.project);
      return result;
    },
    current: () => project,
    setUpdate(state) {
      update = { ...update, ...state };
      updateListeners.forEach((l) => l(update));
    },
    agentEvent: (event) => agentListeners.forEach((l) => l(event)),
    permissionAnswers: [],
  };
  window.__layerstageWeb = hooks;

  const applyOps = async (ops: PatchOp[], message: string): Promise<PatchResult> => {
    if (!project) throw new Error("No project loaded");
    const result = commit({ base_revision: project.revision, ops, message, actor: "demo-assistant" }, "demo-assistant");
    if (result.ok) notify(result.project);
    return result;
  };

  return {
    kind: "web",
    async open() {
      const existing = memory.get(WEB_EXAMPLE_DIR);
      return activate(WEB_EXAMPLE_DIR, existing ?? { project: await loadExample(), history: [], opened_at: "" });
    },
    async apply(patch) {
      // Edits from the editor UI are a person's edits; only the test hook and the demo assistant act as agents.
      return commit({ ...patch, actor: "desktop-editor" }, "desktop-editor");
    },
    async listRecent() {
      const list = [...memory.entries()].sort((a, b) => b[1].opened_at.localeCompare(a[1].opened_at)).map(([dir, m]) => describe(dir, m, dir === WEB_EXAMPLE_DIR));
      if (!memory.has(WEB_EXAMPLE_DIR)) list.push(describe(WEB_EXAMPLE_DIR, { project: await loadExample(), history: [], opened_at: "" }, true));
      return list;
    },
    async openRecent(dir) {
      const entry = memory.get(dir);
      if (entry) return activate(dir, entry);
      if (dir === WEB_EXAMPLE_DIR) return this.open();
      throw new Error("That project is no longer open in this browser tab");
    },
    async createProject(request) {
      const example = await loadExample();
      const font = (id: string): [string, Asset] => [id, example.assets[id]!];
      const name = request.name?.trim() || (request.kind === "video" ? "Untitled video" : "Untitled poster");
      let dir = `memory/${slugify(name)}`;
      for (let i = 2; memory.has(dir); i++) dir = `memory/${slugify(name)}-${i}`;
      const created = newProject({ kind: request.kind, format: request.format, name, fonts: { heading: font("font-anton"), body: font("font-inter") } });
      return activate(dir, { project: created, history: [], opened_at: "" });
    },
    async removeRecent(dir) {
      if (dir !== activeDir) memory.delete(dir);
    },
    async pickCreativeMedia() {
      return [];
    },
    async createWithAi() {
      throw new Error(CREATE_WITH_AI_DESKTOP_ONLY);
    },
    async creativeState() {
      return null;
    },
    async directorAction() {
      throw new Error(CREATE_WITH_AI_DESKTOP_ONLY);
    },
    onDirectorProgress() {
      return () => undefined;
    },
    async sceneInfo() {
      return null;
    },
    async sceneFrame() {
      return { ok: false, error: "Live scenes are available in the desktop app." };
    },
    async sceneRerender() {
      return { ok: false, error: "Rerendering a creative scene needs the desktop app." };
    },
    async proStart() {
      return { ok: false as const, error: PRO_DESKTOP_ONLY };
    },
    async proCreate() {
      throw new Error(PRO_DESKTOP_ONLY);
    },
    async proState() {
      return null;
    },
    async proCancel() {},
    async proResume() { return { ok: false, error: CREATE_WITH_AI_DESKTOP_ONLY }; },
    async proApprove() { return { ok: false, error: CREATE_WITH_AI_DESKTOP_ONLY }; },
    async proDraftFrame() { return { ok: false, error: CREATE_WITH_AI_DESKTOP_ONLY }; },
    async captionWords() { return { ok: false as const, error: "Auto captions run Whisper on your computer: use the desktop app." }; },
    onProChanged() {
      return () => undefined;
    },
    async exportCancel() {},
    // The browser preview cannot look at the computer: every item shows what it is, and the desktop app checks it.
    async setupCheck(id) {
      const info = SETUP_ITEMS.find((i) => i.id === id);
      if (!info) throw new Error("Unknown item");
      return { ...info, installed: false, detail: "The desktop app checks this computer.", installable: false, blocked: "Open the LayerStage desktop app to install it." };
    },
    async setupInstall() {
      return { ok: false as const, error: "Installs run in the LayerStage desktop app." };
    },
    onSetupProgress: () => () => undefined,
    async renameProject(dir, name) {
      const entry = memory.get(dir) ?? (dir === WEB_EXAMPLE_DIR ? { project: await loadExample(), history: [], opened_at: "" } : undefined);
      if (!entry) throw new Error("That project is no longer open in this browser tab");
      const r = applyPatch(entry.project, { base_revision: entry.project.revision, ops: [{ op: "set_project_name", name }] });
      if (!r.ok) throw new Error(r.issues[0]?.message ?? "Type a name");
      entry.project = r.project;
      memory.set(dir, entry);
      if (dir === activeDir) project = r.project;
      return r.project.name;
    },
    async duplicateProject(dir) {
      const entry = memory.get(dir) ?? (dir === WEB_EXAMPLE_DIR ? { project: await loadExample(), history: [], opened_at: "" } : undefined);
      if (!entry) throw new Error("That project is no longer open in this browser tab");
      const name = `${entry.project.name} copy`.slice(0, 200);
      let copyDir = `memory/${slugify(name)}`;
      for (let i = 2; memory.has(copyDir); i++) copyDir = `memory/${slugify(name)}-${i}`;
      memory.set(copyDir, { ...structuredClone(entry), project: { ...structuredClone(entry.project), name }, opened_at: new Date().toISOString() });
      return copyDir;
    },
    async deleteProject(dir) {
      if (dir === WEB_EXAMPLE_DIR) throw new Error("The example cannot be deleted. Remove it from the list instead.");
      memory.delete(dir);
    },
    async saveThumbnail(dataUrl) {
      const entry = memory.get(activeDir);
      if (entry && dataUrl.startsWith("data:image/png;base64,")) entry.thumbnail = dataUrl;
    },
    async connectionInfo(): Promise<ConnectionInfo> {
      const desktopOnly = { label: "Runs in the LayerStage desktop app", ok: false, fix: "Install LayerStage for Windows, macOS or Linux" };
      const agent = (id: AgentId, name: string, install_url: string, program: string) => ({
        id,
        name,
        available: false,
        detail: "Desktop app only",
        install_url,
        setup: [`Install ${name} and run \`${program}\` once in a terminal to sign in.`, "Open the project in the LayerStage desktop app and choose it in the chat panel."],
        checks: [desktopOnly],
      });
      return {
        agents: [
          agent("claude", "Claude Code", "https://claude.com/download", "claude"),
          agent("codex", "Codex", "https://developers.openai.com/codex/cli", "codex"),
          agent("gemini", "Gemini CLI", "https://github.com/google-gemini/gemini-cli", "gemini"),
          agent("copilot", "GitHub Copilot CLI", "https://github.com/features/copilot/cli", "copilot"),
        ],
        platform: "web",
      };
    },
    async addComment(request): Promise<CommentOutcome> {
      const entry = memory.get(activeDir);
      if (!project || !entry) throw new Error("No project loaded");
      const comp = findComposition(project, request.composition_id);
      if (!comp) throw new Error("Unknown composition");
      const tpf = comp.kind === "video" ? ticksPerFrame(comp.fps) : 1;
      const tick = comp.kind === "video" ? Math.max(0, Math.min(comp.duration - tpf, Math.round(request.tick / tpf) * tpf)) : 0;
      const mark = ReviewMark.parse(request.mark);
      const candidates = resolveMarkTargets(project, comp.composition_id, tick, mark);
      const comment: ReviewComment = { comment_id: `c-${Date.now().toString(36)}`, composition_id: comp.composition_id, tick, mark, text: request.text.trim(), author: { kind: "person", name: "You" }, created_at: new Date().toISOString(), base_revision: project.revision, targets: request.targets ?? pickTargets(candidates), status: "open" };
      entry.comments = [...(entry.comments ?? []), comment];
      return { comment, candidates };
    },
    async reviewDecision() { return { ok: false, error: "Proposal review is available in the desktop app." }; },
    async listComments() {
      return memory.get(activeDir)?.comments ?? [];
    },
    async credits(compositionId): Promise<CreditsSummary> {
      if (!project) throw new Error("No project loaded");
      const c = creditsFor(project, compositionId, memory.get(activeDir)?.history ?? []);
      return { ai_involved: c.ai_involved, agents: c.agents, ai_created: c.ai_created.length, ai_edited: c.ai_edited.length, text: c.text };
    },
    onMenuCommand: () => () => undefined,
    testAgent: async () => ({ ok: false, message: "Agents run in the LayerStage desktop app. The browser preview has the demo assistant only.", ms: 0 }),
    listProviders: async () => [],
    checkProvider: async () => {
      throw new Error("API connections are made by the desktop app, which keeps your key on your computer. The browser preview cannot.");
    },
    saveProvider: async () => {
      throw new Error("API connections are made in the LayerStage desktop app.");
    },
    removeProvider: async () => undefined,
    // Skills last for this browser tab, so the Skills page can be tried here.
    async listSkills() {
      return webSkills.map((s) => ({ ...s }));
    },
    async addSkill(text) {
      if (typeof text !== "string") return null;
      const skill = parseSkill(text);
      const info: SkillInfo = { ...skill, builtin: false, enabled: true };
      webSkills = [...webSkills.filter((s) => s.name !== skill.name), info];
      return info;
    },
    async removeSkill(name) {
      webSkills = webSkills.filter((s) => s.name !== name || s.builtin);
    },
    async setSkillEnabled(name, enabled) {
      webSkills = webSkills.map((s) => (s.name === name ? { ...s, enabled } : s));
    },
    async reload() {
      if (!project) throw new Error("No project loaded");
      return project;
    },
    assetUrl: (p, assetId) => {
      const asset = p.assets[assetId];
      if (!asset) return undefined;
      return blobs.get(asset.sha256) ?? `./${asset.path}?v=${asset.sha256.slice(0, 12)}`;
    },
    async exportComposition(request, renderPng) {
      if (request.format !== "png" || !renderPng) return { ok: false, error: "Video export runs in the desktop app, which encodes locally with FFmpeg." };
      const blob = await renderPng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${request.composition_id}-r${project?.revision ?? 0}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { ok: true, output: a.download, frames: 1, seconds: 0 };
    },
    async addLibraryFont(fontId) {
      if (!project) throw new Error("No project loaded");
      const font = findLibraryFont(fontId);
      if (!font) throw new Error(`"${fontId}" is not in the font library`);
      const asset_id = libraryAssetId(font);
      if (project.assets[asset_id]) return { asset_id, project };
      const url = libraryFontUrl(font);
      if (!url) throw new Error("This font is not bundled with the editor");
      const buffer = await (await fetch(url)).arrayBuffer();
      const hash = await sha256(buffer);
      blobs.set(hash, url);
      const asset: Asset = { kind: "font", path: `assets/${asset_id}-${hash.slice(0, 12)}.ttf`, sha256: hash, bytes: buffer.byteLength, mime: "font/ttf", family: font.name, license: { name: licenseName(font), source_url: font.source } };
      const r = commit({ base_revision: project.revision, ops: [{ op: "add_asset", asset_id, asset }], message: `Add font ${font.name}`, actor: "desktop-editor" }, "desktop-editor");
      if (!r.ok) throw new Error(r.issues[0]?.message ?? r.reason);
      return { asset_id, project: r.project };
    },
    async addLibrarySound(soundId) {
      if (!project) throw new Error("No project loaded");
      const sound = findSound(soundId);
      if (!sound) throw new Error(`"${soundId}" is not a bundled sound`);
      const asset_id = soundAssetId(sound);
      if (project.assets[asset_id]) return { asset_id, project };
      const url = librarySoundUrl(sound);
      if (!url) throw new Error("This sound is not bundled with the editor");
      const buffer = await (await fetch(url)).arrayBuffer();
      const hash = await sha256(buffer);
      blobs.set(hash, url);
      const asset: Asset = { kind: "audio", path: `assets/${asset_id}-${hash.slice(0, 12)}.wav`, sha256: hash, bytes: buffer.byteLength, mime: "audio/wav", duration: Math.round(sound.seconds * TICKS_PER_SECOND), license: { name: SFX_LICENSE } };
      const r = commit({ base_revision: project.revision, ops: [{ op: "add_asset", asset_id, asset }], message: `Add sound ${sound.label}`, actor: "desktop-editor" }, "desktop-editor");
      if (!r.ok) throw new Error(r.issues[0]?.message ?? r.reason);
      return { asset_id, project: r.project };
    },
    async importAssets(files = []) {
      const imported: string[] = [];
      const errors: string[] = [];
      for (const file of files) {
        if (!project) break;
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
        const base = file.name.replace(/\.[^.]+$/, "");
        let id = base.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 40) || "asset";
        for (let i = 2; project.assets[id]; i++) id = `${id.replace(/-\d+$/, "")}-${i}`;
        try {
          const kind = WEB_IMAGE.includes(ext) ? "image" : WEB_FONT.includes(ext) ? "font" : WEB_VIDEO.includes(ext) ? "video" : WEB_AUDIO.includes(ext) ? "audio" : undefined;
          if (!kind) {
            errors.push(`${file.name}: unsupported file type`);
            continue;
          }
          const buffer = await file.arrayBuffer();
          const hash = await sha256(buffer);
          const url = blobs.get(hash) ?? URL.createObjectURL(file);
          blobs.set(hash, url);
          const common = { path: `assets/${id}-${hash.slice(0, 12)}.${ext}`, sha256: hash, bytes: buffer.byteLength };
          const asset: Asset =
            kind === "image"
              ? { kind, ...common, mime: file.type || "image/png", ...(await imageSize(file)) }
              : kind === "font"
                ? { kind, ...common, mime: ext === "otf" ? "font/otf" : "font/ttf", family: base.replace(/[-_]+/g, " ") }
                : { kind, ...common, mime: file.type || (kind === "video" ? "video/mp4" : "audio/mpeg"), ...(await mediaInfo(url, kind)) };
          const r = commit({ base_revision: project.revision, ops: [{ op: "add_asset", asset_id: id, asset }], message: `Import ${file.name}`, actor: "import" }, "import");
          if (r.ok) notify(r.project);
          if (r.ok) imported.push(id);
          else errors.push(`${file.name}: ${r.issues[0]?.message ?? r.reason}`);
        } catch (error) {
          errors.push(`${file.name}: ${(error as Error).message}`);
        }
      }
      return { imported, errors, ...(project ? { project } : {}) };
    },
    async agentModels() {
      return { status: "unsupported", message: "Codex model discovery is available in the desktop app." };
    },
    async listAgents() {
      return [
        { id: "demo", name: "Demo assistant", available: true, detail: "Offline rules, not AI. Real agents run in the desktop app." },
        { id: "claude", name: "Claude Code", available: false, detail: "Runs in the desktop app with your own Claude account", install_url: "https://claude.com/download" },
        { id: "codex", name: "Codex", available: false, detail: "Runs in the desktop app with your own ChatGPT account", install_url: "https://developers.openai.com/codex/cli" },
        { id: "gemini", name: "Gemini CLI", available: false, detail: "Runs in the desktop app", install_url: "https://github.com/google-gemini/gemini-cli" },
        { id: "copilot", name: "GitHub Copilot CLI", available: false, detail: "Runs in the desktop app", install_url: "https://github.com/features/copilot/cli" },
      ];
    },
    async agentPrompt(request) {
      if (request.agent !== "demo") return { ok: false, error: "Real agents run in the desktop app. Use the demo assistant here." };
      if (hooks.holdAgent) return { ok: true };
      void runDemoTurn(request.prompt, {
        project: () => project!,
        apply: applyOps,
        emit: (e) => agentListeners.forEach((l) => l(e)),
      });
      return { ok: true };
    },
    agentCancel: async () => undefined,
    agentReset: async () => undefined,
    onExternalChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onExportProgress: () => () => undefined,
    onAgentEvent(listener) {
      agentListeners.add(listener);
      return () => agentListeners.delete(listener);
    },
    listMcpServers: async () => ({ servers: [...mcp.values()], allow_agent_mcp: allowAgentMcp, run_programs: runPrograms }),
    async saveMcpServer(input) {
      const name = String(input.name ?? "").trim();
      if (!name) throw new Error("Give the server a name");
      if (input.transport === "stdio" && !input.command?.trim()) throw new Error("Enter the command that starts the server, for example uvx or npx");
      if (input.transport === "http" && !/^https:\/\//.test(input.url ?? "")) throw new Error("Use https:// (http:// only works for this computer and the local network)");
      const id = input.id ?? (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "server");
      const info: McpServerInfo = {
        id,
        name,
        transport: input.transport,
        enabled: input.enabled ?? true,
        ...(input.transport === "stdio" ? { command: input.command!.trim(), args: input.args ?? [] } : { url: input.url! }),
        env_keys: Object.keys(input.env ?? {}),
        header_keys: Object.keys(input.headers ?? {}),
      };
      mcp.set(id, info);
      return info;
    },
    removeMcpServer: async (id) => void mcp.delete(id),
    testMcpServer: async () => ({ ok: false, message: "MCP servers run in the desktop app.", tools: [], ms: 0 }),
    setAllowAgentMcp: async (allow) => {
      allowAgentMcp = allow;
      return { servers: [...mcp.values()], allow_agent_mcp: allowAgentMcp, run_programs: runPrograms };
    },
    setRunPrograms: async (mode) => {
      runPrograms = mode;
      return { servers: [...mcp.values()], allow_agent_mcp: allowAgentMcp, run_programs: runPrograms };
    },
    agentPermission: async (_agent, requestId, optionId) => {
      // The browser preview has no real agents; tests answer a simulated request.
      hooks.permissionAnswers.push({ request_id: requestId, ...(optionId ? { option_id: optionId } : {}) });
    },
    updateState: async () => update,
    checkForUpdates: async () => update,
    installUpdate: async () => hooks.setUpdate({ status: "idle", message: "Restarting is simulated in the browser preview." }),
    setAutoUpdate: async (auto) => {
      hooks.setUpdate({ auto });
      return update;
    },
    onUpdateChange(listener) {
      updateListeners.add(listener);
      return () => updateListeners.delete(listener);
    },
  };
}
