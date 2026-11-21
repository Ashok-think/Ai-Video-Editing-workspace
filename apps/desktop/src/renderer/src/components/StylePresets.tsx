import { useEffect, useState } from "react";
import { Adjust } from "@layerstage/core";
import type { StyleReference } from "../../../shared/api.ts";
import { thumbnailOf } from "../actions.ts";
import { readStyles, styleFields, styleFromComposition, styleKeys, writeStyles, type SavedStyle } from "../saved-styles.ts";
import { useComposition, useEditor } from "../store.ts";
import { Modal } from "./common.tsx";

export function StylePresets({ onClose }: { onClose(): void }) {
  const comp = useComposition();
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const edit = useEditor((s) => s.edit);
  const tick = useEditor((s) => s.tick);
  const [styles, setStyles] = useState(readStyles);
  const [draft, setDraft] = useState<SavedStyle>();
  const [references, setReferences] = useState<StyleReference[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    if (backend?.styleReferences) void backend.styleReferences().then(
      (items) => { if (current) setReferences(items); },
      (problem: Error) => { if (current) setError(problem.message); },
    );
    return () => { current = false; };
  }, [backend]);

  const persist = (next: SavedStyle[]) => {
    try { writeStyles(next); setStyles(next); setError(""); return true; }
    catch (problem) { setError((problem as Error).message); return false; }
  };

  const importReferences = async () => {
    if (!backend?.styleReferences) return;
    setBusy(true);
    try { setReferences(await backend.styleReferences(true)); setError(""); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  };

  return <Modal title="Style library" onClose={onClose} testId="style-library" wide>
    <div className="saved-style-grid">
      <nav aria-label="Saved styles">
        <button className="btn" disabled={!comp || !project} onClick={() => {
          if (comp && project) setDraft(styleFromComposition(comp, thumbnailOf(project, comp.composition_id, tick)));
        }}>Capture current composition</button>
        {styles.map((item) => <button type="button" className="saved-style-card" key={item.id} aria-pressed={draft?.id === item.id} onClick={() => setDraft(item)}>
          {item.thumbnail && <img alt="" src={item.thumbnail}/>}<span>{item.name}</span>
        </button>)}
      </nav>
      {draft ? <div className="saved-style-fields">
        <label className="field">Style name<input value={draft.name} maxLength={70} onChange={(e) => setDraft({ ...draft, name: e.currentTarget.value })}/></label>
        {styleKeys.map((key) => <label className="field" key={key}>{styleFields[key]}<textarea rows={2} value={draft.notes[key] ?? ""} maxLength={600} onChange={(e) => setDraft({ ...draft, notes: { ...draft.notes, [key]: e.currentTarget.value } })}/></label>)}
        <fieldset>
          <legend>Colour grade</legend>
          {(["contrast", "saturation", "temperature"] as const).map((key) => <label className="field" key={key}>
            {key[0]!.toUpperCase() + key.slice(1)}
            <input type="range" min={-100} max={100} value={draft.grade?.[key] ?? 0}
              onChange={(e) => setDraft({ ...draft, grade: { ...draft.grade, [key]: Number(e.currentTarget.value) } })}/>
            <output>{draft.grade?.[key] ?? 0}</output>
          </label>)}
        </fieldset>
        <fieldset>
          <legend>Reference library</legend>
          {backend?.styleReferences && <button className="btn small ghost" disabled={busy} onClick={() => void importReferences()}>Import images or videos</button>}
          {references.map((item) => <label className="style-reference" key={item.id}>
            <input type="checkbox" checked={draft.references.includes(item.id)} disabled={draft.references.length >= 8 && !draft.references.includes(item.id)} onChange={(e) => setDraft({ ...draft, references: e.currentTarget.checked ? [...draft.references, item.id] : draft.references.filter((id) => id !== item.id) })}/>
            {item.name}
          </label>)}
        </fieldset>
        <div className="row-actions">
          <button className="btn" disabled={!draft.name.trim()} onClick={() => persist([...styles.filter((item) => item.id !== draft.id), { ...draft, name: draft.name.trim() }])}>Save style</button>
          {comp && draft.grade && <button className="btn ghost" onClick={() => {
            const grade = Adjust.safeParse(draft.grade);
            if (grade.success) void edit("Apply saved colour grade", [{ op:"update_composition", composition_id:comp.composition_id, set:{grade:grade.data} }]);
          }}>Apply colour grade</button>}
          {styles.some((item) => item.id === draft.id) && <button className="btn ghost" onClick={() => {
            if (persist(styles.filter((item) => item.id !== draft.id))) setDraft(undefined);
          }}>Remove preset</button>}
        </div>
      </div> : <p className="panel-note">Capture a composition to save its look for a new Studio brief.</p>}
    </div>
    {error && <p className="warning" role="alert">{error}</p>}
  </Modal>;
}
