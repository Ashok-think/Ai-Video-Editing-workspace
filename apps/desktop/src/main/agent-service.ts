/**
 * Runs the person's own coding agents (Claude Code, Codex, Gemini CLI, Copilot)
 * against the open project over the Agent Client Protocol. Each agent gets the
 * LayerStage MCP server, started from this app's own copy and scoped to the
 * open project folder.
 */
import { AgentSession, agentInstructions, listAgents, resolveLaunch, type AgentEvent, type AgentId, type AgentInfo, type TurnRequest } from "@layerstage/agents";
import mcpServerPath from "../../../../packages/mcp-server/src/server.ts?modulePath";

const AGENT_IDS: AgentId[] = ["claude", "codex", "gemini", "copilot"];

export class AgentService {
  private sessions = new Map<AgentId, { session: AgentSession; dir: string }>();

  constructor(
    private readonly project: () => { dir: string; name: string } | undefined,
    private readonly emit: (event: AgentEvent & { agent: AgentId }) => void,
  ) {}

  list(): Promise<AgentInfo[]> {
    return listAgents();
  }

  private async sessionFor(agent: AgentId): Promise<AgentSession> {
    const open = this.project();
    if (!open) throw new Error("Open a project first");
    const existing = this.sessions.get(agent);
    if (existing && existing.dir === open.dir) return existing.session;
    existing?.session.close();
    const launch = await resolveLaunch(agent);
    if (!launch) throw new Error(`${agent} is not installed on this computer`);
    const session = new AgentSession({
      launch,
      cwd: open.dir,
      // The MCP server runs as plain Node inside this app's own binary.
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServerPath, "--project", open.dir], env: { ELECTRON_RUN_AS_NODE: "1" } },
      instructions: agentInstructions(open.name),
      onEvent: (event) => this.emit({ ...event, agent }),
    });
    this.sessions.set(agent, { session, dir: open.dir });
    return session;
  }

  async prompt(request: TurnRequest): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!AGENT_IDS.includes(request.agent) || typeof request.prompt !== "string" || !request.prompt.trim()) {
      return { ok: false, error: "Invalid request" };
    }
    try {
      const session = await this.sessionFor(request.agent);
      const mentions = (request.mentions ?? []).filter((m) => typeof m === "string").slice(0, 20);
      const text = mentions.length ? `${request.prompt}\n\n(Pointed at: ${mentions.join(", ")})` : request.prompt;
      // Runs in the background; progress arrives as events.
      void session.prompt(text).catch((error: unknown) => this.emit({ type: "error", message: error instanceof Error ? error.message : String(error), agent: request.agent }));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async cancel(agent: AgentId) {
    await this.sessions.get(agent)?.session.cancel();
  }

  reset(agent: AgentId) {
    this.sessions.get(agent)?.session.close();
    this.sessions.delete(agent);
  }

  close() {
    for (const { session } of this.sessions.values()) session.close();
    this.sessions.clear();
  }
}
