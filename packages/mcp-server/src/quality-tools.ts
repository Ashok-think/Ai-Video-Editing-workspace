/**
 * MCP tools for the AI Creative Studio's skills and its Quality Director.
 *
 *   studio_skills          the specialists (director, cut, caption, sound, ...): the list, or one skill's playbook
 *   studio_quality_review  measures a rendered video composition against the skills' quality bar and returns
 *                          timecoded revision requests, in bounded passes (creative/quality/pass-<n>.json)
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { Id, ReferenceStyleProfile } from "@layerstage/core";
import type { ProjectStore } from "@layerstage/engine";
// Source paths until @layerstage/edits and @layerstage/engine export these modules from their index.
import { QUALITY_LIMITS, STUDIO_SKILL_IDS, skillPlaybook, skillsSummary } from "../../edits/src/studio-skills.ts";
import { STUDIO_STYLES, matchStyles, stylePlaybook, stylesSummary } from "../../edits/src/style-library.ts";
import { PIPELINES, audioIntent, choosePipeline, pipelinePlaybook, type PipelineId } from "../../edits/src/pipelines.ts";
import { qualityReview } from "../../engine/src/quality-director.ts";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
const text = (value: string): ToolResult => ({ content: [{ type: "text", text: value }] });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

export const QUALITY_INSTRUCTIONS = `
Studio skills and the Quality Director: studio_skills lists the AI Creative Studio's specialists (director, reference, research, story, cut, look, motion, caption, sound, quality, you); studio_skills with an id returns that skill's playbook: when to use it, its steps with the tools to call and the measured bar its work must clear. Follow the playbooks of the skills the job needs.
- studio_styles with the person's request returns the trained styles that fit it (for example "motion graphics", a history story, a product promo, a poster ad), each as a recipe: palette, type, devices, motion, measured rhythm and sound cues. When one fits and the person gave no other style or reference, follow it, and say which style you used.
- After every import or revision, run studio_quality_review on the composition (with its energy, or the reference it follows). It measures rendered frames and mixed samples and returns timecoded requests, each with the skill to hand it to, the evidence and the change asked for.
- Fix every "fix" request first (each one breaks the bar), then the "improve" ones worth doing, and run studio_quality_review again. It stops after max_passes (2): when it reports done with requests still open, list them for the person in plain words and never say they were fixed.`;

export interface QualityToolContext {
  current: () => Promise<ProjectStore>;
}

const L = QUALITY_LIMITS;

export function registerQualityTools(server: McpServer, ctx: QualityToolContext): void {
  const { current } = ctx;

  server.registerTool(
    "studio_skills",
    {
      title: "Studio skills",
      description: `The AI Creative Studio's specialists. Without an id: one line per skill (${STUDIO_SKILL_IDS.join(", ")}). With an id: that skill's playbook in markdown: what it is for, when to use it, its inputs, its steps with the LayerStage tools each one calls, its measurable quality bar (the same numbers studio_quality_review measures) and the skills it hands off to.`,
      inputSchema: z.object({ id: z.enum(STUDIO_SKILL_IDS).optional().describe("A skill id for its full playbook; leave it out for the list") }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) => guard(async () => text(id ? skillPlaybook(id) : skillsSummary())),
  );

  server.registerTool(
    "studio_pipeline",
    {
      title: "Studio production pipeline",
      description:
        "The order a finished AI Studio video is made in, audio first, with the tools for each step and how each step is checked. " +
        "With request (and has_reference / own_audio): decides what the person wants to hear (a script in the brief is used word for word; no script: write one for approval; the person's own recording: Whisper times it and the picture is cut to it; 'no audio' means none) and returns that pipeline. " +
        `With id: one pipeline (${Object.keys(PIPELINES).join(", ")}). "reference-edit" is the Demo C recipe: measure the reference's rhythm, lay the audio first, cut on words and beats, land every effect on its event, then compare with the reference.`,
      inputSchema: z.object({
        request: z.string().max(20000).optional().describe("The person's brief"),
        has_reference: z.boolean().optional().describe("A reference video was given"),
        own_audio: z.array(z.string().max(80)).max(10).optional().describe("Asset ids of the person's own recordings"),
        id: z.enum(Object.keys(PIPELINES) as [PipelineId, ...PipelineId[]]).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ request, has_reference, own_audio, id }) =>
      guard(async () => {
        if (id) return text(pipelinePlaybook(PIPELINES[id]));
        if (!request) return text(Object.values(PIPELINES).map((p) => `- ${p.id}: ${p.name}. ${p.summary}`).join("\n"));
        const intent = audioIntent(request, { ownAudio: own_audio ?? [] });
        const p = choosePipeline(intent, { reference: Boolean(has_reference) });
        return text([`Audio: narration ${intent.narration}, music ${intent.music ? "yes" : "no"}, sound effects ${intent.sfx ? "yes" : "no"} (${intent.reasons.join("; ")}).`, intent.script ? `Script from the brief (use word for word):\n${intent.script}` : null, pipelinePlaybook(p, intent)].filter(Boolean).join("\n\n"));
      }),
  );

  server.registerTool(
    "studio_styles",
    {
      title: "Studio styles",
      description:
        "Styles LayerStage learned from the person's training videos and posters (motion graphics, documentary, product promo, poster type, ads, art). " +
        "With request: the styles that fit it, best first, each with its playbook. With id: one style's playbook: palette, background, type and library fonts, the devices to build, motion, the measured rhythm (cuts a minute, median shot, camera, hook), sound cues and, for posters, the Poster Studio layout to start from. " +
        "Without either: one line per style. Make original work in the style; the training media is never placed in a video or poster.",
      inputSchema: z.object({
        request: z.string().max(4000).optional().describe("The person's request, to find the styles that fit it"),
        id: z.enum(STUDIO_STYLES.map((s) => s.id) as [string, ...string[]]).optional().describe("A style id for its playbook"),
        kind: z.enum(["video", "poster"]).optional().describe("Only video or only poster styles"),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ request, id, kind }) =>
      guard(async () => {
        if (id) return text(stylePlaybook(id));
        if (request) {
          const found = matchStyles(request, kind).slice(0, 3);
          if (!found.length) return text(`No trained style matches this request. Styles:\n${stylesSummary(kind)}`);
          return text(found.map((m, i) => `${i === 0 ? "Best fit" : "Also fits"} (matched: ${m.matched.join(", ")}):\n${stylePlaybook(m.style.id)}`).join("\n\n"));
        }
        return text(stylesSummary(kind));
      }),
  );

  server.registerTool(
    "studio_quality_review",
    {
      title: "Quality Director review",
      description:
        `Quality Director: renders a video composition (captions hidden for the picture checks, ${L.sample_fps} samples a second) and measures it against the studio skills' quality bar: static holds longer than the energy allows (${L.max_hold.high} s high, ${L.max_hold.mid} s mid, ${L.max_hold.low} s low), ${L.empty_run_frames} or more nearly empty frames in a row (transitions frame by frame), scenes without a visible subject in their first ${L.subject_frames} frames, captions against the measured speech timeline (start within ${L.caption_start_ms} ms of the word, at most ${L.caption_max_cps} characters a second, at least ${L.caption_min_seconds} s on screen, no chunk ending on a function word, no overlap with other text), text safe zone, size and contrast, music ${L.music_under_voice_db.min}-${L.music_under_voice_db.max} dB under the voice, loudness ${L.loudness_lufs.min} to ${L.loudness_lufs.max} LUFS, true peak, clipping, and each sound effect's hit on the effects stem within ${L.sfx_max_frames} frame of its event. ` +
        "Returns timecoded revision requests, each with the skill it goes to, its severity (fix: breaks the bar; improve: a suggestion), the evidence (measured values and method) and the change asked for, plus what was measured. Passes are counted per composition and saved in creative/quality/: after max_passes (default 2) it reports done and lists what is still open for the person. Measured from rendered frames and mixed samples; no scores. Takes a minute or more.",
      inputSchema: z.object({
        composition_id: Id,
        pass: z.number().int().min(1).max(10).optional().describe("Default: the next pass of this composition's unfinished run, else 1"),
        max_passes: z.number().int().min(1).max(10).optional().describe("Default 2"),
        energy: z.enum(["low", "mid", "high"]).optional().describe("Energy of the whole video; sets how long the picture may hold (default mid, or the reference's by quarter)"),
        reference_asset_id: Id.optional().describe("A reference whose profile is saved in creative/references/<asset_id>/ (reference_profile)"),
        min_colourfulness: z.number().min(0).max(120).optional().describe("Least median colourfulness (default 45: vibrant colour). Pass 0 only when the person asked for black and white or monochrome."),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ composition_id, pass, max_passes, energy, reference_asset_id, min_colourfulness }) =>
      guard(async () => {
        const store = await current();
        let profile: ReferenceStyleProfile | undefined;
        if (reference_asset_id) {
          const raw = await readFile(path.join(store.dir, "creative", "references", reference_asset_id, "profile.json"), "utf8").catch(() => {
            throw new Error(`No reference profile for "${reference_asset_id}": run reference_profile on it first.`);
          });
          profile = ReferenceStyleProfile.parse(JSON.parse(raw.replace(/^\uFEFF/, "")));
        }
        const review = await qualityReview(store, composition_id, {
          ...(pass !== undefined ? { pass } : {}),
          ...(max_passes !== undefined ? { max_passes } : {}),
          ...(energy ? { energy } : {}),
          ...(profile ? { profile } : {}),
          ...(min_colourfulness !== undefined ? { min_colourfulness } : {}),
        });
        return json({ ok: true, ...review });
      }),
  );
}
