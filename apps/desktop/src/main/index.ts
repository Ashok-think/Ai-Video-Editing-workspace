import { pathToFileURL } from "node:url";
import { retainSoundPack, savedSoundPath, savedSounds } from "./saved-sounds.ts";
import { withSoundPack } from "./sound-pack.ts";
import { addStyleReferences, styleReferencePaths, styleReferences } from "./style-references.ts";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell, type IpcMainInvokeEvent } from "electron";
import { readFileSync } from "node:fs";
import { lstat, writeFile } from "node:fs/promises";
import { isApiAgent, isCliAgent, type AgentId, type ProgramMode, type TurnRequest } from "@layerstage/agents/types";
import { AUDIO_EXTENSIONS, FONT_EXTENSIONS, IMAGE_EXTENSIONS, IMPORT_EXTENSIONS, VIDEO_EXTENSIONS } from "@layerstage/engine";
import { ASSET_SCHEME, IPC, type CreateWithAiRequest, type DirectorAction, type PickKind, type ProStartRequest, type ProCreateRequest, type ExportRequest, type ExternalApp, type McpServerInput, type NewProjectRequest, type OpenedProject, type ProviderCheck, type ProviderInput } from "../shared/api.ts";
import { AgentService } from "./agent-service.ts";
import { connectExternal } from "./connect-external.ts";
import { McpServerStore } from "./mcp-servers.ts";
import { ProviderStore } from "./providers.ts";
import { SkillStore } from "./skills-store.ts";
import { buildMenu } from "./menu.ts";
import { ProjectService } from "./project-service.ts";
import { RecentProjects } from "./recent.ts";
import { CreativeService } from "./creative-service.ts";
import { ProService } from "./pro-service.ts";
import { agentMcpServers, describeAgentServer } from "./agent-mcp-config.ts";
import { applySoundPrefs, loadSoundPrefs, saveSoundPrefs } from "./sound-prefs.ts";
import { runSceneRenderCli, sceneRendererCommand } from "./scene-render.ts";
import os from "node:os";
import { UpdateService, type Updater } from "./update-service.ts";
import { SetupService } from "./setup-service.ts";
import { isSetupId } from "../shared/setup.ts";

