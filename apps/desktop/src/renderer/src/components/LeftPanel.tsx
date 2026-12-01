import { useMemo, useRef, useState } from "react";
import { Aperture, Captions, ChevronLeft, ChevronRight, Circle, Clapperboard, Film, Image as ImageIcon, Music, Palette, Plus, Search, Shapes, SlidersHorizontal, Sparkles, Square, Type, Upload, Minus, RectangleHorizontal, Trash2, Copy, Wand2, Zap } from "lucide-react";
import { AdjustLibrary, CinematicPanel, EffectsLibrary, FiltersLibrary, LibraryPage, SoundsLibrary } from "./Library.tsx";
import { CaptionsPanel, EffectsPanel, StyleGridPublic, TemplatesPanel } from "./CreatorPanels.tsx";
import { TICKS_PER_SECOND, usageOf, type AssetKind, type Composition, type PatchOp, type Project } from "@layerstage/core";
import { addAudio, addComposition, addImage, addShape, addText, addVideo, applyStyleToText, circleFrameOps, FORMAT_PRESETS, POSTER_DERIVED_TOKENS, posterColorTokens, textStyleOps, type ShapePreset, type TextPreset } from "@layerstage/edits";
import { findComposition, type FontRef, type TextNode } from "@layerstage/core";
import { FontList } from "./FontPicker.tsx";
import { WEB_IMPORT_ACCEPT } from "../backend.ts";
import { useComposition, useEditor, type LeftTab } from "../store.ts";
import { CommitTextArea, ColorInput } from "../ui.tsx";
import { MenuButton, Thumbnail } from "./common.tsx";
import { useAssetUrl } from "./hooks.ts";
import { paintResources } from "../assets.ts";

/** Still images: a Canva-style side rail. */
const IMAGE_TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: "media", label: "Media", icon: <ImageIcon size={18} /> },
  { id: "text", label: "Text", icon: <Type size={18} /> },
  { id: "shapes", label: "Shapes", icon: <Shapes size={18} /> },
  { id: "templates", label: "Styles", icon: <Wand2 size={18} /> },
  { id: "brand", label: "Brand", icon: <Palette size={18} /> },
  { id: "scenes", label: "Scenes", icon: <Clapperboard size={18} /> },
];

/** Videos: a CapCut-style tab strip across the top of the library. */
const VIDEO_TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: "media", label: "Media", icon: <ImageIcon size={16} /> },
  { id: "audio", label: "Audio", icon: <Music size={16} /> },
  { id: "text", label: "Text", icon: <Type size={16} /> },
  { id: "captions", label: "Captions", icon: <Captions size={16} /> },
  { id: "effects", label: "Effects", icon: <Sparkles size={16} /> },
  { id: "filters", label: "Filters", icon: <Aperture size={16} /> },
  { id: "adjust", label: "Adjust", icon: <SlidersHorizontal size={16} /> },
  { id: "autocut", label: "Auto cut", icon: <Zap size={16} /> },
  { id: "templates", label: "Templates", icon: <Wand2 size={16} /> },
  { id: "shapes", label: "Shapes", icon: <Shapes size={16} /> },
  { id: "brand", label: "Brand", icon: <Palette size={16} /> },
  { id: "scenes", label: "Scenes", icon: <Clapperboard size={16} /> },
];
const TABS = IMAGE_TABS;

