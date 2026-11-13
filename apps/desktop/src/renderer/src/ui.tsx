import { useEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { ChevronDown } from "lucide-react";
import { isTokenRef, type EditabilityLevel, type Paint, type Project } from "@layerstage/core";

/**
 * Compact number field with an inline label. Dragging the label left or right
 * scrubs the value (Shift for 10x steps); typing commits on Enter or blur.
 */
export function NumberField(props: {
  label: string;
  value: number;
  onCommit(value: number): void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  testId?: string;
  disabled?: boolean;
  precision?: number;
  title?: string;
}) {
  const precision = props.precision ?? 0;
  const show = (v: number) => (precision ? String(Math.round(v * 10 ** precision) / 10 ** precision) : String(Math.round(v)));
  const [draft, setDraft] = useState(show(props.value));
  const scrub = useRef<{ x: number; start: number; moved: boolean } | undefined>(undefined);
  const [live, setLive] = useState<number | undefined>(undefined);
  useEffect(() => setDraft(show(props.value)), [props.value]);
  const clamp = (v: number) => Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, v));
  const commitDraft = () => {
    const n = Number(draft);
    if (!Number.isFinite(n) || draft.trim() === "") return setDraft(show(props.value));
    const v = clamp(n);
    if (v !== props.value) props.onCommit(v);
    else setDraft(show(props.value));
  };
  const step = props.step ?? 1;
  const onDown = (e: RPointerEvent) => {
    if (props.disabled) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, start: props.value, moved: false };
  };
  const onMove = (e: RPointerEvent) => {
    const s = scrub.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 2) s.moved = true;
    if (!s.moved) return;
    const v = clamp(s.start + Math.round(dx / 2) * step * (e.shiftKey ? 10 : 1));
    setLive(v);
    setDraft(show(v));
  };
  const onUp = () => {
    const s = scrub.current;
    scrub.current = undefined;
    if (s?.moved && live !== undefined && live !== props.value) props.onCommit(live);
    setLive(undefined);
  };
  return (
    <label className={`num-field${props.disabled ? " disabled" : ""}`} title={props.title}>
      <span className="num-label" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
        {props.label}
      </span>
      <input
        data-testid={props.testId}
        inputMode="decimal"
        value={draft}
        disabled={props.disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setDraft(show(props.value));
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const v = clamp(props.value + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
            props.onCommit(v);
          }
          e.stopPropagation();
        }}
      />
      {props.suffix && <span className="num-suffix">{props.suffix}</span>}
    </label>
  );
}

/** A text input that commits on Enter or blur, and resets on Escape. */
export function TextField(props: { value: string; onCommit(value: string): void; testId?: string; placeholder?: string }) {
  const [draft, setDraft] = useState(props.value);
  useEffect(() => setDraft(props.value), [props.value]);
  return (
    <input
      className="text-field"
      data-testid={props.testId}
      value={draft}
      placeholder={props.placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== props.value && props.onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setDraft(props.value);
        e.stopPropagation();
      }}
    />
  );
}

/** Multi-line text that commits on blur or Ctrl/Cmd+Enter. */
export function CommitTextArea(props: { value: string; onCommit(value: string): void; testId?: string; rows?: number; placeholder?: string }) {
  const [draft, setDraft] = useState(props.value);
  useEffect(() => setDraft(props.value), [props.value]);
  return (
    <textarea
      className="text-area"
      data-testid={props.testId}
      rows={props.rows ?? 2}
      value={draft}
      placeholder={props.placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== props.value && props.onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur();
        if (e.key === "Escape") setDraft(props.value);
        e.stopPropagation();
      }}
    />
  );
}

/**
 * Native colour picker that commits once when the picker closes (the DOM
 * "change" event), not on every intermediate "input" event, so dragging the
 * picker does not create dozens of revisions.
 */
