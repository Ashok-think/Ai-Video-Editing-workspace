import { createServer, type IncomingMessage, type Server } from "node:http";
import { cp, mkdtemp, readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ApiAgent, agentInstructions, formatSkill, listModels, normalizeBaseUrl, parseSkill, probeMcpServer, skillsInstructions, type AgentEvent } from "../src/index.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const mcpServer = path.join(root, "packages/mcp-server/dist/server.js");

async function tempProject() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-api-"));
  await cp(path.join(root, "examples/launch-kit"), dir, { recursive: true, filter: (s) => !s.includes(`${path.sep}exports`) });
  return dir;
}

const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

interface Seen {
  path: string;
  auth?: string;
  body?: { model: string; messages: { role: string; content: unknown; tool_call_id?: string }[]; tools?: { function: { name: string } }[] };
}

/** A fake OpenAI-compatible server. `/v1` only, a fixed key, and a scripted conversation. */
async function fakeProvider(script: ((seen: Seen) => unknown)[]) {
  const seen: Seen[] = [];
  const read = (req: IncomingMessage) => new Promise<string>((resolve) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => resolve(b));
  });
  const server = createServer(async (req, res) => {
    const body = await read(req);
    const entry: Seen = { path: req.url ?? "", ...(req.headers.authorization ? { auth: req.headers.authorization } : {}), ...(body ? { body: JSON.parse(body) } : {}) };
    seen.push(entry);
    const json = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.headers.authorization !== "Bearer sk-test") return json(401, { error: { message: "Incorrect API key provided" } });
    if (req.url === "/v1/models") return json(200, { object: "list", data: [{ id: "model-b" }, { id: "model-a" }] });
    if (req.url === "/v1/chat/completions") {
      const step = script.shift();
      return step ? json(200, { choices: [{ message: step(entry) }] }) : json(500, { error: "script ended" });
    }
    json(404, { error: { message: "Not found" } });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  servers.push(server);
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

const call = (id: string, name: string, args: unknown) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

describe("OpenAI-compatible providers", () => {
  it("checks the connection, finds /v1 by itself and lists the models", async () => {
    const p = await fakeProvider([]);
    const result = await listModels({ base_url: `${p.base}/`, api_key: "sk-test" });
    expect(result).toEqual({ base_url: `${p.base}/v1`, models: ["model-a", "model-b"] });
    await expect(listModels({ base_url: `${p.base}/v1`, api_key: "wrong" })).rejects.toThrow(/HTTP 401: Incorrect API key provided\. Check the API key/);
  });

  it("refuses unsafe base URLs", () => {
    expect(normalizeBaseUrl(" https://api.openai.com/v1/ ")).toBe("https://api.openai.com/v1");
    expect(normalizeBaseUrl("http://localhost:11434/v1")).toBe("http://localhost:11434/v1");
    expect(() => normalizeBaseUrl("http://api.example.com/v1")).toThrow(/https/);
    expect(() => normalizeBaseUrl("https://user:key@api.example.com")).toThrow(/API key field/);
    expect(() => normalizeBaseUrl("api.openai.com")).toThrow(/full URL/);
  });

  it("edits the project through the LayerStage tools and answers", async () => {
    const dir = await tempProject();
    const p = await fakeProvider([
      () => ({ content: null, tool_calls: [call("c1", "project_summary", {})] }),
      (seen) => {
        // The tool result reached the model.
        expect(JSON.stringify(seen.body!.messages.at(-1))).toContain("revision");
        return { content: null, tool_calls: [call("c2", "variable_set", { name: "headline", value: "Hello from an API model" })] };
      },
      () => ({ content: "Changed the headline in LayerStage. Every layer stays editable." }),
    ]);
    const events: AgentEvent[] = [];
    const agent = new ApiAgent({
      endpoint: { base_url: `${p.base}/v1`, api_key: "sk-test" },
      model: "model-a",
      providerName: "Test provider",
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      instructions: agentInstructions("Launch kit", [], [parseSkill("---\nname: Brand voice\ndescription: Copy rules\n---\nAlways write in a friendly voice.")]),
      onEvent: (e) => events.push(e),
    });
    try {
      expect(await agent.prompt("Change the headline")).toBe("end_turn");
    } finally {
      agent.close();
    }
    const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
    expect(project.variables.headline.value).toBe("Hello from an API model");
    // Recorded as AI, under the model and provider.
    const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l).actor);
    expect(history).toEqual(["mcp:model-a via Test provider"]);
    const first = p.seen.find((s) => s.path === "/v1/chat/completions")!;
    expect(first.auth).toBe("Bearer sk-test");
    expect(first.body!.model).toBe("model-a");
    expect(first.body!.tools!.map((t) => t.function.name)).toContain("storyboard_create");
    const system = String(first.body!.messages[0]!.content);
    expect(system).toContain("Always build editable results");
    expect(system).toContain("Skill: brand-voice");
    expect(events.filter((e) => e.type === "tool").map((e) => (e as { status: string }).status)).toEqual(["in_progress", "completed", "in_progress", "completed"]);
    expect(events.find((e) => e.type === "message")).toEqual({ type: "message", text: "Changed the headline in LayerStage. Every layer stays editable." });
  }, 30000);

  it("offers the tools of added MCP servers under their own names and skips a server that fails", async () => {
    const dir = await tempProject();
    const other = await tempProject();
    const p = await fakeProvider([
      (seen) => {
        const names = seen.body!.tools!.map((t) => t.function.name);
        expect(names).toContain("variable_set");
        expect(names).toContain("voice__variable_set");
        expect(names.every((n) => /^[A-Za-z0-9_-]{1,64}$/.test(n))).toBe(true);
        return { content: null, tool_calls: [call("c1", "voice__variable_set", { name: "headline", value: "From the second server" }), call("c2", "missing_tool", {})] };
      },
      (seen) => {
        expect(JSON.stringify(seen.body!.messages.at(-1))).toContain("There is no tool called");
        return { content: "Done." };
      },
    ]);
    const events: AgentEvent[] = [];
    const agent = new ApiAgent({
      endpoint: { base_url: `${p.base}/v1`, api_key: "sk-test" },
      model: "model-a",
      providerName: "Test",
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      extraMcp: [
        { name: "voice", command: process.execPath, args: [mcpServer, "--project", other] },
        { name: "broken", command: path.join(root, "does-not-exist"), args: [] },
      ],
      instructions: agentInstructions("Launch kit", [], [], ["voice"]),
      onEvent: (e) => events.push(e),
    });
    try {
      expect(await agent.prompt("Use the voice server")).toBe("end_turn");
    } finally {
      agent.close();
    }
    // The call went to the added server (here, another project), not to LayerStage's.
    expect(JSON.parse(await readFile(path.join(other, "project.json"), "utf8")).variables.headline.value).toBe("From the second server");
    expect(JSON.parse(await readFile(path.join(dir, "project.json"), "utf8")).revision).toBe(0);
    const text = events.filter((e) => e.type === "message").map((e) => (e as { text: string }).text).join("");
    expect(text).toContain('Could not connect to the MCP server "broken"');
    expect(events.filter((e) => e.type === "tool").map((e) => (e as { title: string; status: string }).title + ":" + (e as { status: string }).status)).toEqual([
      "voice variable_set:in_progress",
      "voice variable_set:completed",
      "missing_tool:in_progress",
      "missing_tool:failed",
    ]);
  }, 30000);

  it("reports provider errors in the chat and keeps working afterwards", async () => {
    const dir = await tempProject();
    const p = await fakeProvider([() => ({ content: "Second try works." })]);
    const events: AgentEvent[] = [];
    const agent = new ApiAgent({
      endpoint: { base_url: `${p.base}/v1`, api_key: "sk-wrong" },
      model: "model-a",
      providerName: "Test",
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      instructions: agentInstructions("Launch kit"),
      onEvent: (e) => events.push(e),
    });
    try {
      expect(await agent.prompt("hi")).toBe("error");
      expect(events.find((e) => e.type === "error")).toMatchObject({ message: expect.stringMatching(/HTTP 401.*Check the API key/) });
    } finally {
      agent.close();
    }
  }, 30000);
});

