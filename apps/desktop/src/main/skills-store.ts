/**
 * Skills the person adds (SKILL.md files), kept in the app's user data
 * folder, plus LayerStage's own built-in skill. Enabled skills go into every
 * agent's first message. A skill can also be installed into Claude Code's own
 * skills folder (~/.claude/skills/<name>/SKILL.md) with one click.
 */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { formatSkill, parseSkill, type Skill } from "@layerstage/agents";
import builtinSkillText from "../../../../skills/layerstage/SKILL.md?raw";
import type { SkillInfo } from "../shared/api.ts";

const BUILTIN = parseSkill(builtinSkillText, "layerstage");
const MAX_SKILLS = 50;

export class SkillStore {
  private readonly dir: string;
  private readonly stateFile: string;

  constructor(userData: string) {
    this.dir = path.join(userData, "skills");
    this.stateFile = path.join(userData, "skills.json");
  }

  private async disabled(): Promise<Set<string>> {
    try {
      const parsed = JSON.parse(await readFile(this.stateFile, "utf8")) as { disabled?: unknown };
      return new Set(Array.isArray(parsed.disabled) ? parsed.disabled.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  }

  private async own(): Promise<Skill[]> {
    let files: string[] = [];
    try {
      files = (await readdir(this.dir)).filter((f) => f.endsWith(".md")).sort();
    } catch {
      return [];
    }
    const out: Skill[] = [];
    for (const f of files) {
      try {
        out.push(parseSkill(await readFile(path.join(this.dir, f), "utf8"), f.replace(/\.md$/, "")));
      } catch {
        // An unreadable file: skip it rather than break every agent.
      }
    }
    return out;
  }

  async list(): Promise<SkillInfo[]> {
    const off = await this.disabled();
    const toInfo = (s: Skill, builtin: boolean): SkillInfo => ({ name: s.name, description: s.description, body: s.body, builtin, enabled: !off.has(s.name) });
    return [toInfo(BUILTIN, true), ...(await this.own()).filter((s) => s.name !== BUILTIN.name).map((s) => toInfo(s, false))];
  }

  /** The skills every agent gets. */
  async enabled(): Promise<Skill[]> {
    return (await this.list()).filter((s) => s.enabled).map(({ name, description, body }) => ({ name, description, body }));
  }

  /** Adds or replaces a skill from SKILL.md text. */
  async add(text: string, fallbackName?: string): Promise<SkillInfo> {
    if (typeof text !== "string") throw new Error("Invalid skill");
    const skill = parseSkill(text, fallbackName ? path.basename(fallbackName).replace(/\.md$/i, "") : "skill");
    if (skill.name === BUILTIN.name) throw new Error(`"${BUILTIN.name}" is the built-in skill. Give yours another name.`);
    await mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, `${skill.name}.md`);
    const exists = await stat(file).then(() => true, () => false);
    if (!exists && (await this.own()).length >= MAX_SKILLS) throw new Error(`At most ${MAX_SKILLS} skills`);
    await writeFile(file, formatSkill(skill));
    return { ...skill, builtin: false, enabled: !(await this.disabled()).has(skill.name) };
  }

  async remove(name: string) {
    if (!/^[a-z0-9-]{1,64}$/.test(name) || name === BUILTIN.name) throw new Error("This skill cannot be removed");
    await rm(path.join(this.dir, `${name}.md`), { force: true });
  }

  async setEnabled(name: string, enabled: boolean) {
    const off = await this.disabled();
    if (enabled) off.delete(name);
    else off.add(name);
    await mkdir(path.dirname(this.stateFile), { recursive: true });
    await writeFile(this.stateFile, JSON.stringify({ disabled: [...off] }, null, 2));
  }

  /** Writes the skill to ~/.claude/skills/<name>/SKILL.md, keeping a backup of a different existing file. */
  async installInClaudeCode(name: string): Promise<string> {
    const skill = (await this.list()).find((s) => s.name === name);
    if (!skill) throw new Error("Unknown skill");
    const target = path.join(os.homedir(), ".claude", "skills", skill.name, "SKILL.md");
    await mkdir(path.dirname(target), { recursive: true });
    const text = formatSkill(skill);
    const previous = await readFile(target, "utf8").catch(() => undefined);
    if (previous !== undefined && previous !== text) await rename(target, `${target}.backup-${Date.now()}`);
    await writeFile(target, text);
    return target;
  }
}
