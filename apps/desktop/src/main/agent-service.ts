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
  isHttpServer,
  listAgents,
  probeMcpServer,
  resolveLaunch,
  which,
  type AgentEvent,
  type ExtraMcpServer,
  type AgentId,
  type AgentInfo,
  type TurnRequest,
} from "@layerstage/agents";
import { isApiAgent, isCliAgent } from "@layerstage/agents/types";
import mcpServerPath from "../../../../packages/mcp-server/src/server.ts?modulePath";
import type { AgentTestResult, ConnectionInfo, McpLaunch, McpServerCheck } from "../shared/api.ts";
import type { McpServerStore } from "./mcp-servers.ts";
import type { ProviderStore } from "./providers.ts";
import type { SkillStore } from "./skills-store.ts";

type ChatAgent = AgentSession | ApiAgent;

const TEST_TIMEOUT_MS = 90_000;

export class AgentService {
  private sessions = new Map<AgentId, { session: ChatAgent; dir: string }>();

  constructor(
    private readonly project: () => { dir: string; name: string } | undefined,
    private readonly emit: (event: AgentEvent & { agent: AgentId }) => void,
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

  private async create(agent: AgentId, open: { dir: string; name: string }, onEvent: (e: AgentEvent) => void): Promise<ChatAgent> {
    const extraMcp = await this.servers.enabled();
    const programs = await this.servers.runPrograms();
    const instructions = agentInstructions(open.name, [], await this.skills.enabled(), extraMcp.map((m) => m.name), isApiAgent(agent) ? "never" : programs);
    const mcpBase = this.mcpLaunch()!;
    // Agents pass only some environment variables on to MCP servers, so the ones Pro production needs are given explicitly.
    const passOn = Object.fromEntries(["LAYERSTAGE_SCENE_RENDERER", "LAYERSTAGE_FFMPEG", "LAYERSTAGE_IMPORT_DIRS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : [])));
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
    if (!launch) throw new Error(`${AGENTS[agent].name} is not set up on this computer. Open Settings → Connections for the steps.`);
    return new AgentSession({
      launch,
      cwd: open.dir,
      mcp,
      extraMcp: await Promise.all(extraMcp.map(forAgentProgram)),
      allowAgentMcp: await this.servers.allowAgentMcp(),
      programs: () => this.servers.runPrograms(),
      instructions,
      onEvent,
    });
  }

  private async sessionFor(agent: AgentId): Promise<ChatAgent> {
    const open = this.project();
    if (!open) throw new Error("Open a project first");
    const existing = this.sessions.get(agent);
    if (existing && existing.dir === open.dir) return existing.session;
    existing?.session.close();
    const session = await this.create(agent, open, (event) => this.emit({ ...event, agent }));
    this.sessions.set(agent, { session, dir: open.dir });
    return session;
  }

  async prompt(request: TurnRequest): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!(isCliAgent(request.agent) || isApiAgent(request.agent)) || typeof request.prompt !== "string" || !request.prompt.trim()) {
      return { ok: false, error: "Invalid request" };
    }
    try {
      const session = await this.sessionFor(request.agent);
      const mentions = (request.mentions ?? []).filter((m) => typeof m === "string").slice(0, 20);
      const context = typeof request.context === "string" && request.context.trim() ? `\n\n(${request.context.trim().slice(0, 600)})` : "";
      const text = `${mentions.length ? `${request.prompt}\n\n(Pointed at: ${mentions.join(", ")})` : request.prompt}${context}`;
      // Runs in the background; progress arrives as events.
      void session.prompt(text).catch((error: unknown) => this.emit({ type: "error", message: error instanceof Error ? error.message : String(error), agent: request.agent }));
      return { ok: true };
    } catch (error) {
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
  }

  /** Forgets every conversation, for example after skills change. */
  resetAll() {
    for (const { session } of this.sessions.values()) session.close();
    this.sessions.clear();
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
  if (/not recognized as an internal or external command|ENOENT|not found/i.test(message)) return `${message}\nThe program could not be started. Install it (Settings → Connections lists the steps), then press Test again.`;
  if (/auth|login|log in|sign in|unauthorized|401|credential/i.test(message)) return `${message}\nSign in first: open a terminal, run the agent once (for example \`claude\`), finish signing in, then press Test again.`;
  if (/ENOTFOUND|ECONNRESET|ETIMEDOUT|network|registry\.npmjs/i.test(message)) return `${message}\nThe first start downloads the adapter with npx. Check your internet connection or proxy, then press Test again.`;
  return message;
}
