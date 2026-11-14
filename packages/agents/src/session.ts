/**
 * One agent conversation over the Agent Client Protocol (ACP v1, stable).
 *
 * The agent process is started in the project folder with LayerStage's MCP
 * server, scoped to that folder, plus any MCP servers the person added in
 * LayerStage (voice, video or image generators). File writes the agent asks
 * the client to perform are refused, and shell commands and file edits are
 * rejected, so every change to the project goes through the validated,
 * revision-checked patch tools, never through raw file edits.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import type { AgentEvent, ToolStatus } from "./types.ts";
import type { LaunchSpec } from "./registry.ts";

export interface McpServerSpec {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** An MCP server reached over Streamable HTTP. */
export interface HttpMcpServerSpec {
  name: string;
  url: string;
  headers?: Record<string, string>;
}

/** An MCP server the person added: started as a program, or reached at a URL. */
export type ExtraMcpServer = McpServerSpec | HttpMcpServerSpec;

export const isHttpServer = (s: ExtraMcpServer): s is HttpMcpServerSpec => "url" in s;

export interface SessionOptions {
  launch: LaunchSpec;
  cwd: string;
  mcp: McpServerSpec;
  /** More MCP servers the person added in LayerStage. Their tools are allowed. */
  extraMcp?: ExtraMcpServer[];
  /**
   * Allow tools of MCP servers the person set up in the agent itself (for
   * example Higgsfield added to Claude Code). Default false.
   */
  allowAgentMcp?: boolean;
  /** Extra instructions placed in front of the first prompt. */
  instructions: string;
  onEvent(event: AgentEvent): void;
  /**
   * Decides a permission request. Default: allow LayerStage MCP tools once,
   * reject everything else (shell commands, other file edits).
   */
  decidePermission?(request: acp.RequestPermissionRequest): Promise<string | undefined>;
  env?: NodeJS.ProcessEnv;
}

