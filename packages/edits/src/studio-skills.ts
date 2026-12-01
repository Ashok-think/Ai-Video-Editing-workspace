/**
 * Studio skills: the specialists inside LayerStage's AI Creative Studio. A
 * connected agent (Codex, Claude Code, Gemini, ...) reads a skill's playbook
 * with the studio_skills tool and follows it: what the skill is for, when to
 * use it, what it needs, the steps with the tools to call, the measurable bar
 * its work has to clear and who takes over next.
 *
 * The bar is shared with the Quality Director (engine quality-director.ts),
 * which measures the same numbers on the rendered video: QUALITY_LIMITS holds
 * them, so a playbook and a review never disagree about a threshold.
 *
 * Pure data and text; no I/O.
 */
import { DEFAULT_MAX_HOLD } from "./subshots.ts";

export const STUDIO_SKILL_IDS = ["director", "reference", "research", "story", "cut", "look", "motion", "caption", "sound", "poster", "quality", "you"] as const;
export type StudioSkillId = (typeof STUDIO_SKILL_IDS)[number];

/** LayerStage MCP tools a playbook may name: the ones that exist now and the studio tools built alongside this module. */
export const STUDIO_TOOL_NAMES = [
  "speech_setup", "speech_timeline_import", "speech_transcribe", "speech_captions", "speech_semantic", "subshot_plan", "studio_asset_plan",
  "sound_library_index", "sound_plan", "sound_ducking", "sound_verify_sync", "earshot_status",
  "motion_kit", "motion_kit_install",
  "production_workspace", "production_write_file", "production_add_media", "production_render_scene", "production_import", "production_techniques",
  "reference_profile", "reference_analyze", "reference_interpret", "visual_review", "audio_review",
  "review_comment_add", "review_comments", "review_frame", "review_apply",
  "captions_add", "text_style_set", "filter_apply", "adjust_set", "media_import", "media_frames", "project_apply_patch", "export_composition", "preview_sheet",
  "studio_templates", "studio_reel_plan", "studio_reel_build", "speech_cut_plan", "cut_apply", "green_screen_key", "look_match", "music_bed",
  "studio_quality_review", "studio_skills",
  "poster_layouts", "poster_build", "poster_review", "poster_revise", "poster_inspect", "poster_reference", "render_preview", "media_search", "media_fetch",
] as const;
export type StudioToolName = (typeof STUDIO_TOOL_NAMES)[number];

/**
 * The numbers behind the quality bar. The Quality Director measures against
 * these; luma values are 0 (black) to 1 (white) on frames scaled to 64 px wide.
 */
export const QUALITY_LIMITS = {
  /** Frames sampled per second for the picture checks. */
  sample_fps: 6,
  /** Longest unchanged picture by section energy, seconds (the subshot planner's hold limits). */
  max_hold: DEFAULT_MAX_HOLD,
  /** Mean absolute luma difference between two samples 1/6 s apart under which the picture counts as unchanged. */
  static_luma_diff: 0.004,
  /** A frame is nearly empty when its mean edge energy and its luma standard deviation are both under these. */
  empty_edge_energy: 0.012,
  empty_luma_std: 0.05,
  /** This many nearly empty frames in a row are a problem (samples, or video frames around a transition). */
  empty_run_frames: 4,
  /** The first frames of every scene that must show a subject. */
  subject_frames: 3,
  /** A caption starts at most this far from its first spoken word, ms. */
  caption_start_ms: 80,
  /** Reading speed, characters (spaces included) per second on screen. */
  caption_max_cps: 17,
  /** Shortest time a caption stays on screen, seconds. */
  caption_min_seconds: 0.35,
  /** A sound effect's measured hit lands within this many frames of its event. */
  sfx_max_frames: 1,
  /** Music level under the voice while it speaks, dB (voice minus music). */
  music_under_voice_db: { min: 8, max: 12 },
  /** Integrated loudness of the mix, LUFS (social platforms normalise to about -14). */
  loudness_lufs: { min: -16, max: -12 },
  /** Highest true peak, dBFS. */
  true_peak_dbfs: -1,
} as const;

