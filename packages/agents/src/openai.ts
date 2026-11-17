/**
 * An agent that runs on any OpenAI-compatible chat completions API: OpenAI,
 * OpenRouter, Groq, Together, DeepSeek, Mistral, a company gateway, or a local
 * server such as Ollama or LM Studio. The person enters a base URL and key.
 *
 * LayerStage runs the conversation loop itself. The model is offered the
 * LayerStage MCP tools; every tool call goes through the same MCP server and
 * patch engine as Claude Code's, so edits are validated, undoable and recorded
 * as AI-assisted under "<model> via <provider>". MCP servers the person added
 * (voice, video or image generators) are offered too, with their tools named
 * "<server>__<tool>".
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { isHttpServer, type ExtraMcpServer, type McpServerSpec } from "./session.ts";
import type { AgentEvent } from "./types.ts";

export interface ApiEndpoint {
  base_url: string;
  api_key?: string;
}

export class ProviderError extends Error {
  override name = "ProviderError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Trims and checks a base URL. http is allowed only for this computer and the local network (Ollama, LM Studio). */
export function normalizeBaseUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new ProviderError("Enter a full URL, for example https://api.openai.com/v1");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ProviderError("The URL must start with https:// (or http:// for a server on this computer)");
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)$/i.test(url.hostname);
  if (url.protocol === "http:" && !local) throw new ProviderError("Use https:// for servers on the internet, so your API key is not sent unencrypted");
  if (url.username || url.password) throw new ProviderError("Put the API key in the API key field, not in the URL");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

function headers(endpoint: ApiEndpoint): Record<string, string> {
  return { "Content-Type": "application/json", ...(endpoint.api_key ? { Authorization: `Bearer ${endpoint.api_key}` } : {}) };
}

/** A readable error from an API response, without echoing the key. */
async function responseError(res: Response, what: string): Promise<ProviderError> {
  return responseErrorFrom(res.status, await res.text().catch(() => ""), what);
}

function responseErrorFrom(status: number, text: string, what: string): ProviderError {
  let detail = "";
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    detail = typeof parsed.error === "string" ? parsed.error : (parsed.error?.message ?? parsed.message ?? text);
  } catch {
    // Not JSON.
  }
  detail = detail.trim().replace(/[.\s]+$/, "");
  const quota = /quota|daily|credit|billing/i.test(detail);
  const hint =
    status === 401 || status === 403
      ? " Check the API key."
      : status === 404
        ? " Check the base URL (it usually ends in /v1)."
        : status === 429
          ? quota
            ? " This model's allowance is used up for now: choose another model in Settings → Connections, or try again later."
            : " The provider is rate limiting: wait a moment and try again."
          : status === 409
            ? " The provider was still busy with an earlier request: try again."
            : "";
  return new ProviderError(`${what} failed: HTTP ${status}${detail ? `: ${detail.slice(0, 300)}` : ""}.${hint}`, status);
}

/**
 * Checks the connection by listing the provider's models. If the URL has no
 * /v1 and that fails, also tries with /v1, since many providers serve there.
 * Returns the base URL that worked and the model ids, sorted.
 */
export async function listModels(endpoint: ApiEndpoint, fetchImpl: typeof fetch = fetch): Promise<{ base_url: string; models: string[] }> {
  const base = normalizeBaseUrl(endpoint.base_url);
  const candidates = /\/v\d+$/.test(base) ? [base] : [base, `${base}/v1`];
  let last: ProviderError | undefined;
  for (const candidate of candidates) {
    let res: Response;
    try {
      res = await fetchImpl(`${candidate}/models`, { headers: headers(endpoint), signal: AbortSignal.timeout(15000) });
    } catch (error) {
      last = new ProviderError(`Could not reach ${new URL(candidate).host}: ${(error as Error).message}. Check the URL and your internet connection.`);
      continue;
    }
    if (!res.ok) {
      last = await responseError(res, "Listing models");
      if (res.status === 401 || res.status === 403) break;
      continue;
    }
    const body = (await res.json().catch(() => ({}))) as { data?: { id?: unknown }[]; models?: { id?: unknown; name?: unknown }[] };
    const list = body.data ?? body.models ?? [];
    const models = [...new Set(list.map((m) => (typeof m.id === "string" ? m.id : typeof (m as { name?: unknown }).name === "string" ? (m as { name: string }).name : "")).filter(Boolean))].sort();
    if (models.length === 0) last = new ProviderError("The provider answered but listed no models. You can still type a model name.");
    return { base_url: candidate, models };
  }
  throw last ?? new ProviderError("Could not list models");
}

interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

/** Sent once when the model answered an edit request without using a tool. */
const NUDGE = "You have not changed the project yet. Do it now: call the layerstage tools (for example project_summary, then text_style_set, motion_apply, storyboard_create or project_apply_patch). Do not only describe what you would do.";

const EMPTY_ANSWER = "(The model sent back an empty answer and made no changes. Some gateways and models do not support tool calling. Try again, or choose another model in Settings → API keys.)";

/** True when the person asked for a change and the model only talked about it (or said nothing). */
export function needsNudge(request: string, reply: string | null): boolean {
  const text = (reply ?? "").trim();
  if (!text) return true;
  const asksForChange = /\b(make|change|turn|set|add|remove|delete|create|animate|move|resize|put|apply|use|replace|color|colour|font|bigger|smaller|video|poster|caption|edit|fix)\b/i.test(request);
  const onlyIntends = text.length < 600 && /\b(I'll|I will|I'm going to|Let me|First,? I|I am going to|I need to|I'd|I would)\b/i.test(text);
  return asksForChange && onlyIntends;
}

/** Sent when the model stopped part-way: it said there is more to do, or that it could not reach the tools. */
const CONTINUE = "The layerstage tools are still available and working. Continue with the remaining steps now by calling them. When everything is done, call render_preview (or preview_sheet for a video) to check, then answer in one or two sentences.";

/** True when a reply after some tool calls reads as unfinished work rather than a final answer. */
export function looksUnfinished(reply: string | null): boolean {
  const text = (reply ?? "").trim();
  if (!text) return false;
  if (/\b(can(?:'|’)?t|cannot|could not|couldn(?:'|’)?t|unable to|don(?:'|’)?t have)\b[^.]{0,60}\b(access|reach|call|use)\b[^.]{0,40}\b(tools?|editor)\b/i.test(text)) return true;
  if (/\b(were|was) not (yet )?(applied|added|done|made)\b|\bplanned\b[^.]{0,40}\bnot\b/i.test(text)) return true;
  // A short reply that ends by announcing the next step.
  return text.length < 700 && /\b(next|now) I(?:'|’)?ll\b|\bI(?:'|’)?ll now\b|\blet me (now )?(add|apply|check|render|create|build|animate)\b/i.test(text.split(/(?<=[.!?])\s+/).slice(-2).join(" "));
}

/** Waits, or stops early when the turn is cancelled. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });
}

/** Reads an OpenAI chat completion, also in the shapes some gateways use. */
export function readCompletion(body: unknown): { content: string | null; tool_calls?: ToolCall[]; reasoning_content?: string } {
  const b = (body ?? {}) as { choices?: { message?: Record<string, unknown> }[]; error?: { message?: string } | string };
  if (b.error && !b.choices) throw new ProviderError(`The model request failed: ${typeof b.error === "string" ? b.error : (b.error.message ?? "unknown error")}`);
  const message = b.choices?.[0]?.message;
  if (!message) throw new ProviderError("The provider returned no answer");
  const raw = message.content;
  // Some gateways send content as a list of parts.
  const content = typeof raw === "string" ? raw : Array.isArray(raw) ? raw.map((p) => (typeof p === "string" ? p : typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : "")).join("") : null;
  let calls = Array.isArray(message.tool_calls) ? (message.tool_calls as ToolCall[]).filter((c) => c?.function?.name) : [];
  // The older single function_call field.
  const legacy = message.function_call as { name?: string; arguments?: string } | undefined;
  if (!calls.length && legacy?.name) calls = [{ id: `call_${Date.now()}`, type: "function", function: { name: legacy.name, arguments: legacy.arguments ?? "{}" } }];
  calls = calls.map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}`, type: "function", function: { name: c.function.name, arguments: typeof c.function.arguments === "string" ? c.function.arguments : JSON.stringify(c.function.arguments ?? {}) } }));
  // Thinking models (DeepSeek, Kimi, GLM and gateways serving them) return their reasoning separately;
  // several need it sent back while a tool-calling turn continues.
  const reasoning = typeof message.reasoning_content === "string" ? message.reasoning_content : typeof message.reasoning === "string" ? message.reasoning : "";
  return { content: content || null, ...(calls.length ? { tool_calls: calls } : {}), ...(reasoning && calls.length ? { reasoning_content: reasoning } : {}) };
}

/** Plain words for a connection that failed or closed mid-answer. */
function connectionError(error: unknown, host: string): string {
  const m = error instanceof Error ? `${error.message} ${(error as { cause?: { message?: string; code?: string } }).cause?.code ?? ""}` : String(error);
  if (/terminated|other side closed|ECONNRESET|socket|UND_ERR|premature|aborted/i.test(m)) return `${host} closed the connection before the answer was finished (tried twice). Gateways often stop long answers after a time limit. Try again with a shorter request, or use another model.`;
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo|ECONNREFUSED|fetch failed/i.test(m)) return `Could not reach ${host}. Check your internet connection and the base URL.`;
  if (/Unexpected token|JSON/i.test(m)) return `${host} sent an answer that is not valid JSON. Check that the base URL is an OpenAI-compatible API.`;
  return `The request to ${host} failed: ${m.trim()}`;
}

type ChatMessage =
  | { role: "system" | "user"; content: string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[]; reasoning_content?: string }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ApiAgentOptions {
  endpoint: ApiEndpoint;
  model: string;
  /** Shown in history and exports: "<model> via <provider name>". */
  providerName: string;
  /** Send render_preview images back to the model as images. */
  vision?: boolean;
  mcp: McpServerSpec;
  /** More MCP servers the person added in LayerStage. */
  extraMcp?: ExtraMcpServer[];
  instructions: string;
  onEvent(event: AgentEvent): void;
  /** Tool calls per turn before the agent is stopped. */
  maxSteps?: number;
  fetchImpl?: typeof fetch;
  /** Waits between retries of a failed request (tests use short ones). */
  retryDelaysMs?: number[];
}

/** Same shape as AgentSession, so the app treats both kinds of agent alike. */
/** Function name for a tool of an added server: letters, digits, _ and -, at most 64 characters, as OpenAI requires. */
export function prefixedToolName(server: string, tool: string): string {
  const clean = (x: string) => x.replace(/[^A-Za-z0-9_-]+/g, "_");
  return `${clean(server).slice(0, 24)}__${clean(tool)}`.slice(0, 64);
}

type ToolRoute = { client: Client; server: string; tool: string };

export class ApiAgent {
  private client: Client | undefined;
  private clients: Client[] = [];
  private routes = new Map<string, ToolRoute>();
  private tools: { type: "function"; function: { name: string; description?: string; parameters: unknown } }[] = [];
  private messages: ChatMessage[] = [];
  private abort: AbortController | undefined;
  private busy = false;
  private closed = false;

  constructor(private readonly options: ApiAgentOptions) {}

  private emit(event: AgentEvent) {
    this.options.onEvent(event);
  }

  private async connect(server: ExtraMcpServer): Promise<Client> {
    const client = new Client({ name: `${this.options.model} via ${this.options.providerName}`.slice(0, 80), version: "1.0.0" });
    const transport = isHttpServer(server)
      ? new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: server.headers ?? {} } })
      : new StdioClientTransport({ command: server.command, args: server.args, env: { ...(process.env as Record<string, string>), ...(server.env ?? {}) }, stderr: "pipe" });
    await client.connect(transport);
    this.clients.push(client);
    return client;
  }

  private addTools(client: Client, server: string, tools: { name: string; description?: string; inputSchema?: unknown }[], prefixed: boolean) {
    for (const t of tools) {
      const name = prefixed ? prefixedToolName(server, t.name) : t.name;
      if (this.routes.has(name)) continue;
      this.routes.set(name, { client, server, tool: t.name });
      const { $schema: _s, ...parameters } = (t.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>;
      const description = prefixed ? `[${server}] ${t.description ?? ""}` : t.description;
      this.tools.push({ type: "function" as const, function: { name, ...(description ? { description: description.slice(0, 1024) } : {}), parameters } });
    }
  }

  /** Starts the LayerStage MCP server and the added servers for this agent and reads their tools. */
  async start(): Promise<void> {
    if (this.client) return;
    this.emit({ type: "status", status: "connecting", detail: `${this.options.model} via ${this.options.providerName}` });
    const { mcp } = this.options;
    const client = await this.connect(mcp);
    this.client = client;
    this.addTools(client, "layerstage", (await client.listTools()).tools, false);
    // An added server that fails to start must not stop the chat: say so and go on without it.
    for (const extra of this.options.extraMcp ?? []) {
      try {
        const c = await this.connect(extra);
        this.addTools(c, extra.name, (await c.listTools()).tools, true);
      } catch (error) {
        this.emit({ type: "message", text: `(Could not connect to the MCP server "${extra.name}": ${error instanceof Error ? error.message : String(error)}. Continuing without it.)\n\n` });
      }
    }
    // Claude Code and Codex read the server's own instructions (how the tools fit together, how to
    // direct a video); a chat-completions model only sees what is in its system message.
    const server = client.getInstructions?.()?.trim();
    const base = this.options.instructions.replace(/\n+The person's request:\s*$/, "");
    this.messages = [{ role: "system", content: server ? `${base}\n\n# The layerstage MCP server's instructions\n\n${server}` : base }];
    this.emit({ type: "status", status: "idle" });
  }

  /** The conversation as sent: without images or reasoning when this model refused them. */
  private outgoing(): ChatMessage[] {
    return this.messages.flatMap((m): ChatMessage[] => {
      if (m.role === "assistant" && m.reasoning_content && !this.sendReasoning) {
        const { reasoning_content: _r, ...rest } = m;
        return [rest];
      }
      if (m.role === "user" && Array.isArray(m.content) && !this.sendImages) {
        const text = m.content.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("\n");
        return text === "Images returned by the tools:" ? [] : [{ role: "user", content: text }];
      }
      return [m];
    });
  }

  private sendImages = true;
  private sendReasoning = true;

  private async request(signal: AbortSignal): Promise<Response> {
    const { endpoint, model } = this.options;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    return fetchImpl(`${normalizeBaseUrl(endpoint.base_url)}/chat/completions`, {
      method: "POST",
      headers: headers(endpoint),
      body: JSON.stringify({ model, messages: this.outgoing(), tools: this.tools, tool_choice: "auto" }),
      signal,
    });
  }

  /**
   * Asks the model, retrying what usually passes: a dropped connection, a busy
   * gateway (409 duplicate, 429 rate limit, 5xx), with a short back-off. A
   * model that refuses images or returned reasoning gets the request again
   * without them. A spent daily quota is reported at once.
   */
  private async complete(signal: AbortSignal): Promise<{ content: string | null; tool_calls?: ToolCall[]; reasoning_content?: string }> {
    const host = new URL(normalizeBaseUrl(this.options.endpoint.base_url)).host;
    const delays = this.options.retryDelaysMs ?? [1500, 4000, 9000];
    for (let attempt = 0; ; attempt++) {
      const retry = attempt < delays.length;
      let res: Response;
      try {
        res = await this.request(signal);
      } catch (error) {
        if (signal.aborted) throw error;
        if (retry) {
          await sleep(delays[attempt]!, signal);
          continue;
        }
        throw new ProviderError(connectionError(error, host));
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const quota = /quota|daily|insufficient|credit|billing|exceeded your/i.test(text) && res.status !== 409;
        if (res.status === 400 && this.sendImages && /image|vision|multimodal|image_url|content type/i.test(text) && this.messages.some((m) => m.role === "user" && Array.isArray(m.content))) {
          this.sendImages = false;
          continue;
        }
        if (res.status === 400 && this.sendReasoning && /reasoning/i.test(text)) {
          this.sendReasoning = false;
          continue;
        }
        if ([408, 409, 425, 429, 500, 502, 503, 504, 529].includes(res.status) && retry && !quota) {
          const after = Number(res.headers.get("retry-after"));
          await sleep(Number.isFinite(after) && after > 0 ? Math.min(20_000, after * 1000) : delays[attempt]!, signal);
          continue;
        }
        throw responseErrorFrom(res.status, text, "The model request");
      }
      let body: unknown;
      try {
        body = await res.json();
      } catch (error) {
        if (retry && !signal.aborted) continue;
        throw new ProviderError(connectionError(error, host));
      }
      return readCompletion(body);
    }
  }

  /** One turn: the model calls tools until it answers in text. Resolves with the stop reason. */
  async prompt(text: string): Promise<string> {
    if (this.busy) throw new Error("The agent is still working on the previous message");
    this.busy = true;
    const started = Date.now();
    const abort = new AbortController();
    this.abort = abort;
    try {
      await this.start();
      this.emit({ type: "status", status: "working" });
      // Reasoning of earlier turns is not needed again; only the current tool-calling turn keeps it.
      for (const m of this.messages) if (m.role === "assistant") delete m.reasoning_content;
      this.messages.push({ role: "user", content: text });
      const maxSteps = this.options.maxSteps ?? 60;
      let calls = 0;
      let nudged = false;
      let continued = 0;
      for (let step = 0; ; step++) {
        if (abort.signal.aborted) return this.finish("cancelled", started);
        const reply = await this.complete(abort.signal);
        this.messages.push({ role: "assistant", content: reply.content, ...(reply.tool_calls ? { tool_calls: reply.tool_calls } : {}), ...(reply.reasoning_content ? { reasoning_content: reply.reasoning_content } : {}) });
        // Text said between tool calls ends its paragraph, so the next one does not run into it.
        if (reply.content) this.emit({ type: "message", text: reply.tool_calls ? `${reply.content.trimEnd()}\n\n` : reply.content });
        if (!reply.tool_calls) {
          // Many models say what they will do and stop. Ask once to really do it with the tools.
          if (calls === 0 && !nudged && needsNudge(text, reply.content)) {
            nudged = true;
            this.messages.push({ role: "user", content: NUDGE });
            continue;
          }
          // Others stop half-way ("I can't access the tools in this turn", "next I'll add..."). Ask them to go on, twice at most.
          if (calls > 0 && continued < 2 && looksUnfinished(reply.content)) {
            continued++;
            this.messages.push({ role: "user", content: CONTINUE });
            continue;
          }
          if (!reply.content?.trim()) this.emit({ type: "message", text: calls ? "Done." : EMPTY_ANSWER });
          return this.finish("end_turn", started);
        }
        calls += reply.tool_calls.length;
        if (step >= maxSteps) {
          this.emit({ type: "message", text: `\n\n(Stopped after ${maxSteps} tool calls in one turn.)` });
          return this.finish("max_turn_requests", started);
        }
        const images: string[] = [];
        for (const call of reply.tool_calls) {
          if (abort.signal.aborted) return this.finish("cancelled", started);
          const route = this.routes.get(call.function.name);
          const title = route ? `${route.server} ${route.tool}` : call.function.name;
          this.emit({ type: "tool", id: call.id, title, status: "in_progress", kind: "other" });
          let args: Record<string, unknown> = {};
          let output: string;
          let failed = false;
          try {
            args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
          } catch {
            failed = true;
          }
          if (failed) output = JSON.stringify({ ok: false, error: "The tool arguments were not valid JSON. Send a JSON object." });
          else if (!route) {
            failed = true;
            output = JSON.stringify({ ok: false, error: `There is no tool called "${call.function.name}".` });
          } else {
            try {
              const result = (await route.client.callTool({ name: route.tool, arguments: args })) as { content?: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean };
              failed = Boolean(result.isError);
              const parts = result.content ?? [];
              output = parts.filter((p) => p.type === "text").map((p) => p.text).join("\n") || "(no text output)";
              for (const p of parts) if (p.type === "image" && p.data) images.push(`data:${p.mimeType ?? "image/png"};base64,${p.data}`);
              if (images.length && !this.options.vision) output += "\n(An image was returned. This model is set up without image input, so check layout from the summary instead.)";
            } catch (error) {
              // A server that stops or times out fails this call, not the whole conversation.
              failed = true;
              output = JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) });
            }
          }
          this.messages.push({ role: "tool", tool_call_id: call.id, content: output.slice(0, 60000) });
          this.emit({ type: "tool", id: call.id, title, status: failed ? "failed" : "completed", kind: "other" });
        }
        if (this.options.vision && images.length) {
          this.messages.push({ role: "user", content: [{ type: "text", text: "Images returned by the tools:" }, ...images.slice(-3).map((url) => ({ type: "image_url" as const, image_url: { url } }))] });
        }
      }
    } catch (error) {
      if (abort.signal.aborted) return this.finish("cancelled", started);
      this.emit({ type: "error", message: error instanceof Error ? error.message : String(error) });
      this.emit({ type: "status", status: "idle" });
      // Keep the conversation usable: drop a half-finished assistant step.
      while (this.messages.length > 1 && this.messages.at(-1)!.role !== "user" && this.messages.at(-1)!.role !== "system") this.messages.pop();
      return "error";
    } finally {
      this.busy = false;
      this.abort = undefined;
    }
  }

  private finish(reason: string, started: number): string {
    this.emit({ type: "done", stop_reason: reason, elapsed_ms: Date.now() - started });
    this.emit({ type: "status", status: "idle" });
    return reason;
  }

  async cancel(): Promise<void> {
    this.abort?.abort();
  }

  close() {
    this.closed = true;
    this.abort?.abort();
    for (const c of this.clients.splice(0)) void c.close().catch(() => undefined);
    this.client = undefined;
    this.routes.clear();
    this.tools = [];
  }

  get isClosed() {
    return this.closed;
  }
}
