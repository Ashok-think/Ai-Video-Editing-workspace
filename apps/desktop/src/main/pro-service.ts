/**
 * Pro production in the desktop app: turns the person's request (from Create
 * with AI or the chat in Pro mode) into a Pro job with a fixed target, sends
 * the connected coding agent the real brief, assets, target and capabilities,
 * and decides the outcome from the MCP tool trace, never from what the agent
 * says. A turn that ends without a production_import into the target is a
 * failed Pro production, even if the agent built something natively.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ProjectStore, ProJobs, detectCapabilities, draftSceneSources, resolveInside, sceneBindings } from "@layerstage/engine";
import { ASPECT_SIZES, PRO_ASPECTS, PRO_CATEGORIES, PRO_OUTPUTS, StudioDecision, StudioDirections, TICKS_PER_SECOND, aspectOf, findComposition, proTarget, summarizeTrace, type ProJob, type ProTarget, type ProTraceEntry } from "@layerstage/core";
import { LOOK_RULE, PRO_STRATEGIES, applyAudioChoice, audioIntent, choosePipeline, pipelinePlaybook, strategyBrief, studioStyle, techniqueStatus, type AudioIntent, type Capability } from "@layerstage/edits";
import type { AgentEvent, AgentId, ModelSelection, TurnModel } from "@layerstage/agents";
// Source path until @layerstage/engine exports quality-director.ts from its index.
import { qualityReview, type QualityRequest, type QualityReview } from "../../../../packages/engine/src/quality-director.ts";
import type { ProStartRequest, ProState } from "../shared/api.ts";

const MAX_PROMPT = 20000;
const MAX_FIXES = 2;
/** Quality Director passes the service runs on a job's import; the "fix" requests of all but the last go back to the agent. */
/** One Quality Director pass after the agent's own review: a second pass made jobs about 10 minutes longer for small gains. */
const MAX_QUALITY_PASSES = 1;
type Running = { job_id: string; agent: AgentId; dir: string; selection: ModelSelection; model?: TurnModel; storyboard?: string; settling?: boolean };
type SendResult = { ok: true } | { ok: false; error: string };
type ProResult = NonNullable<ProJob["result"]>;
/** A follow-up turn for the agent; `imported` is set when the import stands (the Quality Director's requests). */
type FollowUp = { text: string; imported?: ProResult };

/** The job got as far as production: it opened its workspace, or called studio_reel_build, which builds in the job's workspace and imports like production_import. */
const startedProduction = (s: ReturnType<typeof summarizeTrace>) => s.pro_tools_used.includes("production_workspace") || s.tools.includes("studio_reel_build");

/**
 * The import into the job's target, from the trace: production_import records it, and a successful
 * studio_reel_build imports into the running job's target too (the package's scene bindings name it).
 */
async function targetImport(dir: string, job: ProJob, entries: ProTraceEntry[]): Promise<ProResult | undefined> {
  const imported = entries.findLastIndex((e) => e.ok && e.imported);
  const built = entries.findLastIndex((e) => e.ok && e.tool === "studio_reel_build");
  if (imported >= 0 && imported >= built) {
    const i = entries[imported]!.imported!;
    return i.composition_id === job.target.composition_id ? { composition_id: i.composition_id, production_id: i.production_id, creative_scenes: i.creative_scenes, techniques: i.techniques } : undefined;
  }
  if (built < 0) return undefined;
  const p = (await sceneBindings(dir)).map((b) => b.production).filter((b) => b.composition_id === job.target.composition_id).sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0))[0];
  return p ? { composition_id: p.composition_id, production_id: p.production_id, creative_scenes: p.scenes.length, techniques: p.techniques ?? [] } : undefined;
}

