import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk";
import { AgentSession, agentInstructions, classifyPermission, listAgents, mcpServerOf, permissionDecision, quoteForCmd, resolveLaunch, spawnSpec, type AgentEvent, type ExtraMcpServer, type ProgramMode } from "../src/index.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const tsxCli = path.join(root, "node_modules/tsx/dist/cli.mjs");
const mockAgent = path.resolve(import.meta.dirname, "mock-agent.ts");
const mcpServer = path.join(root, "packages/mcp-server/dist/server.js");

async function tempProject() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-agent-"));
  await cp(path.join(root, "examples/launch-kit"), dir, { recursive: true, filter: (s) => !s.includes(`${path.sep}exports`) });
  return dir;
}

function session(dir: string, events: AgentEvent[], more: { extraMcp?: ExtraMcpServer[]; allowAgentMcp?: boolean; env?: NodeJS.ProcessEnv; programs?: () => ProgramMode } = {}) {
  return new AgentSession({
    launch: { command: process.execPath, args: [tsxCli, mockAgent] },
    cwd: dir,
    mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
    instructions: agentInstructions("Launch kit"),
    onEvent: (e) => events.push(e),
    ...more,
  });
}

const replies = (events: AgentEvent[]) => events.filter((e) => e.type === "message").map((e) => (e as { text: string }).text).join("");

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

describe("permissions", () => {
  const req = (title: string, kind?: string, meta?: object): RequestPermissionRequest =>
    ({
      sessionId: "s",
      toolCall: { toolCallId: "t", title, ...(kind ? { kind } : {}), ...(meta ? { _meta: meta } : {}) },
      options: [
        { optionId: "yes", name: "Allow", kind: "allow_once" },
        { optionId: "no", name: "Reject", kind: "reject_once" },
      ],
    }) as RequestPermissionRequest;

  it("finds the MCP server from what Claude Code and Codex send", () => {
    expect(mcpServerOf(req("Generate", "other", { claudeCode: { toolName: "mcp__eleven_labs__text_to_speech" } }))).toBe("eleven_labs");
    expect(mcpServerOf(req("x", "other", { claudeCode: { mcpServer: { name: "higgsfield", source: "user" } } }))).toBe("higgsfield");
    expect(mcpServerOf(req("mcp.higgsfield.generate_video"))).toBe("higgsfield");
    expect(mcpServerOf(req("Bash", "execute"))).toBeUndefined();
  });

  it("allows LayerStage and added servers, the agent's own servers only when turned on, and never shell commands", () => {
    const added = ["layerstage", "voice"];
    expect(permissionDecision(req("layerstage variable_set", "edit"), added)).toBe("yes");
    expect(permissionDecision(req("t", "other", { claudeCode: { toolName: "mcp__voice__speak" } }), added)).toBe("yes");
    expect(permissionDecision(req("t", "other", { claudeCode: { toolName: "mcp__higgsfield__video" } }), added)).toBe("no");
    expect(permissionDecision(req("t", "other", { claudeCode: { toolName: "mcp__higgsfield__video" } }), added, true)).toBe("yes");
    // Shell commands and file edits are refused even when they mention LayerStage.
    expect(permissionDecision(req("layerstage --delete-all", "execute"), added, true)).toBe("no");
    expect(permissionDecision(req("rm -rf ~/Documents/LayerStage", "execute"), added, true)).toBe("no");
    expect(permissionDecision(req("Edit ~/Documents/LayerStage/x/project.json", "edit"), added, true)).toBe("no");
    expect(permissionDecision(req("Fetch https://example.com", "fetch"), added, true)).toBe("no");
  });

  it("with \"Let agents run programs\" on, allows the agent's own tools, but never a direct edit of project.json", () => {
    const added = ["layerstage"];
    expect(classifyPermission(req("npx hyperframes render", "execute"), added)).toBe("program");
    expect(permissionDecision(req("npx hyperframes render", "execute"), added, false, "always")).toBe("yes");
    expect(permissionDecision(req("npx hyperframes render", "execute"), added, false, "never")).toBe("no");
    expect(classifyPermission(req("Edit ~/Documents/LayerStage/x/project.json", "edit"), added)).toBe("protected");
    expect(permissionDecision(req("Edit ~/Documents/LayerStage/x/project.json", "edit"), added, false, "always")).toBe("no");
    expect(permissionDecision(req("Write renders/intro.html", "edit"), added, false, "always")).toBe("yes");
  });

  it("passes added servers to the agent and applies the rules to its requests", async () => {
    const dir = await tempProject();
    const events: AgentEvent[] = [];
    const extraMcp: ExtraMcpServer[] = [
      { name: "voice", command: process.execPath, args: [mcpServer, "--project", dir] },
      { name: "clips", url: "https://mcp.example.com/mcp", headers: { authorization: "Bearer x" } },
    ];
    const s = session(dir, events, { extraMcp });
    try {
      await s.prompt("servers");
      // This agent cannot use web servers, so the http one is left out and the person is told.
      expect(replies(events)).toContain("clips is not available in this chat");
      expect(replies(events)).toContain("layerstage:stdio,voice:stdio");
      events.length = 0;
      await s.prompt("ask: speak|other|mcp__voice__speak");
      expect(replies(events)).toBe("allow");
      events.length = 0;
      await s.prompt("ask: rm -rf /|execute|");
      expect(replies(events)).toMatch(/reject$/);
      // The person is told how to allow programs.
      expect(replies(events)).toContain("Let agents run programs");
    } finally {
      s.close();
    }
  }, 60000);

  it("\"Ask each time\": the chat asks, and the agent gets the person's answer", async () => {
    const dir = await tempProject();
    const events: AgentEvent[] = [];
    const s = session(dir, events, { programs: () => "ask" });
    try {
      const answer = async (option: string | undefined) => {
        const ask = await vi.waitFor(() => {
          const e = events.find((x) => x.type === "permission");
          if (!e) throw new Error("no permission event yet");
          return e as Extract<AgentEvent, { type: "permission" }>;
        }, { timeout: 30000 });
        expect(ask.title).toBe("npx hyperframes render intro.html");
        expect(ask.options.map((o) => o.kind)).toEqual(["allow_once", "reject_once"]);
        s.answerPermission(ask.request_id, option);
      };
      let turn = s.prompt("ask: npx hyperframes render intro.html|execute|");
      await answer("allow");
      await turn;
      expect(replies(events)).toBe("allow");
      events.length = 0;
      turn = s.prompt("ask: npx hyperframes render intro.html|execute|");
      await answer(undefined);
      await turn;
      expect(replies(events)).toBe("reject");
    } finally {
      s.close();
    }
  }, 60000);

  it("gives web MCP servers to agents that support them", async () => {
    const dir = await tempProject();
    const events: AgentEvent[] = [];
    const s = session(dir, events, { extraMcp: [{ name: "clips", url: "https://mcp.example.com/mcp" }], env: { MOCK_AGENT_HTTP: "1" } });
    try {
      await s.prompt("servers");
      expect(replies(events)).toBe("layerstage:stdio,clips:http");
    } finally {
      s.close();
    }
  }, 60000);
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
