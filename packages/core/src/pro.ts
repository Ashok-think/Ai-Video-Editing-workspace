/**
 * Pro production jobs: what LayerStage asks a connected coding agent to make,
 * and the record of what it really did.
 *
 * The target is a contract. Every generation tool receives it, and a package
 * that does not match it (another aspect ratio, size, frame rate or length)
 * is refused instead of being imported into a different composition.
 *
 * Files (inside the project):
 *   creative/pro/<job_id>.json         the job, written by the app
 *   creative/pro/<job_id>.trace.jsonl  every LayerStage tool call during the job, written by the MCP server
 */
import { z } from "zod";
import { Id } from "./schema.ts";

export const PRO_DIR = "creative/pro";
export const PRO_JOB_FORMAT = "layerstage.pro-job";

export const PRO_ASPECTS = ["9:16", "16:9", "4:5", "1:1"] as const;
export type ProAspect = (typeof PRO_ASPECTS)[number];

/** Pixel size for each aspect ratio. */
export const ASPECT_SIZES: Record<ProAspect, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "1:1": { width: 1080, height: 1080 },
};

/** Where the video is going; changes captions, safe zones and the call to action. */
export const PRO_OUTPUTS = ["instagram_reel", "youtube_short", "tiktok", "youtube", "feed_post", "general"] as const;
export type ProOutput = (typeof PRO_OUTPUTS)[number];

/** Creative strategies (the Create with AI formats an agent can produce). */
export const PRO_CATEGORIES = ["reel_short", "cinematic_montage", "kinetic_typography", "talking_head", "faceless_explainer", "product_ad", "youtube_long", "edit_from_reference", "creative_brief"] as const;
export type ProCategory = (typeof PRO_CATEGORIES)[number];

export const ProTarget = z.strictObject({
  /** The composition the result goes into. With new_composition, it is created by the import. */
  composition_id: Id,
  new_composition: z.boolean(),
  aspect: z.enum(PRO_ASPECTS),
  width: z.number().int().min(16).max(4096),
  height: z.number().int().min(16).max(4096),
  fps: z.number().int().min(1).max(60),
  duration_seconds: z.number().min(1).max(600),
  category: z.enum(PRO_CATEGORIES),
  output: z.enum(PRO_OUTPUTS),
});
export type ProTarget = z.infer<typeof ProTarget>;

export const ProBrief = z.strictObject({
  topic: z.string().max(200).optional(),
  /** The person's own words. */
  prompt: z.string().min(1).max(20000),
  mood: z.string().max(60).optional(),
  audience: z.string().max(200).optional(),
  goal: z.string().max(300).optional(),
  /** Reference links the person gave. They are only analysed if they can really be opened. */
  reference_urls: z.array(z.string().max(1000)).max(10).optional(),
  /** Project assets that are reference videos: analysed with reference_analyze, never placed in the video. */
  reference_assets: z.array(Id).max(10).optional(),
  /** A trained studio style the person picked (studio_styles id). */
  style: z.string().trim().min(1).max(60).optional(),
  /** What the person wants to hear, decided before the job starts (audioIntent in @layerstage/edits). */
  audio: z.strictObject({ narration: z.enum(["script", "write", "own", "none"]), music: z.boolean(), sfx: z.boolean(), own_audio: z.array(Id).max(10).optional() }).optional(),
});
export type ProBrief = z.infer<typeof ProBrief>;

const ModelSelection = z.strictObject({ model: z.string().max(200).optional(), effort: z.string().max(200).optional() });
const ProModel = z.strictObject({
  requested: ModelSelection,
  active: ModelSelection.optional(),
  session_id: z.string().max(240).optional(),
});

const DirectionId = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/);
const StudioDirection = z.strictObject({
  id: DirectionId.refine((id) => id !== "auto"),
  title: z.string().trim().min(1).max(80),
  concept: z.string().trim().min(1).max(500),
  pacing: z.string().trim().min(1).max(180),
  preview_scene: DirectionId,
  /** The narration this direction would use, when the agent wrote one for the person to approve. */
  script: z.string().trim().min(1).max(3000).optional(),
  /** The trained style it follows (studio_styles id). */
  style: z.string().trim().min(1).max(60).optional(),
});
export const StudioDirections = z.strictObject({
  directions: z.tuple([StudioDirection, StudioDirection]),
  recommended: DirectionId,
  question: z.strictObject({ prompt: z.string().trim().min(1).max(220), options: z.array(z.string().trim().min(1).max(90)).min(2).max(4) }).optional(),
}).refine(({directions: [a, b], recommended}) => a.id !== b.id && a.preview_scene !== b.preview_scene && [a.id, b.id].includes(recommended));
export const StudioDecision = z.strictObject({ direction: DirectionId, answer: z.string().trim().min(1).max(90).optional() });
export type StudioDecision = z.infer<typeof StudioDecision>;