/** CapCut-style tabs for video compositions. */
export function VideoTabs() {
  const leftTab = useEditor((s) => s.leftTab);
  const showLeft = useEditor((s) => s.layout.showLeft);
  const setLeftTab = useEditor((s) => s.setLeftTab);
  const setLayout = useEditor((s) => s.setLayout);
  const strip = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => strip.current?.scrollBy({ left: dir * 160, behavior: "smooth" });
  return (
    <div className="video-tabs-wrap">
    <button className="tabs-arrow" aria-label="More tabs to the left" onClick={() => scroll(-1)}>
      <ChevronLeft size={14} />
    </button>
    <nav className="video-tabs" aria-label="Library" data-testid="video-tabs" ref={strip}>
      {VIDEO_TABS.map((t) => (
        <button
          key={t.id}
          data-testid={`rail-${t.id}`}
          className={`video-tab${leftTab === t.id && showLeft ? " on" : ""}`}
          onClick={() => (leftTab === t.id && showLeft ? setLayout({ showLeft: false }) : setLeftTab(t.id))}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
    <button className="tabs-arrow" aria-label="More tabs to the right" onClick={() => scroll(1)}>
      <ChevronRight size={14} />
    </button>
    </div>
  );
}

export function Rail() {
  const leftTab = useEditor((s) => s.leftTab);
  const showLeft = useEditor((s) => s.layout.showLeft);
  const setLeftTab = useEditor((s) => s.setLeftTab);
  const setLayout = useEditor((s) => s.setLayout);
  return (
    <nav className="rail" aria-label="Panels">
      {TABS.map((t) => (
        <button
          key={t.id}
          data-testid={`rail-${t.id}`}
          className={`rail-btn${leftTab === t.id && showLeft ? " on" : ""}`}
          onClick={() => (leftTab === t.id && showLeft ? setLayout({ showLeft: false }) : setLeftTab(t.id))}
          title={t.label}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function LeftPanel() {
  const tab = useEditor((s) => s.leftTab);
  const comp = useComposition();
  const video = comp?.kind === "video";
  // Tabs that only make sense in videos fall back to Media in a still.
  const shown = !video && (["audio", "captions", "effects", "autocut"] as LeftTab[]).includes(tab) ? "media" : tab;
  return (
    <aside className={`left-panel${video ? " video-mode" : ""}`} data-testid="left-panel">
      {video && <VideoTabs />}
      {shown === "media" && <MediaPanel />}
      {shown === "audio" && <AudioPanel />}
      {shown === "captions" && <CaptionsPanel />}
      {shown === "effects" && (video ? <EffectsLibrary /> : <EffectsPanel />)}
      {shown === "filters" && <FiltersLibrary />}
      {shown === "adjust" && <AdjustLibrary />}
      {shown === "autocut" && <CinematicPanel />}
      {shown === "templates" && <TemplatesPanel />}
      {shown === "text" && <TextPanel />}
      {shown === "shapes" && <ShapesPanel />}
      {shown === "brand" && <BrandPanel />}
      {shown === "scenes" && <ScenesPanel />}
    </aside>
  );
}

/** CapCut's Audio tab: your files and the bundled sound effects. */
function AudioPanel() {
  const [page, setPage] = useState<"yours" | "sfx">("yours");
  return (
    <LibraryPage<"yours" | "sfx"> title="Audio" testId="audio-library" value={page} onChange={setPage} items={[{ id: "yours", label: "Yours" }, { id: "sfx", label: "Sound effects" }]}>
      {page === "yours" ? <MediaPanel only="audio" /> : <SoundsLibrary />}
    </LibraryPage>
  );
}

export function useAdd() {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const tick = useEditor((s) => s.tick);
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  const setNotice = useEditor((s) => s.setNotice);
  return async (label: string, build: (p: Project, c: Composition, t: number) => { ops: Parameters<typeof edit>[1]; id: string }) => {
    if (!project || !comp) return;
    try {
      const { ops, id } = build(project, comp, tick);
      if (await edit(label, ops)) select(id);
    } catch (error) {
      setNotice({ kind: "error", text: (error as Error).message });
    }
  };
}

export function PanelHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      <div className="panel-head-actions">{children}</div>
    </div>
  );
}

function MediaPanel({ only }: { only?: AssetKind }) {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const setNotice = useEditor((s) => s.setNotice);
  const externalChange = useEditor((s) => s.externalChange);
  const add = useAdd();
  const [query, setQuery] = useState("");
  const [chosen, setFilter] = useState<"all" | AssetKind>("all");
  const filter = only ?? chosen;
  const fileRef = useRef<HTMLInputElement>(null);
  if (!project || !backend) return null;

  const assets = Object.entries(project.assets).filter(([id, a]) => (filter === "all" || a.kind === filter) && (!query || `${id} ${a.family ?? ""}`.toLowerCase().includes(query.toLowerCase())));

  const finishImport = (outcome: Awaited<ReturnType<typeof backend.importAssets>>) => {
    if (outcome.project) externalChange(outcome.project);
    if (outcome.errors.length) setNotice({ kind: "error", text: outcome.errors.join("; ") });
    else if (outcome.imported.length) setNotice({ kind: "info", text: `Imported ${outcome.imported.join(", ")}` });
  };

  const onImport = async () => {
    if (backend.kind === "desktop") finishImport(await backend.importAssets());
    else fileRef.current?.click();
  };

  return (
    <div className="panel" data-testid="media-panel" onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }} onDrop={(e) => { const files = [...e.dataTransfer.files]; if (!files.length) return; e.preventDefault(); e.stopPropagation(); void backend.importAssets(files).then(finishImport).catch((error: Error) => setNotice({ kind: "error", text: error.message })); }}>
      <PanelHead title={only === "audio" ? "Audio" : "Media"}>
        <button className="btn small" data-testid="import" onClick={() => void onImport()}>
          <Upload size={13} /> Import
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={WEB_IMPORT_ACCEPT}
          hidden
          data-testid="import-input"
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) finishImport(await backend.importAssets(files));
          }}
        />
      </PanelHead>
      <div className="search">
        <Search size={13} />
        <input placeholder="Search media" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </div>
      <div className="chips" hidden={Boolean(only)}>
        {(["all", "video", "audio", "image", "font"] as const).map((f) => (
          <button key={f} className={`chip${filter === f ? " on" : ""}`} data-testid={`media-filter-${f}`} onClick={() => setFilter(f)}>
            {{ all: "All", video: "Video", audio: "Audio", image: "Images", font: "Fonts" }[f]}
          </button>
        ))}
      </div>
      <div className="media-grid">
        {assets.map(([id, asset]) => {
          const build =
            asset.kind === "image" ? addImage : asset.kind === "video" ? addVideo : asset.kind === "audio" ? addAudio : undefined;
          return <MediaTile key={id} project={project} id={id} onAdd={build ? () => void add(`Add ${id}`, (p, c, t) => build(p, c, id, t)) : undefined} />;
        })}
        {assets.length === 0 && <p className="empty">No media{query ? ` matching “${query}”` : ""}. Import video, audio, images or fonts to use them in every composition.</p>}
      </div>
      <p className="panel-foot">Drag media onto the canvas, or click + to add it at the playhead. Video and audio go on video compositions.</p>
    </div>
  );
}

function MediaTile({ project, id, onAdd }: { project: Project; id: string; onAdd?: (() => void) | undefined }) {
  const asset = project.assets[id]!;
  const url = useAssetUrl(project, id);
  const used = project.compositions.filter((c) => c.nodes.some((n) => ((n.type === "image" || n.type === "video" || n.type === "audio") && n.asset_id === id) || (n.type === "text" && "asset_id" in n.style.font && n.style.font.asset_id === id))).length;
  const viaToken = Object.entries(project.tokens).some(([, t]) => t.type === "font" && t.asset_id === id);
  const length = asset.duration !== undefined ? `${(asset.duration / TICKS_PER_SECOND).toFixed(1)}s` : undefined;
  return (
    <div
      className={`media-tile kind-${asset.kind}`}
      data-testid={`media-${id}`}
      draggable={asset.kind !== "font"}
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-layerstage-asset", id);
        e.dataTransfer.effectAllowed = "copy";
      }}
      title={`${id} · ${asset.path}`}
    >
      <div className="media-thumb">
        {asset.kind === "image" && url && <img src={url} alt="" draggable={false} />}
        {asset.kind === "font" && <span className="font-sample" style={{ fontFamily: `"${paintResources(project).fontFamily!(id)}", sans-serif` }}>Aa</span>}
        {asset.kind === "video" && url && <VideoPoster url={url} />}
        {asset.kind === "audio" && (
          <span className="audio-glyph">
            <Music size={22} />
          </span>
        )}
        <span className="media-kind">{asset.kind === "image" ? `${asset.width}×${asset.height}` : asset.kind === "video" ? `${length ?? "video"}${asset.has_audio ? " · sound" : ""}` : asset.kind === "audio" ? (length ?? "audio") : asset.kind}</span>
        {onAdd && (
          <button className="media-add" aria-label={`Add ${id}`} data-testid={`add-${id}`} onClick={onAdd}>
            <Plus size={14} />
          </button>
        )}
      </div>
      <div className="media-name">{asset.kind === "font" ? (asset.family ?? id) : id}</div>
      <button className="link small" aria-label={`Remove ${id} from project`} onClick={() => {
        const store = useEditor.getState();
        if (used || viaToken) { store.setNotice({kind:"info", text:"Replace this asset in its layers or brand settings before removing it."}); return; }
        if (window.confirm(`Remove ${id} from this project? The original file will be kept.`)) void store.edit("Remove asset", [{op:"remove_asset", asset_id:id}]);
      }}>Remove</button>
      <div className="media-meta">{used ? `used in ${used}` : viaToken ? "brand font" : "unused"}</div>
    </div>
  );
}

