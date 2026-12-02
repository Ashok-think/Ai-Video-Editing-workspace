import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NO_NARRATION_CHOICE, OWN_SCRIPT_CHOICE, PIPELINES, applyAudioChoice, audioIntent, choosePipeline, extractScript, pipelinePlaybook } from "../src/pipelines.ts";
import { AVOID_FALLBACK, avoidedSoundCategories, planSoundDesign, sfxGuide, soundsLikeWhoosh, type SoundAsset } from "../src/sound-design.ts";

const elon = readFileSync(new URL("./fixtures/elon-brief.md", import.meta.url), "utf8");

describe("audio first: what the person wants to hear", () => {
  it("takes the narration script from the person's real brief, word for word, and nothing after it", () => {
    const script = extractScript(elon)!;
    expect(script.startsWith("At twelve, Elon Musk sold a video game")).toBe(true);
    expect(script.endsWith("to rockets coming home.")).toBe(true);
    expect(script).toContain("Three Falcon One launches failed.");
    expect(script).not.toContain("Build the entire film");
    const intent = audioIntent(elon);
    expect(intent.narration).toBe("script");
    expect(intent.music && intent.sfx).toBe(true);
  });

  it("finds scripts after a label, on the same line or below it, and ignores labels that are only words", () => {
    expect(extractScript("Make a reel.\nScript: Every great product starts with one small problem that nobody else wanted to solve.")).toMatch(/^Every great product/);
    expect(extractScript("## Voice-over\nThe ocean covers seventy percent of our planet, yet we have mapped only a fraction of it.\n\n## Look\nBlue")).toMatch(/fraction of it\.$/);
    expect(extractScript("Volume: loud and clear for the whole thing please, really loud")).toBeUndefined();
    expect(extractScript("Narration: calm")).toBeUndefined();
  });

  it("no script means the agent writes one for approval", () => {
    expect(audioIntent("A 30 second video about how bees make honey").narration).toBe("write");
  });

  it("no means no: audio, narration, music and effects", () => {
    expect(audioIntent("A silent video, no audio at all")).toMatchObject({ narration: "none", music: false, sfx: false });
    expect(audioIntent("Make it with no narration, just music")).toMatchObject({ narration: "none", music: true });
    expect(audioIntent("No music please. Script: The city never sleeps, and neither do the people who keep it running.")).toMatchObject({ narration: "script", music: false, sfx: true });
    expect(audioIntent("A promo without sound effects about our app launch").sfx).toBe(false);
  });

  it("the person's own recording is the narration when they say so", () => {
    expect(audioIntent("This is my audio, edit a video like this to it", { ownAudio: ["my-voice"] }).narration).toBe("own");
    expect(audioIntent("Cut a video to it", { ownAudio: ["my-voice"], ownAudioIsNarration: true }).narration).toBe("own");
    // Without an attached file the words alone do not make it own audio.
    expect(audioIntent("Use my voice style").narration).toBe("write");
  });

  it("the pop-up choice changes the plan: own script, no narration, or the chosen direction's script", () => {
    const write = audioIntent("A video about bees");
    expect(applyAudioChoice(write, `${OWN_SCRIPT_CHOICE} Bees visit two million flowers to make one pound of honey, and every flight counts.`)).toMatchObject({ narration: "script", script: expect.stringMatching(/^Bees visit/) });
    expect(applyAudioChoice(write, NO_NARRATION_CHOICE).narration).toBe("none");
    expect(applyAudioChoice(write, "", "The agent's approved script.")).toMatchObject({ narration: "script", script: "The agent's approved script." });
  });
});

