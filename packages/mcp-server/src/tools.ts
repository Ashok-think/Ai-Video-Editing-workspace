import { sceneRecipes, recipeDetails, recipeSource, type RecipeId } from "./scene-recipes.ts";
/**
 * The Video Director MCP tool surface, scoped to ONE project folder.
 *
 * Security model (audit C5 and C8):
 * - The server is started with a single project folder. Tools write only
 *   inside it. The one tool that reads outside it, media_import, accepts only
 *   real image, video and audio files from a few output folders (Downloads,
 *   Desktop, temp...) or public https links; see media-import.ts.
 * - Exports go only to <project>/exports/ with server-chosen file names.
 * - The project is data: no tool executes project code, and the schema has no
 *   code nodes.
 * - Every edit is an atomic, validated, revision-checked patch, the same one
 *   the desktop editor uses, so agent and human edits cannot corrupt each other.
 */
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Canvas } from "@napi-rs/canvas";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/server";
import {
  AudioRole,
  DottedName,
  HexColor,
  Id,
  Patch,
  computeEditability,
  creditsFor,
  findComposition,
  findNode,
  isMediaNode,
  nodeDependencies,
  secondsToTicks,
  summarizeProject,
  ticksPerFrame,
  usageOf,
  TICKS_PER_SECOND,
  CREATIVE_FORMATS,
  NATIVE_BUILDERS,
  PRO_CATEGORIES,
  type CreativeFormat,
  type FontRef,
  type ProJob,
  type ProTraceEntry,
  type PatchOp,
  type PatchResult,
} from "@layerstage/core";
import {
  FORMAT_PRESETS,
  MOTION_PRESETS,
  STYLES,
  addAudio,
  addComposition,
  addVideo,
  applyMotion,
  applyStyleToText,
  buildCaptions,
  buildStoryboard,
  mediaMaxDuration,
  IN_PRESETS,
  LOOKS,
  LOOP_PRESETS,
  applyLook,
  avoidedSoundCategories,
  detectBeats,
  planAutoCut,
  OUT_PRESETS,
  animateComposition,
  setMotion,
  textStyleOps,
  textTargets,
  wordsFromAlignment,
  buildDirectedVideo,
  FORMAT_SPECS,
  DIRECTOR_PLAYBOOK,
  directedFonts,
  strategyBrief,
  techniqueStatus,
  type Capability,
  SHAPES,
  TEXT_ROLES,
  TRANSITIONS,
  type DirectedVideoInput,
  type MotionPreset,
  type StyleId,
} from "@layerstage/edits";
import { ProJobs, cacheSceneRender, analyzeReferenceFile, audioReview, detectCapabilities, referenceUrlStatus, PRODUCTION_README, PRODUCTION_SPEC_SUMMARY, importProduction, productionWorkspace, renderSceneProcess, sceneRendererCommand, CreativeStore, fixOps, queueDirectorJob, queueRebuild, reviewComposition, runDirectorJob, type DirectorFile, LocalRenderer, ProjectStore, decodeAudioMono, exportPng, exportVideo, extractFramePng, fontsDir, importLibraryFont, importLibrarySound, importMediaFile, resolveInside } from "@layerstage/engine";
import { OFFERED_SFX, SFX_LIBRARY } from "@layerstage/sfx";
import { FONT_CATEGORIES, FONT_LIBRARY, findLibraryFont, libraryAssetId } from "@layerstage/fonts";
import { loadImage } from "@napi-rs/canvas";
import { checkLocalFile, downloadMedia, importFolders, type DownloadOptions } from "./media-import.ts";
import { REVIEW_INSTRUCTIONS, registerReviewTools } from "./review-tools.ts";
import { SPEECH_INSTRUCTIONS, registerSpeechTools } from "./speech-tools.ts";
import { registerBeatAssetTools } from "./beat-asset-tools.ts";
import { SOUND_INSTRUCTIONS, registerSoundTools } from "./sound-tools.ts";
import { MOTION_INSTRUCTIONS, registerMotionTools } from "./motion-tools.ts";
import { POSTER_INSTRUCTIONS, registerPosterTools } from "./poster-tools.ts";
import { MEDIA_SEARCH_INSTRUCTIONS, registerMediaSearchTools } from "./media-search-tools.ts";

export const SERVER_NAME = "layerstage";
export const SERVER_VERSION = "0.1.0";

import { STUDIO_INSTRUCTIONS, registerStudioTools } from "./studio-tools.ts";
import { QUALITY_INSTRUCTIONS, registerQualityTools } from "./quality-tools.ts";
import { EDITING_INSTRUCTIONS, registerEditingTools } from "./editing-tools.ts";

export const INSTRUCTIONS = `You are editing one local editable media project (format layerstage.project v1).

How the project works:
- A project holds several compositions. "image" compositions are stills; "video" compositions have fps and a duration. Times are integer ticks (705,600,000 per second); use the seconds fields in summaries for reasoning.
- Copy text that appears in several compositions lives in content variables (for example "headline"). Colours and fonts live in style tokens (for example "brand.primary", "font.heading"). Change the variable or token to update every composition at once; summaries list where each one is used.
- Every node has a stable node_id. Address edits by id, never by position.
- Editability is reported per node: container (move, resize, time) and inner_content (characters, pixels). An image layer is a native container with flattened pixels: you cannot edit text drawn inside a picture.

Always act with the tools. Do not stop after saying what you will do: make the change, then say what you changed.

How to edit safely:
1. Call project_summary to get the current revision and ids.
2. For shared copy or brand changes, prefer variable_set and token_set.
3. For anything else, call project_apply_patch with base_revision set to the revision you read. If you get reason "conflict", someone else edited the project: re-read and retry.
4. A successful patch returns the new revision, a diff (including affected_compositions) and an inverse_patch you can apply to undo.
5. To make a new video, write the copy (title, up to 5 short points, call to action) and call storyboard_create. It builds a native, editable composition: real text layers, brand colours and fonts, frame-aligned timing and keyframes the person can change on the timeline, plus the project's music bed if there is one. Then refine it with project_apply_patch.
6. To change how text looks (colour, font, size, capitals, alignment), use text_style_set: one call can change every text layer of a composition (composition_ids) or of the whole project (all: true). For fonts, fonts_list shows the bundled library (CapCut-style bold caption fonts, fun, clean, elegant, handwritten, retro and Hindi fonts); pass a library font name or id and it is added to the project for you. For a brand-wide font, change the font token instead (token_set with a font asset_id).
7. To animate the way CapCut does, use motion_set: an In animation at the start of a layer, an Out at the end and a Loop in between, each with a length in seconds. Or use motion_apply (pop, zoom-punch, slide, drop, spin-in, bounce, shake, typewriter, pulse, float, fades) on layers, or composition_animate to animate every layer at once; on a still poster composition_animate makes a new animated video from it.
8. For short-form looks use style_apply (bold captions, highlight box, neon, explainer, minimal, retro, news), motion_apply (pop, zoom-punch, slide, drop, spin-in, bounce, shake, fades) and captions_add (word-by-word captions from a script). storyboard_create also takes a style.
9. Video and audio files in the project can be placed with media_add. Video layers have source_start (trim into the file), volume and fit; audio layers have source_start, volume, role (music, sfx, voice), fade_in and fade_out in ticks. Audio layers have no transform or animations. Circle frames: to put a photo or video layer in a circle, call project_apply_patch with update_node set.frame = {shape: "circle"} (or "rounded" with radius), with optional border {paint, width}, shadow {paint, blur, x, y}, zoom (1 to 8) and pan_x / pan_y (-1 to 1) to choose what shows inside; make the box square for a true circle and use fit "cover". Preview and export draw it the same way; remove it with unset ["frame"].
10. Media made by other tools (a voice-over from a text-to-speech MCP server such as ElevenLabs, a clip from a video model such as Higgsfield, Kling or Veo, a stock photo) comes in with media_import: pass the https link or the full path of the saved file, and the generator's name. Then place it with media_add. For a voice-over with word timing, pass the timing to captions_add (words, or the alignment object from the text-to-speech response) so captions match the speech exactly. Generated clips are flattened pixels: keep titles and captions as LayerStage text layers on top, so they stay editable.
11. Colour: filter_apply puts a film look (cinematic, moody, warm-film, noir, ...) on chosen picture and video layers, or on the whole composition; adjust_set sets brightness, contrast, saturation, temperature and more by hand. Sound effects: sfx_add places a bundled whoosh, impact, riser, pop, click or glitch at a time. For a music video or a "cinematic" edit, call cinematic_edit: it cuts the project's clips on the beat of a song and adds a grade, letterbox bars, fades and sound effects, all editable.
12. When the person gives a reference (an image or video asset they imported, often mentioned with @), call media_frames to look at it, then rebuild what you see as editable layers: matching layout, colours, fonts from the library, text and motion. Do not just place the reference itself.
13. Call render_preview to look at the result before exporting. Fix overflowing text or wrong colours before calling export_composition.
14. Native Editor Mode (Edit, editable layers): work like a director, not a template filler. (a) Read what the person wants and ask one short question only when the purpose, length or text is really unknown. (b) Call studio_styles with the request and follow the best style's palette, fonts, devices and rhythm. (c) Write a shot list where every shot has a purpose, a different layout or scale, and its own camera move (push, pan, zoom, 3D tilt, parallax), with the key words as big kinetic text. (d) Build it with video_build (scenes with real photos from media_search or the person's media, layers in percent boxes with roles, In/Out/Loop motion, transitions); everything stays editable. (e) Sound: the person's voice or music first; effects only on visible moments, following the sound effect guide (sound_plan with the person's library, earshot_make, no whooshes); music under the voice. (f) Captions only when asked. (g) Look at the result: preview_sheet shows the frames as pictures; fix every problem it lists and anything that looks weak, then say what you made. The look is clean, vibrant and real: full colour, sharp, no grain or blur. For posters in Edit mode use poster_build with finish "layers" and inspect the canvas with poster_inspect.
15. Pro Mode: when the person asks for a Pro production (the message names a Pro production job), produce it as a production package: production_workspace (gives the job's target size, length, frame rate, composition, creative strategy, available techniques and capabilities), production_write_file for HTML/CSS/JS/SVG/Canvas/WebGL scene sources, production_add_media for the person's footage and audio, production_render_scene to render and look at each creative scene, production_import (checked against the target) and preview_sheet / audio_review to check the result. While a Pro job runs, video_build, storyboard_create, director_create, director_replan, cinematic_edit and composition_animate refuse: never pass a native build off as a Pro production.

Code never runs inside the project file: scenes are kept as package sources and rendered by LayerStage's sandboxed renderer.

Disclosure: every change you make is recorded under your client name, and exported files say in their metadata that they were made with LayerStage and AI-assisted by you. By default exports also carry a small visible "Made with AI · LayerStage" label. When you finish, tell the person what you generated or changed, that it was made in LayerStage, and that every layer stays editable. Do not remove or hide the disclosure unless the person asks for export_composition with label "never".

${DIRECTOR_PLAYBOOK}
${REVIEW_INSTRUCTIONS}
${SPEECH_INSTRUCTIONS}
${SOUND_INSTRUCTIONS}
${MOTION_INSTRUCTIONS}
${POSTER_INSTRUCTIONS}
${MEDIA_SEARCH_INSTRUCTIONS}
${STUDIO_INSTRUCTIONS}
${QUALITY_INSTRUCTIONS}
${EDITING_INSTRUCTIONS}`;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function json(value: unknown, isError = false): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) };
}

function patchResponse(result: PatchResult) {
  if (!result.ok) return json({ ok: false, reason: result.reason, current_revision: result.current_revision, issues: result.issues }, true);
  return json({ ok: true, revision: result.revision, diff: result.diff, inverse_patch: result.inverse });
}