/** First frame of a video file as a poster; plays silently while hovered. */
function VideoPoster({ url }: { url: string }) {
  return (
    <video
      src={`${url}${url.includes("#") ? "" : "#t=0.1"}`}
      muted
      playsInline
      loop
      preload="metadata"
      draggable={false}
      onMouseEnter={(e) => void e.currentTarget.play().catch(() => undefined)}
      onMouseLeave={(e) => e.currentTarget.pause()}
    />
  );
}

const TEXT_PRESETS: { id: TextPreset; label: string; sample: string; size: number }[] = [
  { id: "heading", label: "Heading", sample: "Add a heading", size: 22 },
  { id: "subheading", label: "Subheading", sample: "Add a subheading", size: 16 },
  { id: "body", label: "Body", sample: "Add body text", size: 13 },
  { id: "caption", label: "Caption", sample: "Add a caption", size: 11 },
];

function TextPresets() {
  const add = useAdd();
  return (
    <div className="preset-list">
      {TEXT_PRESETS.map((p) => (
        <button key={p.id} className="text-preset" data-testid={`add-text-${p.id}`} onClick={() => void add(`Add ${p.label.toLowerCase()}`, (proj, c, t) => addText(proj, c, p.id, t))}>
          <span style={{ fontSize: p.size, fontWeight: p.id === "heading" ? 800 : p.id === "subheading" ? 650 : 400 }}>{p.sample}</span>
          <span className="muted">{p.label}</span>
        </button>
      ))}
    </div>
  );
}

