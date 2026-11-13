import { computeEditability, ticksToSeconds, type Node } from "@layerstage/core";
import { useComposition, useEditor } from "./store.ts";
import { LevelBadge } from "./ui.tsx";

const ICON: Record<Node["type"], string> = { text: "T", image: "▣", rect: "■" };

export function CompositionList() {
  const project = useEditor((s) => s.project);
  const compositionId = useEditor((s) => s.compositionId);
  const selectComposition = useEditor((s) => s.selectComposition);
  if (!project) return null;
  return (
    <nav className="compositions" aria-label="Compositions">
      {project.compositions.map((c) => (
        <button
          key={c.composition_id}
          data-testid={`comp-${c.composition_id}`}
          className={c.composition_id === compositionId ? "comp active" : "comp"}
          onClick={() => selectComposition(c.composition_id)}
        >
          <span className="comp-kind">{c.kind === "video" ? "▶" : "◻"}</span>
          <span className="comp-text">
            <span className="comp-name">{c.name}</span>
            <span className="comp-meta">
              {c.stage.width}×{c.stage.height}
              {c.kind === "video" ? ` · ${ticksToSeconds(c.duration)}s · ${Math.round(c.fps.num / c.fps.den)}fps` : " · still"}
            </span>
          </span>
        </button>
      ))}
    </nav>
  );
}

export function LayersPanel() {
  const comp = useComposition();
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const select = useEditor((s) => s.select);
  const edit = useEditor((s) => s.edit);
  const setTick = useEditor((s) => s.setTick);
  const tick = useEditor((s) => s.tick);
  if (!comp) return null;

  // Top of the list is the top of the stack.
  const nodes = [...comp.nodes].reverse();

  const pick = (node: Node) => {
    select(node.node_id);
    // Jump the playhead into the layer's time range so it is visible.
    if (comp.kind === "video" && node.timing) {
      const { start, duration } = node.timing;
      if (tick < start || tick >= start + duration) setTick(start + Math.floor(duration / 2));
    }
  };

  return (
    <div className="layers" data-testid="layers">
      <div className="panel-title">Layers</div>
      <ul>
        {nodes.map((node) => {
          const e = computeEditability(node);
          return (
            <li
              key={node.node_id}
              data-testid={`layer-${node.node_id}`}
              className={`layer${node.node_id === selectedNodeId ? " selected" : ""}${node.hidden ? " is-hidden" : ""}`}
              onClick={() => pick(node)}
              title={e.note}
            >
              <span className={`layer-icon t-${node.type}`}>{ICON[node.type]}</span>
              <span className="layer-name">
                <span className="layer-label">{node.name}</span>
                {node.type === "text" && "variable" in node.text && (
                  <span className="shared-chip" title={`Shared copy: ${node.text.variable}`}>
                    {node.text.variable}
                  </span>
                )}
              </span>
              <span className="layer-badges">
                <LevelBadge level={e.container} compact prefix="Container" />
                <LevelBadge level={e.inner_content} compact prefix="Content" />
              </span>
              <button
                className={`icon-btn row-toggle${node.hidden ? " on" : ""}`}
                aria-label={node.hidden ? "Show layer" : "Hide layer"}
                onClick={(ev) => {
                  ev.stopPropagation();
                  void edit(node.hidden ? `Show ${node.name}` : `Hide ${node.name}`, [
                    node.hidden ? { op: "update_node", node_id: node.node_id, unset: ["hidden"] } : { op: "update_node", node_id: node.node_id, set: { hidden: true } },
                  ]);
                }}
              >
                {node.hidden ? "Show" : "Hide"}
              </button>
              <button
                className={`icon-btn row-toggle${node.locked ? " on" : ""}`}
                aria-label={node.locked ? "Unlock layer" : "Lock layer"}
                onClick={(ev) => {
                  ev.stopPropagation();
                  void edit(node.locked ? `Unlock ${node.name}` : `Lock ${node.name}`, [
                    node.locked ? { op: "update_node", node_id: node.node_id, unset: ["locked"] } : { op: "update_node", node_id: node.node_id, set: { locked: true } },
                  ]);
                }}
              >
                {node.locked ? "Locked" : "Lock"}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="legend">
        Badges: container / content. <LevelBadge level="native" compact /> Native <LevelBadge level="flattened" compact /> Flattened{" "}
        <LevelBadge level="ai_reconstructed" compact /> AI reconstructed
      </div>
    </div>
  );
}
