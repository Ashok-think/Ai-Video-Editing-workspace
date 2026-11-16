/**
 * "Animate": turns a still poster into a short video whose layers enter one
 * after another, or gives every layer of a video an entrance. The result is
 * ordinary layers with timing and keyframes, so everything stays editable.
 */
import { findComposition, isVisualNode, secondsToTicks, ticksPerFrame, type Composition, type Node, type PatchOp, type Project } from "@layerstage/core";
import { applyMotion, motionKeys, type MotionPreset } from "./creator.ts";

export interface AnimateOptions {
  /** Length of the new video, 3 to 30 seconds. Default 6. */
  seconds?: number;
  /** Time between layers entering, in seconds. Default 0.25. */
  stagger?: number;
  /** One preset for every layer, or "auto" (default) to choose by layer type and size. */
  preset?: MotionPreset | "auto";
  name?: string;
}

/** Background-like layers (covering most of the stage) only fade in. */
function isBackdrop(comp: Composition, node: Node): boolean {
  if (!isVisualNode(node)) return false;
  const t = node.transform;
  return t.width * t.height >= comp.stage.width * comp.stage.height * 0.6;
}

/** The entrance a layer gets in "auto" mode. */
export function autoPreset(comp: Composition, node: Node, rank: { biggestTextId?: string }): MotionPreset {
  if (isBackdrop(comp, node)) return "fade-in";
  if (node.type === "text") return node.node_id === rank.biggestTextId ? "pop" : "slide-up";
  if (node.type === "image" || node.type === "video") return "zoom-punch";
  return "fade-in";
}

function biggestText(nodes: Node[]): string | undefined {
  return nodes.filter((n) => n.type === "text").sort((a, b) => (b.type === "text" ? b.style.size : 0) - (a.type === "text" ? a.style.size : 0))[0]?.node_id;
}

export function animateComposition(project: Project, compositionId: string, options: AnimateOptions = {}): { ops: PatchOp[]; composition_id: string; created: boolean } {
  const comp = findComposition(project, compositionId);
  if (!comp) throw new Error(`Unknown composition "${compositionId}"`);
  const visual = comp.nodes.filter((n) => isVisualNode(n) && !n.hidden);
  if (!visual.length) throw new Error("There are no layers to animate yet.");
  const pick = (n: Node, rank: { biggestTextId?: string }) => (options.preset && options.preset !== "auto" ? options.preset : autoPreset(comp, n, rank));

  if (comp.kind === "video") {
    // A video already has timing: add an entrance to layers that have no animation yet.
    const rank = { biggestTextId: biggestText(visual) };
    const ops = visual.filter((n) => !n.locked && isVisualNode(n) && !n.animations?.length).flatMap((n) => applyMotion(comp, n as Exclude<Node, { type: "audio" }>, pick(n, rank)));
    return { ops, composition_id: comp.composition_id, created: false };
  }

  // A still: copy it into a new video composition, layers entering bottom first.
  const fps = { num: 30, den: 1 };
  const tpf = ticksPerFrame(fps);
  const frame = (s: number) => Math.round(secondsToTicks(s) / tpf) * tpf;
  const duration = frame(Math.min(30, Math.max(3, options.seconds ?? 6)));
  const stagger = Math.max(0, Math.min(1, options.stagger ?? 0.25));
  const taken = new Set<string>([...project.compositions.flatMap((c) => [c.composition_id, ...c.nodes.map((n) => n.node_id)]), ...Object.keys(project.assets)]);
  const fresh = (base: string) => {
    let id = base.slice(0, 60);
    for (let i = 2; taken.has(id); i++) id = `${base.slice(0, 56)}-${i}`;
    taken.add(id);
    return id;
  };
  const id = fresh(`${comp.composition_id}-animated`);
  const rank = { biggestTextId: biggestText(visual) };
  let delay = 0;
  const nodes: Node[] = comp.nodes.map((original) => {
    const node = structuredClone(original) as Node;
    node.node_id = fresh(`${original.node_id}-anim`);
    const start = isBackdrop(comp, original) || !isVisualNode(original) ? 0 : Math.min(duration - frame(1), frame(delay));
    if (isVisualNode(original) && !isBackdrop(comp, original)) delay += stagger;
    node.timing = { start, duration: duration - start };
    if (isVisualNode(node) && !original.hidden) {
      const video = { kind: "video" as const, fps, duration, stage: comp.stage };
      const preset = pick(original, rank);
      const effective = preset === "typewriter" && node.type !== "text" ? "fade-in" : preset;
      const anim = motionKeys(effective, node.transform, node.timing.duration, video.fps, video.stage);
      if (anim.length) node.animations = anim.slice(0, 5);
      else delete node.animations;
    }
    return node;
  });
  const composition: Composition = {
    composition_id: id,
    name: (options.name ?? `${comp.name} (animated)`).slice(0, 120),
    kind: "video",
    fps,
    duration,
    stage: structuredClone(comp.stage),
    nodes,
  };
  const index = project.compositions.findIndex((c) => c.composition_id === comp.composition_id) + 1;
  return { ops: [{ op: "add_composition", composition, index }], composition_id: id, created: true };
}