/** Quotes one argument for cmd.exe, so paths such as C:\Program Files\nodejs\npx.cmd stay one argument. */
export function quoteForCmd(arg: string): string {
  if (arg === "") return '""';
  if (!/[\s"&|<>^%!()]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

/**
 * How to start a program. Windows can only start .cmd and .bat files (such as
 * npx.cmd) through cmd.exe, and cmd.exe splits an unquoted path at its first
 * space ("'C:\Program' is not recognized"). So on Windows those run through
 * the shell with every part quoted; everything else starts directly.
 */
export function spawnSpec(command: string, args: string[], platform: NodeJS.Platform = process.platform): { command: string; args: string[]; shell: boolean } {
  if (platform === "win32" && /\.(cmd|bat)$/i.test(command)) return { command: quoteForCmd(command), args: args.map(quoteForCmd), shell: true };
  return { command, args, shell: false };
}

const TOOL_STATUS: Record<string, ToolStatus> = { pending: "pending", in_progress: "in_progress", completed: "completed", failed: "failed" };

/**
 * Which MCP server a permission request is for, from what the adapters send:
 * Claude Code puts `mcp__<server>__<tool>` and the server in
 * `_meta.claudeCode`, Codex titles MCP calls `mcp.<server>.<tool>`.
 * Undefined for built-in tools (shell, file edits, web access).
 */
export function mcpServerOf(request: acp.RequestPermissionRequest): string | undefined {
  const meta = (request.toolCall._meta ?? {}) as { claudeCode?: { toolName?: unknown; mcpServer?: { name?: unknown } } };
  if (typeof meta.claudeCode?.mcpServer?.name === "string") return meta.claudeCode.mcpServer.name;
  for (const name of [meta.claudeCode?.toolName, request.toolCall.title]) {
    if (typeof name !== "string") continue;
    const m = /^mcp__([A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*)__\S/.exec(name) ?? /^mcp\.([A-Za-z0-9_-]+)\./.exec(name);
    if (m) return m[1];
  }
  return undefined;
}

/** Tool kinds that are never allowed: they act on the computer, not through MCP. */
const NEVER = new Set(["execute", "delete", "move", "fetch"]);

/**
 * Allows LayerStage's tools and the tools of servers the person added,
 * optionally the agent's own MCP servers, and rejects everything else.
 * Only structured fields and the start of the title are trusted: a shell
 * command or a file path that merely contains "layerstage" (projects live
 * in Documents/LayerStage) is not a LayerStage tool.
 */
export function permissionDecision(request: acp.RequestPermissionRequest, allowedServers: string[] = ["layerstage"], allowAgentMcp = false): string | undefined {
  const allowed = new Set(allowedServers.map((s) => s.toLowerCase()));
  const server = mcpServerOf(request)?.toLowerCase();
  const title = (request.toolCall.title ?? "").trim().toLowerCase();
  const kind = request.toolCall.kind ?? "other";
  const ok = server
    ? allowed.has(server) || allowAgentMcp
    : !NEVER.has(kind) ? [...allowed].some((s) => title.startsWith(`${s} `) || title.startsWith(`${s}:`) || title.startsWith(`${s}.`) || title.startsWith(`${s}/`)) : false;
  const allowOnce = request.options.find((o) => o.kind === "allow_once") ?? request.options.find((o) => o.kind === "allow_always");
  const reject = request.options.find((o) => o.kind === "reject_once") ?? request.options.find((o) => o.kind === "reject_always");
  return (ok ? allowOnce : reject)?.optionId;
}

export class AgentSession {
  private child: ChildProcess | undefined;
  private sessionId: string | undefined;
  private ctx: Parameters<Parameters<ReturnType<typeof acp.client>["connectWith"]>[1]>[0] | undefined;
  private connected: Promise<void> | undefined;
  private closed = false;
  private firstTurn = true;
  private stderr = "";
  private pendingPrompt: ((value: string) => void) | undefined;
  private stopResolvers: ((reason: string) => void)[] = [];
  private session: acp.SessionBuilder | undefined;

  constructor(private readonly options: SessionOptions) {}

  private emit(event: AgentEvent) {
    this.options.onEvent(event);
  }

  /** Starts the agent process, initialises ACP and opens a session. */
  start(): Promise<void> {
    this.connected ??= new Promise<void>((resolveReady, rejectReady) => {
      const { launch, cwd, env } = this.options;
      this.emit({ type: "status", status: "connecting", detail: [launch.command, ...launch.args].join(" ") });
      const spec = spawnSpec(launch.command, launch.args);
      const child = spawn(spec.command, spec.args, {
        cwd,
        env: { ...process.env, ...env },
        stdio: ["pipe", "pipe", "pipe"],
        shell: spec.shell,
        windowsHide: true,
      });
      this.child = child;
      child.stderr!.on("data", (d: Buffer) => {
        this.stderr = (this.stderr + d.toString()).slice(-8000);
      });
      child.on("error", (error) => {
        this.emit({ type: "error", message: `Could not start ${launch.command}: ${error.message}` });
        rejectReady(error);
      });
      child.on("exit", (code) => {
        if (!this.closed) {
          const tail = this.stderr.trim().split("\n").slice(-4).join("\n");
          this.emit({ type: "error", message: `The agent stopped (exit code ${code}).${tail ? `\n${tail}` : ""}` });
          this.emit({ type: "status", status: "error" });
        }
        this.stopResolvers.splice(0).forEach((r) => r("exited"));
      });

      const stream = acp.ndJsonStream(Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>);

      void acp
        .client({ name: "layerstage" })
        .onRequest(acp.methods.client.session.requestPermission, async (c) => {
          const request = c.params;
          const allowedServers = ["layerstage", ...(this.options.extraMcp ?? []).map((m) => m.name)];
          const decided = await (this.options.decidePermission ?? (async (r) => permissionDecision(r, allowedServers, this.options.allowAgentMcp)))(request);
          const name = request.options.find((o) => o.optionId === decided)?.name ?? "rejected";
          this.emit({ type: "tool", id: request.toolCall.toolCallId, title: `${request.toolCall.title ?? "Tool"} (${name})`, status: decided && name.toLowerCase().includes("allow") ? "in_progress" : "failed" });
          return decided ? { outcome: { outcome: "selected", optionId: decided } } : { outcome: { outcome: "cancelled" } };
        })
        .onRequest(acp.methods.client.fs.writeTextFile, async () => {
          throw new Error("LayerStage does not let agents write files directly. Use the layerstage MCP tools (project_apply_patch, variable_set, token_set).");
        })
        .onRequest(acp.methods.client.fs.readTextFile, async () => {
          throw new Error("Read the project with the layerstage MCP tools (project_summary, node_get).");
        })
        .connectWith(stream, async (ctx) => {
          this.ctx = ctx;
          const init = (await ctx.request(acp.methods.agent.initialize, {
            protocolVersion: acp.PROTOCOL_VERSION,
            clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } },
          })) as { agentCapabilities?: { mcpCapabilities?: { http?: boolean } } };
          const canHttp = Boolean(init?.agentCapabilities?.mcpCapabilities?.http);
          const pairs = (o: Record<string, string> = {}) => Object.entries(o).map(([name, value]) => ({ name, value }));
          const mcp = this.options.mcp;
          const extra = this.options.extraMcp ?? [];
          const skipped = extra.filter((m) => isHttpServer(m) && !canHttp).map((m) => m.name);
          if (skipped.length) this.emit({ type: "message", text: `(This agent cannot use web MCP servers, so ${skipped.join(", ")} ${skipped.length > 1 ? "are" : "is"} not available in this chat.)\n\n` });
          const mcpServers: acp.McpServer[] = [{ name: mcp.name, command: mcp.command, args: mcp.args, env: pairs(mcp.env) }];
          for (const m of extra) {
            if (!isHttpServer(m)) mcpServers.push({ name: m.name, command: m.command, args: m.args, env: pairs(m.env) });
            else if (canHttp) mcpServers.push({ type: "http", name: m.name, url: m.url, headers: pairs(m.headers) });
          }
          const builder = ctx.buildSession({ cwd, mcpServers });
          return builder.withSession(async (session) => {
            this.sessionId = session.sessionId;
            this.emit({ type: "status", status: "idle" });
            resolveReady();
            // Serve prompts until the session is closed.
            for (;;) {
              const prompt = await new Promise<string>((resolve) => (this.pendingPrompt = resolve));
              if (this.closed) return;
              const started = Date.now();
              this.emit({ type: "status", status: "working" });
              session.prompt(prompt);
              for (;;) {
                const message = await session.nextUpdate();
                if (message.kind === "stop") {
                  const reason = message.response.stopReason;
                  this.emit({ type: "done", stop_reason: reason, elapsed_ms: Date.now() - started });
                  this.emit({ type: "status", status: "idle" });
                  this.stopResolvers.splice(0).forEach((r) => r(reason));
                  break;
                }
                this.handleUpdate(message.notification);
              }
            }
          });
        })
        .catch((error: unknown) => {
          if (this.closed) return;
          const tail = this.stderr.trim().split("\n").slice(-4).join("\n");
          this.emit({ type: "error", message: `${error instanceof Error ? error.message : String(error)}${tail ? `\n${tail}` : ""}` });
          this.emit({ type: "status", status: "error" });
          rejectReady(error);
        });
    });
    return this.connected;
  }

  private handleUpdate(notification: acp.SessionNotification) {
    const u = notification.update;
    switch (u.sessionUpdate) {
      case "agent_message_chunk":
        if (u.content.type === "text") this.emit({ type: "message", text: u.content.text });
        break;
      case "agent_thought_chunk":
        if (u.content.type === "text") this.emit({ type: "thought", text: u.content.text });
        break;
      case "tool_call":
        this.emit({ type: "tool", id: u.toolCallId, title: u.title, status: TOOL_STATUS[u.status ?? "pending"] ?? "pending", ...(u.kind ? { kind: u.kind } : {}) });
        break;
      case "tool_call_update":
        this.emit({ type: "tool", id: u.toolCallId, title: u.title ?? "", status: TOOL_STATUS[u.status ?? "in_progress"] ?? "in_progress" });
        break;
      case "plan":
        this.emit({ type: "plan", entries: u.entries.map((e) => ({ content: e.content, status: e.status })) });
        break;
      default:
        break;
    }
  }

  /** Sends a prompt. Resolves with the stop reason when the agent finishes the turn. */
  async prompt(text: string): Promise<string> {
    await this.start();
    if (!this.pendingPrompt) throw new Error("The agent is still working on the previous message");
    const full = this.firstTurn ? `${this.options.instructions}\n\n${text}` : text;
    this.firstTurn = false;
    const done = new Promise<string>((resolve) => this.stopResolvers.push(resolve));
    const send = this.pendingPrompt;
    this.pendingPrompt = undefined;
    send(full);
    return done;
  }

  /** Asks the agent to stop the current turn. */
  async cancel(): Promise<void> {
    if (this.ctx && this.sessionId) {
      await this.ctx.notify(acp.methods.agent.session.cancel, { sessionId: this.sessionId }).catch(() => undefined);
    }
  }

  close() {
    this.closed = true;
    this.pendingPrompt?.("");
    this.child?.kill();
  }
}
