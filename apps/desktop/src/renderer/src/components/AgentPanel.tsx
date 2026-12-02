import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Bot, Check, ChevronDown, ChevronRight, CircleAlert, History, KeyRound, Loader2, Paperclip, Settings2, Square, SquarePen, Terminal, Trash2, X, Sparkles, Wrench } from "lucide-react";
import { WEB_IMPORT_ACCEPT } from "../backend.ts";
import { Markdown, splitError } from "./Markdown.tsx";
import { useSettings } from "../settings.ts";
import { useAgent, type AgentChoice, type ChatTurn } from "../agent-store.ts";
import { ModelControls, ModelReceipt } from "./ModelControls.tsx";
import { useComposition, useEditor } from "../store.ts";
import { MenuButton } from "./common.tsx";
import { usePro } from "./ProPanel.tsx";
import { TICKS_PER_SECOND, aspectOf, findComposition, type ProCategory } from "@layerstage/core";
import { PRO_STRATEGIES, STUDIO_STYLES } from "@layerstage/edits";
import { preferredRatio, requestedRatio, requestedSeconds } from "../studio-target.ts";
import { studioPosterPrompt } from "../studio-poster.ts";
import { detectMediaType, stageOf, PRODUCTION_STAGES } from "../task-state.ts";
import { settleAudio } from "../audio-check.ts";

/**
 * Editing mode and creative approach for the next message.
 */
const POSTER_SIZES: Record<string, [number, number]> = { "4:5": [1080, 1350], "9:16": [1080, 1920], "1:1": [1080, 1080], "16:9": [1920, 1080] };

/**
 * A Pro production request for a poster or an image: it goes to the open poster composition (or a new one in
 * the size asked for), and the agent gets the finished-poster brief instead of a video job. Pro output is always
 * finished (one locked picture revised by circle and prompt); editable posters come from Edit mode.
 */
async function startPosterProduction(text: string, mentions: string[], type: "poster" | "image") {
  const editor = useEditor.getState();
  const project = editor.project;
  if (!project) return;
  let comp = findComposition(project, editor.compositionId);
  const asked = requestedRatio(text);
  if (!comp || comp.kind !== "image") {
    const aspect = asked && POSTER_SIZES[asked] ? asked : "4:5";
    const [width, height] = POSTER_SIZES[aspect]!;
    const taken = new Set(project.compositions.map((c) => c.composition_id));
    let id = "poster";
    for (let n = 2; taken.has(id); n++) id = `poster-${n}`;
    const ok = await editor.edit("New poster for the production", [{ op: "add_composition", composition: { composition_id: id, name: `${aspect} poster`, kind: "image", stage: { width, height, background: "#FFFFFF" }, nodes: [] } }]);
    if (!ok) return;
    useEditor.getState().selectComposition(id);
    comp = findComposition(useEditor.getState().project!, id);
    useEditor.getState().setNotice({ kind: "info", text: `This is a ${type} request, so it gets its own ${aspect} poster composition instead of a video.` });
  }
  if (!comp) return;
  const current = useEditor.getState().project!;
  const aspect = (Object.entries(POSTER_SIZES).find(([, [w, h]]) => w === comp!.stage.width && h === comp!.stage.height)?.[0]) ?? "4:5";
  const attachments = mentions.filter((id) => current.assets[id]);
  const references = /\breference\b/i.test(text) ? attachments.filter((id) => current.assets[id]?.kind === "image") : [];
  const assets = attachments.filter((id) => !references.includes(id));
  const brand = Object.entries(current.tokens).filter(([name]) => name.startsWith("brand.") || name.startsWith("font.")).map(([name]) => name);
  void useAgent.getState().send(studioPosterPrompt({ brief: text, compositionId: comp.composition_id, aspect, assets, referenceAssets: references, mediaType: type, finish: "flat", knownBrand: brand }), attachments);
}

