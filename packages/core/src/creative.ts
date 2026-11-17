/**
 * Creative data of the AI Director: the brief, jobs, media analysis,
 * reference fingerprints, the creative plan and QA reports.
 *
 * These live next to project.json in the project's `creative/` folder, never
 * inside it, so project.json keeps the strict v1 schema and opens exactly as
 * before. Every document has a `schema_version`; objects are strict, so a
 * misspelled field is an error. All times are integer ticks.
 */
import { z } from "zod";
import { canonicalJson } from "./hash.ts";
import { Id } from "./schema.ts";
import { MAX_DURATION_TICKS } from "./time.ts";

export const CREATIVE_FORMATS = [
  "reel_short",
  "cinematic_montage",
  "kinetic_typography",
  "talking_head",
  "faceless_explainer",
  "youtube_long",
  "product_ad",
  "edit_from_reference",
  "blank_manual",
] as const;
export type CreativeFormat = (typeof CREATIVE_FORMATS)[number];

const Ticks = z.number().int().min(0).max(MAX_DURATION_TICKS);
const Iso = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/, "must be a UTC ISO timestamp");
const Unit = z.number().min(0).max(1);
const Version = z.literal(1);

export const CreativeMediaRef = z.strictObject({
  asset_id: Id,
  kind: z.enum(["video", "audio", "image"]),
  original_name: z.string().max(260),
  /** What the person said about the clip (tags), used instead of guessing what it shows. */
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
});

export const CreativeBrief = z.strictObject({
  schema_version: Version,
  format: z.enum(CREATIVE_FORMATS),
  name: z.string().max(200),
  topic: z.string().max(200),
  prompt: z.string().max(20000),
  aspect: z.enum(["9:16", "4:5", "1:1", "16:9"]),
  duration_seconds: z.number().int().min(1).max(3600),
  audience: z.string().max(200),
  goal: z.string().max(300),
  mood: z.string().max(60),
  camera_mode: z.enum(["on-camera", "faceless", "mixed"]),
  pacing: z.enum(["slow", "medium", "fast"]),
  script_priority: z.enum(["verbatim", "guide", "write"]),
  language: z.string().max(40),
  /** "director" is the built-in offline pipeline; otherwise an agent id from Settings. */
  agent: z.string().min(1).max(80),
  research: z.boolean(),
  budget: z.enum(["local", "agent", "api"]),
  spending_limit_usd: z.number().min(0.01).max(10000).optional(),
  outputs: z.number().int().min(1).max(4),
  media: z.array(CreativeMediaRef).max(200),
  music_asset_id: Id.optional(),
  reference_asset_id: Id.optional(),
  /** Reference features the person switched off (ids from the fingerprint). */
  reference_disabled: z.array(z.string().max(40)).max(40).optional(),
  created_at: Iso,
});

