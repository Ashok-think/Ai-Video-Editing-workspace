/**
 * Before and after: two real frames of the same moment, compared with a slider.
 * The slider is a native range input, so it works with the keyboard and screen
 * readers; only clip-path changes as it moves.
 */
import { useId, useState } from "react";

export default function BeforeAfter({ before, after, beforeLabel, afterLabel, alt }: { before: string; after: string; beforeLabel: string; afterLabel: string; alt: string }) {
  const [split, setSplit] = useState(50);
  const id = useId();
  return (
    <div className="ba">
      <div className="ba-frame" style={{ ["--split" as string]: `${split}%` }}>
        <img src={before} alt={`${alt}: ${beforeLabel}`} width={1280} height={720} loading="lazy" decoding="async" />
        <img className="ba-after" src={after} alt={`${alt}: ${afterLabel}`} width={1280} height={720} loading="lazy" decoding="async" />
        <span className="ba-line" aria-hidden="true" />
        <span className="ba-tag ba-tag-before" aria-hidden="true">
          {beforeLabel}
        </span>
        <span className="ba-tag ba-tag-after" aria-hidden="true">
          {afterLabel}
        </span>
      </div>
      <label className="ba-control" htmlFor={id}>
        <span>{beforeLabel}</span>
        <input id={id} type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-valuetext={`${100 - split}% ${afterLabel}`} />
        <span>{afterLabel}</span>
      </label>
    </div>
  );
}
