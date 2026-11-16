/**
 * CapCut-style edit panel: tabs per layer type (Text, Video, Audio, Image,
 * Shape, Animation), and an Animation tab with In, Out and Loop presets whose
 * tiles play a preview on hover. Previews are made from the same keyframes
 * the editor and the exporter use.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { sampleAnimation, ticksToSeconds, type Composition, type Motion, type Node } from "@layerstage/core";
import { DEFAULT_SECONDS, IN_PRESETS, LOOP_PRESETS, OUT_PRESETS, motionAnimations, setMotion, type MotionPresetInfo } from "@layerstage/edits";
import { useEditor } from "../store.ts";

export type EditTab = "text" | "video" | "audio" | "image" | "shape" | "animation" | "adjust";

function tabsFor(node: Node, comp: Composition): { id: EditTab; label: string }[] {
  const animation = comp.kind === "video" && node.type !== "audio" ? [{ id: "animation" as const, label: "Animation" }] : [];
  const adjust = { id: "adjust" as const, label: "Adjust" };
  switch (node.type) {
    case "text":
      return [{ id: "text", label: "Text" }, ...animation];
    case "video":
      return [{ id: "video", label: "Video" }, { id: "audio", label: "Audio" }, ...animation, adjust];
    case "audio":
      return [{ id: "audio", label: "Audio" }];
    case "image":
      return [{ id: "image", label: "Image" }, ...animation, adjust];
    case "rect":
      return [{ id: "shape", label: "Shape" }, ...animation];
  }
}

/** The tab last used for each layer type, so moving between layers keeps the place. */
const lastTab = new Map<string, EditTab>();

export function EditTabs({ node, comp, children }: { node: Node; comp: Composition; children(tab: EditTab): ReactNode }) {
  const tabs = tabsFor(node, comp);
  const remembered = lastTab.get(node.type);
  const [tab, setTab] = useState<EditTab>(remembered && tabs.some((t) => t.id === remembered) ? remembered : tabs[0]!.id);
  const current = tabs.some((t) => t.id === tab) ? tab : tabs[0]!.id;
  useEffect(() => {
    const r = lastTab.get(node.type);
    setTab(r && tabs.some((t) => t.id === r) ? r : tabs[0]!.id);
    // Only when another kind of layer is selected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.type, comp.kind]);
  return (
    <>
      {tabs.length > 1 && (
        <div className="edit-tabs" role="tablist" data-testid="edit-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={current === t.id}
              className={current === t.id ? "on" : ""}
              data-testid={`edit-tab-${t.id}`}
              onClick={() => {
                lastTab.set(node.type, t.id);
                setTab(t.id);
              }}
            >
              {t.label}
              {t.id === "animation" && "motion" in node && node.motion && <span className="tab-dot" title="This layer has animations" />}
              {t.id === "adjust" && "adjust" in node && node.adjust && <span className="tab-dot" title="This layer has colour adjustments" />}
            </button>
          ))}
        </div>
      )}
      {children(current)}
    </>
  );
}

export type Slot = "in" | "out" | "loop";
export const SLOT_PRESETS: Record<Slot, MotionPresetInfo[]> = { in: IN_PRESETS, out: OUT_PRESETS, loop: LOOP_PRESETS };
export const SLOT_LABEL: Record<Slot, string> = { in: "In", out: "Out", loop: "Loop" };

/** Plays a preset on a tile with the Web Animations API, using the real keyframe generator. */
function usePreview(slot: Slot, preset: string, text: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const anim = useRef<Animation | undefined>(undefined);
  const play = () => {
    const el = ref.current;
    if (!el || preset === "none" || !el.animate) return;
    const box = { x: 0, y: 0, width: 100, height: 100, rotation: 0, opacity: 1 };
    const fake = { node_id: "preview", name: "preview", type: text ? "text" : "rect", transform: box } as unknown as Exclude<Node, { type: "audio" }>;
    const fps = { num: 30, den: 1 };
    const total = slot === "loop" ? 1_411_200_000 : 705_600_000; // 2 s or 1 s
    const motion: Motion = { [slot]: { preset, seconds: slot === "loop" ? 1 : 0.6 } };
    let animations;
    try {
      animations = motionAnimations(fake, motion, total, fps, { width: 100, height: 100 });
    } catch {
      return;
    }
    // Stage units are percent of the tile.
    const k = (el.parentElement?.clientWidth ?? 60) / 100;
    const steps = 30;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (total * i) / steps;
      const v = (p: string, d: number) => {
        const a = animations.find((x) => x.property === p);
        return a ? sampleAnimation(a, t) : d;
      };
      const reveal = v("reveal", 1);
      frames.push({
        opacity: v("opacity", 1),
        transform: `translate(${v("x", 0) * k}px, ${v("y", 0) * k}px) scale(${v("scale", 1)}) rotate(${v("rotation", 0)}deg)`,
        clipPath: `inset(0 ${Math.round((1 - reveal) * 100)}% 0 0)`,
      });
    }
    anim.current?.cancel();
    anim.current = el.animate(frames, { duration: ticksToSeconds(total) * 1000, iterations: Infinity });
  };
  const stop = () => {
    anim.current?.cancel();
    anim.current = undefined;
  };
  return { ref, play, stop };
}

