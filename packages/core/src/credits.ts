/**
 * AI disclosure: who made a composition. Exports carry this as a
 * machine-readable note ("Created with LayerStage, AI-assisted by Claude
 * Code"), and the editor shows it before export.
 *
 * Two sources, both recorded by the app itself, never claimed by the content:
 * - node provenance (`agent` or `ai_reconstructed`) for layers an AI made;
 * - the project history log, one entry per accepted patch with its actor, for
 *   layers an AI changed later.
 */
import { findComposition } from "./query.ts";
import type { Project } from "./schema.ts";

/** One accepted patch, as appended to the project's history.jsonl. */
export interface HistoryEntry {
  revision: number;
  /** Who applied it: "desktop-editor", "import", "mcp:<client name>", "demo-assistant", ... */
  actor: string;
  message?: string;
  /** ISO time. */
  at: string;
  /** Nodes added or changed. */
  nodes: string[];
  /** Compositions whose output may differ. */
  compositions: string[];
}

export interface Credits {
  composition_id: string;
  ai_involved: boolean;
  /** Display names of the AI agents involved, for example ["Claude Code"]. */
  agents: string[];
  /** Layers created by an AI. */
  ai_created: string[];
  /** Layers created by a person and later changed by an AI. */
  ai_edited: string[];
  /** One line for file metadata and the editor. */
  text: string;
}

export const APP_CREDIT = "Created with LayerStage";

/** True for actors that are AI agents rather than a person or the app itself. */
export function isAgentActor(actor: string | undefined): boolean {
  if (!actor) return false;
  return /^(mcp|agent)([:-]|$)/i.test(actor) || actor === "demo-assistant";
}

const KNOWN_AGENTS: [RegExp, string][] = [
  [/claude/i, "Claude"],
  [/codex/i, "Codex"],
  [/gemini/i, "Gemini"],
  [/copilot/i, "GitHub Copilot"],
  [/cursor/i, "Cursor"],
  [/demo-assistant/i, "the LayerStage demo assistant"],
];

/** Readable name for an agent actor or provenance entry. */
export function agentName(raw: string | undefined): string {
  if (!raw) return "an AI agent";
  // Models used through an API key: "gpt-4.1 via OpenAI", recorded as the model and provider the person chose.
  const via = /^(?:mcp:)?(.{1,60}? via .{1,40})$/.exec(raw);
  if (via) return via[1]!;
  if (/claude[-_ ]?code/i.test(raw)) return "Claude Code";
  for (const [re, name] of KNOWN_AGENTS) if (re.test(raw)) return name;
  const rest = raw.replace(/^(mcp|agent)[:-]?/i, "").trim();
  return rest && !/^(agent|mcp-agent)$/i.test(rest) ? rest.slice(0, 60) : "an AI agent";
}

function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Works out the AI involvement in one composition. */
export function creditsFor(project: Project, compositionId: string, history: HistoryEntry[] = []): Credits {
  const comp = findComposition(project, compositionId);
  const ids = new Set(comp?.nodes.map((n) => n.node_id) ?? []);
  const agents = new Set<string>();
  const created: string[] = [];
  for (const node of comp?.nodes ?? []) {
    const src = node.provenance.source;
    if (src === "agent" || src === "ai_reconstructed") {
      created.push(node.node_id);
      // Tool names (storyboard_create) say how, not who; they are not agent names.
      agents.add(agentName(node.provenance.actor ?? node.provenance.model));
    }
  }
  const edited = new Set<string>();
  let compositionTouched = false;
  for (const entry of history) {
    if (!isAgentActor(entry.actor)) continue;
    const touchedHere = entry.compositions.includes(compositionId);
    const nodesHere = entry.nodes.filter((id) => ids.has(id));
    if (!touchedHere && nodesHere.length === 0) continue;
    compositionTouched = true;
    agents.add(agentName(entry.actor));
    for (const id of nodesHere) if (!created.includes(id)) edited.add(id);
  }
  // Keep the generic name only when nothing better is known.
  if (agents.size > 1) agents.delete("an AI agent");
  const names = [...agents].sort();
  const ai = created.length > 0 || edited.size > 0 || compositionTouched;
  const parts: string[] = [];
  if (created.length) parts.push(`${created.length} layer${created.length === 1 ? "" : "s"} generated`);
  if (edited.size) parts.push(`${edited.size} edited`);
  const text = ai ? `${APP_CREDIT}. AI-assisted by ${list(names)}${parts.length ? ` (${parts.join(", ")})` : ""}.` : `${APP_CREDIT}.`;
  return { composition_id: compositionId, ai_involved: ai, agents: names, ai_created: created, ai_edited: [...edited], text };
}

/** Parses history.jsonl text, skipping lines that are not valid entries. */
export function parseHistory(text: string): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as Partial<HistoryEntry>;
      if (typeof e.revision === "number" && typeof e.actor === "string" && Array.isArray(e.nodes) && Array.isArray(e.compositions)) {
        out.push({ revision: e.revision, actor: e.actor, at: String(e.at ?? ""), nodes: e.nodes.map(String), compositions: e.compositions.map(String), ...(e.message ? { message: String(e.message) } : {}) });
      }
    } catch {
      // A torn last line from a crash: ignore it.
    }
  }
  return out;
}
