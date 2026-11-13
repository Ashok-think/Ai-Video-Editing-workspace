import { useMemo } from "react";
import {
  computeEditability,
  evaluateNode,
  isTokenRef,
  secondsToTicks,
  snapToFrame,
  ticksPerFrame,
  ticksToSeconds,
  usageOf,
  type Composition,
  type FontRef,
  type Node,
  type PatchOp,
  type Project,
  type TextNode,
} from "@layerstage/core";
import { layoutText, type Ctx2D } from "@layerstage/render";
import { paintResources } from "./assets.ts";
import { useComposition, useEditor } from "./store.ts";
import { ColorInput, CommitInput, CommitTextArea, LevelBadge, PaintField, Section } from "./ui.tsx";

const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

function compName(project: Project, id: string) {
  return project.compositions.find((c) => c.composition_id === id)?.name ?? id;
}

export function Inspector() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  if (!project || !comp) return <aside className="inspector" />;
  const node = selectedNodeId ? comp.nodes.find((n) => n.node_id === selectedNodeId) : undefined;
  return (
    <aside className="inspector" data-testid="inspector">
      {node ? <NodeInspector project={project} comp={comp} node={node} /> : <p className="hint">Click a layer on the canvas or in the Layers panel to edit it.</p>}
      <SharedPanel project={project} />
    </aside>
  );
}

