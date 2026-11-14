/**
 * Checks an MCP server the person added: connects, lists its tools, closes.
 * Used by the Test button in Settings → MCP servers.
 */
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { isHttpServer, type ExtraMcpServer } from "./session.ts";

export interface McpProbeResult {
  ok: boolean;
  message: string;
  tools: string[];
  ms: number;
}

export async function probeMcpServer(server: ExtraMcpServer, timeoutMs = 60_000): Promise<McpProbeResult> {
  const started = Date.now();
  const done = (ok: boolean, message: string, tools: string[] = []): McpProbeResult => ({ ok, message, tools, ms: Date.now() - started });
  const client = new Client({ name: "layerstage-check", version: "1.0.0" });
  let stderr = "";
  const transport = isHttpServer(server)
    ? new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: server.headers ?? {} } })
    : new StdioClientTransport({ command: server.command, args: server.args, env: { ...(process.env as Record<string, string>), ...(server.env ?? {}) }, stderr: "pipe" });
  if (transport instanceof StdioClientTransport) transport.stderr?.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`No answer within ${Math.round(timeoutMs / 1000)} seconds`)), timeoutMs)));
    await Promise.race([client.connect(transport), timeout]);
    const { tools } = await Promise.race([client.listTools(), timeout]);
    const names = tools.map((t) => t.name);
    return done(true, `Connected. ${names.length} tool${names.length === 1 ? "" : "s"}${names.length ? `: ${names.slice(0, 12).join(", ")}${names.length > 12 ? ", …" : ""}` : ""}.`, names);
  } catch (error) {
    return done(false, explainMcpError(error, isHttpServer(server), stderr));
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => undefined);
  }
}

/** Short advice for the usual reasons a server does not connect. */
export function explainMcpError(error: unknown, http: boolean, stderr = ""): string {
  const status = (error as { status?: unknown; data?: { status?: unknown } } | undefined)?.status ?? (error as { data?: { status?: unknown } } | undefined)?.data?.status;
  const message = `${error instanceof Error ? error.message : String(error)}${typeof status === "number" && !String(error).includes(String(status)) ? ` (HTTP ${status})` : ""}`;
  const tail = stderr.trim().split(/\r?\n/).slice(-3).join("\n");
  if (http && (error instanceof UnauthorizedError || status === 401 || status === 403 || /\b401\b|unauthori[sz]ed|invalid_token|www-authenticate/i.test(message)))
    return "The server wants you to sign in (OAuth). LayerStage cannot sign in to web MCP servers for you. Add this server to Claude Code or Codex instead and sign in there (see the steps above); LayerStage's Claude Code and Codex chats can then use it. Or give it an API key header, if the service offers one.";
  if (http && typeof status === "number") return `The server answered HTTP ${status}. Check the URL (it usually ends in /mcp).`;
  if (/ENOENT|not recognized|not found|spawn/i.test(`${message}\n${stderr}`)) return `Could not start the program: ${message}. Check the command, or install it first.${tail ? `\n${tail}` : ""}`;
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|getaddrinfo/i.test(message)) return `Could not reach the server: ${message}. Check the URL and your internet connection.`;
  return `${message}${tail ? `\n${tail}` : ""}`;
}
