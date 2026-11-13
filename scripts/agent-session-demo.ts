/**
 * Plays the role of an AI agent over MCP, end to end, against a copy of the
 * example project:
 *
 *   1. read the project,
 *   2. generate a new editable video with storyboard_create (the copy is
 *      written here, as an agent would write it),
 *   3. look at preview frames,
 *   4. fix something with a normal patch (shorter copy, a brand colour),
 *   5. export the MP4 locally.
 *
 * Every step is an ordinary, undoable revision. Output (frames, MP4, final
 * project.json) goes to the folder given as the first argument.
 *
 * Run: pnpm build && pnpm demo:agent [out-dir]
 */
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "agent-demo-output"));

type ToolResult = { content: { type: string; text?: string; data?: string }[]; isError?: boolean };
const text = (r: unknown) => JSON.parse((r as ToolResult).content.find((c) => c.type === "text")!.text!);
const log = (step: string, detail = "") => process.stdout.write(`• ${step}${detail ? `: ${detail}` : ""}\n`);

async function main() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-agent-demo-"));
  await cp(path.join(root, "examples/launch-kit"), dir, { recursive: true, filter: (s) => !s.includes(`${path.sep}exports`) });
  await mkdir(out, { recursive: true });

  const client = new Client({ name: "agent-session-demo", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "packages/mcp-server/dist/server.js"), "--project", dir] }));
  log("Connected", `MCP ${client.getNegotiatedProtocolVersion() ?? "legacy"}`);

  const summary = text(await client.callTool({ name: "project_summary", arguments: {} }));
  log("Read project", `${summary.compositions.length} compositions, brand ${summary.tokens.map((t: { name: string }) => t.name).join(", ")}`);

  const made = text(
    await client.callTool({
      name: "storyboard_create",
      arguments: {
        name: "Launch teaser",
        title: "Your AI made it. Now you can edit it.",
        points: ["Every title, shape and logo is its own layer", "One brand kit for stills and video", "Agents and people edit the same project"],
        cta: "Try the beta",
        format: "9:16",
        seconds: 9,
      },
    }),
  );
  if (!made.ok) throw new Error(JSON.stringify(made));
  log("Generated video", `${made.composition_id}: ${made.scenes.map((s: { label: string; start_seconds: number }) => `${s.label} @${s.start_seconds.toFixed(1)}s`).join(", ")}`);

  const frame = async (label: string, seconds: number) => {
    const r = (await client.callTool({ name: "render_preview", arguments: { composition_id: made.composition_id, time_seconds: seconds } })) as ToolResult;
    const img = r.content.find((c) => c.type === "image")!;
    const file = path.join(out, `${label}.png`);
    await writeFile(file, Buffer.from(img.data!, "base64"));
    return file;
  };
  for (const s of made.scenes as { label: string; start_seconds: number; end_seconds: number }[]) {
    await frame(`before-${s.label.toLowerCase().replace(/\s+/g, "-")}`, (s.start_seconds + s.end_seconds) / 2);
  }
  log("Checked preview frames", `${made.scenes.length} scenes`);

  // Review: the first point is long. Shorten it and make the accent the brand ink-on-orange look.
  const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  const comp = project.compositions.find((c: { composition_id: string }) => c.composition_id === made.composition_id);
  const point1 = comp.nodes.find((n: { name: string }) => n.name === "Point 1");
  const fixed = text(
    await client.callTool({
      name: "project_apply_patch",
      arguments: {
        base_revision: project.revision,
        message: "Tighten point 1 copy",
        ops: [{ op: "update_node", node_id: point1.node_id, set: { text: { literal: "Every element is its own layer" } } }],
      },
    }),
  );
  if (!fixed.ok) throw new Error(JSON.stringify(fixed));
  log("Edited", `revision ${fixed.revision}, changed ${fixed.diff.nodes.changed.join(", ")}`);
  await frame("after-point-1", made.scenes[1].start_seconds + 1);

  const exported = text(await client.callTool({ name: "export_composition", arguments: { composition_id: made.composition_id, format: "mp4" } }));
  if (!exported.ok) throw new Error(JSON.stringify(exported));
  await cp(exported.output, path.join(out, "launch-teaser.mp4"));
  await cp(path.join(dir, "project.json"), path.join(out, "project.json"));
  log("Exported", `${exported.frames} frames in ${exported.seconds}s with ${exported.encoder}`);
  log("Output", out);
  await client.close();
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  process.exitCode = 1;
});
