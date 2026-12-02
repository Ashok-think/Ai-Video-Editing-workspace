/**
 * Before an AI Studio video starts: settle the audio with the person, so the agent never stops to ask later.
 *
 * - Audio files the person attached: when the brief says what they are ("this is my audio"), that is used; when it
 *   does not, a pop-up offers the likely meaning first (narration, music, or just a sound reference).
 * - Narration wanted (a script, or one to write) but no ElevenLabs for the agent: a pop-up offers to make it without
 *   narration, to use the person's own recording, or to stop and connect ElevenLabs. Low-quality local voices are
 *   never offered.
 */
import { audioIntent, type AudioIntent } from "@layerstage/edits";
import type { Project } from "@layerstage/core";
import { askChoice } from "./components/ChoicePopup.tsx";
import { usePro } from "./components/ProPanel.tsx";

/**
 * The agent's voice provider: its name, null when this computer is known to have none, undefined when it is not
 * known within two seconds (then nothing is asked here, and the agent is told to stop if it has no voice).
 */
export async function knownVoiceProvider(): Promise<string | null | undefined> {
  await Promise.race([usePro.getState().refresh().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 2000))]);
  const caps = usePro.getState().state?.capabilities;
  return caps ? (caps.details["voice-provider"] ?? null) : undefined;
}

export interface AudioDecision {
  prompt: string;
  own_audio: string[];
  intent: AudioIntent;
}

const VOICE_NAME = /voice|vo\b|narrat|speech|record|talk|podcast|interview|script/i;
const MUSIC_NAME = /music|song|beat|track|instrumental|score|bgm/i;

/** Asks what it needs to and returns the prompt and own recordings to start with; undefined when the person stopped. */
/** `voiceProvider` is only asked for when narration is wanted, so other videos start without waiting. */
export async function settleAudio(prompt: string, attached: string[], project: Project | undefined, voiceProvider: () => Promise<string | null | undefined> = knownVoiceProvider): Promise<AudioDecision | undefined> {
  let text = prompt;
  const audio = attached.filter((id) => project?.assets[id]?.kind === "audio");
  let own: string[] = [];
  let intent = audioIntent(text, { ownAudio: audio });
  if (intent.narration === "own") own = audio;
  else if (audio.length && intent.narration !== "none") {
    const name = audio.map((id) => project?.assets[id]?.path?.split(/[\\/]/).pop() ?? id).join(", ");
    const voiceLike = audio.some((id) => VOICE_NAME.test(`${id} ${project?.assets[id]?.path ?? ""}`));
    const musicLike = !voiceLike && audio.some((id) => MUSIC_NAME.test(`${id} ${project?.assets[id]?.path ?? ""}`));
    const answer = await askChoice({
      title: "What is the audio you attached?",
      body: `${name}. The video is built differently for each.`,
      options: [
        { id: "voice", label: "My narration: cut the video to it", detail: "Whisper times every word; the picture, captions and sound effects follow your voice. No other voice is made.", recommended: !musicLike },
        { id: "music", label: "Music for the video", detail: "The cuts land on its beats.", recommended: musicLike },
        { id: "reference", label: "Only a sound reference", detail: "Not placed in the video." },
      ],
    });
    if (!answer) return undefined;
    if (answer.id === "voice") own = audio;
    else if (answer.id === "music") text += `\nUse ${audio.join(", ")} as the music.`;
    else text += `\n${audio.join(", ")} is only a sound reference: do not place it.`;
    intent = audioIntent(text, { ownAudio: own, ownAudioIsNarration: own.length > 0 });
  }
  if ((intent.narration === "script" || intent.narration === "write") && (await voiceProvider()) === null) {
    const answer = await askChoice({
      title: "Narration needs ElevenLabs",
      body: "The agent cannot reach ElevenLabs, and LayerStage does not use low-quality local voices. Connect ElevenLabs in Codex or Claude Code (or Settings → Connections → MCP servers), or choose how to go on.",
      options: [
        { id: "none", label: "Make it without narration", detail: "Music, sound effects and words inside the scenes tell the story.", recommended: true },
        ...(audio.length ? [{ id: "own", label: "Use the audio I attached as the narration", detail: "Whisper times it and the video is cut to it." }] : []),
        { id: "stop", label: "Stop: I will connect ElevenLabs first" },
      ],
    });
    if (!answer || answer.id === "stop") return undefined;
    if (answer.id === "own") own = audio;
    else text += "\nNo narration.";
    intent = audioIntent(text, { ownAudio: own, ownAudioIsNarration: own.length > 0 });
  }
  return { prompt: text, own_audio: own, intent };
}
