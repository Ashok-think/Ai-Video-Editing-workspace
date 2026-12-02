/**
 * Runs the person's agents against the open project:
 * - their own coding agents (Claude Code, Codex, Gemini CLI, Copilot) over
 *   the Agent Client Protocol;
 * - any OpenAI-compatible API they added, with LayerStage running the loop.
 * Each agent gets the LayerStage MCP server, started from this app's own copy
 * and scoped to the open project folder, the MCP servers the person added
 * (voice, video or image generators) and the enabled skills.
 */
import os from "node:os";
import path from "node:path";
import {
  AGENTS,
  AgentSession,
  ApiAgent,
  SETUP_STEPS,
  agentInstructions,
  clearProgramCache,
  connectionChecks,
  checkSelection,
  isHttpServer,
  listAgents,
  probeMcpServer,
  resolveLaunch,
  readSelection,
  which,
  type AgentEvent,
  type ExtraMcpServer,
  type AgentId,
  type AgentInfo,
  type ModelCatalog,
  type ModelSelection,
  type TurnRequest,
} from "@layerstage/agents";
import { isApiAgent, isCliAgent } from "@layerstage/agents/types";
import mcpServerPath from "../../../../packages/mcp-server/src/server.ts?modulePath";
import type { AgentTestResult, ConnectionInfo, McpLaunch, McpServerCheck } from "../shared/api.ts";
import type { McpServerStore } from "./mcp-servers.ts";
import type { ProviderStore } from "./providers.ts";
import type { SkillStore } from "./skills-store.ts";

type ChatAgent = AgentSession | ApiAgent;
type ProjectContext = { dir: string; name: string };

const TEST_TIMEOUT_MS = 90_000;

export class AgentService {
  private sessions = new Map<AgentId, { session: ChatAgent; dir: string }>();
  private opening = new Map<AgentId, { dir: string; session: Promise<ChatAgent> }>();
  private catalog?: { expires: number; result: Promise<ModelCatalog> };

  constructor(
    private readonly project: () => ProjectContext | undefined,
    private readonly emit: (event: AgentEvent & { agent: AgentId; project_dir: string }) => void,
    private readonly providers: ProviderStore,
    private readonly skills: SkillStore,
    /** File the app rewrites with the open project's folder, for the follow-mode MCP server. */
    private readonly pointerFile: string,
    private readonly servers: McpServerStore,
  ) {}

  /** Starts an added server (Connect → Test in Settings), lists its tools and stops it. */
  async testServer(id: string): Promise<McpServerCheck> {
    const spec = await this.servers.spec(id);
    if (!spec) return { ok: false, message: "This server was removed.", tools: [], ms: 0 };
    return probeMcpServer(spec);
  }

  async list(): Promise<AgentInfo[]> {
    const cli = await listAgents();
    const apis = (await this.providers.list()).map((p): AgentInfo => ({ id: `api:${p.id}`, name: p.name, available: Boolean(p.model), detail: `${p.model} · ${new URL(p.base_url).host}` }));
    return [...cli, ...apis];
  }

  modelCatalog(agent: AgentId, refresh = false): Promise<ModelCatalog> {
    if (agent !== "codex") return Promise.resolve({ status: "unsupported", message: "Model selection is unavailable for this connection." });
    if (!refresh && this.catalog && this.catalog.expires > Date.now()) return this.catalog.result;
    const result = this.discoverCodexModels();
    const entry = { expires: Number.POSITIVE_INFINITY, result };
    this.catalog = entry;
    void result.then((catalog) => { entry.expires = Date.now() + (catalog.status === "ready" ? 300_000 : 5000); });
    return result;
  }

