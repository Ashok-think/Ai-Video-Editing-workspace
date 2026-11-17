/**
 * The creative-technique registry a connected agent can discover in Pro Mode.
 *
 * Each technique is described in LayerStage's own words and implemented by
 * the agent with LayerStage's production tools (sandboxed HTML/Canvas/WebGL
 * scenes, native text and audio tracks, FFmpeg). Several were learned from
 * editing skills the person had; those archives were read as reference only
 * and none of their code, music, footage or text is redistributed (see
 * docs/skill-audit.md). `inspired_by` records where an idea came from;
 * techniques LayerStage had already are marked "layerstage".
 */
import type { ProCategory } from "@layerstage/core";

/** What a technique needs. production_workspace reports which of these this computer and project have. */
export const CAPABILITIES = [
  "html-renderer", // LayerStage's sandboxed Chromium scene renderer (HTML, CSS, SVG, Canvas 2D, WebGL)
  "webgl",
  "ffmpeg",
  "footage", // the project has video clips
  "images", // the project has pictures
  "music",
  "voiceover",
  "word-timing", // a voice-over with word timestamps (from a TTS service or a transcription)
  "programs", // the person lets the agent run programs (Settings → Connections)
  "python",
  "node",
  "person-matte", // a cut-out of the person (needs Python + a segmentation model)
  "face-tracking",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export interface Technique {
  id: string;
  name: string;
  /** What it looks or sounds like. */
  summary: string;
  /** How to build it with LayerStage's production tools, with the numbers that make it work. */
  how: string;
  categories: ProCategory[];
  needs: Capability[];
  inspired_by: string;
}

const ALL: ProCategory[] = ["reel_short", "cinematic_montage", "kinetic_typography", "talking_head", "faceless_explainer", "product_ad", "youtube_long", "edit_from_reference"];

export const TECHNIQUES: Technique[] = [
  // ---- Typography
  { id: "word-synced-captions", name: "Word-synchronised captions", summary: "2–4 word chunks, each word appears on its spoken time, the active word highlighted.", how: "Native text layers per chunk (manifest texts, role caption) timed to the word timestamps; land 108→100 % over 4 frames; keep 1 accent colour for the stressed word. Without word timing, time chunks to the script at ~2.6 words/s and say so.", categories: ["reel_short", "talking_head", "faceless_explainer", "youtube_long"], needs: ["voiceover", "word-timing"], inspired_by: "talking-head-reels, voiceover-glass-reel (adapted)" },
  { id: "kinetic-word-choreography", name: "Kinetic word choreography", summary: "Words built letter by letter, stretched, outlined then filled; hierarchy through scale and weight, not many fonts.", how: "HTML scene with Canvas 2D or DOM text driven by a pure seek(t): letters arrive in shuffled order over 3–5 stepped 2-frame jumps, outline → fill, drift 106→100 %. Expose hero word, accent colour and speed as params. Keep a native text copy for the key line so it stays editable.", categories: ["kinetic_typography", "reel_short", "product_ad"], needs: ["html-renderer"], inspired_by: "talking-head-reels (adapted)" },
  { id: "display-word-tiers", name: "Display word tiers", summary: "Three tiers: small caption, large key word, giant shock word; one sans, one editorial serif, one mono.", how: "Captions ~3.2 % of frame height, key words ~8 %, shock words fitted to 90 % width; blur-in over 6 frames. Never more than three font families.", categories: ["kinetic_typography", "reel_short", "talking_head"], needs: [], inspired_by: "NextPhase Editor, Claude edit skill (adapted)" },
  { id: "typewriter-page", name: "Typed page", summary: "Text typed on a dark page with a cursor, glow and soft grain.", how: "HTML scene: one character every 2 frames, total ≤ 70 % of the scene, cursor blink 0.5 s, slow 2 %/s push until it crops. Typing sound only if it serves the beat.", categories: ["faceless_explainer", "kinetic_typography", "youtube_long"], needs: ["html-renderer"], inspired_by: "voiceover-glass-reel (adapted)" },
  { id: "posterized-type-motion", name: "Posterised type motion", summary: "Text animates in steps (12 updates/s) while the picture runs smooth, for a hand-made feel.", how: "In the scene's seek(t), quantise the text animation time to floor(t*12)/12; picture layers use the real t.", categories: ["kinetic_typography", "cinematic_montage"], needs: ["html-renderer"], inspired_by: "Claude edit skill (adapted)" },
  { id: "continuous-type-across-cuts", name: "Type that continues across cuts", summary: "A line keeps its position and drift while the pictures under it cut.", how: "One native text layer spanning several footage scenes; its motion is one slow drift, not re-triggered at each cut.", categories: ["cinematic_montage", "talking_head", "youtube_long"], needs: [], inspired_by: "Claude edit skill (adapted)" },
  // ---- Picture and composition
  { id: "glass-frame-composition", name: "Glass frame over ambient blur", summary: "The clip sits in a rounded glass frame over a blurred, darkened copy of itself.", how: "HTML scene or native layers: background = same footage at 125 %, blur 60–90 px, exposure −1.8; frame 78 % width, radius 34 px, 9 % white pane, 2 px glowing border, 100→107 % push.", categories: ["faceless_explainer", "product_ad", "reel_short"], needs: ["footage"], inspired_by: "voiceover-glass-reel (adapted)" },
  { id: "liquid-glass-panel", name: "Liquid glass panel", summary: "A refractive glass card with colour fringing and a specular edge carrying a number or chart.", how: "WebGL fragment shader in an HTML scene: rounded-rect SDF, refraction along the normal, channel offsets R 1.10 / G 1.00 / B 0.90, light blur and a specular rim. Params: tint, value, label.", categories: ["product_ad", "faceless_explainer", "talking_head"], needs: ["html-renderer", "webgl"], inspired_by: "claude-video-effects (MIT)" },
  { id: "perspective-grid", name: "3D perspective grid", summary: "A glowing floor grid sliding toward the camera behind a list or a title.", how: "CSS 3D (rotateX 78°) or Canvas projection: 3 px lines every 120 px, cyan at 55 %, glow, sliding 2 cells/s. Expose colour and speed.", categories: ["faceless_explainer", "kinetic_typography", "product_ad"], needs: ["html-renderer"], inspired_by: "voiceover-glass-reel (adapted)" },
  { id: "tile-flash-reveal", name: "Tile flash reveal", summary: "A 3×3 grid where panes switch one per frame, each flashing white for one frame.", how: "HTML scene over pictures or rendered frames: shuffled pane order, 1 white frame then the new picture, ~9 frames total.", categories: ["reel_short", "cinematic_montage", "product_ad"], needs: ["html-renderer", "images"], inspired_by: "NextPhase Editor V1 (adapted)" },
  { id: "photo-card-stack", name: "Photo card stack", summary: "Paper cards with small rotations snap in on their words; each new card lands on the last.", how: "HTML scene: up to 4 cards ±4–5°, 108→100 % in 5 frames, soft shadow, never leave empty space.", categories: ["faceless_explainer", "youtube_long", "reel_short"], needs: ["html-renderer", "images"], inspired_by: "voiceover-glass-reel, talking-head-reels (adapted)" },
  { id: "data-count-up", name: "Counting chart", summary: "Axes draw, bars or a line climb and a number counts up with deceleration.", how: "HTML scene (SVG or Canvas): ease-out count over 0.8–1.4 s, dot-matrix or clean grid; value, label and colour as params. Put the source of a real number in a native label.", categories: ["faceless_explainer", "product_ad", "youtube_long"], needs: ["html-renderer"], inspired_by: "NextPhase Editor V3 (adapted)" },
  { id: "ui-demo-mock", name: "UI demonstration", summary: "An app screen, message thread, checklist or toggle acted out on screen.", how: "HTML scene that rebuilds the UI in DOM/CSS (not a screenshot) and animates taps, typing and ticks; expose the texts as params. Real product screenshots only with the person's permission.", categories: ["product_ad", "faceless_explainer", "talking_head"], needs: ["html-renderer"], inspired_by: "claude-video-effects (MIT)" },
  { id: "particle-field", name: "Particle or light field", summary: "Original generative motion: particles, light streaks or flowing lines that carry the brand colour.", how: "Canvas 2D or WebGL scene, deterministic from a seed and t (no Math.random without a seeded generator), density and speed as params.", categories: ["cinematic_montage", "kinetic_typography", "product_ad", "reel_short"], needs: ["html-renderer"], inspired_by: "layerstage" },
  { id: "dot-reveal", name: "Dot reveal", summary: "A picture builds out of glowing dots, then snaps sharp.", how: "WebGL or Canvas: sample the image on a grid, dots grow with stagger, then cross-fade to the full picture over 6 frames.", categories: ["cinematic_montage", "product_ad"], needs: ["html-renderer", "images"], inspired_by: "claude-video-effects (MIT)" },
  { id: "film-grain-bloom", name: "Film grain and highlight bloom", summary: "Fine temporal grain and restrained bloom so code-made scenes sit with real footage.", how: "In the scene: hashed grain per (cell, frame), 2 octaves, ~10 % variance; bloom from a soft-knee bright pass mixed at 0.12. Calibrate on a light and a dark frame.", categories: ["cinematic_montage", "talking_head", "edit_from_reference"], needs: ["html-renderer"], inspired_by: "Claude edit skill (adapted)" },
  { id: "look-grades", name: "Look grades", summary: "Moody, black-and-white, warm, cool or pop colour grades with an oval vignette.", how: "Native: filter_apply / adjust_set on footage after import. In scenes: CSS filters or a shader. Keep skin natural; one grade family per video.", categories: ["cinematic_montage", "reel_short", "talking_head", "edit_from_reference"], needs: ["footage"], inspired_by: "claude-video-effects (MIT)" },
  { id: "bw-with-colour-accent", name: "Black-and-white with a colour accent", summary: "Most B-roll in B&W paper tint; colour only where it carries meaning.", how: "Grade footage scenes B&W (adjust_set saturation 0) with a warm paper tint; at most 1 in 3 shots in colour.", categories: ["talking_head", "cinematic_montage", "youtube_long"], needs: ["footage"], inspired_by: "talking-head-reels (adapted)" },
  // ---- Cutting and motion
  { id: "push-focus-in", name: "Push and focus-in on cuts", summary: "Each new shot lands slightly soft and racks sharp while slowly pushing in.", how: "Footage scene move push-in (4–7 %/s); in scenes, blur 6→0 px over 9 frames at the cut.", categories: ["cinematic_montage", "reel_short", "faceless_explainer"], needs: ["footage"], inspired_by: "NextPhase Editor V1 (adapted)" },
  { id: "camera-move-transitions", name: "Camera-move transitions", summary: "Whips with motion blur, zoom landings from 165 %, lens bulge.", how: "Use transition_in whip / zoom on footage scenes, or a short HTML transition scene; the outgoing shot holds underneath so nothing reveals black.", categories: ["reel_short", "product_ad", "talking_head"], needs: [], inspired_by: "talking-head-reels (adapted)" },
  { id: "flash-cut-hits", name: "Flash and invert cut hits", summary: "1-frame white or negative flashes on a handful of strong cuts.", how: "On 3–6 cuts only: 1 negative frame, 1 normal, 1 near-black; never on every cut.", categories: ["reel_short", "cinematic_montage"], needs: ["html-renderer"], inspired_by: "voiceover-glass-reel, NextPhase Editor (adapted)" },
  { id: "beat-aware-cuts", name: "Beat-aware cutting", summary: "Cuts land on measured beats and phrase changes, with deliberate variation.", how: "Measure the music (media_frames / reference_analyze audio or director analysis); cut on strong beats, hold through a phrase now and then; land the drop on the reveal.", categories: ["cinematic_montage", "reel_short", "product_ad", "edit_from_reference"], needs: ["music"], inspired_by: "layerstage" },
  { id: "cut-before-word", name: "Cut one frame before the word", summary: "Picture changes land one frame before the word they illustrate.", how: "Place scene starts at word onset − 1 frame (needs word timing).", categories: ["talking_head", "faceless_explainer", "youtube_long"], needs: ["voiceover", "word-timing"], inspired_by: "voiceover-glass-reel (adapted)" },
  { id: "talking-hold-rules", name: "Talking-head hold rules", summary: "Holds of 1–2.6 s, nothing over 3 s; B-roll changes the picture, not zooms.", how: "Plan footage scenes so the speaker never holds > 3 s without a change of framing or an insert.", categories: ["talking_head"], needs: ["footage"], inspired_by: "NextPhase Editor V2 (adapted)" },
  { id: "density-falls-with-meaning", name: "Density falls with meaning", summary: "Busy graphics early, then fewer and calmer as the message lands.", how: "Front-load creative scenes and fast cuts; let the last 20–30 % breathe with one strong shot and a clean line.", categories: ["cinematic_montage", "youtube_long", "talking_head"], needs: [], inspired_by: "NextPhase Editor V3 (adapted)" },
  { id: "chapter-structure", name: "Chapter structure", summary: "Long-form sections with a title card language and visual continuity.", how: "A chapter scene per section (same layout, new number and title as params), recurring colour per chapter, pacing slower than shorts (shots 3–8 s).", categories: ["youtube_long", "faceless_explainer"], needs: ["html-renderer"], inspired_by: "layerstage" },
  // ---- Subject-aware (need a person cut-out)
  { id: "text-behind-subject", name: "Text behind the subject", summary: "A giant word sits between the background and the person.", how: "Needs a per-frame person matte: graphics alpha × (1 − mask), plus a face guard. Render externally with Python (programs allowed) and import as an external scene; keep the word as a parameterised note in the manifest.", categories: ["talking_head", "reel_short"], needs: ["footage", "programs", "python", "person-matte"], inspired_by: "claude-video-effects (MIT)" },
  { id: "face-tracked-punch", name: "Face-tracked punch-in", summary: "Zooms toward the tracked face on a stressed word, smoothed, capped at 2×.", how: "Needs face tracking: forward–backward exponential smoothing (τ 0.18 s), 1.45× punch with cubic ease-out over 0.18 s.", categories: ["talking_head"], needs: ["footage", "programs", "python", "face-tracking"], inspired_by: "claude-video-effects (MIT)" },
  // ---- Sound
  { id: "purposeful-sfx", name: "Purposeful sound design", summary: "A sound effect only where the picture makes a physical or emotional event.", how: "Every sfx audio entry has a cue saying why; typical gains: whoosh −15 dB, impact −9, pop −13, tick −12 relative to full scale; no sound on every transition.", categories: ALL, needs: [], inspired_by: "voiceover-glass-reel (adapted)" },
  { id: "music-bed-under-voice", name: "Music bed under the voice", summary: "Music 5–8 dB under narration, cut (not ducked) under a punchline, back on the next line.", how: "Separate music and narration audio entries; music volume ~0.35–0.5 under speech; plan intended silences in soundtrack.silences.", categories: ["talking_head", "faceless_explainer", "youtube_long", "product_ad"], needs: ["music", "voiceover"], inspired_by: "NextPhase Editor (adapted)" },
  { id: "intended-silence", name: "Intended silence", summary: "A planned beat of silence before a reveal or at a hard moment.", how: "Declare it in soundtrack.silences with a reason; audio_review then does not flag it.", categories: ["cinematic_montage", "talking_head", "product_ad"], needs: [], inspired_by: "NextPhase Editor V3 (adapted)" },
  { id: "loudness-master", name: "Loudness check", summary: "Final mix measured: about −14 LUFS integrated, peaks under −1 dBFS, no clipping.", how: "Call audio_review on the composition after import and fix what it reports (volume of the loudest track, fades on hard cuts).", categories: ALL, needs: ["ffmpeg"], inspired_by: "talking-head-reels (adapted)" },
  // ---- Process
  { id: "reference-pace-match", name: "Reference pace matching", summary: "Cut rhythm, shot lengths and colour progression measured from an authorised reference and adapted.", how: "reference_analyze a local reference file; adapt the cut rhythm and layout ideas, never its pictures or sound.", categories: ["edit_from_reference", "reel_short", "cinematic_montage"], needs: ["ffmpeg"], inspired_by: "NextPhase Editor V2 (adapted)" },
  { id: "stills-before-render", name: "Stills before full renders", summary: "Check scenes with a few rendered frames, fix, then render the whole thing.", how: "production_render_scene with frames 4 for each creative scene, then preview_sheet after import.", categories: ALL, needs: ["html-renderer"], inspired_by: "talking-head-reels (adapted)" },
  { id: "delivery-checks", name: "Delivery checks", summary: "Size, frame rate, frame count, length and colour verified on the final file.", how: "production_import checks the target; after export, compare the report with the target.", categories: ALL, needs: [], inspired_by: "editorial-film-edit (reference only)" },
];

export function techniqueById(id: string): Technique | undefined {
  return TECHNIQUES.find((t) => t.id === id);
}

export interface TechniqueStatus extends Technique {
  available: boolean;
  missing: Capability[];
}

/** Every technique with whether this computer and project can make it now. */
export function techniqueStatus(have: Set<Capability>, category?: ProCategory): TechniqueStatus[] {
  return TECHNIQUES.filter((t) => !category || t.categories.includes(category)).map((t) => {
    const missing = t.needs.filter((n) => !have.has(n));
    return { ...t, available: missing.length === 0, missing };
  });
}
