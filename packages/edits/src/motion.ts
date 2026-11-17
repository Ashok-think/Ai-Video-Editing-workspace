/**
 * CapCut-style animations: one In animation at the start of a clip, one Out
 * at the end and one Loop in between, each with its own length. The choice is
 * kept in `node.motion`; the keyframes it makes go into `node.animations`, so
 * they play and export like any other keyframes and can be fine-tuned.
 */
import { ticksPerFrame, secondsToTicks, type AnimatedProperty, type Animation, type Composition, type Keyframe, type Motion, type Node, type PatchOp } from "@layerstage/core";

type VisualNode = Exclude<Node, { type: "audio" }>;
type Box = { x: number; y: number; width: number; height: number; rotation: number };

export interface MotionPresetInfo {
  id: string;
  label: string;
  /** Text layers only. */
  textOnly?: boolean;
}

export const IN_PRESETS: MotionPresetInfo[] = [
  { id: "fade", label: "Fade in" },
  { id: "slide-up", label: "Slide up" },
  { id: "slide-down", label: "Slide down" },
  { id: "slide-left", label: "Slide left" },
  { id: "slide-right", label: "Slide right" },
  { id: "pop", label: "Pop" },
  { id: "zoom-in", label: "Zoom in" },
  { id: "zoom-out", label: "Zoom out" },
  { id: "drop", label: "Drop" },
  { id: "rise", label: "Rise" },
  { id: "spin", label: "Spin" },
  { id: "bounce", label: "Bounce" },
  { id: "swing", label: "Swing" },
  { id: "typewriter", label: "Typewriter", textOnly: true },
];

export const OUT_PRESETS: MotionPresetInfo[] = [
  { id: "fade", label: "Fade out" },
  { id: "slide-up", label: "Slide up" },
  { id: "slide-down", label: "Slide down" },
  { id: "slide-left", label: "Slide left" },
  { id: "slide-right", label: "Slide right" },
  { id: "shrink", label: "Shrink" },
  { id: "zoom-in", label: "Zoom in" },
  { id: "spin", label: "Spin" },
  { id: "fall", label: "Fall" },
  { id: "untype", label: "Delete letters", textOnly: true },
];

export const LOOP_PRESETS: MotionPresetInfo[] = [
  { id: "pulse", label: "Pulse" },
  { id: "float", label: "Float" },
  { id: "shake", label: "Shake" },
  { id: "wiggle", label: "Wiggle" },
  { id: "blink", label: "Blink" },
  { id: "rotate", label: "Rotate" },
  { id: "breathe", label: "Breathe" },
  { id: "push-in", label: "Slow push-in" },
  { id: "pull-out", label: "Slow pull-out" },
  { id: "drift", label: "Drift" },
];

export const DEFAULT_SECONDS = { in: 0.5, out: 0.5, loop: 1 };

type Keys = Partial<Record<AnimatedProperty, Keyframe[]>>;

