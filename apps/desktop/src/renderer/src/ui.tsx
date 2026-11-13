import { useEffect, useRef, useState, type ReactNode } from "react";
import { isTokenRef, type EditabilityLevel, type Paint, type Project } from "@layerstage/core";

/** A text or number input that commits on Enter or blur, and resets on Escape. */
export function CommitInput(props: {
  value: string | number;
  onCommit(value: string): void;
  type?: "text" | "number";
  step?: number;
  min?: number;
  max?: number;
  label?: string;
  testId?: string;
  disabled?: boolean;
  suffix?: string;
}) {
  const [draft, setDraft] = useState(String(props.value));
  useEffect(() => setDraft(String(props.value)), [props.value]);
  const commit = () => {
    if (draft !== String(props.value)) props.onCommit(draft);
  };
  return (
    <label className="field">
      {props.label && <span className="field-label">{props.label}</span>}
      <span className="field-input">
        <input
          data-testid={props.testId}
          type={props.type ?? "text"}
          step={props.step}
          min={props.min}
          max={props.max}
          value={draft}
          disabled={props.disabled}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setDraft(String(props.value));
            e.stopPropagation();
          }}
        />
        {props.suffix && <span className="suffix">{props.suffix}</span>}
      </span>
    </label>
  );
}

/** Multi-line text that commits on blur or Ctrl/Cmd+Enter. */
export function CommitTextArea(props: { value: string; onCommit(value: string): void; testId?: string; rows?: number }) {
  const [draft, setDraft] = useState(props.value);
  useEffect(() => setDraft(props.value), [props.value]);
  return (
    <textarea
      data-testid={props.testId}
      rows={props.rows ?? 2}
      value={draft}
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
    <input
      ref={ref}
      type="color"
      data-testid={props.testId}
      aria-label={props.label}
      title={props.title}
      disabled={props.disabled}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
    />
  );
}

export function Section(props: { title: string; children: ReactNode; aside?: ReactNode; testId?: string }) {
  return (
    <section className="section" data-testid={props.testId}>
      <header className="section-head">
        <h3>{props.title}</h3>
        {props.aside}
      </header>
      <div className="section-body">{props.children}</div>
    </section>
  );
}

const LEVEL_LABEL: Record<EditabilityLevel, string> = { native: "Native", ai_reconstructed: "AI reconstructed", flattened: "Flattened" };

export function LevelBadge(props: { level: EditabilityLevel; prefix?: string; compact?: boolean }) {
  return (
    <span className={`badge level-${props.level}`} title={`${props.prefix ? `${props.prefix}: ` : ""}${LEVEL_LABEL[props.level]}`}>
      {props.compact ? LEVEL_LABEL[props.level].slice(0, 1) : `${props.prefix ? `${props.prefix} ` : ""}${LEVEL_LABEL[props.level]}`}
    </span>
  );
}

export function colorTokens(project: Project): string[] {
  return Object.entries(project.tokens)
    .filter(([, t]) => t.type === "color")
    .map(([name]) => name);
}

/** Picks a colour token or a custom hex colour. */
export function PaintField(props: { project: Project; value: Paint; onCommit(value: Paint): void; label: string; testId?: string }) {
  const tokens = colorTokens(props.project);
  const tokenName = isTokenRef(props.value) ? props.value.token : "";
  const hex = isTokenRef(props.value)
    ? (() => {
        const t = props.project.tokens[props.value.token];
        return t?.type === "color" ? t.value : "#000000";
      })()
    : props.value;
  return (
    <div className="field">
      <span className="field-label">{props.label}</span>
      <span className="paint-field">
        <select
          data-testid={props.testId ? `${props.testId}-token` : undefined}
          value={tokenName}
          onChange={(e) => props.onCommit(e.target.value ? { token: e.target.value } : hex.slice(0, 7))}
        >
          {tokens.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          <option value="">Custom colour</option>
        </select>
        <ColorInput
          label={`${props.label} colour`}
          value={hex.slice(0, 7)}
          disabled={Boolean(tokenName)}
          onCommit={(value) => props.onCommit(value)}
          title={tokenName ? `Uses brand token ${tokenName}. Change the token in Brand to update every composition.` : "Custom colour for this layer only"}
        />
      </span>
    </div>
  );
}

export function formatSeconds(seconds: number): string {
  return `${(Math.round(seconds * 100) / 100).toFixed(2)}s`;
}
