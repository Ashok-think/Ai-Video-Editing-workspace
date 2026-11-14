/**
 * One-click "Use LayerStage from Claude Code / Codex / Claude Desktop".
 *
 * Each agent app gets the LayerStage MCP server in follow mode, so a single
 * setup works for every project: the server always edits the project that is
 * open in LayerStage. The server runs inside LayerStage's own program
 * (ELECTRON_RUN_AS_NODE=1), so nothing else needs installing.
 *
 * - Claude Code: `claude mcp add --scope user ...` (its documented CLI).
 * - Codex: `codex mcp add ...` (its documented CLI).
 * - Claude Desktop: adds an entry to claude_desktop_config.json, after
 *   saving a backup of the file.
 */
import { execFile } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { spawnSpec, which } from "@layerstage/agents";
import type { ExternalApp, ExternalResult, McpLaunch } from "../shared/api.ts";

const run = promisify(execFile);
export const SERVER_NAME = "layerstage";

export function claudeDesktopConfigPath(): string {
  const home = os.homedir();
  if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  if (process.platform === "darwin") return path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  return path.join(home, ".config", "Claude", "claude_desktop_config.json");
}

async function cli(program: string, args: string[]): Promise<{ ok: boolean; output: string }> {
  const found = await which(program);
  if (!found) throw new Error(`${program} was not found. Install it and run \`${program}\` once in a terminal, then try again.`);
  const spec = spawnSpec(found, args);
  try {
    const { stdout, stderr } = await run(spec.command, spec.args, { shell: spec.shell, timeout: 60000, windowsHide: true, maxBuffer: 1 << 20 });
    return { ok: true, output: `${stdout}${stderr}`.trim() };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: `${e.stdout ?? ""}${e.stderr ?? ""}`.trim() || e.message };
  }
}

/** Adds (or replaces) the LayerStage server in an agent app's configuration. */
export async function connectExternal(app: ExternalApp, launch: McpLaunch): Promise<ExternalResult> {
  const env = Object.entries(launch.env);
  if (app === "claude-code") {
    // Replace an older entry first; "not found" is fine.
    await cli("claude", ["mcp", "remove", "--scope", "user", SERVER_NAME]).catch(() => undefined);
    // --env must not come right before the name, so --transport sits between them (see Claude Code's MCP docs).
    const r = await cli("claude", ["mcp", "add", "--scope", "user", ...env.flatMap(([k, v]) => ["--env", `${k}=${v}`]), "--transport", "stdio", SERVER_NAME, "--", launch.command, ...launch.args]);
    return r.ok
      ? { ok: true, message: "Added to Claude Code for all your folders. Start a new `claude` session and type /mcp to see layerstage.", output: r.output }
      : { ok: false, message: "Claude Code could not add the server.", output: r.output };
  }
  if (app === "codex") {
    await cli("codex", ["mcp", "remove", SERVER_NAME]).catch(() => undefined);
    const r = await cli("codex", ["mcp", "add", SERVER_NAME, ...env.flatMap(([k, v]) => ["--env", `${k}=${v}`]), "--", launch.command, ...launch.args]);
    return r.ok ? { ok: true, message: "Added to Codex. Start a new `codex` session and type /mcp to see layerstage.", output: r.output } : { ok: false, message: "Codex could not add the server.", output: r.output };
  }
  // Claude Desktop
  const file = claudeDesktopConfigPath();
  let config: { mcpServers?: Record<string, unknown> } & Record<string, unknown> = {};
  const previous = await readFile(file, "utf8").catch(() => undefined);
  if (previous !== undefined) {
    try {
      config = JSON.parse(previous) as typeof config;
    } catch {
      return { ok: false, message: `${file} is not valid JSON, so LayerStage did not change it. Fix or delete the file, then try again.` };
    }
    await copyFile(file, `${file}.before-layerstage.json`);
  }
  config.mcpServers = { ...(config.mcpServers ?? {}), [SERVER_NAME]: { command: launch.command, args: launch.args, env: launch.env } };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`);
  return {
    ok: true,
    message: `Added to Claude Desktop (${file}${previous !== undefined ? "; the old file is saved next to it as .before-layerstage.json" : ""}). Quit Claude Desktop completely and open it again.`,
  };
}
