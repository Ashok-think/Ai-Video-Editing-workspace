/**
 * One authoritative view of what the agent and a production are doing, used by the chat, the lock, the
 * activity panel and the media-type routing. Pure functions only, so every screen reads the same state.
 */

export type MediaType = "poster" | "image" | "video" | "audio";

const VIDEO = /\b(video|videos|reel|reels|shorts?|clip|clips|animat\w*|tiktok|explainer|trailer|film|montage|footage|vlog|teaser|promo video|(?:\d+)\s*-?\s*(?:s|sec|secs|second|seconds|min|minute|minutes)\b)/i;
const POSTER = /\b(poster|posters|flyer|flyers|banner|banners|thumbnail|thumbnails|cover|leaflet|brochure|invitation|invite|menu card|ad creative|social post|feed post|story graphic)\b/i;
const IMAGE = /\b(image|images|picture|pictures|photo edit|illustration|graphic|wallpaper|still|logo|icon)\b/i;
const AUDIO = /\b(podcast|voice-?over only|jingle|song|soundtrack|audio only|music track|sound effect pack)\b/i;
/** "Animate this poster", "turn the poster into a reel": the poster is the source, a video is the output. */
const POSTER_TO_VIDEO = /\b(animate|turn|make|convert)\b[^.]{0,40}\b(poster|image|photo|still)\b[^.]{0,30}\b(into|to|as)\b[^.]{0,12}\b(video|reel|clip|animation)\b|\banimate (this|the|my) (poster|image|photo)\b/i;

/**
 * The media the person asked for, independent of the working mode (Edit or Pro production). Explicit words win;
 * when the words point both ways (or nowhere), the open composition decides.
 */
export function detectMediaType(text: string, compositionKind?: "video" | "image"): { type: MediaType; reason: string } {
  if (POSTER_TO_VIDEO.test(text)) return { type: "video", reason: "the request turns a still into a video" };
  const video = VIDEO.test(text);
  const poster = POSTER.test(text);
  const image = !poster && IMAGE.test(text);
  const audio = AUDIO.test(text) && !video;
  if (audio && !poster && !image) return { type: "audio", reason: "the request names audio only" };
  if (poster && !video) return { type: "poster", reason: "the request names a poster" };
  if (image && !video) return { type: "image", reason: "the request names an image" };
  if (video && !poster && !image) return { type: "video", reason: "the request names a video" };
  if (compositionKind === "image") return { type: poster || !image ? "poster" : "image", reason: "the open composition is a poster" };
  if (compositionKind === "video") return { type: "video", reason: "the open composition is a video" };
  return { type: "video", reason: "no media type was named" };
}

export type TaskPhase = "idle" | "queued" | "working" | "reviewing" | "approval" | "exporting" | "completed" | "cancelled" | "failed";

export interface TaskInput {
  /** The chat agent: idle, connecting, working. */
  agentStatus: string;
  /** The last chat turn's state. */
  turnState?: "working" | "done" | "error" | "cancelled";
  /** The latest production job in this project, if any. */
  job?: { status: string; collaboration?: { stage?: string } } | null;
  /** The production is still being worked on by LayerStage or the agent (fix loop, Quality Director passes). */
  running?: boolean;
  lastTool?: string;
  /** Changes waiting for the person's approval (review proposals). */
  approvals?: number;
}

const REVIEW_TOOLS = new Set(["visual_review", "audio_review", "studio_quality_review", "preview_sheet", "poster_review", "poster_inspect", "render_preview", "review_frame", "review_comments", "sound_verify_sync"]);

/** One state for everything that runs. Active phases lock editing; "completed" only when nothing related runs. */
export function taskState(input: TaskInput): { phase: TaskPhase; label: string; active: boolean } {
  const agentBusy = input.agentStatus === "working" || input.agentStatus === "connecting";
  const job = input.job ?? undefined;
  const jobRunning = Boolean(job && (input.running || job.status === "running"));
  const busy = agentBusy || jobRunning;
  if (busy) {
    if (input.agentStatus === "connecting" && !jobRunning) return { phase: "queued", label: "Starting the agent", active: true };
    if (input.lastTool === "export_composition") return { phase: "exporting", label: "Exporting", active: true };
    if (input.lastTool && REVIEW_TOOLS.has(input.lastTool)) return { phase: "reviewing", label: "Reviewing", active: true };
    return { phase: "working", label: jobRunning ? "Production working" : "Agent working", active: true };
  }
  if ((input.approvals ?? 0) > 0 || job?.status === "paused") return { phase: "approval", label: job?.status === "paused" ? "Storyboard waiting for your review" : "Change waiting for your approval", active: false };
  if (job?.status === "failed" || input.turnState === "error") return { phase: "failed", label: job?.status === "failed" ? "Production failed" : "The agent hit a problem", active: false };
  if (job?.status === "cancelled" || input.turnState === "cancelled") return { phase: "cancelled", label: "Stopped", active: false };
  if (input.turnState === "done" || job?.status === "succeeded") return { phase: "completed", label: "Completed", active: false };
  return { phase: "idle", label: "", active: false };
}