function FontsBlock() {
  // Re-render when the selection changes, for the note above the font list.
  useEditor((s) => s.selectedNodeIds);
  const n = selectedTexts().length;
  return (
    <>
      <p className="panel-note" data-testid="font-library-note">{n ? `Pick a font for the ${n} selected text layer${n === 1 ? "" : "s"}.` : "Pick a font to add a heading in it. Select text first to change its font."}</p>
      <FontList testId="font-library" onPick={(font) => pickFont(font)} />
    </>
  );
}

const FONT_NOTE = "Every library font is free to use (Open Font License or Apache) and is copied into the project, so it renders the same everywhere.";

/** Stills (Canva-like): one simple page. Videos: CapCut's sub-pages on the left. */
function TextPanel() {
  const comp = useComposition();
  if (comp?.kind === "video") return <VideoTextPanel />;
  return (
    <div className="panel" data-testid="text-panel">
      <PanelHead title="Text" />
      <TextPresets />
      <h3 className="group-title">Fonts</h3>
      <FontsBlock />
      <p className="panel-foot">New text uses your brand fonts and colours. {FONT_NOTE}</p>
    </div>
  );
}

function VideoTextPanel() {
  const [page, setPage] = useState<"add" | "fonts" | "styles">("add");
  const project = useEditor((s) => s.project);
  const edit = useEditor((s) => s.edit);
  useEditor((s) => s.selectedNodeIds);
  const texts = selectedTexts();
  return (
    <div className="panel" data-testid="text-panel">
      <LibraryPage<"add" | "fonts" | "styles">
        title="Text"
        value={page}
        onChange={setPage}
        items={[
          { id: "add", label: "Add text" },
          { id: "fonts", label: "Fonts" },
          { id: "styles", label: "Text styles" },
        ]}
      >
        {page === "add" && (
          <>
            <TextPresets />
            <p className="panel-foot">Added at the playhead in your brand fonts and colours. For timed subtitles, use Captions.</p>
          </>
        )}
        {page === "fonts" && (
          <>
            <FontsBlock />
            <p className="panel-foot">{FONT_NOTE}</p>
          </>
        )}
        {page === "styles" && project && (
          <>
            <p className={`lib-target${texts.length ? "" : " none"}`} data-testid="lib-target">
              {texts.length ? `Applies to ${texts.length === 1 ? `“${texts[0]!.name}”` : `${texts.length} text layers`}` : "Select text on the timeline or the canvas, then pick a style."}
            </p>
            {texts.length > 0 && <StyleGridPublic project={project} testId="text-lib-style" onPick={(id) => void edit(`Style ${id}`, texts.flatMap((t) => applyStyleToText(project, t, id)))} />}
          </>
        )}
      </LibraryPage>
    </div>
  );
}

