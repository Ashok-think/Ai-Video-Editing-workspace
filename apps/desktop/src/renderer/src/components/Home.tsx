/**
 * Home screen: start a new video or poster, reopen a recent project, or set
 * up an AI agent. Shown when the app starts and from File → Home.
 */
import { useEffect, useMemo, useState } from "react";
import { BookOpen, Bot, Clapperboard, Film, FolderOpen, Home as HomeIcon, Image as ImageIcon, Keyboard, Layers, Plus, Search, Settings, Sparkles, X } from "lucide-react";
import type { NewProjectFormat, NewProjectRequest, RecentProject } from "../../../shared/api.ts";
import { STYLES } from "@layerstage/edits";
import { TEMPLATE_COPY, createFromTemplate } from "../actions.ts";
import { useSettings } from "../settings.ts";
import { useEditor } from "../store.ts";
import { AppMark } from "./common.tsx";
import { UpdateChip } from "./UpdateNotice.tsx";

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
  const create = (request: NewProjectRequest) => run(`new-${request.kind}-${request.format}`, () => backend.createProject(request));

  return (
    <div className="home" data-testid="home">
      <nav className="home-side">
        <div className="home-brand">
          <AppMark size={22} />
          <span>LayerStage</span>
        </div>
        <button className="home-nav on">
          <HomeIcon size={16} /> Home
        </button>
        <button className="home-nav" data-testid="home-connections" onClick={() => openSettings("connections")}>
          <Bot size={16} /> Connect AI agents
        </button>
        <button className="home-nav" data-testid="home-guide" onClick={() => openSettings("guide")}>
          <BookOpen size={16} /> How it works
        </button>
        <button className="home-nav" data-testid="home-shortcuts" onClick={() => openSettings("shortcuts")}>
          <Keyboard size={16} /> Shortcuts
        </button>
        <button className="home-nav" data-testid="home-settings" onClick={() => openSettings("appearance")}>
          <Settings size={16} /> Settings
        </button>
        <div className="home-side-foot">
          <UpdateChip />
          <span className="muted small">Editable AI video and images. Everything runs on this computer.</span>
          {backend.kind === "web" && <span className="pill warn">Browser preview · projects are not saved</span>}
        </div>
      </nav>

      <main className="home-main">
        <section className="home-create">
          <div className="create-card video" data-testid="new-video-card">
            <button className="create-main" data-testid="new-video" disabled={Boolean(busy)} onClick={() => void create({ kind: "video", format: "9:16" })}>
              <span className="create-icon">
                <Film size={22} />
              </span>
              <span className="create-text">
                <strong>New video</strong>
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
            <button className="create-main" data-testid="new-poster" disabled={Boolean(busy)} onClick={() => void create({ kind: "image", format: "4:5" })}>
              <span className="create-icon">
                <ImageIcon size={22} />
              </span>
              <span className="create-text">
                <strong>New poster</strong>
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
                <strong>Connect Claude</strong>
                <span className="muted small">Or Codex, Gemini, Copilot, or an API key</span>
              </span>
            </button>
          </div>
        </section>
        {error && (
          <p className="warning" data-testid="home-error">
            {error}
          </p>
        )}

        <section className="home-templates">
          <div className="home-projects-head">
            <h2>Start from a template</h2>
            <span className="muted small">A finished 9:16 video with real layers. Change the words, the look or anything else.</span>
          </div>
          <div className="template-row" data-testid="home-templates">
            {STYLES.map((s) => (
              <button key={s.id} className={`template-card tpl-${s.id}`} data-testid={`home-template-${s.id}`} disabled={Boolean(busy)} onClick={() => void (setBusy(s.id), createFromTemplate(s.id).finally(() => setBusy(undefined)))}>
                <span className="template-art">
                  <span>{TEMPLATE_COPY[s.id].title}</span>
                </span>
                <strong>{s.name}</strong>
                <span className="muted small">{s.description}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="home-projects">
          <div className="home-projects-head">
            <h2>Projects</h2>
            <span className="muted small">{projects ? `${projects.length}` : ""}</span>
            <div className="tl-spacer" />
            <div className="search">
              <Search size={13} />
              <input placeholder="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="home-search" />
            </div>
          </div>
          <div className="project-grid">
            {shown.map((p) => (
              <ProjectCard
                key={p.dir}
                project={p}
                busy={busy === p.dir}
                onOpen={() => void run(p.dir, () => backend.openRecent(p.dir))}
                onRemove={
                  p.example
                    ? undefined
                    : async () => {
                        await backend.removeRecent(p.dir);
                        void refresh();
                      }
                }
              />
            ))}
            {projects && shown.length === 0 && <p className="empty">{query ? `No project matches “${query}”.` : "No projects yet. Start a new video or poster above."}</p>}
          </div>
        </section>
      </main>
    </div>
  );
}

function ProjectCard({ project, busy, onOpen, onRemove }: { project: RecentProject; busy: boolean; onOpen(): void; onRemove?: () => void }) {
  const meta = [formatBytes(project.bytes), project.duration_seconds ? formatDuration(project.duration_seconds) : project.kind === "image" ? "Still" : undefined].filter(Boolean).join(" · ");
  return (
    <div className={`project-card${project.missing ? " missing" : ""}`} data-testid={`project-${project.name}`}>
      <button className="project-open" onClick={onOpen} disabled={busy || project.missing} title={project.dir}>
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
        <span className="project-name">{project.name}</span>
        <span className="project-meta">{project.missing ? "Folder not found" : `${meta}${project.opened_at ? ` · ${when(project.opened_at)}` : ""}`}</span>
      </button>
      {onRemove && (
        <button className="project-remove" aria-label={`Remove ${project.name} from the list`} title="Remove from list (the folder is kept)" onClick={onRemove}>
          <X size={13} />
        </button>
      )}
    </div>
  );
}