export type StageId = "planning" | "visuals" | "timeline" | "voice" | "music" | "sync" | "reviewing" | "approval" | "exporting" | "completed";
export const PRODUCTION_STAGES: { id: StageId; label: string }[] = [
  { id: "planning", label: "Planning" },
  { id: "visuals", label: "Generating visuals" },
  { id: "timeline", label: "Building the timeline" },
  { id: "voice", label: "Generating voice" },
  { id: "music", label: "Adding music and sound effects" },
  { id: "sync", label: "Synchronizing audio" },
  { id: "reviewing", label: "Reviewing" },
  { id: "approval", label: "Waiting for approval" },
  { id: "exporting", label: "Exporting" },
  { id: "completed", label: "Completed" },
];

/** The production stage a tool belongs to (undefined: bookkeeping that is not shown as a stage). */
export function stageOf(tool: string): StageId | undefined {
  if (/^(production_workspace|production_techniques|studio_templates|studio_skills|studio_reel_plan|studio_asset_plan|reference_|poster_layouts|subshot_plan|speech_semantic)/.test(tool)) return "planning";
  if (/^(production_write_file|production_render_scene|production_add_media|media_search|media_fetch|media_import|motion_kit|green_screen_key|look_match|poster_build|poster_revise)/.test(tool)) return "visuals";
  if (/^(production_import|studio_reel_build|project_apply_patch|review_apply|captions_add|cut_apply|media_add)/.test(tool)) return "timeline";
  if (/^(speech_setup|voice_clean|speak|text_to_speech|tts|generate_speech|creative_generate_speech)/.test(tool) || /speech$/.test(tool)) return "voice";
  if (/^(music_bed|sound_plan|sound_library_index|sfx_add|sound_ducking|earshot)/.test(tool)) return "music";
  if (/^(speech_transcribe|speech_timeline_import|speech_captions|sound_verify_sync)/.test(tool)) return "sync";
  if (REVIEW_TOOLS.has(tool)) return "reviewing";
  if (tool === "export_composition") return "exporting";
  return undefined;
}

export interface StageView {
  id: StageId;
  label: string;
  state: "done" | "active" | "pending" | "failed" | "skipped";
  tools: string[];
}

/** Stages as the activity panel shows them: what was done, what is running now, what is left. */
export function productionStages(trace: { tool: string; ok: boolean }[], job: { status: string } | null | undefined, running: boolean): StageView[] {
  const seen = new Map<StageId, { tools: string[]; failed: boolean }>();
  let current: StageId | undefined;
  for (const step of trace) {
    const s = stageOf(step.tool);
    if (!s) continue;
    const entry = seen.get(s) ?? { tools: [], failed: false };
    if (!entry.tools.includes(step.tool)) entry.tools.push(step.tool);
    entry.failed = !step.ok;
    seen.set(s, entry);
    current = s;
  }
  const finished = !running && job?.status === "succeeded";
  const paused = job?.status === "paused";
  const ended = !running && (job?.status === "failed" || job?.status === "cancelled");
  const furthest = Math.max(-1, ...[...seen.keys()].map((id) => PRODUCTION_STAGES.findIndex((x) => x.id === id)));
  return PRODUCTION_STAGES.map(({ id, label }, index) => {
    const entry = seen.get(id);
    let state: StageView["state"];
    if (id === "completed") state = finished ? "done" : "pending";
    else if (id === "approval") state = paused ? "active" : entry ? "done" : "pending";
    else if (running && id === current) state = "active";
    else if (entry) state = entry.failed && (ended || id === current) ? "failed" : "done";
    else state = finished || index < furthest ? "skipped" : "pending";
    return { id, label, state, tools: entry?.tools ?? [] };
  });
}