export const JOB_STATUSES = ["queued", "running", "paused", "cancelled", "failed", "interrupted", "succeeded"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JobStep = z.strictObject({
  name: z.string().min(1).max(60),
  status: z.enum(["pending", "running", "done", "failed"]),
  input_hash: z.string().max(80).optional(),
  started_at: Iso.optional(),
  finished_at: Iso.optional(),
  /** One line of what the step really did, for the Production panel. */
  detail: z.string().max(2000).optional(),
  revision: z.number().int().nonnegative().optional(),
});

export const CreativeJob = z.strictObject({
  schema_version: Version,
  job_id: z.string().regex(/^job-[a-z0-9-]{6,64}$/),
  type: z.enum(["director_build", "director_rebuild", "qa_review"]),
  status: z.enum(JOB_STATUSES),
  history: z.array(z.strictObject({ status: z.enum(JOB_STATUSES), at: Iso })).min(1).max(500),
  steps: z.array(JobStep).max(40),
  /** Project revisions the job's patches produced, in order. */
  revisions: z.array(z.number().int().nonnegative()).max(1000),
  error: z.strictObject({ step: z.string().max(60), message: z.string().max(4000), input_hash: z.string().max(80), at: Iso }).optional(),
  warnings: z.array(z.string().max(1000)).max(200),
  idempotency_key: z.string().max(120).optional(),
  inputs_hash: z.string().max(80),
  composition_id: Id.optional(),
  created_at: Iso,
});

/** One shot found in a clip, with measured numbers only. */
export const ShotCandidate = z.strictObject({
  shot_id: z.string().regex(/^[a-z][a-z0-9_-]{0,80}$/),
  asset_id: Id,
  start: Ticks,
  end: Ticks,
  /** Thumbnail file in creative/thumbs/. */
  thumb: z.string().regex(/^thumbs\/[A-Za-z0-9._-]{1,120}$/).optional(),
  /** 0–1 measures from sampled frames. */
  brightness: Unit,
  contrast: Unit,
  sharpness: Unit,
  saturation: Unit,
  /** Warm (positive) or cool (negative), -1 to 1. */
  warmth: z.number().min(-1).max(1),
  motion: Unit,
  /** Share of sampled frames that are near black (luma under 0.04): flicker, film leader, dark gaps. */
  dark_share: Unit.optional(),
  /** How strongly the picture changed at the cut into this shot (0–1). */
  cut_strength: Unit,
  tags: z.array(z.string().min(1).max(40)).max(20),
  /** Only when a vision model or the person described it. Never guessed. */
  description: z.string().max(500).optional(),
  description_source: z.enum(["person", "vision_model"]).optional(),
});

export const AudioAnalysis = z.strictObject({
  bpm: z.number().min(0).max(400),
  beats: z.array(Ticks).max(20000),
  strong_beats: z.array(Ticks).max(20000),
  peak_dbfs: z.number().min(-200).max(20),
  rms_dbfs: z.number().min(-200).max(20),
  clipped_samples: z.number().int().nonnegative(),
  silences: z.array(z.strictObject({ start: Ticks, end: Ticks })).max(2000),
  /** Loudness every half second, 0–1, for a waveform. */
  envelope: z.array(Unit).max(8000),
});

export const MediaAnalysis = z.strictObject({
  schema_version: Version,
  asset_id: Id,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(["video", "audio", "image"]),
  duration: Ticks,
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Frames sampled per second for the measurements. */
  sample_fps: z.number().positive().max(60),
  frames_inspected: z.number().int().nonnegative(),
  shots: z.array(ShotCandidate).max(2000),
  audio: AudioAnalysis.optional(),
  /** How each number was measured, for the Director view. */
  methods: z.array(z.string().max(300)).max(20),
  analyzed_at: Iso,
});

export const ReferenceFeature = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/),
  label: z.string().max(80),
  value: z.string().max(200),
  enabled: z.boolean(),
});

export const ReferenceFingerprint = z.strictObject({
  schema_version: Version,
  asset_id: Id,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  duration: Ticks,
  measured: z.strictObject({
    shots: z.number().int().nonnegative(),
    cuts_per_minute: z.number().min(0).max(2000),
    shot_seconds: z.strictObject({ min: z.number().min(0), median: z.number().min(0), mean: z.number().min(0), max: z.number().min(0) }),
    first_shot_seconds: z.number().min(0),
    last_shot_seconds: z.number().min(0),
    /** Shot length shortens (negative) or lengthens over the video, seconds per shot. */
    pace_trend: z.number(),
    motion: Unit,
    brightness: Unit,
    contrast: Unit,
    saturation: Unit,
    warmth: z.number().min(-1).max(1),
    starts_dark: z.boolean(),
    ends_dark: z.boolean(),
    bpm: z.number().min(0).max(400).nullable(),
    /** Share of cuts within 80 ms of a beat, when the reference has music. */
    beat_sync: Unit.nullable(),
  }),
  features: z.array(ReferenceFeature).max(40),
  /** What this analyzer cannot measure, said plainly. */
  not_measured: z.array(z.string().max(200)).max(20),
  analyzed_at: Iso,
});

