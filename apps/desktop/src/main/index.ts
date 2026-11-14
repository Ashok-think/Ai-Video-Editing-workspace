import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, protocol, shell, type IpcMainInvokeEvent } from "electron";
import type { AgentId, TurnRequest } from "@layerstage/agents/types";
import { AUDIO_EXTENSIONS, FONT_EXTENSIONS, IMAGE_EXTENSIONS, IMPORT_EXTENSIONS, VIDEO_EXTENSIONS } from "@layerstage/engine";
import { ASSET_SCHEME, IPC, type ExportRequest } from "../shared/api.ts";
import { AgentService } from "./agent-service.ts";
import { ProjectService } from "./project-service.ts";

// Lets tests and portable setups keep app data in a chosen folder.
if (process.env.LAYERSTAGE_USER_DATA) app.setPath("userData", path.resolve(process.env.LAYERSTAGE_USER_DATA));

protocol.registerSchemesAsPrivileged([
  { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let mainWindow: BrowserWindow | undefined;

const service = new ProjectService(
  (project) => mainWindow?.webContents.send(IPC.externalChange, project),
  (progress) => mainWindow?.webContents.send(IPC.exportProgress, progress),
);

const agents = new AgentService(
  () => (service.dir && service.projectName ? { dir: service.dir, name: service.projectName } : undefined),
  (event) => mainWindow?.webContents.send(IPC.agentEvent, event),
);
const AGENT_IDS = new Set<AgentId>(["claude", "codex", "gemini", "copilot"]);

/**
 * In development the example lives in the repository; packaged builds ship it
 * as an extra resource. Resolved from this file (apps/desktop/out/main/index.js),
 * not from app.getAppPath(), which depends on how Electron was launched.
 */
function exampleSource(): string {
  return app.isPackaged ? path.join(process.resourcesPath, "examples", "launch-kit") : path.resolve(import.meta.dirname, "../../../../examples/launch-kit");
}

/** Only our own window may call the bridge. */
function trusted(event: IpcMainInvokeEvent): boolean {
  return Boolean(mainWindow) && event.sender === mainWindow!.webContents;
}

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => Promise<R>) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error("Untrusted sender");
    return fn(...(args as A));
  });
}

function registerIpc() {
  handle(IPC.openExample, () => service.openExample(exampleSource(), app.getPath("userData")));
  handle(IPC.openDialog, async () => {
    const result = await dialog.showOpenDialog(mainWindow!, { title: "Open project folder", properties: ["openDirectory"] });
    const dir = result.filePaths[0];
    return result.canceled || !dir ? null : service.open(dir);
  });
  // The patch engine validates untrusted input itself and answers with structured issues.
  handle(IPC.apply, async (patch: unknown) => service.apply(patch));
  handle(IPC.reload, () => service.reload());
  handle(IPC.export, async (request: ExportRequest) => {
    if (!request || typeof request.composition_id !== "string" || !["png", "mp4", "webm"].includes(request.format)) throw new Error("Invalid export request");
    return service.exportComposition(request);
  });
  handle(IPC.reveal, async (file: string) => {
    // Only reveal files inside the open project.
    const dir = service.dir;
    if (dir && typeof file === "string" && !path.relative(dir, file).startsWith("..")) shell.showItemInFolder(file);
  });
  handle(IPC.importAssets, async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: "Import media",
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Media and fonts", extensions: IMPORT_EXTENSIONS.map((e) => e.slice(1)) },
        { name: "Video", extensions: VIDEO_EXTENSIONS.map((e) => e.slice(1)) },
        { name: "Audio", extensions: AUDIO_EXTENSIONS.map((e) => e.slice(1)) },
        { name: "Images", extensions: IMAGE_EXTENSIONS.map((e) => e.slice(1)) },
        { name: "Fonts", extensions: FONT_EXTENSIONS.map((e) => e.slice(1)) },
      ],
    });
    return result.canceled ? { imported: [], errors: [] } : service.importFiles(result.filePaths);
  });
  handle(IPC.listAgents, () => agents.list());
  handle(IPC.agentPrompt, async (request: TurnRequest) => agents.prompt(request));
  handle(IPC.agentCancel, async (agent: AgentId) => {
    if (AGENT_IDS.has(agent)) await agents.cancel(agent);
  });
  handle(IPC.agentReset, async (agent: AgentId) => {
    if (AGENT_IDS.has(agent)) agents.reset(agent);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1100,
    minHeight: 680,
    backgroundColor: "#16171b",
    title: "LayerStage",
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  // The editor is a single page: block navigation and new windows.
  mainWindow.webContents.on("will-navigate", (event) => event.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.on("closed", () => {
    mainWindow = undefined;
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.join(import.meta.dirname, "../renderer/index.html"));
}

app.whenReady().then(() => {
  protocol.handle(ASSET_SCHEME, (request) => service.serveAsset(request));
  registerIpc();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  service.close();
  if (process.platform !== "darwin") app.quit();
});

// Release file watchers and export workers on every quit path. If shutdown
// still stalls (seen on Linux under a virtual display), force the exit.
app.on("before-quit", () => {
  agents.close();
  service.close();
  setTimeout(() => app.exit(0), 3000).unref();
});
