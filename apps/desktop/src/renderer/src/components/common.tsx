import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { X as XIcon } from "lucide-react";
import { evaluateComposition, type Composition, type Project } from "@layerstage/core";
import { paintDisplayList, type Ctx2D } from "@layerstage/render";
import { paintResources } from "../assets.ts";
import { useEditor } from "../store.ts";

/** Small live render of a composition at a given tick, using the same painter as export. */
export function Thumbnail({ project, comp, tick = 0, height, className }: { project: Project; comp: Composition; tick?: number; height: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const assetsVersion = useEditor((s) => s.assetsVersion);
  const width = Math.round((comp.stage.width / comp.stage.height) * height);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = canvas.width / comp.stage.width;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    try {
      paintDisplayList(ctx as unknown as Ctx2D, evaluateComposition(project, comp.composition_id, comp.kind === "video" ? Math.min(tick, comp.duration - 1) : 0), paintResources(project));
    } catch {
      // A half-loaded project: leave the thumbnail blank.
    }
  }, [project, comp, tick, width, height, assetsVersion]);
  return <canvas ref={ref} className={className} style={{ width, height }} />;
}

/** Draggable divider between two panes. `axis` x resizes widths, y resizes heights. */
export function Splitter({ axis, onDrag, onDoubleClick, testId }: { axis: "x" | "y"; onDrag(delta: number): void; onDoubleClick?(): void; testId?: string }) {
  const last = useRef<number>(0);
  const [active, setActive] = useState(false);
  const down = (e: RPointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    last.current = axis === "x" ? e.clientX : e.clientY;
    setActive(true);
  };
  const move = (e: RPointerEvent) => {
    if (!active) return;
    const now = axis === "x" ? e.clientX : e.clientY;
    onDrag(now - last.current);
    last.current = now;
  };
  return (
    <div
      className={`splitter splitter-${axis}${active ? " active" : ""}`}
      data-testid={testId}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => setActive(false)}
      onLostPointerCapture={() => setActive(false)}
      onDoubleClick={onDoubleClick}
      role="separator"
      tabIndex={0}
      aria-label={axis === "x" ? "Resize side panel" : "Resize timeline"}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      onKeyDown={(event) => {
        const direction = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
        if (!direction.includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        onDrag(event.key === direction[0] ? -16 : 16);
      }}
    />
  );
}

/** A button that opens a small menu below it. Closes on outside click or Escape. */
export function MenuButton({ label, children, className, title, testId, align = "left" }: { label: ReactNode; children: (close: () => void) => ReactNode; className?: string; title?: string; testId?: string; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button className={className} title={title} data-testid={testId} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && (
        <div className={`menu menu-${align}`} role="menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Measures an element's content box. */
export function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

export function IconButton({ icon, label, onClick, disabled, active, testId, shortcut, className }: { icon: ReactNode; label: string; onClick?(): void; disabled?: boolean; active?: boolean; testId?: string; shortcut?: string; className?: string }) {
  return (
    <button
      className={`icon-button${active ? " on" : ""}${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      data-testid={testId}
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
    >
      {icon}
    </button>
  );
}

/** The LayerStage mark: three stacked layers. */
export function AppMark({ size = 18 }: { size?: number }) {
  return (
    <span className="app-mark" aria-hidden style={{ width: size + 8, height: size + 8 }}>
      <svg viewBox="0 0 24 24" width={size} height={size}>
        <path d="M12 3 21 7.5 12 12 3 7.5Z" fill="#ffffff" opacity=".95" />
        <path d="M12 8.2 21 12.7 12 17.2 3 12.7Z" fill="var(--accent-2)" opacity=".85" />
        <path d="M12 13.4 21 17.9 12 22.4 3 17.9Z" fill="var(--accent)" />
      </svg>
    </span>
  );
}

/** A centred dialog over a dimmed page. Closes on Escape and on a click outside. */
export function Modal({ title, onClose, children, testId, wide }: { title: string; onClose(): void; children: ReactNode; testId?: string; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close" title="Close (Esc)" data-testid="modal-close" onClick={onClose}>
            <XIcon size={15} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
