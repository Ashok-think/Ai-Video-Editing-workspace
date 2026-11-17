/**
 * The creation formats of Create with AI and their defaults. Each format has
 * its own structure, pacing and look, so a montage and a product ad are not
 * built the same way.
 */
import type { Beat, CreativeBrief, CreativeFormat } from "@layerstage/core";

export interface FormatSpec {
  id: CreativeFormat;
  name: string;
  description: string;
  aspect: CreativeBrief["aspect"];
  duration: { default: number; min: number; max: number };
  pacing: CreativeBrief["pacing"];
  camera_mode: CreativeBrief["camera_mode"];
  mood: string;
  /** Story beats in order, and the share of the video each one gets. */
  structure: { beat: Beat; share: number }[];
  look: string;
  letterbox: boolean;
  /** How much of the video carries text, 0–1: typography formats are text-led, montages let footage breathe. */
  text_density: number;
  /** Entrance styles this format favours for titles. */
  title_enters: string[];
  transitions: { inner: string[]; payoff: string; cta: string };
  /** What it needs to work well, shown in the brief. */
  needs: string;
}

const S = (pairs: [Beat, number][]) => pairs.map(([beat, share]) => ({ beat, share }));

export const FORMAT_SPECS: FormatSpec[] = [
  {
    id: "reel_short",
    name: "Instagram Reel / YouTube Short",
    description: "A fast vertical edit with a hook in the first second and a clear ending.",
    aspect: "9:16",
    duration: { default: 20, min: 5, max: 90 },
    pacing: "fast",
    camera_mode: "mixed",
    mood: "energetic",
    structure: S([["hook", 0.12], ["context", 0.16], ["development", 0.46], ["payoff", 0.16], ["cta", 0.1]]),
    look: "vivid",
    letterbox: false,
    text_density: 0.6,
    title_enters: ["zoom-out", "pop", "slide-right", "rise"],
    transitions: { inner: ["cut", "cut", "whip", "cut", "zoom"], payoff: "flash", cta: "cut" },
    needs: "Some footage or pictures. Music makes the cuts land on the beat.",
  },
  {
    id: "cinematic_montage",
    name: "Cinematic Montage",
    description: "Footage cut to music with slow camera moves, a film grade and few words.",
    aspect: "16:9",
    duration: { default: 30, min: 10, max: 180 },
    pacing: "slow",
    camera_mode: "faceless",
    mood: "cinematic",
    structure: S([["hook", 0.14], ["development", 0.56], ["payoff", 0.2], ["cta", 0.1]]),
    look: "cinematic",
    letterbox: true,
    text_density: 0.3,
    title_enters: ["fade", "rise", "zoom-out"],
    transitions: { inner: ["cut", "fade", "cut", "cut", "dip"], payoff: "cut", cta: "dip" },
    needs: "Several clips and a song.",
  },
  {
    id: "kinetic_typography",
    name: "Kinetic Typography",
    description: "Words carry the video: big type that moves with the music, footage behind it.",
    aspect: "9:16",
    duration: { default: 15, min: 5, max: 120 },
    pacing: "fast",
    camera_mode: "faceless",
    mood: "bold",
    structure: S([["hook", 0.15], ["development", 0.6], ["payoff", 0.15], ["cta", 0.1]]),
    look: "dramatic",
    letterbox: false,
    text_density: 1,
    title_enters: ["typewriter", "pop", "slide-up", "drop", "zoom-in"],
    transitions: { inner: ["cut", "cut", "zoom", "cut"], payoff: "flash", cta: "cut" },
    needs: "A script or a few lines of text. Footage is optional.",
  },
  {
    id: "talking_head",
    name: "Talking Head",
    description: "A person speaking to camera, with captions and cutaways.",
    aspect: "9:16",
    duration: { default: 30, min: 10, max: 600 },
    pacing: "medium",
    camera_mode: "on-camera",
    mood: "direct",
    structure: S([["hook", 0.1], ["context", 0.2], ["development", 0.5], ["payoff", 0.12], ["cta", 0.08]]),
    look: "warm-film",
    letterbox: false,
    text_density: 0.7,
    title_enters: ["pop", "slide-up"],
    transitions: { inner: ["cut"], payoff: "cut", cta: "cut" },
    needs: "Your on-camera clip. Word-timed captions need a speech recognizer, which this build does not include yet.",
  },
  {
    id: "faceless_explainer",
    name: "Faceless Explainer",
    description: "Explains one idea step by step over footage, with labels and numbers.",
    aspect: "9:16",
    duration: { default: 45, min: 15, max: 900 },
    pacing: "medium",
    camera_mode: "faceless",
    mood: "clear",
    structure: S([["hook", 0.1], ["context", 0.2], ["development", 0.5], ["payoff", 0.12], ["cta", 0.08]]),
    look: "cool-blue",
    letterbox: false,
    text_density: 0.8,
    title_enters: ["slide-right", "fade", "rise"],
    transitions: { inner: ["cut", "slide-up", "cut", "fade"], payoff: "cut", cta: "fade" },
    needs: "Footage or pictures, and the points you want to make.",
  },
  {
    id: "youtube_long",
    name: "YouTube Long-form",
    description: "A landscape video with chapters and room to breathe.",
    aspect: "16:9",
    duration: { default: 120, min: 60, max: 3600 },
    pacing: "slow",
    camera_mode: "mixed",
    mood: "calm",
    structure: S([["hook", 0.06], ["context", 0.14], ["development", 0.64], ["payoff", 0.1], ["cta", 0.06]]),
    look: "matte",
    letterbox: false,
    text_density: 0.35,
    title_enters: ["fade", "slide-right"],
    transitions: { inner: ["cut", "cut", "fade", "dip"], payoff: "cut", cta: "fade" },
    needs: "A lot of footage: long videos need many different shots.",
  },
  {
    id: "product_ad",
    name: "Product Advertisement",
    description: "A hero reveal, the benefits and a call to action.",
    aspect: "4:5",
    duration: { default: 15, min: 5, max: 60 },
    pacing: "fast",
    camera_mode: "faceless",
    mood: "premium",
    structure: S([["hook", 0.14], ["development", 0.5], ["payoff", 0.18], ["cta", 0.18]]),
    look: "vivid",
    letterbox: false,
    text_density: 0.75,
    title_enters: ["zoom-out", "rise", "pop"],
    transitions: { inner: ["cut", "zoom", "cut", "whip"], payoff: "flash", cta: "cut" },
    needs: "Product shots or clips, the benefits and the offer.",
  },
  {
    id: "edit_from_reference",
    name: "Edit from Reference",
    description: "Learns the pacing and look of a reel you like and cuts your footage that way.",
    aspect: "9:16",
    duration: { default: 20, min: 5, max: 180 },
    pacing: "medium",
    camera_mode: "mixed",
    mood: "like the reference",
    structure: S([["hook", 0.12], ["context", 0.14], ["development", 0.5], ["payoff", 0.14], ["cta", 0.1]]),
    look: "cinematic",
    letterbox: false,
    text_density: 0.5,
    title_enters: ["zoom-out", "rise", "slide-right"],
    transitions: { inner: ["cut", "cut", "whip", "cut"], payoff: "flash", cta: "cut" },
    needs: "Your footage and one reference video file (MP4 or MOV). Only its editing style is learned; none of its pictures or sound are used.",
  },
  {
    id: "blank_manual",
    name: "Blank Manual Project",
    description: "An empty 9:16 video. Build it yourself on the timeline.",
    aspect: "9:16",
    duration: { default: 15, min: 1, max: 3600 },
    pacing: "medium",
    camera_mode: "mixed",
    mood: "",
    structure: S([["development", 1]]),
    look: "none",
    letterbox: false,
    text_density: 0,
    title_enters: ["fade"],
    transitions: { inner: ["cut"], payoff: "cut", cta: "cut" },
    needs: "Nothing.",
  },
];