/** In: from an offset value to the resting value over [0, d]. */
function inKeys(preset: string, d: number, box: Box, stage: { width: number; height: number }, tpf: number): Keys {
  const k = (at: number, value: number, easing: Keyframe["easing"] = "ease-out"): Keyframe => ({ at: Math.round(at / tpf) * tpf, value, easing });
  const fade = { opacity: [k(0, 0), k(d, 1, "linear")] };
  const dx = Math.round(stage.width * 0.15);
  const dy = Math.round(stage.height * 0.06);
  switch (preset) {
    case "fade":
      return fade;
    case "slide-up":
      return { ...fade, y: [k(0, box.y + dy), k(d, box.y, "linear")] };
    case "slide-down":
      return { ...fade, y: [k(0, box.y - dy), k(d, box.y, "linear")] };
    case "slide-left":
      return { ...fade, x: [k(0, box.x + dx), k(d, box.x, "linear")] };
    case "slide-right":
      return { ...fade, x: [k(0, box.x - dx), k(d, box.x, "linear")] };
    case "pop":
      return { opacity: [k(0, 0), k(d * 0.4, 1, "linear")], scale: [k(0, 0.5), k(d * 0.6, 1.1, "ease-in-out"), k(d, 1, "linear")] };
    case "zoom-in":
      return { ...fade, scale: [k(0, 0.3), k(d, 1, "linear")] };
    case "zoom-out":
      return { ...fade, scale: [k(0, 1.6), k(d, 1, "linear")] };
    case "drop":
      return { opacity: [k(0, 0), k(d * 0.3, 1, "linear")], y: [k(0, box.y - dy * 2, "ease-in"), k(d * 0.7, box.y + dy * 0.2, "ease-out"), k(d, box.y, "linear")] };
    case "rise":
      return { opacity: [k(0, 0), k(d * 0.3, 1, "linear")], y: [k(0, box.y + dy * 2), k(d * 0.75, box.y - dy * 0.15, "ease-in-out"), k(d, box.y, "linear")] };
    case "spin":
      return { ...fade, rotation: [k(0, box.rotation - 180), k(d, box.rotation, "linear")], scale: [k(0, 0.3), k(d, 1, "linear")] };
    case "bounce":
      return { opacity: [k(0, 0), k(d * 0.2, 1, "linear")], scale: [k(0, 0.3), k(d * 0.4, 1.15, "ease-in-out"), k(d * 0.6, 0.92, "ease-in-out"), k(d * 0.8, 1.04, "ease-in-out"), k(d, 1, "linear")] };
    case "swing":
      return { opacity: [k(0, 0), k(d * 0.3, 1, "linear")], rotation: [k(0, box.rotation - 25), k(d * 0.5, box.rotation + 10, "ease-in-out"), k(d * 0.8, box.rotation - 4, "ease-in-out"), k(d, box.rotation, "linear")] };
    case "typewriter":
      return { reveal: [k(0, 0, "linear"), k(d, 1, "linear")] };
    default:
      throw new Error(`Unknown In animation "${preset}"`);
  }
}

/** Out: from the resting value to an offset value over [D - d, D]. */
function outKeys(preset: string, d: number, total: number, box: Box, stage: { width: number; height: number }, tpf: number): Keys {
  const t0 = total - d;
  const k = (at: number, value: number, easing: Keyframe["easing"] = "ease-in"): Keyframe => ({ at: Math.min(total, Math.round((t0 + at) / tpf) * tpf), value, easing });
  const fade = { opacity: [k(0, 1), k(d, 0, "linear")] };
  const dx = Math.round(stage.width * 0.15);
  const dy = Math.round(stage.height * 0.06);
  switch (preset) {
    case "fade":
      return fade;
    case "slide-up":
      return { ...fade, y: [k(0, box.y), k(d, box.y - dy, "linear")] };
    case "slide-down":
      return { ...fade, y: [k(0, box.y), k(d, box.y + dy, "linear")] };
    case "slide-left":
      return { ...fade, x: [k(0, box.x), k(d, box.x - dx, "linear")] };
    case "slide-right":
      return { ...fade, x: [k(0, box.x), k(d, box.x + dx, "linear")] };
    case "shrink":
      return { ...fade, scale: [k(0, 1), k(d, 0.3, "linear")] };
    case "zoom-in":
      return { ...fade, scale: [k(0, 1), k(d, 1.6, "linear")] };
    case "spin":
      return { ...fade, rotation: [k(0, box.rotation), k(d, box.rotation + 180, "linear")], scale: [k(0, 1), k(d, 0.3, "linear")] };
    case "fall":
      return { opacity: [k(d * 0.6, 1), k(d, 0, "linear")], y: [k(0, box.y), k(d, box.y + dy * 3, "linear")], rotation: [k(0, box.rotation), k(d, box.rotation + 15, "linear")] };
    case "untype":
      return { reveal: [k(0, 1, "linear"), k(d, 0, "linear")] };
    default:
      throw new Error(`Unknown Out animation "${preset}"`);
  }
}

