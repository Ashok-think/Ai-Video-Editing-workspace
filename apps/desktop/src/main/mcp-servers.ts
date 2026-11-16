/**
 * MCP servers the person adds in Settings → MCP servers (ElevenLabs,
 * Higgsfield, any other generator). LayerStage does not integrate those
 * services itself: it hands these servers to the agents in its chat, and the
 * agents bring the results in with media_import.
 *
 * Stored in the app's user data folder. Environment variable and header
 * values (usually API keys) are encrypted with the operating system's key
 * store, like API keys, and never sent to the editor window.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { safeStorage } from "electron";
import type { ExtraMcpServer } from "@layerstage/agents";
import { PROGRAM_MODES, type ProgramMode } from "@layerstage/agents/types";
import type { McpServerInfo, McpServerInput, McpServersInfo } from "../shared/api.ts";

interface Stored {
  id: string;
  name: string;
  transport: "stdio" | "http";
  enabled: boolean;
  command?: string;
  args?: string[];
  url?: string;
  /** Name → base64 of the encrypted value. */
  env?: Record<string, string>;
  headers?: Record<string, string>;
}

interface File {
  servers: Stored[];
  allow_agent_mcp: boolean;
  /** "Let agents run programs": never (default), ask each time, always. */
  run_programs: ProgramMode;
}

const MAX_SERVERS = 20;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/;
/** Names LayerStage uses itself. */
const RESERVED = new Set(["layerstage"]);

/** http:// only for this computer and the local network, as for API connections. */
export function checkServerUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Enter the full URL, for example https://mcp.example.com/mcp");
  }
  if (url.username || url.password) throw new Error("Put keys in a header, not in the URL");
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)$/i.test(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) throw new Error("Use https:// (http:// only works for this computer and the local network)");
  return url.toString();
}

