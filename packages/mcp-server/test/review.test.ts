/**
 * Reference-informed generation and a circled frame comment, end to end over
 * stdio MCP: the person imports a reference and circles a layer (engine API,
 * as the desktop app does), the agent works only through MCP tools.
 */
import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, stat as fileStat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { evaluateComposition, secondsToTicks } from "@layerstage/core";
import { ProjectStore, ReviewStore, importMediaFile, resolveFfmpeg } from "@layerstage/engine";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const serverJs = path.resolve(here, "../dist/server.js");
const exampleDir = path.resolve(here, "../../../examples/launch-kit");
const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});
type Content = { type: string; text?: string; data?: string };
/** Building, checking every frame and exporting a 1080x1920 video take longer than the SDK's 60 s default. */
const LONG = { timeout: 300_000 };
const data = (r: unknown): any => JSON.parse((r as { content: Content[] }).content.find((c) => c.type === "text")!.text!);

/** A short reference made here: five flat-colour shots with a moving block, hard cuts at known times. */
async function makeReference(file: string) {
  const ffmpeg = await resolveFfmpeg();
  const shots: [string, number][] = [["0x0f1b2d", 1.2], ["0xff6a2b", 0.8], ["0x0f1b2d", 1.6], ["0x1fb5a6", 0.9], ["0xf4efe6", 1.5]];
  const inputs = shots.flatMap(([c, d]) => ["-f", "lavfi", "-i", `color=c=${c}:s=270x480:d=${d}:r=30`]);
  const parts = shots.map((_, i) => `[${i}]drawbox=x='mod(t*160,270)':y=200:w=60:h=60:color=white@0.6:t=fill[v${i}]`).join(";");
  await run(ffmpeg.path, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", `${parts};${shots.map((_, i) => `[v${i}]`).join("")}concat=n=${shots.length}:v=1:a=0`, "-pix_fmt", "yuv420p", file]);
}

describe("reference video and frame comments over MCP", () => {
  it("builds a reference-informed video, applies one circled change and keeps the rest", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-review-"));
    await cp(exampleDir, dir, { recursive: true, filter: (s) => !s.includes(`${path.sep}exports`) });
    const refFile = path.join(os.tmpdir(), `reference-${path.basename(dir)}.mp4`);
    await makeReference(refFile);
    const imported = await importMediaFile(await ProjectStore.open(dir), refFile, { actor: "desktop-editor", name: "reference.mp4" });
    expect(imported.result.ok).toBe(true);

    const client = new Client({ name: "review-test-agent", version: "0.0.0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env: process.env as Record<string, string>, stderr: "inherit" }));
    clients.push(client);

    // The existing Pro reference tool measures the same file.
    const ref = data(await client.callTool({ name: "reference_analyze", arguments: { asset_id: imported.asset_id } }, LONG));
    expect(ref.ok).toBe(true);
    expect(ref.report.shots.length).toBe(5);

    const made = data(await client.callTool({ name: "video_from_reference", arguments: { asset_id: imported.asset_id, name: "Frameline", title: "Circle it. Fix it.", points: ["Comment on any frame", "Only that layer changes"], stat: { value: "1", label: "layer changed" }, cta: "Try Frameline" } }, LONG));
    expect(made.ok).toBe(true);
    expect(made.scenes.map((s: { layout: string }) => s.layout)).toEqual(["hero", "split", "card", "ring", "cta"]);
    expect(made.variety_audit).toEqual([]);

    // The person circles the big "1" in the ring scene, as in the viewer.
    const store = await ProjectStore.open(dir);
    const ring = made.scenes[3];
    const t = (ring.start_seconds + ring.end_seconds) / 2;
    const tick = secondsToTicks(t);
    const stat = evaluateComposition(store.project, made.composition_id, tick).items.find((i) => i.type === "text" && i.content === "1")!;
    expect(stat).toBeDefined();
    const pts: [number, number][] = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 36) * Math.PI * 2;
      return [stat.x + stat.width / 2 + Math.cos(a) * (stat.width / 2 + 20), stat.y + stat.height / 2 + Math.sin(a) * (stat.height / 2 + 20)];
    });
    const { comment } = await new ReviewStore(dir).add(store.project, { composition_id: made.composition_id, tick, mark: { kind: "circle", points: pts }, text: "Make this number say 3 and make it white", author: { kind: "person", name: "You" } });
    expect(comment.targets[0]).toBe(stat.node_id);

    const listed = data(await client.callTool({ name: "review_comments", arguments: {} }, LONG));
    const request = listed.comments[0].request;
    expect(request.targets[0].node_id).toBe(stat.node_id);
    expect(request.at.seconds).toBeCloseTo(t, 1);
    const frame = (await client.callTool({ name: "review_frame", arguments: { comment_id: comment.comment_id } }, LONG)) as { content: Content[] };
    expect(frame.content.some((c) => c.type === "image")).toBe(true);

    // Out of scope: rejected, nothing written.
    const rev = listed.revision;
    const refused = (await client.callTool({ name: "review_apply", arguments: { comment_id: comment.comment_id, base_revision: rev, ops: [{ op: "set_token", name: "brand.primary", token: { type: "color", value: "#00ff00" } }] } }, LONG)) as { isError?: boolean };
    expect(refused.isError).toBe(true);
    expect(data(refused).reason).toBe("out_of_scope");
    expect((await ProjectStore.open(dir)).project.revision).toBe(rev);

    const applied = data(await client.callTool({ name: "review_apply", arguments: { comment_id: comment.comment_id, base_revision: rev, ops: [{ op: "update_node", node_id: stat.node_id, set: { text: { literal: "3" }, style: { color: "#ffffff" } } }], summary: "Number now 3, white" } }, LONG));
    expect(applied.ok).toBe(true);
    expect(applied.diff.nodes.changed).toEqual([stat.node_id]);
    expect(applied.preservation.frames_identical).toBe(applied.preservation.frames_checked);
    expect(applied.preservation.audio_identical).toBe(true);
    expect(applied.comment.status).toBe("resolved");

    const exported = data(await client.callTool({ name: "export_composition", arguments: { composition_id: made.composition_id, format: "mp4" } }, LONG));
    expect((await fileStat(exported.output)).size).toBeGreaterThan(10_000);
    const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(history.at(-1).actor).toBe("mcp:review-test-agent");
    expect(history.at(-1).nodes).toEqual([stat.node_id]);
  }, 240_000);
});