export function PresetTile({ slot, preset, on, text, onPick }: { slot: Slot; preset: MotionPresetInfo | { id: "none"; label: string }; on: boolean; text: boolean; onPick(): void }) {
  const { ref, play, stop } = usePreview(slot, preset.id, text);
  return (
    <button className={`motion-tile${on ? " on" : ""}`} data-testid={`motion-${slot}-${preset.id}`} onClick={onPick} onMouseEnter={play} onMouseLeave={stop} onFocus={play} onBlur={stop} title={preset.label}>
      <span className="motion-thumb">{preset.id === "none" ? <span className="motion-none">⊘</span> : <span ref={ref} className="motion-sample">{text ? "Aa" : ""}</span>}</span>
      <span className="motion-label">{preset.label}</span>
    </button>
  );
}

export function MotionPanel({ comp, node }: { comp: Extract<Composition, { kind: "video" }>; node: Exclude<Node, { type: "audio" }> }) {
  const edit = useEditor((s) => s.edit);
  const [slot, setSlot] = useState<Slot>("in");
  const text = node.type === "text";
  const motion = node.motion ?? {};
  const chosen = motion[slot];
  const presets = SLOT_PRESETS[slot].filter((p) => !p.textOnly || text);
  const clipSeconds = ticksToSeconds(node.timing?.duration ?? comp.duration);
  const maxSeconds = slot === "loop" ? 4 : Math.max(0.2, Math.min(5, Math.floor((clipSeconds / 2) * 10) / 10));
  const [seconds, setSeconds] = useState(chosen?.seconds ?? DEFAULT_SECONDS[slot]);
  useEffect(() => setSeconds(chosen?.seconds ?? DEFAULT_SECONDS[slot]), [slot, chosen?.seconds, node.node_id]);

  const apply = (label: string, value: Motion["in"] | null) => {
    try {
      void edit(`${SLOT_LABEL[slot]} ${label} (${node.name})`, setMotion(comp, node, { [slot]: value }));
    } catch (e) {
      useEditor.getState().setNotice({ kind: "error", text: (e as Error).message });
    }
  };
  return (
    <section className="section motion-panel" data-testid="motion-panel">
      <div className="motion-slots" role="tablist">
        {(["in", "out", "loop"] as Slot[]).map((s) => (
          <button key={s} role="tab" aria-selected={slot === s} className={slot === s ? "on" : ""} data-testid={`motion-slot-${s}`} onClick={() => setSlot(s)}>
            {SLOT_LABEL[s]}
            {motion[s] && <span className="tab-dot" />}
          </button>
        ))}
      </div>
      <div className="motion-grid">
        <PresetTile slot={slot} preset={{ id: "none", label: "None" }} on={!chosen} text={text} onPick={() => chosen && apply("none", null)} />
        {presets.map((p) => (
          <PresetTile key={p.id} slot={slot} preset={p} on={chosen?.preset === p.id} text={text} onPick={() => apply(p.label, { preset: p.id, seconds: Math.min(seconds, maxSeconds) })} />
        ))}
      </div>
      <div className="field motion-duration">
        <span className="field-label">{slot === "loop" ? "Speed (one cycle)" : "Duration"}</span>
        <input
          type="range"
          data-testid="motion-seconds"
          min={slot === "loop" ? 0.3 : 0.1}
          max={maxSeconds}
          step={0.1}
          value={Math.min(seconds, maxSeconds)}
          disabled={!chosen}
          onChange={(e) => setSeconds(Number(e.target.value))}
          onPointerUp={() => chosen && seconds !== chosen.seconds && apply(chosen.preset, { preset: chosen.preset, seconds })}
          onKeyUp={() => chosen && seconds !== chosen.seconds && apply(chosen.preset, { preset: chosen.preset, seconds })}
        />
        <span className="muted small">{Math.min(seconds, maxSeconds).toFixed(1)}s</span>
      </div>
      <p className="panel-note">
        {slot === "in" ? "Plays when the layer appears." : slot === "out" ? "Plays before the layer ends." : "Repeats between In and Out."} Hover a tile to preview. The keyframes it makes are listed below, where you can fine-tune them.
      </p>
    </section>
  );
}