// `LayerStage --render-scene <request.json>` renders one creative scene and quits (see scene-render.ts).
const renderSceneArg = process.argv.indexOf("--render-scene");
const renderMode = renderSceneArg >= 0 && Boolean(process.argv[renderSceneArg + 1]);
if (renderMode) {
  // Its own throwaway profile, so it never touches the editor's data or locks.
  app.setPath("userData", path.join(os.tmpdir(), `layerstage-render-${process.pid}`));
  app.commandLine.appendSwitch("force-device-scale-factor", "1");
  app.disableHardwareAcceleration();
}
// Lets tests and portable setups keep app data in a chosen folder.
else if (process.env.LAYERSTAGE_USER_DATA) app.setPath("userData", path.resolve(process.env.LAYERSTAGE_USER_DATA));
// Agents and MCP servers started from here can render creative scenes with this app.
if (!renderMode) process.env.LAYERSTAGE_SCENE_RENDERER = JSON.stringify(sceneRendererCommand());
// One editor per profile: a second launch (Start menu twice, the installer's "run" step) focuses the first
// window instead of opening another editor on the same data, cache and project watchers.
const primary = renderMode || app.requestSingleInstanceLock();
if (!primary) app.quit();
else if (!renderMode) {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

protocol.registerSchemesAsPrivileged([
  { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let mainWindow: BrowserWindow | undefined;

const service = new ProjectService(
  (project) => mainWindow?.webContents.send(IPC.externalChange, project),
  (progress) => mainWindow?.webContents.send(IPC.exportProgress, progress),
);

const creative = new CreativeService((progress) => mainWindow?.webContents.send(IPC.directorProgress, progress));

const providers = new ProviderStore(app.getPath("userData"));
const skills = new SkillStore(app.getPath("userData"));
const mcpServers = new McpServerStore(app.getPath("userData"));
/** Which project is open, for MCP servers started by Claude Desktop, Claude Code or Codex in follow mode. */
const pointerFile = path.join(app.getPath("userData"), "current-project.json");

const agents = new AgentService(
  () => (service.dir && service.projectName ? { dir: service.dir, name: service.projectName } : undefined),
  (event) => {
    if (event.project_dir === service.dir) mainWindow?.webContents.send(IPC.agentEvent, event);
    void pro.onAgentEvent(event).catch((error: unknown) => console.error("Pro job update failed", error));
  },
  providers,
  skills,
  pointerFile,
  mcpServers,
);
const pro = new ProService(
  (dir, agent, text, model) => service.dir === dir
    ? agents.prompt({ agent, prompt: text, model }, dir)
    : Promise.resolve({ ok: false, error: "Reopen the production project before continuing." }),
  (dir) => mainWindow?.webContents.send(IPC.proChanged, dir),
  () => mcpServers.runPrograms(),
  (agent, model) => agents.validateModel(agent, model),
  () => serverLines(),
  async () => (await loadSoundPrefs(app.getPath("userData"))).folders,
);

/** One line per MCP server the agents in LayerStage can use, for capability checks (ElevenLabs, for example). */
async function serverLines(): Promise<string[]> {
  return [
    ...(await mcpServers.enabled().catch(() => [])).map((s) => `${s.name} ${"url" in s && s.url ? s.url : ""} ${"command" in s && s.command ? s.command : ""} ${"args" in s && Array.isArray(s.args) ? s.args.join(" ") : ""}`),
    // Servers connected in the agents' own settings (ElevenLabs in Codex, for example) count too.
    // Only when the person lets the agents in LayerStage use the servers they added to them (Settings → MCP servers).
    ...((await mcpServers.allowAgentMcp().catch(() => true)) ? (await agentMcpServers().catch(() => [])).map(describeAgentServer) : []),
  ];
}
/**
 * LayerStage's version. Installed builds know it. Started from out/main (development,
 * tests), Electron finds no package.json there and reports its own version instead.
 */
function appVersion(): string {
  if (app.isPackaged) return app.getVersion();
  try {
    return (JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../package.json"), "utf8")) as { version: string }).version;
  } catch {
    return app.getVersion();
  }
}

const updates = new UpdateService({
  current: appVersion(),
  // Only installed builds update. Tests and development runs never check.
  enabled: app.isPackaged && process.env.LAYERSTAGE_NO_UPDATES !== "1",
  offMessage: app.isPackaged ? "Updates are turned off on this computer (LAYERSTAGE_NO_UPDATES=1)." : "Updates are off in development builds.",
  userData: app.getPath("userData"),
  send: (state) => mainWindow?.webContents.send(IPC.updateChanged, state),
  load: async () => {
    const { default: electronUpdater } = await import("electron-updater");
    return electronUpdater.autoUpdater as unknown as Updater;
  },
});

/** Settings → Setup Center: checks what LayerStage can use and installs a program only when the person presses Install. */
const setup = new SetupService(app.getPath("userData"), (progress) => mainWindow?.webContents.send(IPC.setupProgress, progress), undefined, process.platform, {
  agents: async () => (await agents.connections()).agents,
  voiceServers: () => serverLines(),
  sounds: {
    load: () => loadSoundPrefs(app.getPath("userData")),
    save: async (prefs) => {
      await saveSoundPrefs(app.getPath("userData"), prefs);
      applySoundPrefs(prefs);
    },
    pick: async () => {
      const picked = await dialog.showOpenDialog(mainWindow!, { title: "Choose a folder of your own sound effects or music", properties: ["openDirectory"] });
      return picked.canceled ? undefined : picked.filePaths[0];
    },
  },
});

const validAgent = (agent: unknown): agent is AgentId => typeof agent === "string" && (isCliAgent(agent) || isApiAgent(agent));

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
  await writeFile(pointerFile, JSON.stringify({ dir: result.dir, name: result.project.name })).catch(() => undefined);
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
  const styleRoot = () => path.join(app.getPath("userData"), "style-references");
  handle(IPC.styleReferences, async (pick?: boolean) => {
    if (pick !== true) return styleReferences(styleRoot());
    const selected = await dialog.showOpenDialog(mainWindow!, {
      title: "Import visual style references",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Images and video", extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS].map((ext) => ext.slice(1)) }],
    });
    return selected.canceled ? styleReferences(styleRoot()) : addStyleReferences(styleRoot(), selected.filePaths);
  });
  handle(IPC.pickCreativeMedia, async (kind: PickKind) => {
    if (!["footage", "music", "reference"].includes(kind)) throw new Error("Invalid media kind");
    const exts = creative.extensions(kind).map((e) => e.slice(1));
    const title = kind === "music" ? "Choose music or a voice-over" : kind === "reference" ? "Choose a reference video (MP4 or MOV)" : "Choose footage and pictures";
    const result = await dialog.showOpenDialog(mainWindow!, { title, properties: kind === "footage" ? ["openFile", "multiSelections"] : ["openFile"], filters: [{ name: title, extensions: exts }] });
    return result.canceled ? [] : creative.remember(result.filePaths, kind);
  });
  handle(IPC.dropCreativeMedia, (files: unknown) => {
    if (!Array.isArray(files) || files.length > 200 || files.some((file) => typeof file !== "string")) throw new Error("Invalid dropped media.");
    return creative.remember([...new Set<string>(files)], "footage");
  });
  handle(IPC.createWithAi, async (request: CreateWithAiRequest) => {
    const outcome = await creative.create(
      request,
      (name, aspect) => service.scaffold({ kind: "video", format: aspect, name }, exampleSource(), projectsDir()),
      (dir) => recent.touch(dir),
    );
    // The project opens whatever happened, so the person sees the saved work and the Production panel.
    const open = await opened(service.open(outcome.dir));
    return { ...open, ok: outcome.ok, ...(outcome.composition_id ? { composition_id: outcome.composition_id } : {}), ...(outcome.error ? { error: outcome.error } : {}) };
  });
  handle(IPC.sceneInfo, async (nodeId: string) => (typeof nodeId === "string" ? service.sceneInfo(nodeId) : null));
  handle(IPC.sceneFrame, async (nodeId: string, values: Record<string, string | number | boolean>, seconds: number, resolution: 540 | 720) => service.sceneFrame(nodeId, values, seconds, resolution));
  handle(IPC.sceneRerender, async (nodeId: string, values: Record<string, string | number | boolean>) => {
    if (typeof nodeId !== "string" || !values || typeof values !== "object") throw new Error("Invalid scene change");
    return service.sceneRerender(nodeId, values);
  });
  handle(IPC.creativeState, async () => (service.dir ? creative.state(service.dir) : null));
  handle(IPC.proStart, async (request: ProStartRequest) => {
    if (!service.dir) return { ok: false as const, error: "Open a project first" };
    if (!request || !validAgent(request.agent)) return { ok: false as const, error: "Choose Codex, Claude Code or another connected agent for Pro production" };
    return pro.start(service.dir, request);
  });
  handle(IPC.proCreate, async (request: ProCreateRequest) => {
    if (!request || typeof request !== "object" || !["9:16", "16:9", "4:5", "1:1"].includes(request.aspect)) throw new Error("Invalid Create with AI request");
    const seconds = Number(request.duration_seconds);
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 600) throw new Error("The length must be 1 to 600 seconds");
    if (request.agent) {
      if (!validAgent(request.agent)) throw new Error("Choose a connected agent.");
      await agents.validateModel(request.agent, request.model);
    }
    const name = typeof request.name === "string" && request.name.trim() ? request.name.trim().slice(0, 80) : "AI production";
    const footage = creative.pathsOf(Array.isArray(request.footage) ? request.footage.slice(0, 200) : []);
    const music = request.music ? creative.pathsOf([request.music]) : [];
    const reference = request.reference ? creative.pathsOf([request.reference]) : [];
    const styleFiles = await styleReferencePaths(styleRoot(), request.style_reference_ids);
    const dir = await service.scaffold({ kind: request.kind === "image" ? "image" : "video", format: request.aspect, name, seconds }, exampleSource(), projectsDir());
    await recent.touch(dir);
    const open = await opened(service.open(dir));
    const media = await service.importFiles([...footage, ...music]);
    const refs = reference.length ? await service.importFiles(reference) : { imported: [] as string[], errors: [] as string[] };
    const saved = styleFiles.length ? await service.importFiles(styleFiles) : { imported: [] as string[], errors: [] as string[] };
    const now = await service.reload();
    return { ...open, project: now, composition_id: now.compositions[0]!.composition_id, assets: media.imported, reference_assets: [...new Set([...refs.imported, ...saved.imported])], errors: [...media.errors, ...refs.errors, ...saved.errors] };
  });
  handle(IPC.proState, async () => (service.dir ? pro.state(service.dir) : null));
  handle(IPC.proDraftFrame, (id: string, seconds: number, resolution: 540 | 720) => service.proDraftFrame(id, seconds, resolution));
  handle(IPC.captionWords, (compositionId: string, nodeId?: string, language?: string) => service.captionWords(String(compositionId), typeof nodeId === "string" ? nodeId : undefined, typeof language === "string" ? language.slice(0, 12) : undefined));
  handle(IPC.proResume, async () => service.dir ? pro.resume(service.dir) : { ok: false, error: "Open a project first." });
  handle(IPC.proApprove, async (direction: unknown, decision?: unknown) => service.dir ? pro.approve(service.dir, direction, decision) : { ok: false, error: "Open a project first." });
  handle(IPC.proCancel, async () => {
    if (!service.dir) return;
    const state = await pro.state(service.dir);
    if (state?.job?.status === "running") await agents.cancel(state.job.agent as AgentId).catch(() => undefined);
    await pro.cancel(service.dir);
  });
  handle(IPC.exportCancel, async () => service.exportCancel());
  handle(IPC.directorAction, async (action: DirectorAction, arg?: unknown) => {
    if (!service.dir) throw new Error("Open a project first");
    if (!["pause", "cancel", "resume", "approve", "rebuild", "reference"].includes(action)) throw new Error("Unknown action");
    await creative.action(service.dir, action, arg);
  });
  handle(IPC.removeRecent, async (dir: string) => {
    if (typeof dir === "string") await recent.remove(dir);
  });
  const listed = async (dir: unknown): Promise<string> => {
    if (typeof dir !== "string" || !(await recent.allowed(dir))) throw new Error("That folder is not in the projects list");
    return dir;
  };
  handle(IPC.renameProject, async (dir: string, name: string) => service.rename(await listed(dir), String(name ?? "")));
  handle(IPC.duplicateProject, async (dir: string) => {
    const source = await listed(dir);
    // A copy of the example goes with the person's other projects, not into app data.
    const copy = await service.duplicate(source, recent.isExample(source) ? projectsDir() : path.dirname(path.resolve(source)));
    await recent.touch(copy);
    await recent.copyThumbnail(source, copy);
    return copy;
  });
  handle(IPC.deleteProject, async (dir: string) => {
    const target = await listed(dir);
    if (recent.isExample(target)) throw new Error("The example cannot be deleted. Remove it from the list instead.");
    service.release(target);
    // The Recycle Bin or Trash, never a permanent delete: the person can restore it.
    await shell.trashItem(path.resolve(target));
    await recent.remove(target);
  });
  handle(IPC.saveThumbnail, async (dataUrl: string) => {
    if (service.dir && typeof dataUrl === "string") await recent.saveThumbnail(service.dir, dataUrl);
  });
  handle(IPC.connectionInfo, () => agents.connections());
  // Frame comments: the review store validates the mark and resolves it against the open project.
  handle(IPC.addComment, async (request: unknown) => service.addComment(request));
  handle(IPC.listComments, () => service.listComments());
  handle(IPC.reviewDecision, (id: string, action: "preview" | "accept" | "reject") => service.reviewDecision(id, action));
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
  const soundsRoot = () => path.join(app.getPath("userData"), "saved-sounds");
  handle(IPC.savedSounds, () => savedSounds(soundsRoot()));
  handle(IPC.addSavedSound, async (id: string) => {
    const file = await savedSoundPath(soundsRoot(), id);
    return file ? service.importFiles([file]) : { imported:[], errors:["That sound is unavailable."] };
  });
  handle(IPC.importSoundPack, async (kind: "folder" | "zip") => {
    if (kind !== "folder" && kind !== "zip") throw new Error("Choose a folder or ZIP");
    const result = await dialog.showOpenDialog({title:"Import local sound pack",properties:[kind === "folder" ? "openDirectory" : "openFile"],...(kind === "zip" ? {filters:[{name:"Sound pack ZIP",extensions:["zip"]}]} : {})});
    if (result.canceled || !result.filePaths[0]) return { imported:[],errors:[] };
    return withSoundPack(result.filePaths[0], kind, async (files) => {
      if (!files.length) return { imported:[], errors:["No supported audio files found."] };
      await retainSoundPack(soundsRoot(), files);
      return service.importFiles(files);
    });
  });
  handle(IPC.importAssets, async (paths?: string[]) => {
    if (paths !== undefined) {
      if (!Array.isArray(paths) || paths.length > 200 || paths.some((file) => typeof file !== "string")) throw new Error("Invalid dropped files");
      const valid: string[] = [];
      const errors: string[] = [];
      for (const file of new Set(paths)) {
        if (!path.isAbsolute(file) || file.includes("\0") || /^\\\\[.?]\\/.test(file)) {
          errors.push("Dropped media must be a regular file with an absolute path.");
          continue;
        }
        const info = await lstat(file).catch(() => undefined);
        if (!info?.isFile()) { errors.push(path.basename(file) + ": choose a readable regular file."); continue; }
        valid.push(file);
      }
      const result = await service.importFiles(valid);
      return { ...result, errors: [...errors, ...result.errors] };
    }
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
  handle(IPC.testAgent, async (agent: AgentId) => {
    if (!validAgent(agent)) throw new Error("Unknown agent");
    return agents.test(agent);
  });
  handle(IPC.listProviders, () => providers.list());
  handle(IPC.checkProvider, (check: ProviderCheck) => providers.check(check ?? { base_url: "" }));
  handle(IPC.saveProvider, async (input: ProviderInput) => {
    const saved = await providers.save(input);
    agents.reset(`api:${saved.id}`);
    return saved;
  });
  handle(IPC.removeProvider, async (id: string) => {
    if (typeof id !== "string") return;
    agents.reset(`api:${id}`);
    await providers.remove(id);
  });
  handle(IPC.listSkills, () => skills.list());
  handle(IPC.addSkill, async (text?: string) => {
    let body = text;
    let fileName: string | undefined;
    if (typeof body !== "string") {
      const picked = await dialog.showOpenDialog(mainWindow!, { title: "Add a skill (SKILL.md)", properties: ["openFile"], filters: [{ name: "Skill", extensions: ["md", "markdown", "txt"] }] });
      const file = picked.filePaths[0];
      if (picked.canceled || !file) return null;
      const { readFile, stat } = await import("node:fs/promises");
      if ((await stat(file)).size > 64 * 1024) throw new Error("A skill can be at most 64 KB");
      body = await readFile(file, "utf8");
      // A file called SKILL.md is named after its folder, as in Claude Code.
      fileName = /^skill\.md$/i.test(path.basename(file)) ? path.basename(path.dirname(file)) : path.basename(file);
    }
    const added = await skills.add(body, fileName);
    agents.resetAll(); // the next message starts fresh conversations that include the skill
    return added;
  });
  handle(IPC.removeSkill, async (name: string) => {
    await skills.remove(String(name));
    agents.resetAll();
  });
  handle(IPC.setSkillEnabled, async (name: string, enabled: boolean) => {
    await skills.setEnabled(String(name), Boolean(enabled));
    agents.resetAll();
  });
  handle(IPC.installSkill, (name: string) => skills.installInClaudeCode(String(name)));
  handle(IPC.connectExternal, async (appName: ExternalApp) => {
    if (!["claude-code", "codex", "claude-desktop"].includes(appName)) throw new Error("Unknown app");
    return connectExternal(appName, agents.followLaunch());
  });
  // Changing servers starts fresh conversations, so agents see the new list.
  handle(IPC.addLibraryFont, async (fontId: string) => {
    if (typeof fontId !== "string" || fontId.length > 100) throw new Error("Invalid font");
    return service.addLibraryFont(fontId);
  });
  handle(IPC.addLibrarySound, async (soundId: string) => {
    if (typeof soundId !== "string" || soundId.length > 100) throw new Error("Invalid sound");
    return service.addLibrarySound(soundId);
  });
  handle(IPC.listMcpServers, () => mcpServers.list());
  handle(IPC.saveMcpServer, async (input: McpServerInput) => {
    const saved = await mcpServers.save(input);
    agents.resetAll();
    return saved;
  });
  handle(IPC.removeMcpServer, async (id: string) => {
    await mcpServers.remove(String(id));
    agents.resetAll();
  });
  handle(IPC.testMcpServer, (id: string) => agents.testServer(String(id)));
  handle(IPC.setAllowAgentMcp, async (allow: boolean) => {
    const info = await mcpServers.setAllowAgentMcp(Boolean(allow));
    agents.resetAll();
    return info;
  });
  handle(IPC.setRunPrograms, async (mode: ProgramMode) => {
    const info = await mcpServers.setRunPrograms(mode);
    // The agent's instructions say what it may do, so the next message starts a fresh session.
    agents.resetAll();
    return info;
  });
  handle(IPC.agentPermission, async (agent: AgentId, requestId: string, optionId?: string) => {
    if (validAgent(agent) && typeof requestId === "string") agents.answerPermission(agent, requestId, typeof optionId === "string" ? optionId : undefined);
  });
  handle(IPC.updateState, async () => updates.get());
  handle(IPC.updateCheck, () => updates.check());
  handle(IPC.updateInstall, () => updates.install());
  handle(IPC.updateSetAuto, (auto: boolean) => updates.setAuto(Boolean(auto)));
  handle(IPC.setupCheck, async (id: unknown) => {
    if (!isSetupId(id)) throw new Error("Unknown item");
    return setup.check(id);
  });
  handle(IPC.setupInstall, async (id: unknown) => {
    if (!isSetupId(id)) throw new Error("Unknown item");
    // Running agent sessions keep going; new ones start with the new FFmpeg path in their environment.
    return setup.install(id);
  });
  handle(IPC.agentPrompt, async (request: TurnRequest) => request && pro.usesAgent(request.agent)
    ? { ok: false, error: "This agent is working on a Studio production. Send the message when it finishes." }
    : agents.prompt(request));
  handle(IPC.agentModels, async (agent: AgentId, refresh?: boolean) => {
    if (!validAgent(agent)) return { status: "disconnected", message: "Choose a connected agent." };
    return agents.modelCatalog(agent, refresh === true);
  });
  handle(IPC.agentCancel, async (agent: AgentId) => {
    if (validAgent(agent)) await agents.cancel(agent);
  });
  handle(IPC.agentReset, async (agent: AgentId) => {
    if (!validAgent(agent)) return;
    if (service.dir && pro.usesAgent(agent)) await pro.cancel(service.dir);
    agents.reset(agent);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    // Small laptops (1024 px screens) must fit: the side panels shrink to the window.
    minWidth: 900,
    minHeight: 560,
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
    service.close();
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.join(import.meta.dirname, "../renderer/index.html"));
}

if (renderMode) void app.whenReady().then(() => runSceneRenderCli(process.argv[renderSceneArg + 1]!));
else if (primary) app.whenReady().then(async () => {
  // The person's sound folders and never-use sounds reach the agents' MCP server through the environment.
  applySoundPrefs(await loadSoundPrefs(app.getPath("userData")));
  // The FFmpeg installed from Settings → Setup Center, when PATH does not have it yet.
  await setup.restore();
  recent = new RecentProjects(app.getPath("userData"), exampleTarget());
  protocol.handle(ASSET_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== "saved-sound") return service.serveAsset(request);
    try {
      const file = await savedSoundPath(path.join(app.getPath("userData"), "saved-sounds"), url.pathname.slice(1));
      if (!file) return new Response(null, { status: 404 });
      const response = await net.fetch(pathToFileURL(file).href, { method:request.method, headers:request.headers });
      const headers = new Headers(response.headers);
      headers.set("Access-Control-Allow-Origin", "*");
      headers.set("Cache-Control", "max-age=31536000, immutable");
      return new Response(response.body, { status:response.status, headers });
    } catch { return new Response(null, { status:404 }); }
  });
  registerIpc();
  buildMenu(() => mainWindow);
  createWindow();
  void updates.start();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (renderMode) return;
  service.close();
  if (process.platform !== "darwin") app.quit();
});

// Release file watchers and export workers on every quit path. If shutdown
// still stalls (seen on Linux under a virtual display), force the exit.
app.on("before-quit", () => {
  agents.close();
  service.close();
  updates.stop();
  setTimeout(() => app.exit(0), 3000).unref();
});