/** Loop: cycles of `period` between `from` and `to`, starting and ending at rest. */
function loopKeys(preset: string, period: number, from: number, to: number, box: Box, stage: { width: number; height: number }, tpf: number): Keys {
  if (to - from < tpf * 2) return {};
  const half = Math.max(tpf, Math.round(period / 2 / tpf) * tpf);
  const quarter = Math.max(tpf, Math.round(period / 4 / tpf) * tpf);
  /** Alternates between rest and peak values every step, back at rest at the end. */
  const wave = (rest: number, peaks: number[], step: number): Keyframe[] => {
    const keys: Keyframe[] = [];
    let i = 0;
    for (let at = from; at < to && keys.length < 190; at += step, i++) keys.push({ at, value: i % 2 === 0 ? rest : peaks[(Math.floor(i / 2)) % peaks.length]!, easing: "ease-in-out" });
    keys.push({ at: to, value: rest, easing: "linear" });
    return keys;
  };
  const amp = Math.max(3, Math.round(stage.height * 0.01));
  switch (preset) {
    case "pulse":
      return { scale: wave(1, [1.08], half) };
    case "breathe":
      return { scale: wave(1, [1.03], half), opacity: wave(1, [0.85], half) };
    case "float":
      return { y: wave(box.y, [box.y - amp], half) };
    case "shake":
      return { x: wave(box.x, [box.x - amp, box.x + amp], Math.max(tpf, Math.round(period / 8 / tpf) * tpf)) };
    case "wiggle":
      return { rotation: wave(box.rotation, [box.rotation - 4, box.rotation + 4], quarter) };
    case "blink":
      return { opacity: wave(1, [0.25], half) };
    // Camera-like moves over the whole loop span (Ken Burns): one steady move, no cycles.
    case "push-in":
      return { scale: [{ at: from, value: 1, easing: "linear" }, { at: to, value: 1.08, easing: "linear" }] };
    case "pull-out":
      return { scale: [{ at: from, value: 1.08, easing: "linear" }, { at: to, value: 1, easing: "linear" }] };
    case "drift": {
      const dx = Math.max(4, Math.round(stage.width * 0.025));
      return { x: [{ at: from, value: box.x, easing: "linear" }, { at: to, value: box.x - dx, easing: "linear" }] };
    }
    case "rotate": {
      // One full turn per cycle, continuing.
      const keys: Keyframe[] = [];
      let turn = 0;
      for (let at = from; at <= to && keys.length < 190; at += Math.max(tpf, Math.round(period / tpf) * tpf), turn++) keys.push({ at, value: box.rotation + turn * 360, easing: "linear" });
      if (keys.at(-1)!.at < to) keys.push({ at: to, value: box.rotation + ((to - from) / period) * 360, easing: "linear" });
      return { rotation: keys };
    }
    default:
      throw new Error(`Unknown Loop animation "${preset}"`);
  }
}

const PRIORITY: AnimatedProperty[] = ["opacity", "scale", "y", "x", "rotation", "reveal"];

/**
 * Keyframes for a motion choice on a layer of `duration` ticks. In and Out
 * are shortened to fit (each at most half the clip); Loop fills the time
 * between them. At most 5 animated properties, as the format allows.
 */