/** The Quality Director's "fix" requests as one follow-up turn: time range, evidence and the change asked for (at most 12). */
function qualityTurnText(job: ProJob, review: QualityReview): string | undefined {
  const fixes = review.requests.filter((r) => r.severity === "fix");
  if (!fixes.length) return undefined;
  const t = job.target;
  const evidence = (r: QualityRequest) => Object.entries(r.evidence.values).filter(([, v]) => v !== r.issue).map(([k, v]) => `${k} ${v}`).join(", ");
  return [
    `LayerStage Quality Director, pass ${review.pass} of ${review.max_passes} for Pro production job ${job.job_id}: ${fixes.length} fix request${fixes.length === 1 ? "" : "s"} on "${review.composition_id}", measured from the rendered frames and the mixed sound.`,
    ...fixes.slice(0, 12).map((r, i) => `${i + 1}. ${r.at.toFixed(2)}${r.until !== undefined ? `-${r.until.toFixed(2)}` : ""} s [${r.skill}] ${r.issue}${evidence(r) ? ` Evidence: ${evidence(r)}.` : ""} Change: ${r.request} (${r.tool_hint})`),
    fixes.length > 12 ? `${fixes.length - 12} more are in ${review.file ?? "creative/quality"}.` : null,
    "Fix only these requests. Do not add, replace or remove voice, music or sound effects unless a request names them or the person asked, and never delete a sound effect, the voice or the music to clear a request: fix its cause (a missing cue is added, a late hit is moved). Do not export (the person exports after reviewing). This is a bounded pass: when these are done, stop and report.",
    `Make these changes in "${t.composition_id}" (studio_skills has the playbook of each skill named): patch the layers, or improve the package and import it again with studio_reel_build or production_import. The target is unchanged: ${t.width}×${t.height}, ${t.fps} fps, ${t.duration_seconds} s. Then end your turn; LayerStage measures the result again.`,
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}

async function loadDirections(dir: string, job: ProJob) {
  try {
    const file = await resolveInside(dir, `creative/workspace/${job.job_id}/directions.json`);
    const parsed = StudioDirections.safeParse(JSON.parse(await readFile(file, "utf8")));
    if (!parsed.success) return undefined;
    const scenes = await draftSceneSources(dir, job.job_id, job.target.duration_seconds);
    if (parsed.data.directions.every((direction) => scenes.some((scene) => scene.id === direction.preview_scene))) return parsed.data;
  } catch { return undefined; }
  return undefined;
}

export class ProService {
  /** Running job per project folder, with the agent producing it. */
  private running = new Map<string, Running>();
  private starting = new Set<string>();
  /** Follow-up turns sent per job after an unfinished import (at most MAX_FIXES). */
  private fixes = new Map<string, number>();
  /** Quality Director passes run per job after its import (at most MAX_QUALITY_PASSES). */
  private quality = new Map<string, number>();

  constructor(
    private readonly sendTurn: (dir: string, agent: AgentId, text: string, model: ModelSelection) => Promise<SendResult>,
    private readonly notify: (dir: string) => void,
    private readonly programs: () => Promise<string>,
    private readonly validateModel: (agent: AgentId, input: unknown) => Promise<ModelSelection>,
    /** Names (and URLs or commands) of the MCP servers the person enabled, to find their voice provider. */
    private readonly extraServers: () => Promise<string[]> = async () => [],
    /** The person's own sound folders, used before Earshot and the bundled sounds. */
    private readonly soundFolders: () => Promise<string[]> = async () => [],
  ) {}

  /**
   * What this computer can use, plus the voice and caption providers a production must use: ElevenLabs when the
   * person connected it as an MCP server, Whisper for captions and timing. Shown in the activity panel and sent
   * to the agent, so it never silently falls back to a lower-quality provider.
   */
  private async capabilities(store: ProjectStore) {
    const caps = await detectCapabilities(store, await this.programs());
    const servers = await this.extraServers().catch(() => [] as string[]);
    const eleven = servers.find((s) => /eleven\s*labs|elevenlabs/i.test(s));
    const details = { ...caps.details };
    const missing = { ...caps.missing };
    const where = eleven?.includes("(Codex)") ? ", connected in Codex" : eleven?.includes("(Claude Code)") ? ", connected in Claude Code" : "";
    if (eleven) details["voice-provider"] = `ElevenLabs (MCP server "${eleven.split(" ")[0]}"${where})`;
    else missing["voice-provider"] = "ElevenLabs is not connected (in Codex, Claude Code or Settings → Connections → MCP servers). Narration needs it or the person's own recording; LayerStage does not use low-quality local voices.";
    if (caps.have.includes("speech-to-text")) details["caption-provider"] = `Whisper: ${caps.details["speech-to-text"] ?? "local speech-to-text"}`;
    else missing["caption-provider"] = "No local Whisper engine found: captions need speech_setup (whisper.cpp, with the person's download approval) or the person's own transcription.";
    const folders = await this.soundFolders().catch(() => [] as string[]);
    if (folders.length) details["sound-library"] = folders.join("; ");
    return { ...caps, details, missing };
  }
  usesAgent(agent: AgentId) {
    return [...this.running.values()].some((job) => job.agent === agent);
  }

  /** Checks the request, works out the target composition and starts the job. */
  async start(dir: string, request: ProStartRequest): Promise<{ ok: true; job: ProJob } | { ok: false; error: string }> {
    if (this.running.has(dir) || this.starting.has(dir)) return { ok: false, error: "A Pro production is already running in this project." };
    this.starting.add(dir);
    try {
      return await this.startJob(dir, request);
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    } finally {
      this.starting.delete(dir);
    }
  }

  private async startJob(dir: string, request: ProStartRequest): Promise<{ ok: true; job: ProJob } | { ok: false; error: string }> {
    if (!request || typeof request !== "object") return { ok: false, error: "Invalid Pro request" };
    if (typeof request.agent !== "string" || (request.agent as string) === "demo") return { ok: false, error: "Pro production needs a connected coding agent (Codex, Claude Code, ...). The demo assistant cannot produce videos." };
    const prompt = typeof request.prompt === "string" ? request.prompt.trim().slice(0, MAX_PROMPT) : "";
    if (!prompt) return { ok: false, error: "Describe the video first" };
    if (!PRO_ASPECTS.includes(request.aspect)) return { ok: false, error: "Choose 9:16, 16:9, 4:5 or 1:1" };
    if (!PRO_CATEGORIES.includes(request.category)) return { ok: false, error: "Unknown creative strategy" };
    const seconds = Number(request.duration_seconds);
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 600) return { ok: false, error: "The length must be 1 to 600 seconds" };
    const selection = await this.validateModel(request.agent, request.model);
    const count = request.variants ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 3) return { ok: false, error: "Choose one to three variants." };
    if (this.usesAgent(request.agent)) return { ok: false, error: "This agent is already working on a Studio production." };

    const store = await ProjectStore.open(dir);
    const project = await store.reload();
    const target = await resolveTarget(store, request, seconds);
    const references = (Array.isArray(request.reference_assets) ? request.reference_assets : []).filter((id) => typeof id === "string" && ["video", "image"].includes(project.assets[id]?.kind ?? "")).slice(0, 10);
    const assets = (Array.isArray(request.assets) ? request.assets : Object.keys(project.assets)).filter((id) => typeof id === "string" && project.assets[id] && project.assets[id]!.kind !== "font" && !references.includes(id)).slice(0, 400);
    const caps = await this.capabilities(store);
    const jobs = new ProJobs(dir);
    if ((await jobs.latest())?.status === "paused") return { ok: false, error: "Approve or cancel this project's saved storyboard before starting another production." };
    // What the person wants to hear, decided now and kept with the job: their script word for word, a script the
    // agent writes for approval, their own recording, or no narration.
    const ownAudio = (Array.isArray(request.own_audio) ? request.own_audio : []).filter((id) => typeof id === "string" && project.assets[id]?.kind === "audio").slice(0, 10);
    const intent = audioIntent(prompt, { ownAudio, ownAudioIsNarration: ownAudio.length > 0 });
    const audio = { narration: intent.narration, music: intent.music, sfx: intent.sfx, ...(intent.narration === "own" ? { own_audio: ownAudio } : {}) };
    const style = typeof request.style === "string" && studioStyle(request.style) ? request.style : undefined;
    // No script in the brief: the agent first writes one per direction and the person picks it in a pop-up.
    const planning = request.collaborative === true || intent.narration === "write";
    const job = await jobs.create({
      agent: request.agent,
      ...(request.agent === "codex" ? { model: { requested: selection } } : {}),
      ...(planning ? { collaboration: { stage: "planning" } } : {}),
      ...(count > 1 ? { variant: { group: randomUUID(), index: 1, count } } : {}),
      target,
      brief: {
        prompt,
        ...(request.topic ? { topic: String(request.topic).slice(0, 200) } : {}),
        ...(request.mood ? { mood: String(request.mood).slice(0, 60) } : {}),
        ...(request.audience ? { audience: String(request.audience).slice(0, 200) } : {}),
        ...(request.goal ? { goal: String(request.goal).slice(0, 300) } : {}),
        ...(Array.isArray(request.reference_urls) && request.reference_urls.length ? { reference_urls: request.reference_urls.filter((u) => typeof u === "string" && u.trim()).map((u) => u.trim().slice(0, 1000)).slice(0, 10) } : {}),
        ...(references.length ? { reference_assets: references } : {}),
        ...(style ? { style } : {}),
        audio,
      },
      assets: [...new Set([...assets, ...ownAudio])].slice(0, 400),
    });
    const result = await this.runJob(dir, job, proTurnText(job, project, caps));
    return result.ok ? { ok: true, job } : result;
  }

  private async runJob(dir: string, job: ProJob, text: string): Promise<SendResult> {
    const agent = job.agent as AgentId;
    const selection = job.model?.requested ?? {};
    const running: Running = { job_id: job.job_id, agent, dir, selection, ...(job.collaboration?.stage === "planning" ? { storyboard: "" } : {}) };
    this.running.set(dir, running);
    // The job exists and runs now: the activity panel and the editing lock show it at once, not after the agent's first reply.
    this.notify(dir);
    let sent: SendResult;
    try {
      sent = await this.sendTurn(dir, agent, text, job.model?.active ?? selection);
    } catch (error) {
      sent = { ok: false, error: (error as Error).message };
    }
    if (!sent.ok && this.running.get(dir) === running) {
      this.running.delete(dir);
      await new ProJobs(dir).finish(job.job_id, "failed", { error: sent.error, model: running.model });
    }
    this.notify(dir);
    return sent;
  }

  async resume(dir: string): Promise<SendResult> {
    if (this.starting.has(dir) || this.running.has(dir)) return { ok: false, error: "A production is already working." };
    this.starting.add(dir);
    try {
      const jobs = new ProJobs(dir);
      const job = await jobs.latest();
      if (!job || this.usesAgent(job.agent as AgentId)) return { ok: false, error: "No production is available to resume." };
      const selection = job.model?.active ?? job.model?.requested;
      await this.validateModel(job.agent as AgentId, selection);
      if (job.status === "running" || job.status === "failed") {
        const entries = await jobs.trace(job.job_id);
        const trace = summarizeTrace(entries);
        if (job.status === "failed" && !startedProduction(trace)) return { ok: false, error: "This production has no saved workspace to resume." };
        if (await targetImport(dir, job, entries)) {
          if (job.status === "failed") await jobs.reopenFailed(job);
          await this.settle(dir, job.job_id, undefined);
        } else {
          const store = await ProjectStore.open(dir);
          const caps = await this.capabilities(store);
          const active = job.status === "failed" ? await jobs.reopenFailed(job) : job;
          return await this.runJob(dir, active, proTurnText(active, store.project, caps) + "\nResume this saved job. Inspect its existing workspace and reuse completed scenes and approved decisions.");
        }
      } else if (job.status !== "succeeded" || !job.variant || job.variant.index >= job.variant.count) {
        return { ok: false, error: "This production has no unfinished work." };
      }
      if (job.variant && job.variant.index < job.variant.count) await this.nextVariant(dir, job, job.variant);
      this.notify(dir);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    } finally {
      this.starting.delete(dir);
    }
  }

  async approve(dir: string, direction: unknown, decision?: unknown): Promise<SendResult> {
    if (this.starting.has(dir) || this.running.has(dir)) return { ok: false, error: "A production is already working." };
    if (typeof direction !== "string" || direction.length > 2000) return { ok: false, error: "Enter up to 2,000 characters of direction." };
    this.starting.add(dir);
    try {
      const jobs = new ProJobs(dir);
      const job = await jobs.latest();
      if (job?.status !== "paused" || !job.collaboration?.storyboard) return { ok: false, error: "There is no saved storyboard ready for approval." };
      if (this.usesAgent(job.agent as AgentId)) return { ok: false, error: "Wait for this agent's current production to finish." };
      await this.validateModel(job.agent as AgentId, job.model?.active ?? job.model?.requested);
      const store = await ProjectStore.open(dir);
      const caps = await this.capabilities(store);
      const options = job.collaboration.options;
      const parsed = StudioDecision.safeParse(decision);
      if (decision !== undefined && !parsed.success) return { ok: false, error: "Choose a saved direction or Auto decide." };
      const choice: StudioDecision | undefined = parsed.success ? parsed.data : (options ? { direction: "auto" } : undefined);
      if (choice && (!options || (choice.direction !== "auto" && !options.directions.some((item) => item.id === choice.direction)) || (choice.answer && !options.question?.options.includes(choice.answer)))) {
        return { ok: false, error: "This choice is unavailable in the saved storyboard." };
      }
      const checkpoint = await jobs.saveCheckpoint(job, "running", { ...job.collaboration, stage: "approved", direction: direction.trim(), ...(choice && { decision: choice }) });
      return this.runJob(dir, checkpoint, proTurnText(checkpoint, store.project, caps));
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    } finally {
      this.starting.delete(dir);
    }
  }

  /** Agent events: the end of the producing agent's turn settles the job. */
  async onAgentEvent(event: AgentEvent & { agent: AgentId; project_dir: string }): Promise<void> {
    if (event.type === "message") {
      for (const r of this.running.values()) {
        if (r.dir === event.project_dir && r.agent === event.agent && r.storyboard !== undefined) r.storyboard = (r.storyboard + event.text).slice(0, 12000);
      }
      return;
    }
    if (event.type === "model") {
      for (const r of this.running.values()) {
        if (r.dir !== event.project_dir || r.agent !== event.agent) continue;
        r.model = { ...event.model, requested: r.selection };
        this.notify(r.dir);
      }
      return;
    }
    if (event.type === "tool") {
      for (const r of this.running.values()) if (r.dir === event.project_dir && r.agent === event.agent) this.notify(r.dir);
      return;
    }
    if (event.type !== "done" && event.type !== "error") return;
    for (const r of [...this.running.values()]) {
      if (r.dir !== event.project_dir || r.agent !== event.agent || r.settling) continue;
      r.settling = true;
      const problem = event.type === "error" ? event.message : event.stop_reason === "cancelled" ? "cancelled" : undefined;
      const jobs = new ProJobs(r.dir);
      const job = await jobs.read(r.job_id);
      if (!job || this.running.get(r.dir) !== r) continue;
      if (r.storyboard !== undefined && !problem) {
        const options = await loadDirections(r.dir, job);
        const storyboard = r.storyboard.trim() || options?.directions.map((direction) => `${direction.title}\n${direction.concept}\n${direction.pacing}`).join("\n\n");
        if (!storyboard) await jobs.finish(r.job_id, "failed", { error: "The agent finished without a storyboard.", model: r.model });
        else await jobs.saveCheckpoint(job, "paused", { stage: "planning", storyboard, ...(options && { options }) }, r.model);
        this.running.delete(r.dir);
        this.notify(r.dir);
        continue;
      }
      const retry = await this.settle(r.dir, r.job_id, problem, r.model, true);
      if (this.running.get(r.dir) !== r) continue;
      if (retry) {
        // The agent stopped before a successful import, or the Quality Director found "fix" requests in it: tell it what to change, in the same job.
        r.settling = false;
        const sent = await this.sendTurn(r.dir, r.agent, retry.text, r.model?.active ?? r.selection);
        if (!sent.ok) {
          this.running.delete(r.dir);
          // The import stands when only the Quality Director's requests could not be sent.
          if (retry.imported) await new ProJobs(r.dir).finish(r.job_id, "succeeded", { model: r.model, result: retry.imported });
          else await new ProJobs(r.dir).finish(r.job_id, "failed", { error: `Could not ask the agent to fix the import: ${sent.error}`, model: r.model });
        }
      } else {
        this.running.delete(r.dir);
        this.fixes.delete(r.job_id);
        this.quality.delete(r.job_id);
        const completed = await jobs.read(r.job_id);
        if (completed?.status === "succeeded" && completed.variant && completed.variant.index < completed.variant.count) {
          await this.nextVariant(r.dir, completed, completed.variant);
        }
      }
      this.notify(r.dir);
    }
  }

  private async nextVariant(dir: string, completed: ProJob, variant: NonNullable<ProJob["variant"]>) {
    const store = await ProjectStore.open(dir);
    const target = await resolveTarget(store, { ...completed.target, agent: completed.agent as AgentId, prompt: completed.brief.prompt, composition_id: undefined }, completed.target.duration_seconds);
    const jobs = new ProJobs(dir);
    const caps = await this.capabilities(store);
    const next = await jobs.create({
      agent: completed.agent, model: completed.model, target, brief: completed.brief, assets: completed.assets,
      collaboration: completed.collaboration, variant: { ...variant, index: variant.index + 1 },
    });
    await this.runJob(dir, next, proTurnText(next, store.project, caps));
  }

  async cancel(dir: string): Promise<void> {
    const r = this.running.get(dir);
    this.running.delete(dir);
    const jobs = new ProJobs(dir);
    const job = r ? await jobs.read(r.job_id) : await jobs.latest();
    if (job?.status === "running" || job?.status === "paused") await jobs.finish(job.job_id, "cancelled", { error: "Cancelled by the person", model: r?.model });
    this.notify(dir);
  }

  /**
   * Decides the outcome from the trace. Returns a follow-up turn when the agent should fix an unfinished import or,
   * with `review` (the end of the agent's own turn), the Quality Director's "fix" requests on a finished one.
   */
  private async settle(dir: string, jobId: string, problem: string | undefined, model?: TurnModel, review = false): Promise<FollowUp | undefined> {
    const jobs = new ProJobs(dir);
    const job = await jobs.read(jobId);
    if (!job || job.status !== "running") return undefined;
    const entries = await jobs.trace(jobId);
    const s = summarizeTrace(entries);
    if (problem === "cancelled") {
      await jobs.finish(jobId, "cancelled", { error: "The agent's turn was cancelled", model });
      return undefined;
    }
    const imported = await targetImport(dir, job, entries);
    if (imported) {
      if (review && !problem) {
        const text = await this.qualityPass(dir, job);
        if (text) return { text, imported };
        // The person may have cancelled while the Quality Director measured.
        if ((await jobs.read(jobId))?.status !== "running") return undefined;
      }
      await jobs.finish(jobId, "succeeded", { model, result: imported });
      return undefined;
    }
    const tries = this.fixes.get(jobId) ?? 0;
    if (!problem && !s.native_builders_tried.length && startedProduction(s) && tries < MAX_FIXES) {
      this.fixes.set(jobId, tries + 1);
      return {
        text: [
          `LayerStage Pro production job ${jobId} is not finished: nothing was imported into "${job.target.composition_id}".${s.last_error ? ` The last error was: ${s.last_error}` : ""}`,
          `${s.tools.includes("studio_reel_build") ? "Fix the reel spec (studio_reel_plan reports its problems) and call studio_reel_build again, or fix" : "Fix"} the package in the same workspace (production_write_file, production_add_media) and call production_import again. The target is unchanged: ${job.target.width}×${job.target.height}, ${job.target.fps} fps, ${job.target.duration_seconds} s. Do not use video_build.`,
        ].join("\n"),
      };
    }
    const why = problem
      ? `The agent stopped with an error: ${problem}`
      : s.native_builders_tried.length
        ? `The agent tried the native builder (${s.native_builders_tried.join(", ")}), which is refused in Pro production, and did not import a production package.`
        : s.pro_tools_used.length
          ? `The agent used ${s.pro_tools_used.join(", ")} but did not import a production package into "${job.target.composition_id}".${s.last_error ? ` Last error: ${s.last_error}` : ""}`
          : "The agent finished without using LayerStage's production tools.";
    await jobs.finish(jobId, "failed", { model, error: tries ? `${why} (after ${tries} request${tries === 1 ? "" : "s"} to fix it)` : why });
    return undefined;
  }

  /** One Quality Director pass on the job's imported target: its "fix" requests as one follow-up turn, or nothing when none are left or the passes are used up. */
  private async qualityPass(dir: string, job: ProJob): Promise<string | undefined> {
    const pass = (this.quality.get(job.job_id) ?? 0) + 1;
    if (pass > MAX_QUALITY_PASSES) return undefined;
    this.quality.set(job.job_id, pass);
    try {
      // Colour is checked unless the person asked for black and white or monochrome.
      const mono = /\b(black and white|black-and-white|b&w|monochrome|grayscale|greyscale|noir)\b/i.test(job.brief.prompt);
      const review = await qualityReview(await ProjectStore.open(dir), job.target.composition_id, { job_id: job.job_id, pass, max_passes: MAX_QUALITY_PASSES, ...(mono ? { min_colourfulness: 0 } : {}) });
      return review.done ? undefined : qualityTurnText(job, review);
    } catch {
      // Nothing could be measured: the import stands.
      return undefined;
    }
  }

  /** What the Production panel shows for Pro jobs. */
  async state(dir: string): Promise<ProState | null> {
    const jobs = new ProJobs(dir);
    const all = await jobs.list();
    let job = all[0];
    if (job?.status === "running" && !this.running.has(dir) && !this.starting.has(dir)) {
      if (await targetImport(dir, job, await jobs.trace(job.job_id))) {
        this.starting.add(dir);
        try {
          await this.settle(dir, job.job_id, undefined);
          job = await jobs.read(job.job_id) ?? job;
          all[0] = job;
        } finally { this.starting.delete(dir); }
      }
    }
    const store = await ProjectStore.open(dir).catch(() => undefined);
    const caps = store ? await this.capabilities(store).catch(() => undefined) : undefined;
    const have = new Set((caps?.have ?? []) as Capability[]);
    const techniques = techniqueStatus(have, job?.target.category).map((t) => ({ id: t.id, name: t.name, summary: t.summary, available: t.available, missing: t.missing, inspired_by: t.inspired_by }));
    if (!job) return { capabilities: caps ?? { have: [], details: {}, missing: {} }, techniques, running: false };
    const trace = await jobs.trace(job.job_id);
    const b = job.result ? (await sceneBindings(dir)).filter((x) => x.production.production_id === job.result!.production_id)[0] : undefined;
    const sources = b?.production.sources?.map(({ asset_id: _a, ...s }) => s);
    const model = this.running.get(dir)?.model;
    const variants = job.variant ? all.filter((item) => item.variant?.group === job.variant!.group && item.result).reverse().map((item) => item.result!) : undefined;
    const draftScenes = job.status === "running" || job.status === "paused" ? (await draftSceneSources(dir, job.job_id, job.target.duration_seconds)).map(({ id, name, duration }) => ({ id, name, duration })) : undefined;
    const savedReference = all.find((item) => item.brief.reference_assets?.length || item.brief.reference_urls?.length)?.brief;
    const references = savedReference ? { reference_assets: savedReference.reference_assets, reference_urls: savedReference.reference_urls } : undefined;
    return { ...(sources ? { sources } : {}), ...(references ? { references } : {}), variants, draftScenes, job: model ? { ...job, model } : job, trace: trace.slice(-200), summary: summarizeTrace(trace), strategy: PRO_STRATEGIES[job.target.category].name, capabilities: caps ?? { have: [], details: {}, missing: {} }, techniques, running: this.running.has(dir), ...(this.running.has(dir) && this.quality.get(job.job_id) ? { review: { pass: this.quality.get(job.job_id)!, max: MAX_QUALITY_PASSES } } : {}) };
  }
}

