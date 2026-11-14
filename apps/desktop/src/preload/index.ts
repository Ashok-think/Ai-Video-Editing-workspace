import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { Patch, Project } from "@layerstage/core";
import type { AgentId, TurnRequest } from "@layerstage/agents/types";
import { IPC, type AgentEventEnvelope, type ExportProgress, type ExportRequest, type MenuCommand, type NewProjectRequest, type WorkspaceBridge } from "../shared/api.ts";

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
  saveThumbnail: (dataUrl: string) => ipcRenderer.invoke(IPC.saveThumbnail, dataUrl),
  connectionInfo: () => ipcRenderer.invoke(IPC.connectionInfo),
  credits: (compositionId: string) => ipcRenderer.invoke(IPC.credits, compositionId),
  onMenuCommand: (listener: (command: MenuCommand) => void) => subscribe(IPC.menuCommand, listener),
};

contextBridge.exposeInMainWorld("layerstage", bridge);