export function formatSpec(id: CreativeFormat): FormatSpec {
  const f = FORMAT_SPECS.find((s) => s.id === id);
  if (!f) throw new Error(`Unknown creation format "${id}"`);
  return f;
}

export type BriefInput = Partial<Omit<CreativeBrief, "schema_version" | "created_at" | "media">> & { format: CreativeFormat };

/**
 * Fills every field the person left unset with the format's default; values
 * they set stay as they are. Returns problems instead of throwing, for the form.
 */
export function completeBrief(input: BriefInput, media: CreativeBrief["media"], now: string): { brief?: CreativeBrief; problems: { field: string; message: string }[] } {
  const f = formatSpec(input.format);
  const problems: { field: string; message: string }[] = [];
  const topic = (input.topic ?? "").trim();
  const prompt = (input.prompt ?? "").trim();
  if (!topic && !prompt) problems.push({ field: "topic", message: "Write a topic or describe your video" });
  if (topic.length > 200) problems.push({ field: "topic", message: `At most 200 characters (now ${topic.length})` });
  if (prompt.length > 20000) problems.push({ field: "prompt", message: `At most 20,000 characters (now ${prompt.length})` });
  const duration = input.duration_seconds ?? f.duration.default;
  if (!Number.isInteger(duration) || duration < f.duration.min || duration > f.duration.max) problems.push({ field: "duration_seconds", message: `Whole seconds from ${f.duration.min} to ${f.duration.max}` });
  const outputs = input.outputs ?? 1;
  if (!Number.isInteger(outputs) || outputs < 1 || outputs > 4) problems.push({ field: "outputs", message: "1 to 4" });
  if (input.budget === "api" && !(typeof input.spending_limit_usd === "number" && input.spending_limit_usd >= 0.01 && input.spending_limit_usd <= 10000)) problems.push({ field: "spending_limit_usd", message: "0.01 to 10,000.00 USD" });
  if ((input.audience ?? "").length > 200) problems.push({ field: "audience", message: "At most 200 characters" });
  if ((input.goal ?? "").length > 300) problems.push({ field: "goal", message: "At most 300 characters" });
  if (problems.length) return { problems };
  const budget = input.budget ?? "local";
  return {
    problems,
    brief: {
      schema_version: 1,
      format: f.id,
      name: (input.name ?? "").trim().slice(0, 200) || (topic ? topic.slice(0, 60) : f.name),
      topic,
      prompt,
      aspect: input.aspect ?? f.aspect,
      duration_seconds: duration,
      audience: (input.audience ?? "").trim(),
      goal: (input.goal ?? "").trim(),
      mood: (input.mood ?? f.mood).trim().slice(0, 60),
      camera_mode: input.camera_mode ?? f.camera_mode,
      pacing: input.pacing ?? f.pacing,
      script_priority: input.script_priority ?? "guide",
      language: input.language ?? "English",
      agent: input.agent ?? "director",
      // Research needs a connected agent and the person's permission; "local only" never researches.
      research: budget === "local" ? false : Boolean(input.research),
      budget,
      ...(budget === "api" && input.spending_limit_usd ? { spending_limit_usd: Math.round(input.spending_limit_usd * 100) / 100 } : {}),
      outputs,
      media,
      ...(input.music_asset_id ? { music_asset_id: input.music_asset_id } : {}),
      ...(input.reference_asset_id ? { reference_asset_id: input.reference_asset_id } : {}),
      ...(input.reference_disabled?.length ? { reference_disabled: input.reference_disabled } : {}),
      created_at: now,
    },
  };
}
