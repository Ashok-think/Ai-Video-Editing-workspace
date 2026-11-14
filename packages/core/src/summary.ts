import { computeEditability, type Editability } from "./editability.ts";
import { usageOf } from "./query.ts";
import type { Project } from "./schema.ts";
import { ticksToSeconds } from "./time.ts";

export interface NodeSummary {
  node_id: string;
  type: string;
  name: string;
  text?: string;
  bound_variable?: string;
  /** Visual nodes only. */
  box?: { x: number; y: number; width: number; height: number; rotation: number; opacity: number };
  /** Video and audio nodes. */
  media?: { asset_id: string; source_start_seconds: number; volume: number; role?: string; fade_in_seconds?: number; fade_out_seconds?: number };
  time_seconds?: { start: number; end: number };
  animated?: string[];
  editability: Pick<Editability, "container" | "inner_content">;
}

export interface ProjectSummary {
  project_id: string;
  name: string;
  revision: number;
  variables: { name: string; value: string; used_in: string[] }[];
  tokens: { name: string; type: string; value: string; used_in: string[] }[];
  assets: { asset_id: string; kind: string; path: string; family?: string; duration_seconds?: number; width?: number; height?: number }[];
  compositions: {
    composition_id: string;
    name: string;
    kind: "image" | "video";
    width: number;
    height: number;
    fps?: string;
    duration_seconds?: number;
    nodes: NodeSummary[];
  }[];
}

/** A compact view of the project meant for agents and logs. */
export function summarizeProject(project: Project): ProjectSummary {
  return {
    project_id: project.project_id,
    name: project.name,
    revision: project.revision,
    variables: Object.entries(project.variables).map(([name, v]) => ({ name, value: v.value, used_in: usageOf(project, "variable", name) })),
    tokens: Object.entries(project.tokens).map(([name, t]) => ({
      name,
      type: t.type,
      value: t.type === "font" ? t.asset_id : String(t.value),
      used_in: usageOf(project, "token", name),
    })),
    assets: Object.entries(project.assets).map(([asset_id, a]) => ({
      asset_id,
      kind: a.kind,
      path: a.path,
      ...(a.family ? { family: a.family } : {}),
      ...(a.duration ? { duration_seconds: ticksToSeconds(a.duration) } : {}),
      ...(a.width && a.height ? { width: a.width, height: a.height } : {}),
    })),
    compositions: project.compositions.map((c) => ({
      composition_id: c.composition_id,
      name: c.name,
      kind: c.kind,
      width: c.stage.width,
      height: c.stage.height,
      ...(c.kind === "video" ? { fps: `${c.fps.num}/${c.fps.den}`, duration_seconds: ticksToSeconds(c.duration) } : {}),
      nodes: c.nodes.map((n) => {
        const e = computeEditability(n);
        const s: NodeSummary = {
          node_id: n.node_id,
          type: n.type,
          name: n.name,
          ...(n.type === "audio" ? {} : { box: { ...n.transform } }),
          ...(n.type === "audio" || n.type === "video"
            ? {
                media: {
                  asset_id: n.asset_id,
                  source_start_seconds: ticksToSeconds(n.source_start),
                  volume: n.volume,
                  ...(n.type === "audio" ? { role: n.role, fade_in_seconds: ticksToSeconds(n.fade_in), fade_out_seconds: ticksToSeconds(n.fade_out) } : {}),
                },
              }
            : {}),
          editability: { container: e.container, inner_content: e.inner_content },
        };
        if (n.type === "text") {
          if ("literal" in n.text) s.text = n.text.literal;
          else {
            s.bound_variable = n.text.variable;
            s.text = project.variables[n.text.variable]?.value;
          }
        }
        if (c.kind === "video") {
          const start = n.timing?.start ?? 0;
          const duration = n.timing?.duration ?? c.duration;
          s.time_seconds = { start: ticksToSeconds(start), end: ticksToSeconds(start + duration) };
          if (n.type !== "audio" && n.animations?.length) s.animated = n.animations.map((a) => a.property);
        }
        return s;
      }),
    })),
  };
}
