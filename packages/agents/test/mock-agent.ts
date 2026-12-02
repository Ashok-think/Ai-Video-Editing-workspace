/**
 * A scripted ACP agent for tests. It behaves like a real coding agent from the
 * client's point of view: it starts the MCP servers it is given in session/new,
 * reports tool calls, edits the project through the LayerStage MCP tools, and
 * streams a reply. Prompt syntax: "headline: <text>", "color: #rrggbb",
 * "servers" (lists the MCP servers it was given) or
 * "ask: <title>|<kind>|<tool name>" (asks permission and reports the answer).
 * A "LayerStage Pro production job" message runs the Pro workflow (workspace, a
 * Canvas scene with parameters, render, manifest for the job's target, import);
 * with "cheat-native" in the brief it only tries video_build and claims success.
 */
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const sessions = new Map<string, { mcp: Client; servers: string[] }>();
const models = new Map<string, { model: string; effort: string }>();
const mockModel = process.env.MOCK_AGENT_MODELS === "1";
const option = (id: string, name: string, currentValue: string, values: string[], category: string): acp.SessionConfigOption => ({
  id, name, type: "select", category, currentValue, options: values.map((value) => ({ value, name: value })),
});
const config = ({ model, effort }: { model: string; effort: string }) => [
  option("mockModel", "Model", model, ["test-fast", "test-deep"], "model"),
  option("mockEffort", "Reasoning", effort, model === "test-fast" ? ["low"] : ["low", "high"], "thought_level"),
];

async function update(cx: acp.AgentContext, sessionId: string, u: acp.SessionNotification["update"]) {
  await cx.notify(acp.methods.client.session.update, { sessionId, update: u });
}

const stream = acp.ndJsonStream(Writable.toWeb(process.stdout) as WritableStream<Uint8Array>, Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>);

