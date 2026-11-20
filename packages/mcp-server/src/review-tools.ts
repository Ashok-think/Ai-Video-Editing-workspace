/**
 * MCP tools for reference-informed generation and frame comments.
 *
 *   video_from_reference   plan and build an editable video in the reference's style
 *   review_comments        open frame comments as edit requests (what was circled, when, scope)
 *   review_frame           the commented frame with the person's mark drawn on it
 *   review_comment_add     add a comment (for clients without the desktop viewer)
 *   review_apply           apply a change for one comment; out-of-scope operations are rejected
 *
 * review_apply is the only write path for a comment's revision: it checks the
 * scope, applies one revision-checked patch, then renders both revisions with
 * the target layers hidden and reports whether every other pixel and sound
 * stayed the same.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Canvas } from "@napi-rs/canvas";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { Id, Interpretation, PatchOp, ReferenceStyleProfile, ReviewMark, buildEditRequest, findComposition, secondsToTicks, ticksToSeconds, type PatchResult } from "@layerstage/core";
import { planFromReference } from "@layerstage/edits";
import { LocalRenderer, ProjectStore, ReviewStore, analyzeVideo, applyReviewPatch, buildDirectedInStore, extractPalette, fingerprintFrom, measureReferenceProfile, previewReviewPatch, realShots, saveReferenceProfile, verifyPreserved, visualReview } from "@layerstage/engine";

type ToolResult = { content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}
const patchFailure = (r: Exclude<PatchResult, { ok: true }>) => json({ ok: false, reason: r.reason, current_revision: r.current_revision, issues: r.issues }, true);

export const REVIEW_INSTRUCTIONS = `
Frame comments (the person circles something at a frame and writes what to change):
- review_comments lists open comments. Each is an edit request: the words, the frame (seconds and timecode), the circled area, the target layers with their stored JSON, everything else on screen, and the scope you may change. review_frame shows that frame with the person's mark drawn on it.
- Make the change with review_apply (comment_id, base_revision, ops). Ops use the patch engine's shape, for example {"op":"update_node","node_id":"<target>","set":{"text":{"literal":"New words"},"style":{"color":"#ff6a2b"}}}; each request includes example_ops with the target's current values. Only the target layers may change: update_node, set_animations, add_asset, and set_variable for shared copy no other layer uses. Brand tokens, other layers, music and composition settings are rejected and nothing is written. To change words of a text layer that uses shared copy that is also used elsewhere, set the target's text to {"literal": "..."} instead.
- review_apply answers with the revision and a preservation check: every frame rendered with the target hidden, compared with the previous revision. Report it to the person.
References: reference_profile measures a reference video asset into a Reference Style Profile (shots, camera, energy, hook, ending, frames); look at its frames and save your reading with reference_interpret. visual_review renders a video and reports technical problems, repeated compositions, differences from the reference and editorial suggestions. video_from_reference measures a reference video asset (rhythm, colour, main colours; nothing of it is copied) and builds an editable video in that style from your copy, with varied layouts and a list of the choices it made and why.`;

export interface ReviewToolContext {
  current: () => Promise<ProjectStore>;
  actor: () => string;
}

const PREVIEW_MAX = 720;

export function registerReviewTools(server: McpServer, ctx: ReviewToolContext): void {
  const { current, actor } = ctx;

  server.registerTool(
    "video_from_reference",
    {
      title: "Build a video in a reference's style",
      description: "Measure a reference video asset and build a new, fully editable video from your copy in its style: scene lengths follow the reference's shot rhythm, transitions its cut rate, colours its main colours. Every scene uses a different layout (hero, split block, card, stripes, ring, call to action) and entrances and transitions do not repeat back to back. Returns the composition, its scenes, the choices with the measurement behind each, and a variety audit.",
      inputSchema: z.object({
        asset_id: Id.describe("Reference video asset"),
        name: z.string().min(1).max(60).optional(),
        kicker: z.string().min(1).max(60).optional(),
        title: z.string().min(1).max(120),
        points: z.array(z.string().min(1).max(140)).max(5),
        stat: z.object({ value: z.string().min(1).max(12), label: z.string().min(1).max(60) }).optional(),
        cta: z.string().min(1).max(60),
        format: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
        target_seconds: z.number().min(4).max(60).optional(),
        display_font: z.string().max(80).optional(),
        body_font: z.string().max(80).optional(),
        music: z.union([Id, z.literal(false)]).optional(),
        music_volume: z.number().min(0).max(2).optional().describe("Music level; about 0.3 under narration"),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const asset = project.assets[input.asset_id];
        if (!asset || asset.kind !== "video") return json({ ok: false, error: `"${input.asset_id}" is not a video asset` }, true);
        const file = await store.assetPath(input.asset_id);
        const analysis = await analyzeVideo(file, { asset_id: input.asset_id, sha256: asset.sha256 });
        const fp = fingerprintFrom(analysis);
        const palette = await extractPalette(file, { seconds: ticksToSeconds(analysis.duration) });
        const m = fp.measured;
        const plan = planFromReference(
          { shot_seconds: realShots(analysis).map((s) => s.end - s.start), cuts_per_minute: m.cuts_per_minute, motion: m.motion, brightness: m.brightness, contrast: m.contrast, saturation: m.saturation, warmth: m.warmth, starts_dark: m.starts_dark, ends_dark: m.ends_dark, palette },
          input,
        );
        const { result, built, notes } = await buildDirectedInStore(store, plan.input, { actor: actor(), tool: "video_from_reference", message: `Video in the style of ${input.asset_id}` });
        if (!result.ok) return patchFailure(result);
        return json({ ok: true, revision: result.revision, composition_id: built?.composition_id, seconds: built?.seconds, scenes: built?.scenes.map((s, i) => ({ ...s, layout: plan.layouts[i] })), palette_roles: plan.roles, choices: plan.choices, variety_audit: plan.audit, notes: [...notes, ...(built?.notes ?? [])] });
      }),
  );

  server.registerTool(
    "reference_profile",
    {
      title: "Reference Style Profile",
      description:
        "Measures an authorised reference video asset into a Reference Style Profile saved in creative/references/<name>/: every shot with its times, camera movement (push-in, pull-out, pan, tilt, handheld, static, subject motion) with confidence, where detail and empty space sit, black-and-white share, flashes and black frames, energy per quarter, the hook and the ending, audio beats when present, one frame per shot and a contact sheet. These are deterministic measurements. Then look at the frames yourself and add what cannot be measured (typography, collage, cut-outs, depth, devices) with reference_interpret. Nothing of the reference goes into a video.",
      inputSchema: z.object({ asset_id: Id, rights: z.string().max(300).optional().describe("Who may use the reference and how, as the person said") }),
    },
    ({ asset_id, rights }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const asset = project.assets[asset_id];
        if (!asset || asset.kind !== "video") return json({ ok: false, error: `"${asset_id}" is not a video asset` }, true);
        const outDir = path.join(store.dir, "creative", "references", asset_id);
        const profile = await measureReferenceProfile(await store.assetPath(asset_id), { outDir, rights: rights ?? "Reference only (as stated by the person)" });
        const file = await saveReferenceProfile(profile, outDir);
        const m = profile.measured;
        return json({ ok: true, saved: file, frames_folder: path.join(outDir, "frames"), contact_sheet: m.contact_sheet ? path.join(outDir, m.contact_sheet) : null, summary: { shots: m.shots.length, cuts_per_minute: m.cuts_per_minute, shot_seconds: m.shot_seconds, camera_mix: m.camera_mix, energy: m.energy, hook: m.hook, ending: m.ending, events: m.events.filter((e) => e.kind !== "hard-cut"), audio: m.audio }, shots: m.shots.map((s) => ({ index: s.index, start: s.start, end: s.end, camera: s.camera, confidence: s.camera_confidence, frame: s.frame })) });
      }),
  );

  server.registerTool(
    "reference_interpret",
    {
      title: "Add an interpretation to a Reference Style Profile",
      description:
        "Saves what you judged from a reference's frames (typography, hierarchy, composition, collage, cut-outs, masks, depth, transitions, treatment, hook, ending) next to its measurements. Every observation names the frame times it was judged from and a confidence, and says how to adapt it with original material. Kept separate from the measured part.",
      inputSchema: z.object({ asset_id: Id, interpretation: Interpretation }),
    },
    ({ asset_id, interpretation }) =>
      guard(async () => {
        const store = await current();
        const file = path.join(store.dir, "creative", "references", asset_id, "profile.json");
        const profile = ReferenceStyleProfile.parse(JSON.parse(await readFile(file, "utf8")));
        profile.interpretation = interpretation;
        await saveReferenceProfile(profile, path.dirname(file));
        return json({ ok: true, saved: file, observations: interpretation.observations.length, devices: interpretation.devices.length });
      }),
  );

  server.registerTool(
    "visual_review",
    {
      title: "Review a rendered video",
      description:
        "Renders a video composition and reviews the pictures. technical: blank or frozen stretches, text outside the safe zone, too small, too brief to read or low in contrast against the pixels behind it (deterministic). repeated_compositions: scenes that share nearly the same composition. reference: plain differences from a Reference Style Profile (cut rate, shot length, movement, energy shape, first cut). editorial: suggestions with the measurement behind each. No quality or virality scores. Scenes default to the composition's scene clips.",
      inputSchema: z.object({ composition_id: Id, reference_asset_id: Id.optional().describe("A reference whose profile is saved in creative/references/<asset_id>/ (reference_profile)") }),
      annotations: { readOnlyHint: true },
    },
    ({ composition_id, reference_asset_id }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const comp = findComposition(project, composition_id);
        if (!comp || comp.kind !== "video") return json({ ok: false, error: `Unknown video composition "${composition_id}"` }, true);
        const T = 705_600_000;
        const scenes = comp.nodes
          .filter((n) => n.type === "video" && n.timing && n.transform.width >= comp.stage.width * 0.9)
          .map((n) => ({ id: n.node_id, start: n.timing!.start / T, end: (n.timing!.start + n.timing!.duration) / T, name: n.name }))
          .sort((a, b) => a.start - b.start);
        let profile: ReferenceStyleProfile | undefined;
        const pfile = reference_asset_id ? path.join(store.dir, "creative", "references", reference_asset_id, "profile.json") : undefined;
        if (pfile) profile = ReferenceStyleProfile.parse(JSON.parse(await readFile(pfile, "utf8")));
        const review = await visualReview(store.dir, project, composition_id, { scenes, ...(profile ? { profile } : {}), outDir: path.join(store.dir, "creative", "reviews", composition_id) });
        const image = review.contact_sheet ? await readFile(review.contact_sheet) : undefined;
        return {
          content: [
            { type: "text", text: JSON.stringify({ ok: true, ...review }, null, 2) },
            ...(image ? [{ type: "image" as const, data: image.toString("base64"), mimeType: "image/jpeg" }] : []),
          ],
        };
      }),
  );

  server.registerTool(
    "review_comments",
    {
      title: "Read frame comments",
      description: "Comments the person made by circling something at a frame. Each comes as an edit request: instruction, frame time, circled area, target layers (stored JSON and their box at that frame), what else is on screen, the scope you may change and guardrails. Default: open comments.",
      inputSchema: z.object({ status: z.enum(["open", "resolved", "rejected", "all"]).optional(), comment_id: Id.optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ status, comment_id }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const reviews = new ReviewStore(store.dir);
        const comments = comment_id ? [await reviews.get(comment_id)] : await reviews.list(status === "all" ? undefined : (status ?? "open"));
        return json({
          revision: project.revision,
          comments: comments.map((c) => (c.status === "open" ? { status: c.status, request: buildEditRequest(project, c) } : { status: c.status, comment_id: c.comment_id, text: c.text, composition_id: c.composition_id, seconds: ticksToSeconds(c.tick), targets: c.targets, resolution: c.resolution })),
        });
      }),
  );

  server.registerTool(
    "review_frame",
    {
      title: "See a commented frame",
      description: `The frame a comment was made on, rendered from the current revision, with the person's mark drawn in magenta (at most ${PREVIEW_MAX}px wide).`,
      inputSchema: z.object({ comment_id: Id }),
      annotations: { readOnlyHint: true },
    },
    ({ comment_id }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const c = await new ReviewStore(store.dir).get(comment_id);
        const png = await renderMarkedFrame(store.dir, project, c.composition_id, c.tick, c.mark.points, c.mark.kind);
        return { content: [{ type: "text", text: `${c.composition_id} at ${ticksToSeconds(c.tick).toFixed(3)} s, revision ${project.revision}: "${c.text}"` }, { type: "image", data: png.toString("base64"), mimeType: "image/png" }] };
      }),
  );

  server.registerTool(
    "review_comment_add",
    {
      title: "Add a frame comment",
      description: "Circle something at a frame and say what should change. mark.points are stage pixels of the composition; kind circle (closed loop), freehand or box (two corners). Returns the comment, the layers it resolved to and the candidates.",
      inputSchema: z.object({ composition_id: Id, time_seconds: z.number().min(0).max(3600), mark: ReviewMark, text: z.string().min(1).max(2000), targets: z.array(Id).max(20).optional() }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const { comment, candidates } = await new ReviewStore(store.dir).add(project, { composition_id: input.composition_id, tick: secondsToTicks(input.time_seconds), mark: input.mark, text: input.text, author: { kind: "agent", name: actor() }, ...(input.targets ? { targets: input.targets } : {}) });
        return json({ ok: true, comment, candidates: candidates.slice(0, 8) });
      }),
  );

  server.registerTool(
    "review_apply",
    {
      title: "Apply the change for a frame comment",
      description: 'Apply operations for one open comment as one revision-checked patch. Each op has the patch engine\'s shape, for example {"op":"update_node","node_id":"<target>","set":{"text":{"literal":"New words"},"style":{"color":"#ff6a2b"}}}; review_comments gives example_ops with the target\'s current values. Only the comment\'s target layers may change (update_node, set_animations, add_asset, set_variable for copy only they use). A patch that changes nothing is refused and the comment stays open. Anything else is rejected and nothing is written. Marks the comment resolved and returns the diff, the inverse patch for undo and a preservation check that renders every frame with the target hidden and compares it with the previous revision.',
      inputSchema: z.object({ comment_id: Id, base_revision: z.number().int().nonnegative(), ops: z.array(PatchOp).min(1).max(100), summary: z.string().max(1000).optional() }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const reviews = new ReviewStore(store.dir);
        const request = { comment_id: input.comment_id, base_revision: input.base_revision, ops: input.ops as never, actor: actor().slice(0, 100), ...(input.summary ? { summary: input.summary } : {}) };
        const comment = await reviews.get(input.comment_id);
        if (comment.approval_required) {
          const proposed = previewReviewPatch(await store.reload(), comment, request);
          if (!proposed.ok) return proposed.reason === "patch_failed" ? patchFailure(proposed.result) : json(proposed, true);
          const { comment_id: _commentId, ...proposal } = request;
          const saved = await reviews.saveProposal(comment.comment_id, proposal);
          return json({ ok: true, status: "pending_approval", comment: saved, diff: proposed.result.diff });
        }
        const r = await applyReviewPatch(store, reviews, request);
        if (!r.ok) {
          if (r.reason === "patch_failed") return patchFailure(r.result);
          return json(r, true);
        }
        const preserved = await verifyPreserved(store.dir, r.before, r.result.project, r.comment.composition_id, r.comment.targets);
        return json({ ok: true, revision: r.result.revision, comment: r.comment, diff: r.result.diff, inverse_patch: r.result.inverse, preservation: preserved });
      }),
  );
}

/** Renders a frame and draws a mark on it, scaled to at most PREVIEW_MAX wide. */
export async function renderMarkedFrame(projectDir: string, project: import("@layerstage/core").Project, compositionId: string, tick: number, points: [number, number][], kind: import("@layerstage/core").ReviewMark["kind"]): Promise<Buffer> {
  const comp = findComposition(project, compositionId);
  if (!comp) throw new Error(`Unknown composition "${compositionId}"`);
  const renderer = new LocalRenderer(projectDir);
  let out: Canvas;
  try {
    await renderer.prepare(project);
    const frame = await renderer.renderFrame(project, compositionId, tick);
    const scale = Math.min(1, PREVIEW_MAX / frame.width);
    out = new Canvas(Math.round(frame.width * scale), Math.round(frame.height * scale));
    const g = out.getContext("2d");
    g.drawImage(frame, 0, 0, out.width, out.height);
    g.strokeStyle = "#ff2bd6";
    g.lineWidth = Math.max(3, 8 * scale);
    g.lineJoin = "round";
    g.lineCap = "round";
    g.beginPath();
    if (kind === "box") {
      const [a, b] = [points[0]!, points.at(-1)!];
      g.rect(Math.min(a[0], b[0]) * scale, Math.min(a[1], b[1]) * scale, Math.abs(b[0] - a[0]) * scale, Math.abs(b[1] - a[1]) * scale);
    } else if (kind === "pin" || kind === "select") {
      g.arc(points[0]![0] * scale, points[0]![1] * scale, 9, 0, Math.PI * 2);
    } else {
      points.forEach(([x, y], i) => (i ? g.lineTo(x * scale, y * scale) : g.moveTo(x * scale, y * scale)));
      if (kind === "circle") g.closePath();
      if (kind === "arrow") {
        const [tail, tip] = [points[0]!, points.at(-1)!];
        const a = Math.atan2(tip[1] - tail[1], tip[0] - tail[0]);
        for (const offset of [-0.55, 0.55]) {
          g.moveTo(tip[0] * scale, tip[1] * scale);
          g.lineTo(tip[0] * scale - 15 * Math.cos(a + offset), tip[1] * scale - 15 * Math.sin(a + offset));
        }
      }
    }
    g.stroke();
  } finally {
    renderer.dispose();
  }
  return out.encode("png");
}