export function motionAnimations(node: VisualNode, motion: Motion, duration: number, fps: { num: number; den: number }, stage: { width: number; height: number }): Animation[] {
  const tpf = ticksPerFrame(fps);
  const frames = (s: number) => Math.max(tpf * 2, Math.round(secondsToTicks(s) / tpf) * tpf);
  const box: Box = { ...node.transform };
  const isText = node.type === "text";
  const dIn = motion.in ? Math.min(frames(motion.in.seconds), Math.floor(duration / 2 / tpf) * tpf) : 0;
  const dOut = motion.out ? Math.min(frames(motion.out.seconds), Math.floor(duration / 2 / tpf) * tpf) : 0;
  const parts: Keys[] = [];
  if (motion.in && dIn >= tpf) parts.push(inKeys(motion.in.preset === "typewriter" && !isText ? "fade" : motion.in.preset, dIn, box, stage, tpf));
  if (motion.loop) parts.push(loopKeys(motion.loop.preset, frames(motion.loop.seconds), dIn, duration - dOut, box, stage, tpf));
  if (motion.out && dOut >= tpf) parts.push(outKeys(motion.out.preset === "untype" && !isText ? "fade" : motion.out.preset, dOut, duration, box, stage, tpf));
  const byProperty = new Map<AnimatedProperty, Keyframe[]>();
  for (const part of parts) {
    for (const [property, keys] of Object.entries(part) as [AnimatedProperty, Keyframe[]][]) {
      const list = byProperty.get(property) ?? [];
      // Where an earlier part ends, the property is at rest again; a later part starts from rest too.
      list.push(...keys);
      byProperty.set(property, list);
    }
  }
  const out: Animation[] = [];
  for (const property of PRIORITY) {
    const keys = byProperty.get(property);
    if (!keys) continue;
    const sorted = keys
      .map((k) => ({ ...k, at: Math.max(0, Math.min(duration, k.at)) }))
      .sort((a, b) => a.at - b.at)
      // Two keys on one tick: the later part wins.
      .filter((k, i, a) => i === a.length - 1 || a[i + 1]!.at !== k.at);
    // Before its first key a property holds that key's value, which is the resting value
    // for Out and Loop parts, so nothing needs adding at the start.
    const trimmed = sorted.slice(0, 200);
    if (trimmed.length >= 2) out.push({ property, keys: trimmed });
  }
  return out.slice(0, 5);
}

/** Properties the current motion choice animates, so changing the choice replaces exactly those keyframes. */
function motionProperties(node: VisualNode, motion: Motion | undefined, duration: number, comp: Extract<Composition, { kind: "video" }>): Set<AnimatedProperty> {
  if (!motion) return new Set();
  try {
    return new Set(motionAnimations(node, motion, duration, comp.fps, comp.stage).map((a) => a.property));
  } catch {
    return new Set();
  }
}

/**
 * Patch ops that set a layer's In, Out and Loop. Pass `undefined` for a slot
 * to remove it. Keyframes the person added by hand on other properties stay.
 */
export function setMotion(comp: Composition, node: VisualNode, change: { in?: Motion["in"] | null; out?: Motion["out"] | null; loop?: Motion["loop"] | null }): PatchOp[] {
  if (comp.kind !== "video") return [];
  const duration = node.timing?.duration ?? comp.duration;
  const current = node.motion ?? {};
  const next: Motion = { ...current };
  for (const slot of ["in", "out", "loop"] as const) {
    if (!(slot in change)) continue;
    const value = change[slot];
    if (value) next[slot] = value;
    else delete next[slot];
  }
  const generated = motionAnimations(node, next, duration, comp.fps, comp.stage);
  const replaced = new Set([...motionProperties(node, current, duration, comp), ...generated.map((a) => a.property)]);
  const kept = (node.animations ?? []).filter((a) => !replaced.has(a.property));
  const animations = [...kept, ...generated].slice(0, 5);
  const empty = !next.in && !next.out && !next.loop;
  return [
    empty ? { op: "update_node", node_id: node.node_id, unset: ["motion"] } : { op: "update_node", node_id: node.node_id, set: { motion: next } },
    { op: "set_animations", node_id: node.node_id, animations },
  ];
}

/** Keyframes again for a layer whose length changes to `duration`, so Out still ends with the clip. */
export function refreshMotion(comp: Composition, node: VisualNode, duration: number): PatchOp[] {
  if (comp.kind !== "video" || !node.motion) return [];
  const resized = { ...node, timing: { start: node.timing?.start ?? 0, duration } } as VisualNode;
  return setMotion(comp, resized, {}).slice(1);
}