function NodeInspector({ project, comp, node }: { project: Project; comp: Composition; node: Node }) {
  const edit = useEditor((s) => s.edit);
  const e = computeEditability(node);
  const update = (label: string, set: Extract<PatchOp, { op: "update_node" }>["set"]) => edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set }]);
  const t = node.transform;

  return (
    <>
      <Section title={node.name} testId="node-section" aside={<span className="type-tag">{node.type}</span>}>
        <div className="editability" data-testid="editability">
          <LevelBadge level={e.container} prefix="Container" />
          <LevelBadge level={e.inner_content} prefix="Content" />
          <p>{e.note}</p>
        </div>
        <CommitInput label="Name" value={node.name} onCommit={(v) => v.trim() && update("Rename", { name: v.trim() })} />
      </Section>

      {node.type === "text" && <TextSection project={project} comp={comp} node={node} />}

      {node.type === "rect" && (
        <Section title="Shape">
          <PaintField project={project} label="Fill" value={node.fill} onCommit={(fill) => update("Fill", { fill })} testId="rect-fill" />
          <CommitInput label="Corner radius" type="number" value={node.radius} onCommit={(v) => num(v) !== undefined && update("Corner radius", { radius: Math.max(0, num(v)!) })} />
        </Section>
      )}

      {node.type === "image" && (
        <Section title="Image">
          <label className="field">
            <span className="field-label">Asset</span>
            <select value={node.asset_id} onChange={(ev) => update("Replace image", { asset_id: ev.target.value })}>
              {Object.entries(project.assets)
                .filter(([, a]) => a.kind === "image")
                .map(([id]) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Fit</span>
            <select value={node.fit} onChange={(ev) => update("Fit", { fit: ev.target.value as "contain" | "cover" | "fill" })}>
              <option value="contain">Contain</option>
              <option value="cover">Cover</option>
              <option value="fill">Stretch</option>
            </select>
          </label>
        </Section>
      )}

      <Section title="Position and size">
        <div className="grid2">
          <CommitInput testId="field-x" label="X" type="number" value={t.x} onCommit={(v) => num(v) !== undefined && update("Move", { transform: { x: num(v)! } })} />
          <CommitInput testId="field-y" label="Y" type="number" value={t.y} onCommit={(v) => num(v) !== undefined && update("Move", { transform: { y: num(v)! } })} />
          <CommitInput label="Width" type="number" value={t.width} onCommit={(v) => (num(v) ?? 0) > 0 && update("Resize", { transform: { width: num(v)! } })} />
          <CommitInput label="Height" type="number" value={t.height} onCommit={(v) => (num(v) ?? 0) > 0 && update("Resize", { transform: { height: num(v)! } })} />
          <CommitInput label="Rotation" type="number" value={t.rotation} suffix="°" onCommit={(v) => num(v) !== undefined && update("Rotate", { transform: { rotation: num(v)! } })} />
          <CommitInput
            label="Opacity"
            type="number"
            value={Math.round(t.opacity * 100)}
            suffix="%"
            onCommit={(v) => num(v) !== undefined && update("Opacity", { transform: { opacity: Math.min(1, Math.max(0, num(v)! / 100)) } })}
          />
        </div>
      </Section>

      {comp.kind === "video" && <TimingSection comp={comp} node={node} />}
    </>
  );
}

function fontLabel(project: Project, font: FontRef): string {
  if (isTokenRef(font)) return font.token;
  return `asset:${font.asset_id}`;
}

function TextSection({ project, comp, node }: { project: Project; comp: Composition; node: TextNode }) {
  const edit = useEditor((s) => s.edit);
  const assetsVersion = useEditor((s) => s.assetsVersion);
  const tick = useEditor((s) => s.tick);
  const update = (label: string, set: Extract<PatchOp, { op: "update_node" }>["set"]) => edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set }]);
  const style = node.style;
  const bound = "variable" in node.text ? node.text.variable : undefined;
  const value = bound ? (project.variables[bound]?.value ?? "") : "literal" in node.text ? node.text.literal : "";
  const usedIn = bound ? usageOf(project, "variable", bound) : [];

  // Simple quality check: does the text fit its box with the real font metrics?
  const overflow = useMemo(() => {
    try {
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) return false;
      const item = evaluateNode(project, comp, node, comp.kind === "video" ? tick : 0);
      return item.type === "text" && layoutText(ctx as unknown as Ctx2D, item, paintResources(project)).overflow;
    } catch {
      return false;
    }
  }, [project, comp, node, tick, assetsVersion]);

  const fontOptions = [
    ...Object.entries(project.tokens)
      .filter(([, t]) => t.type === "font")
      .map(([name, t]) => ({ key: name, label: `${name} · ${t.type === "font" ? (project.assets[t.asset_id]?.family ?? t.asset_id) : ""}`, value: { token: name } as FontRef })),
    ...Object.entries(project.assets)
      .filter(([, a]) => a.kind === "font")
      .map(([id, a]) => ({ key: `asset:${id}`, label: `${a.family ?? id} (this layer only)`, value: { asset_id: id } as FontRef })),
  ];

  return (
    <Section title="Text" testId="text-section">
      {bound ? (
        <div className="shared-note" data-testid="shared-note">
          Shared copy <strong>{bound}</strong>, used in {usedIn.map((id) => compName(project, id)).join(" and ")}. Editing it updates all of them.
        </div>
      ) : (
        <div className="shared-note muted">Local text: only this layer changes.</div>
      )}
      <CommitTextArea
        testId="text-content"
        value={value}
        rows={3}
        onCommit={(v) =>
          bound
            ? void edit(`Edit shared copy "${bound}"`, [{ op: "set_variable", name: bound, variable: { ...project.variables[bound]!, value: v } }])
            : void update("Edit text", { text: { literal: v } })
        }
      />
      <div className="row-actions">
        {bound ? (
          <button data-testid="unlink-text" onClick={() => void update("Make text local", { text: { literal: value } })}>
            Make local to this layer
          </button>
        ) : (
          Object.keys(project.variables).length > 0 && (
            <select defaultValue="" onChange={(ev) => ev.target.value && void update("Link text", { text: { variable: ev.target.value } })}>
              <option value="">Link to shared copy…</option>
              {Object.keys(project.variables).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          )
        )}
      </div>
      {overflow && (
        <p className="warning" data-testid="overflow-warning">
          Text does not fit its box. Make the box bigger, the font smaller or the copy shorter.
        </p>
      )}
      <label className="field">
        <span className="field-label">Font</span>
        <select
          data-testid="font-select"
          value={fontLabel(project, style.font)}
          onChange={(ev) => {
            const option = fontOptions.find((o) => o.key === ev.target.value);
            if (option) void update("Font", { style: { font: option.value } });
          }}
        >
          {fontOptions.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid2">
        <CommitInput testId="font-size" label="Size" type="number" value={style.size} suffix="px" onCommit={(v) => (num(v) ?? 0) > 0 && update("Font size", { style: { size: num(v)! } })} />
        <CommitInput label="Line height" type="number" step={0.05} value={style.line_height} onCommit={(v) => (num(v) ?? 0) > 0 && update("Line height", { style: { line_height: num(v)! } })} />
        <CommitInput label="Letter spacing" type="number" value={style.letter_spacing} suffix="px" onCommit={(v) => num(v) !== undefined && update("Letter spacing", { style: { letter_spacing: num(v)! } })} />
      </div>
      <PaintField project={project} label="Colour" value={style.color} onCommit={(color) => update("Text colour", { style: { color } })} testId="text-color" />
      <div className="field">
        <span className="field-label">Align</span>
        <span className="segmented">
          {(["left", "center", "right"] as const).map((a) => (
            <button key={a} className={style.align === a ? "on" : ""} onClick={() => update("Align", { style: { align: a } })}>
              {a}
            </button>
          ))}
        </span>
      </div>
      <div className="field">
        <span className="field-label">Vertical</span>
        <span className="segmented">
          {(["top", "middle", "bottom"] as const).map((a) => (
            <button key={a} className={style.vertical_align === a ? "on" : ""} onClick={() => update("Vertical align", { style: { vertical_align: a } })}>
              {a}
            </button>
          ))}
        </span>
      </div>
    </Section>
  );
}

function TimingSection({ comp, node }: { comp: Extract<Composition, { kind: "video" }>; node: Node }) {
  const edit = useEditor((s) => s.edit);
  const start = node.timing?.start ?? 0;
  const duration = node.timing?.duration ?? comp.duration;
  const setTiming = (label: string, nextStart: number, nextDuration: number) => {
    const frame = ticksPerFrame(comp.fps);
    const s = Math.max(0, Math.min(snapToFrame(nextStart, comp.fps), comp.duration - frame));
    const d = Math.max(frame, Math.min(snapToFrame(nextDuration, comp.fps), comp.duration - s));
    void edit(`${label} (${node.name})`, [{ op: "update_node", node_id: node.node_id, set: { timing: { start: s, duration: d } } }]);
  };
  return (
    <Section title="Timing">
      <div className="grid2">
        <CommitInput testId="timing-start" label="Start" type="number" step={0.1} suffix="s" value={Math.round(ticksToSeconds(start) * 1000) / 1000} onCommit={(v) => num(v) !== undefined && setTiming("Move in time", secondsToTicks(num(v)!), duration)} />
        <CommitInput label="Duration" type="number" step={0.1} suffix="s" value={Math.round(ticksToSeconds(duration) * 1000) / 1000} onCommit={(v) => (num(v) ?? 0) > 0 && setTiming("Trim", start, secondsToTicks(num(v)!))} />
      </div>
      {node.animations?.length ? <p className="muted">Animated: {node.animations.map((a) => a.property).join(", ")}. Keyframes are shown on the timeline.</p> : null}
    </Section>
  );
}

function SharedPanel({ project }: { project: Project }) {
  const edit = useEditor((s) => s.edit);
  const names = (ids: string[]) => ids.map((id) => compName(project, id)).join(", ") || "not used";
  return (
    <>
      <Section title="Shared copy" testId="shared-copy">
        {Object.entries(project.variables).map(([name, v]) => (
          <div key={name} className="shared-row">
            <div className="shared-row-head">
              <strong>{name}</strong>
              <span className="muted">{names(usageOf(project, "variable", name))}</span>
            </div>
            <CommitTextArea testId={`var-${name}`} value={v.value} onCommit={(value) => void edit(`Edit shared copy "${name}"`, [{ op: "set_variable", name, variable: { ...v, value } }])} />
          </div>
        ))}
      </Section>
      <Section title="Brand" testId="brand">
        {Object.entries(project.tokens).map(([name, token]) => (
          <div key={name} className="token-row">
            <span className="token-name" title={`Used in ${names(usageOf(project, "token", name))}`}>
              {name}
            </span>
            {token.type === "color" && (
              <span className="token-color">
                <ColorInput
                  testId={`token-${name}`}
                  label={name}
                  value={token.value.slice(0, 7)}
                  onCommit={(value) => void edit(`Brand colour ${name}`, [{ op: "set_token", name, token: { type: "color", value } }])}
                />
                <code>{token.value}</code>
              </span>
            )}
            {token.type === "font" && (
              <select
                data-testid={`token-${name}`}
                value={token.asset_id}
                onChange={(ev) => void edit(`Brand font ${name}`, [{ op: "set_token", name, token: { type: "font", asset_id: ev.target.value } }])}
              >
                {Object.entries(project.assets)
                  .filter(([, a]) => a.kind === "font")
                  .map(([id, a]) => (
                    <option key={id} value={id}>
                      {a.family ?? id}
                    </option>
                  ))}
              </select>
            )}
            {token.type === "number" && <code>{token.value}</code>}
          </div>
        ))}
      </Section>
    </>
  );
}