  private async discoverCodexModels(): Promise<ModelCatalog> {
    let session: AgentSession | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let detail = "";
    try {
      const launch = await resolveLaunch("codex");
      if (!launch) return { status: "disconnected", message: "Codex is disconnected. Set it up in Settings → Connect agents and refresh." };
      session = new AgentSession({
        launch, cwd: os.homedir(), instructions: "",
        onEvent: (event) => { if (event.type === "error") detail = event.message; },
      });
      return await Promise.race([
        session.modelCatalog(),
        new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error("Codex model discovery timed out. Check the connection and refresh.")), TEST_TIMEOUT_MS); }),
      ]);
    } catch (error) {
      const message = (error as Error).message;
      if (/auth required|authenticat|unauthorized|sign in|log in|credential|401/i.test(`${message} ${detail}`)) {
        return { status: "authentication", message: "Sign in with your ChatGPT account in Codex, then refresh models." };
      }
      if (/method not found|unsupported ACP version/i.test(message)) return { status: "unsupported", message: "This Codex adapter does not support session model configuration. Provider default is available." };
      return { status: "error", message: /timed out/i.test(message) ? message : "Could not load the Codex model catalog. Check the connection and refresh. Provider default is available." };
    } finally {
      clearTimeout(timeout);
      await session?.closeDiscovery();
    }
  }

  async validateModel(agent: AgentId, input: unknown): Promise<ModelSelection> {
    const model = readSelection(input);
    if (model.model || model.effort) checkSelection(await this.modelCatalog(agent), model);
    return model;
  }

  /** The open project's MCP server, as LayerStage's own agents start it. */
  mcpLaunch(): McpLaunch | undefined {
    const open = this.project();
    if (!open) return undefined;
    return { command: process.execPath, args: [mcpServerPath, "--project", open.dir], env: { ELECTRON_RUN_AS_NODE: "1" }, project_dir: open.dir };
  }

  /** The MCP server that follows whichever project is open: what Claude Desktop, Claude Code and Codex are set up with. */
  followLaunch(): McpLaunch {
    return { command: process.execPath, args: [mcpServerPath, "--follow", this.pointerFile], env: { ELECTRON_RUN_AS_NODE: "1" }, project_dir: "(the project open in LayerStage)" };
  }

  /** Everything the Connections page shows. */
  async connections(): Promise<ConnectionInfo> {
    // "Check again" after installing something must look again, not reuse cached lookups.
    clearProgramCache();
    const infos = await listAgents();
    const agents = await Promise.all(
      infos.map(async (info) => {
        const id = info.id as Extract<AgentId, keyof typeof AGENTS>;
        return { id, name: info.name, available: info.available, detail: info.detail, install_url: info.install_url ?? AGENTS[id].install_url, setup: SETUP_STEPS[id], checks: await connectionChecks(id) };
      }),
    );
    const home = os.homedir();
    const claude_desktop_config =
      process.platform === "win32"
        ? path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
        : process.platform === "darwin"
          ? path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json")
          : path.join(home, ".config", "Claude", "claude_desktop_config.json");
    const mcp = this.mcpLaunch();
    const platform = process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
    return { agents, ...(mcp ? { mcp } : {}), follow: this.followLaunch(), claude_desktop_config, platform, keys_saved_securely: !this.providers.keysAreTemporary };
  }

  private async create(agent: AgentId, open: ProjectContext, onEvent: (e: AgentEvent) => void): Promise<ChatAgent> {
    const extraMcp = await this.servers.enabled();
    const programs = await this.servers.runPrograms();
    const instructions = agentInstructions(open.name, [], await this.skills.enabled(), extraMcp.map((m) => m.name), isApiAgent(agent) ? "never" : programs);
    const mcpBase = { command: process.execPath, args: [mcpServerPath, "--project", open.dir], env: { ELECTRON_RUN_AS_NODE: "1" } };
    // Agents pass only some environment variables on to MCP servers, so the ones Pro production needs are given explicitly.
    const passOn = Object.fromEntries(["LAYERSTAGE_SCENE_RENDERER", "LAYERSTAGE_FFMPEG", "LAYERSTAGE_IMPORT_DIRS", "LAYERSTAGE_AVOID_SOUNDS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : [])));
    const mcp = { name: "layerstage", ...mcpBase, env: { ...mcpBase.env, ...passOn, LAYERSTAGE_PROGRAMS: isApiAgent(agent) ? "never" : programs } };
    if (isApiAgent(agent)) {
      const provider = await this.providers.get(agent.slice(4));
      if (!provider) throw new Error("This API connection was removed. Choose another agent.");
      return new ApiAgent({
        endpoint: { base_url: provider.base_url, ...(provider.api_key ? { api_key: provider.api_key } : {}) },
        model: provider.model,
        providerName: provider.name,
        vision: provider.vision,
        mcp,
        extraMcp,
        instructions,
        onEvent,
      });
    }
    if (!isCliAgent(agent)) throw new Error("Unknown agent");
    const launch = await resolveLaunch(agent);
    if (!launch) throw new Error(`${AGENTS[agent].name} is not set up on this computer. Open Settings → Connect agents for the steps.`);
    return new AgentSession({
      launch,
      modelSelection: agent === "codex",
      cwd: open.dir,
      mcp,
      extraMcp: await Promise.all(extraMcp.map(forAgentProgram)),
      allowAgentMcp: await this.servers.allowAgentMcp(),
      programs: () => this.servers.runPrograms(),
      instructions,
      onEvent,
    });
  }

  private async sessionFor(agent: AgentId, open: ProjectContext): Promise<ChatAgent> {
    if (this.project()?.dir !== open.dir) throw new Error("The open project changed before the agent could start.");
    const existing = this.sessions.get(agent);
    if (existing && existing.dir === open.dir) return existing.session;
    const opening = this.opening.get(agent);
    if (opening?.dir === open.dir) return opening.session;
    this.reset(agent);
    const session = this.create(agent, open, (event) => {
      this.emit({ ...event, agent, project_dir: open.dir });
    }).then((created) => {
      if (this.opening.get(agent)?.session !== session || this.project()?.dir !== open.dir) {
        created.close();
        throw new Error("The open project changed before the agent could start.");
      }
      this.sessions.set(agent, { session: created, dir: open.dir });
      return created;
    }).finally(() => {
      if (this.opening.get(agent)?.session === session) this.opening.delete(agent);
    });
    this.opening.set(agent, { dir: open.dir, session });
    return session;
  }

  async prompt(request: TurnRequest, projectDir?: string): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!request || typeof request.agent !== "string" || !(isCliAgent(request.agent) || isApiAgent(request.agent)) || typeof request.prompt !== "string" || !request.prompt.trim()) {
      return { ok: false, error: "Invalid request" };
    }
    const open = this.project();
    if (!open || (projectDir && projectDir !== open.dir)) return { ok: false, error: "Open the project before starting the agent." };
    try {
      const model = await this.validateModel(request.agent, request.model);
      const session = await this.sessionFor(request.agent, open);
      const mentions = (request.mentions ?? []).filter((m) => typeof m === "string").slice(0, 20);
      const context = typeof request.context === "string" && request.context.trim() ? `\n\n(${request.context.trim().slice(0, 600)})` : "";
      const text = `${mentions.length ? `${request.prompt}\n\n(Pointed at: ${mentions.join(", ")})` : request.prompt}${context}`;
      // Runs in the background; progress arrives as events.
      const report = (error: unknown) => this.emit({ type: "error", message: error instanceof Error ? error.message : String(error), agent: request.agent, project_dir: open.dir });
      if (session instanceof AgentSession) {
        const { done } = await session.beginPrompt(text, model);
        void done.catch(report);
      } else {
        void session.prompt(text).catch(report);
      }
      return { ok: true };
    } catch (error) {
      const existing = this.sessions.get(request.agent);
      if (existing?.dir === open.dir && existing.session instanceof AgentSession && !existing.session.isReady) this.reset(request.agent);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Really starts the agent and opens a session on the open project, without
   * sending a message, then stops it. This catches what the install checks
   * cannot: a sign-in that expired, a blocked download, a wrong API key.
   */
  async test(agent: AgentId): Promise<AgentTestResult> {
    const started = Date.now();
    const done = (ok: boolean, message: string): AgentTestResult => ({ ok, message, ms: Date.now() - started });
    const open = this.project();
    if (!open) return done(false, "Open a project first: the test connects the agent to it.");
    if (isApiAgent(agent)) {
      const provider = await this.providers.get(agent.slice(4));
      if (!provider) return done(false, "This connection was removed.");
      try {
        const { models } = await this.providers.check({ id: provider.id, base_url: provider.base_url });
        const known = models.length === 0 || models.includes(provider.model);
        return done(true, known ? `Connected to ${new URL(provider.base_url).host}. ${provider.model} is ready.` : `Connected, but the provider does not list "${provider.model}". It may still work; if not, pick a model from the list.`);
      } catch (error) {
        return done(false, (error as Error).message);
      }
    }
    const errors: string[] = [];
    let session: ChatAgent | undefined;
    try {
      session = await this.create(agent, open, (e) => {
        if (e.type === "error") errors.push(e.message);
      });
      if (!(session instanceof AgentSession)) return done(false, "Unknown agent");
      await Promise.race([session.start(), new Promise((_, reject) => setTimeout(() => reject(new Error("No answer within 90 seconds. The first start downloads the adapter; check your internet connection and try again.")), TEST_TIMEOUT_MS))]);
      return done(true, `${AGENTS[agent as keyof typeof AGENTS].name} started and connected to LayerStage's tools. You can chat with it now.`);
    } catch (error) {
      const detail = errors.at(-1) ?? (error as Error).message;
      return done(false, explain(detail));
    } finally {
      session?.close();
    }
  }

  /** The person's answer to "Allow this command?" in the chat. */
  answerPermission(agent: AgentId, requestId: string, optionId: string | undefined) {
    const session = this.sessions.get(agent)?.session;
    if (session instanceof AgentSession) session.answerPermission(requestId, optionId);
  }

  async cancel(agent: AgentId) {
    await this.sessions.get(agent)?.session.cancel();
  }

  reset(agent: AgentId) {
    this.sessions.get(agent)?.session.close();
    this.sessions.delete(agent);
    this.opening.delete(agent);
  }

  /** Forgets every conversation, for example after skills change. */
  resetAll() {
    for (const { session } of this.sessions.values()) session.close();
    this.sessions.clear();
    this.opening.clear();
  }

  close() {
    this.resetAll();
  }
}

/**
 * The agent program starts added servers itself, and on Windows it cannot
 * start npx, uvx and other .cmd launchers directly. Claude Code's own advice
 * is to wrap them as "cmd /c npx ...", so LayerStage does that.
 */
async function forAgentProgram(server: ExtraMcpServer): Promise<ExtraMcpServer> {
  if (process.platform !== "win32" || isHttpServer(server)) return server;
  const full = /[\\/]/.test(server.command) ? server.command : await which(server.command);
  if (!full || !/\.(cmd|bat)$/i.test(full)) return server;
  return { ...server, command: "cmd", args: ["/c", server.command, ...server.args] };
}

/** Turns common start-up failures into what to do about them. */
function explain(message: string): string {
  if (/not recognized as an internal or external command|ENOENT|not found/i.test(message)) return `${message}\nThe program could not be started. Install it (Settings → Connect agents lists the steps), then press Test again.`;
  if (/auth|login|log in|sign in|unauthorized|401|credential/i.test(message)) return `${message}\nSign in first: open a terminal, run the agent once (for example \`claude\`), finish signing in, then press Test again.`;
  if (/ENOTFOUND|ECONNRESET|ETIMEDOUT|network|registry\.npmjs/i.test(message)) return `${message}\nThe first start downloads the adapter with npx. Check your internet connection or proxy, then press Test again.`;
  return message;
}
