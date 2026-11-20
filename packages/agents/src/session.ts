/**
 * One agent conversation over the Agent Client Protocol (ACP v1, stable).
 *
 * The agent process is started in the project folder with LayerStage's MCP
 * server, scoped to that folder, plus any MCP servers the person added in
 * LayerStage (voice, video or image generators). File writes the agent asks
 * the client to perform are refused. The agent's own shell commands and file
 * edits are rejected unless the person turned on "Let agents run programs"
 * (ask each time, or always), and project.json is never edited directly, so
 * every change to the project goes through the validated, revision-checked
 * patch tools, never through raw file edits.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import type { AgentEvent, ModelCatalog, ModelSelection, ProgramMode, ToolStatus, TurnModel } from "./types.ts";
import type { LaunchSpec } from "./registry.ts";
import { choices, configSelect, currentSelection } from "./models.ts";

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
  mcp?: McpServerSpec;
  modelSelection?: boolean;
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
   * and the agent's own tools (shell commands, file edits) as `programs` says.
   */
  decidePermission?(request: acp.RequestPermissionRequest): Promise<string | undefined>;
  /**
   * The person's "Let agents run programs" setting, read at each request so a
   * change applies at once. Default "never". With "ask", a permission event
   * goes to the chat and the request waits for answerPermission().
   */
  programs?(): Promise<ProgramMode> | ProgramMode;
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

/** Tool kinds that act on the computer, not through MCP. */
const NEVER = new Set(["execute", "delete", "move", "fetch"]);

/**
 * What a permission request is:
 * - "allow": a LayerStage tool or a tool of a server the person added;
 * - "reject": an MCP server that is not allowed;
 * - "protected": a file change to the project file itself, which only the
 *   validated patch tools may write, whatever the settings say;
 * - "program": the agent's own tools: a shell command (HyperFrames, FFmpeg,
 *   Remotion...), a file edit, a web fetch. Allowed only by the person's
 *   "Let agents run programs" setting.
 * Only structured fields and the start of the title are trusted: a shell
 * command or a file path that merely contains "layerstage" (projects live
 * in Documents/LayerStage) is not a LayerStage tool.
 */
export function classifyPermission(request: acp.RequestPermissionRequest, allowedServers: string[] = ["layerstage"], allowAgentMcp = false): "allow" | "reject" | "program" | "protected" {
  const allowed = new Set(allowedServers.map((s) => s.toLowerCase()));
  const server = mcpServerOf(request)?.toLowerCase();
  if (server) return allowed.has(server) || allowAgentMcp ? "allow" : "reject";
  const title = (request.toolCall.title ?? "").trim().toLowerCase();
  const kind = request.toolCall.kind ?? "other";
  if (!NEVER.has(kind) && [...allowed].some((s) => title.startsWith(`${s} `) || title.startsWith(`${s}:`) || title.startsWith(`${s}.`) || title.startsWith(`${s}/`))) return "allow";
  if (touchesProjectFile(request)) return "protected";
  return "program";
}

