import { useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { TICKS_PER_SECOND, formatTimecode, snapToFrame, ticksPerFrame, ticksToSeconds, type Composition, type Node } from "@layerstage/core";
import { useComposition, useEditor } from "./store.ts";

type VideoComp = Extract<Composition, { kind: "video" }>;

interface BarDrag {
  nodeId: string;
  mode: "move" | "trim";
  startClientX: number;
  origStart: number;
  origDuration: number;
  start: number;
  duration: number;
}

const LABEL_WIDTH = 168;

export function Timeline() {
  const comp = useComposition();
  if (!comp || comp.kind !== "video") return null;
  return <VideoTimeline comp={comp} />;
}

function VideoTimeline({ comp }: { comp: VideoComp }) {
  const tick = useEditor((s) => s.tick);
  const playing = useEditor((s) => s.playing);
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const setTick = useEditor((s) => s.setTick);
  const setPlaying = useEditor((s) => s.setPlaying);
  const select = useEditor((s) => s.select);
  const edit = useEditor((s) => s.edit);
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<BarDrag>();
  const [scrubbing, setScrubbing] = useState(false);

  const tpf = ticksPerFrame(comp.fps);
  const trackWidth = () => trackRef.current?.clientWidth ?? 1;
  const toPct = (t: number) => `${(t / comp.duration) * 100}%`;
  const ticksFromClientX = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return snapToFrame(ratio * comp.duration, comp.fps);
  };

  const onScrub = (e: RPointerEvent) => {
    setTick(ticksFromClientX(e.clientX));
  };

  const beginBar = (e: RPointerEvent, node: Node, mode: BarDrag["mode"]) => {
    e.stopPropagation();
    select(node.node_id);
    if (node.locked) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const start = node.timing?.start ?? 0;
    const duration = node.timing?.duration ?? comp.duration;
    setDrag({ nodeId: node.node_id, mode, startClientX: e.clientX, origStart: start, origDuration: duration, start, duration });
  };

  const moveBar = (e: RPointerEvent) => {
    if (!drag) return;
    const deltaTicks = snapToFrame(((e.clientX - drag.startClientX) / trackWidth()) * comp.duration, comp.fps);
    if (drag.mode === "move") {
      const start = Math.max(0, Math.min(drag.origStart + deltaTicks, comp.duration - drag.origDuration));
      setDrag({ ...drag, start });
    } else {
      const duration = Math.max(tpf, Math.min(drag.origDuration + deltaTicks, comp.duration - drag.origStart));
      setDrag({ ...drag, duration });
    }
  };

  const endBar = () => {
    if (!drag) return;
    const d = drag;
    setDrag(undefined);
    if (d.start === d.origStart && d.duration === d.origDuration) return;
    const node = comp.nodes.find((n) => n.node_id === d.nodeId);
    void edit(`${d.mode === "move" ? "Move in time" : "Trim"} (${node?.name ?? d.nodeId})`, [
      { op: "update_node", node_id: d.nodeId, set: { timing: { start: d.start, duration: d.duration } } },
    ]);
  };

  const seconds = Math.floor(ticksToSeconds(comp.duration));
  const nodes = [...comp.nodes].reverse();

  return (
    <div className="timeline" data-testid="timeline">
      <div className="timeline-bar">
        <button data-testid="play" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}>
          {playing ? "Pause" : "Play"}
        </button>
        <button onClick={() => setTick(tick - tpf)} aria-label="Previous frame">
          ‹
        </button>
        <button onClick={() => setTick(tick + tpf)} aria-label="Next frame">
          ›
        </button>
        <span className="timecode" data-testid="timecode">
          {formatTimecode(tick, comp.fps)} / {formatTimecode(comp.duration, comp.fps)}
        </span>
        <span className="muted">
          frame {Math.floor(tick / tpf)} of {Math.round(comp.duration / tpf)} · {comp.fps.num}/{comp.fps.den} fps
        </span>
      </div>
      <div className="timeline-grid">
        <div className="ruler-row">
          <div className="track-label" style={{ width: LABEL_WIDTH }} />
          <div
            className="ruler"
            ref={trackRef}
            data-testid="ruler"
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture(e.pointerId);
              setScrubbing(true);
              setPlaying(false);
              onScrub(e);
            }}
            onPointerMove={(e) => scrubbing && onScrub(e)}
            onPointerUp={() => setScrubbing(false)}
          >
            {Array.from({ length: seconds + 1 }, (_, s) => (
              <span key={s} className="tick-mark" style={{ left: toPct(s * TICKS_PER_SECOND) }}>
                {s}s
              </span>
            ))}
            <span className="playhead" style={{ left: toPct(tick) }} />
          </div>
        </div>
        {nodes.map((node) => {
          const live = drag?.nodeId === node.node_id ? drag : undefined;
          const start = live ? live.start : (node.timing?.start ?? 0);
          const duration = live ? live.duration : (node.timing?.duration ?? comp.duration);
          return (
            <div key={node.node_id} className={`track-row${node.node_id === selectedNodeId ? " selected" : ""}`}>
              <div className="track-label" style={{ width: LABEL_WIDTH }} onClick={() => select(node.node_id)}>
                {node.name}
              </div>
              <div className="track">
                <div
                  className={`clip t-${node.type}${node.locked ? " locked" : ""}`}
                  data-testid={`clip-${node.node_id}`}
                  style={{ left: toPct(start), width: toPct(duration) }}
                  onPointerDown={(e) => beginBar(e, node, "move")}
                  onPointerMove={moveBar}
                  onPointerUp={endBar}
                  title={`${ticksToSeconds(start).toFixed(2)}s to ${ticksToSeconds(start + duration).toFixed(2)}s`}
                >
                  {node.animations?.flatMap((a) =>
                    a.keys.map((k, i) => <span key={`${a.property}-${i}`} className="keyframe" style={{ left: `${(k.at / duration) * 100}%` }} title={`${a.property} = ${k.value}`} />),
                  )}
                  <span className="trim-handle" onPointerDown={(e) => beginBar(e, node, "trim")} onPointerMove={moveBar} onPointerUp={endBar} />
                </div>
                <span className="playhead thin" style={{ left: toPct(tick) }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