export const ProJob = z.strictObject({
  format: z.literal(PRO_JOB_FORMAT),
  version: z.literal(1),
  job_id: z.string().regex(/^pro-[a-z0-9-]{4,60}$/),
  mode: z.literal("pro"),
  status: z.enum(["running", "paused", "succeeded", "failed", "cancelled"]),
  /** The agent that produces it ("codex", "claude", ...). */
  agent: z.string().max(80),
  model: ProModel.optional(),
  collaboration: z.strictObject({
    stage: z.enum(["planning", "approved"]),
    storyboard: z.string().max(12000).optional(),
    direction: z.string().max(2000).optional(),
    options: StudioDirections.optional(),
    decision: StudioDecision.optional(),
  }).optional(),
  variant: z.strictObject({
    group: z.string().max(80),
    index: z.number().int().min(1).max(3),
    count: z.number().int().min(2).max(3),
  }).optional(),
  created_at: z.string(),
  updated_at: z.string(),
  target: ProTarget,
  brief: ProBrief,
  /** Project assets the person offered (any may be left out by the agent). */
  assets: z.array(Id).max(400),
  result: z
    .strictObject({
      composition_id: Id,
      production_id: z.string().max(120),
      creative_scenes: z.number().int().min(0),
      techniques: z.array(z.string().max(60)).max(40),
    })
    .optional(),
  error: z.string().max(2000).optional(),
});
export type ProJob = z.infer<typeof ProJob>;

export interface ProTraceEntry {
  at: string;
  tool: string;
  ok: boolean;
  ms: number;
  /** Short, human-readable outcome ("refused: Pro production is active", "imported pro-x with 2 creative scenes"). */
  detail?: string;
  /** Set by production_import on success. */
  imported?: { composition_id: string; production_id: string; creative_scenes: number; techniques: string[] };
}

/** Tools that build a whole video natively. During a Pro job they refuse, so the native pipeline is never passed off as Pro. */
export const NATIVE_BUILDERS = ["video_build", "video_from_reference", "storyboard_create", "director_create", "director_replan", "cinematic_edit", "composition_animate"] as const;
export const PRO_TOOLS = [
  "production_workspace", "production_write_file", "production_add_media", "production_render_scene", "production_import", "production_techniques", "reference_analyze", "reference_profile", "reference_interpret", "audio_review", "preview_sheet", "visual_review",
  // Studio tools a Pro job may use: the reel fast path, the skills and the Quality Director, speech, sound, motion and media.
  "studio_templates", "studio_reel_plan", "studio_reel_build", "studio_skills", "studio_styles", "studio_pipeline", "studio_quality_review",
  "speech_timeline_import", "speech_transcribe", "speech_captions", "speech_semantic", "subshot_plan",
  "sound_library_index", "sound_plan", "sound_ducking", "sound_verify_sync", "earshot_status", "earshot_make",
  "motion_kit", "motion_kit_install", "music_bed", "speech_cut_plan", "cut_apply", "green_screen_key", "look_match", "voice_clean",
  "media_search", "media_fetch", "poster_layouts", "poster_build", "poster_review", "poster_revise", "poster_inspect", "poster_reference", "render_preview",
] as const;

/** Builds the target for an aspect ratio; the size follows the ratio. */
export function proTarget(input: { composition_id: string; new_composition?: boolean; aspect: ProAspect; duration_seconds: number; fps?: number; category: ProCategory; output?: ProOutput }): ProTarget {
  const size = ASPECT_SIZES[input.aspect];
  return ProTarget.parse({
    composition_id: input.composition_id,
    new_composition: input.new_composition ?? false,
    aspect: input.aspect,
    ...size,
    fps: input.fps ?? 30,
    duration_seconds: Math.round(input.duration_seconds * 100) / 100,
    category: input.category,
    output: input.output ?? (input.aspect === "9:16" ? "instagram_reel" : input.aspect === "16:9" ? "youtube" : "feed_post"),
  });
}

/** The aspect ratio of a size, if it is one of the four. */
export function aspectOf(width: number, height: number): ProAspect | undefined {
  return PRO_ASPECTS.find((a) => Math.abs(ASPECT_SIZES[a].width / ASPECT_SIZES[a].height - width / height) < 0.01);
}

/** Every way a package (or a composition) differs from the target. Empty when it matches. */
export function targetMismatches(target: ProTarget, got: { width: number; height: number; fps: number; duration_seconds: number }): string[] {
  const out: string[] = [];
  if (got.width !== target.width || got.height !== target.height) out.push(`size is ${got.width}×${got.height}, the target is ${target.width}×${target.height} (${target.aspect})`);
  if (got.fps !== target.fps) out.push(`frame rate is ${got.fps} fps, the target is ${target.fps} fps`);
  if (Math.abs(got.duration_seconds - target.duration_seconds) > 0.05) out.push(`length is ${got.duration_seconds} s, the target is ${target.duration_seconds} s`);
  return out;
}

/** What a trace says the agent really did. */
export function summarizeTrace(entries: ProTraceEntry[]): {
  tools: string[];
  pro_tools_used: string[];
  native_builders_tried: string[];
  scenes_rendered: number;
  imported?: NonNullable<ProTraceEntry["imported"]>;
  last_error?: string;
} {
  const ok = entries.filter((e) => e.ok);
  const imported = [...entries].reverse().find((e) => e.ok && e.imported)?.imported;
  const lastError = [...entries].reverse().find((e) => !e.ok)?.detail;
  return {
    tools: [...new Set(entries.map((e) => e.tool))],
    pro_tools_used: [...new Set(ok.map((e) => e.tool).filter((t) => (PRO_TOOLS as readonly string[]).includes(t)))],
    native_builders_tried: [...new Set(entries.map((e) => e.tool).filter((t) => (NATIVE_BUILDERS as readonly string[]).includes(t)))],
    scenes_rendered: ok.filter((e) => e.tool === "production_render_scene").length,
    ...(imported ? { imported } : {}),
    ...(lastError ? { last_error: lastError } : {}),
  };
}