export const ScoreParts = z.strictObject({
  relevance: Unit,
  quality: Unit,
  /** Null when no subject detector ran: unknown, not zero. */
  subject: Unit.nullable(),
  story: Unit,
  hook: Unit,
  continuity: Unit,
  music: Unit,
  repetition_penalty: Unit,
});

export const BEATS = ["hook", "context", "development", "payoff", "cta"] as const;

export const StoryboardShot = z.strictObject({
  index: z.number().int().nonnegative(),
  beat: z.enum(BEATS),
  shot_id: z.string().max(81).optional(),
  asset_id: Id.optional(),
  source_start: Ticks,
  duration: Ticks,
  thumb: z.string().max(130).optional(),
  text: z.string().max(300).optional(),
  kicker: z.string().max(80).optional(),
  role: z.string().max(20).optional(),
  enter: z.string().max(40).optional(),
  loop: z.string().max(40).optional(),
  move: z.enum(["push-in", "pull-out", "drift", "none"]).optional(),
  transition: z.string().max(20),
  sfx: z.array(z.strictObject({ sound: z.string().max(40), at: z.number().min(0).max(60), volume: z.number().min(0).max(2), why: z.string().max(120) })).max(6),
  score: z.number().min(0).max(1).optional(),
  reason: z.string().max(400),
});

export const HookProposal = z.strictObject({
  hook_id: z.string().max(40),
  kind: z.enum(["question", "bold_claim", "visual_reveal", "problem_payoff", "contrast", "number"]),
  text: z.string().max(200),
  shot_id: z.string().max(81).optional(),
  scores: z.strictObject({ relevance: Unit, clarity: Unit, footage: Unit, visual_strength: Unit, total: Unit }),
  chosen: z.boolean(),
});

export const CreativePlan = z.strictObject({
  schema_version: Version,
  brief_hash: z.string().max(80),
  format: z.enum(CREATIVE_FORMATS),
  structure: z.array(z.enum(BEATS)).min(1).max(12),
  hooks: z.array(HookProposal).max(12),
  weights: z.record(z.string().max(30), z.number().min(0).max(10)),
  candidates: z.array(
    z.strictObject({ shot_id: z.string().max(81), asset_id: Id, total: Unit, parts: ScoreParts, reason: z.string().max(300) }),
  ).max(2000),
  storyboard: z.array(StoryboardShot).min(1).max(400),
  search: z.strictObject({ method: z.enum(["beam", "greedy"]), beam_width: z.number().int().min(1).max(256), explored: z.number().int().nonnegative(), timed_out: z.boolean(), fallback_used: z.boolean() }),
  music_asset_id: Id.optional(),
  look: z.string().max(40),
  letterbox: z.boolean(),
  seconds: z.number().positive().max(3600),
  reference_used: z.array(z.string().max(200)).max(40),
  notes: z.array(z.string().max(400)).max(60),
  approved: z.boolean(),
  approved_at: Iso.optional(),
  created_at: Iso,
});

export const QaFinding = z.strictObject({
  id: z.string().max(60),
  severity: z.enum(["defect", "warning", "info"]),
  check: z.string().max(40),
  message: z.string().max(600),
  at_seconds: z.number().min(0).optional(),
  node_ids: z.array(z.string().max(64)).max(50).optional(),
  /** True when the plan made this on purpose (a fade to black, a held silence). */
  intentional: z.boolean(),
  fixed: z.boolean(),
});

export const QaReport = z.strictObject({
  schema_version: Version,
  composition_id: Id,
  revision: z.number().int().nonnegative(),
  checks: z.array(z.string().max(40)).max(40),
  findings: z.array(QaFinding).max(500),
  passes: z.number().int().min(0).max(10),
  sheet: z.string().max(130).optional(),
  export: z.strictObject({ file: z.string().max(400), frames: z.number().int().nonnegative(), expected_frames: z.number().int().nonnegative(), peak_dbfs: z.number().nullable(), mean_dbfs: z.number().nullable() }).optional(),
  created_at: Iso,
});

