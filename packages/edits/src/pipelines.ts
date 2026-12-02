/**
 * Production pipelines for the AI Creative Studio: the order a finished video is made in, audio first.
 *
 * The person's request decides the audio (audioIntent): a script in the brief is used word for word; no script
 * means the agent writes one and the person approves it in a pop-up; the person's own recording is transcribed
 * with Whisper and the picture is cut to it; "no audio" means no audio. Then one pipeline is chosen
 * (choosePipeline) and its steps go to the agent with the tools for each step. "Reference edit" is the Demo C
 * recipe: measure an authorised reference, take its rhythm, lay the audio first, cut to the words and beats, and
 * land every sound effect's hit on its visual event.
 */
import { CAMERA_RULE, LOOK_RULE } from "./style-library.ts";
import { sfxGuide } from "./sound-design.ts";

export type NarrationPlan = "script" | "write" | "own" | "none";

export interface AudioIntent {
  narration: NarrationPlan;
  music: boolean;
  sfx: boolean;
  /** The script found in the brief, word for word, when narration is "script". */
  script?: string;
  /** Why each choice was made, in words, for the agent and the activity panel. */
  reasons: string[];
}

const LABEL = "(narration|narration script|script|voice[- ]?over|voiceover|vo|voice script|spoken script|what (?:the )?(?:narrator|voice) says)";
/** "Narration: ...", "**Script:**", "VO - ..." (a separator is required), or a markdown heading "## Narration". */
const HEADING = new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*\\*|__)?\\s*${LABEL}\\b\\s*(?:\\*\\*|__)?\\s*[:\\-–—]\\s*(?:\\*\\*|__)?\\s*(.*)$`, "i");
const HEADING_LINE = new RegExp(`^\\s*#{1,6}\\s*${LABEL}\\s*$`, "i");
/** A new section starts: a markdown heading, a bold label line, or a "Label:" line. */
const SECTION = /^\s*(#{1,6}\s+\S|\*\*[^*]+\*\*\s*:?\s*$|__[^_]+__\s*:?\s*$|[A-Z][A-Za-z /&-]{2,40}:\s*$)/;

/**
 * The narration script written in a brief: the text under a "Narration:", "Script:" or "Voice-over:" label (on the
 * same line or the lines after it, up to the next section), without surrounding quotes. Undefined when the brief
 * has none, or when it is shorter than 8 words (a label, not a script).
 */
export function extractScript(brief: string): string | undefined {
  // A label after a finished sentence on the same line ("No music. Script: ...") starts its own line.
  const lines = brief
    .replace(/\r\n/g, "\n")
    .replace(/([.!?])[ \t]+(narration|script|voice[- ]?over|voiceover|vo)[ \t]*:/gi, "$1\n$2:")
    .split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]!) ?? HEADING_LINE.exec(lines[i]!);
    if (!m) continue;
    const body: string[] = [];
    const rest = (m[2] ?? "").trim();
    if (rest) body.push(rest);
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j]!;
      if (SECTION.test(line) && body.join(" ").trim()) break;
      if (SECTION.test(line)) continue;
      body.push(line.trim());
    }
    let text = body.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    // A quoted script ends at its closing quote (one followed by the end of a line), not at the next section.
    if (/^["“]/.test(text)) {
      const close = /["”](?=[ \t]*(?:\n|$))/g;
      close.lastIndex = 1;
      const end = close.exec(text);
      if (end) text = text.slice(1, end.index);
    }
    text = text.replace(/^["“”']+|["“”']+$/g, "").trim();
    if (text.split(/\s+/).filter(Boolean).length >= 8) return text;
  }
  return undefined;
}

const NO_AUDIO = /\b(no|without|zero)\s+(audio|sound(?!\s*effects?)|soundtrack)\b|\b(silent|mute[d]?)\s+(video|film|reel)\b/i;
const NO_NARRATION = /\b(no|without)\s+(narration|narrator|voice[- ]?over|voiceover|voice|vo|speech|talking)\b|\bmusic only\b|\bonly music\b/i;
const NO_MUSIC = /\b(no|without)\s+(background\s+)?music\b/i;
const NO_SFX = /\b(no|without)\s+(sfx|sound effects?|effects sounds?)\b/i;
const OWN_AUDIO = /\b(my|this|the attached|attached|our)\s+(own\s+)?(audio|voice[- ]?over|voiceover|voice|recording|narration|vo|audio file|podcast|speech)\b|\buse (?:this|my) (?:audio|voice|recording)\b/i;

/**
 * What the person wants to hear. `ownAudio`: audio files the person attached or offered that could be their
 * narration (a voice recording); they count when the brief says so ("this is my audio") or `ownAudioIsNarration` (the\n * person marked them in the app). Explicit words win: "no audio" turns everything off, "no narration" only the voice.
 */
export function audioIntent(brief: string, opts: { ownAudio?: string[]; ownAudioIsNarration?: boolean } = {}): AudioIntent {
  const reasons: string[] = [];
  if (NO_AUDIO.test(brief)) {
    reasons.push("the brief asks for no audio");
    return { narration: "none", music: false, sfx: false, reasons };
  }
  const music = !NO_MUSIC.test(brief);
  const sfx = !NO_SFX.test(brief);
  if (!music) reasons.push("the brief asks for no music");
  if (!sfx) reasons.push("the brief asks for no sound effects");
  const own = (opts.ownAudio ?? []).length > 0 && (opts.ownAudioIsNarration === true || OWN_AUDIO.test(brief));
  if (own) {
    reasons.push(`the person's own recording (${opts.ownAudio!.join(", ")}) is the narration`);
    return { narration: "own", music, sfx, reasons };
  }
  if (NO_NARRATION.test(brief)) {
    reasons.push("the brief asks for no narration");
    return { narration: "none", music, sfx, reasons };
  }
  const script = extractScript(brief);
  if (script) {
    reasons.push("the brief contains the narration script");
    return { narration: "script", music, sfx, script, reasons };
  }
  reasons.push("the brief has no script, so the agent writes one and the person approves it");
  return { narration: "write", music, sfx, reasons };
}

/** How the person's pop-up choice reaches the job (the approval's direction text starts with one of these). */
export const OWN_SCRIPT_CHOICE = "Use this narration script word for word:";
export const NO_NARRATION_CHOICE = "No narration: make it with music, sound effects and words inside the scenes only.";

/** The audio after the person's pop-up choice: their own script, no narration, or the script of the direction they chose. */
export function applyAudioChoice(intent: AudioIntent, direction: string | undefined, chosenScript?: string): AudioIntent {
  const d = (direction ?? "").trim();
  if (d.startsWith(NO_NARRATION_CHOICE)) return { ...intent, narration: "none", script: undefined, reasons: [...intent.reasons, "the person chose no narration"] };
  if (d.startsWith(OWN_SCRIPT_CHOICE)) {
    const script = d.slice(OWN_SCRIPT_CHOICE.length).trim();
    if (script) return { ...intent, narration: "script", script, reasons: [...intent.reasons, "the person wrote the script"] };
  }
  if (chosenScript && intent.narration === "write") return { ...intent, narration: "script", script: chosenScript, reasons: [...intent.reasons, "the person approved the agent's script"] };
  return intent;
}

export type PipelineId = "own-audio" | "script-voice" | "reference-edit" | "music-cut" | "picture-only";

export interface PipelineStep {
  name: string;
  /** What to do, concretely. */
  do: string;
  tools: string[];
  /** How the step is checked. */
  done_when: string;
}

export interface Pipeline {
  id: PipelineId;
  name: string;
  summary: string;
  steps: PipelineStep[];
}

const STEP = {
  listen: { name: "Listen to the person's audio", do: "Transcribe the person's recording with speech_transcribe (Whisper) for word times and phrases. Read the words: they are the story. Never generate another voice and never change the recording's words or timing.", tools: ["speech_transcribe"], done_when: "a word timeline covers the whole recording" },
  script: { name: "Script", do: "Use the approved script word for word (the person's script, or the one they chose). Fit it to the length at about 2.3 to 2.6 words a second; if it cannot fit, shorten it only with the person's approval.", tools: [], done_when: "the narration text is fixed" },
  voice: { name: "Voice with ElevenLabs", do: "Generate the narration with the ElevenLabs MCP tools (a natural voice that fits the brief), save the file, and bring it in with media_import. Never use a local text-to-speech voice (Windows voices, Kokoro).", tools: ["media_import"], done_when: "one narration file of about the target length is in the project" },
  timing: { name: "Word timing with Whisper", do: "Run speech_transcribe on the narration for word times (or use the provider's alignment when it returns one). Every cut, title and effect is placed against these times.", tools: ["speech_transcribe"], done_when: "every word has a start and end time" },
  music: { name: "Music and beat grid", do: "Use the person's music when offered, else music_bed for an original bed whose energy follows the story; keep its beat grid. Music sits 8 to 12 dB under the voice.", tools: ["music_bed"], done_when: "a music file and its beats" },
  reference: { name: "Measure the reference", do: "reference_profile the reference video: cuts a minute, shot lengths, camera moves, energy by quarter, hook and ending. reference_interpret what you see at timestamps (type, collage, masks, transitions). Take its rhythm and devices, never its footage, artwork or sound.", tools: ["reference_profile", "reference_interpret"], done_when: "a saved profile with measured pacing" },
  style: { name: "Style", do: "studio_styles with the request (or the style the person chose): follow its palette, type, devices, motion and rhythm.", tools: ["studio_styles"], done_when: "one style named" },
  cuts: { name: "Cut plan on words and beats", do: "Plan shots so cuts land on phrase ends, stressed words and music beats (speech_cut_plan, subshot_plan). The reference's or style's shot lengths are the target; the words and beats decide the exact frames. No shot holds still longer than about 2 s.", tools: ["speech_cut_plan", "subshot_plan"], done_when: "a timed shot list with a reason for every cut" },
  scenes: { name: "Generate the scenes", do: `Write each shot as an original scene (production_write_file, HTML/SVG/Canvas, deterministic from seek(t)) in the chosen style, render it once (production_render_scene returns its frames as pictures: look at them), then compare all scenes together (preview_sheet) and rewrite only the scenes that are weak, once. At most two renders per scene: rewriting every scene again and again makes the job slow without making it better. Titles and labels live inside the scenes. ${CAMERA_RULE} ${LOOK_RULE}`, tools: ["production_workspace", "production_write_file", "production_add_media", "production_render_scene", "media_search", "media_fetch", "motion_kit"], done_when: "every shot is rendered at full length" },
  sfx: { name: "Sound effects on visual hits", do: `List the visual events (a cut, a hit, a reveal, a click, a stamp). sound_plan places a sound on each so its measured hit lands on the event: the person's sound library first (pass its folder as library_dir; sound_plan reads its saved index.json, and sound_library_index is needed only for a folder without one), then sounds made with earshot_make, then the bundled ones. Every effect keeps its cue.\n${sfxGuide()}`, tools: ["sound_library_index", "sound_plan", "earshot_make", "media_import", "media_add"], done_when: "every effect has a cue, sits on a visible moment and lands within one frame" },
  captions: { name: "Captions (only when asked)", do: "Add captions only when the person asks for captions or subtitles: the scenes already carry the words as kinetic type, and a second line of captions under them is clutter. When asked: speech_captions from the word timeline, small, in one place, never over the kinetic type. The person can also add them later with Auto captions in the Captions panel.", tools: ["speech_captions"], done_when: "no captions unless asked; asked-for captions start within 120 ms of their words" },
  mix: { name: "Mix", do: "sound_ducking lowers the music under every phrase; the whole mix sits at -16 to -12 LUFS with a true peak at most -1 dBFS. Declare intended silences in the soundtrack plan.", tools: ["sound_ducking"], done_when: "audio_review passes" },
  build: { name: "Build the timeline", do: "Write manifest.json (scenes, voice, music and every effect with its cue) and production_import it into the target composition, once; import again only to fix what a review found. The timeline then shows the picture, voice, music and effects tracks.", tools: ["production_write_file", "production_import"], done_when: "the import succeeds" },
  verify: { name: "Review", do: "preview_sheet, visual_review, audio_review and sound_verify_sync, then studio_quality_review (with reference_asset_id when there is a reference). Fix what they find without removing voice, music or effects. Do not export: the person exports after reviewing.", tools: ["preview_sheet", "visual_review", "audio_review", "sound_verify_sync", "studio_quality_review"], done_when: "no fix requests left, or the passes are used up and the rest is reported" },
} satisfies Record<string, PipelineStep>;

export const PIPELINES: Readonly<Record<PipelineId, Pipeline>> = {
  "own-audio": { id: "own-audio", name: "Your audio, edited", summary: "The person's recording is the spine: Whisper times every word, and the picture, captions and effects are cut to it.", steps: [STEP.listen, STEP.style, STEP.music, STEP.cuts, STEP.scenes, STEP.sfx, STEP.captions, STEP.mix, STEP.build, STEP.verify] },
  "script-voice": { id: "script-voice", name: "Script to voice to picture", summary: "Audio first: the script becomes an ElevenLabs voice, Whisper times its words, then music, cuts, scenes and effects follow the words.", steps: [STEP.script, STEP.voice, STEP.timing, STEP.style, STEP.music, STEP.cuts, STEP.scenes, STEP.sfx, STEP.captions, STEP.mix, STEP.build, STEP.verify] },
  "reference-edit": { id: "reference-edit", name: "Reference edit (Demo C)", summary: "Measure an authorised reference, take its rhythm and devices, lay the audio first, cut to the words and beats at the reference's pace, and land every effect on its event; then compare the result with the reference.", steps: [STEP.reference, STEP.script, STEP.voice, STEP.timing, STEP.music, STEP.cuts, STEP.scenes, STEP.sfx, STEP.captions, STEP.mix, STEP.build, STEP.verify] },
  "music-cut": { id: "music-cut", name: "Cut to music", summary: "No narration: the music's beats and sections drive the cuts; on-screen words inside the scenes carry the story.", steps: [STEP.style, STEP.music, STEP.cuts, STEP.scenes, STEP.sfx, STEP.mix, STEP.build, STEP.verify] },
  "picture-only": { id: "picture-only", name: "Picture only", summary: "The person asked for no audio: motion and pacing carry the video, with no voice, music or effects.", steps: [STEP.style, STEP.cuts, STEP.scenes, STEP.build, STEP.verify] },
};

/** The pipeline for this audio choice; a reference makes it a reference edit when there is narration. */
export function choosePipeline(intent: AudioIntent, opts: { reference?: boolean } = {}): Pipeline {
  if (intent.narration === "own") {
    // "This is my audio, edit like this": the reference's rhythm and devices, cut to the person's recording.
    const own = PIPELINES["own-audio"];
    return opts.reference ? { ...own, name: "Your audio, edited like the reference", summary: `${own.summary} The reference's measured rhythm and devices set the pace and look.`, steps: [STEP.reference, ...own.steps] } : own;
  }
  if (intent.narration === "none") return intent.music || intent.sfx ? PIPELINES["music-cut"] : PIPELINES["picture-only"];
  return opts.reference ? PIPELINES["reference-edit"] : PIPELINES["script-voice"];
}

/** The pipeline as numbered steps for the agent, with what is off for this job. */
export function pipelinePlaybook(p: Pipeline, intent?: AudioIntent): string {
  const skip = new Set<string>();
  if (intent && !intent.music) skip.add(STEP.music.name);
  if (intent && !intent.sfx) skip.add(STEP.sfx.name);
  const steps = p.steps.filter((s) => !skip.has(s.name));
  return [
    `Pipeline: ${p.name}. ${p.summary}`,
    ...steps.map((s, i) => `${i + 1}. ${s.name}: ${s.do}${s.tools.length ? ` Tools: ${s.tools.join(", ")}.` : ""} Done when ${s.done_when}.`),
    ...(skip.size ? [`Left out because the person asked: ${[...skip].join(", ").toLowerCase()}.`] : []),
  ].join("\n");
}