/**
 * Words a caption chunk should not end on, because the phrase continues past
 * them: articles, conjunctions, prepositions, auxiliaries and possessives.
 */
export const CAPTION_FUNCTION_WORDS: ReadonlySet<string> = new Set([
  "a", "an", "the",
  "and", "or", "but", "nor",
  "of", "to", "in", "on", "at", "for", "with", "from", "by", "into", "onto", "about", "over", "under", "than", "via", "as",
  "is", "are", "was", "were", "be", "am", "will", "would", "can", "could", "should", "must", "has", "have", "had", "do", "does", "did",
  "my", "your", "his", "its", "our", "their",
]);

export interface QualityBarItem {
  /** What is measured. */
  check: string;
  /** The pass condition in words, with its number and unit. */
  threshold: string;
  /** The same condition for programs. */
  limit: { min?: number; max?: number; unit: string };
  /** The tool that measures it. */
  measured_by: StudioToolName;
}

export interface StudioSkill {
  id: StudioSkillId;
  name: string;
  /** What the skill does, in one line. */
  job: string;
  use_when: string[];
  inputs: string[];
  /** Five to nine concrete steps; each names the tools it calls. */
  steps: string[];
  tools: StudioToolName[];
  quality_bar: QualityBarItem[];
  hands_off_to: StudioSkillId[];
}

const L = QUALITY_LIMITS;
const hold = L.max_hold;

const bar = {
  staticHold: { check: "Longest stretch where the picture does not change (captions hidden)", threshold: `at most ${hold.high} s at high energy, ${hold.mid} s at mid, ${hold.low} s at low`, limit: { max: hold.high, unit: "s" }, measured_by: "studio_quality_review" },
  emptyFrames: { check: `Nearly empty frames in a row (edge energy under ${L.empty_edge_energy} and luma standard deviation under ${L.empty_luma_std}), transition mid-points included`, threshold: `none: no run of ${L.empty_run_frames} or more frames`, limit: { max: L.empty_run_frames - 1, unit: "frames" }, measured_by: "studio_quality_review" },
  subject: { check: "Frames at a scene start with no visible subject", threshold: `none of a scene's first ${L.subject_frames} frames is nearly empty`, limit: { max: 0, unit: "frames" }, measured_by: "studio_quality_review" },
  captionStart: { check: "Caption start against its first spoken word on the measured speech timeline", threshold: `within ${L.caption_start_ms} ms`, limit: { max: L.caption_start_ms, unit: "ms" }, measured_by: "studio_quality_review" },
  captionCps: { check: "Caption reading speed", threshold: `at most ${L.caption_max_cps} characters per second`, limit: { max: L.caption_max_cps, unit: "characters/s" }, measured_by: "studio_quality_review" },
  captionMin: { check: "Time a caption stays on screen", threshold: `at least ${L.caption_min_seconds} s`, limit: { min: L.caption_min_seconds, unit: "s" }, measured_by: "studio_quality_review" },
  dangling: { check: "Caption chunks that end on a function word (the, of, and, to...) mid-phrase", threshold: "0", limit: { max: 0, unit: "captions" }, measured_by: "studio_quality_review" },
  captionOverlap: { check: "Caption boxes that overlap another text layer's box", threshold: "0", limit: { max: 0, unit: "overlaps" }, measured_by: "studio_quality_review" },
  musicUnder: { check: "Music under the voice while it speaks", threshold: `${L.music_under_voice_db.min} to ${L.music_under_voice_db.max} dB`, limit: { min: L.music_under_voice_db.min, max: L.music_under_voice_db.max, unit: "dB" }, measured_by: "studio_quality_review" },
  sfxSync: { check: "Distance from each sound effect's measured hit to its event, on the effects stem", threshold: `within ${L.sfx_max_frames} frame (33 ms at 30 fps)`, limit: { max: L.sfx_max_frames, unit: "frames" }, measured_by: "studio_quality_review" },
  loudness: { check: "Integrated loudness of the mix", threshold: `${L.loudness_lufs.min} to ${L.loudness_lufs.max} LUFS`, limit: { min: L.loudness_lufs.min, max: L.loudness_lufs.max, unit: "LUFS" }, measured_by: "audio_review" },
  peak: { check: "True peak of the mix", threshold: `at most ${L.true_peak_dbfs} dBFS, no clipped samples`, limit: { max: L.true_peak_dbfs, unit: "dBFS" }, measured_by: "audio_review" },
  contrast: { check: "Text contrast against the pixels behind it", threshold: "at least 3:1", limit: { min: 3, unit: "ratio" }, measured_by: "visual_review" },
  safeZone: { check: "Text outside the safe zone (5% sides and top, 8% bottom)", threshold: "0 layers", limit: { max: 0, unit: "layers" }, measured_by: "visual_review" },
  sameLayout: { check: "Scene pairs with nearly the same composition", threshold: "similarity under 0.92 for every pair", limit: { max: 0.92, unit: "similarity" }, measured_by: "visual_review" },
  openFixes: { check: "Open fix requests after the last Quality Director pass", threshold: "0", limit: { max: 0, unit: "requests" }, measured_by: "studio_quality_review" },
} satisfies Record<string, QualityBarItem>;

