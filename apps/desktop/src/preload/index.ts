import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { Patch, Project } from "@layerstage/core";
import type { AgentId, ProgramMode, TurnRequest } from "@layerstage/agents/types";
import { IPC, type AgentEventEnvelope, type ExportProgress, type ExportRequest, type ExternalApp, type McpServerInput, type MenuCommand, type NewProjectRequest, type ProviderCheck, type ProviderInput, type UpdateState, type WorkspaceBridge, type PickKind, type CreateWithAiRequest, type DirectorAction, type DirectorProgress, type ProStartRequest, type ProCreateRequest } from "../shared/api.ts";

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
}

const bridge: WorkspaceBridge = {
  openExample: () => ipcRenderer.invoke(IPC.openExample),
  openProjectDialog: () => ipcRenderer.invoke(IPC.openDialog),
  applyPatch: (patch: Patch) => ipcRenderer.invoke(IPC.apply, patch),
  reload: () => ipcRenderer.invoke(IPC.reload),
  exportComposition: (request: ExportRequest) => ipcRenderer.invoke(IPC.export, request),
  revealInFolder: (file: string) => ipcRenderer.invoke(IPC.reveal, file),
  importAssets: () => ipcRenderer.invoke(IPC.importAssets),
  addLibraryFont: (fontId: string) => ipcRenderer.invoke(IPC.addLibraryFont, fontId),
  addLibrarySound: (soundId: string) => ipcRenderer.invoke(IPC.addLibrarySound, soundId),
  listAgents: () => ipcRenderer.invoke(IPC.listAgents),
  agentPrompt: (request: TurnRequest) => ipcRenderer.invoke(IPC.agentPrompt, request),
  agentCancel: (agent: AgentId) => ipcRenderer.invoke(IPC.agentCancel, agent),
  agentReset: (agent: AgentId) => ipcRenderer.invoke(IPC.agentReset, agent),
  onExternalChange: (listener: (project: Project) => void) => subscribe(IPC.externalChange, listener),
  onExportProgress: (listener: (progress: ExportProgress) => void) => subscribe(IPC.exportProgress, listener),
  onAgentEvent: (listener: (event: AgentEventEnvelope) => void) => subscribe(IPC.agentEvent, listener),
  listRecent: () => ipcRenderer.invoke(IPC.listRecent),
  openRecent: (dir: string) => ipcRenderer.invoke(IPC.openRecent, dir),
  createProject: (request: NewProjectRequest) => ipcRenderer.invoke(IPC.createProject, request),
  removeRecent: (dir: string) => ipcRenderer.invoke(IPC.removeRecent, dir),
  renameProject: (dir: string, name: string) => ipcRenderer.invoke(IPC.renameProject, dir, name),
  duplicateProject: (dir: string) => ipcRenderer.invoke(IPC.duplicateProject, dir),
  deleteProject: (dir: string) => ipcRenderer.invoke(IPC.deleteProject, dir),
  saveThumbnail: (dataUrl: string) => ipcRenderer.invoke(IPC.saveThumbnail, dataUrl),
  connectionInfo: () => ipcRenderer.invoke(IPC.connectionInfo),
  credits: (compositionId: string) => ipcRenderer.invoke(IPC.credits, compositionId),
  onMenuCommand: (listener: (command: MenuCommand) => void) => subscribe(IPC.menuCommand, listener),
  testAgent: (agent: AgentId) => ipcRenderer.invoke(IPC.testAgent, agent),
  listProviders: () => ipcRenderer.invoke(IPC.listProviders),
  checkProvider: (check: ProviderCheck) => ipcRenderer.invoke(IPC.checkProvider, check),
  saveProvider: (input: ProviderInput) => ipcRenderer.invoke(IPC.saveProvider, input),
  removeProvider: (id: string) => ipcRenderer.invoke(IPC.removeProvider, id),
  listSkills: () => ipcRenderer.invoke(IPC.listSkills),
  addSkill: (text?: string) => ipcRenderer.invoke(IPC.addSkill, text),
  removeSkill: (name: string) => ipcRenderer.invoke(IPC.removeSkill, name),
  setSkillEnabled: (name: string, enabled: boolean) => ipcRenderer.invoke(IPC.setSkillEnabled, name, enabled),
  installSkillInClaudeCode: (name: string) => ipcRenderer.invoke(IPC.installSkill, name),
  connectExternal: (app: ExternalApp) => ipcRenderer.invoke(IPC.connectExternal, app),
  listMcpServers: () => ipcRenderer.invoke(IPC.listMcpServers),
  saveMcpServer: (input: McpServerInput) => ipcRenderer.invoke(IPC.saveMcpServer, input),
  removeMcpServer: (id: string) => ipcRenderer.invoke(IPC.removeMcpServer, id),
  testMcpServer: (id: string) => ipcRenderer.invoke(IPC.testMcpServer, id),
  setAllowAgentMcp: (allow: boolean) => ipcRenderer.invoke(IPC.setAllowAgentMcp, allow),
  setRunPrograms: (mode: ProgramMode) => ipcRenderer.invoke(IPC.setRunPrograms, mode),
  agentPermission: (agent: AgentId, requestId: string, optionId?: string) => ipcRenderer.invoke(IPC.agentPermission, agent, requestId, optionId),
  updateState: () => ipcRenderer.invoke(IPC.updateState),
  checkForUpdates: () => ipcRenderer.invoke(IPC.updateCheck),
  installUpdate: () => ipcRenderer.invoke(IPC.updateInstall),
  setAutoUpdate: (auto: boolean) => ipcRenderer.invoke(IPC.updateSetAuto, auto),
  onUpdateChange: (listener: (state: UpdateState) => void) => subscribe(IPC.updateChanged, listener),
  pickCreativeMedia: (kind: PickKind) => ipcRenderer.invoke(IPC.pickCreativeMedia, kind),
  createWithAi: (request: CreateWithAiRequest) => ipcRenderer.invoke(IPC.createWithAi, request),
  creativeState: () => ipcRenderer.invoke(IPC.creativeState),
  directorAction: (action: DirectorAction, arg?: unknown) => ipcRenderer.invoke(IPC.directorAction, action, arg),
  onDirectorProgress: (listener: (progress: DirectorProgress) => void) => subscribe(IPC.directorProgress, listener),
  sceneInfo: (nodeId: string) => ipcRenderer.invoke(IPC.sceneInfo, nodeId),
  sceneRerender: (nodeId: string, values: Record<string, string | number | boolean>) => ipcRenderer.invoke(IPC.sceneRerender, nodeId, values),
  proStart: (request: ProStartRequest) => ipcRenderer.invoke(IPC.proStart, request),
  proCreate: (request: ProCreateRequest) => ipcRenderer.invoke(IPC.proCreate, request),
  proState: () => ipcRenderer.invoke(IPC.proState),
  proCancel: () => ipcRenderer.invoke(IPC.proCancel),
  onProChanged: (listener: (dir: string) => void) => subscribe(IPC.proChanged, listener),
  exportCancel: () => ipcRenderer.invoke(IPC.exportCancel),
};

contextBridge.exposeInMainWorld("layerstage", bridge);
