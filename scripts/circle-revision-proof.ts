/**
 * End-to-end proof: reference-informed video -> circle one element at a frame
 * -> an agent changes only that element -> export the updated video.
 *
 *   1. Make a new LayerStage project. Synthesize a reference reel (FFmpeg test
 *      sources, no third-party material), a narration (Windows' built-in
 *      voice, when available) and use the repository's synthesized music bed.
 *   2. A producer agent (MCP client) measures the reference and builds an
 *      editable video in its style (video_from_reference), adds narration,
 *      and exports version 1.
 *   3. The person circles the headline on one frame and writes a comment
 *      (ReviewStore, the same API the desktop viewer uses).
 *   4. The reviewing agent fixes it through MCP only. Default: the real
 *      Codex CLI (`codex exec`, --model gpt-6-sol, --effort high) with only
 *      LayerStage's review tools enabled, a read-only sandbox and the user's
 *      own Codex config ignored. --agent claude: Claude Code in print mode with
 *      no built-in tools. --agent scripted (also the fallback): a
 *      deterministic MCP client.
 *   5. Verify: the diff touches only the circled layer, every frame rendered
 *      with that layer hidden is pixel-identical to version 1, the sound is
 *      unchanged, undo restores version 1. Export version 2.
 *
 * Output: an editable project folder (default Documents/LayerStage/Circle
 * Revision Proof) with proof/REPORT.md, proof/report.json, both MP4s, frames.
 *
 * Run: pnpm build && pnpm proof:circle [--out <folder>] [--agent codex|claude|scripted] [--model gpt-6-sol] [--effort high]
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { applyPatch, buildEditRequest, evaluateComposition, findComposition, parseProject, secondsToTicks, ticksToSeconds, type Asset, type Project } from "@layerstage/core";
import { newProject } from "@layerstage/edits";
import { LocalRenderer, ProjectStore, ReviewStore, importMediaFile, probeMedia, resolveFfmpeg, verifyPreserved } from "@layerstage/engine";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverJs = path.join(root, "packages/mcp-server/dist/server.js");
type Content = { type: string; text?: string; data?: string };
type ToolResult = { content: Content[]; isError?: boolean };
const text = (r: unknown) => JSON.parse((r as ToolResult).content.find((c) => c.type === "text")!.text!);
/** Exports and full-frame checks of a 15 s 1080x1920 video take longer than the SDK's 60 s default. */
const CALL_TIMEOUT = 10 * 60_000;
const log = (step: string, detail = "") => process.stdout.write(`- ${step}${detail ? `: ${detail}` : ""}\n`);
const sha256 = async (file: string) => createHash("sha256").update(await readFile(file)).digest("hex");

const { values: args } = parseArgs({ options: { out: { type: "string" }, agent: { type: "string", default: "codex" }, model: { type: "string", default: "gpt-6-sol" }, effort: { type: "string", default: "high" } } });

/** A fresh folder: never reuses or deletes an existing one. */
function freshDir(base: string): string {
  if (!existsSync(base)) return base;
  for (let i = 2; ; i++) if (!existsSync(`${base} ${i}`)) return `${base} ${i}`;
}

/** Reference reel: six flat-colour shots with a moving block, hard cuts at known times. */
const REFERENCE_SHOTS: [string, number][] = [["0x0f1b2d", 1.2], ["0xff6a2b", 0.8], ["0x0f1b2d", 1.6], ["0x1fb5a6", 0.9], ["0xf4efe6", 1.5], ["0x0f1b2d", 1.1]];
async function makeReference(file: string, ffmpeg: string) {
  const inputs = REFERENCE_SHOTS.flatMap(([c, d]) => ["-f", "lavfi", "-i", `color=c=${c}:s=540x960:d=${d}:r=30`]);
  const parts = REFERENCE_SHOTS.map((_, i) => `[${i}]drawbox=x='mod(t*320,540)':y=380:w=120:h=120:color=white@0.55:t=fill[v${i}]`).join(";");
  await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", `${parts};${REFERENCE_SHOTS.map((_, i) => `[v${i}]`).join("")}concat=n=${REFERENCE_SHOTS.length}:v=1:a=0`, "-pix_fmt", "yuv420p", "-c:v", "libx264", file]);
}

