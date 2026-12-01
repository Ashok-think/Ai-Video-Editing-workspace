import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ProjectStore } from "@layerstage/engine";
import { TICKS_PER_SECOND, type SpeechTimeline } from "@layerstage/core";

const routes = vi.hoisted(() => ({
  resourceStatus: vi.fn(), detectExtras: vi.fn(), transcribeWithWhisper: vi.fn(), transcribeLocal: vi.fn(),
  validateSpeechTimeline: vi.fn(), saveSpeechTimeline: vi.fn(), loadSpeechTimeline: vi.fn(),
}));
vi.mock("@layerstage/engine", async (original) => ({
  ...await original<typeof import("@layerstage/engine")>(), ...routes,
}));
import { MANAGED_SPEECH_RESOURCES } from "@layerstage/engine";
import { registerSpeechTools } from "../src/speech-tools.ts";

type Result = { content: { text: string }[]; isError?: boolean };
type Tool = { schema: { parse: (input: unknown) => unknown }; invoke: (input: unknown) => Promise<Result> };
function tools() {
  const registered = new Map<string, Tool>();
  const server = {
    registerTool(name: string, config: { inputSchema: Tool["schema"] }, invoke: Tool["invoke"]) {
      registered.set(name, { schema: config.inputSchema, invoke });
    },
  } as unknown as McpServer;
  const store = {
    dir: "C:/test-project",
    reload: async () => ({ assets: { voice: { kind: "audio", path: "assets/voice.wav", duration: 3 * TICKS_PER_SECOND } } }),
    assetPath: async () => "C:/test-project/assets/voice.wav",
  } as unknown as ProjectStore;
  registerSpeechTools(server, { current: async () => store });
  return async (name: string, input: unknown) => {
    const tool = registered.get(name)!;
    const result = await tool.invoke(tool.schema.parse(input));
    return { ...result, data: JSON.parse(result.content[0]!.text) };
  };
}
const timeline = (): SpeechTimeline => ({
  format: "layerstage.speech", version: 1, provider: "whisper-cpp", timing: "measured", language: "en",
  audio: { path: "assets/voice.wav", duration: 3 },
  words: "Make every story beat feel clear".split(" ").map((text, i) => ({ i, text, start: i * 0.3, end: (i + 1) * 0.3, timing: "measured" })),
  phrases: [],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("LAYERSTAGE_WHISPER_MODEL", "");
  routes.resourceStatus.mockResolvedValue({ available: true, supported: true, whisperCli: "C:/managed/whisper-cli.exe", model: "C:/managed/tiny.en.bin", model_info: { id: "tiny.en", language: "en", multilingual: false }, download: { bytes: MANAGED_SPEECH_RESOURCES.reduce((n, r) => n + r.bytes, 0), resources: MANAGED_SPEECH_RESOURCES } });
  routes.detectExtras.mockResolvedValue({ speech_to_text: false });
  routes.transcribeWithWhisper.mockResolvedValue(timeline());
  routes.transcribeLocal.mockResolvedValue({ ...timeline(), provider: "faster-whisper", language: "de" });
  routes.validateSpeechTimeline.mockResolvedValue({ ok: true, coverage: 1, words_in_silence: [], voiced_without_words: [], out_of_range: [], non_monotonic: [], notes: [] });
  routes.saveSpeechTimeline.mockResolvedValue("creative/speech/voice.json");
  routes.loadSpeechTimeline.mockResolvedValue(timeline());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("local speech tool routes", () => {
  it("exposes exact optional sources on status, and refuses an unconfirmed install without network or project work", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const call = tools();
    const status = await call("speech_setup", {});
    expect(status.data).toMatchObject({ available: true, model_info: { language: "en", multilingual: false }, download: { bytes: 86_633_355 } });
    expect(status.data.download.resources).toEqual(MANAGED_SPEECH_RESOURCES);
    const denied = await call("speech_setup", { operation: "install" });
    expect(denied.isError).toBe(true);
    expect(denied.data.error).toContain("confirmed_download:true");
    expect(fetch).not.toHaveBeenCalled();
    expect(routes.saveSpeechTimeline).not.toHaveBeenCalled();
  });

  it("uses the verified managed package for English, validates and saves its measured timeline", async () => {
    const result = await tools()("speech_transcribe", { audio_asset_id: "voice" });
    expect(result.isError).not.toBe(true);
    expect(result.data).toMatchObject({ ok: true, provider: "whisper-cpp", timing: "measured", validation: { ok: true } });
    expect(routes.transcribeWithWhisper).toHaveBeenCalledWith("C:/test-project/assets/voice.wav", expect.objectContaining({ model: "C:/managed/tiny.en.bin", cli: "C:/managed/whisper-cli.exe", language: "en" }));
    expect(routes.detectExtras).not.toHaveBeenCalled();
    expect(routes.validateSpeechTimeline).toHaveBeenCalledTimes(1);
    expect(routes.saveSpeechTimeline).toHaveBeenCalledTimes(1);
  });

  it("keeps an existing multilingual provider usable alongside English-only managed resources", async () => {
    routes.detectExtras.mockResolvedValue({ speech_to_text: true });
    const result = await tools()("speech_transcribe", { audio_asset_id: "voice", language: "de" });
    expect(result.data).toMatchObject({ ok: true, provider: "faster-whisper", language: "de" });
    expect(routes.transcribeLocal).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ language: "de" }));
    expect(routes.transcribeWithWhisper).not.toHaveBeenCalled();
  });

  it("reports an unsupported requested language without silently transcribing it as English", async () => {
    const result = await tools()("speech_transcribe", { audio_asset_id: "voice", language: "hi" });
    expect(result.isError).toBe(true);
    expect(result.data.error).toContain("supports English");
    expect(routes.transcribeWithWhisper).not.toHaveBeenCalled();
    expect(routes.saveSpeechTimeline).not.toHaveBeenCalled();
  });

  it("honours the explicitly configured model before other installed providers", async () => {
    vi.stubEnv("LAYERSTAGE_WHISPER_MODEL", "C:/models/multilingual.bin");
    routes.detectExtras.mockResolvedValue({ speech_to_text: true });
    const result = await tools()("speech_transcribe", { audio_asset_id: "voice", language: "fr" });
    expect(result.isError).not.toBe(true);
    expect(routes.resourceStatus).not.toHaveBeenCalled();
    expect(routes.detectExtras).not.toHaveBeenCalled();
    expect(routes.transcribeWithWhisper).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ language: "fr" }));
  });

  it("keeps a spoken phrase readable by default, with editable overrides and valid captions_add guidance", async () => {
    const call = tools();
    const defaults = await call("speech_captions", { timeline_id: "voice" });
    expect(defaults.data.chunks).toHaveLength(1);
    expect(defaults.data.chunks[0].text).toBe("Make every story beat feel clear");
    expect(defaults.data.how_to_use).toContain("words_per_caption 5");
    const words = await call("speech_captions", { timeline_id: "voice", max_words: 1, min_duration: 0 });
    expect(words.data.chunks).toHaveLength(6);
    const extended = await call("speech_captions", { timeline_id: "voice", max_words: 8 });
    expect(extended.data.how_to_use).toContain("words_per_caption 6");
  });
});
