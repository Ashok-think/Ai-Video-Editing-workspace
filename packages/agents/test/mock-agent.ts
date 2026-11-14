/**
 * A scripted ACP agent for tests. It behaves like a real coding agent from the
 * client's point of view: it starts the MCP servers it is given in session/new,
 * reports tool calls, edits the project through the LayerStage MCP tools, and
 * streams a reply. Prompt syntax: "headline: <text>" or "color: #rrggbb".
 */
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const sessions = new Map<string, { mcp: Client }>();

async function update(cx: acp.AgentContext, sessionId: string, u: acp.SessionNotification["update"]) {
  await cx.notify(acp.methods.client.session.update, { sessionId, update: u });
}

const stream = acp.ndJsonStream(Writable.toWeb(process.stdout) as WritableStream<Uint8Array>, Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>);

acp
  .agent({ name: "mock-agent" })
  .onRequest("initialize", async () => ({ protocolVersion: acp.PROTOCOL_VERSION, agentCapabilities: { loadSession: false } }))
  .onRequest("session/new", async (ctx) => {
    const server = ctx.params.mcpServers.find((s) => "command" in s && s.name === "layerstage");
    if (!server || !("command" in server)) throw acp.RequestError.invalidParams({}, "layerstage MCP server missing");
    const mcp = new Client({ name: "mock-agent", version: "0" });
    await mcp.connect(
      new StdioClientTransport({
        command: server.command,
        args: server.args,
        env: { ...(process.env as Record<string, string>), ...Object.fromEntries(server.env.map((e) => [e.name, e.value])) },
      }),
    );
    const sessionId = `s${sessions.size + 1}`;
    sessions.set(sessionId, { mcp });
    return { sessionId };
  })
  .onRequest("session/prompt", async (ctx) => {
    const { mcp } = sessions.get(ctx.params.sessionId)!;
    const text = ctx.params.prompt.map((b) => (b.type === "text" ? b.text : "")).join("");
    const cx = ctx.client;
    const sid = ctx.params.sessionId;
    const ask = text.split("The person's request:").pop()!.trim();

    await update(cx, sid, { sessionUpdate: "tool_call", toolCallId: "t1", title: "layerstage project_summary", kind: "read", status: "in_progress" });
    const first = (await mcp.callTool({ name: "project_summary", arguments: {} })).content[0];
    const summary = JSON.parse(first && first.type === "text" ? first.text : "{}");
    await update(cx, sid, { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });

    const headline = ask.match(/^headline:\s*(.+)$/i)?.[1];
    const color = ask.match(/^color:\s*(#[0-9a-f]{6})$/i)?.[1];
    if (headline || color) {
      const name = headline ? "variable_set" : "token_set";
      const args = headline ? { name: "headline", value: headline } : { name: "brand.primary", value: color };
      await update(cx, sid, { sessionUpdate: "tool_call", toolCallId: "t2", title: `layerstage ${name}`, kind: "edit", status: "in_progress" });
      const r = await mcp.callTool({ name, arguments: args });
      await update(cx, sid, { sessionUpdate: "tool_call_update", toolCallId: "t2", status: r.isError ? "failed" : "completed" });
    }
    await update(cx, sid, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: headline ? `Changed the headline to "${headline}" in ${summary.compositions.length} compositions.` : color ? `Set brand.primary to ${color}.` : `The project is at revision ${summary.revision}.` },
    });
    return { stopReason: "end_turn" };
  })
  .onNotification("session/cancel", async () => undefined)
  .connect(stream);