export type CreativeBrief = z.infer<typeof CreativeBrief>;
export type CreativeMediaRef = z.infer<typeof CreativeMediaRef>;
export type CreativeJob = z.infer<typeof CreativeJob>;
export type JobStep = z.infer<typeof JobStep>;
export type ShotCandidate = z.infer<typeof ShotCandidate>;
export type AudioAnalysis = z.infer<typeof AudioAnalysis>;
export type MediaAnalysis = z.infer<typeof MediaAnalysis>;
export type ReferenceFeature = z.infer<typeof ReferenceFeature>;
export type ReferenceFingerprint = z.infer<typeof ReferenceFingerprint>;
export type ScoreParts = z.infer<typeof ScoreParts>;
export type StoryboardShot = z.infer<typeof StoryboardShot>;
export type HookProposal = z.infer<typeof HookProposal>;
export type CreativePlan = z.infer<typeof CreativePlan>;
export type QaFinding = z.infer<typeof QaFinding>;
export type QaReport = z.infer<typeof QaReport>;
export type Beat = (typeof BEATS)[number];

export const CREATIVE_SCHEMAS = {
  brief: CreativeBrief,
  job: CreativeJob,
  analysis: MediaAnalysis,
  reference: ReferenceFingerprint,
  plan: CreativePlan,
  qa: QaReport,
} as const;
export type CreativeKind = keyof typeof CREATIVE_SCHEMAS;
export type CreativeOf<K extends CreativeKind> = z.infer<(typeof CREATIVE_SCHEMAS)[K]>;

/** Newest schema version per document type. */
export const CREATIVE_VERSIONS: Record<CreativeKind, number> = { brief: 1, job: 1, analysis: 1, reference: 1, plan: 1, qa: 1 };
export const MAX_CREATIVE_BYTES = 32 * 1024 * 1024;

export type CreativeParse<T> = { ok: true; value: T; warnings: string[] } | { ok: false; error: "too_large" | "not_json" | "newer_version" | "invalid"; issues: { code: string; path: string; message: string }[] };

/**
 * Reads creative JSON text of a type. Rejects text over 32 MiB or that is
 * not JSON before validating, and a newer schema_version than this build
 * knows (so it is never overwritten by an older app).
 */
export function parseCreative<K extends CreativeKind>(kind: K, text: string): CreativeParse<CreativeOf<K>> {
  if (text.length > MAX_CREATIVE_BYTES) return { ok: false, error: "too_large", issues: [{ code: "too_large", path: "", message: `Larger than ${MAX_CREATIVE_BYTES} bytes` }] };
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    return { ok: false, error: "not_json", issues: [{ code: "not_json", path: "", message: (error as Error).message }] };
  }
  const version = (json as { schema_version?: unknown })?.schema_version;
  if (typeof version === "number" && Number.isInteger(version) && version > CREATIVE_VERSIONS[kind]) {
    return { ok: false, error: "newer_version", issues: [{ code: "newer_version", path: "schema_version", message: `Version ${version} is newer than ${CREATIVE_VERSIONS[kind]}, the newest this LayerStage supports` }] };
  }
  const r = CREATIVE_SCHEMAS[kind].safeParse(json);
  if (!r.success) return { ok: false, error: "invalid", issues: r.error.issues.map((i) => ({ code: i.code, path: i.path.map(String).join("."), message: i.message })) };
  return { ok: true, value: r.data as CreativeOf<K>, warnings: [] };
}

/** Canonical text (sorted keys) of a validated creative document. Throws on invalid data. */
export function printCreative<K extends CreativeKind>(kind: K, value: CreativeOf<K>): string {
  const r = CREATIVE_SCHEMAS[kind].safeParse(value);
  if (!r.success) throw new Error(`Invalid ${kind}: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return canonicalJson(r.data);
}

/** UTC timestamp with milliseconds. */
export const nowIso = () => new Date().toISOString();