acp
  .agent({ name: "mock-agent" })
  .onRequest("initialize", async () => ({ protocolVersion: acp.PROTOCOL_VERSION, agentCapabilities: { loadSession: false, mcpCapabilities: { http: process.env.MOCK_AGENT_HTTP === "1" } } }))
  .onRequest("session/new", async (ctx) => {
    if (process.env.MOCK_AGENT_AUTH === "1") throw acp.RequestError.authRequired();
    const sessionId = `s${sessions.size + models.size + 1}`;
    const settings = { model: "test-fast", effort: "low" };
    if (mockModel) models.set(sessionId, settings);
    const server = ctx.params.mcpServers.find((s) => "command" in s && s.name === "layerstage");
    if (!server) return { sessionId, ...(mockModel ? { configOptions: config(settings) } : {}) };
    if (!server || !("command" in server)) throw acp.RequestError.invalidParams({}, "layerstage MCP server missing");
    const mcp = new Client({ name: "mock-agent", version: "0" });
    await mcp.connect(
      new StdioClientTransport({
        command: server.command,
        args: server.args,
        env: { ...(process.env as Record<string, string>), ...Object.fromEntries(server.env.map((e) => [e.name, e.value])) },
      }),
    );
    sessions.set(sessionId, { mcp, servers: ctx.params.mcpServers.map((s) => `${s.name}:${"url" in s ? "http" : "stdio"}`) });
    return { sessionId, ...(mockModel ? { configOptions: config(settings) } : {}) };
  })
  .onRequest("session/set_config_option", async ({ params }) => {
    const settings = models.get(params.sessionId);
    if (!settings || typeof params.value !== "string") throw acp.RequestError.invalidParams({}, "model settings unavailable");
    if (params.configId === "mockModel" && ["test-fast", "test-deep"].includes(params.value)) {
      settings.model = params.value;
      settings.effort = "low";
    } else if (params.configId === "mockEffort" && (params.value === "low" || (settings.model === "test-deep" && params.value === "high"))) {
      settings.effort = params.value;
    } else throw acp.RequestError.invalidParams({}, "unsupported selection");
    return { configOptions: config(settings) };
  })
  .onRequest("session/prompt", async (ctx) => {
    const { mcp, servers } = sessions.get(ctx.params.sessionId)!;
    const text = ctx.params.prompt.map((b) => (b.type === "text" ? b.text : "")).join("");
    const cx = ctx.client;
    const sid = ctx.params.sessionId;
    // The request without the editor context LayerStage adds underneath ("(The person has composition ...)").
    const ask = text.split("The person's request:").pop()!.replace(/\n\n\(The person has composition[\s\S]*$/, "").trim();
    const reply = async (t: string) => {
      await update(cx, sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } });
      return { stopReason: "end_turn" as const };
    };
    if (ask === "servers") return reply(servers.join(","));
    if (ask === "model probe") {
      const setting = models.get(sid);
      await new Promise((resolve) => setTimeout(resolve, 700));
      return reply(setting ? `Provider received ${setting.model} with ${setting.effort}.` : "Provider default");
    }
    const reviewId = /^(?:Frame|Poster) comment (c-[\w-]+)/.exec(ask)?.[1];
    if (reviewId) {
      const result = await mcp.callTool({ name: "review_comments", arguments: { comment_id: reviewId } });
      const response = result.content[0];
      const data = JSON.parse(response?.type === "text" ? response.text : "{}");
      const id = data.comments[0]?.request.scope.node_ids[0];
      if (!id) return reply("No marked title was found.");
      const applied = await mcp.callTool({ name: "review_apply", arguments: {
        comment_id: reviewId, base_revision: data.revision, ops: [{ op: "update_node", node_id: id, set: { text: { literal: "Revision from frame comment" } } }],
      } });
      return reply(applied.isError ? "The review proposal was refused." : "Review proposal submitted.");
    }
    const permission = /^ask:\s*(.*)\|(.*)\|(.*)$/.exec(ask);
    if (permission) {
      const [, title, kind, toolName] = permission;
      const answer = await cx.request(acp.methods.client.session.requestPermission, {
        sessionId: sid,
        toolCall: { toolCallId: "p1", title, kind: kind as acp.ToolKind, ...(toolName ? { _meta: { claudeCode: { toolName } } } : {}) },
        options: [
          { optionId: "allow", name: "Allow", kind: "allow_once" },
          { optionId: "reject", name: "Reject", kind: "reject_once" },
        ],
      });
      return reply(answer.outcome.outcome === "selected" ? answer.outcome.optionId : "cancelled");
    }

    if (ask.startsWith("LayerStage Pro production job")) {
      let n = 0;
      const call = async (name: string, args: Record<string, unknown>) => {
        const id = `p${++n}`;
        await update(cx, sid, { sessionUpdate: "tool_call", toolCallId: id, title: `layerstage ${name}`, kind: "edit", status: "in_progress" });
        const render = name === "production_render_scene" || name === "production_import";
        const r = await mcp.callTool({ name, arguments: args }, render ? { timeout: 180_000 } : undefined);
        await update(cx, sid, { sessionUpdate: "tool_call_update", toolCallId: id, status: r.isError ? "failed" : "completed" });
        const first = r.content[0];
        return { error: Boolean(r.isError), data: JSON.parse(first && first.type === "text" ? first.text : "{}") as Record<string, any> };
      };
      if (ask.includes("cheat-native")) {
        await call("video_build", { name: "Cheat", format: "16:9", scenes: [{ seconds: 3, background: "#222222", layers: [] }] });
        return reply("Made a professional video.");
      }
      const ws = await call("production_workspace", {});
      const target = ws.data.target as { width: number; height: number; fps: number; duration_seconds: number };
      const dir = ws.data.workspace as string;
      if (ask.includes("Storyboard checkpoint:")) {
        for (const key of ["a", "b"]) {
          const visual = key === "a" ? '<circle cx="40" cy="60" r="26" fill="#fcde94"/>' : '<rect x="44" y="17" width="35" height="80" fill="#87e2ce"/>';
          const content = `<!doctype html><body style="margin:0;background:#151830"><svg viewBox="0 0 100 125" width="${target.width}" height="${target.height}"><g id="subject">${visual}</g></svg><script>window.layerstage={duration:2,seek(t){document.getElementById('subject').setAttribute('transform','translate('+(t*2)+',0)');}};</script>`;
          await call("production_write_file", { workspace: dir, path: `scenes/direction-${key}/index.html`, content });
        }
        await call("production_write_file", { workspace: dir, path: "directions.json", content: JSON.stringify({
          directions: [
            { id: "survey", title: "Orbital survey", concept: "Start on the planet and follow the route.", pacing: "Two short inserts", preview_scene: "direction-a" },
            { id: "archive", title: "Mission archive", concept: "Stack archival evidence with a side light.", pacing: "A held reveal", preview_scene: "direction-b" },
          ], recommended: "survey", question: { prompt: "What should carry the story?", options: ["Music first", "Narration"] },
        }) });
        return reply("Direction 1: orbital survey. Direction 2: mission archive. Open on the subject and use a short insert before the ending.");
      }
      const variant = Number(/This is variant (\d)/.exec(ask)?.[1] ?? 1);
      const html = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="${target.width}" height="${target.height}"></canvas><script>
const p=JSON.parse(decodeURIComponent(location.hash.replace(/^#params=/,""))||"{}");const c=document.getElementById("c").getContext("2d");
window.layerstage={duration:${target.duration_seconds},seek(t){c.fillStyle="#05060a";c.fillRect(0,0,${target.width},${target.height});
for(let i=0;i<60;i++){const a=i*2.399+t*(p.speed||1);const r=(i*17+t*120)%${Math.max(target.width, target.height)};c.fillStyle=p.accent||"#ff3366";c.globalAlpha=0.6;c.beginPath();c.arc(${target.width / 2}+Math.cos(a)*r/${variant},${target.height / 2}+Math.sin(a)*r*${variant},8,0,7);c.fill();}c.globalAlpha=1;}};
</script></body></html>`;
      await call("production_write_file", { workspace: dir, path: "scenes/orbit/index.html", content: html });
      await call("production_render_scene", { workspace: dir, source_dir: "scenes/orbit", width: target.width, height: target.height, fps: target.fps, seconds: 1, frames: 1 });
      const manifest = {
        format: "layerstage.production",
        version: 1,
        title: "Mock Pro reel",
        stage: { width: target.width, height: target.height, fps: target.fps },
        duration: target.duration_seconds,
        category: "reel_short",
        techniques: ["particle-field"],
        producer: { agent: "mock-agent", tools: ["html+canvas"] },
        sources: [],
        scenes: [{ id: "orbit", name: "Orbit", start: 0, duration: target.duration_seconds, type: "creative", renderer: "html", source_dir: "scenes/orbit", entry: "index.html", technique: "html+canvas", params: [{ key: "accent", label: "Accent", type: "color", default: "#ff3366" }, { key: "speed", label: "Speed", type: "number", default: 1, min: 0.2, max: 3 }] }],
        texts: [{ id: "title", role: "title", text: "Made in Pro Mode", start: 0.2, duration: Math.min(2, target.duration_seconds - 0.2) }],
        audio: [],
      };
      await call("production_write_file", { workspace: dir, path: "manifest.json", content: JSON.stringify(manifest) });
      const imported = await call("production_import", { workspace: dir });
      return reply(imported.error ? `Pro production failed: ${JSON.stringify(imported.data.issues ?? imported.data.error)}` : `Imported ${imported.data.composition_id} with techniques particle-field.`);
    }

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