/**
 * The target composition: the selected one when it is an empty video of the requested
 * size, otherwise a new composition (never the person's other work, never another size).
 */
async function resolveTarget(store: ProjectStore, request: ProStartRequest, seconds: number): Promise<ProTarget> {
  const project = store.project;
  const want = ASPECT_SIZES[request.aspect];
  const fps = Number.isInteger(request.fps) && request.fps! >= 1 && request.fps! <= 60 ? request.fps! : 30;
  const chosen = typeof request.composition_id === "string" ? findComposition(project, request.composition_id) : undefined;
  const output = PRO_OUTPUTS.includes(request.output as never) ? request.output : undefined;
  const base = { aspect: request.aspect, duration_seconds: seconds, fps, category: request.category, ...(output ? { output } : {}) };
  if (chosen && chosen.kind === "video" && chosen.nodes.length === 0 && chosen.stage.width === want.width && chosen.stage.height === want.height && chosen.fps.num / chosen.fps.den === fps) {
    return proTarget({ ...base, composition_id: chosen.composition_id, new_composition: false });
  }
  const taken = new Set(project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)]));
  const stem = `pro-${request.category.replace(/_/g, "-").slice(0, 20)}-${request.aspect.replace(":", "x")}`;
  let id = stem;
  for (let i = 2; taken.has(id); i++) id = `${stem}-${i}`;
  return proTarget({ ...base, composition_id: id, new_composition: true });
}

