import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { describeAgentServer, parseClaudeMcpServers, parseCodexMcpServers } from "../src/main/agent-mcp-config.ts";
import { applySoundPrefs, loadSoundPrefs, saveSoundPrefs } from "../src/main/sound-prefs.ts";

describe("MCP servers connected in the agents' own settings", () => {
  it("reads ElevenLabs from a Codex config.toml, without keys or env values", () => {
    const toml = [
      'model = "gpt"',
      "[mcp_servers.node_repl]",
      "command = 'C:\\Program Files\\node_repl.exe'",
      "[mcp_servers.node_repl.env]",
      'SECRET = "do-not-read"',
      "[mcp_servers.elevenlabs]",
      'url = "https://api.elevenlabs.io/v1/mcp"',
      'bearer_token_env_var = "ELEVEN_KEY"',
      '[mcp_servers."my server"]',
      'command = "node"',
    ].join("\r\n");
    const servers = parseCodexMcpServers(toml);
    expect(servers.map((s) => s.name)).toEqual(["node_repl", "elevenlabs", "my server"]);
    expect(servers[1]).toEqual({ name: "elevenlabs", agent: "codex", url: "https://api.elevenlabs.io/v1/mcp" });
    expect(JSON.stringify(servers)).not.toMatch(/do-not-read|ELEVEN_KEY/);
    expect(describeAgentServer(servers[1]!)).toBe("elevenlabs https://api.elevenlabs.io/v1/mcp (Codex)");
  });

  it("reads Claude Code's top-level and project servers", () => {
    const json = JSON.stringify({ mcpServers: { ElevenLabs: { command: "uvx", args: ["elevenlabs-mcp"], env: { ELEVENLABS_API_KEY: "secret" } } }, projects: { "C:/x": { mcpServers: { other: { url: "https://x" } } } } });
    const servers = parseClaudeMcpServers(json);
    expect(servers).toEqual([{ name: "ElevenLabs", agent: "claude", command: "uvx" }, { name: "other", agent: "claude", url: "https://x" }]);
    expect(parseClaudeMcpServers("not json")).toEqual([]);
  });
});

describe("sound preferences", () => {
  it("default to never using whoosh, keep only existing folders, and reach the agents' environment", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ls-prefs-"));
    expect(await loadSoundPrefs(dir)).toEqual({ folders: [], avoid: ["whoosh"] });
    await saveSoundPrefs(dir, { folders: [dir, path.join(dir, "gone")], avoid: ["Whoosh", "glitch"] });
    expect(await loadSoundPrefs(dir)).toEqual({ folders: [dir], avoid: ["whoosh", "glitch"] });
    await writeFile(path.join(dir, "sound-prefs.json"), "{broken");
    expect((await loadSoundPrefs(dir)).avoid).toEqual(["whoosh"]);
    const env: NodeJS.ProcessEnv = { LAYERSTAGE_IMPORT_DIRS: "C:\\extra" };
    applySoundPrefs({ folders: [dir], avoid: ["whoosh"] }, env);
    expect(env.LAYERSTAGE_IMPORT_DIRS!.split(path.delimiter)).toEqual(["C:\\extra", dir]);
    expect(env.LAYERSTAGE_AVOID_SOUNDS).toBe("whoosh");
    // Applying again does not pile folders up.
    applySoundPrefs({ folders: [], avoid: [] }, env);
    expect(env.LAYERSTAGE_IMPORT_DIRS).toBe("C:\\extra");
  });
});
