/**
 * Offline demo assistant for the browser preview, where no real agent can run.
 * It is a small set of rules, not AI, and it says so in the UI. It edits the
 * project through the same patch engine and reports its steps the same way a
 * real agent connected over ACP does, so the chat UI can be tried end to end.
 */
import { summarizeProject, type PatchOp, type PatchResult, type Project } from "@layerstage/core";
import type { AgentEvent } from "@layerstage/agents/types";
import type { AgentEventEnvelope } from "../../shared/api.ts";
import { animationPreset, buildStoryboard } from "@layerstage/edits";

const COLOR_NAMES: Record<string, string> = {
  red: "#e5484d",
  orange: "#ff5a36",
  yellow: "#ffd23f",
  green: "#30a46c",
  teal: "#12a594",
  blue: "#2255ff",
  purple: "#8b5cf6",
  violet: "#8b7bff",
  pink: "#e93d82",
  black: "#111111",
  white: "#ffffff",
};

interface DemoContext {
  project(): Project;
  apply(ops: PatchOp[], message: string): Promise<PatchResult>;
  emit(event: AgentEventEnvelope): void;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runDemoTurn(prompt: string, ctx: DemoContext): Promise<void> {
  const started = Date.now();
  const emit = (e: AgentEvent) => ctx.emit({ ...e, agent: "demo" });
  emit({ type: "status", status: "working" });
  emit({ type: "tool", id: "read", title: "Read project summary", status: "in_progress", kind: "read" });
  await wait(250);
  const summary = summarizeProject(ctx.project());
  emit({ type: "tool", id: "read", title: "Read project summary", status: "completed", kind: "read" });

  const text = prompt.trim();
  const lower = text.toLowerCase();
  const replies: string[] = [];
  let step = 0;

  const run = async (title: string, ops: PatchOp[]) => {
    const id = `edit-${++step}`;
    emit({ type: "tool", id, title, status: "in_progress", kind: "edit" });
    await wait(300);
    const result = await ctx.apply(ops, title);
    emit({ type: "tool", id, title, status: result.ok ? "completed" : "failed", kind: "edit" });
    return result;
  };

  const headline = text.match(/(?:headline|title)\s*(?:to|:|=)\s*["“]?([^"”]+?)["”]?\s*$/i)?.[1];
  const variableMatch = !headline ? text.match(/(?:change|set)\s+([a-z][a-z0-9_.-]*)\s+(?:to|:)\s*["“]?([^"”]+?)["”]?\s*$/i) : null;
  const hex = text.match(/#[0-9a-f]{6}\b/i)?.[0];
  const named = Object.keys(COLOR_NAMES).find((c) => new RegExp(`\\b${c}\\b`).test(lower));
  const wantsColor = /(colou?r|brand|primary|accent)/.test(lower) && (hex || named);
  const animation = /fade in/.test(lower) ? "fade-in" : /fade out/.test(lower) ? "fade-out" : /slide/.test(lower) ? "slide-up" : /pop|bounce/.test(lower) ? "pop" : undefined;

  if (headline) {
    const r = await run("variable_set headline", [{ op: "set_variable", name: "headline", variable: { ...(ctx.project().variables.headline ?? { type: "text" }), type: "text", value: headline } }]);
    if (r.ok) replies.push(`Changed the headline to "${headline}". It is shared, so ${r.diff.affected_compositions.length} compositions updated.`);
  } else if (variableMatch && ctx.project().variables[variableMatch[1]!]) {
    const [, name, value] = variableMatch;
    const r = await run(`variable_set ${name}`, [{ op: "set_variable", name: name!, variable: { ...ctx.project().variables[name!]!, value: value! } }]);
    if (r.ok) replies.push(`Set ${name} to "${value}".`);
  }
  if (wantsColor) {
    const value = hex ?? COLOR_NAMES[named!]!;
    const r = await run("token_set brand.primary", [{ op: "set_token", name: "brand.primary", token: { type: "color", value } }]);
    if (r.ok) replies.push(`Brand primary is now ${value} in every composition.`);
  }
  // "Make a 6 second video about our summer sale: up to 50% off; free shipping; ends Sunday"
  const video = text.match(/(?:make|create|generate|build)\s+(?:an?\s+)?(?:(\d+)\s*(?:s|sec|second)s?\s+)?(?:(9:16|4:5|1:1|16:9)\s+)?(?:video|reel|promo|ad)\s+(?:about|for|on)\s+([^:]+?)(?::\s*(.+))?$/i);
  if (video) {
    const [, secs, format, topic, rest] = video;
    const points = (rest ?? "").split(/[;|]|,\s(?=[A-Za-z])/).map((s) => s.trim()).filter(Boolean).slice(0, 5);
    const title = topic!.trim().replace(/^(our|the|a|an)\s+/i, "").replace(/^./, (c) => c.toUpperCase());
    const input = { title, points: points.length ? points : ["Made with layers you can edit", "Change any text, colour or timing"], cta: "Learn more", ...(secs ? { seconds: Number(secs) } : {}), ...(format ? { format: format as "9:16" } : {}) };
    try {
      const built = buildStoryboard(ctx.project(), input);
      const r = await run(`storyboard_create "${title}"`, built.ops);
      if (r.ok) {
        replies.push(`Generated "${title}" as an editable ${input.format ?? "9:16"} video with ${built.scenes.length} scenes (${built.scenes.map((s) => s.label).join(", ")}). Every title, point and button is a real layer on the timeline: change the copy, colours, timing or animation like any other layer.`);
      }
    } catch (error) {
      replies.push(`I could not build that video: ${(error as Error).message}`);
    }
  }

  if (animation && !video) {
    const project = ctx.project();
    const reel = project.compositions.find((c) => c.kind === "video");
    const target = reel?.nodes.find((n) => n.type === "text" && "variable" in n.text && n.text.variable === "headline") ?? reel?.nodes.find((n) => n.type === "text");
    if (reel && target) {
      const r = await run(`animate ${target.name} (${animation})`, animationPreset(reel, target, animation));
      if (r.ok) replies.push(`Added a ${animation.replace("-", " ")} to "${target.name}" in ${reel.name}.`);
    }
  }

  await wait(200);
  if (replies.length === 0) {
    replies.push(
      `This is the offline demo assistant, so I only understand a few commands. Try:\n• "Make a video about our summer sale: up to 50% off; free shipping; ends Sunday"\n• "Change the headline to Launch day"\n• "Make the brand colour blue" or "#2255ff"\n• "Add a fade in to the reel headline"\n\nThe project "${summary.name}" has ${summary.compositions.length} compositions and is at revision ${summary.revision}. Connect Claude Code or Codex in the desktop app for real agent work.`,
    );
  }
  emit({ type: "message", text: replies.join(" ") });
  emit({ type: "done", stop_reason: "end_turn", elapsed_ms: Date.now() - started });
  emit({ type: "status", status: "idle" });
}
