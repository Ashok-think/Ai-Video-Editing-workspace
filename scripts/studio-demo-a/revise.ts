/**
 * Demo A circle revision, made through LayerStage's MCP review tools (run after build.ts).
 *
 * What a viewer circles: the native captions split one spoken phrase in two. "Remove any" shows alone,
 * then "Background" pops in by itself for half a second, so neither caption reads as the phrase.
 *
 *   1. review_comment_add  circle the "Remove any" caption at 10.30 s with a note. The circle resolves to that
 *                          caption; the comment also targets the caption that finishes the phrase, the way a person
 *                          picks a second layer in the viewer, because the fix has to touch both.
 *   2. review_comments     the edit request (targets with their stored JSON, scope, example_ops), and
 *      review_frame        the commented frame with the mark.
 *   3. review_apply        one scoped patch: the circled caption carries the whole phrase for the phrase's time and
 *                          the second caption is hidden (hidden, not removed: update_node is in the request's
 *                          allowed_ops and the inverse patch brings it back).
 *   4. Checks              the tool's preservation report; independently, everything outside the two captions in
 *                          project.json, verifyPreserved over every frame, the caption sequence around the comment,
 *                          the joined line fits its box, and the inverse patch restores the old layers.
 *   5. export_composition  the revision, then a before/after image at the comment time.
 *
 * Outputs: <project>/revision/ (comment frames, edit request, report) and <project>/revision-before-after.jpg.
 *
 *   pnpm exec tsx scripts/studio-demo-a/revise.ts --project C:/LayerStage/Studio-Proof/demo-a-v8
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Canvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { applyPatch, evaluateComposition, findComposition, secondsToTicks, ticksToSeconds, type EditRequest, type Node, type PatchOp, type Project } from "@layerstage/core";
import { LocalRenderer, extractFramePng, readProjectFile, verifyPreserved, type PreservationReport } from "@layerstage/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverJs = path.join(root, "packages/mcp-server/dist/server.js");
const desktop = path.join(root, "apps/desktop");
const electron = path.join(desktop, "node_modules/electron/dist", process.platform === "win32" ? "electron.exe" : "electron");
const log = (s: string) => process.stdout.write(`- ${s}\n`);
const LONG = { timeout: 30 * 60_000 };
const s3 = (ticks: number) => Number(ticksToSeconds(ticks).toFixed(3));

const { values: args } = parseArgs({ options: { project: { type: "string" } } });
if (!args.project) throw new Error("--project is required");

/** The frame the viewer circles, and a later frame of the same phrase (where "Background" stood alone). */
const AT = 10.3;
const LATER = 10.8;
const FIRST = "Remove any";
const SECOND = "Background";
const NOTE =
  'This caption cuts the phrase in half: "Remove any" here, then "Background" pops in alone for half a second. Show "Remove any background" as one caption from where "Remove any" starts until "Background" ends. Same font, size, colour, position and pop; one line.';

type TextNode = Extract<Node, { type: "text" }>;
type Content = { type: string; text?: string; data?: string };
type ToolResult = { content: Content[]; isError?: boolean };

const literal = (n: Node) => (n.type === "text" && "literal" in n.text ? n.text.literal : undefined);

/** The two captions of the split phrase, found by their words, back to back on the same box. */
function captionPair(p: Project, compositionId: string): [TextNode, TextNode] {
  const nodes = findComposition(p, compositionId)!.nodes;
  const a = nodes.find((n): n is TextNode => literal(n) === FIRST);
  const b = nodes.find((n): n is TextNode => literal(n) === SECOND);
  if (!a?.timing || !b?.timing) throw new Error(`Captions "${FIRST}" and "${SECOND}" are not in ${compositionId}`);
  if (a.timing.start + a.timing.duration !== b.timing.start) throw new Error(`"${FIRST}" and "${SECOND}" are not back to back`);
  if (JSON.stringify(a.transform) !== JSON.stringify(b.transform)) throw new Error("The two captions do not share a box");
  return [a, b];
}

