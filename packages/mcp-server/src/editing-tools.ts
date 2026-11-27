import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { TICKS_PER_SECOND, findComposition, type Asset, type PatchOp } from "@layerstage/core";
import { CUT_KINDS, findCuts } from "@layerstage/edits";
import { cutOps, keyGreenScreen, subjectBox, LOOK_PRESETS, matchLook, measureLook, MUSIC_MOODS, writeMusicBed, cleanVoice, loadSpeechTimeline, probeMedia, voicedRegions, type ProjectStore } from "@layerstage/engine";

export const EDITING_INSTRUCTIONS = `
For talking-head clips, import or transcribe the speech first. Use speech_cut_plan to review filler, retake and pause cuts and cut_apply to update the clip and its captions in one undoable edit. Use green_screen_key for a transparent video asset, look_match for a measured grade, voice_clean for a separate cleaned WAV, and music_bed for an original track with beat times. Use media_add to place the new assets.`;

const Id = z.string().min(1).max(64);
const TimelineId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const Seconds = z.number().min(0).max(36000);
const Range = z.tuple([Seconds, Seconds]).refine(([a, b]) => a < b, "Range end must follow its start.");
function json(value: unknown, failed = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], ...(failed ? { isError: true } : {}) };
}
async function guard(run: () => Promise<ReturnType<typeof json>>) {
  try {
    return await run();
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, true);
  }
}
function assetOf(store: ProjectStore, id: string, kinds: Asset["kind"][]) {
  const asset = store.project.assets[id];
  if (!asset || !kinds.includes(asset.kind)) throw new Error(`"${id}" must be a project asset of type ${kinds.join(" or ")}.`);
  return asset;
}
async function measuredTimeline(store: ProjectStore, id: string, asset: Asset) {
  const timeline = await loadSpeechTimeline(store.dir, id);
  if (timeline.timing !== "measured" || !timeline.words.length) throw new Error("Import a transcript with measured word times for this asset.");
  if (timeline.audio.sha256 ? timeline.audio.sha256 !== asset.sha256 : timeline.audio.path !== asset.path) throw new Error("The speech timeline belongs to a different asset.");
  if (timeline.validation && !timeline.validation.ok) throw new Error("The speech timeline failed validation against this audio. Check its timing before using it.");
  return timeline;
}
async function withTemp(run: (dir: string) => Promise<ReturnType<typeof json>>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-derived-"));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function registerEditingTools(server: McpServer, { current, actor }: { current: () => Promise<ProjectStore>; actor: () => string }) {
  server.registerTool("speech_cut_plan", {
    description: "Suggest cuts from a saved speech timeline. Returns source ranges to keep and the evidence for each cut.",
    inputSchema: z.object({ asset_id: Id, timeline_id: TimelineId, kinds: z.array(z.enum(CUT_KINDS)).max(4).optional(), min_confidence: z.number().min(0).max(1).optional() }),
    annotations: { readOnlyHint: true },
  }, (args) => guard(async () => {
    const store = await current();
    const project = await store.reload();
    const asset = assetOf(store, args.asset_id, ["audio", "video"]);
    const timeline = await measuredTimeline(store, args.timeline_id, asset);
    const duration = asset.duration === undefined ? timeline.audio.duration : asset.duration / TICKS_PER_SECOND;
    const voiced = await voicedRegions(await store.assetPath(args.asset_id), { maxSeconds: duration });
    return json({ ok: true, revision: project.revision, asset_id: args.asset_id, timeline_id: args.timeline_id,
      ...findCuts(timeline.words, voiced, { duration, ...(args.kinds ? { kinds: args.kinds } : {}), ...(args.min_confidence !== undefined ? { minConfidence: args.min_confidence } : {}) }),
    });
  }));

  server.registerTool("cut_apply", {
    description: "Apply reviewed keep ranges in source seconds to one video clip. Ripple later layers and sync linked audio and captions in one undoable patch.",
    inputSchema: z.object({ composition_id: Id, node_id: Id, keep: z.array(Range).min(1).max(150),
      timeline_id: TimelineId.optional(), ripple: z.boolean().optional(), captions: z.boolean().optional(), base_revision: z.number().int().nonnegative().optional() }),
  }, (args) => guard(async () => {
    const store = await current();
    const project = await store.reload();
    const node = findComposition(project, args.composition_id)?.nodes.find((n) => n.node_id === args.node_id);
    if (node?.type !== "video") throw new Error("Choose a video layer in the specified composition.");
    if (args.base_revision !== undefined && args.base_revision !== project.revision) throw new Error("The project has changed. Review the cut again at its current revision.");
    const timeline = args.timeline_id ? await measuredTimeline(store, args.timeline_id, assetOf(store, node.asset_id, ["video"])) : undefined;
    const { ops, message, ...report } = cutOps({ project }, args.composition_id, args.node_id, args.keep, {
      ...(args.ripple !== undefined ? { ripple: args.ripple } : {}),
      ...(args.captions !== undefined ? { captions: args.captions } : {}),
      ...(timeline ? { words: timeline.words } : {}),
    });
    if (!ops.length) return json({ ok: true, revision: project.revision, ...report });
    const result = await store.apply({ base_revision: report.base_revision, actor: actor(), message, ops });
    return result.ok ? json({ ok: true, ...report, revision: result.revision, inverse_patch: result.inverse }) : json(result, true);
  }));

  server.registerTool("green_screen_key", {
    description: "Key a project video to a new transparent VP9 WebM. Optionally measure subject position.",
    inputSchema: z.object({ asset_id: Id, color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      similarity: z.number().min(0.01).max(0.5).optional(), track_subject: z.boolean().optional() }),
  }, (args) => guard(() => withTemp(async (dir) => {
    const store = await current();
    await store.reload();
    const asset = assetOf(store, args.asset_id, ["video"]);
    const output = path.join(dir, "keyed.webm");
    const { output: _output, ...key } = await keyGreenScreen(await store.assetPath(args.asset_id), output, {
      ...(args.color !== undefined ? { color: args.color } : {}), ...(args.similarity !== undefined ? { similarity: args.similarity } : {}),
    });
    const track = args.track_subject ? await subjectBox(output, { maxSamples: 120 }) : undefined;
    const media = await probeMedia(output);
    const asset_id = `key-${randomUUID()}`;
    const result = await store.importAsset(output, { asset_id, kind: "video", mime: "video/webm", width: key.width, height: key.height, duration: media.duration,
      has_audio: Boolean(media.audio), ...(asset.license ? { license: asset.license } : {}), actor: actor(), message: `Key screen on ${args.asset_id}` });
    return result.ok ? json({ ok: true, asset_id, revision: result.revision, ...key, ...(track ? { track } : {}) }) : json(result, true);
  })));

  server.registerTool("look_match", {
    description: "Measure selected image or video layers and suggest editable colour adjustments. Set apply to true to apply the adjustments.",
    inputSchema: z.object({ composition_id: Id, node_ids: z.array(Id).min(1).max(20),
      preset: z.enum(LOOK_PRESETS.map((p) => p.id)).default("neutral"), reference_asset_id: Id.optional(), apply: z.boolean().optional() }),
  }, (args) => guard(async () => {
    const store = await current();
    const project = await store.reload();
    const comp = findComposition(project, args.composition_id);
    const ids = [...new Set(args.node_ids)];
    const samples = [];
    for (const id of ids) {
      const n = comp?.nodes.find((node) => node.node_id === id);
      if (n?.type !== "image" && n?.type !== "video") throw new Error(`"${id}" must be an image or video layer in the specified composition.`);
      const start = n.type === "video" ? (n.source_start ?? 0) / TICKS_PER_SECOND : 0;
      const seconds = n.type === "video" && n.timing ? n.timing.duration / TICKS_PER_SECOND : undefined;
      samples.push(await measureLook(await store.assetPath(n.asset_id), seconds === undefined ? {} : { start, end: start + seconds }));
    }
    let target: Parameters<typeof matchLook>[1] = args.preset;
    if (args.reference_asset_id) {
      assetOf(store, args.reference_asset_id, ["image", "video"]);
      target = await measureLook(await store.assetPath(args.reference_asset_id));
    }
    const matched = matchLook(samples, target);
    const corrections = matched.corrections.map(({ file: _file, index, ...correction }) => ({ node_id: ids[index]!, ...correction }));
    const report = { target: matched.target, corrections };
    if (!args.apply) return json({ ok: true, revision: project.revision, ...report });
    const ops: PatchOp[] = corrections.map(({ node_id, adjust }) => ({ op: "update_node", node_id, set: { adjust } }));
    const result = await store.apply({ base_revision: project.revision, actor: actor(), message: "Match clip colours", ops });
    return result.ok ? json({ ok: true, revision: result.revision, inverse_patch: result.inverse, ...report }) : json(result, true);
  }));

  server.registerTool("music_bed", {
    description: "Generate an original music bed as a project audio asset and return its beat grid.",
    inputSchema: z.object({ seconds: z.number().min(3).max(180), mood: z.enum(MUSIC_MOODS.map((m) => m.id)).optional(),
      bpm: z.number().min(60).max(180).optional(), seed: z.number().int().min(0).max(1000000).optional(), stinger: Seconds.optional() }),
  }, (args) => guard(() => withTemp(async (dir) => {
    const store = await current();
    const { seconds, mood, bpm, seed, stinger } = args;
    const output = path.join(dir, "music-bed.wav");
    const grid = await writeMusicBed(output, { seconds, ...(mood !== undefined ? { mood } : {}), ...(bpm !== undefined ? { bpm } : {}),
      ...(seed !== undefined ? { seed } : {}), ...(stinger !== undefined ? { stinger } : {}) });
    const asset_id = `music-${randomUUID()}`;
    const result = await store.importAsset(output, { asset_id, kind: "audio", mime: "audio/wav", duration: Math.round(grid.seconds * TICKS_PER_SECOND),
      license: { name: "CC0-1.0" }, actor: actor(), message: `Make ${grid.mood} music bed` });
    return result.ok ? json({ ok: true, asset_id, revision: result.revision, grid }) : json(result, true);
  })));

  server.registerTool("voice_clean", {
    description: "Clean speech and add a loudness-normalized WAV when measured speech survives the cleanup.",
    inputSchema: z.object({ asset_id: Id, timeline_id: TimelineId.optional(), target_lufs: z.number().min(-24).max(-12).optional() }),
  }, (args) => guard(() => withTemp(async (dir) => {
    const store = await current();
    await store.reload();
    const asset = assetOf(store, args.asset_id, ["audio", "video"]);
    const timeline = args.timeline_id ? await measuredTimeline(store, args.timeline_id, asset) : undefined;
    const output = path.join(dir, "cleaned.wav");
    const { input: _input, output: _output, ...cleaned } = await cleanVoice(await store.assetPath(args.asset_id), output, {
      ...(timeline ? { timeline } : {}), ...(args.target_lufs !== undefined ? { targetLufs: args.target_lufs } : {}),
    });
    if (!cleaned.accepted) return json({ ok: false, ...cleaned }, true);
    const asset_id = `voice-${randomUUID()}`;
    const media = await probeMedia(output);
    const result = await store.importAsset(output, { asset_id, kind: "audio", mime: "audio/wav", duration: media.duration,
      ...(asset.license ? { license: asset.license } : {}), actor: actor(), message: `Clean voice from ${args.asset_id}` });
    return result.ok ? json({ ok: true, asset_id, revision: result.revision, ...cleaned }) : json(result, true);
  })));
}