/** The job's audio: what was decided when it started, then the person's pop-up choice (their script, the chosen direction's script, or none). */
export function jobAudio(job: ProJob): AudioIntent {
  const a = job.brief.audio;
  const own = a?.own_audio ?? [];
  let intent = audioIntent(job.brief.prompt, { ownAudio: own, ownAudioIsNarration: own.length > 0 });
  if (a) intent = { ...intent, narration: a.narration, music: a.music, sfx: a.sfx, ...(a.narration === "script" ? {} : { script: undefined }) };
  const options = job.collaboration?.options;
  const decision = job.collaboration?.decision;
  const chosen = options?.directions.find((item) => item.id === (decision?.direction === "auto" ? options.recommended : decision?.direction));
  return job.collaboration?.stage === "approved" ? applyAudioChoice(intent, job.collaboration.direction, chosen?.script) : intent;
}

/** What the agent must know about sound: decided with the person already, so it never asks again. */
function audioLines(job: ProJob, intent: AudioIntent, caps: { details: Record<string, string> }): string[] {
  const voice = caps.details["voice-provider"];
  const captions = caps.details["caption-provider"] ?? "Whisper through speech_transcribe";
  const library = caps.details["sound-library"];
  const lines = [
    `Audio (already decided with the person; do not ask about it again): narration ${intent.narration === "own" ? "from the person's own recording" : intent.narration === "none" ? "none" : "yes"}; music ${intent.music ? "yes" : "none (the person asked)"}; sound effects ${intent.sfx ? "yes" : "none (the person asked)"}.`,
  ];
  if (intent.narration === "own") lines.push(`The person's own recording is the narration: ${(job.brief.audio?.own_audio ?? []).join(", ")}. Transcribe it with speech_transcribe (${captions}) and build the whole video on its words, phrases and pauses: cuts, scene changes, captions and effects follow the recording. Never generate another voice, and never cut, speed up or reorder the recording.`);
  if (intent.narration === "script" && intent.script) lines.push(`Narration script, word for word (do not rewrite, shorten or add to it):\n"""\n${intent.script}\n"""`);
  if (intent.narration === "script" || intent.narration === "write") {
    lines.push(voice
      ? `Voice: ${voice}. Generate the narration with its tools in a natural voice that fits the brief, save the file and bring it in with media_import. Word timing and captions: ${captions}.`
      : "Voice: ElevenLabs is not available to this agent. Stop before generating anything and tell the person; do not use another voice.");
  }
  if (intent.narration === "none") lines.push("No narration: the music, the sound effects and the words inside the scenes carry the story.");
  lines.push("Never use local text-to-speech voices (Windows voices, Kokoro): their quality is too low. If a provider fails, stop and say what failed instead of switching.");
  if (intent.sfx) lines.push(`Use the person's media and sounds directly, without asking permission.${library ? ` The person's sound effects library: ${library.split("; ")[0]}. Pass that folder to sound_plan as library_dir (it reads the saved index.json; run sound_library_index only when the folder has none); it comes first.${library.includes("; ") ? ` The person's other media folders (music, backgrounds, fonts): ${library.split("; ").slice(1).join("; ")}; use their backgrounds and fonts freely, and their music when the brief asks for it or names a track (otherwise make an original bed with music_bed).` : ""}` : ""} Then sounds made with earshot_make (when earshot_status says it is installed), then the bundled ones. Follow the sound effect guide in the pipeline step: where each effect goes and which sound. Never use whoosh, swoosh, sweep, riser or slowly swelling sounds (LayerStage flags them by how they sound, whatever the file name), and never synthesise effects with waveform code. Every effect keeps its cue; never delete effects to clear a review request.`);
  return lines;
}

/** The message the agent receives: the whole contract, in its own words. */
export function proTurnText(job: ProJob, project: ProjectStore["project"], caps: { have: string[]; details: Record<string, string>; missing: Record<string, string> }): string {
  const t = job.target;
  const decision = job.collaboration?.decision;
  const options = job.collaboration?.options;
  const chosen = options?.directions.find((item) => item.id === (decision?.direction === "auto" ? options.recommended : decision?.direction));
  const comp = findComposition(project, t.composition_id);
  const others = project.compositions.filter((c) => c.composition_id !== t.composition_id).map((c) => `${c.composition_id} (${c.stage.width}×${c.stage.height}${aspectOf(c.stage.width, c.stage.height) ? `, ${aspectOf(c.stage.width, c.stage.height)}` : ""})`);
  const assets = job.assets.map((id) => {
    const a = project.assets[id]!;
    return `- ${id}: ${a.kind}${a.duration ? `, ${(a.duration / TICKS_PER_SECOND).toFixed(1)} s` : ""}${a.width ? `, ${a.width}×${a.height}` : ""}`;
  });
  const b = job.brief;
  const intent = jobAudio(job);
  const pipeline = choosePipeline(intent, { reference: Boolean(b.reference_assets?.length || b.reference_urls?.length) });
  const words = Math.round(t.duration_seconds * 2.4);
  return [
    `LayerStage Pro production job ${job.job_id}`,
    "",
    "Mode: AI Creative Studio. Produce an original video as a production package with the production_* tools. If the workflow fails, identify the failing operation and stop for a fallback decision.",
    "",
    "Target (a contract; production_import refuses a package that differs):",
    `- composition: "${t.composition_id}" (${comp ? "the person's selected, empty composition" : "a new composition LayerStage creates on import"})`,
    `- size: ${t.width}×${t.height} (${t.aspect}), ${t.fps} fps, exactly ${t.duration_seconds} s`,
    `- creative strategy: ${PRO_STRATEGIES[t.category].name}; output: ${t.output.replace(/_/g, " ")}`,
    others.length ? `- other compositions in the project (${others.join(", ")}) are NOT the target; do not copy their format.` : null,
    "",
    "Brief:",
    b.topic ? `- topic: ${b.topic}` : null,
    `- request: ${b.prompt}`,
    b.mood ? `- mood: ${b.mood}` : null,
    b.audience ? `- audience: ${b.audience}` : null,
    b.goal ? `- goal / call to action: ${b.goal}` : null,
    b.style ? `- style the person chose: "${b.style}". Read it with studio_styles (id "${b.style}") and follow its playbook.` : null,
    b.reference_assets?.length ? `- reference media: ${b.reference_assets.join(", ")}. Use reference_profile for video. Inspect still references as images and describe their framing, hierarchy and colour without inventing timings. Use reference_interpret to record visual observations with timestamps and confidence. Describe which choices you adapted. Reference footage, artwork and sound are analysis inputs only.` : null,
    b.reference_urls?.length ? `- reference links: ${b.reference_urls.join(", ")}. Call reference_analyze with each url; if it reports the link cannot be opened, tell the person that it was not analysed and offer a local upload. Never claim you analysed it.` : null,
    "",
    assets.length ? `Media the person offered (all optional; use what serves the video, copy it in with production_add_media):\n${assets.join("\n")}` : "No media was offered: create the visuals yourself as original creative scenes (no stock media unless the person approves a licensed source).",
    "",
    `Capabilities here: ${caps.have.join(", ") || "none detected"}.${caps.missing.programs ? " Programs are not allowed: write files only with production_write_file; LayerStage renders HTML scenes in its sandbox (no network: no CDN libraries)." : " The person allows programs: you may also use FFmpeg, Python or Node in the workspace for external scenes."}`,
    "",
    strategyBrief(t),
    "",
    job.variant ? `This is variant ${job.variant.index} of ${job.variant.count}. Give it an independent storyboard, composition system, shot rhythm and creative angle. Keep earlier compositions intact. A palette swap is insufficient.` : null,
    job.collaboration?.stage === "approved" ? `The person approved the saved storyboard below.${job.collaboration.direction ? ` Direction: ${job.collaboration.direction}\n` : "\n"}${job.collaboration.storyboard ?? ""}` : null,
    chosen ? `Chosen visual direction: ${chosen.title}. ${chosen.concept} Pacing: ${chosen.pacing}.${chosen.style ? ` Style: ${chosen.style} (studio_styles).` : ""} Treat the preview scene as a reference for this job, then write final scene sources separately.` : null,
    decision?.answer && options?.question ? `The person answered “${options.question.prompt}” with “${decision.answer}”.` : null,
    ...(job.collaboration?.stage === "planning" ? [
      "Storyboard checkpoint: call production_workspace for the contract and inspect the reference using reference_profile (or reference_analyze for links) where available. Separate measured findings from visual interpretation. Anchor creative observations to timestamps.",
      "Write two original, visibly different 1–2 second HTML previews to scenes/direction-a/index.html and scenes/direction-b/index.html with window.layerstage.seek(t). Use the actual target framing and give each preview a different subject, spatial arrangement and motion idea. This checkpoint permits those preview files and directions.json only.",
      'Write directions.json as UTF-8 JSON shaped like {"directions":[{"id":"a","title":"Short title","concept":"What we see and why","pacing":"How the picture changes","preview_scene":"direction-a","script":"The narration for this direction","style":"a studio_styles id"},{"id":"b","title":"Second title","concept":"A different visible concept","pacing":"A different rhythm","preview_scene":"direction-b","script":"A different narration","style":"another studio_styles id"}],"recommended":"a","question":{"prompt":"One consequential choice","options":["Option one","Option two"]}}. Omit question when the brief already resolves it.',
      intent.narration === "write"
        ? `The brief has no script, so each direction carries its own "script": the full narration, about ${words} words for ${t.duration_seconds} s (about 2.4 words a second), with a hook in the first sentence, true facts only, and a clear ending. The two scripts differ in angle, not only in wording. Recommend the one you think is stronger. The person picks one in a pop-up, or writes their own.`
        : intent.narration === "script"
          ? "The brief contains the narration script: give both directions that same script in their \"script\" field, word for word; they differ only in picture and pace."
          : "There is no narration in this video: leave \"script\" out.",
      "Give each direction a \"style\" from studio_styles that fits it (call studio_styles with the request).",
      "Save directions.json before returning your timed picture beats, narration and sound cues, sources, and question if needed. LayerStage previews the draft sources directly. Skip encoding and importing production video at this checkpoint. Wait for approval before writing the final timeline.",
    ] : [
    "Steps:",
    `${pipelinePlaybook(pipeline, intent)}\nFollow this pipeline in this order: audio first, then the cut, then the picture, then the effects. The notes below say how to use each tool. Time budget: import a finished cut within about 15 minutes; spend the time on ideas and motion, not on rendering the same scenes again.`,
    "Use studio_reel_build for narrated reels whose visuals fit its templates. Use custom source-backed scenes for a named visual style, detailed visual demonstrations, or a strong reference with distinctive framing or motion. In either case, open on a visible subject and design a distinct visual progression for each idea.",
    "Style: call studio_styles with the request. When a trained style fits and the person gave no other style or reference, follow its playbook (palette, type, devices, motion, rhythm, sound cues) and name it in your summary. Make original scenes: never reuse the training media.",
    "Inspect offered media before describing its contents. Use studio_asset_plan to bind each beat id to a purpose (claim/proof/context/reveal), subject role, actual source asset and focal box. Matching image bindings feed reel segments when images are omitted; explicit images take precedence. Footage bindings guide native video placement with their source intervals. Preserve protected choices. References and equal-content aliases stay analysis-only. Do not force every subject into UI cards or listicles.",
    ...audioLines(job, intent, caps),
    "Say in your summary which voice, caption and sound sources you used.",
    "AI Creative Studio output is generated and finished: put titles, labels and on-screen words inside the scenes you generate (rendered with the picture), not as manifest texts. Add no captions unless the person asks for captions or subtitles: the words already appear as kinetic type inside the scenes, and the person can add captions later with Auto captions. Do not add or change voice, music or sound effects after the cut is complete unless the person asks. Do not export: the person exports after reviewing.",
    `${LOOK_RULE} Motion: keep every shot moving with purpose (camera push or pan, parallax layers, diagrams that draw and animate, kinetic type inside the scene); no shot holds a still frame longer than about 2 seconds. LayerStage measures colourfulness and motion on the rendered frames.`,
    "For speech timing, use the voice provider's alignment when it returns one, else speech_transcribe (Whisper); speech_setup status shows the local Whisper engine. Review captions and names after transcription.",
    "For template reels, read studio_skills and studio_templates, then check the spec with studio_reel_plan. For fixed-length narration allow time for breathing and a finish. If the measured audio is too long, shorten the script or adjust delivery, measure again, and rebuild against the same target. If the voice provider fails, reuse matching narration from the current workspace when available, else stop and tell the person. Use speech_transcribe or measured provider alignment for the resulting audio. Anchor difficult names to a nearby spoken word.",
    "For custom scenes, follow steps 1 to 8. For a successfully imported template reel, continue with steps 7 and 8.",
    "1. production_workspace: read the target, strategy, techniques (with what is available) and the README.",
    "Real pictures read as professional: when no media was offered and a beat needs a real place, object or person, find openly licensed photos with media_search (concrete nouns from the narration), look at the previews, media_fetch the one that fits, and show its credit. Never present a found photo as generated. If a choice changes the video's meaning (whose story, which product, which claim) and the brief does not settle it, ask the person one short question instead of guessing.",
    "2. Plan the visible subject, composition, licensed source or original artwork, animation, typography, and audio for each scene. Keep continuous narration independent from picture cuts. Use insert shots and reveals inside clauses where justified. Give each sequence a subject-driven layout, switching scale or spatial arrangement when the story moves from context to detail. Avoid repeating a single frame or card composition across chapters. Use music onsets as optional emphasis. Narration meaning and matched visual actions take precedence. List separate timings for picture, narration, music and effects.",
    "3. Write original creative scenes with production_write_file (scenes/<id>/index.html + scripts): HTML/CSS/SVG/Canvas 2D/WebGL, deterministic from window.layerstage.seek(t), designed for this brief. For source photos, copy the project asset with production_add_media and scene_id, then use scene_path in HTML. Design scenes with clear focal subjects, depth and purposeful motion. Declare parameters the person can change, and link HTML/SVG elements with data-layerstage-id and data-layerstage-param where supported.",
    "4. production_render_scene each creative scene (source_dir scenes/<scene id>); look at the frames, fix what is weak and render again. Render the final version once at its full scene length with its default parameter values, so production_import reuses it.",
    "5. Write manifest.json with production_write_file: stage exactly as the target, duration exactly the target, category, techniques (ids you really used), sources with usage/licence/origin, texts only for speech-timed captions the person asked for (otherwise none; titles and labels belong in the scenes), audio entries separate (music, narration, ambient, sfx; every sfx has a cue), soundtrack plan with intended silences.",
    `6. production_import with the workspace. It goes into "${t.composition_id}". If it reports issues, fix the manifest or files and call production_import again until it succeeds; do not stop at the first error.`,
    `7. Read production_import's warnings, then preview_sheet and audio_review on "${t.composition_id}"; fix every problem (re-import an improved package, or patch single layers). No moment may be an empty or nearly black frame unless the brief calls for it; textures such as dust, grain or light leaks belong inside a richer scene, not alone.`,
    "8. Inspect the actual rendered frames, use visual_review and audio_review, then patch the specific scenes with issues. Summarize what you made, which parts are editable and what was unavailable.",
    ]),
  ]
    .filter((l) => l !== null)
    .join("\n");
}
