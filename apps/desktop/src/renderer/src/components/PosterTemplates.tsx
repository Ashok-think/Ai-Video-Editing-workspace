/**
 * Home: poster templates for the editable editor. Each card shows the template as it is really built (thumbnails
 * rendered by scripts/poster-proof/templates.ts); choosing one creates a poster of native layers on brand tokens
 * that the person retypes, re-photos and restyles. The sample photos are CC0, public domain or NASA.
 */
import { useState } from "react";
import { POSTER_TEMPLATES } from "@layerstage/edits";
import type { NewProjectFormat, NewProjectRequest } from "../../../shared/api.ts";
import { preferredRatio } from "../studio-target.ts";

const THUMBS = import.meta.glob("../assets/poster-templates/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const thumb = (id: string) => THUMBS[`../assets/poster-templates/${id}.jpg`];
const FORMATS: { format: NewProjectFormat; hint: string }[] = [
  { format: "4:5", hint: "Feed post" },
  { format: "1:1", hint: "Square" },
  { format: "9:16", hint: "Story" },
  { format: "16:9", hint: "Thumbnail, banner" },
];

export function PosterTemplates({ busy, create }: { busy: boolean; create(request: NewProjectRequest): void }) {
  const [format, setFormat] = useState<NewProjectFormat>(() => preferredRatio("image") as NewProjectFormat);
  return (
    <section className="home-templates poster-templates">
      <div className="home-projects-head">
        <h2>Poster templates</h2>
        <span className="muted small">Real layouts with editable text, photo and brand colours</span>
        <div className="tl-spacer" />
        <div className="format-row" role="radiogroup" aria-label="Poster format">
          {FORMATS.map((f) => (
            <button key={f.format} role="radio" aria-checked={format === f.format} className={`format-chip${format === f.format ? " on" : ""}`} data-testid={`poster-template-format-${f.format}`} title={f.hint} onClick={() => setFormat(f.format)}>
              <span className={`ratio r-${f.format.replace(":", "-")}`} />
              {f.format}
            </button>
          ))}
        </div>
      </div>
      <div className="template-row" data-testid="poster-templates">
        {POSTER_TEMPLATES.map((t) => (
          <button key={t.id} className="template-card poster-template-card" data-testid={`poster-template-${t.id}`} disabled={busy} onClick={() => create({ kind: "image", format, template: t.id })}>
            <span className="template-art poster-template-art">{thumb(t.id) ? <img src={thumb(t.id)} alt="" loading="lazy" /> : <span>{t.words.headline}</span>}</span>
            <strong>{t.name}</strong>
            <span className="muted small">{t.hint}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
