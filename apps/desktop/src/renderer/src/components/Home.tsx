import { preferredRatio } from "../studio-target.ts";
/**
 * Home screen: start a new video or poster, reopen a recent project, or set
 * up an AI agent. Shown when the app starts and from File → Home.
 */
import { useEffect, useMemo, useState } from "react";
import { BookOpen, Bot, Clapperboard, Copy, Film, FolderOpen, Home as HomeIcon, Image as ImageIcon, Keyboard, Layers, ListX, MoreHorizontal, PanelLeft, Pencil, Plus, Search, Settings, Sparkles, Trash2, Wrench } from "lucide-react";
import type { NewProjectFormat, NewProjectRequest, RecentProject } from "../../../shared/api.ts";
import { STUDIO_STYLES } from "@layerstage/edits";
import { useSettings } from "../settings.ts";
import { useEditor } from "../store.ts";
import { AppMark, MenuButton, Modal } from "./common.tsx";
import { UpdateChip } from "./UpdateNotice.tsx";
import { CreativeStudio, CreativeStudioCard, CreateWithAiSection } from "./CreateWithAi.tsx";
import { PosterTemplates } from "./PosterTemplates.tsx";

const VIDEO_FORMATS: { format: NewProjectFormat; label: string; hint: string }[] = [
  { format: "9:16", label: "9:16", hint: "Reels, Shorts, TikTok" },
  { format: "16:9", label: "16:9", hint: "YouTube, landscape" },
  { format: "1:1", label: "1:1", hint: "Square post" },
  { format: "4:5", label: "4:5", hint: "Portrait feed" },
];
const POSTER_FORMATS: { format: NewProjectFormat; label: string; hint: string }[] = [
  { format: "4:5", label: "4:5", hint: "Feed post" },
  { format: "1:1", label: "1:1", hint: "Square" },
  { format: "9:16", label: "9:16", hint: "Story" },
  { format: "16:9", label: "16:9", hint: "Banner, thumbnail" },
];

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function when(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString();
}