async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

const PREVIEW_MAX = 720;

/**
 * A fixed project, or a function that returns the project to work on for each
 * call. LayerStage's desktop app uses the second form, so one connection
 * follows whichever project is open in the editor.
 */
export type ProjectSource = ProjectStore | (() => Promise<ProjectStore>);

export interface ServerOptions {
  /** Test hooks for media_import downloads. */
  download?: DownloadOptions;
  /** Folders media_import may read from (default: importFolders(project)). */
  importFolders?: (projectDir: string) => string[];
}

export function createServer(source: ProjectSource, options: ServerOptions = {}): McpServer {
  const current = async () => (typeof source === "function" ? source() : source);
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });

  // Pro jobs: every tool call during a running job is recorded in its trace, and the native
  // whole-video builders refuse, so the Production panel shows what really happened.
  // Read fresh on every call: jobs start and end between calls, and a stale answer would put a call in the wrong job.
  const activeJob = async (): Promise<{ job: ProJob; jobs: ProJobs } | undefined> => {
    const store = await current();
    const jobs = new ProJobs(store.dir);
    const job = await jobs.active().catch(() => undefined);
    return job ? { job, jobs } : undefined;
  };
  const originalRegister = server.registerTool.bind(server) as unknown as (name: string, config: unknown, handler: (...args: unknown[]) => Promise<ToolResult> | ToolResult) => unknown;
  (server as unknown as { registerTool: typeof originalRegister }).registerTool = (name, config, handler) =>
    originalRegister(name, config, async (...args: unknown[]) => {
      const started = Date.now();
      const pro = await activeJob().catch(() => undefined);
      const record = async (ok: boolean, detail: string, imported?: ProTraceEntry["imported"]) => {
        if (!pro) return;
        await pro.jobs.appendTrace(pro.job.job_id, { at: new Date().toISOString(), tool: name, ok, ms: Date.now() - started, detail: detail.slice(0, 300), ...(imported ? { imported } : {}) }).catch(() => undefined);
      };
      if (pro && (NATIVE_BUILDERS as readonly string[]).includes(name)) {
        const message = `Refused: Pro production ${pro.job.job_id} is running, and ${name} is the native builder. Produce the video with production_workspace → production_write_file / production_add_media → production_render_scene → production_import. If Pro production cannot work, say so and stop; do not build a native video instead.`;
        await record(false, "refused: Pro production is running");
        return json({ ok: false, refused: true, error: message }, true);
      }
      // Reviewing and exporting are separate: a production never exports by itself. The person exports with
      // the Export button after reviewing the result (render_preview and preview_sheet are the previews).
      if (pro && name === "export_composition") {
        await record(false, "refused: export needs the person's approval");
        return json({ ok: false, refused: true, error: "Refused: a production does not export. Use render_preview or preview_sheet to look at the result; the person exports with the Export button after reviewing it." }, true);
      }
      const input = args[0] as { path?: string; source_dir?: string; seconds?: number } | undefined;
      const directionDraft = name === "production_write_file" && (input?.path === "directions.json" || /^scenes\/direction-[ab]\/(?:[a-zA-Z0-9_-]+\.(?:html|css|js|svg))$/.test(input?.path ?? ""));
      const directionReview = name === "production_render_scene" && /^scenes\/direction-[ab]$/.test(input?.source_dir ?? "") && typeof input?.seconds === "number" && input.seconds <= 2;
      if (pro?.job.collaboration?.stage === "planning" && ["production_import", "production_render_scene", "production_write_file", "studio_reel_build", "cut_apply"].includes(name) && !directionDraft && !directionReview) {
        await record(false, "waiting for storyboard approval");
        return json({ ok: false, error: "Present the storyboard and wait for approval in LayerStage before producing scenes." }, true);
      }
      const result = await handler(...args);
      if (pro) {
        const text = result.content.find((c) => c.type === "text")?.text ?? "";
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          // Not JSON.
        }
        const ok = !result.isError;
        const issues = Array.isArray(parsed.issues) ? (parsed.issues as string[]).join("; ") : "";
        const errorText = typeof parsed.error === "string" ? parsed.error : parsed.error !== undefined ? JSON.stringify(parsed.error) : typeof parsed.reason === "string" ? `${parsed.reason}: ${JSON.stringify(parsed.issues ?? "")}` : "";
        const importsProduction = name === "production_import" || name === "studio_reel_build";
        const detail = ok ? (importsProduction ? `imported ${String(parsed.production_id)} into ${String(parsed.composition_id)}` : name === "production_render_scene" ? `rendered ${String(parsed.frames ?? "?")} frames` : name === "production_write_file" ? `wrote ${String(parsed.path ?? "")}` : "ok") : errorText || issues || "failed";
        const imported = ok && importsProduction && typeof parsed.production_id === "string" && typeof parsed.composition_id === "string" ? { composition_id: parsed.composition_id, production_id: String(parsed.production_id), creative_scenes: Number(parsed.creative_scenes ?? 0), techniques: (parsed.techniques as string[] | undefined) ?? [] } : undefined;
        await record(ok, detail || (ok ? "ok" : "failed"), imported);
      }
      return result;
    });

  /**
   * Who is editing, from the MCP client's own name (for example "claude-code").
   * Recorded with every change for AI disclosure. Agents cannot set it in a
   * patch, so an AI edit is never recorded as a person's edit.
   */
  const actor = () => {
    const client = server.server.getClientVersion()?.name?.replace(/[^\w .@/-]/g, "").slice(0, 80);
    return client ? `mcp:${client}` : "mcp:agent";
  };
  const credit = async (compositionId: string) => {
    const store = await current();
    return creditsFor(store.project, compositionId, await store.history());
  };
  /** Marks nodes an agent creates with who made them. */
  const stamp = (ops: PatchOp[], tool: string) => {
    const provenance = { source: "agent" as const, actor: actor(), tool };
    for (const op of ops) {
      if (op.op === "add_node") op.node.provenance = provenance;
      if (op.op === "add_composition") for (const n of op.composition.nodes) n.provenance = provenance;
    }
    return ops;
  };

  server.registerTool(
    "project_summary",
    {
      title: "Read project summary",
      description: "Current revision, compositions, nodes (ids, boxes, text, timing, editability), content variables and style tokens with where each is used.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () => guard(async () => json(summarizeProject(await (await current()).reload()))),
  );

  server.registerTool(
    "node_get",
    {
      title: "Read one node",
      description: "Full JSON of one node, its editability per property, and the variables, tokens and assets it depends on.",
      inputSchema: z.object({ node_id: Id }),
      annotations: { readOnlyHint: true },
    },
    ({ node_id }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const loc = findNode(project, node_id);
        if (!loc) return json({ ok: false, error: `Unknown node "${node_id}"` }, true);
        const deps = nodeDependencies(project, loc.node);
        return json({
          revision: project.revision,
          composition_id: loc.composition.composition_id,
          index: loc.nodeIndex,
          node: loc.node,
          editability: computeEditability(loc.node),
          depends_on: { variables: [...deps.variables], tokens: [...deps.tokens], assets: [...deps.assets] },
        });
      }),
  );

  server.registerTool(
    "project_apply_patch",
    {
      title: "Apply an atomic patch",
      description:
        "Apply id-addressed operations atomically. base_revision must equal the current revision. Ops: set_project_name, set_variable, remove_variable, set_token, remove_token, add_node, remove_node, reorder_node, update_node (set/unset), set_animations, update_composition, add_asset, remove_asset. All ops apply or none do. Times are integer ticks (705600000 per second).",
      inputSchema: Patch,
    },
    (patch) => guard(async () => patchResponse(await (await current()).apply({ ...patch, actor: actor() }))),
  );

  server.registerTool(
    "variable_set",
    {
      title: "Change shared copy",
      description: "Set the text of a content variable (for example the headline). Every composition that uses it updates. Creates the variable if it does not exist.",
      inputSchema: z.object({ name: DottedName, value: z.string().max(4000) }),
      annotations: { idempotentHint: true },
    },
    ({ name, value }) =>
      guard(async () => {
        const store = await current();
        const result = await store.update(
          (p) => [{ op: "set_variable", name, variable: { ...(p.variables[name] ?? {}), type: "text", value } }],
          { actor: actor(), message: `Set ${name}` },
        );
        if (result.ok) return json({ ok: true, revision: result.revision, used_in: usageOf(result.project, "variable", name), diff: result.diff, inverse_patch: result.inverse });
        return patchResponse(result);
      }),
  );

  server.registerTool(
    "token_set",
    {
      title: "Change a brand colour or font",
      description: "Set a style token. Colour tokens take a hex colour (#rrggbb). Font tokens take the asset_id of a font asset in the project (see project_summary assets).",
      inputSchema: z.object({ name: DottedName, value: z.string().min(1).max(100) }),
      annotations: { idempotentHint: true },
    },
    ({ name, value }) =>
      guard(async () => {
        const store = await current();
        const result = await store.update(
          (p) => {
            const existing = p.tokens[name];
            const isColor = existing ? existing.type === "color" : value.startsWith("#");
            if (isColor) return [{ op: "set_token", name, token: { type: "color", value: HexColor.parse(value) } }];
            if (existing && existing.type !== "font") throw new Error(`Token "${name}" is a ${existing.type} token`);
            return [{ op: "set_token", name, token: { type: "font", asset_id: Id.parse(value) } }];
          },
          { actor: actor(), message: `Set ${name}` },
        );
        if (result.ok) return json({ ok: true, revision: result.revision, used_in: usageOf(result.project, "token", name), diff: result.diff, inverse_patch: result.inverse });
        return patchResponse(result);
      }),
  );

  server.registerTool(
    "storyboard_create",
    {
      title: "Generate an editable video",
      description:
        "Create a new, fully editable video composition from structured copy: a title scene, one scene per key point and an optional call-to-action scene, using the project's brand fonts, colours and logo. Every element is a real layer with timing and keyframes that the person can edit on the timeline. Write the copy yourself; keep points short (under 70 characters).",
      inputSchema: z.object({
        title: z.string().min(1).max(120),
        points: z.array(z.string().min(1).max(160)).max(5).optional(),
        cta: z.string().max(40).optional(),
        format: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
        seconds: z.number().min(4).max(30).optional(),
        name: z.string().max(80).optional(),
        link_headline: z.boolean().optional(),
        style: z.enum(STYLES.map((x) => x.id) as [StyleId, ...StyleId[]]).optional().describe(`Look for the title and points: ${STYLES.map((x) => x.id).join(", ")}`),
        music: z.union([Id, z.literal(false)]).optional().describe("Audio asset id for a music bed, or false for none. Default: the project's music asset, if any."),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        let scenes: ReturnType<typeof buildStoryboard>["scenes"] = [];
        let compositionId = "";
        const result = await store.update(
          (p) => {
            const built = buildStoryboard(p, input);
            scenes = built.scenes;
            compositionId = built.composition_id;
            return stamp(built.ops, "storyboard_create");
          },
          { actor: actor(), message: `Storyboard "${input.title}"` },
        );
        if (!result.ok) return patchResponse(result);
        return json({
          ok: true,
          revision: result.revision,
          composition_id: compositionId,
          scenes,
          inverse_patch: result.inverse,
          attribution: (await credit(compositionId)).text,
          next: "Call render_preview at a few times to check each scene, then refine with project_apply_patch. Tell the person the video was generated in LayerStage and is editable layer by layer.",
        });
      }),
  );

  server.registerTool(
    "composition_create",
    {
      title: "Create an empty composition",
      description: "Add an empty still image or video composition in a standard format. Video compositions are 30 fps.",
      inputSchema: z.object({
        kind: z.enum(["image", "video"]),
        format: z.enum(["9:16", "4:5", "1:1", "16:9"]),
        name: z.string().min(1).max(80).optional(),
        seconds: z.number().min(1).max(600).optional(),
      }),
    },
    ({ kind, format, name, seconds }) =>
      guard(async () => {
        const store = await current();
        const preset = FORMAT_PRESETS[{ "9:16": 0, "4:5": 1, "1:1": 2, "16:9": 3 }[format]]!;
        let compositionId = "";
        const result = await store.update(
          (p) => {
            const built = addComposition(p, kind, preset);
            compositionId = built.id;
            const op = built.ops[0]!;
            if (op.op === "add_composition") {
              if (name) op.composition.name = name;
              if (op.composition.kind === "video" && seconds) op.composition.duration = Math.round(seconds * 30) * (TICKS_PER_SECOND / 30);
            }
            return built.ops;
          },
          { actor: actor(), message: `New ${kind} composition` },
        );
        if (!result.ok) return patchResponse(result);
        return json({ ok: true, revision: result.revision, composition_id: compositionId });
      }),
  );

  server.registerTool(
    "media_add",
    {
      title: "Add a video or audio clip",
      description:
        "Place a video or audio asset that is already in the project (see project_summary assets) on a video composition's timeline. Video clips fill the stage and go under the other layers; audio clips are music, sound effects or voice-over. The clip cannot run past the end of its source file.",
      inputSchema: z.object({
        composition_id: Id,
        asset_id: Id,
        start_seconds: z.number().min(0).max(3600),
        duration_seconds: z.number().positive().max(3600).optional(),
        source_start_seconds: z.number().min(0).max(36000).optional(),
        volume: z.number().min(0).max(2).optional(),
        role: AudioRole.optional(),
      }),
    },
    ({ composition_id, asset_id, start_seconds, duration_seconds, source_start_seconds, volume, role }) =>
      guard(async () => {
        const store = await current();
        let nodeId = "";
        const result = await store.update(
          (p) => {
            const comp = findComposition(p, composition_id);
            if (!comp) throw new Error(`Unknown composition "${composition_id}"`);
            if (comp.kind !== "video") throw new Error(`"${composition_id}" is a still image; media clips need a video composition`);
            const asset = p.assets[asset_id];
            if (!asset || (asset.kind !== "video" && asset.kind !== "audio")) throw new Error(`"${asset_id}" is not a video or audio asset`);
            const tpf = ticksPerFrame(comp.fps);
            const frameAlign = (s: number) => Math.round(secondsToTicks(s) / tpf) * tpf;
            const built = asset.kind === "video" ? addVideo(p, comp, asset_id, frameAlign(start_seconds)) : addAudio(p, comp, asset_id, frameAlign(start_seconds), role);
            nodeId = built.id;
            const op = stamp(built.ops, "media_add")[0]!;
            if (op.op !== "add_node" || !isMediaNode(op.node)) return built.ops;
            const node = op.node;
            if (source_start_seconds !== undefined) node.source_start = Math.min(frameAlign(source_start_seconds), Math.max(0, (asset.duration ?? Infinity) - tpf));
            const start = node.timing!.start;
            const max = mediaMaxDuration(p, comp, node, start);
            const wanted = duration_seconds !== undefined ? Math.max(tpf, frameAlign(duration_seconds)) : node.timing!.duration;
            node.timing = { start, duration: Math.max(tpf, Math.min(wanted, Math.floor(max / tpf) * tpf)) };
            if (volume !== undefined) node.volume = volume;
            if (node.type === "audio") {
              const quarter = Math.floor(node.timing.duration / 4 / tpf) * tpf;
              node.fade_in = Math.min(node.fade_in, quarter);
              node.fade_out = Math.min(node.fade_out, quarter);
            }
            return built.ops;
          },
          { actor: actor(), message: `Add ${asset_id}` },
        );
        if (!result.ok) return patchResponse(result);
        return json({ ok: true, revision: result.revision, node_id: nodeId, inverse_patch: result.inverse });
      }),
  );

  server.registerTool(
    "media_import",
    {
      title: "Import media made elsewhere",
      description:
        "Copy an image, video or audio file into the project as an asset, for example a voice-over from a text-to-speech tool or a clip from an AI video model. Give either url (https only, public addresses only) or path (full path of a file in the project folder, Downloads, Desktop, Movies or Videos, Music, the temp folder, or a folder in LAYERSTAGE_IMPORT_DIRS). At most 500 MB. The file is checked to be real media. Returns the asset_id; place it with media_add (video, audio) or an image node via project_apply_patch.",
      inputSchema: z.object({
        url: z.string().url().max(4000).optional(),
        path: z.string().min(1).max(1000).optional(),
        name: z.string().min(1).max(60).optional().describe("Short name for the asset id, for example voiceover or intro-clip"),
        generator: z.string().min(1).max(100).optional().describe("What made it, for example ElevenLabs or Higgsfield Kling 2.5. Recorded with the asset."),
      }),
    },
    ({ url, path: file, name, generator }) =>
      guard(async () => {
        if (Boolean(url) === Boolean(file)) return json({ ok: false, error: "Give either url or path" }, true);
        const store = await current();
        await store.reload();
        const downloaded = url ? await downloadMedia(url, options.download) : undefined;
        try {
          const source = downloaded ? downloaded.file : await checkLocalFile(file!, (options.importFolders ?? importFolders)(store.dir));
          const license = generator || downloaded ? { name: generator ? `Generated with ${generator}. Check that service's terms.` : "Downloaded by an agent; licence not stated", ...(downloaded ? { source_url: downloaded.url } : {}) } : undefined;
          const { asset_id, kind, result } = await importMediaFile(store, source, {
            ...(name ? { name } : {}),
            actor: actor(),
            message: `Import ${name ?? (downloaded ? new URL(downloaded.url).pathname.split("/").pop() : file!.split(/[\\/]/).pop())}${generator ? ` (${generator})` : ""}`,
            kinds: ["image", "video", "audio"],
            ...(license ? { license } : {}),
          });
          if (!result.ok) return patchResponse(result);
          const asset = result.project.assets[asset_id]!;
          return json({
            ok: true,
            revision: result.revision,
            asset_id,
            kind,
            ...(asset.duration ? { seconds: Math.round((asset.duration / TICKS_PER_SECOND) * 100) / 100 } : {}),
            ...(asset.width ? { width: asset.width, height: asset.height } : {}),
            next: kind === "image" ? "Add an image node that uses this asset_id with project_apply_patch." : "Place it on a video composition with media_add.",
          });
        } finally {
          await downloaded?.cleanup();
        }
      }),
  );

  server.registerTool(
    "fonts_list",
    {
      title: "List fonts",
      description: `Fonts the project has, and the bundled font library you can use in text_style_set or token_set (by name or id; library fonts are added to the project automatically). Categories: ${FONT_CATEGORIES.map((c) => c.id).join(", ")}.`,
      inputSchema: z.object({ category: z.enum(FONT_CATEGORIES.map((c) => c.id) as [string, ...string[]]).optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ category }) =>
      guard(async () => {
        const project = await (await current()).reload();
        return json({
          project_fonts: Object.entries(project.assets)
            .filter(([, a]) => a.kind === "font")
            .map(([asset_id, a]) => ({ asset_id, family: a.family })),
          font_tokens: Object.entries(project.tokens)
            .filter(([, t]) => t.type === "font")
            .map(([name, t]) => ({ name, asset_id: t.type === "font" ? t.asset_id : undefined })),
          library: FONT_LIBRARY.filter((f) => !category || f.category === category).map((f) => ({ id: f.id, name: f.name, category: f.category, scripts: f.scripts, in_project: Boolean(project.assets[libraryAssetId(f)]) })),
        });
      }),
  );

  /** A font given by an agent: a font token, a project font asset, or a library font (added if needed). */
  const resolveFont = async (store: ProjectStore, font: string) => {
    const project = store.project;
    if (project.tokens[font]?.type === "font") return { font: { token: font } as const, added: undefined };
    if (project.assets[font]?.kind === "font") return { font: { asset_id: font } as const, added: undefined };
    const byFamily = Object.entries(project.assets).find(([, a]) => a.kind === "font" && a.family?.toLowerCase() === font.toLowerCase());
    if (byFamily) return { font: { asset_id: byFamily[0] } as const, added: undefined };
    if (!findLibraryFont(font)) throw new Error(`Unknown font "${font}". Call fonts_list for the fonts you can use.`);
    const imported = await importLibraryFont(store, font, { actor: actor(), ...(fontsDir() ? { dir: fontsDir()! } : {}) });
    if (imported.result && !imported.result.ok) throw new Error(imported.result.issues[0]?.message ?? "Could not add the font");
    return { font: { asset_id: imported.asset_id } as const, added: imported.existing ? undefined : imported.font.name };
  };

  server.registerTool(
    "text_style_set",
    {
      title: "Change text colour, font and size",
      description:
        "Change how text layers look, many at once: pick them with node_ids, composition_ids (every text layer in those compositions) or all: true (every text layer in the project). Set color (#rrggbb or a colour token name such as brand.primary), font (a library font name like \"Bebas Neue\" or \"Montserrat ExtraBold\", a font token, or a project font asset_id), size in px or size_scale (1.2 = 20% bigger), align, text_case (upper, lower, none), letter_spacing, line_height, or a creator style. Locked layers are left alone. One undo step.",
      inputSchema: z.object({
        node_ids: z.array(Id).max(200).optional(),
        composition_ids: z.array(Id).max(50).optional(),
        all: z.boolean().optional(),
        color: z.string().min(1).max(100).optional(),
        font: z.string().min(1).max(100).optional(),
        size: z.number().positive().max(2000).optional(),
        size_scale: z.number().positive().max(10).optional(),
        align: z.enum(["left", "center", "right"]).optional(),
        text_case: z.enum(["upper", "lower", "none"]).optional(),
        letter_spacing: z.number().min(-200).max(500).optional(),
        line_height: z.number().positive().max(10).optional(),
        style: z.enum(STYLES.map((x) => x.id) as [StyleId, ...StyleId[]]).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        if (!input.node_ids?.length && !input.composition_ids?.length && !input.all) return json({ ok: false, error: "Say which text: node_ids, composition_ids or all: true" }, true);
        const store = await current();
        await store.reload();
        const { nodes, problems } = textTargets(store.project, input);
        if (!nodes.length) return json({ ok: false, error: problems[0] ?? "No unlocked text layers found", problems }, true);
        let color: string | { token: string } | undefined;
        if (input.color !== undefined) {
          if (/^#[0-9a-f]{3,8}$/i.test(input.color)) color = HexColor.parse(input.color.length === 4 ? `#${[...input.color.slice(1)].map((c) => c + c).join("")}` : input.color.toLowerCase());
          else if (store.project.tokens[input.color]?.type === "color") color = { token: input.color };
          else return json({ ok: false, error: `"${input.color}" is not a #rrggbb colour or a colour token. Colour tokens: ${Object.keys(store.project.tokens).filter((t) => store.project.tokens[t]!.type === "color").join(", ")}` }, true);
        }
        const font = input.font ? await resolveFont(store, input.font) : undefined;
        const result = await store.update(
          (p) => {
            const fresh = textTargets(p, input).nodes;
            const { color: _c, font: _f, node_ids: _n, composition_ids: _ci, all: _a, ...rest } = input;
            return textStyleOps(p, fresh, { ...rest, ...(color !== undefined ? { color } : {}), ...(font ? { font: font.font.token ? { token: font.font.token } : { asset_id: font.font.asset_id! } } : {}) });
          },
          { actor: actor(), message: `Text style (${nodes.length} layer${nodes.length === 1 ? "" : "s"})` },
        );
        if (!result.ok) return patchResponse(result);
        return json({ ok: true, revision: result.revision, changed: nodes.map((n) => n.node_id), ...(font?.added ? { font_added: font.added } : {}), ...(problems.length ? { skipped: problems } : {}), inverse_patch: result.inverse });
      }),
  );

  const slot = (list: { id: string }[]) => z.enum(["none", ...list.map((p) => p.id)] as [string, ...string[]]).optional();
  server.registerTool(
    "motion_set",
    {
      title: "Set In, Out and Loop animations",
      description: `CapCut-style animation for layers in a video composition: in (${IN_PRESETS.map((p) => p.id).join(", ")}), out (${OUT_PRESETS.map((p) => p.id).join(", ")}) and loop (${LOOP_PRESETS.map((p) => p.id).join(", ")}), each with seconds. "none" removes that slot; slots you leave out stay as they are. Typewriter and delete-letters work on text; other layers fade instead.`,
      inputSchema: z.object({
        node_ids: z.array(Id).min(1).max(100),
        in: slot(IN_PRESETS),
        in_seconds: z.number().min(0.1).max(10).optional(),
        out: slot(OUT_PRESETS),
        out_seconds: z.number().min(0.1).max(10).optional(),
        loop: slot(LOOP_PRESETS),
        loop_seconds: z.number().min(0.2).max(10).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const change: Parameters<typeof setMotion>[2] = {};
        if (input.in) change.in = input.in === "none" ? null : { preset: input.in, seconds: input.in_seconds ?? 0.5 };
        if (input.out) change.out = input.out === "none" ? null : { preset: input.out, seconds: input.out_seconds ?? 0.5 };
        if (input.loop) change.loop = input.loop === "none" ? null : { preset: input.loop, seconds: input.loop_seconds ?? 1 };
        if (!Object.keys(change).length) return json({ ok: false, error: "Give in, out or loop" }, true);
        const result = await store.update(
          (p) =>
            input.node_ids.flatMap((id) => {
              const loc = findNode(p, id);
              if (!loc) throw new Error(`Unknown node "${id}"`);
              if (loc.node.type === "audio") throw new Error(`"${id}" is audio; use fade_in and fade_out instead`);
              if (loc.composition.kind !== "video") throw new Error(`"${id}" is in a still image; animations need a video composition (composition_animate makes one)`);
              return setMotion(loc.composition, loc.node, change);
            }),
          { actor: actor(), message: "Animation" },
        );
        return result.ok ? json({ ok: true, revision: result.revision, inverse_patch: result.inverse }) : patchResponse(result);
      }),
  );

  const ADJUST_KEYS = ["brightness", "exposure", "contrast", "saturation", "temperature", "tint", "fade", "vignette"] as const;

  server.registerTool(
    "filter_apply",
    {
      title: "Apply a filter (colour grade)",
      description: `Give picture and video layers, or a whole composition (leave out node_ids), a film look: ${LOOKS.map((l) => `${l.id} (${l.description})`).join(" ")} "none" removes it. strength 0 to 100.`,
      inputSchema: z.object({
        composition_id: Id,
        node_ids: z.array(Id).max(100).optional(),
        look: z.enum(["none", ...LOOKS.map((l) => l.id)] as [string, ...string[]]),
        strength: z.number().min(0).max(100).optional(),
      }),
    },
    ({ composition_id, node_ids, look, strength }) =>
      guard(async () => {
        const store = await current();
        const result = await store.update((p) => applyLook(p, { composition_id, ...(node_ids ? { node_ids } : {}) }, look === "none" ? undefined : look, strength ?? 100), { actor: actor(), message: `Filter ${look}` });
        return result.ok ? json({ ok: true, revision: result.revision, inverse_patch: result.inverse }) : patchResponse(result);
      }),
  );

  server.registerTool(
    "adjust_set",
    {
      title: "Adjust colour by hand",
      description: "Set colour adjustments (each -100 to 100, 0 = unchanged; fade and vignette 0 to 100) on picture or video layers, or on a whole composition (leave out node_ids). Values you leave out stay as they are; pass reset: true to clear first.",
      inputSchema: z.object({
        composition_id: Id,
        node_ids: z.array(Id).max(100).optional(),
        reset: z.boolean().optional(),
        ...Object.fromEntries(ADJUST_KEYS.map((k) => [k, z.number().min(k === "fade" || k === "vignette" ? 0 : -100).max(100).optional()])),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const values = Object.fromEntries(ADJUST_KEYS.filter((k) => (input as Record<string, unknown>)[k] !== undefined).map((k) => [k, Math.round((input as unknown as Record<string, number>)[k]!)]));
        const result = await store.update(
          (p) => {
            const comp = findComposition(p, input.composition_id);
            if (!comp) throw new Error(`Unknown composition "${input.composition_id}"`);
            if (!input.node_ids?.length) return [{ op: "update_composition", composition_id: comp.composition_id, set: { grade: { ...(input.reset ? {} : (comp.grade ?? {})), ...values } } }];
            return input.node_ids.map((id) => {
              const n = findNode(p, id)?.node;
              if (!n || (n.type !== "image" && n.type !== "video")) throw new Error(`"${id}" is not a picture or video layer`);
              return { op: "update_node" as const, node_id: id, set: { adjust: { ...(input.reset ? {} : (n.adjust ?? {})), ...values } } };
            });
          },
          { actor: actor(), message: "Adjust colour" },
        );
        return result.ok ? json({ ok: true, revision: result.revision, inverse_patch: result.inverse }) : patchResponse(result);
      }),
  );

  server.registerTool(
    "sfx_add",
    {
      title: "Add a sound effect",
      description: `Place a bundled sound effect (free to use) on a video composition: ${OFFERED_SFX.map((x) => `${x.id} (${x.label}, ${x.seconds}s)`).join(", ")}. A whoosh sounds best starting about 0.2 s before a cut.`,
      inputSchema: z.object({ composition_id: Id, sound: z.enum(OFFERED_SFX.map((x) => x.id) as [string, ...string[]]), start_seconds: z.number().min(0).max(3600), volume: z.number().min(0).max(2).optional() }),
    },
    ({ composition_id, sound, start_seconds, volume }) =>
      guard(async () => {
        // The person's "never use" categories (whoosh by default in the desktop app) are refused here too.
        const category = SFX_LIBRARY.find((x) => x.id === sound)?.category;
        const avoided = avoidedSoundCategories(process.env.LAYERSTAGE_AVOID_SOUNDS);
        if ((avoided as string[]).includes("whoosh") && category === "transition" && /whoosh|swoosh/.test(sound)) {
          return json({ ok: false, error: `The person never wants whoosh sounds, so "${sound}" is not used. Pick impact, pop, click, glitch or riser, a sound from the person's library, or earshot_make.` }, true);
        }
        const store = await current();
        await store.reload();
        const added = await importLibrarySound(store, sound, { actor: actor() });
        if (added.result && !added.result.ok) return patchResponse(added.result);
        let nodeId = "";
        const result = await store.update(
          (p) => {
            const comp = findComposition(p, composition_id);
            if (!comp || comp.kind !== "video") throw new Error(`"${composition_id}" is not a video composition`);
            const tpf = ticksPerFrame(comp.fps);
            const built = addAudio(p, comp, added.asset_id, Math.round(secondsToTicks(start_seconds) / tpf) * tpf, "sfx");
            nodeId = built.id;
            const op = stamp(built.ops, "sfx_add")[0]!;
            if (op.op === "add_node" && op.node.type === "audio") {
              op.node.fade_in = 0;
              op.node.fade_out = 0;
              if (volume !== undefined) op.node.volume = volume;
            }
            return built.ops;
          },
          { actor: actor(), message: `Sound ${sound}` },
        );
        return result.ok ? json({ ok: true, revision: result.revision, node_id: nodeId, inverse_patch: result.inverse }) : patchResponse(result);
      }),
  );

  server.registerTool(
    "cinematic_edit",
    {
      title: "Cut clips to a song, cinematic",
      description:
        "Makes a new video composition that cuts the project's video clips (and pictures) on the beat of a song, with slow push-ins and punch-ins on big hits, a film colour grade, letterbox bars, a fade from and to black, and sound effects (whoosh into cuts, riser and impact on the first drop). Everything is editable afterwards. music_asset_id defaults to the longest audio file; clip_asset_ids defaults to every video (else every picture).",
      inputSchema: z.object({
        music_asset_id: Id.optional(),
        clip_asset_ids: z.array(Id).max(100).optional(),
        seconds: z.number().min(3).max(300).optional(),
        look: z.enum(["none", ...LOOKS.map((l) => l.id)] as [string, ...string[]]).optional(),
        letterbox: z.boolean().optional(),
        sfx: z.boolean().optional(),
        pace: z.enum(["fast", "medium", "calm"]).optional(),
        format: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
        name: z.string().min(1).max(80).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const audio = Object.entries(project.assets).filter(([, a]) => a.kind === "audio").sort((a, b) => (b[1].duration ?? 0) - (a[1].duration ?? 0));
        const musicId = input.music_asset_id ?? audio[0]?.[0];
        const music = musicId ? project.assets[musicId] : undefined;
        if (!musicId || !music || music.kind !== "audio") return json({ ok: false, error: "Import a song first (an audio file), or give music_asset_id." }, true);
        const videos = Object.entries(project.assets).filter(([, a]) => a.kind === "video");
        const pictures = Object.entries(project.assets).filter(([, a]) => a.kind === "image");
        const chosen = input.clip_asset_ids ?? (videos.length ? videos : pictures).map(([id]) => id);
        const clips = chosen.map((id) => {
          const a = project.assets[id];
          if (!a || (a.kind !== "video" && a.kind !== "image")) throw new Error(`"${id}" is not a video or picture asset`);
          return { asset_id: id, kind: a.kind as "video" | "image", ...(a.duration ? { duration: a.duration / TICKS_PER_SECOND } : {}) };
        });
        const samples = await decodeAudioMono(await resolveInside(store.dir, music.path));
        const beats = detectBeats(samples, 22050);
        const sfx: { whoosh?: string; impact?: string; riser?: string } = {};
        if (input.sfx !== false) {
          for (const [slot, id] of [["whoosh", "whoosh"], ["impact", "impact"], ["riser", "riser"]] as const) {
            const r = await importLibrarySound(store, id, { actor: actor() });
            if (r.result && !r.result.ok) return patchResponse(r.result);
            sfx[slot] = r.asset_id;
          }
        }
        const preset = FORMAT_PRESETS[{ "9:16": 0, "4:5": 1, "1:1": 2, "16:9": 3 }[input.format ?? "9:16"]]!;
        let plan: ReturnType<typeof planAutoCut> | undefined;
        const result = await store.update(
          (p) => {
            plan = planAutoCut(p, {
              music_asset_id: musicId,
              music_duration: (music.duration ?? 0) / TICKS_PER_SECOND,
              beats,
              clips,
              sfx,
              stage: { width: preset.width, height: preset.height },
              ...(input.seconds ? { seconds: input.seconds } : {}),
              ...(input.look ? { look: input.look } : {}),
              ...(input.letterbox !== undefined ? { letterbox: input.letterbox } : {}),
              ...(input.pace ? { pace: input.pace } : {}),
              ...(input.name ? { name: input.name } : {}),
            });
            return stamp(plan.ops, "cinematic_edit");
          },
          { actor: actor(), message: "Cinematic edit" },
        );
        if (!result.ok) return patchResponse(result);
        return json({ ok: true, revision: result.revision, composition_id: plan!.composition_id, bpm: beats.bpm, shots: plan!.shots, seconds: plan!.seconds, next: "Check a few frames with render_preview. Every shot, sound and bar is its own layer." });
      }),
  );

  // Models often send numbers as strings and opacity as a percent; accept both.
  const num = (min: number, max: number) => z.coerce.number().min(min).max(max);
  const pctBox = z.tuple([num(-50, 150), num(-50, 150), num(0.1, 200), num(0.1, 200)]);
  const opacity = z.coerce.number().min(0).max(100).transform((v) => (v > 1 ? v / 100 : v));
  const inPreset = z.enum(["none", ...IN_PRESETS.map((p) => p.id)] as [string, ...string[]]);
  const outPreset = z.enum(["none", ...OUT_PRESETS.map((p) => p.id)] as [string, ...string[]]);
  const loopPreset = z.enum(["none", ...LOOP_PRESETS.map((p) => p.id)] as [string, ...string[]]);
  const sound = z.enum(OFFERED_SFX.map((x) => x.id) as [string, ...string[]]);
  const DirectedLayerSchema = z.object({
    type: z.enum(["text", "shape", "image", "video"]),
    text: z.string().max(600).optional(),
    role: z.enum(TEXT_ROLES).optional().describe("Text role; sets default size, box, font and motion. title, kicker (small caps line above a title), subtitle, body, stat (a big number), caption, cta, label (corner tag), quote"),
    shape: z.enum(SHAPES).optional().describe("panel (card behind text), bar (short accent bar), line (hairline rule), circle, frame (outline), block (big colour block), glow (soft pool of brand light behind a title; makes dark frames look lit)"),
    asset_id: Id.optional(),
    box: pctBox.optional().describe("[x, y, width, height] in PERCENT of the frame, from the top-left. Leave out for the role's default"),
    font: z.string().max(100).optional().describe("Library font name (fonts_list), font token or font asset id"),
    size: z.number().positive().max(1200).optional().describe("Text size in frame pixels (a 1080-wide frame: titles 100-160, body 40-56). Shrunk to fit the box"),
    color: z.string().max(100).optional().describe("#rrggbb or a colour token"),
    opacity: opacity.optional(),
    align: z.enum(["left", "center", "right"]).optional(),
    style: z.enum(STYLES.map((x) => x.id) as [StyleId, ...StyleId[]]).optional(),
    text_case: z.enum(["upper", "lower"]).optional(),
    letter_spacing: z.number().min(-50).max(100).optional(),
    radius: z.number().min(0).max(2000).optional(),
    enter: inPreset.optional(),
    enter_seconds: z.number().min(0.1).max(5).optional(),
    at: z.number().min(0).max(20).optional().describe("Seconds after the scene starts that the layer appears. Default: staggered in the order you list layers"),
    exit: outPreset.optional(),
    exit_seconds: z.number().min(0.1).max(5).optional(),
    loop: loopPreset.optional().describe("Motion while on screen: pulse, float, breathe, shake, wiggle, blink, rotate, or camera moves push-in, pull-out, drift"),
    loop_seconds: z.number().min(0.2).max(60).optional(),
    until: z.union([z.enum(["scene", "end"]), z.number().int().min(0).max(23)]).optional().describe("scene (default), end, or a number of following scenes to stay over"),
  });
  server.registerTool(
    "video_build",
    {
      title: "Build a directed video (shot list)",
      description:
        "Make a professional, fully editable video from a shot list you design: scenes, each with a background (colour, or footage/picture with a camera move), layers (text with a role, shapes, pictures, clips) placed in percent boxes, CapCut In/Out/Loop motion per layer, a transition into each scene (cut, fade, flash, dip, whip, zoom, slide-up) and sound cues. LayerStage handles frame timing, keyframes, staggered starts, fitting text to boxes, layer order, transition overlays, music, fades to black and a colour grade. Every element is a real layer the person can edit on the timeline. Prefer this over storyboard_create when you want direction and variety. Check the result with preview_sheet.",
      inputSchema: z.object({
        name: z.string().min(1).max(80).optional(),
        format: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
        scenes: z
          .array(
            z.object({
              seconds: z.number().min(0.5).max(20),
              background: z.string().max(100).optional(),
              media: z.object({ asset_id: Id, move: z.enum(["push-in", "pull-out", "drift", "none"]).optional(), source_start: z.number().min(0).max(3600).optional(), dim: z.number().min(0).max(90).optional().describe("Darken the footage by this percent so text reads") }).optional(),
              transition: z.enum(TRANSITIONS).optional().describe("How this scene arrives. Default fade; the first scene ignores it"),
              layers: z.array(DirectedLayerSchema).max(30),
              sfx: z.array(z.object({ sound, at: z.number().min(0).max(20).optional(), volume: z.number().min(0).max(2).optional() })).max(10).optional(),
            }),
          )
          .min(1)
          .max(24),
        music: z.union([Id, z.literal(false)]).optional(),
        music_volume: z.number().min(0).max(2).optional(),
        look: z.enum(["none", ...LOOKS.map((l) => l.id)] as [string, ...string[]]).optional(),
        letterbox: z.boolean().optional(),
        fade: z.boolean().optional(),
        auto_sfx: z.boolean().optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        await store.reload();
        const fonts: Record<string, FontRef> = {};
        const notes: string[] = [];
        for (const name of directedFonts(input as DirectedVideoInput)) {
          try {
            fonts[name] = (await resolveFont(store, name)).font;
          } catch (error) {
            notes.push(error instanceof Error ? error.message : String(error));
          }
        }
        // A project without any font gets a clean library font, so text can render.
        await store.reload();
        if (!Object.values(store.project.assets).some((a) => a.kind === "font") && !Object.keys(fonts).length) fonts["Montserrat ExtraBold"] = (await resolveFont(store, "Montserrat ExtraBold")).font;
        // A dry run finds which sounds the video uses, so only those are added to the project.
        const wanted = buildDirectedVideo(store.project, input as DirectedVideoInput, { fonts, sounds: {} }).sounds_wanted;
        const sounds: Record<string, string> = {};
        for (const id of wanted) {
          const r = await importLibrarySound(store, id, { actor: actor() });
          if (r.result && !r.result.ok) return patchResponse(r.result);
          sounds[id] = r.asset_id;
        }
        // Text is fitted to its box with the real fonts.
        const renderer = new LocalRenderer(store.dir);
        let built: ReturnType<typeof buildDirectedVideo> | undefined;
        let result: PatchResult;
        try {
          await renderer.prepare(await store.reload());
          result = await store.update(
            (p) => {
              built = buildDirectedVideo(p, input as DirectedVideoInput, { fonts, sounds, measure: (line, font, size, spacing) => renderer.measureLine(p, font, line, size, spacing) });
              return stamp(built.ops, "video_build");
            },
            { actor: actor(), message: `Directed video "${input.name ?? "video"}"` },
          );
        } finally {
          renderer.dispose();
        }
        if (!result.ok) return patchResponse(result);
        const b = built!;
        return json({
          ok: true,
          revision: result.revision,
          composition_id: b.composition_id,
          seconds: b.seconds,
          scenes: b.scenes,
          notes: [...notes, ...b.notes],
          inverse_patch: result.inverse,
          next: `Call preview_sheet with composition_id "${b.composition_id}" to check every scene, fix what it reports with project_apply_patch, text_style_set or motion_set, then tell the person what you made.`,
        });
      }),
  );

  // ---------------------------------------------------------------- AI Director
  const directorOptions = () => ({ actor: actor(), tool: "director", ...(fontsDir() ? { fontsDir: fontsDir()! } : {}) });
  const directorSummary = async (store: ProjectStore) => {
    const creative = new CreativeStore(store.dir);
    const job = await creative.latestJob();
    const plan = await creative.read("plan").catch(() => undefined);
    const qa = await creative.read("qa").catch(() => undefined);
    return {
      job: job ? { job_id: job.job_id, status: job.status, composition_id: job.composition_id ?? null, revisions: job.revisions, steps: job.steps.map((s) => ({ name: s.name, status: s.status, detail: s.detail ?? "" })), error: job.error ?? null, warnings: job.warnings } : null,
      plan: plan
        ? {
            approved: plan.approved,
            structure: plan.structure,
            hooks: plan.hooks.map((h) => ({ hook_id: h.hook_id, kind: h.kind, text: h.text, total: h.scores.total, chosen: h.chosen })),
            storyboard: plan.storyboard.map((s) => ({ index: s.index, beat: s.beat, seconds: Math.round((s.duration / TICKS_PER_SECOND) * 100) / 100, shot: s.shot_id ?? null, text: s.text ?? null, transition: s.transition, reason: s.reason })),
            notes: plan.notes,
          }
        : null,
      qa: qa ? { revision: qa.revision, passes: qa.passes, findings: qa.findings.map((f) => ({ severity: f.severity, check: f.check, message: f.message, intentional: f.intentional, node_ids: f.node_ids ?? [] })), export: qa.export ?? null } : null,
    };
  };
  const CopySchema = z.object({ hook: z.string().max(200).optional(), lines: z.array(z.string().min(1).max(300)).max(40).optional(), payoff: z.string().max(200).optional(), cta: z.string().max(120).optional() });

  server.registerTool(
    "director_status",
    {
      title: "AI Director: job, plan and QA",
      description: "For a project made with Create with AI (or director_create): the latest job's real steps and status, the hook proposals with their scores, the storyboard with the reason for each shot, and the quality-check findings.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () => guard(async () => json({ ok: true, ...(await directorSummary(await current())) })),
  );

  server.registerTool(
    "director_create",
    {
      title: "AI Director: analyse footage, plan and build a video",
      description:
        "Runs the AI Director on this project: imports the given files (full paths in Downloads, Desktop, Videos, Music, temp or the project), measures every clip (shots, sharpness, exposure, motion, cuts) and the music (beats), plans a hook → context → development → payoff → CTA story with scored shots and a beam search, builds it as editable layers (clips trimmed to the chosen moments, titles with motion, transitions, motivated sound cues, music, grade), then runs a rendered quality check with up to 3 targeted fix passes. Write the on-screen copy yourself in copy (hook, lines, payoff, cta): the built-in planner only reuses the person's own words. Formats: " + FORMAT_SPECS.filter((f) => f.id !== "blank_manual").map((f) => `${f.id} (${f.name})`).join(", ") + ".",
      inputSchema: z.object({
        format: z.enum(CREATIVE_FORMATS.filter((f) => f !== "blank_manual") as [string, ...string[]]),
        topic: z.string().max(200).optional(),
        prompt: z.string().max(20000).optional(),
        name: z.string().max(200).optional(),
        aspect: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
        duration_seconds: z.number().int().min(1).max(3600).optional(),
        audience: z.string().max(200).optional(),
        goal: z.string().max(300).optional(),
        mood: z.string().max(60).optional(),
        pacing: z.enum(["slow", "medium", "fast"]).optional(),
        footage: z.array(z.object({ path: z.string().min(1).max(1000), tags: z.array(z.string().max(40)).max(20).optional() })).max(200).optional(),
        music_path: z.string().max(1000).optional(),
        reference_path: z.string().max(1000).optional().describe("A reference reel (MP4 or MOV) whose pacing and look to learn; none of its frames or sound are used"),
        copy: CopySchema.optional(),
        export: z.boolean().optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const folders = (options.importFolders ?? importFolders)(store.dir);
        const files: DirectorFile[] = [];
        for (const f of input.footage ?? []) files.push({ path: await checkLocalFile(f.path, folders), role: "footage", ...(f.tags ? { tags: f.tags } : {}) });
        if (input.music_path) files.push({ path: await checkLocalFile(input.music_path, folders), role: "music" });
        if (input.reference_path) files.push({ path: await checkLocalFile(input.reference_path, folders), role: "reference" });
        const latest = await new CreativeStore(store.dir).latestJob();
        if (latest?.status === "running") return json({ ok: false, error: `A director job is already running (${latest.job_id})` }, true);
        const { copy, export: doExport, footage: _f, music_path: _m, reference_path: _r, ...brief } = input;
        const { job } = await queueDirectorJob(store.dir, { ...brief, format: input.format as CreativeFormat, agent: actor() }, files);
        const done = await runDirectorJob(store, job.job_id, { ...directorOptions(), ...(copy ? { copy } : {}), ...(doExport ? { export: true } : {}) });
        return json({ ok: done.status === "succeeded", ...(await directorSummary(store)), next: done.status === "succeeded" ? "Check director_status qa findings and preview_sheet, then refine single layers with text_style_set, motion_set or project_apply_patch, or call director_replan with better copy." : "See job.error." }, done.status !== "succeeded");
      }),
  );

  server.registerTool(
    "director_replan",
    {
      title: "AI Director: re-plan and rebuild",
      description: "Re-plans the video from the saved analysis and rebuilds it: with your own copy (hook, lines, payoff, cta), another hook from director_status (hook_id), or new score weights. The composition is replaced in place (same ids for unchanged shots) unless the person edited it by hand since the last build, in which case a new version is added and their edits are kept.",
      inputSchema: z.object({
        copy: CopySchema.optional(),
        hook_id: z.string().regex(/^hook-\d{1,2}$/).optional(),
        weights: z.object({ relevance: z.number().min(0).max(10).optional(), quality: z.number().min(0).max(10).optional(), story: z.number().min(0).max(10).optional(), hook: z.number().min(0).max(10).optional(), continuity: z.number().min(0).max(10).optional(), music: z.number().min(0).max(10).optional(), repetition: z.number().min(0).max(10).optional() }).optional(),
        export: z.boolean().optional(),
      }),
    },
    ({ copy, hook_id, weights, export: doExport }) =>
      guard(async () => {
        const store = await current();
        const job = await queueRebuild(store.dir, JSON.stringify({ copy, hook_id, weights }));
        const done = await runDirectorJob(store, job.job_id, { ...directorOptions(), ...(copy ? { copy } : {}), ...(hook_id ? { hook_id } : {}), ...(weights ? { weights } : {}), ...(doExport ? { export: true } : {}) });
        return json({ ok: done.status === "succeeded", ...(await directorSummary(store)) }, done.status !== "succeeded");
      }),
  );

  server.registerTool(
    "director_review",
    {
      title: "AI Director: quality check",
      description: "Renders a video composition and checks it: black frames (told apart from planned fades), clips that freeze past their file end, text that does not fit, layers off the frame, text in the zones Reels and Shorts cover, reused footage, changed media files; with export_file also exported frame count, audio clipping and silence, and export-versus-renderer parity. fix: true applies targeted fixes (smaller text, moved boxes, trimmed clips) for at most 3 passes. Zero findings is not a verdict on the edit.",
      inputSchema: z.object({ composition_id: Id, fix: z.boolean().optional() }),
    },
    ({ composition_id, fix }) =>
      guard(async () => {
        const store = await current();
        let report = await reviewComposition(store, composition_id);
        const fixed: string[] = [];
        let passes = 0;
        while (fix && passes < 3) {
          const open = report.findings.filter((f) => !f.intentional && f.severity !== "info");
          const { ops, fixed: ids } = fixOps(store.project, composition_id, open);
          if (!ops.length) break;
          const r = await store.update(() => ops, { actor: actor(), message: `QA fix pass ${passes + 1}` });
          if (!r.ok) return patchResponse(r);
          fixed.push(...ids);
          passes++;
          report = await reviewComposition(store, composition_id);
        }
        return json({ ok: true, revision: store.project.revision, passes, fixed: fixed.length, findings: report.findings.map((f) => ({ severity: f.severity, check: f.check, message: f.message, intentional: f.intentional, node_ids: f.node_ids ?? [] })) });
      }),
  );

  // ---------------------------------------------------------- Pro Mode production
  /** A folder inside this project's creative/workspace, the only place packages are read from. */
  const workspaceDir = async (store: ProjectStore, dir: string) => {
    const root = path.resolve(store.dir, "creative", "workspace");
    const p = path.resolve(dir);
    const rel = path.relative(root, p);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`Use a folder made by production_workspace (inside ${root})`);
    return resolveInside(root, rel);
  };

  server.registerTool(
    "production_workspace",
    {
      title: "Pro Mode: start a production workspace",
      description:
        "Creates an empty production folder inside this project (media/, scenes/, renders/, README.md) where you produce a video with the techniques that fit it best: HTML/CSS/JS, SVG, Canvas, WebGL, GSAP or Three.js bundled locally, FFmpeg, Python and so on. Then call production_render_scene to look at HTML scenes and production_import to turn the package into an editable LayerStage timeline. Returns the folder, the package format and the project's media files.",
      inputSchema: z.object({ recipe: z.enum(Object.keys(sceneRecipes) as [RecipeId, ...RecipeId[]]).optional(), scene_id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional() }),
    },
    ({ recipe, scene_id }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const pro = await activeJob();
        const dir = await productionWorkspace(store.dir, pro?.job.job_id);
        if (recipe && scene_id) {
          const root = await resolveInside(dir, "scenes/" + scene_id);
          await mkdir(root, {recursive:true});
          const entry = await resolveInside(root, "index.html");
          await writeFile(entry, recipeSource(recipe, pro?.job.target.width ?? 1920, pro?.job.target.height ?? 1080), {flag:"wx"});
        }
        const media = await Promise.all(Object.entries(project.assets).filter(([, a]) => a.kind !== "font").map(async ([id, a]) => ({ asset_id: id, kind: a.kind, file: await resolveInside(store.dir, a.path), ...(a.duration ? { seconds: Math.round((a.duration / TICKS_PER_SECOND) * 100) / 100 } : {}), ...(a.width ? { size: `${a.width}x${a.height}` } : {}), ...(a.license ? { license: a.license } : {}) })));
        const caps = await detectCapabilities(store);
        const have = new Set(caps.have as Capability[]);
        const category = pro?.job.target.category;
        const techniques = techniqueStatus(have, category).map((x) => ({ id: x.id, name: x.name, summary: x.summary, how: x.how, available: x.available, ...(x.missing.length ? { missing: x.missing } : {}) }));
        return json({
          ok: true,
          workspace: dir,
          ...(pro
            ? {
                job: { job_id: pro.job.job_id, brief: pro.job.brief, offered_assets: pro.job.assets },
                target: pro.job.target,
                target_rules: `manifest.stage must be exactly {width:${pro.job.target.width}, height:${pro.job.target.height}, fps:${pro.job.target.fps}} and manifest.duration ${pro.job.target.duration_seconds}. production_import puts the timeline into composition "${pro.job.target.composition_id}" and refuses a package that does not match. Do not change the aspect ratio or length because an older composition or message mentions another format.`,
                strategy: strategyBrief(pro.job.target),
              }
            : { target: null, note: "No Pro job is running: the package becomes a new composition." }),
          capabilities: caps,
          techniques,
          scene_recipes: (Object.keys(sceneRecipes) as RecipeId[]).map(recipeDetails),
          readme: PRODUCTION_README,
          manifest_format: PRODUCTION_SPEC_SUMMARY,
          project_media: media,
          renderer_available: Boolean(sceneRendererCommand()),
          how_to_write_files: "Write scene sources with production_write_file (path relative to the workspace, e.g. scenes/<id>/index.html). Copy the person's media in with production_add_media. If the person allowed programs, you may also run your own tools in the workspace (FFmpeg, Python, Node) for external scenes.",
        });
      }),
  );

  const SOURCE_EXT = new Set([".html", ".htm", ".css", ".js", ".mjs", ".json", ".svg", ".txt", ".md", ".glsl", ".vert", ".frag", ".png", ".jpg", ".jpeg", ".webp", ".woff2", ".woff", ".ttf", ".otf", ".wav", ".mp3"]);
  const MAX_WORKSPACE_BYTES = 1024 * 1024 * 1024;
  const dirBytes = async (dir: string): Promise<number> => {
    let total = 0;
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(dir, e.name);
      total += e.isDirectory() ? await dirBytes(p) : (await stat(p).catch(() => ({ size: 0 }))).size;
    }
    return total;
  };

  server.registerTool(
    "production_write_file",
    {
      title: "Pro Mode: write a scene source file",
      description:
        "Writes one source file into a production workspace (HTML, CSS, JS, SVG, JSON, shaders, or a small image/font/sound as base64). Use it to author creative scenes (scenes/<id>/index.html plus its scripts and assets). Files stay inside the workspace; nothing is executed by writing. Up to 4 MB per file.",
      inputSchema: z.object({
        workspace: z.string().min(1).max(1000),
        path: z.string().min(1).max(300).regex(/^(?!\/)(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9._\-/]+$/, "relative path inside the workspace"),
        content: z.string().max(6_000_000),
        encoding: z.enum(["utf8", "base64"]).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const ws = await workspaceDir(store, input.workspace);
        const ext = path.extname(input.path).toLowerCase();
        if (!SOURCE_EXT.has(ext)) return json({ ok: false, error: `Files of type "${ext || "(none)"}" cannot be written here. Allowed: ${[...SOURCE_EXT].join(" ")}` }, true);
        const target = path.resolve(ws, input.path);
        if (path.relative(ws, target).startsWith("..")) return json({ ok: false, error: "The path must stay inside the workspace" }, true);
        const bytes = input.encoding === "base64" ? Buffer.from(input.content, "base64") : Buffer.from(input.content, "utf8");
        if (bytes.length > 4 * 1024 * 1024) return json({ ok: false, error: "At most 4 MB per file" }, true);
        if ((await dirBytes(ws)) + bytes.length > MAX_WORKSPACE_BYTES) return json({ ok: false, error: "The workspace is over 1 GB" }, true);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes);
        return json({ ok: true, path: input.path.replace(/\\/g, "/"), bytes: bytes.length });
      }),
  );

  server.registerTool(
    "production_add_media",
    {
      title: "Pro Mode: copy media into the workspace",
      description: "Copies an authorized project asset or local file into media/. Pass scene_id to place a real image, audio or video under scenes/<scene_id>/assets/ for sandboxed HTML scenes. Use scene_path in the scene and path in the manifest. Returns provenance. Reference-only assets cannot be copied.",
      inputSchema: z.object({
        workspace: z.string().min(1).max(1000),
        asset_id: z.string().max(64).optional(),
        file: z.string().max(1000).optional(),
        name: z.string().regex(/^[A-Za-z0-9._-]{1,80}$/).optional(),
        scene_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const ws = await workspaceDir(store, input.workspace);
        let from: string;
        let provenance: Record<string, string> = {};
        if (input.asset_id) {
          const a = project.assets[input.asset_id];
          if (!a || a.kind === "font") return json({ ok: false, error: `No media asset "${input.asset_id}"` }, true);
          const pro = await activeJob();
          if (pro?.job.brief.reference_assets?.includes(input.asset_id)) return json({ ok: false, error: `"${input.asset_id}" is a reference: analyse it with reference_analyze, do not place it in the video.` }, true);
          from = await resolveInside(store.dir, a.path);
          provenance = { usage: "user-supplied", origin: `project asset ${input.asset_id}`, ...(a.license?.name ? { license: a.license.name } : {}) };
        } else if (input.file) {
          from = await checkLocalFile(input.file, (options.importFolders ?? importFolders)(store.dir));
          provenance = { usage: "user-supplied", origin: path.basename(input.file) };
        } else return json({ ok: false, error: "Give asset_id or file" }, true);
        const name = input.name ?? path.basename(from);
        if (name === "." || name === "..") return json({ ok: false, error: "Choose a media filename." }, true);
        const directory = input.scene_id ? `scenes/${input.scene_id}/assets` : "media";
        const rel = `${directory}/${name}`;
        if (input.scene_id) {
          const scenes = await resolveInside(ws, "scenes");
          const scene = await resolveInside(scenes, input.scene_id);
          await mkdir(scene, { recursive: true });
          await mkdir(await resolveInside(scene, "assets"), { recursive: true });
        } else await mkdir(await resolveInside(ws, "media"), { recursive: true });
        const target = await resolveInside(ws, rel);
        await copyFile(from, target);
        return json({ ok: true, path: rel, ...(input.scene_id ? { scene_path: `assets/${name}` } : {}), bytes: (await stat(target)).size, provenance });
      }),
  );

  server.registerTool(
    "production_techniques",
    {
      title: "Pro Mode: list creative techniques",
      description: "The creative-technique registry: what each technique looks like, how to build it with LayerStage's production tools (with numbers), which categories it fits and whether this computer and project can make it now (missing prerequisites listed). Record the ids you really use in manifest.techniques.",
      inputSchema: z.object({ category: z.enum(PRO_CATEGORIES).optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ category }) =>
      guard(async () => {
        const store = await current();
        await store.reload();
        const caps = await detectCapabilities(store);
        return json({ ok: true, capabilities: caps.have, techniques: techniqueStatus(new Set(caps.have as Capability[]), category) });
      }),
  );

  server.registerTool(
    "production_render_scene",
    {
      title: "Pro Mode: render an HTML scene and look at it",
      description: "Renders one HTML creative scene of a production workspace in LayerStage's sandboxed renderer (no network, no files outside the scene folder) to renders/<scene>-check.mp4 and returns frames you can see, so you can judge and improve it before importing. Same renderer the person's edits use later. Render each final scene once at its full manifest length with its default parameter values (source_dir scenes/<scene id>): production_import then reuses that render instead of rendering again.",
      inputSchema: z.object({
        workspace: z.string().min(1).max(1000),
        source_dir: z.string().min(1).max(300),
        entry: z.string().min(1).max(300).optional(),
        width: z.number().int().min(16).max(4096),
        height: z.number().int().min(16).max(4096),
        fps: z.number().int().min(1).max(60).optional(),
        seconds: z.number().positive().max(60),
        params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
        frames: z.number().int().min(1).max(6).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const ws = await workspaceDir(store, input.workspace);
        const root = await resolveInside(ws, input.source_dir);
        await resolveInside(root, input.entry ?? "index.html");
        const out = path.join(ws, "renders", `${path.basename(root)}-check.mp4`);
        const r = await renderSceneProcess({ root, entry: input.entry ?? "index.html", params: input.params ?? {}, width: input.width, height: input.height, fps: input.fps ?? 30, duration: input.seconds, out });
        if (!r.ok) return json({ ok: false, error: r.error, blocked_requests: r.blocked }, true);
        // A full-length render is kept, so production_import reuses it for a scene with this source and these values.
        await cacheSceneRender(store.dir, path.basename(root), root, input.params ?? {}, input.width, input.height, input.fps ?? 30, input.seconds, out, input.entry).catch(() => undefined);
        const n = input.frames ?? 4;
        const images: string[] = [];
        for (let i = 0; i < n; i++) images.push((await extractFramePng(out, ((i + 0.5) * input.seconds) / n, 360)).toString("base64"));
        return {
          content: [
            { type: "text" as const, text: JSON.stringify({ ok: true, render: out, frames: r.frames, ms: r.ms, blocked_requests: r.blocked, shown_at_seconds: Array.from({ length: n }, (_, i) => Math.round((((i + 0.5) * input.seconds) / n) * 100) / 100) }) },
            ...images.map((data) => ({ type: "image" as const, data, mimeType: "image/png" })),
          ],
        } as unknown as ToolResult;
      }),
  );

  server.registerTool(
    "production_import",
    {
      title: "Pro Mode: import a production package as an editable timeline",
      description: `Validates the package in a production workspace and builds a new video composition the person can edit: footage scenes become trimmed clips, HTML creative scenes are rendered by LayerStage and stay source-backed (the person changes their declared parameters and only that scene rerenders), external scenes are kept as clips with their source, texts become native text layers and every audio entry its own track. The package with its sources is kept in the project. Format: ${PRODUCTION_SPEC_SUMMARY}`,
      inputSchema: z.object({ workspace: z.string().min(1).max(1000) }),
    },
    ({ workspace }) =>
      guard(async () => {
        const store = await current();
        const ws = await workspaceDir(store, workspace);
        const pro = await activeJob();
        const r = await importProduction(store, ws, { actor: actor(), ...(fontsDir() ? { fontsDir: fontsDir()! } : {}), ...(pro ? { target: pro.job.target } : {}) });
        return json({ ...r, ...(r.ok ? { next: `Call preview_sheet and audio_review with composition_id "${r.composition_id}" and fix what they report. The person edits texts, clips, scene parameters and audio on the timeline.` } : {}) }, !r.ok);
      }),
  );

  server.registerTool(
    "reference_analyze",
    {
      title: "Analyse a reference video",
      description:
        "Measures an authorised local reference video (a project asset or a file the person gave): cut rhythm and shot lengths, colour progression, motion energy and the music's tempo, and returns representative and transition frames so you can judge typography, layouts and effects yourself. Links to Instagram, TikTok, YouTube, Pinterest or search results are not downloaded: the tool says so, and you must tell the person and ask for a local file. Nothing of the reference is placed in the video.",
      inputSchema: z.object({ asset_id: z.string().max(64).optional(), file: z.string().max(1000).optional(), url: z.string().max(1000).optional(), max_frames: z.number().int().min(4).max(14).optional() }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        if (input.url && !input.asset_id && !input.file) return json({ ok: false, analysed: false, ...referenceUrlStatus(input.url) }, true);
        let file: string;
        if (input.asset_id) {
          const a = project.assets[input.asset_id];
          if (!a || a.kind !== "video") return json({ ok: false, error: `No video asset "${input.asset_id}"` }, true);
          file = await resolveInside(store.dir, a.path);
        } else if (input.file) file = await checkLocalFile(input.file, (options.importFolders ?? importFolders)(store.dir));
        else return json({ ok: false, error: "Give asset_id, file or url" }, true);
        const { report, frames } = await analyzeReferenceFile(file, { ...(input.max_frames ? { maxFrames: input.max_frames } : {}) });
        const out = path.join(store.dir, "creative", "references", `${path.basename(file).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 60)}.json`);
        await mkdir(path.dirname(out), { recursive: true });
        await writeFile(out, JSON.stringify(report, null, 2));
        return {
          content: [
            { type: "text" as const, text: JSON.stringify({ ok: true, analysed: true, saved: out, report, frames_shown_at: frames.map((f) => f.at) }) },
            ...frames.map((f) => ({ type: "image" as const, data: f.png.toString("base64"), mimeType: "image/png" })),
          ],
        } as unknown as ToolResult;
      }),
  );

  server.registerTool(
    "audio_review",
    {
      title: "Check a video's sound",
      description: "Mixes a video composition's sound exactly as the export does and measures it: integrated loudness (LUFS), true peak, clipping, abrupt starts and stops, silences the soundtrack plan does not declare, music level under the voice, and sound effects that do not land on a cut or entrance. keep_stems saves one WAV per role (music, voice, sfx, footage). Measured, not listened to: say so when you report it.",
      inputSchema: z.object({ composition_id: z.string().max(64), keep_stems: z.boolean().optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ composition_id, keep_stems }) =>
      guard(async () => {
        const store = await current();
        await store.reload();
        return json({ ok: true, ...(await audioReview(store, composition_id, { ...(keep_stems ? { keepStems: true } : {}) })) });
      }),
  );

  server.registerTool(
    "preview_sheet",
    {
      title: "Check a whole video at once",
      description:
        "Renders several moments of a video composition into one contact sheet image (time under each frame) and reports, in words, what is on screen at each moment and any layout problems measured with the real fonts: text that does not fit its box, layers outside the frame, empty moments. Use it after building or changing a video; it works for models without image input too.",
      inputSchema: z.object({ composition_id: Id, times_seconds: z.array(z.number().min(0).max(3600)).max(12).optional(), count: z.number().int().min(1).max(12).optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ composition_id, times_seconds, count }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const comp = findComposition(project, composition_id);
        if (!comp) return json({ ok: false, error: `Unknown composition "${composition_id}"` }, true);
        const total = comp.kind === "video" ? comp.duration / TICKS_PER_SECOND : 0;
        const n = Math.min(12, count ?? 8);
        const times = comp.kind === "image" ? [0] : (times_seconds?.length ? times_seconds : Array.from({ length: n }, (_, i) => ((i + 0.5) * total) / n)).map((t) => Math.min(Math.max(0, total - 1 / 30), Math.round(t * 100) / 100));
        const renderer = new LocalRenderer(store.dir);
        const cols = times.length <= 4 ? times.length : times.length <= 8 ? 4 : 4;
        const rows = Math.ceil(times.length / cols);
        const tileW = comp.stage.width >= comp.stage.height ? 320 : 200;
        const tileH = Math.round((tileW * comp.stage.height) / comp.stage.width);
        const labelH = 22;
        const sheet = new Canvas(cols * tileW + (cols + 1) * 6, rows * (tileH + labelH) + (rows + 1) * 6);
        const g = sheet.getContext("2d");
        g.fillStyle = "#16161c";
        g.fillRect(0, 0, sheet.width, sheet.height);
        const report: { time_seconds: number; on_screen: string[]; issues: string[] }[] = [];
        try {
          await renderer.prepare(project);
          for (let i = 0; i < times.length; i++) {
            const t = times[i]!;
            const tick = secondsToTicks(t);
            const frame = await renderer.renderFrame(project, composition_id, tick);
            const x = 6 + (i % cols) * (tileW + 6);
            const y = 6 + Math.floor(i / cols) * (tileH + labelH + 6);
            g.drawImage(frame, x, y, tileW, tileH);
            g.fillStyle = "#e8e8f0";
            g.font = `13px "${renderer.labelFont(project) ?? "sans-serif"}"`;
            g.fillText(`${t.toFixed(2)}s`, x + 4, y + tileH + 16);
            const r = renderer.layoutReport(project, composition_id, tick);
            const onScreen = r.visible.map((v) => `${v.type}${v.text ? ` "${v.text}"` : ""} [${v.node_id}] at ${v.box.join(",")}${v.opacity < 0.95 ? ` (opacity ${v.opacity})` : ""}`);
            const issues = [...r.issues];
            if (!r.visible.some((v) => v.type !== "rect")) issues.push("Nothing but backgrounds is visible at this moment.");
            report.push({ time_seconds: t, on_screen: onScreen.slice(0, 20), issues });
          }
        } finally {
          renderer.dispose();
        }
        const png = await sheet.encode("png");
        const problems = report.flatMap((r) => r.issues.map((i) => `${r.time_seconds}s: ${i}`));
        return {
          content: [
            { type: "text" as const, text: JSON.stringify({ composition_id, stage: `${comp.stage.width}x${comp.stage.height}`, seconds: total, problems: [...new Set(problems)], moments: report }, null, 2) },
            { type: "image" as const, data: png.toString("base64"), mimeType: "image/png" },
          ],
        } as unknown as ToolResult;
      }),
  );

  server.registerTool(
    "composition_animate",
    {
      title: "Animate every layer",
      description:
        "On a still (image) composition: make a new video composition from it in which the layers enter one after another (backdrop first, then text and pictures), using the same shared copy and brand tokens. On a video composition: give every layer without an animation an entrance. preset \"auto\" (default) picks by layer type; or pass one motion preset for all.",
      inputSchema: z.object({
        composition_id: Id,
        seconds: z.number().min(3).max(30).optional(),
        stagger_seconds: z.number().min(0).max(1).optional(),
        preset: z.enum(["auto", ...MOTION_PRESETS.map((m) => m.id)] as [string, ...string[]]).optional(),
        name: z.string().min(1).max(80).optional(),
      }),
    },
    ({ composition_id, seconds, stagger_seconds, preset, name }) =>
      guard(async () => {
        const store = await current();
        let created = false;
        let id = composition_id;
        const result = await store.update(
          (p) => {
            const r = animateComposition(p, composition_id, { ...(seconds ? { seconds } : {}), ...(stagger_seconds !== undefined ? { stagger: stagger_seconds } : {}), ...(preset ? { preset: preset as MotionPreset | "auto" } : {}), ...(name ? { name } : {}) });
            created = r.created;
            id = r.composition_id;
            if (!r.ops.length) throw new Error("Every layer is already animated. Use motion_apply to change one.");
            return stamp(r.ops, "composition_animate");
          },
          { actor: actor(), message: `Animate ${composition_id}` },
        );
        if (!result.ok) return patchResponse(result);
        return json({ ok: true, revision: result.revision, composition_id: id, created, inverse_patch: result.inverse, next: "Call render_preview at a few times to check the motion." });
      }),
  );

  server.registerTool(
    "media_frames",
    {
      title: "Look at an image or video asset",
      description: "Returns an image asset, or up to 8 evenly spaced frames of a video asset, as pictures you can see. Use it to study a reference the person imported, then rebuild it as editable layers.",
      inputSchema: z.object({ asset_id: Id, count: z.number().int().min(1).max(8).optional(), max_width: z.number().int().min(160).max(1024).optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ asset_id, count, max_width }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const asset = project.assets[asset_id];
        if (!asset || (asset.kind !== "image" && asset.kind !== "video")) return json({ ok: false, error: `"${asset_id}" is not an image or video asset` }, true);
        const file = await resolveInside(store.dir, asset.path);
        const width = max_width ?? 640;
        const images: { data: string; at?: number }[] = [];
        if (asset.kind === "image") {
          const img = await loadImage(file);
          const k = Math.min(1, width / img.width);
          const c = new Canvas(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          images.push({ data: (await c.encode("png")).toString("base64") });
        } else {
          const seconds = (asset.duration ?? 0) / TICKS_PER_SECOND;
          const n = Math.min(count ?? 4, Math.max(1, Math.floor(seconds * 2)));
          for (let i = 0; i < n; i++) {
            const at = n === 1 ? Math.min(0.5, seconds / 2) : (seconds * (i + 0.5)) / n;
            images.push({ data: (await extractFramePng(file, at, width)).toString("base64"), at: Math.round(at * 10) / 10 });
          }
        }
        return {
          content: [
            { type: "text" as const, text: `${asset_id}: ${asset.kind} ${asset.width ?? "?"}x${asset.height ?? "?"}${asset.duration ? `, ${(asset.duration / TICKS_PER_SECOND).toFixed(1)}s` : ""}. ${images.length} picture${images.length === 1 ? "" : "s"}${images.some((i) => i.at !== undefined) ? ` at ${images.map((i) => `${i.at}s`).join(", ")}` : ""}.` },
            ...images.map((i) => ({ type: "image" as const, data: i.data, mimeType: "image/png" })),
          ],
        } as unknown as ToolResult;
      }),
  );

  const StyleIdSchema = z.enum(STYLES.map((s) => s.id) as [StyleId, ...StyleId[]]);
  const MotionSchema = z.enum(MOTION_PRESETS.map((m) => m.id) as [MotionPreset, ...MotionPreset[]]);

  server.registerTool(
    "captions_add",
    {
      title: "Add word-by-word captions",
      description: `Add captions as editable text clips, a few words at a time (words_per_caption), one on screen at a time, in a style (${STYLES.map((s) => `${s.id}: ${s.name}`).join("; ")}). For exact timing pass words (each with start and end seconds) or alignment (character timing from a text-to-speech response, for example ElevenLabs' with-timestamps alignment); times count from start_seconds, where the voice-over starts. With only text, timing is estimated from the text length.`,
      inputSchema: z.object({
        composition_id: Id,
        text: z.string().min(1).max(4000).optional(),
        words: z.array(z.object({ text: z.string().min(1).max(100), start: z.number().min(0).max(3600), end: z.number().min(0).max(3600) })).max(3000).optional(),
        alignment: z
          .object({
            characters: z.array(z.string().max(8)).max(20000),
            character_start_times_seconds: z.array(z.number().min(0).max(3600)).max(20000),
            character_end_times_seconds: z.array(z.number().min(0).max(3600)).max(20000),
          })
          .optional(),
        start_seconds: z.number().min(0).max(3600).optional(),
        duration_seconds: z.number().positive().max(3600).optional(),
        words_per_caption: z.number().int().min(1).max(6).optional(),
        style: StyleIdSchema.optional(),
        position: z.enum(["top", "middle", "bottom"]).optional(),
      }),
    },
    (input) =>
      guard(async () => {
        const store = await current();
        let ids: string[] = [];
        const result = await store.update(
          (p) => {
            const comp = findComposition(p, input.composition_id);
            if (!comp) throw new Error(`Unknown composition "${input.composition_id}"`);
            const words = input.words ?? (input.alignment ? wordsFromAlignment(input.alignment) : undefined);
            if (!words?.length && !input.text) throw new Error("Pass text, words or alignment");
            const built = buildCaptions(p, comp, { ...input, words, provenance: { source: "agent", actor: actor(), tool: "captions_add" } });
            ids = built.ids;
            return built.ops;
          },
          { actor: actor(), message: "Add captions" },
        );
        if (!result.ok) return patchResponse(result);
        return json({ ok: true, revision: result.revision, captions: ids.length, node_ids: ids, inverse_patch: result.inverse });
      }),
  );

  server.registerTool(
    "style_apply",
    {
      title: "Apply a text style",
      description: `Give text layers a creator look: outline, shadow or glow, box, capitals and colour. Styles: ${STYLES.map((s) => `${s.id} (${s.description})`).join(" ")}`,
      inputSchema: z.object({ node_ids: z.array(Id).min(1).max(100), style: StyleIdSchema }),
    },
    ({ node_ids, style }) =>
      guard(async () => {
        const store = await current();
        const result = await store.update(
          (p) =>
            node_ids.flatMap((id) => {
              const n = findNode(p, id)?.node;
              if (!n) throw new Error(`Unknown node "${id}"`);
              if (n.type !== "text") throw new Error(`"${id}" is a ${n.type} layer; styles apply to text`);
              return applyStyleToText(p, n, style);
            }),
          { actor: actor(), message: `Style ${style}` },
        );
        return result.ok ? json({ ok: true, revision: result.revision, inverse_patch: result.inverse }) : patchResponse(result);
      }),
  );

  server.registerTool(
    "motion_apply",
    {
      title: "Animate a layer with a preset",
      description: `Add an entrance or exit animation to layers in a video composition: ${MOTION_PRESETS.map((m) => m.id).join(", ")}. "none" removes the layer's animations. Other animated properties are kept.`,
      inputSchema: z.object({ node_ids: z.array(Id).min(1).max(100), preset: MotionSchema }),
    },
    ({ node_ids, preset }) =>
      guard(async () => {
        const store = await current();
        const result = await store.update(
          (p) =>
            node_ids.flatMap((id) => {
              const loc = findNode(p, id);
              if (!loc) throw new Error(`Unknown node "${id}"`);
              if (loc.node.type === "audio") throw new Error(`"${id}" is audio; use fade_in and fade_out instead`);
              if (loc.composition.kind !== "video") throw new Error(`"${id}" is in a still image; animations need a video composition`);
              return applyMotion(loc.composition, loc.node, preset);
            }),
          { actor: actor(), message: `Motion ${preset}` },
        );
        return result.ok ? json({ ok: true, revision: result.revision, inverse_patch: result.inverse }) : patchResponse(result);
      }),
  );

  server.registerTool(
    "project_validate",
    {
      title: "Validate project",
      description: "Re-validate project.json and check every asset file against its recorded sha256.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(async () => {
        const store = await current();
        await store.reload();
        const issues = await store.verifyAssets();
        return json({ ok: issues.length === 0, revision: store.project.revision, issues }, issues.length > 0);
      }),
  );

  server.registerTool(
    "render_preview",
    {
      title: "Render a preview frame",
      description: `Render one frame of a composition locally and return it as a PNG (at most ${PREVIEW_MAX}px wide). For video compositions pass time_seconds.`,
      inputSchema: z.object({ composition_id: Id, time_seconds: z.number().min(0).max(3600).optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ composition_id, time_seconds }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const comp = findComposition(project, composition_id);
        if (!comp) return json({ ok: false, error: `Unknown composition "${composition_id}"` }, true);
        const renderer = new LocalRenderer(store.dir);
        let small: Canvas;
        try {
          await renderer.prepare(project);
          const frame = await renderer.renderFrame(project, composition_id, secondsToTicks(time_seconds ?? 0));
          const scale = Math.min(1, PREVIEW_MAX / frame.width);
          small = new Canvas(Math.round(frame.width * scale), Math.round(frame.height * scale));
          small.getContext("2d").drawImage(frame, 0, 0, small.width, small.height);
        } finally {
          renderer.dispose();
        }
        const png = await small.encode("png");
        return {
          content: [
            { type: "text" as const, text: `${composition_id} at ${time_seconds ?? 0}s, revision ${project.revision}, ${small.width}x${small.height}` },
            { type: "image" as const, data: png.toString("base64"), mimeType: "image/png" },
          ],
        } as unknown as ToolResult;
      }),
  );

  server.registerTool(
    "export_composition",
    {
      title: "Export locally",
      description: "Render a composition on this computer into the project's exports/ folder. Image compositions export PNG; video compositions export mp4 (H.264) or webm (VP9). Returns the file path and an export report.",
      inputSchema: z.object({
        composition_id: Id,
        format: z.enum(["png", "mp4", "webm"]).optional(),
        label: z.enum(["never", "ai", "always"]).optional().describe('Visible "Made with AI · LayerStage" label: "ai" (default) adds it when an AI was involved, "never" leaves it off, "always" adds a LayerStage label to every export. File metadata always records AI involvement.'),
      }),
    },
    ({ composition_id, format, label }) =>
      guard(async () => {
        const store = await current();
        const project = await store.reload();
        const comp = findComposition(project, composition_id);
        if (!comp) return json({ ok: false, error: `Unknown composition "${composition_id}"` }, true);
        const fmt = format ?? (comp.kind === "image" ? "png" : "mp4");
        const out = await store.exportPath(`${composition_id}-r${project.revision}.${fmt}`);
        const disclosure = { label: label ?? "ai" };
        const report = fmt === "png" ? await exportPng(store.dir, project, composition_id, out, 0, undefined, disclosure) : await exportVideo(store.dir, project, composition_id, out, { format: fmt, ...disclosure });
        return json({
          ok: true,
          output: report.output,
          frames: report.frames,
          seconds: Math.round(report.timings_ms.total) / 1000,
          encoder: report.encoder,
          audio: report.audio,
          ai_disclosure: { metadata: report.credits.text, visible_label: report.credits.label ?? null },
          licensing_note: report.licensing_note,
        });
      }),
  );

  registerReviewTools(server, { current, actor });
  registerSpeechTools(server, { current });
  registerBeatAssetTools(server, { current });
  registerSoundTools(server, { current });
  registerMotionTools(server, { current });
  registerPosterTools(server, { current });
  registerMediaSearchTools(server, { current });
  registerStudioTools(server, { current, actor, ...(options.importFolders ? { folders: options.importFolders } : {}) });
  registerQualityTools(server, { current });
  registerEditingTools(server, { current, actor });
  return server;
}
