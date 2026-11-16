/**
 * Font picker in the style of CapCut's: every font shown in its own face,
 * grouped (in this project, bold, fun, clean, elegant, handwritten, retro,
 * Hindi), with search. Library fonts are added to the project when picked.
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { isTokenRef, type FontRef, type Project } from "@layerstage/core";
import { FONT_CATEGORIES, FONT_LIBRARY, libraryAssetId, type FontCategory, type LibraryFont } from "@layerstage/fonts";
import { paintResources } from "../assets.ts";
import { loadPreviews, previewFamily } from "../font-library.ts";
import { useEditor } from "../store.ts";

type Group = "project" | FontCategory;

interface Row {
  key: string;
  label: string;
  hint?: string;
  family: string;
  /** Font reference to use, or a library font to add first. */
  ref?: FontRef;
  library?: LibraryFont;
}

/** Name of the font a reference points to. */
export function fontLabel(project: Project, font: FontRef): string {
  if (isTokenRef(font)) {
    const t = project.tokens[font.token];
    const family = t?.type === "font" ? (project.assets[t.asset_id]?.family ?? t.asset_id) : font.token;
    return `${family} · brand`;
  }
  return project.assets[font.asset_id]?.family ?? font.asset_id;
}

function fontFamilyOf(project: Project, font: FontRef): string {
  const assetId = isTokenRef(font) ? (project.tokens[font.token]?.type === "font" ? (project.tokens[font.token] as { asset_id: string }).asset_id : "") : font.asset_id;
  return paintResources(project).fontFamily!(assetId);
}

function projectRows(project: Project): Row[] {
  const rows: Row[] = [];
  for (const [name, t] of Object.entries(project.tokens)) {
    if (t.type !== "font") continue;
    rows.push({ key: `token:${name}`, label: project.assets[t.asset_id]?.family ?? t.asset_id, hint: `brand ${name}`, family: fontFamilyOf(project, { token: name }), ref: { token: name } });
  }
  for (const [id, a] of Object.entries(project.assets)) {
    if (a.kind !== "font") continue;
    rows.push({ key: `asset:${id}`, label: a.family ?? id, hint: "in project", family: fontFamilyOf(project, { asset_id: id }), ref: { asset_id: id } });
  }
  return rows;
}

/** The searchable list. Used inside the picker and in the Text panel. */
export function FontList({ onPick, selectedKey, testId }: { onPick(ref: FontRef): void | Promise<void>; selectedKey?: string; testId?: string }) {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const setNotice = useEditor((s) => s.setNotice);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group | "all">("all");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<string>();
  useEffect(() => {
    let live = true;
    void loadPreviews().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  const rows = useMemo(() => {
    if (!project) return [];
    const inProject = projectRows(project);
    const added = new Set(Object.keys(project.assets));
    const library: Row[] = FONT_LIBRARY.filter((f) => !added.has(libraryAssetId(f))).map((f) => ({ key: `lib:${f.id}`, label: f.name, hint: FONT_CATEGORIES.find((c) => c.id === f.category)?.label, family: previewFamily(f), library: f }));
    const all = [...inProject.map((r) => ({ ...r, group: "project" as Group })), ...library.map((r) => ({ ...r, group: r.library!.category as Group }))];
    const q = query.trim().toLowerCase();
    return all.filter((r) => (group === "all" || r.group === group) && (!q || `${r.label} ${r.hint ?? ""}`.toLowerCase().includes(q)));
  }, [project, query, group]);
  if (!project || !backend) return null;

  const pick = async (row: Row) => {
    if (row.ref) return onPick(row.ref);
    setBusy(row.key);
    try {
      const added = await backend.addLibraryFont(row.library!.id);
      // The next edit must be based on the project that has the font.
      useEditor.getState().adopt(added.project);
      useEditor.getState().bumpAssets();
      await onPick({ asset_id: added.asset_id });
    } catch (e) {
      setNotice({ kind: "error", text: `Could not add ${row.label}: ${(e as Error).message}` });
    } finally {
      setBusy(undefined);
    }
  };

  const sample = /indian/.test(group) ? "नमस्ते Hello" : undefined;
  return (
    <div className="font-list" data-testid={testId ?? "font-list"}>
      <div className="search">
        <Search size={13} />
        <input autoFocus placeholder={`Search ${FONT_LIBRARY.length}+ fonts`} value={query} onChange={(e) => setQuery(e.target.value)} data-testid="font-search" onKeyDown={(e) => e.stopPropagation()} />
      </div>
      <div className="font-groups" role="tablist">
        {([{ id: "all", label: "All" }, { id: "project", label: "In project" }, ...FONT_CATEGORIES] as { id: Group | "all"; label: string }[]).map((g) => (
          <button key={g.id} role="tab" aria-selected={group === g.id} className={`chip${group === g.id ? " on" : ""}`} data-testid={`font-group-${g.id}`} onClick={() => setGroup(g.id)}>
            {g.label}
          </button>
        ))}
      </div>
      <div className={`font-rows${ready ? "" : " loading"}`} role="listbox">
        {rows.map((r) => (
          <button key={r.key} role="option" aria-selected={selectedKey === r.key} className={`font-row${selectedKey === r.key ? " on" : ""}`} data-testid={`font-${r.key}`} disabled={Boolean(busy)} onClick={() => void pick(r)} title={r.library ? `${r.label} · ${r.library.license === "OFL-1.1" ? "SIL Open Font License" : "Apache License"} · added to the project when picked` : r.label}>
            <span className="font-sample" style={{ fontFamily: `"${r.family}", sans-serif` }}>
              {sample ?? r.label}
            </span>
            <span className="font-hint">{busy === r.key ? "Adding…" : r.hint}</span>
          </button>
        ))}
        {rows.length === 0 && <p className="muted small">No font matches “{query}”.</p>}
      </div>
    </div>
  );
}

export const fontRefKey = (font: FontRef) => (isTokenRef(font) ? `token:${font.token}` : `asset:${font.asset_id}`);

/**
 * A button showing the current font in its face. It opens the list right
 * below it, inside the panel, so the list is never cut off by a narrow panel.
 */
export function FontPicker({ value, onPick, testId = "font-picker", mixed }: { value?: FontRef; onPick(ref: FontRef): void | Promise<void>; testId?: string; mixed?: boolean }) {
  const project = useEditor((s) => s.project);
  const [open, setOpen] = useState(false);
  useEditor((s) => s.assetsVersion);
  useEffect(() => {
    if (!open) return;
    // Esc closes the list only; it must not also unselect the layer.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  if (!project) return null;
  const label = mixed || !value ? "Mixed fonts" : fontLabel(project, value);
  return (
    <div className="font-picker-wrap">
      <button className={`font-picker${open ? " on" : ""}`} data-testid={testId} title="Choose a font" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="font-picker-name" style={value && !mixed ? { fontFamily: `"${fontFamilyOf(project, value)}", sans-serif` } : undefined}>
          {label}
        </span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="font-menu">
          <FontList
            selectedKey={value ? fontRefKey(value) : undefined}
            onPick={async (ref) => {
              await onPick(ref);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
