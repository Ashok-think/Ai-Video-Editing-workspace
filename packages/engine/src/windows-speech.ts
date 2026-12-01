/** Windows narration using installed desktop voices and native word-boundary events. */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";

export interface WindowsVoice {
  name: string;
  language: string;
  gender: string;
}

export interface WindowsSpeechStatus {
  available: boolean;
  voices: WindowsVoice[];
  default_voice?: string;
  reason?: string;
}

export interface WindowsWordEvent {
  position: number;
  count: number;
  start: number;
}

export interface WindowsSpeechWord {
  text: string;
  start: number;
  end: number;
  char_start: number;
  char_length: number;
}

export interface WindowsNarration {
  file: string;
  seconds: number;
  words: WindowsSpeechWord[];
  voice: string;
  provider: "windows-sapi";
  timing: "measured";
  timing_source: "sapi-word-events";
  audio_format: { sample_rate: number; channels: 1; bits: 16; source: "voice-supported" | "stock-16k-fallback" };
  license: string;
}

// Fixed program only. Text, paths and voice names arrive through JSON on stdin.
// C# event handlers avoid PowerShell callbacks failing on SAPI's worker threads.
// The embedded helper is included in CLI, MCP and Electron bundles automatically.
const HELPER = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try {
  Add-Type -AssemblyName System.Speech
  Add-Type -ReferencedAssemblies @([System.Speech.Synthesis.SpeechSynthesizer].Assembly.Location) -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Speech.Synthesis;
using System.Speech.AudioFormat;
public class LayerStageVoice {
  public string name { get; set; }
  public string language { get; set; }
  public string gender { get; set; }
}
public class LayerStageWordEvent {
  public int position { get; set; }
  public int count { get; set; }
  public double start { get; set; }
}
public class LayerStageSpeechResult {
  public string voice { get; set; }
  public LayerStageWordEvent[] events { get; set; }
  public int sample_rate { get; set; }
  public bool native_format_reported { get; set; }
}
public static class LayerStageWindowsSpeech {
  public static LayerStageVoice[] Voices() {
    var result = new List<LayerStageVoice>();
    using (var synth = new SpeechSynthesizer()) {
      foreach (var installed in synth.GetInstalledVoices()) {
        if (!installed.Enabled) continue;
        var voice = installed.VoiceInfo;
        result.Add(new LayerStageVoice { name = voice.Name, language = voice.Culture.Name, gender = voice.Gender.ToString() });
      }
    }
    return result.ToArray();
  }
  public static string DefaultVoice() {
    using (var synth = new SpeechSynthesizer()) { return synth.Voice.Name; }
  }
  public static LayerStageSpeechResult Speak(string text, string file, string voice, int rate) {
    var events = new List<LayerStageWordEvent>();
    string actualVoice;
    SpeechAudioFormatInfo selectedFormat = null;
    bool nativeFormatReported = false;
    using (var synth = new SpeechSynthesizer()) {
      if (!String.IsNullOrWhiteSpace(voice)) synth.SelectVoice(voice);
      actualVoice = synth.Voice.Name;
      synth.Rate = rate;
      // Prefer a format declared by this voice. Stock desktop voices can return
      // no formats; their 16 kHz fallback must still pass raw event-range checks.
      foreach (var format in synth.Voice.SupportedAudioFormats) {
        if (format.EncodingFormat == EncodingFormat.Pcm && format.BitsPerSample == 16 && format.ChannelCount == 1) {
          selectedFormat = format;
          nativeFormatReported = true;
          break;
        }
      }
      if (selectedFormat == null) selectedFormat = new SpeechAudioFormatInfo(16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono);
      synth.SetOutputToWaveFile(file, selectedFormat);
      synth.SpeakProgress += delegate(object sender, SpeakProgressEventArgs e) {
        lock (events) { events.Add(new LayerStageWordEvent { position = e.CharacterPosition, count = e.CharacterCount, start = e.AudioPosition.TotalSeconds }); }
      };
      synth.Speak(text);
      synth.SetOutputToNull();
    }
    lock (events) { return new LayerStageSpeechResult { voice = actualVoice, events = events.ToArray(), sample_rate = selectedFormat.SamplesPerSecond, native_format_reported = nativeFormatReported }; }
  }
}
'@
  $inputData = [Console]::In.ReadToEnd() | ConvertFrom-Json
  if ($inputData.action -eq 'probe') {
    $voices = @([LayerStageWindowsSpeech]::Voices())
    if ($voices.Count -eq 0) { throw 'No enabled Windows desktop speech voices are installed.' }
    $result = @{ available = $true; voices = $voices; default_voice = [LayerStageWindowsSpeech]::DefaultVoice() }
  } elseif ($inputData.action -eq 'speak') {
    $result = [LayerStageWindowsSpeech]::Speak([string]$inputData.text, [string]$inputData.file, [string]$inputData.voice, [int]$inputData.rate)
  } else { throw 'Unknown Windows speech action.' }
  [Console]::Out.WriteLine(($result | ConvertTo-Json -Depth 8 -Compress))
} catch {
  [Console]::Error.WriteLine($_.Exception.GetBaseException().Message)
  exit 1
}
`;

function powershell(): string | undefined {
  if (process.platform !== "win32") return undefined;
  // Windows PowerShell supplies .NET Framework's System.Speech. PowerShell Core does not.
  const system = process.env.SystemRoot ?? "C:\\Windows";
  const executable = path.join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return existsSync(executable) ? executable : undefined;
}

function runWindowsSpeech(payload: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
  const executable = powershell();
  if (!executable) return Promise.reject(new Error("Windows narration requires Windows PowerShell and an installed Windows desktop voice. No Python, API key or model download is needed."));
  return new Promise((resolve, reject) => {
    const child = execFile(executable, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(HELPER, "utf16le").toString("base64")], { windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`Windows narration failed: ${(stderr.trim() || error.message).slice(-1200)}`, { cause: error }));
        return;
      }
      try { resolve(JSON.parse(stdout.replace(/^\uFEFF/, "").trim())); }
      catch (error) { reject(new Error("Windows narration returned invalid JSON.", { cause: error })); }
    });
    child.stdin?.on("error", () => { /* Process completion reports a failed or closed pipe. */ });
    child.stdin?.end(JSON.stringify(payload), "utf8");
  });
}

/** Enumerates enabled installed voices without synthesizing, downloading or changing settings. */
export async function detectWindowsSpeech(): Promise<WindowsSpeechStatus> {
  if (!powershell()) return { available: false, voices: [], reason: "Windows PowerShell desktop speech is unavailable on this computer." };
  try {
    const status = await runWindowsSpeech({ action: "probe" }, 30_000) as WindowsSpeechStatus;
    if (!status.available || !Array.isArray(status.voices) || !status.voices.length) throw new Error("No enabled Windows desktop voices were found.");
    return status;
  } catch (error) {
    return { available: false, voices: [], reason: (error as Error).message };
  }
}

/**
 * Native word starts from SAPI audio positions, never distributed from text length.
 * End boundaries are the next measured source-word onset, or the actual WAV end.
 * Numbers expanded into several spoken words share one source span and are merged.
 */
export function windowsSpeechWords(text: string, events: readonly WindowsWordEvent[], seconds: number): WindowsSpeechWord[] {
  if (!Number.isFinite(seconds) || seconds <= 0 || !Array.isArray(events) || !events.length) throw new Error("The Windows voice returned no measured word timing. Choose another installed voice.");
  const words: WindowsSpeechWord[] = [];
  let lastEvent = -1;
  for (const event of events) {
    if (!Number.isInteger(event.position) || !Number.isInteger(event.count) || event.position < 0 || event.count <= 0 || event.position + event.count > text.length || !Number.isFinite(event.start) || event.start < 0 || event.start >= seconds || event.start < lastEvent) throw new Error(`The Windows voice returned invalid word-boundary events (character ${event.position}, length ${event.count}, audio ${event.start} s of ${seconds} s). Choose another installed voice.`);
    lastEvent = event.start;
    const previous = words.at(-1);
    if (previous && previous.char_start === event.position && previous.char_length === event.count) continue;
    if (previous && (event.position < previous.char_start + previous.char_length || event.start <= previous.start)) throw new Error("The Windows voice returned overlapping word-boundary events. Choose another installed voice.");
    const word = text.slice(event.position, event.position + event.count).trim();
    if (!word) continue;
    if (previous) previous.end = event.start;
    words.push({ text: word, start: event.start, end: seconds, char_start: event.position, char_length: event.count });
  }
  if (!words.length) throw new Error("The Windows voice returned no measured word timing. Choose another installed voice.");
  return words;
}

function wavSeconds(wav: Buffer): number {
  if (wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") throw new Error("The Windows voice did not produce a valid WAV file.");
  let byteRate = 0;
  let dataBytes = 0;
  for (let at = 12; at + 8 <= wav.length;) {
    const size = wav.readUInt32LE(at + 4);
    if (at + 8 + size > wav.length) throw new Error("The Windows voice produced an incomplete WAV file.");
    const tag = wav.toString("ascii", at, at + 4);
    if (tag === "fmt " && size >= 16) byteRate = wav.readUInt32LE(at + 16);
    if (tag === "data") dataBytes += size;
    at += 8 + size + (size % 2);
  }
  if (!byteRate || !dataBytes) throw new Error("The Windows voice produced an empty WAV file.");
  return dataBytes / byteRate;
}

/** Synthesizes privately on this Windows computer. Existing output survives any failure. */
export async function speakWindows(text: string, file: string, opts: { voice?: string; rate?: number; timeoutMs?: number } = {}): Promise<WindowsNarration> {
  if (!text.trim()) throw new Error("Windows narration needs non-empty text.");
  if (text.length > 100_000) throw new Error("Windows narration is limited to 100,000 characters per request. Split longer productions into narration segments.");
  const rate = opts.rate ?? 0;
  if (!Number.isInteger(rate) || rate < -10 || rate > 10) throw new Error("Windows narration rate must be a whole number from -10 to 10.");
  if (!powershell()) throw new Error("Windows narration is unavailable here. Use an installed Windows desktop voice or supply a narration file and measured transcript.");
  const output = path.resolve(file);
  await mkdir(path.dirname(output), { recursive: true });
  const staged = path.join(path.dirname(output), `.windows-speech-${randomUUID()}.wav`);
  try {
    const result = await runWindowsSpeech({ action: "speak", text, file: staged, voice: opts.voice ?? "", rate }, opts.timeoutMs ?? 180_000) as { voice: string; events: WindowsWordEvent[]; sample_rate: number; native_format_reported: boolean };
    const seconds = wavSeconds(await readFile(staged));
    let words: WindowsSpeechWord[];
    try { words = windowsSpeechWords(text, result.events, seconds); }
    catch (error) { throw new Error(`Windows voice "${result.voice || opts.voice || "default"}" could not provide usable measured timing: ${(error as Error).message} No timestamp scaling was applied.`, { cause: error }); }
    if (typeof result.voice !== "string" || !result.voice.trim()) throw new Error("Windows narration did not report the selected voice.");
    if (!Number.isInteger(result.sample_rate) || result.sample_rate <= 0) throw new Error(`Windows voice "${result.voice}" did not report its audio format.`);
    await rename(staged, output);
    return { file: output, seconds, words, voice: result.voice, provider: "windows-sapi", timing: "measured", timing_source: "sapi-word-events", audio_format: { sample_rate: result.sample_rate, channels: 1, bits: 16, source: result.native_format_reported ? "voice-supported" : "stock-16k-fallback" }, license: "Synthesized locally using an installed Windows voice; voice usage terms apply." };
  } finally {
    await rm(staged, { force: true });
  }
}