/** True when a file change names project.json (the canonical project) or its lock file. */
function touchesProjectFile(request: acp.RequestPermissionRequest): boolean {
  const kind = request.toolCall.kind ?? "other";
  if (kind === "read" || kind === "search" || kind === "think" || kind === "fetch") return false;
  const paths = [...(request.toolCall.locations ?? []).map((l) => l.path), request.toolCall.title ?? "", JSON.stringify(request.toolCall.rawInput ?? "")];
  return paths.some((p) => /(^|[\\/"'\s])project\.json(\.lock)?($|["'\s])/i.test(p));
}

const optionOf = (request: acp.RequestPermissionRequest, allow: boolean) =>
  (allow ? (request.options.find((o) => o.kind === "allow_once") ?? request.options.find((o) => o.kind === "allow_always")) : (request.options.find((o) => o.kind === "reject_once") ?? request.options.find((o) => o.kind === "reject_always")))?.optionId;

/**
 * Allows LayerStage's tools and the tools of servers the person added,
 * optionally the agent's own MCP servers, and (with `programs: "always"`)
 * the agent's own tools. Rejects everything else.
 */
export function permissionDecision(request: acp.RequestPermissionRequest, allowedServers: string[] = ["layerstage"], allowAgentMcp = false, programs: ProgramMode = "never"): string | undefined {
  const c = classifyPermission(request, allowedServers, allowAgentMcp);
  return optionOf(request, c === "allow" || (c === "program" && programs === "always"));
}

/** What the person sees when asked: the command or the files, if the agent sent them. */
export function permissionDetail(request: acp.RequestPermissionRequest): string | undefined {
  const raw = request.toolCall.rawInput as Record<string, unknown> | undefined;
  const command = raw && typeof raw === "object" ? (raw.command ?? raw.cmd) : undefined;
  const text = Array.isArray(command) ? command.join(" ") : typeof command === "string" ? command : undefined;
  const files = (request.toolCall.locations ?? []).map((l) => l.path);
  const out = [text, ...files].filter(Boolean).join("\n");
  return out ? out.slice(0, 2000) : undefined;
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
  private configOptions: acp.SessionConfigOption[] = [];
  private defaults: ModelSelection = {};
  private configuring = false;
  private canClose = false;
  private cancelled = false;

  private permissions = new Map<string, (optionId: string | undefined) => void>();
  private nextPermission = 1;
  private toldAboutPrograms = false;

  constructor(private readonly options: SessionOptions) {}

  get isReady(): boolean {
    return Boolean(this.sessionId && !this.closed && this.child?.exitCode === null);
  }

  private emit(event: AgentEvent) {
    this.options.onEvent(event);
  }

  /** The default permission policy: see classifyPermission and the "Let agents run programs" setting. */
  private async decide(request: acp.RequestPermissionRequest): Promise<string | undefined> {
    const allowedServers = ["layerstage", ...(this.options.extraMcp ?? []).map((m) => m.name)];
    const kind = classifyPermission(request, allowedServers, this.options.allowAgentMcp);
    if (kind !== "program") {
      if (kind === "protected") this.emit({ type: "message", text: "\n\n(LayerStage refused a direct change to project.json: edits go through LayerStage's tools so they stay valid and can be undone.)\n\n" });
      return optionOf(request, kind === "allow");
    }
    const mode = (await this.options.programs?.()) ?? "never";
    if (mode === "always") return optionOf(request, true);
    if (mode === "never") {
      if (!this.toldAboutPrograms) {
        this.toldAboutPrograms = true;
        this.emit({ type: "message", text: "\n\n(LayerStage did not let the agent run a program or change files on this computer. To allow tools such as HyperFrames, FFmpeg or Remotion, turn on Settings → MCP servers → \"Let agents run programs\".)\n\n" });
      }
      return optionOf(request, false);
    }
    // Ask the person in the chat; the turn waits for the answer.
    const id = `perm-${this.nextPermission++}`;
    const answer = new Promise<string | undefined>((resolve) => this.permissions.set(id, resolve));
    this.emit({
      type: "permission",
      request_id: id,
      title: request.toolCall.title ?? "Run a program",
      ...(permissionDetail(request) ? { detail: permissionDetail(request)! } : {}),
      options: request.options.map((o) => ({ id: o.optionId, name: o.name, kind: o.kind })),
    });
    const chosen = await answer;
    // Only options the agent offered.
    return request.options.some((o) => o.optionId === chosen) ? chosen : optionOf(request, false);
  }

  /** The person's answer to a permission event. Undefined rejects. */
  answerPermission(requestId: string, optionId: string | undefined) {
    const resolve = this.permissions.get(requestId);
    this.permissions.delete(requestId);
    resolve?.(optionId);
  }

  private rejectPendingPermissions() {
    for (const resolve of this.permissions.values()) resolve(undefined);
    this.permissions.clear();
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
          rejectReady(new Error(`The agent stopped before it was ready (exit code ${code}).`));
        }
        this.stopResolvers.splice(0).forEach((r) => r("exited"));
      });

      const stream = acp.ndJsonStream(Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>);

      void acp
        .client({ name: "layerstage" })
        .onRequest(acp.methods.client.session.requestPermission, async (c) => {
          const request = c.params;
          const decided = await (this.options.decidePermission ?? ((r) => this.decide(r)))(request);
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
          }, { cancellationSignal: AbortSignal.timeout(40_000), stopWaitingOnCancel: true }));
          if (init.protocolVersion !== acp.PROTOCOL_VERSION) throw new Error(`The agent negotiated unsupported ACP version ${init.protocolVersion}.`);
          this.canClose = Boolean(init.agentCapabilities?.sessionCapabilities?.close);
          const canHttp = Boolean(init?.agentCapabilities?.mcpCapabilities?.http);
          const pairs = (o: Record<string, string> = {}) => Object.entries(o).map(([name, value]) => ({ name, value }));
          const mcp = this.options.mcp;
          const extra = this.options.extraMcp ?? [];
          const skipped = extra.filter((m) => isHttpServer(m) && !canHttp).map((m) => m.name);
          if (skipped.length) this.emit({ type: "message", text: `(This agent cannot use web MCP servers, so ${skipped.join(", ")} ${skipped.length > 1 ? "are" : "is"} not available in this chat.)\n\n` });
          const mcpServers: acp.McpServer[] = mcp ? [{ name: mcp.name, command: mcp.command, args: mcp.args, env: pairs(mcp.env) }] : [];
          for (const m of extra) {
            if (!isHttpServer(m)) mcpServers.push({ name: m.name, command: m.command, args: m.args, env: pairs(m.env) });
            else if (canHttp) mcpServers.push({ type: "http", name: m.name, url: m.url, headers: pairs(m.headers) });
          }
          const builder = ctx.buildSession({ cwd, mcpServers });
          const session = await builder.start({ cancellationSignal: AbortSignal.timeout(60_000), stopWaitingOnCancel: true });
          try {
            this.sessionId = session.sessionId;
            this.configOptions = session.newSessionResponse.configOptions ?? [];
            this.defaults = currentSelection(this.configOptions);
            this.emit({ type: "status", status: "idle" });
            resolveReady();
            // Serve prompts until the session is closed.
            for (;;) {
              const prompt = await new Promise<string>((resolve) => (this.pendingPrompt = resolve));
              if (this.closed) return;
              const started = Date.now();
              this.emit({ type: "status", status: "working" });
              void session.prompt(prompt);
              try {
                for (;;) {
                  const message = await session.nextUpdate();
                  if (message.kind === "stop") {
                    const reason = message.response.stopReason;
                    this.emit({ type: "done", stop_reason: reason, elapsed_ms: Date.now() - started });
                    this.stopResolvers.splice(0).forEach((r) => r(reason));
                    break;
                  }
                  this.handleUpdate(message.notification);
                }
              } catch (error) {
                if (!this.closed) this.emit({ type: "error", message: (error as Error).message });
                this.stopResolvers.splice(0).forEach((r) => r("error"));
              }
              this.emit({ type: "status", status: "idle" });
            }
          } finally {
            session.dispose();
          }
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

  private async setConfig(option: acp.SessionConfigOption | undefined, value: string) {
    if (option?.type !== "select" || !choices(option).some((entry) => entry.id === value)) {
      throw new Error(`The agent does not offer "${value}" for this session. Refresh models and choose an available setting.`);
    }
    if (option.currentValue === value) return;
    const response = await this.ctx!.request(acp.methods.agent.session.setConfigOption, {
      sessionId: this.sessionId!, configId: option.id, value,
    }, { cancellationSignal: AbortSignal.timeout(10_000), stopWaitingOnCancel: true });
    this.configOptions = response.configOptions;
    const confirmed = this.configOptions.find((entry) => entry.id === option.id);
    if (confirmed?.type !== "select" || confirmed.currentValue !== value) {
      throw new Error(`The agent did not confirm "${value}" for ${option.name}.`);
    }
  }

  /** Discover each model's efforts in a disposable, tool-free ACP session. */
  async modelCatalog(): Promise<ModelCatalog> {
    await this.start();
    const models = choices(configSelect(this.configOptions, "model"));
    if (!models.length) return { status: "unsupported", message: "This Codex adapter does not expose model selection. Provider default is available." };
    const catalog: Extract<ModelCatalog, { status: "ready" }> = { status: "ready", models: [], defaults: this.defaults };
    for (const model of models) {
      await this.setConfig(configSelect(this.configOptions, "model"), model.id);
      catalog.models.push({ ...model, efforts: choices(configSelect(this.configOptions, "thought_level")) });
    }
    return catalog;
  }

  async closeDiscovery() {
    if (this.canClose && this.sessionId && this.ctx) {
      await this.ctx.request(acp.methods.agent.session.close, { sessionId: this.sessionId }, { cancellationSignal: AbortSignal.timeout(2000), stopWaitingOnCancel: true }).catch(() => undefined);
    }
    this.close();
  }

  /** Apply settings and enqueue the prompt as one operation at an idle boundary. */
  async beginPrompt(text: string, selection: ModelSelection = {}): Promise<{ done: Promise<string>; model?: TurnModel }> {
    await this.start();
    if (!this.pendingPrompt || this.configuring || this.closed) throw new Error("The agent is still working on the previous message");
    this.configuring = true;
    this.cancelled = false;
    try {
      let model: TurnModel | undefined;
      if (this.options.modelSelection) {
        const target = selection.model ?? this.defaults.model;
        if (target) await this.setConfig(configSelect(this.configOptions, "model"), target);
        const effort = configSelect(this.configOptions, "thought_level");
        const targetEffort = selection.effort ?? (choices(effort).some((item) => item.id === this.defaults.effort) ? this.defaults.effort : undefined);
        if (targetEffort) await this.setConfig(effort, targetEffort);
        model = { requested: selection, active: currentSelection(this.configOptions), session_id: this.sessionId! };
      }
      if (this.closed || this.cancelled) throw new Error("The agent turn was cancelled");
      const full = this.firstTurn ? `${this.options.instructions}\n\n${text}` : text;
      this.firstTurn = false;
      const done = new Promise<string>((resolve) => this.stopResolvers.push(resolve));
      const send = this.pendingPrompt;
      this.pendingPrompt = undefined;
      if (model) this.emit({ type: "model", model });
      send(full);
      return { done, ...(model ? { model } : {}) };
    } finally {
      this.configuring = false;
    }
  }

  /** Sends a prompt. Resolves with the stop reason when the agent finishes the turn. */
  async prompt(text: string, selection?: ModelSelection): Promise<string> {
    const { done } = await this.beginPrompt(text, selection);
    return done;
  }

  /** Asks the agent to stop the current turn. */
  async cancel(): Promise<void> {
    this.cancelled = true;
    this.rejectPendingPermissions();
    if (this.ctx && this.sessionId) {
      await this.ctx.notify(acp.methods.agent.session.cancel, { sessionId: this.sessionId }).catch(() => undefined);
    }
  }

  close() {
    this.closed = true;
    this.rejectPendingPermissions();
    this.pendingPrompt?.("");
    this.child?.stdin?.end();
    this.child?.kill();
  }
}