/** Text layers in the current selection. */
function selectedTexts(): TextNode[] {
  const s = useEditor.getState();
  const comp = s.project ? findComposition(s.project, s.compositionId) : undefined;
  return (comp?.nodes ?? []).filter((n): n is TextNode => n.type === "text" && !n.locked && s.selectedNodeIds.includes(n.node_id));
}

/** Applies a font to the selected text, or adds a heading in that font. */
async function pickFont(font: FontRef) {
  const s = useEditor.getState();
  const project = s.project;
  const comp = project ? findComposition(project, s.compositionId) : undefined;
  if (!project || !comp) return;
  const texts = selectedTexts();
  if (texts.length) return void (await s.edit(`Font (${texts.length} layer${texts.length === 1 ? "" : "s"})`, textStyleOps(project, texts, { font })));
  try {
    const { ops, id } = addText(project, comp, "heading", s.tick);
    const op = ops[0];
    if (op?.op === "add_node" && op.node.type === "text") op.node.style.font = font;
    if (await s.edit("Add heading", ops)) s.select(id);
  } catch (error) {
    s.setNotice({ kind: "error", text: (error as Error).message });
  }
}

const SHAPES: { id: ShapePreset; label: string; icon: React.ReactNode }[] = [
  { id: "rect", label: "Rectangle", icon: <Square size={22} /> },
  { id: "rounded", label: "Rounded", icon: <Square size={22} strokeWidth={2.5} style={{ borderRadius: 6 }} /> },
  { id: "pill", label: "Pill", icon: <RectangleHorizontal size={22} /> },
  { id: "line", label: "Line", icon: <Minus size={22} /> },
];

function ShapesPanel() {
  const add = useAdd();
  return (
    <div className="panel" data-testid="shapes-panel">
      <PanelHead title="Shapes" />
      <div className="shape-grid">
        {SHAPES.map((s) => (
          <button key={s.id} className="shape-tile" data-testid={`add-shape-${s.id}`} onClick={() => void add(`Add ${s.label.toLowerCase()}`, (p, c, t) => addShape(p, c, s.id, t))}>
            {s.icon}
            <span>{s.label}</span>
          </button>
        ))}
      </div>
      <h3 className="group-title">Frames</h3>
      <div className="shape-grid">
        <button className="shape-tile" data-testid="add-circle-frame" title="Put the selected photo or clip in a circle. With nothing selected, adds your newest photo in a circle." onClick={() => void circleFrame()}>
          <Circle size={22} />
          <span>Circle frame</span>
        </button>
      </div>
      <p className="panel-note">Select a photo or video, then click Circle frame. Border, shadow and zoom are in the layer's settings.</p>
    </div>
  );
}

/** Frames the selected photos and clips in a circle, or adds the newest photo in one. */
async function circleFrame() {
  const s = useEditor.getState();
  const project = s.project;
  const comp = project ? findComposition(project, s.compositionId) : undefined;
  if (!project || !comp) return;
  const media = comp.nodes.filter((n) => (n.type === "image" || n.type === "video") && !n.locked && s.selectedNodeIds.includes(n.node_id));
  if (media.length) return void (await s.edit(`Circle frame (${media.length} layer${media.length === 1 ? "" : "s"})`, circleFrameOps(project, comp, media.map((n) => n.node_id))));
  const photo = Object.entries(project.assets).filter(([, a]) => a.kind === "image").pop();
  if (!photo) return s.setNotice({ kind: "info", text: "Add a photo or video first (Media), then click Circle frame." });
  try {
    const { ops, id } = addImage(project, comp, photo[0], s.tick);
    const op = ops[0];
    if (op?.op !== "add_node") return;
    // The new layer is added already framed, so one undo removes it.
    const [framedOp] = circleFrameOps(project, { ...comp, nodes: [...comp.nodes, op.node] }, [id]);
    if (framedOp?.op === "update_node") Object.assign(op.node, framedOp.set);
    if (await s.edit("Add circle frame", ops)) s.select(id);
  } catch (error) {
    s.setNotice({ kind: "error", text: (error as Error).message });
  }
}