/** Visible caption text per frame between two times, as runs: what a viewer reads, in order. */
function captionRuns(p: Project, compositionId: string, from: number, to: number) {
  const runs: { text: string; from: number; to: number }[] = [];
  for (let f = Math.round(from * 30); f <= Math.round(to * 30); f++) {
    const list = evaluateComposition(p, compositionId, secondsToTicks(f / 30));
    const text = list.items.filter((i) => i.type === "text" && i.name.startsWith("Caption:") && i.opacity > 0.02).map((i) => (i.type === "text" ? i.content : "")).join(" + ") || "(none)";
    const last = runs.at(-1);
    if (last && last.text === text) last.to = Number(((f + 1) / 30).toFixed(3));
    else runs.push({ text, from: Number((f / 30).toFixed(3)), to: Number(((f + 1) / 30).toFixed(3)) });
  }
  return runs;
}

async function main() {
  const dir = path.resolve(args.project!);
  const proof = path.join(dir, "revision");
  await mkdir(proof, { recursive: true });
  const build = JSON.parse(await readFile(path.join(dir, "creative", "demo-a-build.json"), "utf8")) as { composition_id: string; export: { output: string } };
  const comp = build.composition_id;
  const beforeExport = build.export.output;
  const beforeRevision = (JSON.parse(await readFile(`${beforeExport}.report.json`, "utf8")) as { project_revision: number }).project_revision;
  const savedBefore = path.join(proof, "project-before.json");

  const env = { ...(process.env as Record<string, string>), LAYERSTAGE_SCENE_RENDERER: JSON.stringify([electron, desktop]) };
  const client = new Client({ name: "layerstage-demo-a-revise", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env, stderr: "inherit" }));
  const raw = async (name: string, a: Record<string, unknown>) => (await client.callTool({ name, arguments: a }, LONG)) as ToolResult;
  const call = async (name: string, a: Record<string, unknown>) => {
    const r = await raw(name, a);
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text.slice(0, 1500)}`);
    return JSON.parse(text);
  };
  const image = async (name: string, a: Record<string, unknown>, file: string) => {
    const r = await raw(name, a);
    const img = r.content.find((c) => c.type === "image");
    if (r.isError || !img?.data) throw new Error(`${name}: ${r.content.find((c) => c.type === "text")?.text?.slice(0, 800) ?? "no image"}`);
    await writeFile(file, Buffer.from(img.data, "base64"));
  };

  // A rerun finds its own comment by the words: an open one is reused, a resolved one skips to the checks.
  const all = await call("review_comments", { status: "all" });
  type Listed = { status: string; comment_id?: string; text?: string; request?: EditRequest };
  const mine = (all.comments as Listed[]).find((c) => (c.request?.instruction ?? c.text) === NOTE);
  let commentId = mine?.request?.comment_id ?? mine?.comment_id;
  const resolved = mine?.status === "resolved";
  if (mine && mine.status === "rejected") throw new Error(`Comment ${commentId} was rejected; nothing to do`);

  let v1: Project;
  if (resolved) {
    v1 = JSON.parse(await readFile(savedBefore, "utf8")) as Project;
    log(`Comment ${commentId} is already resolved; checking and exporting its revision`);
  } else {
    v1 = await readProjectFile(dir);
    if (!mine && v1.revision !== beforeRevision) throw new Error(`The project is at revision ${v1.revision}, the "before" export is revision ${beforeRevision}`);
    await writeFile(savedBefore, `${JSON.stringify(v1, null, 2)}\n`);
  }
  const [a, b] = captionPair(v1, comp);
  const targets = [a.node_id, b.node_id];
  const renderer = new LocalRenderer(dir);
  await renderer.prepare(v1);

  // 1. The viewer circles the words "Remove any" on the frame at AT.
  if (!commentId) {
    const tick = secondsToTicks(AT);
    const item = evaluateComposition(v1, comp, tick).items.find((i) => i.node_id === a.node_id);
    if (!item || item.opacity < 0.99) throw new Error(`"${FIRST}" is not fully on screen at ${AT} s`);
    const words = renderer.measureLine(v1, a.style.font, FIRST, a.style.size, a.style.letter_spacing) ?? item.width / 2;
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    // A hand-drawn loop around the words: a little wobble, the end overlapping the start.
    const points = Array.from({ length: 56 }, (_, i): [number, number] => {
      const t = -Math.PI * 0.85 + (i / 52) * Math.PI * 2;
      const w = 1 + 0.05 * Math.sin(t * 3);
      return [Math.round(cx + Math.cos(t) * (words / 2 + 70) * w), Math.round(cy + Math.sin(t) * a.style.size * 0.95 * w)];
    });
    const added = await call("review_comment_add", { composition_id: comp, time_seconds: AT, mark: { kind: "circle", points }, text: NOTE, targets });
    const best = added.candidates[0] as { node_id: string; coverage: number; fill: number; score: number } | undefined;
    commentId = added.comment.comment_id as string;
    log(`review_comment_add: ${commentId} at ${ticksToSeconds(added.comment.tick).toFixed(3)} s; the circle resolves to ${best?.node_id} (coverage ${best?.coverage}, fill ${best?.fill}); targets ${added.comment.targets.join(", ")}`);
    if (best?.node_id !== a.node_id) throw new Error(`The circle resolved to ${best?.node_id}, not to "${FIRST}" (${a.node_id})`);
    await writeFile(path.join(proof, "comment-add.json"), JSON.stringify(added, null, 2));
  }

  let applied: { revision: number; diff: { nodes: { added: string[]; removed: string[]; changed: string[] }; variables: string[]; tokens: string[]; assets: string[]; compositions: string[] }; inverse_patch: { ops: PatchOp[] }; preservation: PreservationReport; comment: unknown } | undefined;
  let ops: PatchOp[] = [];
  let request: EditRequest | undefined;
  let joined = `${FIRST} ${SECOND.toLowerCase()}`;
  if (!resolved) {
    // 2. Read the edit request and look at the frame.
    const listed = await call("review_comments", { comment_id: commentId });
    request = listed.comments[0].request as EditRequest;
    await writeFile(path.join(proof, "edit-request.json"), JSON.stringify(request, null, 2));
    await writeFile(path.join(proof, "edit-request.md"), `${request.prompt}\n`);
    await image("review_frame", { comment_id: commentId }, path.join(proof, "comment-frame-before.png"));
    log(`review_comments: revision ${listed.revision}; scope ${request.scope.node_ids.join(", ")}; allowed ${request.scope.allowed_ops.join(", ")}; example_ops ${JSON.stringify(request.example_ops)}`);
    if (JSON.stringify(request.scope.node_ids) !== JSON.stringify(targets)) throw new Error(`Unexpected scope ${request.scope.node_ids.join(", ")}`);

    // 3. The patch, built from the request's stored JSON: the circled caption takes the whole phrase and its time,
    //    the second half is hidden. Style, box and animation stay as they are.
    const [t1, t2] = request.targets as [EditRequest["targets"][number], EditRequest["targets"][number]];
    const n1 = t1.node as TextNode;
    const n2 = t2.node as TextNode;
    joined = `${t1.text} ${(t2.text ?? "").toLowerCase()}`;
    const end = n2.timing!.start + n2.timing!.duration;
    const width = renderer.measureLine(v1, n1.style.font, joined, n1.style.size, n1.style.letter_spacing);
    if (width === undefined || width > n1.transform.width) throw new Error(`"${joined}" is ${width} px wide; the caption box is ${n1.transform.width} px`);
    log(`"${joined}" measures ${Math.round(width)} px at ${n1.style.size} px; the box is ${n1.transform.width} px, so it stays on one line`);
    ops = [
      { op: "update_node", node_id: n1.node_id, set: { name: `Caption: ${joined}`, text: { literal: joined }, timing: { start: n1.timing!.start, duration: end - n1.timing!.start } } },
      { op: "update_node", node_id: n2.node_id, set: { hidden: true } },
    ];
    applied = await call("review_apply", {
      comment_id: commentId,
      base_revision: listed.revision,
      ops,
      summary: `Joined the split caption into "${joined}", shown ${s3(n1.timing!.start)}-${s3(end)} s; hid the separate "${t2.text}" caption.`,
    });
    const p = applied!.preservation;
    log(`review_apply: revision ${applied!.revision}; changed ${applied!.diff.nodes.changed.join(", ")}; preservation ${p.frames_identical}/${p.frames_checked} frames identical (of ${p.frames_total}) with the targets hidden, audio identical ${p.audio_identical}, other layers identical ${p.other_layers_identical}`);
    await writeFile(path.join(proof, "review-apply.json"), JSON.stringify({ ops, response: applied }, null, 2));
  } else {
    const saved = JSON.parse(await readFile(path.join(proof, "review-apply.json"), "utf8"));
    ops = saved.ops;
    applied = saved.response;
    request = JSON.parse(await readFile(path.join(proof, "edit-request.json"), "utf8")) as EditRequest;
  }

  // 4. Independent checks against the stored project.
  const v2 = await readProjectFile(dir);
  const scope = new Set(targets);
  const outside = (p: Project) => JSON.stringify({ ...p, revision: 0, compositions: p.compositions.map((c) => ({ ...c, nodes: c.nodes.filter((n) => !scope.has(n.node_id)) })) });
  const nodesOf = (p: Project) => new Map(p.compositions.flatMap((c) => c.nodes.map((n) => [n.node_id, JSON.stringify(n)] as const)));
  const n1 = nodesOf(v1);
  const n2 = nodesOf(v2);
  const changed = [...new Set([...n1.keys(), ...n2.keys()])].filter((id) => n1.get(id) !== n2.get(id));
  const tool = applied!.preservation;
  const toolPassed = tool.frames_identical === tool.frames_checked && tool.audio_identical && tool.other_layers_identical;
  const diffInScope = applied!.diff.nodes.added.length === 0 && applied!.diff.nodes.removed.length === 0 && applied!.diff.nodes.changed.every((id) => scope.has(id)) && !applied!.diff.tokens.length && !applied!.diff.variables.length && !applied!.diff.assets.length && !applied!.diff.compositions.length;
  log("Checking every frame with the two captions hidden (verifyPreserved, step 1)...");
  const everyFrame = await verifyPreserved(dir, v1, v2, comp, targets, { step: 1 });
  const undo = applyPatch(v2, { base_revision: v2.revision, ops: applied!.inverse_patch.ops });
  const undoRestores = undo.ok && JSON.stringify(undo.project.compositions) === JSON.stringify(v1.compositions);
  const layout = [AT, LATER].map((t) => ({ at: t, ...renderer.layoutReport(v2, comp, secondsToTicks(t)) }));
  renderer.dispose();
  const runsBefore = captionRuns(v1, comp, 9.5, 11.6);
  const runsAfter = captionRuns(v2, comp, 9.5, 11.6);
  const after = (id: string) => findComposition(v2, comp)!.nodes.find((n) => n.node_id === id)!;
  const checks = {
    tool_preservation_passed: toolPassed,
    tool_diff_in_scope: diffInScope,
    changed_layers: changed,
    only_targets_changed: changed.length === 2 && changed.every((id) => scope.has(id)),
    everything_outside_scope_identical: outside(v1) === outside(v2),
    every_frame: everyFrame,
    every_frame_identical: everyFrame.frames_identical === everyFrame.frames_total && everyFrame.audio_identical && everyFrame.other_layers_identical,
    joined_caption_fits: layout.every((l) => !l.issues.some((i) => i.includes(a.node_id))) && layout.every((l) => l.visible.some((v) => v.text === joined)),
    layout,
    undo_restores_previous_layers: undoRestores,
    captions_before: runsBefore,
    captions_after: runsAfter,
  };
  log(`Checks: changed ${changed.join(", ")}; outside the scope identical ${checks.everything_outside_scope_identical}; every frame ${everyFrame.frames_identical}/${everyFrame.frames_total} identical with the captions hidden, audio ${everyFrame.audio_identical}; fits ${checks.joined_caption_fits}; undo restores ${undoRestores}`);
  log(`Captions before: ${runsBefore.map((r) => `${r.text} ${r.from}-${r.to}`).join(" | ")}`);
  log(`Captions after:  ${runsAfter.map((r) => `${r.text} ${r.from}-${r.to}`).join(" | ")}`);
  const passed = toolPassed && diffInScope && checks.only_targets_changed && checks.everything_outside_scope_identical && checks.every_frame_identical && checks.joined_caption_fits && undoRestores;
  const report = {
    composition_id: comp,
    comment: { id: commentId, at_seconds: AT, text: NOTE, targets, circled: a.node_id },
    request: request ? { scope: request.scope, example_ops: request.example_ops, targets: request.targets.map((t) => ({ node_id: t.node_id, text: t.text, timing: t.timing, coverage: t.coverage })) } : null,
    ops,
    revision: applied!.revision,
    tool: { diff: applied!.diff, preservation: tool },
    targets_before: targets.map((id) => JSON.parse(n1.get(id)!)),
    targets_after: targets.map((id) => after(id)),
    checks,
    passed,
  };
  await writeFile(path.join(proof, "revision-report.json"), JSON.stringify(report, null, 2));
  if (!passed) {
    await client.close();
    throw new Error(`A check failed; see ${path.join(proof, "revision-report.json")}`);
  }

  // 5. Export the revision and the before/after image.
  const ex = await call("export_composition", { composition_id: comp, format: "mp4" });
  log(`export_composition: ${ex.output} (${ex.frames} frames in ${ex.seconds} s)`);
  await image("review_frame", { comment_id: commentId }, path.join(proof, "comment-frame-after.png"));
  await client.close();
  const inter = v1.assets["font-inter"];
  const fontFile = inter && inter.kind === "font" ? path.join(dir, inter.path) : undefined;
  const family = fontFile && existsSync(fontFile) && GlobalFonts.registerFromPath(fontFile, "ProofLabel") ? "ProofLabel" : "sans-serif";
  const cells: [string, Buffer][] = [
    [`BEFORE r${v1.revision} · ${AT.toFixed(2)} s · the circle`, await readFile(path.join(proof, "comment-frame-before.png"))],
    [`BEFORE r${v1.revision} · ${AT.toFixed(2)} s · export`, await extractFramePng(beforeExport, AT, 540)],
    [`BEFORE r${v1.revision} · ${LATER.toFixed(2)} s · export`, await extractFramePng(beforeExport, LATER, 540)],
    [`AFTER r${v2.revision} · ${AT.toFixed(2)} s · same mark`, await readFile(path.join(proof, "comment-frame-after.png"))],
    [`AFTER r${v2.revision} · ${AT.toFixed(2)} s · export`, await extractFramePng(ex.output, AT, 540)],
    [`AFTER r${v2.revision} · ${LATER.toFixed(2)} s · export`, await extractFramePng(ex.output, LATER, 540)],
  ];
  const W = 480;
  const H = 853;
  const LABEL = 44;
  const GAP = 12;
  const sheet = new Canvas(3 * W + 4 * GAP, 2 * (H + LABEL) + 3 * GAP);
  const g = sheet.getContext("2d");
  g.fillStyle = "#16161a";
  g.fillRect(0, 0, sheet.width, sheet.height);
  for (const [i, [label, png]] of cells.entries()) {
    const x = GAP + (i % 3) * (W + GAP);
    const y = GAP + Math.floor(i / 3) * (H + LABEL + GAP);
    g.fillStyle = i < 3 ? "#ff8a3d" : "#c6ff3d";
    g.font = `bold 22px "${family}"`;
    g.fillText(label, x + 4, y + 30);
    g.drawImage(await loadImage(png), x, y + LABEL, W, H);
  }
  const out = path.join(dir, "revision-before-after.jpg");
  await writeFile(out, await sheet.encode("jpeg", 90));
  await writeFile(path.join(proof, "revision-report.json"), JSON.stringify({ ...report, exports: { before: beforeExport, after: ex.output }, before_after: out }, null, 2));
  log(`Before/after: ${out}`);
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
