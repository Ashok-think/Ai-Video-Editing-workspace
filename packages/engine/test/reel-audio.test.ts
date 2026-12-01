import { describe, expect, it } from "vitest";
import { planReelMusicGain } from "../src/reel-audio.ts";

const rate = 24000;
const tone = (amplitude: number, frequency: number) => Float32Array.from({ length: rate }, (_, i) => amplitude * Math.sin(2 * Math.PI * frequency * i / rate));
const ratio = (voice: Float32Array, music: Float32Array, gain: number) => {
  const power = (samples: Float32Array) => samples.reduce((sum, x) => sum + x * x, 0);
  return 10 * Math.log10(power(voice) / (power(music) * gain * gain));
};
describe("measured Studio music balance", () => {
  it("matches speech balance for differently mastered source music instead of using one fixed gain", () => {
    const voice = tone(0.15, 440), quiet = tone(0.04, 120), loud = tone(0.4, 120);
    const a = planReelMusicGain(voice, quiet, voice, rate);
    const b = planReelMusicGain(voice, loud, voice, rate);
    expect(a.volume / b.volume).toBeCloseTo(10, 1);
    expect(Math.abs(ratio(voice, quiet, a.volume) - 10)).toBeLessThan(0.02);
    expect(Math.abs(ratio(voice, loud, b.volume) - 10)).toBeLessThan(0.02);
    expect(a.predicted_sample_peak_dbfs).toBeLessThan(-1.5);
    expect(b.limited_by).toEqual([]);
  });
  it("excludes silent narration windows from the RMS target and accounts for already applied ducking", () => {
    const voice = tone(0.15, 440), music = tone(0.2, 120);
    for (let i = 0; i < rate / 2; i++) voice[i] = 0;
    const ducked = music.map((x) => x * 0.4);
    const normal = planReelMusicGain(voice, music, voice, rate);
    const duck = planReelMusicGain(voice, ducked, voice, rate);
    expect(normal.voiced_windows).toBe(10);
    expect(duck.volume / normal.volume).toBeCloseTo(2.5, 2);
    expect(duck.predicted_under_voice_db).toBeCloseTo(10, 2);
  });
  it("caps music at the combined voice/effects sample headroom and reports the resulting balance tradeoff", () => {
    const voice = new Float32Array(rate).fill(0.1), music = new Float32Array(rate).fill(0.1), base = voice.slice();
    base[1000] = 0.83;
    const plan = planReelMusicGain(voice, music, base, rate);
    expect(plan.volume).toBeLessThan(plan.desired_volume);
    expect(plan.predicted_sample_peak_dbfs).toBeLessThanOrEqual(-1.5);
    expect(plan.limited_by.join(" ")).toContain("voice/effects overlap");
    expect(plan.predicted_under_voice_db).toBeGreaterThan(10);
    expect(base[1000]).toBeCloseTo(0.83); // Voice/effects are never altered to make a metric pass.
  });
  it("enforces the editable gain ceiling and never invents a balance for silent or invalid input", () => {
    const voice = tone(0.1, 440), music = tone(0.0001, 120);
    const limited = planReelMusicGain(voice, music, voice, rate);
    expect(limited.volume).toBe(2);
    expect(limited.limited_by.join(" ")).toContain("editable track limit");
    expect(planReelMusicGain(new Float32Array(rate), music, new Float32Array(rate), rate).volume).toBe(0);
    expect(() => planReelMusicGain(voice, new Float32Array([NaN]), voice, rate)).toThrow("invalid audio samples");
  });
});
