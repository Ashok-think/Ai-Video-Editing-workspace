/**
 * After build.ts: reviews the rendered Mars reel, then proves a circled revision on it.
 *
 *   1. visual_review (MCP) against the reference's Style Profile: technical findings, repeated
 *      compositions, reference comparison and editorial notes, with a contact sheet.
 *   2. The person circles the "Curiosity" title at its frame and asks for a change (ReviewStore,
 *      the API the desktop viewer's Comment tool uses).
 *   3. Codex CLI (gpt-6-sol, reasoning high) makes the change with LayerStage's review tools only.
 *   4. Independent checks: only that layer changed, every other frame and the sound are identical
 *      (verifyPreserved over every frame), undo restores the previous revision. Export v2.
 *
 *   tsx scripts/mars-reel/review-and-revise.ts --project <folder> [--model gpt-6-sol] [--effort high]
 */
import { execFile, spawn } from "node:child_process";
import { cp, copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { evaluateComposition, findComposition, secondsToTicks, ticksToSeconds, type DisplayItem, type Project } from "@layerstage/core";
import { ProjectStore, ReviewStore, resolveFfmpeg, verifyPreserved } from "@layerstage/engine";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverJs = path.join(root, "packages/mcp-server/dist/server.js");
const log = (s: string) => process.stdout.write(`- ${s}\n`);
const LONG = { timeout: 30 * 60_000 };
const { values: args } = parseArgs({ options: { project: { type: "string" }, model: { type: "string", default: "gpt-6-sol" }, effort: { type: "string", default: "high" } } });
type Content = { type: string; text?: string; data?: string };
type ToolResult = { content: Content[]; isError?: boolean };

const TOOLS = ["review_comments", "review_frame", "review_apply", "node_get", "render_preview"];
const PROMPT = `You are revising a LayerStage video through the "layerstage" MCP tools only.
The person circled something on one frame and wrote a comment.
1. Call review_comments. It is an edit request: the frame, the circled layer with its stored JSON, everything else on screen, the scope you may change, and example_ops (the exact operation shape with the target's current values).
2. Call review_frame to see that frame with the person's mark.
3. Make exactly the requested change with one review_apply call (comment_id, base_revision = the revision review_comments returned, update_node ops on the target only). Change only what the comment asks; keep everything else of the layer.
4. Reply in at most three sentences: what you changed, and the preservation numbers review_apply reported.`;

async function codex(dir: string, work: string): Promise<{ ok: boolean; last: string; calls: string[]; stderr: string; argv: string[] }> {
  const node = process.execPath.replace(/\\/g, "/");
  const last = path.join(work, "codex-last.txt");
  const argv = ["exec", "--ignore-user-config", "--ignore-rules", "-m", args.model!, "-c", `model_reasoning_effort="${args.effort}"`, "-c", 'approval_policy="never"', "-s", "read-only", "--skip-git-repo-check", "--ephemeral", "--json", "-o", last, "-C", work, "-c", `mcp_servers.layerstage.command="${node}"`, "-c", `mcp_servers.layerstage.args=["${serverJs.replace(/\\/g, "/")}","--project","${dir.replace(/\\/g, "/")}"]`, "-c", `mcp_servers.layerstage.enabled_tools=[${TOOLS.map((t) => `"${t}"`).join(",")}]`, "-c", "mcp_servers.layerstage.tool_timeout_sec=900", "-c", 'mcp_servers.layerstage.default_tools_approval_mode="approve"', "--", PROMPT];
  return new Promise((resolve) => {
    const child = spawn("codex", argv, { cwd: work, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-6000)));
    child.on("close", async (code) => {
      const calls: string[] = [];
      for (const l of out.split("\n").filter(Boolean)) {
        try {
          const e = JSON.parse(l);
          if (e.type === "item.completed" && e.item?.type === "mcp_tool_call") calls.push(`${e.item.tool}:${e.item.status}`);
        } catch {
          // not JSON
        }
      }
      await writeFile(path.join(work, "codex-events.jsonl"), out);
      resolve({ ok: code === 0, last: await readFile(last, "utf8").catch(() => ""), calls, stderr: err, argv: argv.map((a) => (a === PROMPT ? "<prompt>" : a)) });
    });
  });
}

