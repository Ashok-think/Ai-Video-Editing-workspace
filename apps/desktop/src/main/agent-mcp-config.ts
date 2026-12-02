/**
 * MCP servers the person connected in their coding agents' own settings (Codex CLI's ~/.codex/config.toml and
 * Claude Code's ~/.claude.json), so LayerStage knows, for example, that ElevenLabs is available to Codex even
 * though it is not in LayerStage's own list. Only names, URLs and commands are read; keys, tokens and environment
 * values are never read out or returned.
 */
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface AgentMcpServer {
  name: string;
  /** The agent whose settings name it. */
  agent: "codex" | "claude";
  url?: string;
  command?: string;
}

/** `[mcp_servers.<name>]` sections of a Codex config.toml with their url and command lines (sub-tables such as `.env` are skipped). */
export function parseCodexMcpServers(toml: string): AgentMcpServer[] {
  const servers = new Map<string, AgentMcpServer>();
  let current: AgentMcpServer | undefined;
  for (const raw of toml.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const section = /^\[([^\]]+)\]$/.exec(line);
    if (section) {
      const m = /^mcp_servers\.("([^"]+)"|'([^']+)'|([A-Za-z0-9_-]+))$/.exec(section[1]!.trim());
      const name = m ? (m[2] ?? m[3] ?? m[4])! : undefined;
      current = name ? servers.get(name) ?? { name, agent: "codex" } : undefined;
      if (current) servers.set(current.name, current);
      continue;
    }
    if (!current) continue;
    const kv = /^(url|command)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/.exec(line);
    if (kv) current[kv[1] as "url" | "command"] = (kv[2] ?? kv[3] ?? "").replace(/\\\\/g, "\\");
  }
  return [...servers.values()];
}

/** Server names (and url or command) from Claude Code's ~/.claude.json: the top-level mcpServers and each project's. */
export function parseClaudeMcpServers(json: string): AgentMcpServer[] {
  const out = new Map<string, AgentMcpServer>();
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const add = (servers: unknown) => {
    if (!servers || typeof servers !== "object") return;
    for (const [name, value] of Object.entries(servers as Record<string, unknown>)) {
      const v = (value ?? {}) as { url?: unknown; command?: unknown };
      out.set(name, { name, agent: "claude", ...(typeof v.url === "string" ? { url: v.url } : {}), ...(typeof v.command === "string" ? { command: v.command } : {}) });
    }
  };
  const d = data as { mcpServers?: unknown; projects?: Record<string, { mcpServers?: unknown }> };
  add(d.mcpServers);
  for (const p of Object.values(d.projects ?? {})) add(p?.mcpServers);
  return [...out.values()];
}

/** Every MCP server the person set up in Codex CLI and Claude Code on this computer. Missing files give none. */
export async function agentMcpServers(home = os.homedir()): Promise<AgentMcpServer[]> {
  const codexHome = process.env.CODEX_HOME || path.join(home, ".codex");
  const [codex, claude] = await Promise.all([
    readFile(path.join(codexHome, "config.toml"), "utf8").then(parseCodexMcpServers, () => []),
    readFile(path.join(home, ".claude.json"), "utf8").then(parseClaudeMcpServers, () => []),
  ]);
  return [...codex, ...claude];
}

/** One line per server for capability checks: "elevenlabs https://api.elevenlabs.io/v1/mcp (Codex)". */
export function describeAgentServer(s: AgentMcpServer): string {
  return `${s.name} ${s.url ?? s.command ?? ""} (${s.agent === "codex" ? "Codex" : "Claude Code"})`.replace(/\s+/g, " ").trim();
}
