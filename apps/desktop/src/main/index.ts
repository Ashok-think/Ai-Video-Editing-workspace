import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, protocol, shell, type IpcMainInvokeEvent } from "electron";
import type { AgentId, TurnRequest } from "@layerstage/agents/types";
import { AUDIO_EXTENSIONS, FONT_EXTENSIONS, IMAGE_EXTENSIONS, IMPORT_EXTENSIONS, VIDEO_EXTENSIONS } from "@layerstage/engine";
import { ASSET_SCHEME, IPC, type ExportRequest, type NewProjectRequest, type OpenedProject } from "../shared/api.ts";
import { AgentService } from "./agent-service.ts";
import { buildMenu } from "./menu.ts";
import { ProjectService } from "./project-service.ts";
import { RecentProjects } from "./recent.ts";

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

/** The example's working copy in app data (copied from the bundled one on first open). */
const exampleTarget = () => path.join(app.getPath("userData"), "projects", "launch-kit");
let recent: RecentProjects;

/** Opens a project and puts it at the top of the home screen's list. */
async function opened(open: Promise<OpenedProject>): Promise<OpenedProject> {
  const result = await open;
  await recent.touch(result.dir).catch(() => undefined);
  return result;
}

function registerIpc() {
  handle(IPC.openExample, () => opened(service.openExample(exampleSource(), app.getPath("userData"))));
  handle(IPC.openDialog, async () => {
    const result = await dialog.showOpenDialog(mainWindow!, { title: "Open project folder", properties: ["openDirectory"] });
    const dir = result.filePaths[0];
    return result.canceled || !dir ? null : opened(service.open(dir));
  });
  handle(IPC.listRecent, () => recent.list(exampleSource()));
  handle(IPC.openRecent, async (dir: string) => {
    if (typeof dir !== "string") throw new Error("Invalid folder");
    // The renderer may only reopen folders the person opened before, never an arbitrary path.
    if (!(await recent.allowed(dir))) throw new Error("That folder is not in the recent projects list");
    const isExample = path.resolve(dir).toLowerCase() === exampleTarget().toLowerCase();
    return opened(isExample ? service.openExample(exampleSource(), app.getPath("userData")) : service.open(dir));
  });
  // New projects go to Documents/LayerStage (LAYERSTAGE_PROJECTS_DIR overrides it, for tests and portable setups).
  const projectsDir = () => (process.env.LAYERSTAGE_PROJECTS_DIR ? path.resolve(process.env.LAYERSTAGE_PROJECTS_DIR) : path.join(app.getPath("documents"), "LayerStage"));
  handle(IPC.createProject, (request: NewProjectRequest) => opened(service.create(request, exampleSource(), projectsDir())));
  handle(IPC.removeRecent, async (dir: string) => {
    if (typeof dir === "string") await recent.remove(dir);
  });
  handle(IPC.saveThumbnail, async (dataUrl: string) => {
    if (service.dir && typeof dataUrl === "string") await recent.saveThumbnail(service.dir, dataUrl);
  });
  handle(IPC.connectionInfo, () => agents.connections());
  handle(IPC.credits, async (compositionId: string) => {
    if (typeof compositionId !== "string") throw new Error("Invalid composition");
    return service.credits(compositionId);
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
  // Links (install pages for agents) open in the system browser; no new app windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/[^\s]+$/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => {
    mainWindow = undefined;
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.join(import.meta.dirname, "../renderer/index.html"));
}

app.whenReady().then(() => {
  recent = new RecentProjects(app.getPath("userData"), exampleTarget());
  protocol.handle(ASSET_SCHEME, (request) => service.serveAsset(request));
  registerIpc();
  buildMenu(() => mainWindow);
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
