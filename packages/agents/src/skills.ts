/**
 * Skills: instruction files in the SKILL.md format (YAML front matter with
 * `name` and `description`, then markdown) that people add to LayerStage.
 * Every agent started from LayerStage gets the enabled skills with its first
 * message, so a skill such as "our brand voice" or "make 9:16 ads like this"
 * applies to Claude Code, Codex and OpenAI-compatible models alike.
 */

export interface Skill {
  /** Lowercase id, also the folder name when installed into Claude Code. */
  name: string;
  description: string;
  /** The markdown instructions after the front matter. */
  body: string;
}

export const MAX_SKILL_BYTES = 64 * 1024;
/** All enabled skills together, so they cannot crowd out the conversation. */
export const MAX_SKILLS_TOTAL = 48 * 1024;

export class SkillError extends Error {
  override name = "SkillError";
}

const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);

/**
 * Reads a SKILL.md text. Front matter is optional: without it, the first
 * "# Heading" becomes the name and the first paragraph the description.
 */
export function parseSkill(text: string, fallbackName = "skill"): Skill {
  if (new TextEncoder().encode(text).length > MAX_SKILL_BYTES) throw new SkillError(`A skill can be at most ${MAX_SKILL_BYTES / 1024} KB`);
  const normalized = text.replace(/\r\n/g, "\n").replace(/^\uFEFF/, "");
  let name = "";
  let description = "";
  let body = normalized;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  if (fm) {
    body = normalized.slice(fm[0].length);
    for (const line of fm[1]!.split("\n")) {
      const m = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(line);
      if (!m) continue;
      const value = m[2]!.trim().replace(/^(["'])(.*)\1$/, "$2");
      if (m[1] === "name") name = value;
      if (m[1] === "description") description = value;
    }
  }
  if (!name) name = /^#\s+(.+)$/m.exec(body)?.[1] ?? fallbackName;
  if (!description) description = body.split(/\n\s*\n/).map((p) => p.replace(/^#.*$/gm, "").trim()).find(Boolean)?.slice(0, 300) ?? "";
  const id = slug(name);
  if (!id) throw new SkillError("The skill needs a name (a `name:` line in the front matter or a # heading)");
  if (!body.trim()) throw new SkillError("The skill has no instructions");
  return { name: id, description: description.slice(0, 500), body: body.trim() };
}

/** SKILL.md text for a skill, for installing it into Claude Code. */
export function formatSkill(skill: Skill): string {
  const esc = (s: string) => (/[:#"']/.test(s) ? JSON.stringify(s) : s);
  return `---\nname: ${skill.name}\ndescription: ${esc(skill.description)}\n---\n\n${skill.body}\n`;
}

/** The part of the agent's first message that lists the enabled skills. */
export function skillsInstructions(skills: Skill[]): string {
  if (skills.length === 0) return "";
  const parts: string[] = ["", "The person added these skills. Follow them when they apply:"];
  let used = 0;
  for (const s of skills) {
    const block = `\n## Skill: ${s.name}\n${s.description ? `When to use: ${s.description}\n` : ""}\n${s.body}\n`;
    if (used + block.length > MAX_SKILLS_TOTAL) {
      parts.push(`\n(Skill "${s.name}" and any after it were left out: the skills are longer than ${MAX_SKILLS_TOTAL / 1024} KB together.)`);
      break;
    }
    parts.push(block);
    used += block.length;
  }
  return parts.join("\n");
}