describe("skills", () => {
  it("reads SKILL.md files with or without front matter", () => {
    const s = parseSkill('---\nname: "Ad Maker"\ndescription: Short vertical ads\n---\n\n# Ad maker\n\nUse 9:16 and three scenes.\r\n');
    expect(s).toEqual({ name: "ad-maker", description: "Short vertical ads", body: "# Ad maker\n\nUse 9:16 and three scenes." });
    expect(parseSkill("# Captions\n\nAlways add captions at the bottom.")).toMatchObject({ name: "captions", description: "Always add captions at the bottom." });
    expect(() => parseSkill("---\nname: x\n---\n")).toThrow(/no instructions/);
    expect(() => parseSkill("x".repeat(70 * 1024))).toThrow(/64 KB/);
    expect(parseSkill(formatSkill(s))).toEqual(s);
    expect(skillsInstructions([])).toBe("");
    expect(skillsInstructions([s])).toContain("When to use: Short vertical ads");
  });
});

describe("checking added MCP servers", () => {
  it("lists the tools of a working server and explains failures", async () => {
    const dir = await tempProject();
    const ok = await probeMcpServer({ name: "voice", command: process.execPath, args: [mcpServer, "--project", dir] });
    expect(ok.ok).toBe(true);
    expect(ok.tools).toContain("media_import");
    const missing = await probeMcpServer({ name: "x", command: path.join(root, "no-such-program"), args: [] });
    expect(missing).toMatchObject({ ok: false, message: expect.stringMatching(/Could not start the program/) });
    // A web server that wants OAuth sign-in.
    const server = createServer((_req, res) => res.writeHead(401, { "www-authenticate": 'Bearer resource_metadata="http://127.0.0.1/.well-known/oauth-protected-resource"' }).end());
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    const oauth = await probeMcpServer({ name: "web", url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp` }, 15_000);
    expect(oauth.ok).toBe(false);
    expect(oauth.message).toMatch(/sign in|OAuth|401/i);
  }, 30000);
});

describe("models that only talk", () => {
  it("asks once to really make the change, then reports an empty answer clearly", async () => {
    const { needsNudge, readCompletion } = await import("../src/openai.ts");
    expect(needsNudge("turn all texts blue", "I'll look at the project first to find the text layers.")).toBe(true);
    expect(needsNudge("turn all texts blue", "")).toBe(true);
    expect(needsNudge("hi", "Hello! How can I help?")).toBe(false);
    expect(needsNudge("make it blue", "Done: all 3 text layers are now blue.")).toBe(false);
    // Gateways that send content as parts, or the old function_call field.
    expect(readCompletion({ choices: [{ message: { content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] } }] }).content).toBe("ab");
    expect(readCompletion({ choices: [{ message: { content: null, function_call: { name: "project_summary", arguments: "{}" } } }] }).tool_calls?.[0]?.function.name).toBe("project_summary");
  });

  it("nudges a model that only announced the edit, and it then edits", async () => {
    const dir = await tempProject();
    const p = await fakeProvider([
      () => ({ content: "I'll look at the project first to find the headline." }),
      (seen) => {
        expect(String(seen.body!.messages.at(-1)!.content)).toContain("You have not changed the project yet");
        return { content: null, tool_calls: [call("c1", "text_style_set", { all: true, color: "#2255ff" })] };
      },
      () => ({ content: "All text is blue now." }),
    ]);
    const events: AgentEvent[] = [];
    const agent = new ApiAgent({
      endpoint: { base_url: `${p.base}/v1`, api_key: "sk-test" },
      model: "model-a",
      providerName: "Test",
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      instructions: agentInstructions("Launch kit"),
      onEvent: (e) => events.push(e),
    });
    try {
      expect(await agent.prompt("help me to turn texts to blue color")).toBe("end_turn");
    } finally {
      agent.close();
    }
    const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
    expect(project.compositions[0].nodes.find((n: { node_id: string }) => n.node_id === "poster-headline").style.color).toBe("#2255ff");
  }, 30000);

  it("tries again once when the gateway drops the connection", async () => {
    const dir = await tempProject();
    let calls = 0;
    const flaky = (async (url: string | URL, init?: RequestInit) => {
      calls++;
      if (calls === 1) throw new TypeError("terminated");
      return new Response(JSON.stringify({ choices: [{ message: { content: "Hello." } }] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const events: AgentEvent[] = [];
    const agent = new ApiAgent({
      endpoint: { base_url: "https://gateway.example.com/v1" },
      model: "m",
      providerName: "Test",
      mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] },
      instructions: agentInstructions("Launch kit"),
      onEvent: (e) => events.push(e),
      fetchImpl: flaky,
    });
    try {
      expect(await agent.prompt("hi")).toBe("end_turn");
      expect(calls).toBe(2);
      // Twice in a row: a plain explanation, not "terminated".
      calls = -10;
      const always = new ApiAgent({ endpoint: { base_url: "https://gateway.example.com/v1" }, model: "m", providerName: "Test", mcp: { name: "layerstage", command: process.execPath, args: [mcpServer, "--project", dir] }, instructions: "x", onEvent: (e) => events.push(e), fetchImpl: (async () => { throw new TypeError("terminated"); }) as typeof fetch });
      expect(await always.prompt("hi")).toBe("error");
      always.close();
      expect(events.filter((e) => e.type === "error").at(-1)).toMatchObject({ message: expect.stringMatching(/closed the connection before the answer was finished/) });
    } finally {
      agent.close();
    }
  }, 30000);
});