export const STUDIO_SKILLS: readonly StudioSkill[] = [
  {
    id: "director",
    name: "Film Director",
    job: "Turns the brief into one clear direction and runs the other skills in order until the Quality Director signs off.",
    use_when: ["A new AI Creative Studio job starts", "The brief leaves format, audience, tone or energy open", "Several skills have to agree on one timeline"],
    inputs: ["The person's brief: request, topic, audience, goal, mood", "The job target from production_workspace: size, fps, exact length, strategy", "Reference media or links, if any", "Media the person offered"],
    steps: [
      "Call production_workspace and read the target, strategy, techniques and README; the size, fps and length are a contract.",
      "Call studio_templates and pick the template that fits (narrated explainer, listicle, tutorial, promo); say in one sentence why it fits.",
      "Write the direction in the shape of the chosen studio_templates entry: the hook in the first second, what the viewer learns, the call to action, and the energy (low, mid or high) of each section.",
      "When there is a reference, open the reference playbook with studio_skills first and adopt its measured pacing, never its footage or sound.",
      "Plan with studio_reel_plan (story), then hand media to research and the timeline to cut, look, motion, caption and sound, in that order.",
      "Build with studio_reel_build, or with the production_import path for custom scenes, so the result lands in the target composition.",
      "Run studio_quality_review; route each fix request to the skill it names, then run it again until it passes or its passes run out.",
      "Tell the person what was made, what studio_quality_review measured, and what is still open.",
    ],
    tools: ["production_workspace", "studio_templates", "studio_skills", "studio_reel_plan", "studio_reel_build", "production_import", "studio_quality_review"],
    quality_bar: [{ check: "Length of the imported composition against the target", threshold: "within 0.05 s", limit: { max: 0.05, unit: "s" }, measured_by: "production_import" }, bar.openFixes],
    hands_off_to: ["reference", "story", "research", "quality", "you"],
  },
  {
    id: "reference",
    name: "Reference Analyst",
    job: "Measures an authorised reference and turns its pacing, framing and type into targets for an original video.",
    use_when: ["The person adds a reference video or still", "The brief says \"like this\" or \"in this style\"", "The cut feels off and a reference exists to compare with"],
    inputs: ["A local reference video or image the person may analyse", "Reference links, analysed only if they really open"],
    steps: [
      "Run reference_profile on a reference video: shots, cuts per minute, shot lengths, energy by quarter, camera movement, hook and ending.",
      "For a link, call reference_analyze; when it reports the link cannot be opened, tell the person and ask for a local file. Never claim it was analysed.",
      "Look at the frames reference_profile saved and record typography, layout, transitions and treatment with reference_interpret, each with frame times and a confidence.",
      "Turn the reference_profile numbers into targets: cuts per minute, median shot, first cut, and low, mid or high energy per quarter (45 cuts/min and up is high, 25 to 45 mid).",
      "List what to adapt and what to leave; note it in reference_interpret. Reference frames, artwork and sound never go into the video.",
      "After the build, compare with visual_review and the reference asset; report the plain differences, not a score.",
    ],
    tools: ["reference_profile", "reference_analyze", "reference_interpret", "visual_review"],
    quality_bar: [
      { check: "Observations recorded without a frame time", threshold: "0", limit: { max: 0, unit: "observations" }, measured_by: "reference_interpret" },
      { check: "Cut rate of the video against the reference", threshold: "within 20% of the reference's cuts per minute", limit: { max: 20, unit: "%" }, measured_by: "visual_review" },
    ],
    hands_off_to: ["story", "cut", "look", "motion"],
  },
  {
    id: "research",
    name: "Research and Media Producer",
    job: "Finds or makes every image, clip and sound the plan needs, and records the licence and origin of each.",
    use_when: ["The shot plan shows things the project does not have yet", "The person offered media or a sound folder to sort", "A source's licence or origin is unclear"],
    inputs: ["The shot plan with the subject of each shot", "Media the person offered", "The person's sound folder or zip, if any"],
    steps: [
      "List every picture and sound the plan needs and mark which ones the person's media covers; check candidates with media_frames for watermarks and burned-in text.",
      "Bring files in with media_import (allowed folders or https links) or, for a production package, production_add_media.",
      "Inspect the actual media, then call studio_asset_plan with a purpose (claim, proof, context or reveal), declared subject tags, role and focal box for each story beat. Use the same beat ids as reel segment ids so saved image bindings feed studio_reel_build. Keep protected choices; video intervals guide native footage placement. This tool ranks metadata, not image meaning.",
      "Record origin, author, licence and usage for every source in the manifest production_import reads; use nothing whose licence does not allow changes and commercial use unless the person confirms.",
      "Where nothing licensed fits, make original artwork as scenes built from motion_kit components; never use logos, insignia or identifiable people without consent.",
      "Index the person's sounds with sound_library_index; music-length files stay blocked until the person confirms the rights.",
      "Make the music bed with music_bed, or use a track the person supplied with its licence; note which.",
    ],
    tools: ["media_frames", "media_import", "studio_asset_plan", "production_add_media", "production_import", "motion_kit", "sound_library_index", "music_bed"],
    quality_bar: [
      { check: "Sources without a stated licence and origin", threshold: "0", limit: { max: 0, unit: "sources" }, measured_by: "production_import" },
      { check: "Blocked sounds used", threshold: "0", limit: { max: 0, unit: "files" }, measured_by: "sound_library_index" },
    ],
    hands_off_to: ["story", "cut", "look", "sound"],
  },
  {
    id: "story",
    name: "Story and Shot Planner",
    job: "Writes the script and lays the shot plan on the measured speech timeline, so every picture change has a reason.",
    use_when: ["There is narration or dialogue", "A listicle, tutorial or explainer needs numbered beats", "Shots hold too long or change for no reason"],
    inputs: ["The direction and section energies", "Narration audio, or a script for a voice", "Reference targets, if any"],
    steps: [
      "Write the story for the actual subject: a visible opening, one idea per beat, evidence or demonstration, then a satisfying finish. Read studio_templates only when that vocabulary fits; use original scenes or native footage when it does not.",
      "Time the words from the real audio with speech_transcribe, or speech_timeline_import with the voice service's alignment; fix the cause when validation is not ok.",
      "Find the beats with speech_semantic: mentions of what the video is about, numbers, list markers and sentence ends.",
      "Give each beat a visual purpose and use studio_asset_plan to select inspected source media and framing. A proof beat needs actual evidence; unrelated decorative stock is not a substitute. Music may guide a justified cut, never force every picture change.",
      "Plan the reel with studio_reel_plan, or plan shots yourself and split them with subshot_plan; give every shot an energy.",
      "Keep the narration continuous across picture cuts; put inserts inside sentences on the words they show, using the subshot_plan anchors.",
      "Pass subshot_plan's visual_events to sound and the shot list to cut, motion and caption.",
    ],
    tools: ["studio_templates", "studio_asset_plan", "speech_transcribe", "speech_timeline_import", "speech_semantic", "studio_reel_plan", "subshot_plan"],
    quality_bar: [
      { check: "Share of the voiced audio covered by timed words", threshold: "at least 0.8", limit: { min: 0.8, unit: "share" }, measured_by: "speech_timeline_import" },
      { check: "Longest planned subshot", threshold: `at most ${hold.high} s at high energy, ${hold.mid} s at mid, ${hold.low} s at low`, limit: { max: hold.high, unit: "s" }, measured_by: "subshot_plan" },
    ],
    hands_off_to: ["research", "cut", "motion", "caption", "sound"],
  },
  {
    id: "cut",
    name: "Cut Editor",
    job: "Times every picture change: trims pauses, fillers and retakes, splits long holds and lands cuts on words and beats.",
    use_when: ["Footage or a talking head has pauses, fillers or retakes", "A shot holds longer than its energy allows", "Cuts should land on words or beats"],
    inputs: ["The speech timeline", "The shot plan with energies", "Beat times of the music, if any"],
    steps: [
      "Plan removals with speech_cut_plan: long pauses, fillers and repeated takes, each with its reason; keep the stronger take of a repeated line.",
      "Apply them with cut_apply, so every removal is an ordinary edit the person can undo.",
      "Split long holds with subshot_plan at phrase starts, pauses or beats, within the hold limits for each energy.",
      "For a subject shot on green, key it with green_screen_key before graphics go behind it.",
      "Check the rhythm on a contact sheet with preview_sheet.",
      "Run studio_quality_review and clear every static-hold, empty-frame and transition request it returns.",
    ],
    tools: ["speech_cut_plan", "cut_apply", "subshot_plan", "green_screen_key", "preview_sheet", "studio_quality_review"],
    quality_bar: [bar.staticHold, bar.emptyFrames, { check: "Silence the soundtrack plan does not declare", threshold: "none longer than 1 s", limit: { max: 1, unit: "s" }, measured_by: "audio_review" }],
    hands_off_to: ["motion", "caption", "sound", "quality"],
  },
  {
    id: "look",
    name: "Look",
    job: "Grades every shot to one consistent look and keeps the text readable on top of it.",
    use_when: ["Shots come from different sources, cameras or days", "A reference's colour should be matched", "Text is hard to read over the picture"],
    inputs: ["The shots", "A hero frame, or the reference's look notes"],
    steps: [
      "Pick a hero frame for each sequence with media_frames or preview_sheet.",
      "Match each shot to it with look_match; it sets adjust values the person can still change.",
      "Put a named look on top with filter_apply, or fine-tune exposure, contrast, saturation and temperature with adjust_set.",
      "Check text contrast with visual_review; darken, blur or box the area behind any text under 3:1.",
      "Look at the whole video on one preview_sheet and fix shots that still stand out.",
    ],
    tools: ["media_frames", "preview_sheet", "look_match", "filter_apply", "adjust_set", "visual_review"],
    quality_bar: [bar.contrast, { check: "Black or white stretches of 3 or more samples", threshold: "0", limit: { max: 0, unit: "stretches" }, measured_by: "visual_review" }],
    hands_off_to: ["motion", "caption", "quality"],
  },
  {
    id: "motion",
    name: "Motion Design Producer",
    job: "Builds the animated scenes and graphics that show what the narration says, timed to the words.",
    use_when: ["A shot needs a title, number, chart, interface, callout or kinetic text", "Original artwork has to replace stock media", "A hold needs movement inside it"],
    inputs: ["The shot plan with the word each graphic lands on", "Look notes and fonts", "Images and clips from research"],
    steps: [
      "Read the components with motion_kit and pick ones that show the idea: a counter for a number, a device frame for an app, a callout for a detail.",
      "Copy the kit into each scene folder with motion_kit_install.",
      "Write each scene with production_write_file; time every entrance from the speech timeline, not by eye, and show the subject from the scene's first frame.",
      "Render with production_render_scene and look at the frames; rework weak or empty ones before importing.",
      "Change scale and layout between sections so no two scenes share one composition; check it with visual_review.",
      "Keep titles and captions as native manifest texts so the person can edit them, then import with production_import or studio_reel_build.",
      "Check the result on a preview_sheet.",
    ],
    tools: ["motion_kit", "motion_kit_install", "production_write_file", "production_render_scene", "visual_review", "production_import", "studio_reel_build", "preview_sheet"],
    quality_bar: [bar.subject, bar.emptyFrames, bar.sameLayout, bar.safeZone],
    hands_off_to: ["caption", "sound", "quality"],
  },
  {
    id: "caption",
    name: "Caption and Subject Composer",
    job: "Puts word-timed captions where they read well, clear of the subject and of other text.",
    use_when: ["There is speech", "Captions look late, rushed or broken mid-phrase", "Text collides with the subject or with other text"],
    inputs: ["The measured speech timeline", "Where the subject sits in each scene"],
    steps: [
      "Group the words with speech_captions: at most 3 words and 18 characters, breaking on pauses and punctuation.",
      "Where a chunk ends on a function word such as \"the\", \"of\" or \"and\", move that word to the next chunk before captions_add.",
      "Place them with captions_add, passing the words and start_seconds where the voice starts, or as manifest texts with role caption.",
      "Keep each caption clear of the subject and of other text; check the boxes on a preview_sheet.",
      "Style the emphasised words with text_style_set rather than whole lines, and keep the size at least 28 px per 1920 px of height.",
      "When the timing is estimated, speech_captions says so: label those captions as estimated to the person.",
      "Run studio_quality_review and clear every caption request.",
    ],
    tools: ["speech_captions", "captions_add", "preview_sheet", "text_style_set", "studio_quality_review"],
    quality_bar: [bar.captionStart, bar.captionCps, bar.captionMin, bar.dangling, bar.captionOverlap],
    hands_off_to: ["sound", "quality"],
  },
  {
    id: "sound",
    name: "Audio Producer",
    job: "Mixes voice, music and effects so the words stay clear and every effect lands on its event.",
    use_when: ["There is narration or music", "Effects are wanted on cuts, hits and reveals", "The mix is quiet, loud, clipped or muddy"],
    inputs: ["The narration", "Visual events from subshot_plan", "The person's sound library or the bundled sounds", "A music bed, or a brief for one"],
    steps: [
      "Make the bed with music_bed, or use the licensed track the person supplied.",
      "Place effects with sound_plan on the visual events, so each sound's hit, not the start of its file, lands on the event; keep each cue.",
      "Duck the bed under the voice with sound_ducking so it sits 8 to 12 dB under the speech.",
      "Fade every bed in and out; audio_review reports abrupt starts and stops.",
      "Check the mix with audio_review: about -14 LUFS, true peak under -1 dBFS, no clipping, no undeclared silence.",
      "After export_composition, measure the hits with sound_verify_sync and move any effect more than a frame off.",
      "Check earshot_status before offering generated effects, and report every sound's source and licence.",
    ],
    tools: ["music_bed", "sound_plan", "sound_ducking", "audio_review", "export_composition", "sound_verify_sync", "earshot_status"],
    quality_bar: [bar.musicUnder, bar.sfxSync, bar.loudness, bar.peak],
    hands_off_to: ["quality"],
  },
  {
    id: "poster",
    name: "Poster Designer",
    job: "Designs posters, thumbnails and banners as native layers: one message, a clear focal point, readable from a distance.",
    use_when: ["The person asks for a poster, thumbnail, cover, banner or social image", "A video needs its own cover frame or a matching still"],
    inputs: ["The one message (2-7 word headline)", "The format (4:5 feed, 9:16 story, 1:1, 16:9 thumbnail, A4)", "A licensed photo when one serves the message, with the part that must stay visible"],
    steps: [
      "Ask first, in one message, only the essentials the brief does not answer (purpose, size, audience, exact text, style, brand, reference, date); then reduce it to one headline of 2-7 words, an optional kicker, one supporting line and one call to action; poster_layouts says which words each layout uses.",
      "With a reference, call poster_reference: look at it, describe its layout, type, palette, spacing and treatment, and follow that direction with the person's own content (never copy its words, photo or logo).",
      "Pick a layout with poster_layouts: full-bleed or magazine for a strong portrait photo, duotone for events and music, swiss for design-led announcements, collage for two to four photos, hero-top for a landscape photo on a portrait poster, split for 16:9, type-only or big-stat without a photo; keep the layout's font pairing unless the brand has its own.",
      "Use a real photo, not generated art: the person's own (media_import with its licence), or an open-licence one from media_search with concrete nouns, chosen from its preview and brought in with media_fetch (it keeps the credit). Decide the focus box from the picture (media_frames), never by guess.",
      "Build it with poster_build; it fits the text with the real fonts and puts colours and fonts on brand tokens so the person can change them in one place.",
      "Look at the real canvas with poster_inspect (image, layers, measured review) and describe it; fix every contrast, size, overlap and outside-the-canvas problem, and anything off-brief, with poster_revise (it rebuilds from the saved spec and corrects legibility), then inspect again.",
      "Look at the PNG from poster_build (or export_composition after edits) yourself: one focal point, the headline readable at thumbnail size, nothing important cropped.",
      "For a set (story, feed and thumbnail), call poster_build once per format with the same words and photo so they read as one campaign.",
    ],
    tools: ["poster_layouts", "poster_reference", "media_search", "media_fetch", "media_import", "media_frames", "poster_build", "poster_inspect", "poster_review", "poster_revise", "render_preview", "project_apply_patch", "export_composition"],
    quality_bar: [
      { check: "Text contrast against the real pixels behind it", threshold: "at least 4.5:1, or 3:1 for text at least 4.5% of the short side", limit: { min: 4.5, unit: "ratio" }, measured_by: "poster_review" },
      { check: "Smallest text", threshold: "at least 2% of the short side (credits 1.3%)", limit: { min: 0.02, unit: "share of short side" }, measured_by: "poster_review" },
      { check: "Text layers that overlap or leave the canvas", threshold: "0", limit: { max: 0, unit: "layers" }, measured_by: "poster_review" },
      { check: "Share of the poster covered by text", threshold: "4% to 50%", limit: { min: 0.04, max: 0.5, unit: "share" }, measured_by: "poster_review" },
    ],
    hands_off_to: ["you"],
  },
  {
    id: "quality",
    name: "Quality Director",
    job: "Measures the rendered result against every skill's bar and returns timecoded revision requests.",
    use_when: ["After every import or revision", "Before telling the person the video is finished"],
    inputs: ["The imported composition", "The speech timeline and sound plan in creative/", "The energy of each section"],
    steps: [
      "Run studio_quality_review on the composition with its energy (low, mid or high), or the reference it follows.",
      "Read the requests studio_quality_review returns: a fix breaks a bar; an improve is a suggestion with the measurement behind it.",
      "Hand each request to the skill it names, with its time range and the change asked for; studio_skills has their playbooks.",
      "After the changes, run studio_quality_review again; it counts its passes and stops after max_passes (2).",
      "When studio_quality_review reports done with requests still open, list them for the person in plain words; never say they were fixed.",
      "Say that every result is measured from rendered frames and mixed samples (visual_review, audio_review and sound_verify_sync underneath), not watched or listened to.",
    ],
    tools: ["studio_quality_review", "studio_skills", "visual_review", "audio_review", "sound_verify_sync"],
    quality_bar: [bar.openFixes, { check: "Automatic Quality Director passes", threshold: "at most 2", limit: { max: 2, unit: "passes" }, measured_by: "studio_quality_review" }],
    hands_off_to: ["cut", "look", "motion", "caption", "sound", "you"],
  },
  {
    id: "you",
    name: "You",
    job: "Keeps the person in charge: their circled comments, approvals and taste come before any plan.",
    use_when: ["The person circles something or leaves a frame comment", "A choice needs rights, money or taste only the person can give", "The Quality Director has requests left after its last pass"],
    inputs: ["Frame comments", "The person's answers and approvals"],
    steps: [
      "Read the open comments with review_comments; each is an edit request scoped to the circled layers.",
      "Look at the commented frame with review_frame before changing anything.",
      "Make only the asked change with review_apply; it refuses patches outside the scope or with no effect.",
      "When something cannot be done, say why in a note with review_comment_add.",
      "Ask before using media without a clear licence, paying for a service or installing anything; then export with export_composition when the person asks.",
    ],
    tools: ["review_comments", "review_frame", "review_apply", "review_comment_add", "export_composition"],
    quality_bar: [{ check: "Layers changed outside the comment's scope", threshold: "0", limit: { max: 0, unit: "layers" }, measured_by: "review_apply" }, { check: "Open comments left without an answer", threshold: "0", limit: { max: 0, unit: "comments" }, measured_by: "review_comments" }],
    hands_off_to: ["director", "quality"],
  },
];