/** Narration with the operating system's own voice (Windows SAPI). Returns undefined elsewhere. */
async function makeNarration(file: string, words: string): Promise<string | undefined> {
  if (process.platform !== "win32") return undefined;
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 1; $s.SetOutputToWaveFile('${file.replace(/'/g, "''")}'); $s.Speak('${words.replace(/'/g, "''")}'); $s.Dispose()`;
  try {
    await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 60_000 });
    return existsSync(file) ? file : undefined;
  } catch {
    return undefined;
  }
}

async function connect(dir: string, name: string): Promise<Client> {
  const client = new Client({ name, version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env: process.env as Record<string, string>, stderr: "inherit" }));
  return client;
}
async function call(client: Client, name: string, a: Record<string, unknown>) {
  const r = (await client.callTool({ name, arguments: a }, { timeout: CALL_TIMEOUT })) as ToolResult;
  const body = text(r);
  if (r.isError) throw new Error(`${name} failed: ${JSON.stringify(body).slice(0, 800)}`);
  return body;
}
async function saveImage(client: Client, name: string, a: Record<string, unknown>, file: string) {
  const r = (await client.callTool({ name, arguments: a }, { timeout: CALL_TIMEOUT })) as ToolResult;
  const img = r.content.find((c) => c.type === "image");
  if (!img?.data) throw new Error(`${name} returned no image`);
  await writeFile(file, Buffer.from(img.data, "base64"));
}

async function renderPng(dir: string, project: Project, compositionId: string, tick: number, file: string) {
  const r = new LocalRenderer(dir);
  try {
    await r.prepare(project);
    await writeFile(file, await (await r.renderFrame(project, compositionId, tick)).encode("png"));
  } finally {
    r.dispose();
  }
}

/** The person's circle: an uneven loop around the box that overshoots its start, like a mouse gesture. */
function handDrawnCircle(b: { x: number; y: number; width: number; height: number }): [number, number][] {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 64; i++) {
    const a = -Math.PI * 0.9 + (i / 60) * Math.PI * 2;
    const wobble = 1 + 0.05 * Math.sin(a * 3) + 0.03 * Math.cos(a * 7);
    pts.push([Math.round(cx + Math.cos(a) * (b.width / 2 + 45) * wobble), Math.round(cy + Math.sin(a) * (b.height / 2 + 60) * wobble)]);
  }
  return pts;
}

const REVIEW_TOOLS = ["review_comments", "review_frame", "review_apply", "node_get", "render_preview"];
const CLAUDE_PROMPT = `You are working on a LayerStage video project through the "layerstage" MCP tools only.
The person circled something on one frame of the video and wrote a comment.
1. Call review_comments to read the open comment. It is an edit request: the frame, the circled layer (with its stored JSON), what else is on screen, and the scope you may change.
2. Call review_frame to see that frame with the person's mark.
3. Make exactly the requested change with review_apply: the comment_id, base_revision set to the revision review_comments returned, and update_node operations on the target layer only. Keep its position, size, timing and animation.
4. Reply in at most three sentences: what you changed, and the preservation numbers review_apply reported.`;

async function runClaude(dir: string, work: string): Promise<{ ok: boolean; transcript: unknown; stderr: string; command: string[] }> {
  const config = path.join(work, "claude-mcp.json");
  await writeFile(config, JSON.stringify({ mcpServers: { layerstage: { command: process.execPath, args: [serverJs, "--project", dir] } } }, null, 2));
  const argv = [
    "-p",
    CLAUDE_PROMPT,
    "--mcp-config",
    config,
    "--strict-mcp-config",
    "--tools",
    "",
    "--allowedTools",
    REVIEW_TOOLS.map((t) => `mcp__layerstage__${t}`).join(","),
    "--permission-prompts",
    "none",
    "--output-format",
    "json",
    "--no-session-persistence",
    "--max-budget-usd",
    "2",
  ];
  return new Promise((resolve) => {
    const child = spawn("claude", argv, { cwd: work, stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-8000)));
    const timer = setTimeout(() => child.kill(), 8 * 60_000);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, transcript: null, stderr: String(e), command: ["claude", ...argv] });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      let transcript: unknown = out;
      try {
        transcript = JSON.parse(out);
      } catch {
        // Keep the raw text.
      }
      resolve({ ok: code === 0, transcript, stderr: err, command: ["claude", ...argv] });
    });
  });
}

const AGENT_PROMPT = CLAUDE_PROMPT;

/** One `codex exec` turn with only LayerStage's review tools; the person's own Codex config, plugins and MCP servers are not loaded. */
async function runCodex(dir: string, work: string, model: string, effort: string): Promise<{ ok: boolean; events: unknown[]; last: string; stderr: string; command: string[] }> {
  const node = process.execPath.replace(/\\/g, "/");
  const server = serverJs.replace(/\\/g, "/");
  const project = dir.replace(/\\/g, "/");
  const last = path.join(work, "codex-last-message.txt");
  const argv = [
    "exec",
    "--ignore-user-config",
    "--ignore-rules",
    "-m",
    model,
    "-c",
    `model_reasoning_effort="${effort}"`,
    "-c",
    'approval_policy="never"',
    "-s",
    "read-only",
    "--skip-git-repo-check",
    "--ephemeral",
    "--json",
    "-o",
    last,
    "-C",
    work,
    "-c",
    `mcp_servers.layerstage.command="${node}"`,
    "-c",
    `mcp_servers.layerstage.args=["${server}","--project","${project}"]`,
    "-c",
    `mcp_servers.layerstage.enabled_tools=[${REVIEW_TOOLS.map((t) => `"${t}"`).join(",")}]`,
    "-c",
    "mcp_servers.layerstage.tool_timeout_sec=600",
    "-c",
    'mcp_servers.layerstage.default_tools_approval_mode="approve"',
    AGENT_PROMPT,
  ];
  return new Promise((resolve) => {
    const child = spawn("codex", argv, { cwd: work, stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-8000)));
    const timer = setTimeout(() => child.kill(), 15 * 60_000);
    const done = async (ok: boolean) => {
      clearTimeout(timer);
      const events = out.split("\n").filter(Boolean).map((l) => {
        try {
          return JSON.parse(l) as unknown;
        } catch {
          return { raw: l };
        }
      });
      const message = await readFile(last, "utf8").catch(() => "");
      resolve({ ok, events, last: message, stderr: err, command: ["codex", ...argv] });
    };
    child.on("error", (e) => {
      err += String(e);
      void done(false);
    });
    child.on("close", (code) => void done(code === 0));
  });
}

async function scriptedAgent(dir: string): Promise<unknown> {
  const client = await connect(dir, "scripted-review-agent");
  try {
    const listed = await call(client, "review_comments", {});
    const req = listed.comments[0].request;
    const target = req.targets[0];
    const quoted = /["“']([^"”']+)["”']/.exec(req.instruction)?.[1];
    const color = /#[0-9a-f]{6}/i.exec(req.instruction)?.[0];
    const set: Record<string, unknown> = {};
    if (quoted) set.text = { literal: quoted };
    if (color) set.style = { color: color.toLowerCase() };
    return await call(client, "review_apply", { comment_id: req.comment_id, base_revision: listed.revision, ops: [{ op: "update_node", node_id: target.node_id, set }], summary: "Scripted agent applied the comment" });
  } finally {
    await client.close();
  }
}

async function main() {
  const ffmpeg = (await resolveFfmpeg()).path;
  const dir = freshDir(path.resolve(args.out ?? path.join(os.homedir(), "Documents", "LayerStage", "Circle Revision Proof")));
  const proof = path.join(dir, "proof");
  const work = await mkdtemp(path.join(os.tmpdir(), "layerstage-proof-"));
  await mkdir(path.dirname(dir), { recursive: true });
  const started = Date.now();

  // 1. Project and inputs. Same scaffold as the desktop's New video: the example's open-licence fonts.
  const exampleDir = path.join(root, "examples/launch-kit");
  const example = parseProject(JSON.parse(await readFile(path.join(exampleDir, "project.json"), "utf8")));
  const font = (id: string): [string, Asset] => [id, example.assets[id]!];
  const fonts = { heading: font("font-anton"), body: font("font-inter") };
  await mkdir(path.join(dir, "assets"), { recursive: true });
  for (const [, asset] of [fonts.heading, fonts.body]) for (const rel of [asset.path, asset.license?.notice_path].filter((p): p is string => Boolean(p))) await copyFile(path.join(exampleDir, rel), path.join(dir, rel));
  const store = await ProjectStore.create(dir, newProject({ kind: "video", format: "9:16", name: "Circle Revision Proof", project_id: "circle-revision-proof", fonts }));
  await mkdir(proof, { recursive: true });
  const refFile = path.join(work, "reference.mp4");
  await makeReference(refFile, ffmpeg);
  const ref = await importMediaFile(store, refFile, { actor: "desktop-editor", name: "reference.mp4", ffmpegPath: ffmpeg });
  const music = await importMediaFile(store, path.join(root, "examples/launch-kit/assets/music-bed.ogg"), { actor: "desktop-editor", name: "music-bed.ogg", ffmpegPath: ffmpeg });
  const narrationWords = "Circle it. Fix it. Comment on any frame. Only that layer changes. Try Frameline.";
  const narrationFile = await makeNarration(path.join(work, "narration.wav"), narrationWords);
  const narration = narrationFile ? await importMediaFile(store, narrationFile, { actor: "desktop-editor", name: "narration.wav", ffmpegPath: ffmpeg }) : undefined;
  for (const r of [ref, music, narration]) if (r && !r.result.ok) throw new Error(`Import failed: ${JSON.stringify(r.result)}`);
  log("Project created", dir);
  log("Inputs", `reference ${ref.asset_id}, music ${music.asset_id}${narration ? `, narration ${narration.asset_id}` : ", no narration voice on this system"}`);

  // 2. Producer agent: measure the reference, build, narrate, export v1.
  const producer = await connect(dir, "layerstage-proof-producer");
  const analysis = await call(producer, "reference_analyze", { asset_id: ref.asset_id });
  await writeFile(path.join(proof, "reference-analysis.json"), JSON.stringify(analysis, null, 2));
  log("Reference measured", `${analysis.shot_seconds.length} shots (${analysis.shot_seconds.join(", ")} s), ${analysis.measured.cuts_per_minute} cuts/min, main colours ${analysis.palette.slice(0, 4).map((p: { hex: string }) => p.hex).join(" ")}`);
  const made = await call(producer, "video_from_reference", {
    asset_id: ref.asset_id,
    name: "Frameline",
    kicker: "Frame review",
    title: "Circle it. Fix it.",
    points: ["Comment on any frame", "The agent edits only that layer", "Everything else stays put"],
    stat: { value: "1", label: "layer changed" },
    cta: "Try Frameline",
    display_font: "Archivo Black",
    body_font: "DM Sans Bold",
    music: music.asset_id,
    music_volume: narration ? 0.3 : 0.7,
  });
  await writeFile(path.join(proof, "generation.json"), JSON.stringify(made, null, 2));
  const comp: string = made.composition_id;
  log("Video built", `${comp}: ${made.scenes.map((s: { layout: string; start_seconds: number }) => `${s.layout}@${s.start_seconds.toFixed(1)}s`).join(", ")}; variety audit ${made.variety_audit.length ? JSON.stringify(made.variety_audit) : "clean"}`);
  const summary = await call(producer, "project_summary", {});
  const empty = summary.compositions.find((c: { composition_id: string; nodes: unknown[] }) => c.composition_id !== comp && c.nodes.length === 0);
  if (empty) await call(producer, "project_apply_patch", { base_revision: summary.revision, ops: [{ op: "remove_composition", composition_id: empty.composition_id }] });
  if (narration) {
    const voiceSeconds = ((await store.reload()).assets[narration.asset_id]!.duration ?? 0) / 705_600_000;
    await call(producer, "media_add", { composition_id: comp, asset_id: narration.asset_id, start_seconds: 0.4, duration_seconds: Math.min(voiceSeconds, made.seconds - 0.5), volume: 1, role: "voice" });
  }
  for (const s of made.scenes as { scene: number; layout: string; start_seconds: number; end_seconds: number }[]) {
    await saveImage(producer, "render_preview", { composition_id: comp, time_seconds: Math.min(s.end_seconds - 0.1, s.start_seconds + 0.9) }, path.join(proof, `v1-scene-${s.scene}-${s.layout}.png`));
  }
  const v1Export = await call(producer, "export_composition", { composition_id: comp, format: "mp4" });
  await copyFile(v1Export.output, path.join(proof, "v1.mp4"));
  log("Exported v1", `${v1Export.frames} frames, ${v1Export.output}`);

  // 3. The person circles the headline at a frame and comments.
  const v1 = await store.reload();
  const hero = made.scenes[0] as { start_seconds: number; end_seconds: number };
  const tick = secondsToTicks(Math.min(hero.end_seconds - 0.2, 1.5));
  const headline = evaluateComposition(v1, comp, tick).items.find((i): i is Extract<typeof i, { type: "text" }> => i.type === "text" && i.content === "Circle it. Fix it.");
  if (!headline) throw new Error("Headline not on screen at the comment frame");
  const instruction = 'Change this headline to "Circle it. Ship it." and make it orange #ff6a2b. Leave everything else as it is.';
  const reviews = new ReviewStore(dir);
  const { comment, candidates } = await reviews.add(v1, { composition_id: comp, tick, mark: { kind: "circle", points: handDrawnCircle(headline) }, text: instruction, author: { kind: "person", name: "You" } });
  const request = buildEditRequest(v1, comment);
  await writeFile(path.join(proof, "edit-request.json"), JSON.stringify({ request, candidates: candidates.slice(0, 6) }, null, 2));
  await writeFile(path.join(proof, "edit-request.txt"), request.prompt);
  await saveImage(producer, "review_frame", { comment_id: comment.comment_id }, path.join(proof, "comment-frame-v1.png"));
  await writeFile(path.join(proof, "project-v1.json"), JSON.stringify(v1, null, 2));
  log("Comment", `${comment.comment_id} at ${ticksToSeconds(tick).toFixed(3)} s on ${comment.targets.join(", ")} ("${headline.content}")`);

  // 4. The reviewing agent.
  let agent: { used: string; ok: boolean; detail: unknown; note?: string };
  if (args.agent === "codex") {
    const r = await runCodex(dir, work, args.model!, args.effort!);
    await writeFile(path.join(proof, "agent-codex-events.jsonl"), r.events.map((e) => JSON.stringify(e)).join("\n"));
    await writeFile(path.join(proof, "agent-codex-transcript.json"), JSON.stringify({ command: r.command.map((a) => (a === AGENT_PROMPT ? "<prompt below>" : a)), prompt: AGENT_PROMPT, model: args.model, reasoning_effort: args.effort, exit_ok: r.ok, last_message: r.last, stderr: r.stderr }, null, 2));
    const resolved = (await reviews.get(comment.comment_id)).status === "resolved";
    const calls = r.events.filter((e): e is { type: string; item: { type: string; tool?: string; status?: string } } => typeof e === "object" && e !== null && (e as { type?: string }).type === "item.completed" && (e as { item?: { type?: string } }).item?.type === "mcp_tool_call").map((e) => `${e.item.tool}:${e.item.status}`);
    if (r.ok && resolved) agent = { used: `Codex CLI (codex exec, model ${args.model}, reasoning ${args.effort}; LayerStage MCP review tools only, read-only sandbox)`, ok: true, detail: { tool_calls: calls, reply: r.last } };
    else {
      log("Codex did not resolve the comment", r.stderr.slice(-300) || "see agent-codex-transcript.json");
      agent = { used: "scripted MCP agent (fallback)", ok: true, detail: await scriptedAgent(dir), note: `Codex run ${r.ok ? "finished without resolving the comment" : "failed"}; see agent-codex-transcript.json` };
    }
  } else if (args.agent === "claude") {
    const r = await runClaude(dir, work);
    await writeFile(path.join(proof, "agent-claude-transcript.json"), JSON.stringify({ command: r.command.map((a) => (a === CLAUDE_PROMPT ? "<prompt below>" : a)), prompt: CLAUDE_PROMPT, exit_ok: r.ok, result: r.transcript, stderr: r.stderr }, null, 2));
    const resolved = (await reviews.get(comment.comment_id)).status === "resolved";
    if (r.ok && resolved) agent = { used: "Claude Code (claude -p, LayerStage MCP review tools only)", ok: true, detail: r.transcript };
    else {
      log("Claude Code did not resolve the comment", r.stderr.slice(-300) || "see agent-claude-transcript.json");
      agent = { used: "scripted MCP agent (fallback)", ok: true, detail: await scriptedAgent(dir), note: `Claude Code run ${r.ok ? "finished without resolving the comment" : "failed"}; see agent-claude-transcript.json` };
    }
  } else agent = { used: "scripted MCP agent", ok: true, detail: await scriptedAgent(dir) };
  log("Agent", agent.used);

  // 5. Verify, independently of what the agent reported.
  const v2 = await store.reload();
  const resolvedComment = await reviews.get(comment.comment_id);
  if (resolvedComment.status !== "resolved") throw new Error("The comment was not resolved");
  const nodesV1 = new Map(findComposition(v1, comp)!.nodes.map((n) => [n.node_id, JSON.stringify(n)]));
  const nodesV2 = new Map(findComposition(v2, comp)!.nodes.map((n) => [n.node_id, JSON.stringify(n)]));
  const changed = [...new Set([...nodesV1.keys(), ...nodesV2.keys()])].filter((id) => nodesV1.get(id) !== nodesV2.get(id));
  const preservation = await verifyPreserved(dir, v1, v2, comp, comment.targets, { step: 1 });
  const target = findComposition(v2, comp)!.nodes.find((n) => n.node_id === comment.targets[0]);
  const targetAfter = target?.type === "text" ? { text: "literal" in target.text ? target.text.literal : `{${target.text.variable}}`, color: target.style.color, transform: target.transform, timing: target.timing } : undefined;
  const targetBefore = (() => {
    const n = findComposition(v1, comp)!.nodes.find((x) => x.node_id === comment.targets[0]);
    return n?.type === "text" ? { text: "literal" in n.text ? n.text.literal : `{${n.text.variable}}`, color: n.style.color, transform: n.transform, timing: n.timing } : undefined;
  })();
  // Undo on a copy: the inverse of the agent's revision restores v1 exactly.
  const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  const agentEntry = history.find((h) => h.revision === resolvedComment.resolution!.revision);
  const undoDir = path.join(work, "undo-check");
  await cp(dir, undoDir, { recursive: true, filter: (s) => !/^(exports|proof)([\\/]|$)/.test(path.relative(dir, s)) });
  const undoStore = await ProjectStore.open(undoDir);
  const replay = applyPatch(v1, { base_revision: v1.revision, ops: diffOps(v1, v2, comment.targets) });
  if (!replay.ok) throw new Error("Could not rebuild the agent's patch for the undo check");
  const undo = await undoStore.apply({ ...replay.inverse, base_revision: undoStore.project.revision, actor: "desktop-editor", message: "Undo check" });
  const undoOk = undo.ok && JSON.stringify(findComposition(undo.project, comp)) === JSON.stringify(findComposition(v1, comp));
  await writeFile(path.join(proof, "project-v2.json"), JSON.stringify(v2, null, 2));
  log("Verified", `${changed.length} layer changed (${changed.join(", ")}); ${preservation.frames_identical}/${preservation.frames_checked} frames identical with it hidden; audio identical ${preservation.audio_identical}; undo restores v1 ${undoOk}`);

  // 6. Export v2 and pictures of the change.
  const v2Export = await call(producer, "export_composition", { composition_id: comp, format: "mp4" });
  await copyFile(v2Export.output, path.join(proof, "v2.mp4"));
  await producer.close();
  const at = ticksToSeconds(tick).toFixed(3);
  for (const v of ["v1", "v2"]) await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-ss", at, "-i", path.join(proof, `${v}.mp4`), "-frames:v", "1", path.join(proof, `${v}-frame-at-comment.png`)]);
  await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", path.join(proof, "comment-frame-v1.png"), "-i", path.join(proof, "v1-frame-at-comment.png"), "-i", path.join(proof, "v2-frame-at-comment.png"), "-filter_complex", "[1]scale=720:-2[a];[2]scale=720:-2[b];[0][a][b]hstack=inputs=3", path.join(proof, "before-after.png")]);
  const lateScene = made.scenes[2] as { start_seconds: number; end_seconds: number };
  const lateTick = secondsToTicks((lateScene.start_seconds + lateScene.end_seconds) / 2);
  await renderPng(dir, v1, comp, lateTick, path.join(work, "late-v1.png"));
  await renderPng(dir, v2, comp, lateTick, path.join(work, "late-v2.png"));
  const lateSame = (await sha256(path.join(work, "late-v1.png"))) === (await sha256(path.join(work, "late-v2.png")));
  const probe = async (f: string) => {
    const p = await probeMedia(f, ffmpeg);
    return { file: path.relative(dir, f), bytes: (await stat(f)).size, sha256: await sha256(f), seconds: Math.round(ticksToSeconds(p.duration) * 1000) / 1000, video: p.video, audio: p.audio ?? null };
  };
  const files = { v1: await probe(path.join(proof, "v1.mp4")), v2: await probe(path.join(proof, "v2.mp4")) };
  log("Exported v2", v2Export.output);

  const report = {
    format: "layerstage.proof.circle-revision",
    created_at: new Date().toISOString(),
    seconds_taken: Math.round((Date.now() - started) / 1000),
    project_dir: dir,
    composition_id: comp,
    reference: { asset_id: ref.asset_id, provenance: "Synthesized by scripts/circle-revision-proof.ts from FFmpeg lavfi color sources and drawbox; no third-party material", shots: REFERENCE_SHOTS.map(([c, d]) => ({ color: c.replace("0x", "#"), seconds: d })), measured: analysis.measured, palette: analysis.palette },
    generation: { scenes: made.scenes, palette_roles: made.palette_roles, choices: made.choices, variety_audit: made.variety_audit },
    audio: { music: music.asset_id, narration: narration ? { asset_id: narration.asset_id, words: narrationWords, voice: "Windows System.Speech default voice" } : null, sfx: Object.keys(v2.assets).filter((a) => v2.assets[a]!.kind === "audio" && a !== music.asset_id && a !== narration?.asset_id) },
    comment: { ...resolvedComment, mark: { kind: resolvedComment.mark.kind, points: resolvedComment.mark.points.length } },
    agent: { used: agent.used, note: agent.note ?? null, ...(agent.detail && typeof agent.detail === "object" && "reply" in agent.detail ? { reply: (agent.detail as unknown as { reply: string }).reply, tool_calls: (agent.detail as unknown as { tool_calls?: string[] }).tool_calls ?? [] } : {}) },
    revisions: { v1: v1.revision, v2: v2.revision, agent_history_entry: agentEntry ?? null },
    target: { node_id: comment.targets[0], before: targetBefore, after: targetAfter },
    checks: {
      changed_layers: changed,
      only_target_changed: changed.length === 1 && changed[0] === comment.targets[0],
      position_size_timing_kept: JSON.stringify(targetBefore?.transform) === JSON.stringify(targetAfter?.transform) && JSON.stringify(targetBefore?.timing) === JSON.stringify(targetAfter?.timing),
      requested_text_applied: targetAfter?.text === "Circle it. Ship it.",
      requested_color_applied: targetAfter?.color === "#ff6a2b",
      preservation,
      other_scene_frame_identical: lateSame,
      undo_restores_v1: undoOk,
      history_actor: agentEntry?.actor ?? null,
    },
    exports: files,
  };
  await writeFile(path.join(proof, "report.json"), JSON.stringify(report, null, 2));
  await writeFile(path.join(proof, "REPORT.md"), reportMarkdown(report));
  log("Report", path.join(proof, "REPORT.md"));
  const c = report.checks;
  if (!c.only_target_changed || !c.requested_text_applied || !c.requested_color_applied || preservation.frames_identical !== preservation.frames_checked || !preservation.audio_identical || !c.undo_restores_v1) {
    process.exitCode = 1;
    log("FAILED", "a check did not pass; see report.json");
  }
}

/** The update_node ops that turn v1's target layers into v2's (for the undo check on a copy). */
function diffOps(v1: Project, v2: Project, targets: string[]) {
  return targets.flatMap((id) => {
    const after = v2.compositions.flatMap((c) => c.nodes).find((n) => n.node_id === id);
    if (!after || after.type !== "text") return [];
    return [{ op: "update_node" as const, node_id: id, set: { text: after.text, style: after.style } }];
  });
}

function reportMarkdown(r: Record<string, any>): string {
  const c = r.checks;
  const yes = (v: boolean) => (v ? "yes" : "**no**");
  return `# Circle-and-revise proof

Made ${r.created_at} in ${r.seconds_taken} s by \`scripts/circle-revision-proof.ts\`.

Project (editable, open it in LayerStage): \`${r.project_dir}\`, composition \`${r.composition_id}\`.

## 1. Reference
${r.reference.provenance}. Shots: ${r.reference.shots.map((s: { color: string; seconds: number }) => `${s.color} ${s.seconds}s`).join(", ")}.
Measured: ${r.reference.measured.shots} shots, ${r.reference.measured.cuts_per_minute} cuts/min, motion ${r.reference.measured.motion}, saturation ${r.reference.measured.saturation}, warmth ${r.reference.measured.warmth}. Main colours: ${r.reference.palette.slice(0, 5).map((p: { hex: string; share: number }) => `${p.hex} (${Math.round(p.share * 100)}%)`).join(", ")}.

## 2. Generated video (version 1, revision ${r.revisions.v1})
Scenes: ${r.generation.scenes.map((s: { scene: number; layout: string; start_seconds: number; end_seconds: number }) => `${s.scene} ${s.layout} ${s.start_seconds.toFixed(2)}-${s.end_seconds.toFixed(2)}s`).join("; ")}.
Variety audit findings: ${r.generation.variety_audit.length}.

Choices and the measurement behind each:
${r.generation.choices.map((x: { choice: string; because: string }) => `- ${x.choice}: ${x.because}`).join("\n")}

Audio: music \`${r.audio.music}\`${r.audio.narration ? `, narration \`${r.audio.narration.asset_id}\` ("${r.audio.narration.words}", ${r.audio.narration.voice})` : ""}, sound effects ${r.audio.sfx.map((s: string) => `\`${s}\``).join(", ") || "none"}.

