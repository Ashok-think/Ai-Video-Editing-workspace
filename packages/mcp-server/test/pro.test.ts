/**
 * Pro production over MCP: while a Pro job runs, the native whole-video
 * builders refuse, every tool call lands in the job's trace, the workspace
 * hands the agent its target and strategy, files are written only inside the
 * workspace, and the import is held to the target.
 */
import { spawn } from "node:child_process";
import { cp, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { proTarget, summarizeTrace } from "@layerstage/core";
import { ProJobs, resolveFfmpeg } from "@layerstage/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverJs = path.resolve(here, "../dist/server.js");
const exampleDir = path.resolve(here, "../../../examples/launch-kit");

const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});

async function connect(dir: string) {
  const client = new Client({ name: "pro-test-agent", version: "0.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env: process.env as Record<string, string>, stderr: "pipe" }));
  clients.push(client);
  return client;
}

function data(result: unknown): any {
  const content = (result as { content: { type: string; text?: string }[] }).content;
  return JSON.parse(content.find((c) => c.type === "text")!.text!);
}

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

describe("Pro production job over MCP", () => {
  it("refuses the native builder, traces every call and imports into the target", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-pro-mcp-"));
    await cp(exampleDir, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}exports`) });
    const jobs = new ProJobs(dir);
    const target = proTarget({ composition_id: "pro-reel", new_composition: true, aspect: "9:16", duration_seconds: 2, category: "reel_short" });
    const job = await jobs.create({ agent: "test", target, brief: { prompt: "A vertical reel about launch day" }, assets: [] });
    const client = await connect(dir);

    const native = await client.callTool({ name: "video_build", arguments: { name: "Cheat", format: "16:9", scenes: [{ seconds: 2, background: "#222222", layers: [] }] } });
    expect(native.isError).toBe(true);
    expect(data(native)).toMatchObject({ refused: true });

    const ws = data(await client.callTool({ name: "production_workspace", arguments: {} }));
    expect(ws.target).toMatchObject({ composition_id: "pro-reel", width: 1080, height: 1920, fps: 30, duration_seconds: 2 });
    expect(ws.strategy).toMatch(/Instagram Reel/);
    expect(ws.techniques.length).toBeGreaterThan(5);
    expect(ws.job.job_id).toBe(job.job_id);

    const bad = await client.callTool({ name: "production_write_file", arguments: { workspace: ws.workspace, path: "scenes/s1/run.exe", content: "MZ" } });
    expect(bad.isError).toBe(true);
    expect(data(await client.callTool({ name: "production_write_file", arguments: { workspace: ws.workspace, path: "scenes/s1/index.html", content: "<!doctype html><p>scene</p>" } })).ok).toBe(true);

    // An external scene the agent rendered itself (LayerStage's renderer is not running in this test).
    const clip = path.join(dir, "clip.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=30:duration=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", clip]);
    const added = data(await client.callTool({ name: "production_add_media", arguments: { workspace: ws.workspace, file: clip, name: "scene.mp4" } }));
    expect(added.path).toBe("media/scene.mp4");

    const manifest = (stage: { width: number; height: number }) => ({
      format: "layerstage.production",
      version: 1,
      title: "Launch day",
      stage: { ...stage, fps: 30 },
      duration: 2,
      category: "reel_short",
      techniques: ["particle-field"],
      producer: { agent: "pro-test-agent", tools: ["ffmpeg"] },
      sources: [],
      scenes: [{ id: "s1", name: "Scene", type: "creative", start: 0, duration: 2, renderer: "external", source_dir: "scenes/s1", render: "media/scene.mp4", technique: "ffmpeg", params: [] }],
      texts: [{ id: "title", role: "title", text: "Launch day", start: 0, duration: 1.5 }],
      audio: [],
    });
    await client.callTool({ name: "production_write_file", arguments: { workspace: ws.workspace, path: "manifest.json", content: JSON.stringify(manifest({ width: 1920, height: 1080 })) } });
    const wrong = await client.callTool({ name: "production_import", arguments: { workspace: ws.workspace } });
    expect(wrong.isError).toBe(true);
    expect(data(wrong).issues.join(" ")).toMatch(/target is 1080×1920/);

    await client.callTool({ name: "production_write_file", arguments: { workspace: ws.workspace, path: "manifest.json", content: JSON.stringify(manifest({ width: 1080, height: 1920 })) } });
    const ok = data(await client.callTool({ name: "production_import", arguments: { workspace: ws.workspace } }));
    expect(ok.ok, JSON.stringify(ok.issues)).toBe(true);
    expect(ok.composition_id).toBe("pro-reel");
    const project = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
    const comp = project.compositions.find((c: { composition_id: string }) => c.composition_id === "pro-reel");
    expect(comp.stage).toMatchObject({ width: 1080, height: 1920 });

    const ref = await client.callTool({ name: "reference_analyze", arguments: { url: "https://www.instagram.com/reel/abc/" } });
    expect(data(ref)).toMatchObject({ analysed: false, accessible: false });

    const s = summarizeTrace(await jobs.trace(job.job_id));
    expect(s.native_builders_tried).toEqual(["video_build"]);
    expect(s.pro_tools_used).toEqual(expect.arrayContaining(["production_workspace", "production_write_file", "production_add_media", "production_import"]));
    expect(s.imported).toMatchObject({ composition_id: "pro-reel", creative_scenes: 1, techniques: ["particle-field"] });
  }, 120_000);

  it("leaves the native builders alone when no Pro job runs", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-pro-mcp-"));
    await cp(exampleDir, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}exports`) });
    const client = await connect(dir);
    const r = await client.callTool({ name: "video_build", arguments: { name: "Native", format: "9:16", scenes: [{ seconds: 2, background: "#222222", layers: [] }] } });
    expect(r.isError).toBeFalsy();
  }, 60_000);
});