export function serverId(name: string, taken: Set<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "server";
  let id = RESERVED.has(base) ? `${base}-2` : base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

export class McpServerStore {
  private readonly file: string;
  /** Values kept only for this session when the OS key store is unavailable (some Linux setups). */
  private readonly sessionValues = new Map<string, string>();

  constructor(userData: string) {
    this.file = path.join(userData, "mcp-servers.json");
  }

  private async read(): Promise<File> {
    try {
      const parsed = JSON.parse(await readFile(this.file, "utf8")) as Partial<File>;
      const servers = Array.isArray(parsed.servers) ? parsed.servers.filter((s) => typeof s?.id === "string" && (s.transport === "stdio" || s.transport === "http")) : [];
      const run_programs = PROGRAM_MODES.includes(parsed.run_programs as ProgramMode) ? (parsed.run_programs as ProgramMode) : "never";
      return { servers, allow_agent_mcp: parsed.allow_agent_mcp !== false, run_programs };
    } catch {
      // Default on: people connect their generators in Claude Code or Codex, and expect the chat to use them.
      return { servers: [], allow_agent_mcp: true, run_programs: "never" };
    }
  }

  private async write(file: File) {
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(file, null, 2), { mode: 0o600 });
  }

  private info(s: Stored): McpServerInfo {
    return {
      id: s.id,
      name: s.name,
      transport: s.transport,
      enabled: s.enabled,
      ...(s.command ? { command: s.command } : {}),
      ...(s.args ? { args: s.args } : {}),
      ...(s.url ? { url: s.url } : {}),
      env_keys: Object.keys(s.env ?? {}),
      header_keys: Object.keys(s.headers ?? {}),
    };
  }

  async list(): Promise<McpServersInfo> {
    const f = await this.read();
    return { servers: f.servers.map((s) => this.info(s)), allow_agent_mcp: f.allow_agent_mcp, run_programs: f.run_programs };
  }

  async setRunPrograms(mode: ProgramMode): Promise<McpServersInfo> {
    if (!PROGRAM_MODES.includes(mode)) throw new Error("Unknown setting");
    const f = await this.read();
    await this.write({ ...f, run_programs: mode });
    return this.list();
  }

  async runPrograms(): Promise<ProgramMode> {
    return (await this.read()).run_programs;
  }

  async setAllowAgentMcp(allow: boolean): Promise<McpServersInfo> {
    const f = await this.read();
    await this.write({ ...f, allow_agent_mcp: allow });
    return this.list();
  }

  private seal(key: string, value: string): string {
    if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(value).toString("base64");
    this.sessionValues.set(key, value);
    return "";
  }

  private open(key: string, sealed: string): string | undefined {
    if (this.sessionValues.has(key)) return this.sessionValues.get(key);
    if (!sealed) return undefined;
    try {
      return safeStorage.decryptString(Buffer.from(sealed, "base64"));
    } catch {
      return undefined;
    }
  }

  /** Merges new values with saved ones: null keeps the saved value, a missing name removes it. */
  private secrets(id: string, kind: "env" | "header", input: Record<string, string | null> | undefined, saved: Record<string, string> | undefined, valid: RegExp): Record<string, string> | undefined {
    if (!input) return undefined;
    const out: Record<string, string> = {};
    for (const [rawName, value] of Object.entries(input).slice(0, 30)) {
      const name = rawName.trim();
      if (!name) continue;
      if (!valid.test(name)) throw new Error(`"${name}" is not a valid ${kind === "env" ? "variable" : "header"} name`);
      if (value === null) {
        if (saved?.[name] !== undefined) out[name] = saved[name]!;
        continue;
      }
      if (String(value).length > 8000) throw new Error(`The value of ${name} is too long`);
      out[name] = this.seal(`${id}/${kind}/${name}`, String(value));
    }
    return Object.keys(out).length ? out : undefined;
  }

  async save(input: McpServerInput): Promise<McpServerInfo> {
    const name = String(input?.name ?? "").trim().slice(0, 40);
    if (!name) throw new Error("Give the server a name");
    if (input.transport !== "stdio" && input.transport !== "http") throw new Error("Choose program or web server");
    const f = await this.read();
    const existing = input.id ? f.servers.find((s) => s.id === input.id) : undefined;
    if (!existing && f.servers.length >= MAX_SERVERS) throw new Error(`At most ${MAX_SERVERS} servers`);
    const id = existing?.id ?? serverId(name, new Set(f.servers.map((s) => s.id)));
    const next: Stored = { id, name, transport: input.transport, enabled: input.enabled ?? existing?.enabled ?? true };
    if (input.transport === "stdio") {
      const command = String(input.command ?? "").trim();
      if (!command || command.length > 500) throw new Error("Enter the command that starts the server, for example uvx or npx");
      const args = (input.args ?? []).map(String).slice(0, 50);
      if (args.some((a) => a.length > 2000)) throw new Error("An argument is too long");
      next.command = command;
      next.args = args;
      const env = this.secrets(id, "env", input.env, existing?.env, ENV_NAME);
      if (env) next.env = env;
    } else {
      next.url = checkServerUrl(String(input.url ?? ""));
      const headers = this.secrets(id, "header", input.headers, existing?.headers, HEADER_NAME);
      if (headers) next.headers = headers;
    }
    await this.write({ ...f, servers: existing ? f.servers.map((s) => (s.id === id ? next : s)) : [...f.servers, next] });
    return this.info(next);
  }

  async remove(id: string) {
    const f = await this.read();
    for (const key of [...this.sessionValues.keys()]) if (key.startsWith(`${id}/`)) this.sessionValues.delete(key);
    await this.write({ ...f, servers: f.servers.filter((s) => s.id !== id) });
  }

  /** One server with its secrets, ready to start. */
  async spec(id: string): Promise<ExtraMcpServer | undefined> {
    const s = (await this.read()).servers.find((x) => x.id === id);
    return s ? this.toSpec(s) : undefined;
  }

  /** The enabled servers with their secrets, for the agents. */
  async enabled(): Promise<ExtraMcpServer[]> {
    return (await this.read()).servers.filter((s) => s.enabled).map((s) => this.toSpec(s));
  }

  async allowAgentMcp(): Promise<boolean> {
    return (await this.read()).allow_agent_mcp;
  }

  private toSpec(s: Stored): ExtraMcpServer {
    const values = (kind: "env" | "header", sealed: Record<string, string> = {}) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(sealed)) {
        const value = this.open(`${s.id}/${kind}/${k}`, v);
        if (value !== undefined) out[k] = value;
      }
      return out;
    };
    return s.transport === "http" ? { name: s.id, url: s.url!, headers: values("header", s.headers) } : { name: s.id, command: s.command!, args: s.args ?? [], env: values("env", s.env) };
  }
}
