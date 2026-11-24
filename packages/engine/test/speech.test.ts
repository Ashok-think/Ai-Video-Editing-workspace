/**
 * Speech timelines: every transcript shape importSpeechJson reads, energy-based
 * voice activity and validation on tones synthesised with FFmpeg (words on the
 * tones pass, words moved into the silence fail), the estimated fallback,
 * saving inside a project, and the "no whisper model" error.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveFfmpeg } from "../src/ffmpeg.ts";
import { NO_WHISPER_MODEL, estimateSpeechTimeline, importSpeechJson, loadSpeechTimeline, saveSpeechTimeline, transcribeWithWhisper, validateSpeechTimeline, voicedRegions, voicedRegionsFromSamples } from "../src/speech.ts";

const audio = { path: "assets/voice.wav", duration: 4 };
let dir: string;
let tones: string;
/** The tones in tones.wav, seconds. */
const TONES: [number, number][] = [
  [0.5, 1.0],
  [1.5, 2.2],
  [3.0, 3.4],
];

async function ffmpeg(args: string[]) {
  const ff = await resolveFfmpeg();
  await new Promise<void>((resolve, reject) => {
    const c = spawn(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
    c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-speech-"));
  tones = path.join(dir, "tones.wav");
  const on = TONES.map(([a, b]) => `between(t\\,${a}\\,${b})`).join("+");
  await ffmpeg(["-f", "lavfi", "-i", `aevalsrc=if(${on}\\,0.5*sin(2*PI*440*t)\\,0):s=16000:d=4`, "-c:a", "pcm_s16le", tones]);
}, 60000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("importSpeechJson", () => {
  it("reads ElevenLabs Scribe and drops spacing", () => {
    const t = importSpeechJson(
      {
        language_code: "eng",
        text: "Hello world. (laughter)",
        words: [
          { text: "Hello", start: 0.1, end: 0.5, type: "word", speaker_id: "speaker_0", logprob: -0.1 },
          { text: " ", start: 0.5, end: 0.6, type: "spacing", speaker_id: "speaker_0" },
          { text: "world.", start: 0.6, end: 1.0, type: "word", speaker_id: "speaker_0", logprob: 0 },
          { text: "(laughter)", start: 1.2, end: 1.8, type: "audio_event" },
        ],
      },
      audio,
    );
    expect(t).toMatchObject({ format: "layerstage.speech", version: 1, provider: "elevenlabs-scribe", timing: "measured", language: "eng", audio });
    expect(t.words.map((w) => [w.i, w.text, w.start, w.end])).toEqual([[0, "Hello", 0.1, 0.5], [1, "world.", 0.6, 1], [2, "(laughter)", 1.2, 1.8]]);
    expect(t.words[0]).toMatchObject({ confidence: 0.905, speaker: "speaker_0", timing: "measured" });
    expect(t.phrases.map((p) => p.text)).toEqual(["Hello world.", "(laughter)"]);
  });

  it("joins ElevenLabs text-to-speech character alignment into words", () => {
    const chars = { characters: ["H", "i", " ", "y", "o", "u", "."], character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6], character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.65] };
    const t = importSpeechJson(JSON.stringify({ audio_base64: "", alignment: chars, normalized_alignment: chars }), audio);
    expect(t.provider).toBe("elevenlabs-alignment");
    expect(t.words.map((w) => [w.text, w.start, w.end])).toEqual([["Hi", 0, 0.2], ["you.", 0.3, 0.65]]);
    expect(importSpeechJson(chars, audio).words.length).toBe(2);
  });

  it("reads whisper.cpp full JSON: tokens with a leading space start words, special tokens are skipped", () => {
    const tok = (text: string, from: number, to: number, p: number) => ({ text, timestamps: { from: "", to: "" }, offsets: { from, to }, id: 1, p, t_dtw: -1 });
    const t = importSpeechJson(
      {
        systeminfo: "AVX = 1",
        model: { type: "base" },
        params: { model: "models/ggml-base.en.bin", language: "en", translate: false },
        result: { language: "en" },
        transcription: [
          {
            timestamps: { from: "00:00:00,000", to: "00:00:02,000" },
            offsets: { from: 0, to: 2000 },
            text: " Hello, world's end.",
            tokens: [tok("[_BEG_]", 0, 0, 0.99), tok(" Hello", 100, 480, 0.9), tok(",", 480, 500, 0.8), tok(" world", 600, 900, 0.95), tok("'s", 900, 1000, 0.85), tok(" end", 1100, 1400, 0.9), tok(".", 1400, 1450, 0.9), tok("[_TT_100]", 2000, 2000, 0.5)],
          },
        ],
      },
      audio,
    );
    expect(t).toMatchObject({ provider: "whisper-cpp", language: "en" });
    expect(t.words.map((w) => [w.text, w.start, w.end, w.confidence])).toEqual([["Hello,", 0.1, 0.5, 0.85], ["world's", 0.6, 1, 0.9], ["end.", 1.1, 1.45, 0.9]]);
  });

  it("reads OpenAI verbose_json words, segment words, and segments without words", () => {
    const words = importSpeechJson({ task: "transcribe", language: "english", duration: 2, text: "Hi there", words: [{ word: "Hi", start: 0, end: 0.3 }, { word: "there", start: 0.4, end: 0.8 }] }, audio);
    expect(words).toMatchObject({ provider: "openai-whisper", language: "english" });
    expect(words.words.map((w) => w.text)).toEqual(["Hi", "there"]);
    const segmentWords = importSpeechJson({ segments: [{ id: 0, start: 0, end: 1, text: " Hi there", words: [{ word: " Hi", start: 0, end: 0.3 }, { word: " there", start: 0.4, end: 0.8 }] }] }, audio);
    expect(segmentWords.words.map((w) => [w.text, w.start])).toEqual([["Hi", 0], ["there", 0.4]]);
    const segmentsOnly = importSpeechJson({ segments: [{ start: 1, end: 2, text: "one two" }] }, audio);
    expect(segmentsOnly.words.map((w) => [w.text, w.start, w.timing])).toEqual([["one", 1, "interpolated"], ["two", 1.5, "interpolated"]]);
    expect(segmentsOnly.notes?.[0]).toMatch(/segment times/);
  });

  it("reads a plain word list, as a text-to-speech alignment when the caller says so", () => {
    const list = [{ text: "Hey", start: 0, end: 0.2 }, { text: "you", start: 0.3, end: 0.5 }];
    expect(importSpeechJson(list, audio).provider).toBe("imported");
    expect(importSpeechJson({ words: list }, audio, { provider: "tts-alignment" }).provider).toBe("tts-alignment");
  });

  it("reads its own format with the audio it is given", () => {
    const own = importSpeechJson([{ text: "Hey", start: 0, end: 0.2 }], audio);
    const again = importSpeechJson(JSON.stringify(own), { path: "other.wav", duration: 9 });
    expect(again).toEqual({ ...own, audio: { path: "other.wav", duration: 9 } });
  });

  it("explains unknown shapes and bad JSON", () => {
    expect(() => importSpeechJson({ foo: 1 }, audio)).toThrow(/Unrecognised transcript \(an object with keys foo\)/);
    expect(() => importSpeechJson("{nope", audio)).toThrow(/not valid JSON/);
    expect(() => importSpeechJson({ words: [{ text: " ", start: 0, end: 1, type: "spacing" }] }, audio)).toThrow(/no timed words/);
  });
});

describe("voice activity and validation", () => {
  it("finds the voiced regions of a file", async () => {
    const regions = await voicedRegions(tones);
    expect(regions.length).toBe(3);
    regions.forEach(([a, b], k) => {
      expect(Math.abs(a - TONES[k]![0])).toBeLessThan(0.02);
      expect(Math.abs(b - TONES[k]![1])).toBeLessThan(0.02);
    });
  });

  it("joins short gaps and drops short bursts in samples", () => {
    const rate = 16000;
    const s = new Float32Array(rate * 2);
    const on = (a: number, b: number) => {
      for (let i = Math.round(a * rate); i < Math.round(b * rate); i++) s[i] = 0.3 * Math.sin((2 * Math.PI * 300 * i) / rate);
    };
    on(0.2, 0.6);
    on(0.65, 1.0); // a 50 ms gap: one region
    on(1.5, 1.52); // a 20 ms click: dropped
    const regions = voicedRegionsFromSamples(s, rate);
    expect(regions.length).toBe(1);
    expect(regions[0]![0]).toBeCloseTo(0.2, 1);
    expect(regions[0]![1]).toBeCloseTo(1.0, 1);
  });

  it("passes words that sit on the tones", async () => {
    const t = importSpeechJson(TONES.map(([start, end], k) => ({ text: ["one", "two", "three"][k]!, start, end })), { path: tones, duration: 4 });
    const v = await validateSpeechTimeline(t, tones);
    expect(v).toMatchObject({ ok: true, words_in_silence: [], voiced_without_words: [], out_of_range: [], non_monotonic: [] });
    expect(v.coverage).toBeGreaterThan(0.95);
    expect(Math.abs(v.median_onset_offset_ms!)).toBeLessThanOrEqual(15);
  });

  it("fails words moved into the silence", async () => {
    const shifted = importSpeechJson([{ text: "one", start: 1.1, end: 1.4 }, { text: "two", start: 2.4, end: 2.9 }, { text: "three", start: 3.5, end: 3.9 }], { path: tones, duration: 4 });
    const v = await validateSpeechTimeline(shifted, tones);
    expect(v.ok).toBe(false);
    expect(v.words_in_silence).toEqual([0, 1, 2]);
    expect(v.coverage).toBeLessThan(0.2);
    expect(v.voiced_without_words.length).toBeGreaterThanOrEqual(2);
    expect(v.notes.join(" ")).toMatch(/3 of 3 words lie in silence/);
  });

  it("reports words out of range and out of order", async () => {
    const bad = importSpeechJson([{ text: "a", start: 3.0, end: 3.4 }, { text: "b", start: 0.5, end: 1.0 }, { text: "c", start: 4.5, end: 4.8 }], { path: tones, duration: 4 });
    const v = await validateSpeechTimeline(bad, tones);
    expect(v).toMatchObject({ ok: false, out_of_range: [2], non_monotonic: [1] });
  });

  it("estimates a script over the voiced audio and labels it", async () => {
    const t = await estimateSpeechTimeline("one two three", tones, { audioPath: "assets/tones.wav" });
    expect(t).toMatchObject({ provider: "energy-estimate", timing: "estimated", audio: { path: "assets/tones.wav" } });
    expect(t.audio.duration).toBeCloseTo(4, 1);
    t.words.forEach((w, k) => {
      expect(w.timing).toBe("interpolated");
      expect(w.start).toBeGreaterThanOrEqual(TONES[k]![0] - 0.02);
      expect(w.end).toBeLessThanOrEqual(TONES[k]![1] + 0.02);
    });
    expect(t.notes?.[0]).toMatch(/must be labelled estimated/);
    const v = await validateSpeechTimeline(t, tones);
    expect(v.ok).toBe(true);
    expect(v.notes.at(-1)).toMatch(/estimated/);
  });
});

describe("storage and whisper", () => {
  it("saves and loads creative/speech/<id>.json inside the project", async () => {
    const project = await mkdtemp(path.join(os.tmpdir(), "layerstage-speech-project-"));
    try {
      const t = importSpeechJson([{ text: "Hey", start: 0, end: 0.2 }], audio);
      const file = await saveSpeechTimeline(project, "voice-1", t);
      expect(file.split(path.sep).slice(-3)).toEqual(["creative", "speech", "voice-1.json"]);
      expect(await loadSpeechTimeline(project, "voice-1")).toEqual(t);
      await expect(saveSpeechTimeline(project, "../escape", t)).rejects.toThrow(/Invalid speech timeline id/);
      await expect(loadSpeechTimeline(project, "missing")).rejects.toThrow(/No speech timeline "missing"/);
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });

  it("says clearly when there is no whisper model", async () => {
    const saved = process.env.LAYERSTAGE_WHISPER_MODEL;
    delete process.env.LAYERSTAGE_WHISPER_MODEL;
    try {
      await expect(transcribeWithWhisper(tones)).rejects.toThrow(NO_WHISPER_MODEL);
      await expect(transcribeWithWhisper(tones, { model: path.join(dir, "ggml-missing.bin") })).rejects.toThrow(/was not found.*does not download models/);
    } finally {
      if (saved !== undefined) process.env.LAYERSTAGE_WHISPER_MODEL = saved;
    }
  });
});