export function ColorInput(props: { value: string; onCommit(value: string): void; label: string; testId?: string; disabled?: boolean; title?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(props.value);
  const commitRef = useRef(props.onCommit);
  commitRef.current = props.onCommit;
  useEffect(() => setDraft(props.value), [props.value]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onChange = () => {
      if (el.value.toLowerCase() !== props.value.toLowerCase()) commitRef.current(el.value);
    };
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, [props.value]);
  return (
    <span className="color-input" style={{ background: draft }} title={props.title}>
      <input ref={ref} type="color" data-testid={props.testId} aria-label={props.label} disabled={props.disabled} value={draft} onChange={(e) => setDraft(e.target.value)} />
    </span>
  );
}

/** Collapsible inspector section. */
export function Section(props: { title: string; children: ReactNode; aside?: ReactNode; testId?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(props.defaultOpen ?? true);
  return (
    <section className={`section${open ? "" : " closed"}`} data-testid={props.testId}>
      <header className="section-head">
        <button className="section-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <ChevronDown size={13} className="chev" />
          <span>{props.title}</span>
        </button>
        {props.aside}
      </header>
      {open && <div className="section-body">{props.children}</div>}
    </section>
  );
}

const LEVEL_LABEL: Record<EditabilityLevel, string> = { native: "Native", ai_reconstructed: "AI reconstructed", flattened: "Flattened" };

export function LevelBadge(props: { level: EditabilityLevel; prefix?: string; compact?: boolean }) {
  const text = props.compact ? LEVEL_LABEL[props.level].slice(0, 1) : `${props.prefix ? `${props.prefix} ` : ""}${LEVEL_LABEL[props.level]}`;
  return (
    <span className={`badge level-${props.level}`} title={`${props.prefix ? `${props.prefix}: ` : ""}${LEVEL_LABEL[props.level]}`}>
      {text}
    </span>
  );
}

export function colorTokens(project: Project): string[] {
  return Object.entries(project.tokens)
    .filter(([, t]) => t.type === "color")
    .map(([name]) => name);
}

export function paintHex(project: Project, paint: Paint): string {
  if (!isTokenRef(paint)) return paint;
  const t = project.tokens[paint.token];
  return t?.type === "color" ? t.value : "#000000";
}

/** Brand swatches plus a custom colour. A token swatch keeps the layer linked to the brand. */
export function PaintField(props: { project: Project; value: Paint; onCommit(value: Paint): void; label: string; testId?: string }) {
  const tokens = colorTokens(props.project);
  const tokenName = isTokenRef(props.value) ? props.value.token : "";
  const hex = paintHex(props.project, props.value);
  return (
    <div className="paint-field" data-testid={props.testId}>
      <span className="field-label">{props.label}</span>
      <div className="swatches">
        {tokens.map((t) => (
          <button
            key={t}
            className={`swatch${tokenName === t ? " on" : ""}`}
            style={{ background: paintHex(props.project, { token: t }) }}
            title={`Brand ${t}: changes to this token update every layer that uses it`}
            aria-label={`Use ${t}`}
            data-testid={props.testId ? `${props.testId}-${t}` : undefined}
            onClick={() => props.onCommit({ token: t })}
          />
        ))}
        <span className={`swatch custom${tokenName ? "" : " on"}`} title="Custom colour for this layer only">
          <ColorInput label={`${props.label} custom colour`} value={hex.slice(0, 7)} onCommit={(v) => props.onCommit(v)} />
        </span>
      </div>
      <span className="paint-caption">{tokenName ? `Linked to ${tokenName}` : `Custom ${hex}`}</span>
    </div>
  );
}

export function Segmented<T extends string>(props: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange(value: T): void; testId?: string }) {
  return (
    <div className="segmented" data-testid={props.testId} role="radiogroup">
      {props.options.map((o) => (
        <button key={o.value} role="radio" aria-checked={props.value === o.value} title={o.title} className={props.value === o.value ? "on" : ""} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function formatSeconds(seconds: number): string {
  return `${(Math.round(seconds * 100) / 100).toFixed(2)}s`;
}