function ProBar({ agent, available }: { agent: AgentChoice; available: boolean }) {
  const mode = useAgent((s) => s.mode);
  const setMode = useAgent((s) => s.setMode);
  const pro = useAgent((s) => s.pro);
  const setPro = useAgent((s) => s.setPro);
  const job = usePro((s) => s.state?.job);
  const studio = useEditor((s) => s.workspace === "studio");
  const reason = agent === "demo" ? "Pro production needs Codex, Claude Code or another connected agent." : !available ? "This agent is not available on this computer (Settings → Connect agents)." : undefined;
  return (
    <div className="pro-bar" data-testid="pro-bar">
      <div className="seg" role="radiogroup" aria-label="Mode">
        <button role="radio" aria-checked={mode === "native"} className={`chip${mode === "native" ? " on" : ""}`} data-testid="mode-native" onClick={() => setMode("native")} title="Edit with LayerStage's own tools">
          Edit
        </button>
        <button role="radio" aria-checked={mode === "pro"} className={`chip${mode === "pro" ? " on" : ""}`} data-testid="mode-pro" onClick={() => setMode("pro")} title="The AI makes a finished video or poster with its own techniques (not editable layers). Change it with the Circle to change brush and a prompt. For editable layers, use Edit.">
          Pro production
        </button>
        {job && !studio && (
          <button className="link small" data-testid="pro-open-panel" onClick={() => usePro.getState().show()}>
            Last Pro job: {job.status}
          </button>
        )}
      </div>
      {mode === "pro" && (
        <details className="pro-target" data-testid="pro-target-bar"><summary>Production settings</summary>
          <div className="pro-target-controls">
          <select aria-label="Creative approach" value={pro.category} data-testid="pro-category" onChange={(e) => setPro({ category: e.target.value as ProCategory })}>
            {Object.values(PRO_STRATEGIES).map((s) => (
              <option key={s.category} value={s.category}>
                {s.name}
              </option>
            ))}
          </select>
          <select aria-label="Style" title="Styles LayerStage learned from your training videos. Auto: the agent picks the one that fits." value={pro.style ?? ""} data-testid="pro-style" onChange={(e) => setPro({ style: e.target.value || undefined })}>
            <option value="">Style: Auto</option>
            {STUDIO_STYLES.filter((s) => s.kind === "video").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="link small" type="button" onClick={() => usePro.getState().show()}>Reference and credits</button>
          </div>
          {reason && <p className="warning small" data-testid="pro-unavailable">{reason}</p>}
        </details>
      )}
    </div>
  );
}

const SUGGESTIONS = [
  "Make a video about our summer sale: up to 50% off; free shipping; ends Sunday",
  "Make all the text blue and use the Bebas Neue font",
  "Animate every layer, with a typewriter effect on the headline",
  "Change the headline to Launch day",
];

function agentName(agents: ReturnType<typeof useAgent.getState>["agents"], id: AgentChoice) {
  return agents.find((a) => a.id === id)?.name ?? id;
}

export function AgentPanel() {
  const agents = useAgent((s) => s.agents);
  const agent = useAgent((s) => s.agent);
  const status = useAgent((s) => s.status);
  const turns = useAgent((s) => s.turns);
  const load = useAgent((s) => s.load);
  const choose = useAgent((s) => s.choose);
  const send = useAgent((s) => s.send);
  const mode = useAgent((s) => s.mode);
  const cancel = useAgent((s) => s.cancel);
  const newChat = useAgent((s) => s.newChat);
  const handle = useAgent((s) => s.handle);
  const backend = useEditor((s) => s.backend);
  const dir = useEditor((s) => s.dir);
  const project = useEditor((s) => s.project);
  const studio = useEditor((s) => s.workspace === "studio");
  const production = usePro((s) => s.state);

  // Each project has its own chats.
  useEffect(() => {
    if (dir && project) useAgent.getState().openProjectChats(dir);
  }, [dir, project?.project_id]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const scrollKey = "layerstage.chat.scroll." + dir;

  useEffect(() => {
    const list = scrollRef.current;
    if (!list || !dir) return;
    const saved = localStorage.getItem(scrollKey);
    pinned.current = saved === null;
    if (saved !== null) list.scrollTop = Number(saved);
    const persist = () => localStorage.setItem(scrollKey, String(list.scrollTop));
    window.addEventListener("pagehide", persist);
    return () => { persist(); window.removeEventListener("pagehide", persist); };
  }, [dir, scrollKey]);

  useEffect(() => {
    if (!backend) return;
    void load();
    return backend.onAgentEvent(handle);
  }, [backend, load, handle]);

  useEffect(() => {
    if (!turns.length) scrollRef.current?.scrollTo({ top: 0 });
    else if (pinned.current) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [turns]);

  const current = agents.find((a) => a.id === agent);
  const working = status === "working" || status === "connecting";
  const job = studio ? production?.job : undefined;
  const lastStep = production?.trace?.at(-1);
  const lastTool = lastStep?.tool;
  const progress = job?.status === "paused" ? "Storyboard ready for review"
    : job?.status === "failed" ? "Production needs attention"
    : job?.status === "cancelled" ? "Production cancelled"
    : job?.status === "succeeded" ? "Editable cut ready"
    : job && !production?.running ? "Saved production can resume"
    : lastStep && !lastStep.ok ? "Revising the production"
    : lastTool === "export_composition" ? "Exporting the cut"
    : lastTool === "studio_reel_plan" ? "Planning the cut"
    : lastTool === "production_add_media" ? "Collecting scene assets"
    : lastTool?.startsWith("reference_") ? "Studying the reference"
    : lastTool === "production_render_scene" ? "Reviewing rendered scenes"
    : lastTool === "production_write_file" ? "Building scene sources"
    : production?.summary?.imported ? "Reviewing the imported cut"
    : job?.collaboration?.stage === "planning" ? "Planning visual directions" : "Preparing production";

  return (
    <aside className="agent-panel" data-testid="agent-panel">
      <div className="panel-head agent-head">
        <MenuButton
          className="agent-picker"
          testId="agent-picker"
          label={
            <>
              <span className={`agent-dot ${current?.available ? "ok" : "off"}`} />
              <span>{current?.name ?? "Choose an agent"}</span>
              <ChevronDown size={13} />
            </>
          }
        >
          {(close) => (
            <>
              <div className="menu-title">Your agents run on this computer with your own account</div>
              {agents.map((a, i) => (
                <div key={a.id}>
                  {a.id.startsWith("api:") && !agents[i - 1]?.id.startsWith("api:") && <div className="menu-title">Your API connections</div>}
                <button
                  className="menu-item agent-option"
                  data-testid={`agent-${a.id}`}
                  disabled={!a.available}
                  onClick={() => {
                    choose(a.id);
                    close();
                  }}
                >
                  <span className={`agent-dot ${a.available ? "ok" : "off"}`} />
                  <span className="agent-option-text">
                    <span>{a.name}</span>
                    <span className="menu-hint">{a.detail}</span>
                  </span>
                  {a.id === agent && <Check size={13} />}
                </button>
                </div>
              ))}
              <button
                className="menu-item"
                data-testid="picker-setup"
                onClick={() => {
                  close();
                  useSettings.getState().openSettings("connections");
                }}
              >
                <Settings2 size={14} /> Set up and test agents…
              </button>
              <button
                className="menu-item"
                data-testid="picker-api"
                onClick={() => {
                  close();
                  useSettings.getState().openSettings("api");
                }}
              >
                <KeyRound size={14} /> Add an API key (OpenAI-compatible)…
              </button>
              <div className="menu-foot">LayerStage starts the agent with its own MCP server attached, so it edits this project through checked, undoable patches.</div>
            </>
          )}
        </MenuButton>
        <div className="panel-head-actions">
          <ChatHistory />
          <button className="chat-new" data-testid="new-chat" title="Start a new chat for this project (the agent starts fresh)" onClick={() => void newChat()}>
            <SquarePen size={13} /> <span className="chat-new-label">New chat</span>
          </button>
        </div>
      </div>

      {agent === "codex" && <ModelControls key={dir} scope="chat" dir={dir} active={turns.at(-1)?.model} working={working} />}
      <div className="chat-scroll" ref={scrollRef} data-testid="chat" onScroll={(event) => {
        const list = event.currentTarget;
        pinned.current = list.scrollHeight - list.scrollTop - list.clientHeight < 72;
      }}>
        {turns.length === 0 && (
          <div className="chat-empty">
            <Sparkles size={22} />
            <h3>Direct your edit</h3>
            <p>Describe a change and the agent edits this project. Every change appears in the editor, as a numbered revision you can undo.</p>
            {agent === "demo" && (
              <p className="demo-note" data-testid="demo-note">
                This is the offline demo assistant: a few fixed commands, not AI. In the desktop app, connect Claude Code, Codex or an API key (Settings → Connect agents or API keys) for real agent work.
              </p>
            )}
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="chip" onClick={() => void send(s, [])} disabled={working || !current?.available}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <Turn key={t.id} turn={t} name={agentName(agents, t.agent)} productionRunning={Boolean(i === turns.length - 1 && t.pro && production?.running)} stage={i === turns.length - 1 && lastTool ? PRODUCTION_STAGES.find((s) => s.id === stageOf(lastTool))?.label : undefined} />
        ))}
      </div>

      {job && <div className="studio-progress"><span role="status">{progress}</span><button className="link" onClick={() => usePro.getState().show()}>{job.status === "paused" ? "Review" : "Activity"}</button></div>}

      <ProBar agent={agent} available={Boolean(current?.available)} />
      <Composer key={dir}
        disabled={!current?.available || (mode === "pro" && agent === "demo")}
        working={working}
        willMake={mode === "pro" ? (text) => {
          // The same detection the send uses, shown before sending so a poster is never made as a video by surprise.
          const { project, compositionId } = useEditor.getState();
          const comp = project && findComposition(project, compositionId);
          const media = detectMediaType(text, comp?.kind);
          return { label: { video: "Video", poster: "Poster", image: "Image", audio: "Audio (not available yet)" }[media.type], reason: media.reason };
        } : undefined}
        onSend={(text, mentions) => {
          if (mode !== "pro") return void send(text, mentions);
          const pro = useAgent.getState().pro;
          const { project, compositionId } = useEditor.getState();
          const comp = project && findComposition(project, compositionId);
          // The media type comes from the request and the open composition, never from the mode:
          // Pro production of a poster or an image runs the poster workflow, not a video job.
          const media = detectMediaType(text, comp?.kind);
          if (media.type === "audio") {
            useEditor.getState().setNotice({ kind: "error", text: "Audio-only production is not available yet. Use Edit to add or change audio in this project." });
            return;
          }
          if (media.type === "poster" || media.type === "image") {
            void startPosterProduction(text, mentions, media.type);
            return;
          }
          const selected = comp?.kind === "video" ? comp : undefined;
          const aspect = requestedRatio(text) ?? (selected && aspectOf(selected.stage.width, selected.stage.height)) ?? preferredRatio("video");
          const duration_seconds = requestedSeconds(text) ?? (selected ? Math.max(1, Math.round(selected.duration / TICKS_PER_SECOND)) : pro.duration_seconds);
          const activity = usePro.getState();
          const production = activity.dir === useEditor.getState().dir ? activity.state : undefined;
          const priorJob = production?.job;
          const prior = production?.references ?? priorJob?.brief;
          const attachments = mentions.filter((id) => project?.assets[id]);
          const attachedReferences = pro.category === "edit_from_reference" && /\breference\b/i.test(text)
            ? attachments.filter((id) => ["video", "image"].includes(project?.assets[id]?.kind ?? ""))
            : [];
          const reference_assets = attachedReferences.length ? attachedReferences : (prior?.reference_assets ?? []).filter((id) => project?.assets[id]);
          const assets = attachments.filter((id) => !reference_assets.includes(id));
          const continuation = /^\s*(?:please\s+)?(?:continue|resume|retry)(?:\s+(?:the\s+)?(?:production|video|reel))?[.!]?\s*$/i.test(text);
          if (continuation && priorJob && (priorJob.status === "running" || priorJob.status === "failed") && !usePro.getState().state?.running && backend) {
            void backend.proResume().then((result) => {
              if (!result.ok) useEditor.getState().setNotice({ kind: "error", text: result.error });
              void usePro.getState().refresh();
            }).catch((error: Error) => useEditor.getState().setNotice({ kind: "error", text: error.message }));
            return;
          }
          // Settle the audio first (what an attached recording is; narration without ElevenLabs), so the agent never stops to ask later.
          void settleAudio(text, attachments, project).then((audio) => {
            if (!audio) return;
            void useAgent.getState().sendPro(audio.prompt, {
              aspect, duration_seconds, category: reference_assets.length || prior?.reference_urls?.length ? "edit_from_reference" : pro.category,
              ...(selected ? { composition_id: selected.composition_id, fps: selected.fps.den === 1 ? selected.fps.num : 30 } : {}),
              ...(assets.length ? { assets } : {}),
              ...(reference_assets.length ? { reference_assets } : {}),
              ...(prior?.reference_urls?.length ? { reference_urls: prior.reference_urls } : {}),
              ...(audio.own_audio.length ? { own_audio: audio.own_audio } : {}),
              ...(pro.style ? { style: pro.style } : {}),
            })
              .then((r) => {
                if (r.ok) void usePro.getState().refresh();
              });
          });
        }}
        onStop={() => void cancel()}
        agentLabel={current?.name ?? ""}
      />
    </aside>
  );
}

/**
 * One chat turn. A Pro production turn ends in the chat while LayerStage and the agent keep working on the
 * production (import fixes, Quality Director passes), so its status follows the production, not the reply.
 */
function Turn({ turn, name, productionRunning = false, stage }: { turn: ChatTurn; name: string; productionRunning?: boolean; stage?: string }) {
  const [open, setOpen] = useState(turn.state === "working");
  useEffect(() => {
    if (turn.state !== "working") setOpen(false);
  }, [turn.state]);
  const done = turn.steps.filter((s) => s.status === "completed").length;
  const failed = turn.steps.filter((s) => s.status === "failed").length;
  return (
    <div className="turn" data-testid="turn">
      <div className="bubble user">
        {turn.pro && (
          <span className="pill" data-testid="turn-pro">
            Pro production
          </span>
        )}{" "}
        {turn.prompt}
        {turn.mentions.length > 0 && (
          <div className="mention-row">
            {turn.mentions.map((m) => (
              <span key={m} className="mention">
                @{m}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="agent-reply">
        {turn.model && <ModelReceipt model={turn.model} />}
        <button className="steps-head" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="steps-toggle">
          {turn.state === "working" || productionRunning ? <Loader2 size={13} className="spin" /> : turn.state === "error" ? <CircleAlert size={13} className="err" /> : <Wrench size={13} />}
          <span data-testid="turn-status">
            {turn.state === "working" ? `${name} is working` : productionRunning ? `Production still working${stage ? ` · ${stage}` : ""}` : turn.state === "error" ? `${name} hit a problem` : turn.state === "cancelled" ? "Stopped" : "Completed"}
            {turn.steps.length > 0 && ` · ${turn.steps.length} step${turn.steps.length === 1 ? "" : "s"}`}
            {failed > 0 && ` · ${failed} failed`}
          </span>
          {turn.steps.length > 0 && (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
        </button>
        {open && turn.steps.length > 0 && (
          <ol className="steps" data-testid="steps">
            {turn.steps.map((s) => (
              <li key={s.id} className={`step ${s.status}`}>
                {s.status === "completed" ? <Check size={12} /> : s.status === "failed" ? <X size={12} /> : <Loader2 size={12} className="spin" />}
                <span>{s.title || "Tool call"}</span>
              </li>
            ))}
            {done > 0 && turn.state !== "working" && <li className="step-sum muted">{done} completed</li>}
          </ol>
        )}
        {turn.plan.length > 0 && (
          <ul className="plan">
            {turn.plan.map((p, i) => (
              <li key={i} className={p.status}>
                {p.content}
              </li>
            ))}
          </ul>
        )}
        {turn.reply && (
          <div className="bubble agent" data-testid="agent-reply">
            <Markdown text={turn.reply} />
          </div>
        )}
        {turn.state === "working" && turn.permission && <PermissionCard request={turn.permission} name={name} />}
        {turn.error && <ErrorBubble turn={turn} />}
        {turn.state !== "working" && !productionRunning && turn.changes && <Changes turn={turn} />}
      </div>
    </div>
  );
}

/** "Allow this command?" when Settings say "Ask each time". The agent waits for the answer. */
function PermissionCard({ request, name }: { request: NonNullable<ChatTurn["permission"]>; name: string }) {
  const answer = useAgent((s) => s.answerPermission);
  const allow = request.options.filter((o) => o.kind.startsWith("allow"));
  return (
    <div className="permission-card" data-testid="permission-card" role="alertdialog" aria-label={`${name} asks to run a program`}>
      <div className="permission-head">
        <Terminal size={14} />
        <strong>{name} wants to run this on your computer</strong>
      </div>
      <div className="permission-title">{request.title}</div>
      {request.detail && request.detail !== request.title && <pre className="permission-detail">{request.detail}</pre>}
      <div className="permission-actions">
        {allow.map((o) => (
          <button key={o.id} className={`btn small${o.kind === "allow_once" ? " primary" : ""}`} data-testid={`permission-${o.kind}`} onClick={() => void answer(o.id)}>
            {o.kind === "allow_always" ? "Allow for this chat" : "Allow once"}
          </button>
        ))}
        <button className="btn small ghost" data-testid="permission-refuse" onClick={() => void answer(undefined)}>
          Refuse
        </button>
      </div>
      <p className="muted small">Only allow commands you understand. Settings → MCP servers → “Let agents run programs” changes this.</p>
    </div>
  );
}

/** Earlier chats of this project, in a list that opens inside the chat panel (so it is never cut off). */
function ChatHistory() {
  const chats = useAgent((s) => s.chats);
  const chatId = useAgent((s) => s.chatId);
  const turns = useAgent((s) => s.turns);
  const openChat = useAgent((s) => s.openChat);
  const deleteChat = useAgent((s) => s.deleteChat);
  const project = useEditor((s) => s.project);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.(".chat-list, [data-testid='chat-history']")) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
    };
  }, [open]);
  const list = chats.map((c) => (c.id === chatId ? { ...c, turns, title: turns[0]?.prompt.slice(0, 60) ?? c.title } : c)).filter((c) => c.turns.length > 0 || c.id === chatId);
  return (
    <>
      <button className={`icon-button${open ? " on" : ""}`} title="Chats of this project" aria-expanded={open} data-testid="chat-history" onClick={() => setOpen((o) => !o)}>
        <History size={14} />
      </button>
      {open && (
        <div className="chat-list" data-testid="chat-list">
          <div className="menu-title">Chats in “{project?.name ?? "this project"}”</div>
          {list.map((c) => (
            <div key={c.id} className={`chat-item${c.id === chatId ? " on" : ""}`}>
              <button
                className="menu-item"
                data-testid="chat-item"
                onClick={() => {
                  setOpen(false);
                  void openChat(c.id);
                }}
              >
                <span className="chat-item-text">
                  <span className="chat-title">{c.turns.length ? c.title : "New chat"}</span>
                  <span className="menu-hint">
                    {c.turns.length} message{c.turns.length === 1 ? "" : "s"} · {new Date(c.updated_at).toLocaleDateString()}
                  </span>
                </span>
                {c.id === chatId && <Check size={13} />}
              </button>
              {c.turns.length > 0 && (
                <button className="icon-button" aria-label={`Delete chat ${c.title}`} title="Delete this chat" onClick={() => deleteChat(c.id)}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
          <div className="menu-foot">Each project keeps its own chats on this computer. Opening an earlier chat starts the agent fresh; its messages stay here for reference.</div>
        </div>
      )}
    </>
  );
}

function ErrorBubble({ turn }: { turn: ChatTurn }) {
  const { main, details } = splitError(turn.error!);
  return (
    <div className="bubble error" data-testid="agent-error">
      {main}
      {details && (
        <details>
          <summary>Details</summary>
          <pre>{details}</pre>
        </details>
      )}
      <button className="btn small error-fix" data-testid="error-open-connections" onClick={() => useSettings.getState().openSettings(turn.agent.startsWith("api:") ? "api" : "connections")}>
        Check the connection
      </button>
    </div>
  );
}

/** What the turn changed, with each layer clickable, or a clear note that nothing changed. */
function Changes({ turn }: { turn: ChatTurn }) {
  const c = turn.changes!;
  const open = (compositionId: string, nodeId?: string) => {
    const s = useEditor.getState();
    if (s.compositionId !== compositionId) s.selectComposition(compositionId);
    if (nodeId) s.select(nodeId);
  };
  const shown = c.layers.filter((l) => l.kind !== "removed");
  const removed = c.layers.length - shown.length;
  if (c.to === c.from)
    return (
      <div className="turn-changes none" data-testid="turn-changes">
        No changes to the project in this reply{turn.state === "done" ? ". Ask again, more directly, or choose another model." : "."}
      </div>
    );
  /** Opens a layer that shows a shared copy or uses a brand value. */
  const openUsing = (kind: "variable" | "token", name: string) => {
    const p = useEditor.getState().project;
    if (!p) return;
    const comps = [...p.compositions].sort((a, b) => (a.composition_id === useEditor.getState().compositionId ? -1 : b.composition_id === useEditor.getState().compositionId ? 1 : 0));
    for (const comp of comps)
      for (const n of comp.nodes) {
        const json = JSON.stringify(n);
        if (kind === "variable" ? n.type === "text" && "variable" in n.text && n.text.variable === name : json.includes(`"token":"${name}"`)) return open(comp.composition_id, n.node_id);
      }
  };
  const parts: string[] = [];
  if (shown.length + removed) parts.push(`${shown.length + removed} layer${shown.length + removed === 1 ? "" : "s"}`);
  if (c.compositions.length) parts.push(`${c.compositions.length} new composition${c.compositions.length === 1 ? "" : "s"}`);
  if (c.variables.length) parts.push("shared copy");
  if (c.tokens.length) parts.push("brand");
  if (c.assets.length) parts.push(`${c.assets.length} new file${c.assets.length === 1 ? "" : "s"}`);
  return (
    <div className="turn-changes" data-testid="turn-changes">
      <span>
        Changed {parts.join(", ") || "the project"} · r{c.from} → r{c.to}:
      </span>
      {c.compositions.map((comp) => (
        <button key={comp.id} onClick={() => open(comp.id)} title="Open it">
          ▶ {comp.name}
        </button>
      ))}
      {c.variables.map((v) => (
        <button key={`v-${v}`} onClick={() => openUsing("variable", v)} title="Shared copy: select a layer that shows it">
          “{v}”
        </button>
      ))}
      {c.tokens.map((t) => (
        <button key={`t-${t}`} onClick={() => openUsing("token", t)} title="Brand value: select a layer that uses it">
          {t}
        </button>
      ))}
      {shown.slice(0, 12).map((l) => (
        <button key={l.id} onClick={() => open(l.composition_id, l.id)} title={`${l.kind === "added" ? "Added" : "Changed"}: select it`}>
          {l.kind === "added" ? "+ " : ""}
          {l.name}
        </button>
      ))}
      {shown.length > 12 && <span>and {shown.length - 12} more</span>}
      {removed > 0 && <span>{removed} removed</span>}
    </div>
  );
}

interface MentionOption {
  id: string;
  label: string;
  kind: string;
}

function Composer({ disabled, working, onSend, onStop, agentLabel, willMake }: { disabled: boolean; working: boolean; onSend(text: string, mentions: string[]): void; onStop(): void; agentLabel: string; willMake?: (text: string) => { label: string; reason: string } | undefined }) {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const selectedNodeId = useEditor((s) => s.selectedNodeId);
  const dir = useEditor((s) => s.dir);
  const draftKey = "layerstage.chat-draft." + dir;
  const [text, setText] = useState(() => localStorage.getItem(draftKey) ?? sessionStorage.getItem(draftKey) ?? "");
  const [mentions, setMentions] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(draftKey+".assets") ?? sessionStorage.getItem(draftKey+".assets") ?? "[]"); } catch { return []; }
  });
  useEffect(() => { localStorage.setItem(draftKey,text); localStorage.setItem(draftKey+".assets",JSON.stringify(mentions)); },[draftKey,text,mentions]);
  const [query, setQuery] = useState<string | undefined>(undefined);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const backend = useEditor((s) => s.backend);
  const setNotice = useEditor((s) => s.setNotice);

  /** Imports a reference image or video and points the agent at it. */
  const attach = async (files?: File[]) => {
    if (!backend) return;
    const documents = files?.filter((file) => /\.(txt|md|csv)$/i.test(file.name)) ?? [];
    if (documents.some((file) => file.size > 16384) || documents.reduce((n,file) => n+file.size,0)>32768) { setNotice({kind:"error", text:"Text attachments may be 16 KB each and 32 KB together."}); return; }
    for (const file of documents) {
      const contents = await file.text();
      setText((old) => old + "\n\nAttached " + file.name + "\n" + contents);
    }
    const media = files?.filter((file) => !documents.includes(file));
    if (media && !media.length) return;
    const r = await backend.importAssets(media);
    if (r.errors.length) setNotice({ kind: "error", text: r.errors.join("; ") });
    if (r.project) useEditor.getState().externalChange(r.project);
    const refs = r.imported.filter((id) => ["image", "video"].includes(r.project?.assets[id]?.kind ?? ""));
    if (!refs.length) return;
    setMentions((m) => [...new Set([...m, ...refs])]);
    setText((t) => t || "Use the attached image or video as reference for an original edit.");
    ref.current?.focus();
  };

  const options: MentionOption[] = useMemo(() => {
    if (!project) return [];
    return [
      ...project.compositions.map((c) => ({ id: c.composition_id, label: c.name, kind: c.kind === "video" ? "video" : "still" })),
      ...(comp?.nodes ?? []).map((n) => ({ id: n.node_id, label: n.name, kind: n.type })),
      ...Object.keys(project.assets).map((a) => ({ id: a, label: a, kind: project.assets[a]!.kind })),
    ];
  }, [project, comp]);
  const filtered = query === undefined ? [] : options.filter((o) => `${o.id} ${o.label}`.toLowerCase().includes(query.toLowerCase())).slice(0, 8);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled || working) return;
    onSend(trimmed, mentions);
    setText("");
    setMentions([]);
    setQuery(undefined);
  };

  const pick = (o: MentionOption) => {
    setMentions((m) => (m.includes(o.id) ? m : [...m, o.id]));
    setText((t) => t.replace(/@[\w.-]*$/, ""));
    setQuery(undefined);
    ref.current?.focus();
  };

  return (
    <div className="composer" onDragOver={(e) => { if (e.dataTransfer.types.some((type) => type === "Files" || type === "application/x-layerstage-asset")) e.preventDefault(); }} onDrop={(e) => {
      e.preventDefault(); e.stopPropagation();
      const id = e.dataTransfer.getData("application/x-layerstage-asset");
      if (id && project?.assets[id]) setMentions((old) => [...new Set([...old, id])]);
      else if (e.dataTransfer.files.length) void attach([...e.dataTransfer.files]).catch((error: Error) => setNotice({kind:"error", text:error.message}));
    }}>
      {(mentions.length > 0 || selectedNodeId) && (
        <div className="mention-row">
          {mentions.map((m) => (
            <span key={m} className="mention">
              @{m}
              <button aria-label={`Remove ${m}`} onClick={() => setMentions((x) => x.filter((y) => y !== m))}>
                <X size={10} />
              </button>
            </span>
          ))}
          {selectedNodeId && !mentions.includes(selectedNodeId) && (
            <button className="mention add" onClick={() => setMentions((x) => [...x, selectedNodeId])} title="Point the agent at the selected layer">
              + @{selectedNodeId}
            </button>
          )}
        </div>
      )}
      {filtered.length > 0 && (
        <div className="mention-menu" role="listbox">
          {filtered.map((o, i) => (
            <button key={`${o.kind}-${o.id}`} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseDown={(e) => (e.preventDefault(), pick(o))}>
              <span className="mention-kind">{o.kind}</span>
              <span>{o.label}</span>
              <span className="muted small">{o.id}</span>
            </button>
          ))}
        </div>
      )}
      <div className={`composer-box${disabled ? " disabled" : ""}`}>
        <textarea
          ref={ref}
          data-testid="composer"
          rows={2}
          value={text}
          disabled={disabled}
          placeholder={disabled ? "Choose an available agent above" : "Describe a change. Type @ to point at a layer or file."}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            const m = v.match(/@([\w.-]*)$/);
            setQuery(m ? m[1] : undefined);
            setActive(0);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (filtered.length) {
              if (e.key === "ArrowDown") return (e.preventDefault(), setActive((a) => (a + 1) % filtered.length));
              if (e.key === "ArrowUp") return (e.preventDefault(), setActive((a) => (a - 1 + filtered.length) % filtered.length));
              if (e.key === "Enter" || e.key === "Tab") return (e.preventDefault(), pick(filtered[active]!));
              if (e.key === "Escape") return setQuery(undefined);
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-foot">
          <span className="composer-tools">
            <button
              className="icon-button"
              data-testid="attach-reference"
              aria-label="Add a reference image or video"
              title="Add a reference image or video: the agent looks at it and rebuilds it as editable layers"
              disabled={disabled || working}
              onClick={() => (backend?.kind === "web" ? fileRef.current?.click() : void attach())}
            >
              <Paperclip size={14} />
            </button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept={WEB_IMPORT_ACCEPT}
              data-testid="attach-input"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) void attach(files);
              }}
            />
            <span className="muted small">
              <Bot size={12} /> {agentLabel}
            </span>
            {willMake && (() => {
              const made = willMake(text);
              return made && <span className="will-make" data-testid="will-make" title={`Detected because ${made.reason}. Name the media in your message to change it.`}>Will make: {made.label}</span>;
            })()}
          </span>
          {working ? (
            <button className="send stop" aria-label="Stop" data-testid="stop" onClick={onStop}>
              <Square size={12} />
            </button>
          ) : (
            <button className="send" aria-label="Send" data-testid="send" disabled={disabled || !text.trim()} onClick={submit}>
              <ArrowUp size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
