/**
 * Which agents LayerStage can drive, and how each one is started.
 *
 * Every agent runs as the person's own program, signed in with the person's own
 * account. LayerStage never sees a token or API key. Claude Code and Codex
 * speak ACP through their official adapters (Apache-2.0); Gemini CLI and
 * GitHub Copilot CLI speak it natively.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AgentId, AgentInfo } from "./types.ts";

const run = promisify(execFile);

export interface LaunchSpec {
  command: string;
  args: string[];
}

interface Definition {
  name: string;
  install_url: string;
  /** Preferred: a program on PATH. */
  native?: { command: string; args: string[] };
  /** Fallback: an ACP adapter fetched by npx (pinned version). */
  adapter?: { command: string; package: string };
  /** Program that must exist for the adapter to be useful (the agent itself). */
  requires?: string;
}

export const AGENTS: Record<AgentId, Definition> = {
  claude: {
    name: "Claude Code",
    install_url: "https://claude.com/download",
    adapter: { command: "claude-agent-acp", package: "@agentclientprotocol/claude-agent-acp@0.107.0" },
    requires: "claude",
  },
  codex: {
    name: "Codex",
    install_url: "https://developers.openai.com/codex/cli",
    adapter: { command: "codex-acp", package: "@agentclientprotocol/codex-acp@2.6.0" },
    requires: "codex",
  },
  gemini: {
    name: "Gemini CLI",
    install_url: "https://github.com/google-gemini/gemini-cli",
    native: { command: "gemini", args: ["--acp"] },
  },
  copilot: {
    name: "GitHub Copilot CLI",
    install_url: "https://github.com/features/copilot/cli",
    native: { command: "copilot", args: ["--acp"] },
  },
};

const isWindows = process.platform === "win32";

/** Full path of a program on PATH, or undefined. */
export async function which(command: string): Promise<string | undefined> {
  try {
    const { stdout } = await run(isWindows ? "where" : "which", [command], { timeout: 5000 });
    return stdout.split(/\r?\n/).find((l) => l.trim())?.trim();
  } catch {
    return undefined;
  }
}

/** Overrides for tests and unusual setups: LAYERSTAGE_AGENT_<ID>="command arg1 arg2". */
function override(id: AgentId): LaunchSpec | undefined {
  const raw = process.env[`LAYERSTAGE_AGENT_${id.toUpperCase()}`];
  if (!raw) return undefined;
  const [command, ...args] = raw.match(/"[^"]*"|\S+/g)!.map((s) => s.replace(/^"|"$/g, ""));
  return { command: command!, args };
}

export async function resolveLaunch(id: AgentId): Promise<LaunchSpec | undefined> {
  const forced = override(id);
  if (forced) return forced;
  const def = AGENTS[id];
  if (def.native) {
    const path = await which(def.native.command);
    return path ? { command: path, args: def.native.args } : undefined;
  }
  if (def.adapter) {
    if (def.requires && !(await which(def.requires))) return undefined;
    const local = await which(def.adapter.command);
    if (local) return { command: local, args: [] };
    const npx = await which(isWindows ? "npx.cmd" : "npx");
    return npx ? { command: npx, args: ["-y", def.adapter.package] } : undefined;
  }
  return undefined;
}

export async function listAgents(): Promise<AgentInfo[]> {
  return Promise.all(
    (Object.keys(AGENTS) as AgentId[]).map(async (id) => {
      const def = AGENTS[id];
      const spec = await resolveLaunch(id);
      const detail = spec
        ? `${[spec.command.split(/[\\/]/).pop(), ...spec.args].join(" ")}`
        : def.requires
          ? `Install ${def.name} and sign in once in a terminal`
          : `Install ${def.name}`;
      return { id, name: def.name, available: Boolean(spec), detail, install_url: def.install_url };
    }),
  );
}
