import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRO_JOB_FORMAT, proTarget, type ProJob } from "@layerstage/core";
import { NO_NARRATION_CHOICE } from "@layerstage/edits";
import { jobAudio, proTurnText } from "../src/main/pro-service.ts";

const elon = readFileSync(new URL("../../../packages/edits/test/fixtures/elon-brief.md", import.meta.url), "utf8");
const project = { compositions: [], assets: { "my-voice": { kind: "audio", path: "assets/my-voice.wav" } }, tokens: {}, variables: {} } as unknown as Parameters<typeof proTurnText>[1];
const withEleven = { have: ["speech-to-text"], details: { "voice-provider": 'ElevenLabs (MCP server "elevenlabs", connected in Codex)', "caption-provider": "Whisper: local", "sound-library": "C:/Sounds" }, missing: {} };

function job(prompt: string, extra: Partial<ProJob> = {}, brief: Partial<ProJob["brief"]> = {}): ProJob {
  return {
    format: PRO_JOB_FORMAT, version: 1, job_id: "pro-test-1234", mode: "pro", status: "running", agent: "codex",
    created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:00:00Z",
    target: proTarget({ composition_id: "video", aspect: "16:9", duration_seconds: 30, category: "creative_brief", fps: 30, output: "general" } as Parameters<typeof proTarget>[0]),
    brief: { prompt, ...brief }, assets: [], ...extra,
  } as ProJob;
}

describe("what the agent is told about audio", () => {
  it("the Elon brief: the script word for word, ElevenLabs from Codex, Whisper timing, audio first, no local voice", () => {
    const text = proTurnText(job(elon), project, withEleven);
    expect(text).toContain('Narration script, word for word (do not rewrite, shorten or add to it):\n"""\nAt twelve, Elon Musk sold a video game');
    expect(text).toContain('Voice: ElevenLabs (MCP server "elevenlabs", connected in Codex)');
    expect(text).toContain("Pipeline: Script to voice to picture");
    expect(text).toMatch(/Never use local text-to-speech voices/);
    expect(text).toMatch(/The person's sound effects library: C:\/Sounds/);
    expect(text).toMatch(/Never use whoosh, swoosh, sweep, riser or slowly swelling sounds/);
    expect(text).toMatch(/Where sound effects go:/);
    expect(text).toMatch(/clean, vibrant and real/);
    expect(text).not.toMatch(/Windows desktop voices provide local narration/);
    expect(text).not.toMatch(/ask the person before generating narration/);
  });

  it("the person's own recording: Whisper and cut to it, never another voice", () => {
    const j = job("This is my audio, edit like this", {}, { audio: { narration: "own", music: true, sfx: true, own_audio: ["my-voice"] } });
    const text = proTurnText(j, project, withEleven);
    expect(text).toContain("Pipeline: Your audio, edited");
    expect(text).toMatch(/The person's own recording is the narration: my-voice/);
    expect(text).not.toMatch(/Voice: ElevenLabs/);
  });

  it("no script: the planning step asks for a script per direction; the chosen one is used after approval", () => {
    const planning = job("A 30 second video about how bees make honey", { collaboration: { stage: "planning" } }, { audio: { narration: "write", music: true, sfx: true } });
    expect(proTurnText(planning, project, withEleven)).toMatch(/each direction carries its own "script": the full narration, about 72 words/);
    const options = {
      directions: [
        { id: "a", title: "Inside the hive", concept: "c", pacing: "p", preview_scene: "direction-a", script: "Bees fly ninety thousand miles for one jar of honey." },
        { id: "b", title: "Flower to jar", concept: "c", pacing: "p", preview_scene: "direction-b", script: "Every jar of honey starts as a single drop of nectar." },
      ] as [never, never],
      recommended: "a",
    };
    const approved = job("A 30 second video about how bees make honey", { collaboration: { stage: "approved", storyboard: "s", options, decision: { direction: "b" } } }, { audio: { narration: "write", music: true, sfx: true } });
    expect(jobAudio(approved)).toMatchObject({ narration: "script", script: "Every jar of honey starts as a single drop of nectar." });
    expect(proTurnText(approved, project, withEleven)).toContain("Every jar of honey starts as a single drop of nectar.");
    const none = job("bees", { collaboration: { stage: "approved", storyboard: "s", options, decision: { direction: "auto" }, direction: NO_NARRATION_CHOICE } }, { audio: { narration: "write", music: true, sfx: true } });
    expect(jobAudio(none).narration).toBe("none");
    expect(proTurnText(none, project, withEleven)).toContain("Pipeline: Cut to music");
  });

  it("without ElevenLabs the agent stops instead of using another voice", () => {
    const text = proTurnText(job(elon), project, { have: [], details: {}, missing: {} });
    expect(text).toMatch(/ElevenLabs is not available to this agent. Stop before generating anything/);
  });
});
