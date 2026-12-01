import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpeechTimeline } from "@layerstage/core";

const providers = vi.hoisted(() => ({ status: vi.fn(), extras: vi.fn(), whisper: vi.fn(), python: vi.fn() }));
vi.mock("../src/managed-speech.ts", () => ({ resourceStatus: providers.status }));
vi.mock("../src/python-extras.ts", () => ({ detectExtras: providers.extras, transcribeLocal: providers.python }));
vi.mock("../src/speech.ts", () => ({ transcribeWithWhisper: providers.whisper }));
import { measureReelSpeech, reelSpeechLanguage } from "../src/reel-speech.ts";

const timeline: SpeechTimeline = { format: "layerstage.speech", version: 1, provider: "whisper-cpp", timing: "measured", audio: { path: "voice.wav", duration: 1 }, words: [{ i: 0, text: "Hello", start: 0.1, end: 0.8 }], phrases: [] };
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("LAYERSTAGE_WHISPER_MODEL", "");
  providers.status.mockResolvedValue({ available: true, model: "C:/managed/tiny.en.bin", whisperCli: "C:/managed/whisper-cli.exe" });
  providers.extras.mockResolvedValue({ speech_to_text: true });
  providers.whisper.mockResolvedValue(timeline);
  providers.python.mockResolvedValue({ ...timeline, provider: "faster-whisper" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Studio imported narration transcription", () => {
  it("documents the backwards-compatible English default and normalizes regional language tags", async () => {
    const measured = await measureReelSpeech("voice.wav", { audioPath: "media/narration.wav" });
    expect(measured.timeline).toBe(timeline);
    expect(measured.notes.join(" ")).toContain("defaults to English");
    expect(providers.whisper).toHaveBeenCalledWith("voice.wav", expect.objectContaining({ language: "en", model: "C:/managed/tiny.en.bin", audioPath: "media/narration.wav" }));
    expect(reelSpeechLanguage("en-US")).toBe("en");
    expect(reelSpeechLanguage("HI-in")).toBe("hi");
    expect(reelSpeechLanguage("AUTO")).toBe("auto");
    expect(() => reelSpeechLanguage("English please")).toThrow("language code");
  });

  it("runs the selected external model before the managed and Python providers", async () => {
    vi.stubEnv("LAYERSTAGE_WHISPER_MODEL", "C:/models/multilingual.bin");
    await measureReelSpeech("voice.wav", { language: "de", ffmpegPath: "C:/ffmpeg.exe" });
    expect(providers.whisper).toHaveBeenCalledWith("voice.wav", { language: "de", ffmpegPath: "C:/ffmpeg.exe" });
    expect(providers.status).not.toHaveBeenCalled();
    expect(providers.extras).not.toHaveBeenCalled();
  });

  it.each(["hi", "auto"])("never sends %s speech to tiny.en, while retaining a suitable existing provider", async (language) => {
    const measured = await measureReelSpeech("voice.wav", { language });
    expect(measured.timeline.provider).toBe("faster-whisper");
    expect(providers.python).toHaveBeenCalledWith("voice.wav", { language });
    expect(providers.status).not.toHaveBeenCalled();
    expect(providers.whisper).not.toHaveBeenCalled();
  });

  it("reports a managed execution failure and measures with another installed provider", async () => {
    providers.whisper.mockRejectedValue(new Error("Windows blocked the executable"));
    const measured = await measureReelSpeech("voice.wav", { language: "en" });
    expect(measured.timeline.provider).toBe("faster-whisper");
    expect(measured.notes.join(" ")).toContain("Local English speech package failed: Windows blocked the executable");
    expect(providers.python).toHaveBeenCalledTimes(1);
  });

  it("reports all attempted failures and an actionable language constraint without estimating words", async () => {
    vi.stubEnv("LAYERSTAGE_WHISPER_MODEL", "C:/models/missing.bin");
    providers.whisper.mockRejectedValue(new Error("model not found"));
    providers.extras.mockResolvedValue({ speech_to_text: false });
    await expect(measureReelSpeech("voice.wav", { language: "hi" })).rejects.toThrow(/Configured whisper model failed: model not found.*tiny.en package supports English only.*measured transcript\/TTS alignment.*No estimated timings/);
    expect(providers.status).not.toHaveBeenCalled();
    expect(providers.python).not.toHaveBeenCalled();
  });
});
