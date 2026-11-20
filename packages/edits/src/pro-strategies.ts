/**
 * Creative-production strategies for Pro Mode: how each kind of video is
 * built, so a reel, a cinematic edit and a typography piece come out
 * structurally different (shot structure, pacing, type, motion and sound),
 * not the same layout in other colours.
 */
import type { ProCategory, ProOutput, ProTarget } from "@layerstage/core";

export interface ProStrategy {
  category: ProCategory;
  name: string;
  /** Beat structure, in order. */
  structure: string[];
  /** Shot length range in seconds, and how it varies. */
  pacing: string;
  picture: string;
  typography: string;
  motion: string;
  sound: string;
  /** Techniques (registry ids) that usually fit; the agent chooses. */
  techniques: string[];
  /** What makes this category look generic. */
  avoid: string[];
  /** Checked after import (warnings, not errors). */
  checks: { min_scenes?: number; min_creative_scenes?: number; max_mean_shot_seconds?: number; min_texts?: number; needs_footage_if_available?: boolean };
}

export const PRO_STRATEGIES: Record<ProCategory, ProStrategy> = {
  creative_brief: {
    category: "creative_brief",
    name: "Creative brief",
    structure: ["Opening image with a clear subject", "Development shaped by the brief", "Visual payoff"],
    pacing: "Choose an editorial rhythm for the subject and platform. Place meaningful cut-ins and reveals within narration phrases. Use the measured reference rhythm where appropriate.",
    picture: "Choose a distinct arrangement and relevant licensed material or original graphics for each scene. Plan the subject, framing, foreground and background before writing source.",
    typography: "Use a deliberate hierarchy and keep legible text inside the platform's safe area.",
    motion: "Use camera movement, reveal or animation where it clarifies an idea or controls attention.",
    sound: "Keep narration, music and sound cues editable and time them independently of the pictures.",
    techniques: ["reference-pace-match", "photo-card-stack", "camera-move-transitions", "purposeful-sfx"],
    avoid: ["unrelated stock imagery", "packaged template backgrounds", "cuts at every sentence boundary", "long static title screens"],
    checks: { min_creative_scenes: 1 },
  },
  reel_short: {
    category: "reel_short",
    name: "Instagram Reel / Short",
    structure: ["Hook in the first 1.5 s: a claim, a number or a striking picture", "Context (why it matters)", "2–4 fast development beats", "Payoff", "Platform CTA in the last 2 s"],
    pacing: "Shots 0.6–2.5 s with deliberate variation: a burst of short cuts, then one held shot. Mean ≤ 2 s.",
    picture: "Vertical-first framing; the subject in the middle 60 %. Mix footage with at least one original animated scene.",
    typography: "Large captions (≥ 6 % of height) inside the safe zone: top 14 %, bottom 22 % and right 12 % are covered by the app UI.",
    motion: "Hard cuts, whips and punch-ins on beats; one signature motion idea repeated with variation.",
    sound: "Music bed on the beat; at most 3–5 sound effects, each with a reason.",
    techniques: ["word-synced-captions", "kinetic-word-choreography", "tile-flash-reveal", "beat-aware-cuts", "camera-move-transitions", "flash-cut-hits", "purposeful-sfx"],
    avoid: ["the same title-card layout on every scene", "a CTA in the bottom UI zone", "a whoosh on every cut"],
    checks: { min_scenes: 5, min_creative_scenes: 1, max_mean_shot_seconds: 2.6 },
  },
  cinematic_montage: {
    category: "cinematic_montage",
    name: "Cinematic Edit",
    structure: ["Establishing image with atmosphere", "Movement builds: detail shots and motion", "Peak on the music's drop", "Release: one long held shot", "Quiet title"],
    pacing: "Shots 1.5–4 s, accelerating into the peak and slowing after it. Variation matters more than speed.",
    picture: "Shot-driven: real footage carries the story; composition, movement and light first. Creative scenes are textures, light leaks or a title world, not slides.",
    typography: "Sparse and small: one title, maybe one line. Letter-spaced serif or thin sans. Never captions on every shot.",
    motion: "Slow push-ins and drifts, dissolves and dips at phrase ends, a hard cut on the drop.",
    sound: "Music leads; ambient room tone or nature sound if available; silence before the drop is allowed (declare it).",
    techniques: ["push-focus-in", "beat-aware-cuts", "look-grades", "film-grain-bloom", "continuous-type-across-cuts", "density-falls-with-meaning", "intended-silence", "particle-field"],
    avoid: ["big bold captions", "pop animations", "typography on colour backgrounds instead of pictures", "sound effects on every transition"],
    checks: { min_scenes: 5, needs_footage_if_available: true },
  },
  kinetic_typography: {
    category: "kinetic_typography",
    name: "Kinetic Typography",
    structure: ["A first word that hits", "Phrases built from words with clear hierarchy", "A visual turn (scale, space or colour change)", "Key line held", "Sign-off"],
    pacing: "Driven by the words and the audio: changes every 0.3–1.2 s, locked to beats or syllables.",
    picture: "Type is the picture. Backgrounds are designed spaces (gradients with depth, grids, light), not flat colour cards.",
    typography: "Advanced choreography in creative scenes: letters, words and lines move as one system; 2–3 type roles; scale contrast ≥ 4×.",
    motion: "Per-letter and per-word timing, masks, camera moves through the type, stepped or eased motion chosen on purpose.",
    sound: "Music with clear beats; hits only on the strongest words.",
    techniques: ["kinetic-word-choreography", "display-word-tiers", "posterized-type-motion", "perspective-grid", "typewriter-page", "beat-aware-cuts", "purposeful-sfx"],
    avoid: ["one text layer fading in per scene", "the same entrance on every word", "footage that fights the type"],
    checks: { min_creative_scenes: 2, min_texts: 3 },
  },
  talking_head: {
    category: "talking_head",
    name: "Talking Head",
    structure: ["Strongest line first", "Claim and reason", "Evidence: B-roll, screenshots or numbers", "Takeaway", "CTA"],
    pacing: "Speech-led: cut on sentence ends and pauses; holds 1–2.6 s, nothing over 3 s without a change.",
    picture: "Speaker footage with relevant B-roll inserts and real evidence; face-aware graphics only when a matte or tracking is available.",
    typography: "Professional word-timed captions in a clean sans, key word accent; lower-third name.",
    motion: "Wide/tight framings alternating, a punch-in on stressed words, inserts slide in.",
    sound: "Voice is king (about −14 LUFS); music 5–8 dB under; very few sound effects.",
    techniques: ["word-synced-captions", "talking-hold-rules", "cut-before-word", "bw-with-colour-accent", "ui-demo-mock", "music-bed-under-voice", "text-behind-subject", "face-tracked-punch"],
    avoid: ["captions that cover the face", "music louder than the voice", "graphics with no relation to the words"],
    checks: { needs_footage_if_available: true, min_texts: 3 },
  },
  faceless_explainer: {
    category: "faceless_explainer",
    name: "Faceless Explainer",
    structure: ["Question or surprising fact", "Context", "Explanation in 2–4 visual steps", "Example or proof", "Summary and CTA"],
    pacing: "Shots 1.5–3.5 s following the narration; diagrams hold long enough to read.",
    picture: "Relevant real visuals (the person's media or licensed sources, with provenance) plus original diagrams, charts and UI recreations.",
    typography: "Clear labels and captions; numbers large with their source.",
    motion: "Diagrams build step by step; charts count up; cards stack.",
    sound: "Narration first; light music bed; ticks only when something is placed.",
    techniques: ["data-count-up", "photo-card-stack", "glass-frame-composition", "ui-demo-mock", "perspective-grid", "typewriter-page", "music-bed-under-voice"],
    avoid: ["stock-looking text slides", "unsourced claims", "images whose reuse rights are unknown"],
    checks: { min_creative_scenes: 2 },
  },
  product_ad: {
    category: "product_ad",
    name: "Product Advertisement",
    structure: ["Problem or desire in 2 s", "Product reveal", "2–3 benefits, each shown, not just written", "Demonstration", "Offer and CTA with brand"],
    pacing: "Crisp: 1–2.5 s per beat; the reveal gets a held moment.",
    picture: "The product is the hero in every scene: close-ups, UI demos or a designed 3D-like stage around it.",
    typography: "Brand-appropriate typeface and colours; benefit lines short; CTA large and clear.",
    motion: "Reveal with light (glow, glass, sweep); smooth confident moves; one signature transition.",
    sound: "Upbeat bed, one impact on the reveal, a soft pop on the CTA.",
    techniques: ["liquid-glass-panel", "ui-demo-mock", "data-count-up", "dot-reveal", "camera-move-transitions", "particle-field", "purposeful-sfx"],
    avoid: ["generic gradients with no product", "five benefits", "a CTA without the brand"],
    checks: { min_creative_scenes: 1 },
  },
  youtube_long: {
    category: "youtube_long",
    name: "YouTube Long-form",
    structure: ["Cold open (the best moment)", "Title", "Chapters with their own title cards", "Recap", "End screen"],
    pacing: "Slower than shorts: shots 3–8 s, chapter cards 2–3 s, visual continuity across chapters.",
    picture: "Narrative sections with recurring visual language; B-roll and diagrams support each chapter.",
    typography: "Chapter titles, lower thirds, sparse captions (or full captions if requested).",
    motion: "Consistent transitions per chapter; avoid short-form punchiness.",
    sound: "Voice-led mix; music changes between chapters; room for silence.",
    techniques: ["chapter-structure", "continuous-type-across-cuts", "data-count-up", "photo-card-stack", "music-bed-under-voice", "density-falls-with-meaning"],
    avoid: ["reel pacing", "one chapter look for the whole video with no change"],
    checks: { max_mean_shot_seconds: 10 },
  },
  edit_from_reference: {
    category: "edit_from_reference",
    name: "Edit from a reference",
    structure: ["Follow the measured structure of the reference (its hook, cut rhythm and ending), with the person's own content"],
    pacing: "The reference's measured shot lengths, adapted to the new length.",
    picture: "The person's footage and original scenes only; the reference's pictures and sound are never placed.",
    typography: "Layout and hierarchy ideas from the reference, rebuilt with licensed fonts.",
    motion: "The reference's motion patterns, rebuilt.",
    sound: "Own music; similar density of hits.",
    techniques: ["reference-pace-match", "beat-aware-cuts", "look-grades", "kinetic-word-choreography", "purposeful-sfx"],
    avoid: ["placing the reference itself", "claiming a reference was analysed when it could not be opened"],
    checks: { min_scenes: 4 },
  },
};

