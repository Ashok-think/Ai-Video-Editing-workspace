/**
 * Pro production in the desktop app: turns the person's request (from Create
 * with AI or the chat in Pro mode) into a Pro job with a fixed target, sends
 * the connected coding agent the real brief, assets, target and capabilities,
 * and decides the outcome from the MCP tool trace, never from what the agent
 * says. A turn that ends without a production_import into the target is a
 * failed Pro production, even if the agent built something natively.
 */
import { ProjectStore, ProJobs, detectCapabilities, sceneBindings } from "@layerstage/engine";
import { ASPECT_SIZES, PRO_ASPECTS, PRO_CATEGORIES, PRO_OUTPUTS, TICKS_PER_SECOND, aspectOf, findComposition, proTarget, summarizeTrace, type ProJob, type ProTarget } from "@layerstage/core";
import { PRO_STRATEGIES, strategyBrief, techniqueStatus, type Capability } from "@layerstage/edits";
import type { AgentEvent, AgentId } from "@layerstage/agents";
import type { ProStartRequest, ProState } from "../shared/api.ts";

const MAX_PROMPT = 20000;
const MAX_FIXES = 2;

export class ProService {
  /** Running job per project folder, with the agent producing it. */
  private running = new Map<string, { job_id: string; agent: AgentId; dir: string }>();
  /** Follow-up turns sent per job after an unfinished import (at most MAX_FIXES). */
  private fixes = new Map<string, number>();

  constructor(
    private readonly sendTurn: (agent: AgentId, text: string) => Promise<{ ok: true } | { ok: false; error: string }>,
    private readonly notify: (dir: string) => void,
    private readonly programs: () => Promise<string>,
  ) {}

  /** Checks the request, works out the target composition and starts the job. */
  async start(dir: string, request: ProStartRequest): Promise<{ ok: true; job: ProJob } | { ok: false; error: string }> {
    if (!request || typeof request !== "object") return { ok: false, error: "Invalid Pro request" };
    if (typeof request.agent !== "string" || (request.agent as string) === "demo") return { ok: false, error: "Pro production needs a connected coding agent (Codex, Claude Code, ...). The demo assistant cannot produce videos." };
    const prompt = typeof request.prompt === "string" ? request.prompt.trim().slice(0, MAX_PROMPT) : "";
    if (!prompt) return { ok: false, error: "Describe the video first" };
    if (!PRO_ASPECTS.includes(request.aspect)) return { ok: false, error: "Choose 9:16, 16:9, 4:5 or 1:1" };
    if (!PRO_CATEGORIES.includes(request.category)) return { ok: false, error: "Unknown creative strategy" };
    const seconds = Number(request.duration_seconds);
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 600) return { ok: false, error: "The length must be 1 to 600 seconds" };
    if (this.running.has(dir)) return { ok: false, error: "A Pro production is already running in this project. Cancel it first." };

