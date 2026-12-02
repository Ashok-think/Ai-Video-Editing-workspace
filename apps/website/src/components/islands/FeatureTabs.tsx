/**
 * A tabbed tour of the app: each tab shows a real screenshot and what it does.
 * ARIA tabs (arrow keys, Home and End move between tabs). The pictures
 * cross-fade with CSS opacity, so nothing reflows. Rendered on the server, so
 * the first tab is there before JavaScript loads.
 */
import { useId, useRef, useState, type KeyboardEvent } from "react";

export interface Tab {
  id: string;
  label: string;
  title: string;
  text: string;
  points: string[];
  shot: string;
  alt: string;
}

export default function FeatureTabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (to: number) => {
    const next = (to + tabs.length) % tabs.length;
    setActive(next);
    buttons.current[next]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(active + 1));
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(active - 1));
    else if (e.key === "Home") (e.preventDefault(), move(0));
    else if (e.key === "End") (e.preventDefault(), move(tabs.length - 1));
  };
  const tab = tabs[active]!;
  return (
    <div className="tabs">
      <div className="tab-list" role="tablist" aria-label="LayerStage features" onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={i === active}
            aria-controls={`${base}-panel`}
            tabIndex={i === active ? 0 : -1}
            className={`tab${i === active ? " on" : ""}`}
            onClick={() => setActive(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="tab-panel" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${tab.id}`}>
        <div className="tab-copy" key={tab.id}>
          <h3>{tab.title}</h3>
          <p>{tab.text}</p>
          <ul className="ticks">
            {tab.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <div className="tab-shots shot-frame">
          {tabs.map((t, i) => (
            <img
              key={t.id}
              className={i === active ? "on" : ""}
              src={`/media/app/${t.shot}-1600.webp`}
              srcSet={`/media/app/${t.shot}-960.webp 960w, /media/app/${t.shot}-1600.webp 1600w, /media/app/${t.shot}-2400.webp 2400w`}
              sizes="(max-width: 1020px) 100vw, 760px"
              width={1600}
              height={1000}
              alt={i === active ? t.alt : ""}
              aria-hidden={i === active ? undefined : true}
              loading="lazy"
              decoding="async"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
