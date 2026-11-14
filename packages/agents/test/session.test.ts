import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AgentSession, agentInstructions, listAgents, quoteForCmd, resolveLaunch, spawnSpec, type AgentEvent } from "../src/index.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const tsxCli = path.join(root, "node_modules/tsx/dist/cli.mjs");
const mockAgent = path.resolve(import.meta.dirname, "mock-agent.ts");
const mcpServer = path.join(root, "packages/mcp-server/dist/server.js");

async function tempProject() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-agent-"));
  await cp(path.join(root, "examples/launch-kit"), dir, { recursive: true, filter: (s) => !s.includes(`${path.sep}exports`) });
  return dir;
}

function session(dir: string, events: AgentEvent[]) {
  return new AgentSession({
    launch: { command: process.execPath, args: [tsxCli, mockAgent] },
    cwd: dir,
    mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
    instructions: agentInstructions("Launch kit"),
    onEvent: (e) => events.push(e),
  });
}

describe("starting agents on Windows", () => {
  it("quotes .cmd launchers whose path has spaces, and starts other programs directly", () => {
    expect(spawnSpec("C:\\Program Files\\nodejs\\npx.cmd", ["-y", "@agentclientprotocol/claude-agent-acp@0.107.0"], "win32")).toEqual({
      command: '"C:\\Program Files\\nodejs\\npx.cmd"',
      args: ["-y", "@agentclientprotocol/claude-agent-acp@0.107.0"],
      shell: true,
    });
    expect(spawnSpec("C:\\Program Files\\Claude\\claude.exe", ["--acp"], "win32")).toEqual({ command: "C:\\Program Files\\Claude\\claude.exe", args: ["--acp"], shell: false });
    expect(spawnSpec("/usr/bin/npx", ["-y", "x"], "linux").shell).toBe(false);
    expect(quoteForCmd('say "hi"')).toBe('"say ""hi"""');
    expect(quoteForCmd("")).toBe('""');
  });

  it.runIf(process.platform === "win32")("runs an agent through a .cmd file in a folder with a space in its name", async () => {
    const dir = await tempProject();
    const bin = path.join(await mkdtemp(path.join(os.tmpdir(), "layerstage ")), "Program Files");
    await mkdir(bin, { recursive: true });
    const launcher = path.join(bin, "agent.cmd");
    await writeFile(launcher, `@"${process.execPath}" "${tsxCli}" "${mockAgent}" %*\r\n`);
    const events: AgentEvent[] = [];
    const s = new AgentSession({
      launch: { command: launcher, args: [] },
      cwd: dir,
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      instructions: agentInstructions("Launch kit"),
      onEvent: (e) => events.push(e),
    });
    try {
      expect(await s.prompt("headline: Started from a .cmd")).toBe("end_turn");
      const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
      expect(project.variables.headline.value).toBe("Started from a .cmd");
    } finally {
      s.close();
    }
  }, 60000);
});

describe("agent session over ACP with the LayerStage MCP server", () => {
  it("edits the shared headline through MCP and streams tool calls and a reply", async () => {
    const dir = await tempProject();
    const events: AgentEvent[] = [];
    const s = session(dir, events);
    try {
      const stop = await s.prompt("headline: Made by an agent");
      expect(stop).toBe("end_turn");
      const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
      expect(project.variables.headline.value).toBe("Made by an agent");
      expect(project.revision).toBe(1);

      const tools = events.filter((e): e is Extract<AgentEvent, { type: "tool" }> => e.type === "tool");
      expect(tools.map((t) => [t.id, t.status])).toEqual([
        ["t1", "in_progress"],
        ["t1", "completed"],
        ["t2", "in_progress"],
        ["t2", "completed"],
      ]);
      expect(events.filter((e) => e.type === "message").map((e) => (e as { text: string }).text).join("")).toContain("2 compositions");
      expect(events.some((e) => e.type === "done")).toBe(true);
      expect(events.map((e) => (e.type === "status" ? e.status : null)).filter(Boolean)).toEqual(["connecting", "idle", "working", "idle"]);

      // A second turn reuses the same session and agent process.
      await s.prompt("color: #2255ff");
      const after = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
      expect(after.tokens["brand.primary"].value).toBe("#2255ff");
      expect(after.revision).toBe(2);
    } finally {
      s.close();
    }
  }, 60000);

  it("reports a clear error when the agent program cannot start", async () => {
    const dir = await tempProject();
    const events: AgentEvent[] = [];
    const s = new AgentSession({
      launch: { command: path.join(dir, "no-such-agent"), args: [] },
      cwd: dir,
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      instructions: "",
      onEvent: (e) => events.push(e),
    });
    await expect(s.prompt("hi")).rejects.toThrow();
    expect(events.some((e) => e.type === "error" && e.message.includes("Could not start"))).toBe(true);
    s.close();
  });
});

describe("agent registry", () => {
  it("lists the supported agents with install hints", async () => {
    const agents = await listAgents();
    expect(agents.map((a) => a.id)).toEqual(["claude", "codex", "gemini", "copilot"]);
    for (const a of agents) expect(a.detail.length).toBeGreaterThan(0);
  }, 60000);

  it("honours an explicit launch override", async () => {
    process.env.LAYERSTAGE_AGENT_CLAUDE = `node "/x y/agent.js" --flag`;
    expect(await resolveLaunch("claude")).toEqual({ command: "node", args: ["/x y/agent.js", "--flag"] });
    delete process.env.LAYERSTAGE_AGENT_CLAUDE;
  });
});