const OUTPUT_NOTES: Record<ProOutput, string> = {
  instagram_reel: "Instagram Reel: keep text out of the top 14 %, bottom 22 % and right 12 % of the frame; CTA like 'Follow for more' or 'Link in bio'.",
  youtube_short: "YouTube Short: keep text out of the bottom 20 % and right 12 %; subscribe CTA.",
  tiktok: "TikTok: keep text out of the bottom 25 % and right 15 %.",
  youtube: "YouTube: 16:9 title-safe area (5 % margins); end screen space in the last 5–20 s if the video is long enough.",
  feed_post: "Feed post: the first frame works as a thumbnail; captions readable without sound.",
  general: "General use: 5 % safe margins.",
};

export function strategyBrief(target: ProTarget): string {
  const s = PRO_STRATEGIES[target.category];
  return [
    `Strategy: ${s.name}.`,
    `Structure: ${s.structure.join(" → ")}.`,
    `Pacing: ${s.pacing}`,
    `Picture: ${s.picture}`,
    `Typography: ${s.typography}`,
    `Motion: ${s.motion}`,
    `Sound: ${s.sound}`,
    `Avoid: ${s.avoid.join("; ")}.`,
    `Often fits: ${s.techniques.join(", ")} (production_techniques describes them).`,
    OUTPUT_NOTES[target.output],
  ].join("\n");
}

