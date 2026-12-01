import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectWindowsSpeech, speakWindows, windowsSpeechWords } from "../src/windows-speech.ts";

describe("Windows native narration", () => {
  it("uses measured onsets and merges spoken expansions of one source number", () => {
    const words = windowsSpeechWords("Save 4003 hours.", [
      { position: 0, count: 4, start: 0.08 },
      { position: 5, count: 4, start: 0.4 },
      { position: 5, count: 4, start: 0.62 },
      { position: 5, count: 4, start: 0.91 },
      { position: 10, count: 5, start: 1.2 },
    ], 1.8);
    expect(words.map(({ text, start, end }) => ({ text, start, end }))).toEqual([
      { text: "Save", start: 0.08, end: 0.4 },
      { text: "4003", start: 0.4, end: 1.2 },
      { text: "hours", start: 1.2, end: 1.8 },
    ]);
    expect(words[1]).toMatchObject({ char_start: 5, char_length: 4 });
  });

  it("rejects missing, unordered and out-of-range timing without estimating it", () => {
    expect(() => windowsSpeechWords("Hello", [], 1)).toThrow("no measured word timing");
    expect(() => windowsSpeechWords("Hello world", [{ position: 0, count: 5, start: 0.4 }, { position: 6, count: 5, start: 0.2 }], 1)).toThrow("invalid word-boundary events");
    expect(() => windowsSpeechWords("Hello", [{ position: 0, count: 6, start: 0.1 }], 1)).toThrow("invalid word-boundary events");
    expect(() => windowsSpeechWords("Hello world", [{ position: 0, count: 5, start: 0.1 }, { position: 6, count: 5, start: 0.1 }], 1)).toThrow("overlapping word-boundary events");
  });

  it("rejects unsupported speech rates before writing output", async () => {
    await expect(speakWindows("Hello", "unused.wav", { rate: 11 })).rejects.toThrow("-10 to 10");
    await expect(speakWindows("Hello", "unused.wav", { rate: 0.5 })).rejects.toThrow("whole number");
  });

  // Opt in for the actual Windows voice smoke; ordinary unit runs need no voice installation.
  it.runIf(process.platform === "win32" && process.env.LAYERSTAGE_NATIVE_SPEECH_TEST === "1")("synthesizes one short local narration with native word timings and safe JSON input", async () => {
    const available = await detectWindowsSpeech();
    expect(available.available, available.reason).toBe(true);
    expect(available.voices.length).toBeGreaterThan(0);
    const prefix = path.join(os.tmpdir(), "layerstage-windows-speech-");
    const dir = await mkdtemp(prefix);
    try {
      const output = path.join(dir, "voice with 'quotes' and $dollars.wav");
      await writeFile(output, "previous output");
      const result = await speakWindows('LayerStage makes "ideas" move. Save 30 percent.', output, { voice: available.default_voice, rate: 0 });
      expect(result.voice).toBe(available.default_voice);
      expect(result.timing).toBe("measured");
      expect(result.seconds).toBeGreaterThan(1);
      expect(result.words.length).toBeGreaterThan(5);
      expect(result.words.some((word) => word.start > 0)).toBe(true);
      // SAPI can normalize a number plus its unit as one measured source span.
      expect(result.words.some((word) => word.text.includes("30"))).toBe(true);
      expect(result.words.every((word, i) => word.start >= 0 && word.end > word.start && word.end <= result.seconds && (i === 0 || word.start >= result.words[i - 1]!.end))).toBe(true);
      expect((await readFile(output)).toString("ascii", 0, 4)).toBe("RIFF");
      console.info(JSON.stringify({ windows_voice: result.voice, seconds: result.seconds, words: result.words.map(({ text, start, end }) => ({ text, start, end })) }));
    } finally {
      if (!path.resolve(dir).startsWith(prefix)) throw new Error(`Refusing to remove unexpected test directory: ${dir}`);
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