## 3. Comment
"${r.comment.text}" at ${(r.comment.tick / 705600000).toFixed(3)} s, circle with ${r.comment.mark.points} points, resolved to \`${r.target.node_id}\`.
Before: text "${r.target.before?.text}", colour ${JSON.stringify(r.target.before?.color)}.

## 4. Agent
${r.agent.used}${r.agent.note ? ` (${r.agent.note})` : ""}. Revision ${r.revisions.v2}, recorded in history.jsonl as \`${c.history_actor}\`.
After: text "${r.target.after?.text}", colour ${JSON.stringify(r.target.after?.color)}.

## 5. Checks
| Check | Result |
|---|---|
| Only the circled layer changed | ${yes(c.only_target_changed)} (${c.changed_layers.join(", ")}) |
| Requested text applied | ${yes(c.requested_text_applied)} |
| Requested colour applied | ${yes(c.requested_color_applied)} |
| Position, size and timing of the target kept | ${yes(c.position_size_timing_kept)} |
| Frames identical with the target hidden | ${c.preservation.frames_identical} / ${c.preservation.frames_checked} of ${c.preservation.frames_total} |
| Sound identical (music, narration, effects) | ${yes(c.preservation.audio_identical)} |
| Other layers byte-identical in project.json | ${yes(c.preservation.other_layers_identical)} |
| A frame in another scene identical | ${yes(c.other_scene_frame_identical)} |
| Undo (inverse patch) restores version 1 | ${yes(c.undo_restores_v1)} |

## 6. Exports
| | File | Seconds | Video | Audio | SHA-256 |
|---|---|---|---|---|---|
| v1 | \`${r.exports.v1.file}\` | ${r.exports.v1.seconds} | ${r.exports.v1.video?.width}x${r.exports.v1.video?.height} ${r.exports.v1.video?.codec} | ${r.exports.v1.audio?.codec ?? "none"} | \`${r.exports.v1.sha256.slice(0, 16)}...\` |
| v2 | \`${r.exports.v2.file}\` | ${r.exports.v2.seconds} | ${r.exports.v2.video?.width}x${r.exports.v2.video?.height} ${r.exports.v2.video?.codec} | ${r.exports.v2.audio?.codec ?? "none"} | \`${r.exports.v2.sha256.slice(0, 16)}...\` |

Pictures: \`proof/before-after.png\` (the frame with the mark, v1 export, v2 export at the comment time), \`proof/v1-scene-*.png\`.
Agent request: \`proof/edit-request.txt\` and \`proof/edit-request.json\`.
${r.agent.reply ? `\n## Agent's reply\n\nTool calls: ${(r.agent.tool_calls ?? []).join(", ")}\n\n> ${String(r.agent.reply).trim().replace(/\n/g, "\n> ")}\n` : ""}`;
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  process.exit(1);
});