/** Warnings when an imported production does not follow its strategy. */
export function strategyWarnings(target: ProTarget, m: { scenes: { type: string; duration: number }[]; texts: unknown[] }, projectHasFootage: boolean): string[] {
  const s = PRO_STRATEGIES[target.category];
  const c = s.checks;
  const out: string[] = [];
  const creative = m.scenes.filter((x) => x.type === "creative").length;
  const footage = m.scenes.filter((x) => x.type === "footage").length;
  if (c.min_scenes && m.scenes.length < c.min_scenes) out.push(`${s.name} usually needs at least ${c.min_scenes} scenes; this has ${m.scenes.length}.`);
  if (c.min_creative_scenes && creative < c.min_creative_scenes) out.push(`${s.name} usually needs at least ${c.min_creative_scenes} original creative scene(s); this has ${creative}.`);
  if (c.min_texts && m.texts.length < c.min_texts) out.push(`${s.name} usually needs at least ${c.min_texts} text layers; this has ${m.texts.length}.`);
  if (c.needs_footage_if_available && projectHasFootage && footage === 0) out.push(`${s.name} is shot-driven, but none of the project's footage is used.`);
  const mean = m.scenes.length ? m.scenes.reduce((a, x) => a + x.duration, 0) / m.scenes.length : 0;
  if (c.max_mean_shot_seconds && mean > c.max_mean_shot_seconds) out.push(`Mean scene length is ${mean.toFixed(1)} s; ${s.name} pacing wants ≤ ${c.max_mean_shot_seconds} s.`);
  return out;
}
