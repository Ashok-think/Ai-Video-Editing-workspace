/** Local transcription routing shared by Studio planning and builds. No implicit downloads. */
import type { SpeechTimeline } from "@layerstage/core";
import { resourceStatus } from "./managed-speech.ts";
import { detectExtras, transcribeLocal } from "./python-extras.ts";
import { transcribeWithWhisper } from "./speech.ts";

export const REEL_SPEECH_LANGUAGE = /^(?:auto|[a-z]{2,3}(?:-[a-z0-9]{2,8})*)$/i;

/** Omitted language preserves the existing English Studio default. Regional tags use their primary language. */
export function reelSpeechLanguage(language?: string): string {
  if (language !== undefined && (typeof language !== "string" || language.length > 12 || !REEL_SPEECH_LANGUAGE.test(language))) throw new Error("language must be a language code such as en, hi, de, en-US, or auto (at most 12 characters).");
  return (language ?? "en").toLowerCase().split("-")[0]!;
}

export async function measureReelSpeech(file: string, opts: { language?: string; audioPath?: string; ffmpegPath?: string; onProgress?: (message: string) => void } = {}): Promise<{ timeline: SpeechTimeline; notes: string[] }> {
  const language = reelSpeechLanguage(opts.language);
  const notes: string[] = opts.language === undefined ? ["Imported narration transcription defaults to English; set spec.language for another language or auto-detection with a suitable provider."] : [];
  const common = { language, ...(opts.audioPath ? { audioPath: opts.audioPath } : {}), ...(opts.ffmpegPath ? { ffmpegPath: opts.ffmpegPath } : {}) };
  const failed = (provider: string, error: unknown) => notes.push(`${provider} failed: ${(error instanceof Error ? error.message : String(error)).slice(0, 200)}.`);
  if (process.env.LAYERSTAGE_WHISPER_MODEL?.trim()) {
    opts.onProgress?.("Measuring narration with the configured whisper model");
    try {
      return { timeline: await transcribeWithWhisper(file, common), notes: [...notes, `Word times measured with the configured whisper model (language ${language}).`] };
    } catch (error) { failed("Configured whisper model", error); }
  }
  // tiny.en cannot detect or transcribe another language. In particular, "auto" is not English.
  if (language === "en") {
    try {
      const managed = await resourceStatus();
      if (managed.available) {
        opts.onProgress?.("Measuring narration with the local English speech package");
        const timeline = await transcribeWithWhisper(file, { ...common, model: managed.model!, cli: managed.whisperCli! });
        return { timeline, notes: [...notes, "Word times measured with the installed local English package (whisper.cpp tiny.en); no Python or online service."] };
      }
    } catch (error) { failed("Local English speech package", error); }
  }
  try {
    if ((await detectExtras()).speech_to_text) {
      opts.onProgress?.("Measuring narration with the existing faster-whisper installation");
      const timeline = await transcribeLocal(file, { language, ...(opts.audioPath ? { audioPath: opts.audioPath } : {}) });
      return { timeline, notes: [...notes, `Word times measured with faster-whisper (language ${language}).`] };
    }
  } catch (error) { failed("faster-whisper", error); }
  throw new Error(`${notes.join(" ")} No usable local transcription route for ${language === "auto" ? "automatic language detection" : `language ${language}`}. ${language === "en" ? "Review speech_setup status and install the optional English package only after download approval, or " : "The optional tiny.en package supports English only. "}Supply a suitable configured multilingual model, an existing speech provider, or measured transcript/TTS alignment. No estimated timings were substituted.`);
}