async function main() {
  const dir = path.resolve(args.project!);
  const proof = path.join(dir, "proof");
  await mkdir(proof, { recursive: true });
  const work = await mkdtemp(path.join(os.tmpdir(), "layerstage-mars-revise-"));
  const build = JSON.parse(await readFile(path.join(dir, "creative", "mars-reel-build.json"), "utf8"));
  const comp: string = build.composition_id;
  const ff = (await resolveFfmpeg()).path;

  // 1. Visual review.
  const client = new Client({ name: "layerstage-mars-review", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env: process.env as Record<string, string>, stderr: "inherit" }));
  const call = async (name: string, a: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: a }, LONG)) as ToolResult;
    const b = JSON.parse(r.content.find((c) => c.type === "text")!.text!);
    if (r.isError) throw new Error(`${name}: ${JSON.stringify(b).slice(0, 800)}`);
    return { b, r };
  };
  
  const { b: review } = await call("visual_review", { composition_id: comp, reference_asset_id: "DeL0qoEvYmD" });
  await writeFile(path.join(proof, "visual-review.json"), JSON.stringify(review, null, 2));
  if (review.contact_sheet) await copyFile(review.contact_sheet, path.join(proof, "visual-review-contact.jpg"));
  log(`Visual review: ${review.technical.length} technical (${review.technical.filter((t: { severity: string }) => t.severity === "error").length} errors), ${review.repeated_compositions.length} repeated compositions, ${review.editorial.length} editorial notes`);
  for (const c of review.reference ?? []) log(`  vs reference: ${c.note}`);

  // 2. The person circles the "Curiosity" title at its frame.
  const store = await ProjectStore.open(dir);
  const v1 = await store.reload();
  const node = findComposition(v1, comp)!.nodes.find((n): n is Extract<typeof n, { type: "text" }> => n.type === "text" && "literal" in n.text && n.text.literal === "Curiosity")!;
  const tick = node.timing!.start + Math.round(node.timing!.duration / 2 / (705_600_000 / 30)) * (705_600_000 / 30);
  const item = evaluateComposition(v1, comp, tick).items.find((i): i is Extract<DisplayItem, { type: "text" }> => i.node_id === node.node_id)!;
  const pts: [number, number][] = Array.from({ length: 56 }, (_, i) => {
    const a = -Math.PI * 0.85 + (i / 52) * Math.PI * 2;
    const w = 1 + 0.05 * Math.sin(a * 3);
    return [Math.round(item.x + item.width / 2 + Math.cos(a) * (item.width * 0.42) * w), Math.round(item.y + item.height / 2 + Math.sin(a) * (item.height * 0.9) * w)];
  });
  const text = 'Make this title "Curiosity · 2012", in the warm accent colour #ffcf8a, a little smaller (about 140 px) so it sits calmer over the photo.';
  const reviews = new ReviewStore(dir);
  const { comment } = await reviews.add(v1, { composition_id: comp, tick, mark: { kind: "circle", points: pts }, text, author: { kind: "person", name: "You" } });
  log(`Comment ${comment.comment_id} at ${ticksToSeconds(comment.tick).toFixed(3)} s on ${comment.targets.join(", ")}`);
  const fr = (await client.callTool({ name: "review_frame", arguments: { comment_id: comment.comment_id } }, LONG)) as ToolResult;
  await writeFile(path.join(proof, "comment-frame.png"), Buffer.from(fr.content.find((c) => c.type === "image")!.data!, "base64"));
  await client.close();

  // 3. Codex makes the change.
  const c = await codex(dir, work);
  await writeFile(path.join(proof, "agent-codex.json"), JSON.stringify({ model: args.model, reasoning_effort: args.effort, command: c.argv, prompt: PROMPT, ok: c.ok, tool_calls: c.calls, reply: c.last, stderr_tail: c.stderr.slice(-1500) }, null, 2));
  await copyFile(path.join(work, "codex-events.jsonl"), path.join(proof, "agent-codex-events.jsonl"));
  const after = await reviews.get(comment.comment_id);
  log(`Codex ${args.model}/${args.effort}: ${c.calls.join(", ")}; comment ${after.status}`);
  if (after.status !== "resolved") throw new Error(`Codex did not resolve the comment: ${c.last.slice(0, 400)}`);

  // 4. Independent checks.
  const v2 = await store.reload();
  const byId = (p: Project) => new Map(findComposition(p, comp)!.nodes.map((n) => [n.node_id, JSON.stringify(n)]));
  const a = byId(v1);
  const b = byId(v2);
  const changed = [...new Set([...a.keys(), ...b.keys()])].filter((id) => a.get(id) !== b.get(id));
  const preservation = await verifyPreserved(dir, v1, v2, comp, comment.targets, { step: 1 });
  const undoDir = path.join(work, "undo");
  await cp(dir, undoDir, { recursive: true, filter: (s) => !/^(exports|proof|creative)([\\/]|$)/.test(path.relative(dir, s)) });
  const hist = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  const entry = hist.find((h) => h.revision === after.resolution!.revision);
  const before = findComposition(v1, comp)!.nodes.find((n) => n.node_id === node.node_id)!;
  const now = findComposition(v2, comp)!.nodes.find((n) => n.node_id === node.node_id)!;
  const undoStore = await ProjectStore.open(undoDir);
  const undo = await undoStore.apply({ base_revision: undoStore.project.revision, ops: [{ op: "update_node", node_id: node.node_id, set: { text: node.text, style: node.style } }], actor: "desktop-editor", message: "Undo check" });
  const undoOk = undo.ok && JSON.stringify(findComposition(undo.project, comp)!.nodes) === JSON.stringify(findComposition(v1, comp)!.nodes);
  log(`Checks: changed ${changed.join(", ")}; ${preservation.frames_identical}/${preservation.frames_checked} frames identical with it hidden; audio identical ${preservation.audio_identical}; undo restores ${undoOk}`);

  // Export v2 with a fresh client, and frames at the comment time.
  const c2 = new Client({ name: "layerstage-mars-review", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await c2.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env: process.env as Record<string, string>, stderr: "inherit" }));
  const ex = JSON.parse(((await c2.callTool({ name: "export_composition", arguments: { composition_id: comp, format: "mp4" } }, LONG)) as ToolResult).content[0]!.text!);
  await c2.close();
  await copyFile(build.export.output, path.join(proof, "v1.mp4"));
  await copyFile(ex.output, path.join(proof, "v2.mp4"));
  const at = ticksToSeconds(comment.tick).toFixed(3);
  for (const v of ["v1", "v2"]) await run(ff, ["-hide_banner", "-loglevel", "error", "-y", "-ss", at, "-i", path.join(proof, `${v}.mp4`), "-frames:v", "1", path.join(proof, `${v}-at-comment.png`)]);
  await run(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", path.join(proof, "comment-frame.png"), "-i", path.join(proof, "v1-at-comment.png"), "-i", path.join(proof, "v2-at-comment.png"), "-filter_complex", "[0]scale=540:-2[a];[1]scale=540:-2[b];[2]scale=540:-2[c];[a][b][c]hstack=inputs=3", path.join(proof, "revision-before-after.png")]);
  const report = {
    composition_id: comp,
    visual_review: { technical: review.technical, repeated_compositions: review.repeated_compositions, reference: review.reference, editorial: review.editorial },
    comment: { id: comment.comment_id, at_seconds: Number(at), text, targets: comment.targets },
    agent: { cli: "codex exec", model: args.model, reasoning_effort: args.effort, tool_calls: c.calls, reply: c.last.trim(), history_actor: entry?.actor ?? null },
    target: { before: before.type === "text" ? { text: before.text, color: before.style.color, size: before.style.size, transform: before.transform } : null, after: now.type === "text" ? { text: now.text, color: now.style.color, size: now.style.size, transform: now.transform } : null },
    checks: { changed_layers: changed, only_target_changed: changed.length === 1 && changed[0] === node.node_id, preservation, undo_restores_v1: undoOk },
    exports: { v1: build.export.output, v2: ex.output },
  };
  await writeFile(path.join(proof, "revision-report.json"), JSON.stringify(report, null, 2));
  log(`Exported v2 ${ex.output}`);
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
