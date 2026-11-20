/**
 * Reference Style Profile (layerstage.reference-profile v1).
 *
 * What a reference video teaches about editing, in two clearly separated parts:
 *
 *   measured        deterministic numbers from the file itself (FFmpeg decode, pixel
 *                   statistics): shots and cut times, camera movement per shot,
 *                   where detail sits in the frame, black-and-white share, flashes
 *                   and black frames, energy over time, the opening and the ending,
 *                   and the audio when there is any. Every item carries its time
 *                   stamps, the method and a confidence.
 *   interpretation  what a vision model (or a person) judged from frames: typography
 *                   and hierarchy, collage and cut-outs, masks and depth, subject
 *                   placement, transition types, visual treatment, the hook and the
 *                   ending. Every item names the frames it was judged from, its
 *                   confidence and who judged it. Absent until someone interprets.
 *
 * Only numbers and short descriptions are kept. Frames, sound and text of the
 * reference never go into a video; the guidance says how to adapt its methods.
 */
import { z } from "zod";

export const REFERENCE_PROFILE_FORMAT = "layerstage.reference-profile";

const Sec = z.number().min(0).max(36000);
const Conf = z.number().min(0).max(1);
const Short = z.string().max(400);

export const CameraMove = z.enum(["static", "push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "handheld", "subject-motion", "unknown"]);

export const MeasuredShot = z.strictObject({
  index: z.number().int().min(0),
  start: Sec,
  end: Sec,
  seconds: z.number().min(0),
  brightness: z.number().min(0).max(1),
  saturation: z.number().min(0).max(1),
  warmth: z.number().min(-1).max(1),
  motion: z.number().min(0).max(1),
  /** Camera movement estimated from global frame-to-frame shift and scale. */
  camera: CameraMove,
  camera_confidence: Conf,
  /** Mean shift per second as a share of the frame (x right, y down) and scale change per second. */
  camera_rate: z.strictObject({ x: z.number(), y: z.number(), zoom: z.number() }),
  /** Where the detail (edge energy) sits, 0..1 from the top-left. */
  detail_center: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  /** Share of the frame with little detail: room for type. */
  negative_space: z.number().min(0).max(1),
  black_and_white: z.boolean(),
  /** Frame for this shot (middle), relative to the profile folder. */
  frame: z.string().max(300).optional(),
});

export const TimedEvent = z.strictObject({ at: Sec, kind: z.enum(["flash", "black", "hard-cut", "soft-change"]), seconds: z.number().min(0), confidence: Conf });

export const MeasuredProfile = z.strictObject({
  shots: z.array(MeasuredShot).max(2000),
  cut_times: z.array(Sec).max(2000),
  cuts_per_minute: z.number().min(0),
  shot_seconds: z.strictObject({ min: z.number(), median: z.number(), mean: z.number(), max: z.number(), p25: z.number(), p75: z.number() }),
  /** Shots per quarter of the video and their mean motion: how energy rises or falls. */
  energy: z.array(z.strictObject({ from: Sec, to: Sec, cuts_per_minute: z.number(), motion: z.number(), brightness: z.number() })).max(16),
  /** Share of the running time per camera movement (only movements that occur). */
  camera_mix: z.partialRecord(CameraMove, z.number().min(0).max(1)),
  black_and_white_share: z.number().min(0).max(1),
  events: z.array(TimedEvent).max(2000),
  hook: z.strictObject({ first_cut: Sec.nullable(), cuts_in_first_3s: z.number().int().min(0), opens_dark: z.boolean(), first_shot_camera: CameraMove }),
  ending: z.strictObject({ last_shot_seconds: z.number().min(0), ends_dark: z.boolean(), last_shot_camera: CameraMove }),
  audio: z
    .strictObject({ present: z.literal(true), bpm: z.number().nullable(), beats: z.number().int(), rms_dbfs: z.number(), peak_dbfs: z.number(), silences: z.number().int(), beat_sync: Conf.nullable() })
    .or(z.strictObject({ present: z.literal(false) })),
  contact_sheet: z.string().max(300).optional(),
  methods: z.array(Short).max(30),
});

/** One judged characteristic: what was seen, where, how sure, from which frames. */
export const Observation = z.strictObject({
  aspect: z.enum(["typography", "hierarchy", "composition", "camera", "transition", "collage", "cutout", "mask", "depth", "subject", "colour", "treatment", "texture", "pacing", "energy", "hook", "ending", "audio", "narration", "other"]),
  finding: Short,
  /** Times (seconds) of the frames this was judged from. */
  frames: z.array(Sec).min(1).max(20),
  confidence: Conf,
  /** How to adapt it with original material, without copying the reference. */
  adapt: Short.optional(),
});

export const Interpretation = z.strictObject({
  by: z.string().min(1).max(120),
  at: z.string().max(40),
  summary: z.string().max(1200),
  observations: z.array(Observation).min(1).max(60),
  /** Devices worth reusing (photo card on a map, words appearing one at a time, ...). */
  devices: z.array(z.strictObject({ name: z.string().max(80), how: Short, frames: z.array(Sec).max(20), confidence: Conf })).max(30),
  /** What must not be copied: footage, logos, people, distinctive artwork, sound. */
  do_not_copy: z.array(Short).max(20),
});

export const ReferenceStyleProfile = z.strictObject({
  format: z.literal(REFERENCE_PROFILE_FORMAT),
  version: z.literal(1),
  source: z.strictObject({
    name: z.string().max(200),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    duration: z.number().min(0),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fps: z.number().positive().nullable(),
    has_audio: z.boolean(),
    rights: z.string().max(300),
  }),
  measured: MeasuredProfile,
  interpretation: Interpretation.optional(),
  created_at: z.string().max(40),
});

export type CameraMove = z.infer<typeof CameraMove>;
export type MeasuredShot = z.infer<typeof MeasuredShot>;
export type MeasuredProfile = z.infer<typeof MeasuredProfile>;
export type Observation = z.infer<typeof Observation>;
export type Interpretation = z.infer<typeof Interpretation>;
export type ReferenceStyleProfile = z.infer<typeof ReferenceStyleProfile>;

/**
 * Shot lengths for a new video of `seconds` that keep the reference's rhythm:
 * the reference's own shot lengths in order (skipping the very first and last
 * when there are enough), scaled to fit, each at least `minSeconds`.
 */
export function rhythmFor(profile: Pick<MeasuredProfile, "shots">, seconds: number, scenes: number, minSeconds = 1.2): number[] {
  const lengths = profile.shots.map((s) => s.seconds).filter((s) => s > 0.15);
  const body = lengths.length > scenes + 2 ? lengths.slice(1, -1) : lengths;
  const pattern = Array.from({ length: scenes }, (_, i) => body.length ? body[i % body.length]! : seconds / scenes);
  const k = seconds / pattern.reduce((a, b) => a + b, 0);
  let out = pattern.map((p) => Math.max(minSeconds, p * k));
  // Floors may push the total over: take the excess from the longest shots.
  for (let guard = 0; guard < 20; guard++) {
    const over = out.reduce((a, b) => a + b, 0) - seconds;
    if (over <= 0.001) break;
    const room = out.map((v) => Math.max(0, v - minSeconds));
    const total = room.reduce((a, b) => a + b, 0);
    if (total <= 0) break;
    out = out.map((v, i) => v - (over * room[i]!) / total);
  }
  return out.map((v) => Math.round(v * 100) / 100);
}