export function Home() {
  const backend = useEditor((s) => s.backend);
  const openProject = useEditor((s) => s.openProject);
  const openSettings = useSettings((s) => s.openSettings);
  const [projects, setProjects] = useState<RecentProject[]>();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [deleting, setDeleting] = useState<RecentProject>();
  const [compact, setCompact] = useState(() => localStorage.getItem("layerstage.home.compact") === "1");
  // Home shows the studio as a card; "Open Creative Studio" switches to the studio page ("Back to projects" returns).
  const [studioOpen, setStudioOpen] = useState(false);
  const narrow = studioOpen && compact;

  const refresh = () => backend?.listRecent().then(setProjects, (e: Error) => setError(e.message));
  useEffect(() => {
    void refresh();
  }, [backend]);

  const shown = useMemo(() => (projects ?? []).filter((p) => !query || p.name.toLowerCase().includes(query.toLowerCase())), [projects, query]);
  if (!backend) return null;

  const run = async (key: string, task: () => Promise<{ project: unknown; dir: string } | null | undefined>) => {
    setBusy(key);
    setError(undefined);
    try {
      const opened = (await task()) as Parameters<typeof openProject>[0] | null | undefined;
      if (opened) openProject(opened);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };
  const create = (request: NewProjectRequest) => run(`new-${request.kind}-${request.format}`, () => { if (request.format) localStorage.setItem("layerstage.ratio." + request.kind, request.format); return backend.createProject(request); });

  return (
    <div className={`home${studioOpen ? " home-studio" : ""}${narrow ? " home-compact" : ""}`} data-testid="home">
      <nav className="home-side" aria-label="Workspace">
        <div className="home-brand">
          <AppMark size={22} />
          <span className="home-nav-label">LayerStage</span>
        </div>
        <button className="home-nav on" aria-current="page" aria-label="Home" onClick={() => setStudioOpen(false)}>
          <HomeIcon size={16} /> <span className="home-nav-label">Home</span>
        </button>
        <button className="home-nav" data-testid="home-connections" aria-label="Connect AI agents" onClick={() => openSettings("connections")}>
          <Bot size={16} /> <span className="home-nav-label">Connect AI agents</span>
        </button>
        <button className="home-nav" data-testid="home-guide" aria-label="How it works" onClick={() => openSettings("guide")}>
          <BookOpen size={16} /> <span className="home-nav-label">How it works</span>
        </button>
        <button className="home-nav" data-testid="home-shortcuts" aria-label="Shortcuts" onClick={() => openSettings("shortcuts")}>
          <Keyboard size={16} /> <span className="home-nav-label">Shortcuts</span>
        </button>
        <button className="home-nav" data-testid="home-settings" aria-label="Settings" onClick={() => openSettings("appearance")}>
          <Settings size={16} /> <span className="home-nav-label">Settings</span>
        </button>
        <div className="home-side-foot">
          <UpdateChip />
          {studioOpen ? (
            <button className="home-nav" aria-label={compact ? "Expand navigation" : "Collapse navigation"} aria-expanded={!compact} onClick={() => {
              setCompact(!compact);
              localStorage.setItem("layerstage.home.compact", compact ? "0" : "1");
            }}><PanelLeft size={16} /><span className="home-nav-label">Collapse</span></button>
          ) : (
            <span className="muted small">Projects and exports are saved on this computer.</span>
          )}
        </div>
      </nav>

      <main className="home-main">
        {studioOpen ? <CreativeStudio busy={Boolean(busy)} onClose={() => setStudioOpen(false)} /> : <>
          <CreativeStudioCard busy={Boolean(busy)} onOpen={() => setStudioOpen(true)} />
          <header className="layer-editor-heading">
            <h2 id="layer-editor-heading"><Layers size={18} /> Layer Editor</h2>
          </header>
          <section className="home-create" aria-labelledby="layer-editor-heading">
            <div className="create-card video" data-testid="new-video-card">
              <button className="create-main" data-testid="new-video" disabled={Boolean(busy)} onClick={() => void create({ kind: "video", format: preferredRatio("video") })}>
                <span className="create-icon">
                  <Film size={22} />
                </span>
                <span className="create-text">
                  <strong>New video <small>{preferredRatio("video")}</small></strong>
                  <span>Timeline, video, music, text and animation</span>
                </span>
                <Plus size={20} className="create-plus" />
              </button>
              <div className="format-row">
                {VIDEO_FORMATS.map((f) => (
                  <button key={f.format} className="format-chip" data-testid={`new-video-${f.format}`} title={f.hint} disabled={Boolean(busy)} onClick={() => void create({ kind: "video", format: f.format })}>
                    <span className={`ratio r-${f.format.replace(":", "-")}`} />
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="create-card poster" data-testid="new-poster-card">
              <button className="create-main" data-testid="new-poster" disabled={Boolean(busy)} onClick={() => void create({ kind: "image", format: preferredRatio("image") })}>
                <span className="create-icon">
                  <ImageIcon size={22} />
                </span>
                <span className="create-text">
                  <strong>New poster <small>{preferredRatio("image")}</small></strong>
                  <span>Still image with editable layers</span>
                </span>
                <Plus size={20} className="create-plus" />
              </button>
              <div className="format-row">
                {POSTER_FORMATS.map((f) => (
                  <button key={f.format} className="format-chip" data-testid={`new-poster-${f.format}`} title={f.hint} disabled={Boolean(busy)} onClick={() => void create({ kind: "image", format: f.format })}>
                    <span className={`ratio r-${f.format.replace(":", "-")}`} />
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="create-side">
                {backend.openOther && (
                  <button className="side-card" data-testid="home-open" disabled={Boolean(busy)} onClick={() => void run("open", () => backend.openOther!())}>
                    <FolderOpen size={18} />
                    <span>
                      <strong>Open folder</strong>
                      <span className="muted small">A LayerStage project on disk</span>
                    </span>
                  </button>
                )}
                <button className="side-card" data-testid="home-agents" onClick={() => openSettings("connections")}>
                  <Sparkles size={18} />
                  <span>
                    <strong>Connect an agent</strong>
                    <span className="muted small">Codex, Claude Code, Gemini or Copilot</span>
                  </span>
                </button>
                {backend.kind === "desktop" && (
                  <button className="side-card" data-testid="home-setup" onClick={() => openSettings("setup")}>
                    <Wrench size={18} />
                    <span>
                      <strong>Better results</strong>
                      <span className="muted small">FFmpeg, Whisper and sound tools: check and install</span>
                    </span>
                  </button>
                )}
            </div>
          </section>
          {error && (
            <p className="warning" data-testid="home-error">
              {error}
            </p>
          )}

          <section className="home-projects">
            <div className="home-projects-head">
              <h2>Recent Projects</h2>
              <span className="muted small">{projects ? `${projects.length}` : ""}</span>
              <div className="tl-spacer" />
              <div className="search">
                <Search size={13} />
                <input aria-label="Search projects" placeholder="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="home-search" />
              </div>
            </div>
            <div className="project-grid">
              {shown.map((p) => (
                <ProjectCard
                  key={p.dir}
                  project={p}
                  busy={busy === p.dir}
                  onOpen={() => void run(p.dir, () => backend.openRecent(p.dir))}
                  onRename={async (name) => {
                    await backend.renameProject(p.dir, name).catch((e: Error) => setError(e.message));
                    void refresh();
                  }}
                  onDuplicate={async () => {
                    await backend.duplicateProject(p.dir).catch((e: Error) => setError(e.message));
                    void refresh();
                  }}
                  onRemove={
                    p.example
                      ? undefined
                      : async () => {
                          await backend.removeRecent(p.dir);
                          void refresh();
                        }
                  }
                  onDelete={p.example ? undefined : () => setDeleting(p)}
                />
              ))}
              {projects && shown.length === 0 && <p className="empty">{query ? `No project matches “${query}”.` : "No projects yet. Start a new video or poster above."}</p>}
            </div>
          </section>
          <section className="home-templates">
            <div className="home-projects-head">
              <h2>Start in a style</h2>
              <span className="muted small">Styles LayerStage learned from your training videos. AI Studio makes a finished video in the style you pick.</span>
            </div>
            <div className="template-row" data-testid="home-templates">
              {STUDIO_STYLES.filter((s) => s.kind === "video").map((s) => (
                <button key={s.id} className="template-card style-card" data-testid={`home-style-${s.id}`} disabled={Boolean(busy)} onClick={() => { sessionStorage.setItem("layerstage.studio.style", s.id); setStudioOpen(true); }}>
                  <span className="template-art style-art" style={{ background: `linear-gradient(135deg, ${s.look.palette.slice(0, 3).map((c) => c.hex).join(", ")})` }}>
                    <span className="style-swatches">{s.look.palette.slice(0, 5).map((c) => <i key={c.hex} style={{ background: c.hex }} title={c.name} />)}</span>
                  </span>
                  <strong>{s.name}</strong>
                  <span className="muted small">{s.summary}</span>
                </button>
              ))}
            </div>
          </section>
          {/* Templates are laid out by the desktop main process (fonts, sample photos, measured review). */}
          {backend.kind === "desktop" && <PosterTemplates busy={Boolean(busy)} create={(request) => void create(request)} />}
          <CreateWithAiSection busy={Boolean(busy)} onError={setError} />
        </>}
      </main>
      {deleting && (
        <Modal title={`Delete “${deleting.name}”?`} onClose={() => setDeleting(undefined)} testId="delete-project">
          <p>
            The project folder moves to the {navigator.userAgent.includes("Mac") ? "Trash" : navigator.userAgent.includes("Windows") ? "Recycle Bin" : "trash"}, with its media and exports. You can restore it from there.
          </p>
          <p className="muted small">{deleting.dir}</p>
          <div className="row-actions">
            <button
              className="btn danger"
              data-testid="delete-confirm"
              onClick={async () => {
                const target = deleting;
                setDeleting(undefined);
                await backend.deleteProject(target.dir).catch((e: Error) => setError(e.message));
                void refresh();
              }}
            >
              <Trash2 size={13} /> Delete
            </button>
            <button className="btn ghost" onClick={() => setDeleting(undefined)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

interface CardActions {
  onOpen(): void;
  onRename(name: string): void;
  onDuplicate(): void;
  /** Removes it from the list only. Not offered for the example. */
  onRemove?: () => void;
  /** Moves the folder to the trash. Not offered for the example. */
  onDelete?: () => void;
}

function ProjectCard({ project, busy, onOpen, onRename, onDuplicate, onRemove, onDelete }: { project: RecentProject; busy: boolean } & CardActions) {
  const [renaming, setRenaming] = useState(false);
  const meta = [formatBytes(project.bytes), project.duration_seconds ? formatDuration(project.duration_seconds) : project.kind === "image" ? "Still" : undefined].filter(Boolean).join(" · ");
  const finish = (value: string | undefined) => {
    setRenaming(false);
    if (value !== undefined && value.trim() && value.trim() !== project.name) onRename(value.trim());
  };
  return (
    <div className={`project-card${project.missing ? " missing" : ""}`} data-testid={`project-${project.name}`}>
      <button className="project-open" onClick={onOpen} disabled={busy || project.missing || renaming} title={project.dir}>
        <span className="project-thumb">
          {project.thumbnail ? (
            <img src={project.thumbnail} alt="" draggable={false} />
          ) : project.kind === "image" ? (
            <ImageIcon size={26} />
          ) : project.kind === "video" ? (
            <Clapperboard size={26} />
          ) : (
            <Layers size={26} />
          )}
          {project.example && <span className="pill example-pill">Example</span>}
          {busy && <span className="project-busy">Opening…</span>}
        </span>
        {!renaming && <span className="project-name">{project.name}</span>}
        <span className="project-meta">{project.missing ? "Folder not found" : `${meta}${project.opened_at ? ` · ${when(project.opened_at)}` : ""}`}</span>
        {project.creative && (
          <span className="project-creative small" data-testid="project-creative">
            {"unreadable" in project.creative ? "AI Director data could not be read" : `AI Director · ${project.creative.stage} · ${project.creative.status}`}
          </span>
        )}
      </button>
      {renaming && (
        <input
          className="project-rename"
          data-testid="project-rename-input"
          autoFocus
          defaultValue={project.name}
          maxLength={200}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => finish(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") finish(e.currentTarget.value);
            if (e.key === "Escape") (e.stopPropagation(), finish(undefined));
          }}
        />
      )}
      {!project.missing && (
        <div className="project-menu">
          <MenuButton align="right" className="project-more" title="More" testId="project-more" label={<MoreHorizontal size={14} />}>
            {(close) => (
              <>
                <button className="menu-item" data-testid="project-rename" onClick={() => (close(), setRenaming(true))}>
                  <Pencil size={14} /> Rename
                </button>
                <button className="menu-item" data-testid="project-duplicate" onClick={() => (close(), onDuplicate())}>
                  <Copy size={14} /> Duplicate
                </button>
                {onRemove && (
                  <button className="menu-item" data-testid="project-remove" onClick={() => (close(), onRemove())}>
                    <ListX size={14} /> Remove from list
                    <span className="menu-hint">folder kept</span>
                  </button>
                )}
                {onDelete && (
                  <button className="menu-item danger" data-testid="project-delete" onClick={() => (close(), onDelete())}>
                    <Trash2 size={14} /> Delete…
                  </button>
                )}
              </>
            )}
          </MenuButton>
        </div>
      )}
      {project.missing && onRemove && (
        <div className="project-menu">
          <button className="project-more" aria-label={`Remove ${project.name} from the list`} title="Remove from list" data-testid="project-remove" onClick={onRemove}>
            <ListX size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