describe("pipelines", () => {
  it("chooses own audio, reference edit (Demo C), script to voice, cut to music or picture only", () => {
    expect(choosePipeline(audioIntent("cut it", { ownAudio: ["v"], ownAudioIsNarration: true })).id).toBe("own-audio");
    expect(choosePipeline(audioIntent(elon), { reference: true }).id).toBe("reference-edit");
    expect(choosePipeline(audioIntent(elon)).id).toBe("script-voice");
    expect(choosePipeline(audioIntent("no narration, just music")).id).toBe("music-cut");
    expect(choosePipeline(audioIntent("no audio")).id).toBe("picture-only");
  });

  it("puts audio before picture and effects after the scenes, and leaves out what the person turned off", () => {
    const names = PIPELINES["script-voice"].steps.map((s) => s.name);
    expect(names.indexOf("Voice with ElevenLabs")).toBeLessThan(names.indexOf("Generate the scenes"));
    expect(names.indexOf("Word timing with Whisper")).toBeLessThan(names.indexOf("Cut plan on words and beats"));
    expect(names.indexOf("Generate the scenes")).toBeLessThan(names.indexOf("Sound effects on visual hits"));
    const book = pipelinePlaybook(PIPELINES["script-voice"], audioIntent("no music. Script: Every great product starts with one small problem nobody else solved."));
    expect(book).not.toMatch(/Music and beat grid:/);
    expect(book).toMatch(/Left out because the person asked: music and beat grid/);
    expect(book).toMatch(/Never use a local text-to-speech voice/);
    expect(pipelinePlaybook(PIPELINES["reference-edit"])).toMatch(/^Pipeline: Reference edit \(Demo C\)/);
  });
});

describe("never-use sounds", () => {
  const sound = (id: string, category: SoundAsset["category"]): SoundAsset => ({ id, file: `${id}.wav`, label: id, category, seconds: 0.6, impact: 0.2, source: "user-library", provenance: { origin: "test", license: "test" }, usable: true });
  const library = [sound("whoosh-a", "whoosh"), sound("glitch-a", "glitch"), sound("hit-a", "hit")];

  it("knows a whoosh by how it sounds, not only by its name", () => {
    // The swells Codex used in the first Elon run: named like glitches and clicks, but slow or long.
    expect(soundsLikeWhoosh({ label: "ES_User Interface, Glitch, Error Glitch", category: "glitch", seconds: 3.82, attack_ms: 1293 })).toBe(true);
    expect(soundsLikeWhoosh({ label: "Click+SFX", category: "click", seconds: 6.46, attack_ms: 581 })).toBe(true);
    expect(soundsLikeWhoosh({ label: "airy transition", category: "other", seconds: 1.2, attack_ms: 240 })).toBe(true);
    // A boom or a stamp builds in about 100 ms: kept.
    expect(soundsLikeWhoosh({ label: "rocket ignition boom", category: "hit", seconds: 6.02, attack_ms: 101 })).toBe(false);
    expect(soundsLikeWhoosh({ label: "paper stamp", category: "click", seconds: 0.3, attack_ms: 80 })).toBe(false);
    expect(soundsLikeWhoosh({ label: "Mixed-Woosh-1", category: "other", seconds: 0.8, attack_ms: 20 })).toBe(true);
    // Short accents that start at once stay, even with silence at the head of the file.
    expect(soundsLikeWhoosh({ label: "click", category: "click", seconds: 0.47, attack_ms: 7 })).toBe(false);
    expect(soundsLikeWhoosh({ label: "CINEMATIC - Hit 3", category: "hit", seconds: 4.2, attack_ms: 54 })).toBe(false);
    expect(soundsLikeWhoosh({ label: "Window shutter", category: "shutter", seconds: 0.4, attack_ms: 10 })).toBe(false);
    expect(sfxGuide()).toMatch(/A big title or a number lands/);
    expect(sfxGuide()).toMatch(/never one on every cut/);
  });

  it("reads the person's list and drops unknown names", () => {
    expect(avoidedSoundCategories("whoosh, nonsense")).toEqual(["whoosh"]);
    expect(avoidedSoundCategories(undefined)).toEqual([]);
  });

  it("never places an avoided sound: a cut or whoosh event gets a glitch or hit instead", () => {
    const events = [{ t: 1, kind: "whoosh" as const, strength: 0.6 }, { t: 3, kind: "cut" as const, strength: 0.6 }, { t: 5, kind: "riser-to" as const, strength: 0.6 }];
    const avoided = planSoundDesign(events, library, { avoidCategories: ["whoosh"] });
    expect(avoided.placements.length).toBeGreaterThanOrEqual(2);
    expect(avoided.placements.every((p) => p.category !== "whoosh")).toBe(true);
    expect(avoided.placements.every((p) => (AVOID_FALLBACK as string[]).includes(p.category))).toBe(true);
    // Without the preference the whoosh is still used (old behaviour unchanged).
    expect(planSoundDesign(events, library).placements.some((p) => p.category === "whoosh")).toBe(true);
  });
});
