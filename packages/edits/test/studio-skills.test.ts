import { describe, expect, it } from "vitest";
import { CAPTION_FUNCTION_WORDS, QUALITY_LIMITS, STUDIO_SKILLS, STUDIO_SKILL_IDS, STUDIO_TOOL_NAMES, isStudioSkillId, skillPlaybook, skillsSummary, studioSkill } from "../src/studio-skills.ts";
import { DEFAULT_MAX_HOLD } from "../src/subshots.ts";

const tools = new Set<string>(STUDIO_TOOL_NAMES);

describe("studio skills", () => {
  it("has the eleven specialists in order, each complete", () => {
    expect(STUDIO_SKILLS.map((s) => s.id)).toEqual(["director", "reference", "research", "story", "cut", "look", "motion", "caption", "sound", "poster", "quality", "you"]);
    expect([...STUDIO_SKILL_IDS]).toEqual(STUDIO_SKILLS.map((s) => s.id));
    for (const s of STUDIO_SKILLS) {
      expect(s.name.length, s.id).toBeGreaterThan(2);
      expect(s.job, s.id).not.toMatch(/\n/);
      expect(s.use_when.length, s.id).toBeGreaterThan(0);
      expect(s.inputs.length, s.id).toBeGreaterThan(0);
      expect(s.steps.length, s.id).toBeGreaterThanOrEqual(5);
      expect(s.steps.length, s.id).toBeLessThanOrEqual(9);
      expect(s.quality_bar.length, s.id).toBeGreaterThan(0);
      expect(s.hands_off_to.length, s.id).toBeGreaterThan(0);
      expect(s.hands_off_to, s.id).not.toContain(s.id);
      for (const h of s.hands_off_to) expect(isStudioSkillId(h), `${s.id} -> ${h}`).toBe(true);
    }
  });

  it("names only real LayerStage tools, and every step names one of its skill's tools", () => {
    for (const s of STUDIO_SKILLS) {
      for (const t of s.tools) expect(tools.has(t), `${s.id}: ${t}`).toBe(true);
      for (const step of s.steps) expect(s.tools.some((t) => step.includes(t)), `${s.id}: "${step}"`).toBe(true);
      for (const q of s.quality_bar) expect(tools.has(q.measured_by), `${s.id}: ${q.measured_by}`).toBe(true);
    }
    // The fast path and the Quality Director are reachable from the playbooks.
    const named = new Set(STUDIO_SKILLS.flatMap((s) => s.tools));
    for (const t of ["studio_templates", "studio_reel_plan", "studio_reel_build", "speech_cut_plan", "cut_apply", "green_screen_key", "look_match", "music_bed", "studio_quality_review", "studio_skills"]) expect(named.has(t as never), t).toBe(true);
  });

  it("has a measurable quality bar with numbers", () => {
    for (const s of STUDIO_SKILLS)
      for (const q of s.quality_bar) {
        const numbers = [q.limit.min, q.limit.max].filter((v): v is number => typeof v === "number");
        expect(numbers.length, `${s.id}: ${q.check}`).toBeGreaterThan(0);
        for (const v of numbers) expect(Number.isFinite(v)).toBe(true);
        expect(q.limit.unit.length).toBeGreaterThan(0);
        expect(q.threshold, `${s.id}: ${q.check}`).toMatch(/\d/);
      }
    const all = STUDIO_SKILLS.flatMap((s) => s.quality_bar);
    const find = (re: RegExp) => all.find((q) => re.test(q.check));
    expect(find(/picture does not change/)?.limit.max).toBe(1.4);
    expect(find(/Caption start/)?.limit.max).toBe(80);
    expect(find(/sound effect's measured hit/)?.limit.max).toBe(1);
    expect(find(/Music under the voice/)?.limit).toMatchObject({ min: 8, max: 12, unit: "dB" });
    expect(find(/Nearly empty frames/)?.threshold).toMatch(/^none/);
    expect(find(/reading speed/)?.limit.max).toBe(17);
    expect(QUALITY_LIMITS.max_hold).toEqual(DEFAULT_MAX_HOLD);
    expect(CAPTION_FUNCTION_WORDS.has("the") && CAPTION_FUNCTION_WORDS.has("by") && !CAPTION_FUNCTION_WORDS.has("video")).toBe(true);
  });

  it("writes a playbook as markdown and a short summary", () => {
    const md = skillPlaybook("caption");
    expect(md).toMatch(/^# Caption and Subject Composer \(caption\)/);
    expect(md).toMatch(/## Steps\n1\. /);
    expect(md).toMatch(/within 80 ms \(measured by `studio_quality_review`\)/);
    expect(md).toMatch(/## Hands off to\nAudio Producer \(sound\), Quality Director \(quality\)/);
    expect(studioSkill("cut")?.name).toBe("Cut Editor");
    expect(() => skillPlaybook("colour")).toThrow(/Unknown studio skill/);
    const summary = skillsSummary().split("\n");
    expect(summary.length).toBeLessThanOrEqual(STUDIO_SKILLS.length + 1);
    for (const s of STUDIO_SKILLS) expect(summary.some((l) => l.startsWith(`- ${s.id}: ${s.name}.`)), s.id).toBe(true);
  });
});