/** Plain names for the brand tokens LayerStage and Poster Studio create; other tokens keep their own name. */
const TOKEN_LABELS: Record<string, string> = {
  "brand.ink": "Text", "brand.paper": "Background", "brand.accent": "Accent", "brand.primary": "Primary",
  "brand.accent-text": "Accent text", "brand.cta": "Button", "brand.cta-text": "Button text",
  "font.heading": "Headline font", "font.body": "Body font",
};
const tokenLabel = (name: string) => TOKEN_LABELS[name] ?? name;

/**
 * Setting text, background or accent on a Poster Studio poster also updates the colours derived from them
 * (accent text, button, button text), so one change restyles the poster and small text stays readable.
 */
function brandColorOps(project: Project, name: string, value: string): PatchOp[] {
  const set = (n: string, v: string): PatchOp => ({ op: "set_token", name: n, token: { type: "color", value: v } });
  const color = (n: string) => { const t = project.tokens[n]; return t?.type === "color" ? t.value : undefined; };
  const derived = POSTER_DERIVED_TOKENS.every((n) => project.tokens[n]?.type === "color");
  if (!derived || !["brand.ink", "brand.paper", "brand.accent"].includes(name)) return [set(name, value)];
  const next = { ink: color("brand.ink") ?? "#111111", paper: color("brand.paper") ?? "#FFFFFF", accent: color("brand.accent") ?? "#E4572E", [name.slice(6)]: value };
  return Object.entries(posterColorTokens(next)).map(([n, v]) => set(n, n === name ? value : v));
}

