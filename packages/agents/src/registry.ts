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
import type { CliAgentId as AgentId, AgentInfo } from "./types.ts";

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

const found = new Map<string, { at: number; path: Promise<string | undefined> }>();
const LOOKUP_TTL_MS = 15_000;

/**
 * Full path of a program on PATH, or undefined. Results are kept for a few
 * seconds, because `where` on Windows takes up to a second per lookup and the
 * Connections page asks about the same programs several times.
 */
export function which(command: string): Promise<string | undefined> {
  const hit = found.get(command);
  if (hit && Date.now() - hit.at < LOOKUP_TTL_MS) return hit.path;
  const path = run(isWindows ? "where" : "which", [command], { timeout: 8000, windowsHide: true }).then(
    ({ stdout }) => stdout.split(/\r?\n/).find((l) => l.trim())?.trim(),
    () => undefined,
  );
  found.set(command, { at: Date.now(), path });
  return path;
}

/** Forgets cached program lookups, for "Check again" after installing something. */
export function clearProgramCache() {
  found.clear();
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

/** Steps to get each agent working in LayerStage, in order, in plain words. */
export const SETUP_STEPS: Record<AgentId, string[]> = {
  claude: [
    "Install Claude Code from claude.com/download.",
    "Open a terminal, run `claude` once and sign in with your Claude account.",
    "Install Node.js 22 or newer from nodejs.org. LayerStage starts Claude Code through its ACP adapter with npx.",
    "Restart LayerStage, open a project and choose Claude Code at the top of the chat panel.",
  ],
  codex: [
    "Install Codex: `npm install -g @openai/codex` (needs Node.js 22 or newer from nodejs.org).",
    "Run `codex` once in a terminal and sign in with your ChatGPT account.",
    "Restart LayerStage and choose Codex in the chat panel.",
  ],
  gemini: [
    "Install Gemini CLI: `npm install -g @google/gemini-cli` (needs Node.js from nodejs.org).",
    "Run `gemini` once in a terminal and sign in with your Google account.",
    "Restart LayerStage and choose Gemini CLI in the chat panel.",
  ],
  copilot: [
    "Install GitHub Copilot CLI: `npm install -g @github/copilot` (needs Node.js from nodejs.org and a Copilot plan).",
    "Run `copilot` once in a terminal and sign in with GitHub.",
    "Restart LayerStage and choose GitHub Copilot CLI in the chat panel.",
  ],
};

export interface ConnectionCheckResult {
  label: string;
  ok: boolean;
  fix?: string;
}

/** What LayerStage needs to find on this computer to run an agent, and whether it does. */
export async function connectionChecks(id: AgentId): Promise<ConnectionCheckResult[]> {
  const def = AGENTS[id];
  const forced = override(id);
  if (forced) return [{ label: `Using LAYERSTAGE_AGENT_${id.toUpperCase()}: ${forced.command}`, ok: true }];
  const checks: ConnectionCheckResult[] = [];
  if (def.native) {
    const found = await which(def.native.command);
    checks.push({ label: `${def.name} program (${def.native.command})`, ok: Boolean(found), ...(found ? {} : { fix: `Install ${def.name}, then restart LayerStage` }) });
  }
  if (def.adapter) {
    if (def.requires) {
      const found = await which(def.requires);
      checks.push({ label: `${def.name} program (${def.requires})`, ok: Boolean(found), ...(found ? {} : { fix: `Install ${def.name} and run \`${def.requires}\` once to sign in` }) });
    }
    const adapter = (await which(def.adapter.command)) ?? (await which(isWindows ? "npx.cmd" : "npx"));
    checks.push({ label: "Node.js (npx) to start the ACP adapter", ok: Boolean(adapter), ...(adapter ? {} : { fix: "Install Node.js 22 or newer from nodejs.org, then restart LayerStage" }) });
  }
  return checks;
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