    const store = await ProjectStore.open(dir);
    const project = await store.reload();
    const target = await resolveTarget(store, request, seconds);
    const references = (Array.isArray(request.reference_assets) ? request.reference_assets : []).filter((id) => typeof id === "string" && project.assets[id]?.kind === "video").slice(0, 10);
    const assets = (Array.isArray(request.assets) ? request.assets : Object.keys(project.assets)).filter((id) => typeof id === "string" && project.assets[id] && project.assets[id]!.kind !== "font" && !references.includes(id)).slice(0, 400);
    const jobs = new ProJobs(dir);
    const job = await jobs.create({
      agent: request.agent,
      target,
      brief: {
        prompt,
        ...(request.topic ? { topic: String(request.topic).slice(0, 200) } : {}),
        ...(request.mood ? { mood: String(request.mood).slice(0, 60) } : {}),
        ...(request.audience ? { audience: String(request.audience).slice(0, 200) } : {}),
        ...(request.goal ? { goal: String(request.goal).slice(0, 300) } : {}),
        ...(Array.isArray(request.reference_urls) && request.reference_urls.length ? { reference_urls: request.reference_urls.filter((u) => typeof u === "string" && u.trim()).map((u) => u.trim().slice(0, 1000)).slice(0, 10) } : {}),
        ...(references.length ? { reference_assets: references } : {}),
      },
      assets,
    });
    const caps = await detectCapabilities(store, await this.programs());
    const text = proTurnText(job, project, caps);
    this.running.set(dir, { job_id: job.job_id, agent: request.agent, dir });
    const sent = await this.sendTurn(request.agent, text);
    if (!sent.ok) {
      this.running.delete(dir);
      await jobs.finish(job.job_id, "failed", { error: `The agent could not start: ${sent.error}` });
      this.notify(dir);
      return { ok: false, error: sent.error };
    }
    this.notify(dir);
    return { ok: true, job };
  }

  /** Agent events: the end of the producing agent's turn settles the job. */
  async onAgentEvent(event: AgentEvent & { agent: AgentId }): Promise<void> {
    if (event.type === "tool") {
      for (const r of this.running.values()) if (r.agent === event.agent) this.notify(r.dir);
      return;
    }
    if (event.type !== "done" && event.type !== "error") return;
    for (const r of [...this.running.values()]) {
      if (r.agent !== event.agent) continue;
      this.running.delete(r.dir);
      const retry = await this.settle(r.dir, r.job_id, event.type === "error" ? event.message : event.stop_reason === "cancelled" ? "cancelled" : undefined);
      if (retry) {
        // The agent stopped before a successful import: tell it what failed, once or twice, in the same job.
        this.running.set(r.dir, r);
        const sent = await this.sendTurn(r.agent, retry);
        if (!sent.ok) {
          this.running.delete(r.dir);
          await new ProJobs(r.dir).finish(r.job_id, "failed", { error: `Could not ask the agent to fix the import: ${sent.error}` });
        }
      }
      this.notify(r.dir);
    }
  }

  async cancel(dir: string): Promise<void> {
    const r = this.running.get(dir);
    this.running.delete(dir);
    const jobs = new ProJobs(dir);
    const job = r ? await jobs.read(r.job_id) : await jobs.active();
    if (job?.status === "running") await jobs.finish(job.job_id, "cancelled", { error: "Cancelled by the person" });
    this.notify(dir);
  }

  /** Decides the outcome from the trace. Returns a follow-up message when the agent should fix an unfinished import. */
  private async settle(dir: string, jobId: string, problem: string | undefined): Promise<string | undefined> {
    const jobs = new ProJobs(dir);
    const job = await jobs.read(jobId);
    if (!job || job.status !== "running") return undefined;
    const s = summarizeTrace(await jobs.trace(jobId));
    if (problem === "cancelled") {
      await jobs.finish(jobId, "cancelled", { error: "The agent's turn was cancelled" });
      return undefined;
    }
    if (s.imported && s.imported.composition_id === job.target.composition_id) {
      await jobs.finish(jobId, "succeeded", { result: { composition_id: s.imported.composition_id, production_id: s.imported.production_id, creative_scenes: s.imported.creative_scenes, techniques: s.imported.techniques } });
      return undefined;
    }
    const tries = this.fixes.get(jobId) ?? 0;
    if (!problem && !s.native_builders_tried.length && s.pro_tools_used.includes("production_workspace") && tries < MAX_FIXES) {
      this.fixes.set(jobId, tries + 1);
      return [
        `LayerStage Pro production job ${jobId} is not finished: nothing was imported into "${job.target.composition_id}".${s.last_error ? ` The last error was: ${s.last_error}` : ""}`,
        `Fix the package in the same workspace (production_write_file, production_add_media) and call production_import again. The target is unchanged: ${job.target.width}×${job.target.height}, ${job.target.fps} fps, ${job.target.duration_seconds} s. Do not use video_build.`,
      ].join("\n");
    }
    const why = problem
      ? `The agent stopped with an error: ${problem}`
      : s.native_builders_tried.length
        ? `The agent tried the native builder (${s.native_builders_tried.join(", ")}), which is refused in Pro production, and did not import a production package.`
        : s.pro_tools_used.length
          ? `The agent used ${s.pro_tools_used.join(", ")} but did not import a production package into "${job.target.composition_id}".${s.last_error ? ` Last error: ${s.last_error}` : ""}`
          : "The agent finished without using LayerStage's production tools.";
    await jobs.finish(jobId, "failed", { error: tries ? `${why} (after ${tries} request${tries === 1 ? "" : "s"} to fix it)` : why });
    return undefined;
  }

  /** What the Production panel shows for Pro jobs. */
  async state(dir: string): Promise<ProState | null> {
    const jobs = new ProJobs(dir);
    const job = await jobs.latest();
    const store = await ProjectStore.open(dir).catch(() => undefined);
    const caps = store ? await detectCapabilities(store, await this.programs()).catch(() => undefined) : undefined;
    const have = new Set((caps?.have ?? []) as Capability[]);
    const techniques = techniqueStatus(have, job?.target.category).map((t) => ({ id: t.id, name: t.name, summary: t.summary, available: t.available, missing: t.missing, inspired_by: t.inspired_by }));
    if (!job) return { capabilities: caps ?? { have: [], details: {}, missing: {} }, techniques, running: false };
    const trace = await jobs.trace(job.job_id);
    const b = job.result ? (await sceneBindings(dir)).filter((x) => x.production.production_id === job.result!.production_id)[0] : undefined;
    const sources = b?.production.sources?.map(({ asset_id: _a, ...s }) => s);
    return { ...(sources ? { sources } : {}), job, trace: trace.slice(-200), summary: summarizeTrace(trace), strategy: PRO_STRATEGIES[job.target.category].name, capabilities: caps ?? { have: [], details: {}, missing: {} }, techniques, running: this.running.has(dir) };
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

/** The message the agent receives: the whole contract, in its own words. */
export function proTurnText(job: ProJob, project: ProjectStore["project"], caps: { have: string[]; details: Record<string, string>; missing: Record<string, string> }): string {
  const t = job.target;
  const comp = findComposition(project, t.composition_id);
  const others = project.compositions.filter((c) => c.composition_id !== t.composition_id).map((c) => `${c.composition_id} (${c.stage.width}×${c.stage.height}${aspectOf(c.stage.width, c.stage.height) ? `, ${aspectOf(c.stage.width, c.stage.height)}` : ""})`);
  const assets = job.assets.map((id) => {
    const a = project.assets[id]!;
    return `- ${id}: ${a.kind}${a.duration ? `, ${(a.duration / TICKS_PER_SECOND).toFixed(1)} s` : ""}${a.width ? `, ${a.width}×${a.height}` : ""}`;
  });
  const b = job.brief;
  return [
    `LayerStage Pro production job ${job.job_id}`,
    "",
    "Mode: Pro production (not Native Editor Mode). Produce an original, professional video as a production package with the production_* tools. video_build, storyboard_create, director_create, director_replan, cinematic_edit and composition_animate are refused during this job. If the Pro workflow fails, say so plainly and stop.",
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
    b.reference_assets?.length ? `- reference video(s): ${b.reference_assets.join(", ")}. Call reference_analyze with each asset_id, look at the frames it returns, and write in your reply which measured traits (cut rhythm, shot lengths, colour, layouts, typography you saw) you adapted. Never place the reference itself.` : null,
    b.reference_urls?.length ? `- reference links: ${b.reference_urls.join(", ")}. Call reference_analyze with each url; if it reports the link cannot be opened, tell the person that it was not analysed and offer a local upload. Never claim you analysed it.` : null,
    "",
    assets.length ? `Media the person offered (all optional; use what serves the video, copy it in with production_add_media):\n${assets.join("\n")}` : "No media was offered: create the visuals yourself as original creative scenes (no stock media unless the person approves a licensed source).",
    "",
    `Capabilities here: ${caps.have.join(", ") || "none detected"}.${caps.missing.programs ? " Programs are not allowed: write files only with production_write_file; LayerStage renders HTML scenes in its sandbox (no network: no CDN libraries)." : " The person allows programs: you may also use FFmpeg, Python or Node in the workspace for external scenes."}`,
    "",
    strategyBrief(t),
    "",
    "Steps:",
    "1. production_workspace: read the target, strategy, techniques (with what is available) and the README.",
    "2. Plan a shot list that totals exactly the target length: scene by scene, what is seen, the type and motion, the sound. Choose techniques from the registry and use them for real.",
    "3. Write original creative scenes with production_write_file (scenes/<id>/index.html + scripts): HTML/CSS/SVG/Canvas 2D/WebGL, deterministic from window.layerstage.seek(t), designed for this brief. At least one must be a sophisticated original animation, not a text card. Design bar: every frame has a clear focal subject filling the frame, depth (foreground, midground, background), purposeful motion and strong contrast; no dark empty frames with a small centred object. Declare parameters the person can change (colours, words, speed, density).",
    "4. production_render_scene each creative scene (source_dir scenes/<scene id>); look at the frames, fix what is weak and render again. Render the final version once at its full scene length with its default parameter values, so production_import reuses it.",
    "5. Write manifest.json with production_write_file: stage exactly as the target, duration exactly the target, category, techniques (ids you really used), sources with usage/licence/origin, texts as native text (inside the safe zone), audio entries separate (music, narration, ambient, sfx; every sfx has a cue), soundtrack plan with intended silences.",
    `6. production_import with the workspace. It goes into "${t.composition_id}". If it reports issues, fix the manifest or files and call production_import again until it succeeds; do not stop at the first error.`,
    `7. Read production_import's warnings, then preview_sheet and audio_review on "${t.composition_id}"; fix every problem (re-import an improved package, or patch single layers). No moment may be an empty or nearly black frame unless the brief calls for it; textures such as dust, grain or light leaks belong inside a richer scene, not alone.`,
    "8. Reply in 3–6 short lines: what you made, the techniques you used, which parts are editable (texts, clips, scene parameters, audio), and anything that failed or was not available.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}