function BrandPanel() {
  const project = useEditor((s) => s.project);
  const edit = useEditor((s) => s.edit);
  if (!project) return null;
  const names = (ids: string[]) => ids.map((id) => project.compositions.find((c) => c.composition_id === id)?.name ?? id).join(", ") || "not used";
  const fonts = Object.entries(project.assets).filter(([, a]) => a.kind === "font");
  return (
    <div className="panel" data-testid="brand">
      <PanelHead title="Brand kit" />
      <p className="panel-note">Change a value here and every composition that uses it updates.</p>
      <h3 className="group-title">Colours</h3>
      <div className="token-list">
        {Object.entries(project.tokens)
          .filter(([, t]) => t.type === "color")
          .map(([name, token]) => (
            <div key={name} className="token-row" title={`Used in ${names(usageOf(project, "token", name))}`}>
              {token.type === "color" && (
                <ColorInput testId={`token-${name}`} label={tokenLabel(name)} value={token.value.slice(0, 7)} onCommit={(value) => void edit(`Brand colour ${tokenLabel(name)}`, brandColorOps(project, name, value))} />
              )}
              <div className="token-text">
                <span className="token-name">{tokenLabel(name)}</span>
                <span className="muted">{token.type === "color" ? token.value : ""}</span>
              </div>
            </div>
          ))}
      </div>
      <h3 className="group-title">Fonts</h3>
      <div className="token-list">
        {Object.entries(project.tokens)
          .filter(([, t]) => t.type === "font")
          .map(([name, token]) => (
            <div key={name} className="token-row">
              <span className="font-chip" style={{ fontFamily: token.type === "font" ? `"${paintResources(project).fontFamily!(token.asset_id)}"` : undefined }}>Aa</span>
              <div className="token-text">
                <span className="token-name">{tokenLabel(name)}</span>
                {token.type === "font" && (
                  <select data-testid={`token-${name}`} value={token.asset_id} onChange={(ev) => void edit(`Brand font ${name}`, [{ op: "set_token", name, token: { type: "font", asset_id: ev.target.value } }])}>
                    {fonts.map(([id, a]) => (
                      <option key={id} value={id}>
                        {a.family ?? id}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          ))}
      </div>
      <h3 className="group-title">Shared copy</h3>
      <div className="copy-list" data-testid="shared-copy">
        {Object.entries(project.variables).map(([name, v]) => (
          <div key={name} className="copy-row">
            <div className="copy-head">
              <span className="token-name">{name}</span>
              <span className="muted">{names(usageOf(project, "variable", name))}</span>
            </div>
            <CommitTextArea testId={`var-${name}`} value={v.value} onCommit={(value) => void edit(`Edit shared copy "${name}"`, [{ op: "set_variable", name, variable: { ...v, value } }])} />
          </div>
        ))}
      </div>
    </div>
  );
}

function ScenesPanel() {
  const project = useEditor((s) => s.project);
  const compositionId = useEditor((s) => s.compositionId);
  const selectComposition = useEditor((s) => s.selectComposition);
  const edit = useEditor((s) => s.edit);
  const all = useMemo(() => project?.compositions ?? [], [project]);
  if (!project) return null;
  const create = async (kind: "image" | "video", presetIndex: number) => {
    const { ops, id } = addComposition(project, kind, FORMAT_PRESETS[presetIndex]!);
    if (await edit(`New ${kind === "video" ? "video" : "still"}`, ops)) selectComposition(id);
  };
  return (
    <div className="panel" data-testid="scenes-panel">
      <PanelHead title="Compositions">
        <MenuButton align="right" className="btn small" testId="new-composition" label={<><Plus size={13} /> New</>}>
          {(close) => (
            <>
              <div className="menu-title">Still image</div>
              {FORMAT_PRESETS.map((p, i) => (
                <button key={`i${i}`} className="menu-item" onClick={() => (close(), void create("image", i))}>
                  <ImageIcon size={14} /> {p.label}
                  <span className="menu-hint">
                    {p.width}×{p.height}
                  </span>
                </button>
              ))}
              <div className="menu-title">Video · 6 s · 30 fps</div>
              {FORMAT_PRESETS.map((p, i) => (
                <button key={`v${i}`} className="menu-item" onClick={() => (close(), void create("video", i))}>
                  <Film size={14} /> {p.label}
                  <span className="menu-hint">
                    {p.width}×{p.height}
                  </span>
                </button>
              ))}
            </>
          )}
        </MenuButton>
      </PanelHead>
      <div className="scene-list">
        {all.map((c) => (
          <div key={c.composition_id} className={`scene-card${c.composition_id === compositionId ? " on" : ""}`} data-testid={`scene-${c.composition_id}`} onClick={() => selectComposition(c.composition_id)}>
            <div className="scene-thumb">
              <Thumbnail project={project} comp={c} height={84} tick={c.kind === "video" ? Math.floor(c.duration * 0.7) : 0} />
            </div>
            <div className="scene-info">
              <span className="scene-name">{c.name}</span>
              <span className="muted">
                {c.kind === "video" ? <Film size={11} /> : <ImageIcon size={11} />} {c.stage.width}×{c.stage.height}
                {c.kind === "video" ? ` · ${Math.round(c.duration / 705_600_000)}s` : " · still"}
              </span>
              <span className="muted">{c.nodes.length} layers</span>
            </div>
            <div className="scene-actions">
              <button
                className="icon-button"
                aria-label={`Delete ${c.name}`}
                disabled={all.length === 1}
                onClick={(e) => {
                  e.stopPropagation();
                  void edit(`Delete ${c.name}`, [{ op: "remove_composition", composition_id: c.composition_id }]);
                }}
              >
                <Trash2 size={13} />
              </button>
              <button
                className="icon-button"
                aria-label={`Duplicate ${c.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  const copyId = `${c.composition_id}-copy`.replace(/^([^a-z])/, "c$1");
                  let id = copyId;
                  const taken = new Set(project.compositions.flatMap((x) => [x.composition_id, ...x.nodes.map((n) => n.node_id)]));
                  for (let i = 2; taken.has(id); i++) id = `${copyId}-${i}`;
                  const copy = JSON.parse(JSON.stringify(c)) as Composition;
                  copy.composition_id = id;
                  copy.name = `${c.name} copy`;
                  copy.nodes = copy.nodes.map((n) => {
                    let nid = `${n.node_id}-${id}`.slice(0, 64);
                    for (let i = 2; taken.has(nid); i++) nid = `${n.node_id}-${i}`;
                    taken.add(nid);
                    return { ...n, node_id: nid };
                  });
                  void edit(`Duplicate ${c.name}`, [{ op: "add_composition", composition: copy }]).then((ok) => ok && selectComposition(id));
                }}
              >
                <Copy size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="panel-foot">All compositions share the project's media, brand kit and copy.</p>
    </div>
  );
}