export function isStudioSkillId(id: string): id is StudioSkillId {
  return (STUDIO_SKILL_IDS as readonly string[]).includes(id);
}

export function studioSkill(id: string): StudioSkill | undefined {
  return STUDIO_SKILLS.find((s) => s.id === id);
}

/** One skill's playbook as markdown. Throws for an unknown id. */
export function skillPlaybook(id: string): string {
  const s = studioSkill(id);
  if (!s) throw new Error(`Unknown studio skill "${id}". Skills: ${STUDIO_SKILL_IDS.join(", ")}`);
  const names = new Map(STUDIO_SKILLS.map((x) => [x.id, x.name]));
  return [
    `# ${s.name} (${s.id})`,
    "",
    s.job,
    "",
    "## Use when",
    ...s.use_when.map((u) => `- ${u}`),
    "",
    "## Inputs",
    ...s.inputs.map((i) => `- ${i}`),
    "",
    "## Steps",
    ...s.steps.map((step, i) => `${i + 1}. ${step}`),
    "",
    "## Tools",
    s.tools.map((t) => `\`${t}\``).join(", "),
    "",
    "## Quality bar",
    ...s.quality_bar.map((q) => `- ${q.check}: ${q.threshold} (measured by \`${q.measured_by}\`)`),
    "",
    "## Hands off to",
    s.hands_off_to.map((h) => `${names.get(h)} (${h})`).join(", "),
    "",
  ].join("\n");
}

/** The skills in at most 12 lines: one per skill under a heading. */
export function skillsSummary(): string {
  return [
    "Studio skills (studio_skills with a skill id returns its playbook):",
    ...STUDIO_SKILLS.map((s) => `- ${s.id}: ${s.name}. ${s.job}`),
  ].join("\n");
}
