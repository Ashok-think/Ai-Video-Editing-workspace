import { readStyles, styleDirection } from "../saved-styles.ts";
import { preferredRatio, requestedRatio, targetSeconds } from "../studio-target.ts";
/**
 * Home → Create with AI: nine creation formats and the creative brief.
 * Start creates the project folder, saves the brief and runs the AI Director
 * (built in, offline), then opens the saved project with its Production panel.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Film, Mic, MonitorPlay, Package, Repeat, Sparkles, Type, User, Tv, FilePlus2, Music, X, ArrowUpRight } from "lucide-react";
import { FORMAT_SPECS, STUDIO_STYLES, completeBrief, type BriefInput, type FormatSpec } from "@layerstage/edits";
import { settleAudio } from "../audio-check.ts";
import { ASPECT_SIZES, type CreativeFormat, type ProCategory } from "@layerstage/core";
import { studioPosterPrompt } from "../studio-poster.ts";
import type { AgentId } from "@layerstage/agents/types";
import { useAgent } from "../agent-store.ts";
import { modelPreference, saveModelPreference } from "../model-preferences.ts";
import { ModelControls } from "./ModelControls.tsx";
import { STUDIO_STARTING_POINTS, StudioStartingPoints } from "./StudioStartingPoints.tsx";
import { usePro } from "./ProPanel.tsx";
import type { DirectorProgress, PickedMedia } from "../../../shared/api.ts";
import { CREATE_WITH_AI_DESKTOP_ONLY } from "../backend.ts";
import { useSettings } from "../settings.ts";
import { useEditor } from "../store.ts";
import { Modal } from "./common.tsx";
import { useDirectorUi } from "./DirectorPanel.tsx";

const ICONS: Record<CreativeFormat, React.ReactNode> = {
  reel_short: <MonitorPlay size={18} />,
  cinematic_montage: <Film size={18} />,
  kinetic_typography: <Type size={18} />,
  talking_head: <User size={18} />,
  faceless_explainer: <Mic size={18} />,
  youtube_long: <Tv size={18} />,
  product_ad: <Package size={18} />,
  edit_from_reference: <Repeat size={18} />,
  blank_manual: <FilePlus2 size={18} />,
};

export function CreateWithAiSection({ busy, onError }: { busy: boolean; onError(message: string): void }) {
  const backend = useEditor((s) => s.backend);
  const openProject = useEditor((s) => s.openProject);
  const [format, setFormat] = useState<FormatSpec>();
  if (!backend) return null;
  return (
    <section className="home-ai legacy-creation" data-testid="create-with-ai">
      <h2>Guided creation templates</h2>
      {backend.kind === "web" && (
        <p className="pill warn" data-testid="ai-preview-label">
          Browser preview: projects are kept in memory only and are not saved to disk.
        </p>
      )}
      <div className="format-row">
        {FORMAT_SPECS.map((f) => (
          <button
            key={f.id}
            className="format-chip"
            data-testid={`ai-format-${f.id}`}
            disabled={busy}
            onClick={() => {
              if (f.id !== "blank_manual") return setFormat(f);
              void backend.createProject({ kind: "video", format: preferredRatio("video") }).then(openProject, (e: Error) => onError(e.message));
            }}
          >
            {ICONS[f.id]}
            <strong>{f.name}</strong>
          </button>
        ))}
      </div>
      {format && <BriefForm spec={format} onClose={() => setFormat(undefined)} />}
    </section>
  );
}

const RATIOS = ["9:16", "4:5", "1:1", "16:9"] as const;

/** Home: the AI Creative Studio entry card. "Open Creative Studio" switches Home to the studio page. */
export function CreativeStudioCard({ busy, onOpen }: { busy: boolean; onOpen(): void }) {
  return (
    <section className="studio-card" aria-labelledby="studio-heading">
      <div>
        <h2 id="studio-heading"><Sparkles size={19} /> AI Creative Studio</h2>
        <p className="muted">Create a finished video or poster from a brief and your media; revise it by circling and asking.</p>
      </div>
      <button className="btn" data-testid="creative-studio" disabled={busy} onClick={onOpen}>Open Creative Studio</button>
    </section>
  );
}

/** The AI Creative Studio page: the brief, media, reference and agent controls. */
export function CreativeStudio({ busy, onClose }: { busy: boolean; onClose(): void }) {
  const promptInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => promptInput.current?.focus(), []);
  return (
    <section className="studio-entry" aria-labelledby="studio-heading">
      <header className="studio-entry-copy">
        <div><p className="studio-eyebrow">Your idea, in motion</p><h1 id="studio-heading">AI Creative Studio</h1><p className="studio-entry-lead">A clear story. A distinct look. Every detail yours.</p></div>
        <button type="button" className="btn small ghost" data-testid="modal-close" disabled={busy} onClick={onClose}>Back to projects</button>
      </header>
      <StudioForm focused promptInput={promptInput} homeBusy={busy} />
    </section>
  );
}

function StudioForm({ focused, promptInput, homeBusy }: { focused: boolean; promptInput: React.RefObject<HTMLTextAreaElement | null>; homeBusy: boolean }) {
  const backend = useEditor((state) => state.backend)!;
  const agents = useAgent((state) => state.agents);
  const openSettings = useSettings((state) => state.openSettings);
  const [agent, setAgent] = useState<AgentId>("codex");
  const [kind, setKind] = useState<"video" | "image">("video");
  const [prompt, setPrompt] = useState(() => sessionStorage.getItem("layerstage.studio.draft") ?? "");
  const [styles] = useState(readStyles);
  const [styleId, setStyleId] = useState("");
  const [startingPoint, setStartingPoint] = useState("");
  const direction = STUDIO_STARTING_POINTS.find((point) => point.id === startingPoint);
  const style = styles.find((item) => item.id === styleId);
  const [chosenAspect, setChosenAspect] = useState<(typeof RATIOS)[number]>();
  const inferred = requestedRatio(prompt) ?? (/\b(reel|shorts)\b/i.test(prompt) ? "9:16" : undefined);
  const saved = localStorage.getItem("layerstage.studio.aspect." + kind);
  const aspect = chosenAspect ?? RATIOS.find((ratio) => ratio === inferred) ?? RATIOS.find((ratio) => ratio === saved) ?? preferredRatio(kind);
  const setAspect = (ratio: typeof aspect) => { setChosenAspect(ratio); localStorage.setItem("layerstage.studio.aspect." + kind, ratio); };
  const seconds = targetSeconds(prompt);
  const [media, setMedia] = useState<PickedMedia[]>([]);
  const [reference, setReference] = useState<PickedMedia>();
  const [referenceUrl, setReferenceUrl] = useState("");
  const [name, setName] = useState("");
  const [workflow, setWorkflow] = useState<"auto" | "collaborative">("auto");
  // A style picked on Home ("Start in a style") arrives preselected.
  const [studioStyleId, setStudioStyleId] = useState(() => { const s = sessionStorage.getItem("layerstage.studio.style") ?? ""; sessionStorage.removeItem("layerstage.studio.style"); return s; });
  const [variants, setVariants] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dropping, setDropping] = useState(false);

  useEffect(() => { void useAgent.getState().load(); }, []);
  useEffect(() => { sessionStorage.setItem("layerstage.studio.draft", prompt); }, [prompt]);
  const connected = backend.kind === "desktop" && agents.some((item) => item.id === agent && item.available);
  const canStart = connected && !busy && !homeBusy && Boolean(prompt.trim());
  const addMedia = (files: PickedMedia[]) => setMedia((current) => [...current, ...files].slice(0, 200));
  const pick = async (type: "footage" | "reference" | "music") => {
    setError("");
    try {
      const files = await backend.pickCreativeMedia(type);
      if (type === "reference") {
        if (files[0]) setReference(files[0]);
      } else addMedia(files);
    } catch (problem) { setError((problem as Error).message); }
  };

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setError("");
    const model = agent === "codex" ? modelPreference() : undefined;
    const brief = [prompt.trim(), direction ? `Creative approach: ${direction.title}. ${direction.direction}` : "", styleDirection(style)].filter(Boolean).join("\n\n");
    try {
      const opened = await backend.proCreate({
        name: name.trim() || (kind === "video" ? "Studio video" : "Studio poster"),
        kind, agent, model, aspect, style_reference_ids: style?.references, duration_seconds: kind === "video" ? seconds : 1,
        footage: media.map((file) => file.token), ...(reference ? { reference: reference.token } : {}),
      });
      const editor = useEditor.getState();
      editor.openProject(opened, "studio");
      editor.selectComposition(opened.composition_id);
      const chat = useAgent.getState();
      chat.openProjectChats(opened.dir);
      chat.choose(agent);
      if (model) saveModelPreference(model, opened.dir);
      if (kind === "image") {
        chat.setMode("native");
        void chat.send(studioPosterPrompt({ brief, compositionId: opened.composition_id, aspect, assets: opened.assets, referenceAssets: opened.reference_assets, finish: "flat", mediaType: /\b(illustration|image|picture|photo)\b/i.test(prompt) && !/\b(poster|flyer|banner|thumbnail|cover)\b/i.test(prompt) ? "image" : "poster", knownBrand: Object.keys(opened.project.tokens) }), [...opened.assets, ...opened.reference_assets]);
      } else {
        const category = opened.reference_assets.length || referenceUrl.trim() ? "edit_from_reference" : "creative_brief";
        chat.setMode("pro");
        chat.setPro({ aspect, duration_seconds: seconds, category });
        // The Studio shows the preview, not the Activity panel; close it first so a panel the person opens stays open.
        usePro.getState().hide();
        // Settle the audio now (an attached recording; narration without ElevenLabs), so the agent never stops to ask.
        const audio = await settleAudio(brief, opened.assets, opened.project);
        if (!audio) {
          useEditor.getState().setNotice({ kind: "info", text: "The video was not started. Your files are in this project; start again from the chat when you are ready." });
          return;
        }
        void chat.sendPro(audio.prompt, {
          aspect, category, duration_seconds: seconds, model, output: "general",
          collaborative: workflow === "collaborative", variants,
          composition_id: opened.composition_id, assets: opened.assets, reference_assets: opened.reference_assets,
          ...(audio.own_audio.length ? { own_audio: audio.own_audio } : {}),
          ...(studioStyleId ? { style: studioStyleId } : {}),
          ...(referenceUrl.trim() ? { reference_urls: [referenceUrl.trim()] } : {}),
        });
        void usePro.getState().refresh();
      }
      if (opened.errors.length) useEditor.getState().setNotice({ kind: "error", text: opened.errors.join(" · ") });
      sessionStorage.removeItem("layerstage.studio.draft");
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return <div className="studio-workspace" data-testid={focused ? "ai-brief" : "studio-home-brief"}>
    <fieldset className={`studio-form${dropping ? " file-over" : ""}`} disabled={busy || homeBusy}
      onDragOver={(event) => { if (backend.dropCreativeMedia && event.dataTransfer.types.includes("Files")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDropping(true); } }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropping(false); }}
      onDrop={(event) => {
        setDropping(false);
        if (!backend.dropCreativeMedia || !event.dataTransfer.files.length || busy || homeBusy) return;
        event.preventDefault();
        const files = Array.from(event.dataTransfer.files);
        void backend.dropCreativeMedia(files).then((picked) => { addMedia(picked); setError(picked.length ? "" : "Choose a supported video, image, or audio file."); }, (problem: Error) => setError(problem.message));
      }}>
      <div className="studio-brief-main">
      <div className="studio-brief-heading"><span><Sparkles size={15}/> The creative brief</span><span className="muted small">Start with what you want people to feel.</span></div>
      {direction && <div className="studio-direction-chip">{direction.title}<button type="button" className="icon-button" aria-label="Clear creative approach" onClick={() => setStartingPoint("")}><X size={12}/></button></div>}
      <textarea ref={promptInput} aria-label="Creative brief" data-testid={focused ? "ai-prompt" : "studio-home-prompt"} rows={5}
        onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && canStart) { event.preventDefault(); void start(); } }}
        maxLength={20_000} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Make a 25-second vertical launch film. Open with the problem, then show the product in action." />
      <div className="row-actions studio-media">
        <button className="btn small ghost" disabled={backend.kind !== "desktop"} onClick={() => void pick("footage")}><Clapperboard size={14} /> Media</button>
        {kind === "video" && <button className="btn small ghost" disabled={backend.kind !== "desktop"} onClick={() => void pick("music")}><Music size={14} /> Audio</button>}
        <button className="btn small ghost" disabled={backend.kind !== "desktop"} onClick={() => void pick("reference")}><Repeat size={14} /> Reference video</button>
        <span className="muted small studio-drop-hint">or drop your files here</span>
      </div>
      {(media.length > 0 || reference) && <ul className="ai-files">
        {media.map((file, index) => <li key={`${file.token}-${index}`}><span className="pill">{file.kind}</span><span className="ai-file-name">{file.name}</span><button className="icon-button" aria-label={`Remove ${file.name}`} onClick={() => setMedia((files) => files.filter((_, i) => i !== index))}><X size={13} /></button></li>)}
        {reference && <li><span className="pill">Reference</span><span className="ai-file-name">{reference.name}</span><button className="icon-button" aria-label="Remove reference" onClick={() => setReference(undefined)}><X size={13} /></button></li>}
      </ul>}
      <div className="studio-brief-footer"><div className="studio-create-summary"><strong>{kind === "video" ? `${seconds}-second video` : "Poster"}</strong><span>{aspect} · {kind === "video" ? "Native captions and separate audio" : "Native text and image layers"}</span></div>
      <button className="btn primary studio-create-button" data-testid={focused ? "ai-start" : "studio-home-start"} disabled={!canStart} onClick={() => void start()}>{busy ? "Starting…" : kind === "video" && workflow === "collaborative" ? "Plan storyboard" : "Auto Create"}<ArrowUpRight size={16}/></button></div>
      {backend.kind === "web" && <p className="muted small">{CREATE_WITH_AI_DESKTOP_ONLY}</p>}
      {backend.kind === "desktop" && agents.length > 0 && !connected && <p className="warning small">Connect this agent in <button className="link" onClick={() => openSettings("connections")}>Settings</button>.</p>}
      {error && <p className="warning" role="alert">{error}</p>}
      </div>
      <div className="studio-setup">
      <h2>Production setup</h2><p className="muted small">Shape the output. Keep your own voice.</p>
      <div className="studio-options">
        <div className="studio-output-fields">
        <label className="field"><span className="field-label">Output</span>
          <select data-testid="studio-kind" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setChosenAspect(undefined); setStartingPoint(""); }}>
            <option value="video">Video</option><option value="image">Image / Poster</option>
          </select>
        </label>
        <label className="field"><span className="field-label">Aspect ratio</span>
          <select data-testid="studio-ratio" value={aspect} onChange={(event) => setAspect(event.target.value as typeof aspect)}>
            {RATIOS.map((ratio) => <option key={ratio}>{ratio}</option>)}
          </select>
        </label>
        </div>
      <label className="field"><span className="field-label">Agent</span>
        <select data-testid={focused ? "ai-maker" : "studio-home-agent"} value={agent} onChange={(event) => setAgent(event.target.value as AgentId)}>
          <option value="codex">Codex{agents.length && !connected && agent === "codex" ? " (disconnected)" : ""}</option>
          {agents.filter((item) => item.id !== "demo" && item.id !== "codex").map((item) => <option value={item.id} key={item.id}>{item.name}{item.available ? "" : " (disconnected)"}</option>)}
        </select>
      </label>
      {agent === "codex" && backend.kind === "desktop" && <ModelControls scope="create" />}
      {kind === "video" && <>
        <label className="field"><span className="field-label">Workflow</span>
          <select data-testid="studio-workflow" value={workflow} onChange={(event) => setWorkflow(event.target.value as typeof workflow)}>
            <option value="auto">Auto Create</option><option value="collaborative">Collaborative Create</option>
          </select>
        </label>
        <label className="field" title="Styles LayerStage learned from your training videos. Auto: the agent picks the one that fits the brief.">
          <span className="field-label">Style</span>
          <select data-testid="studio-style" value={studioStyleId} onChange={(event) => setStudioStyleId(event.target.value)}>
            <option value="">Auto (agent picks)</option>
            {STUDIO_STYLES.filter((s) => s.kind === "video").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </>}
      </div>
      <details className="studio-advanced">
        <summary>Advanced settings</summary>
        {kind === "video" && <label className="field"><span className="field-label">Variants</span>
          <select data-testid="studio-variants" value={variants} onChange={(event) => setVariants(Number(event.target.value))}>
            {[1, 2, 3].map((count) => <option key={count}>{count}</option>)}
          </select>
        </label>}
        {styles.length > 0 && <label className="field">Saved style<select value={styleId} onChange={(e) => setStyleId(e.currentTarget.value)}>
          <option value="">Adapt to this brief</option>{styles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>{style?.thumbnail && <img className="studio-style-thumb" src={style.thumbnail} alt={style.name}/>}</label>}
        <label className="field"><span className="field-label">Project name</span><input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></label>
        {kind === "video" && <label className="field"><span className="field-label">Reference link</span><input type="url" value={referenceUrl} maxLength={1000} onChange={(event) => setReferenceUrl(event.target.value)} /></label>}
      </details>
      </div>
    </fieldset>
    <StudioStartingPoints selected={startingPoint} disabled={busy || homeBusy} onChoose={(point) => { setStartingPoint(point.id); if (!prompt.trim()) setPrompt(point.example); if (kind !== point.kind) { setKind(point.kind); setChosenAspect(undefined); } promptInput.current?.focus(); }}/>
  </div>;
}

function BriefForm({ spec, onClose }: { spec: FormatSpec; onClose(): void }) {
  const backend = useEditor((s) => s.backend)!;
  const openProject = useEditor((s) => s.openProject);
  const openSettings = useSettings((s) => s.openSettings);
  const showDirector = useDirectorUi((s) => s.show);
  const [input, setInput] = useState<BriefInput>({ format: spec.id, aspect: spec.aspect, duration_seconds: spec.duration.default, outputs: 1, budget: "local", research: false, agent: "director" });
  const [advanced, setAdvanced] = useState(false);
  const [footage, setFootage] = useState<(PickedMedia & { tags: string })[]>([]);
  const [music, setMusic] = useState<PickedMedia>();
  const [reference, setReference] = useState<PickedMedia>();
  const [running, setRunning] = useState(false);
  const agents = useAgent((s) => s.agents);
  // Who makes the video: the built-in director (Native, offline) or a connected coding agent (Pro production).
  const [maker, setMaker] = useState<"director" | AgentId>("director");
  const [referenceUrl, setReferenceUrl] = useState("");
  useEffect(() => {
    if (!agents.length) void useAgent.getState().load();
  }, [agents.length]);
  const coding = agents.filter((a) => a.id !== "demo");
  const [log, setLog] = useState<DirectorProgress[]>([]);
  const [error, setError] = useState<string>();
  const set = <K extends keyof BriefInput>(k: K, v: BriefInput[K]) => setInput((x) => ({ ...x, [k]: v }));
  const problems = useMemo(() => completeBrief(input, [], new Date().toISOString()).problems, [input]);
  const problem = (field: string) => problems.find((p) => p.field === field)?.message;
  const needsReference = spec.id === "edit_from_reference" && !reference;
  const isPro = maker !== "director";
  const makerInfo = isPro ? coding.find((a) => a.id === maker) : undefined;
  const proReason = isPro && !makerInfo?.available ? `${makerInfo?.name ?? "This agent"} is not set up on this computer: ${makerInfo?.detail ?? "open Settings → Connect agents"}.` : undefined;
  const canStart = (isPro ? Boolean((input.prompt ?? "").trim() || (input.topic ?? "").trim()) && !proReason : !problems.length && !needsReference) && !running && backend.kind === "desktop";
  const size = ASPECT_SIZES[input.aspect ?? spec.aspect];

  useEffect(() => backend.onDirectorProgress((p) => setLog((l) => [...l.slice(-60), p])), [backend]);

  const pick = async (kind: "footage" | "music" | "reference") => {
    setError(undefined);
    try {
      const picked = await backend.pickCreativeMedia(kind);
      if (kind === "footage") setFootage((f) => [...f, ...picked.map((p) => ({ ...p, tags: "" }))].slice(0, 200));
      else if (kind === "music") setMusic(picked[0]);
      else setReference(picked[0]);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Pro: a new project with an empty composition of the target size, the picked files, then the agent's production. */
  const startPro = async () => {
    setRunning(true);
    setError(undefined);
    try {
      const aspect = input.aspect ?? spec.aspect;
      const seconds = input.duration_seconds ?? spec.duration.default;
      const model = maker === "codex" ? modelPreference() : undefined;
      const r = await backend.proCreate({
        name: (input.topic ?? "").trim() || spec.name,
        agent: maker as AgentId,
        model,
        aspect,
        duration_seconds: seconds,
        footage: footage.map((f) => f.token),
        ...(music ? { music: music.token } : {}),
        ...(reference ? { reference: reference.token } : {}),
      });
      openProject(r);
      useEditor.getState().selectComposition(r.composition_id);
      const chat = useAgent.getState();
      chat.openProjectChats(r.dir);
      if (model) saveModelPreference(model, r.dir);
      chat.choose(maker as AgentId);
      chat.setMode("pro");
      chat.setPro({ aspect, duration_seconds: seconds, category: spec.id as ProCategory });
      const prompt = [(input.topic ?? "").trim() && `Topic: ${input.topic!.trim()}`, (input.prompt ?? "").trim()].filter(Boolean).join("\n") || spec.name;
      // Music picked in the form's music slot is already known to be music, so it is not asked about.
      const picked = music ? r.assets.filter((id) => useEditor.getState().project?.assets[id]?.kind !== "audio") : r.assets;
      const audio = await settleAudio(prompt, picked, useEditor.getState().project);
      if (!audio) {
        setError("The video was not started. Your files are in the new project.");
        return;
      }
      // The activity panel opens as the job starts, so the person sees it working from the first step.
      useEditor.getState().setLayout({ showAgent: true });
      usePro.getState().show();
      const sent = await chat.sendPro(audio.prompt, {
        aspect,
        duration_seconds: seconds,
        category: spec.id as ProCategory,
        model,
        composition_id: r.composition_id,
        assets: r.assets,
        reference_assets: r.reference_assets,
        ...(audio.own_audio.length ? { own_audio: audio.own_audio } : {}),
        ...(input.topic ? { topic: input.topic } : {}),
        ...(input.mood ? { mood: input.mood } : {}),
        ...(input.audience ? { audience: input.audience } : {}),
        ...(input.goal ? { goal: input.goal } : {}),
        ...(referenceUrl.trim() ? { reference_urls: [referenceUrl.trim()] } : {}),
      });
      if (r.errors.length) setError(`Some files were not imported: ${r.errors.join("; ")}`);
      if (!sent.ok) setError(sent.error);
      else onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const start = async () => {
    if (isPro) return startPro();
    setRunning(true);
    setError(undefined);
    setLog([]);
    try {
      const r = await backend.createWithAi({
        brief: input,
        footage: footage.map((f) => ({ token: f.token, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean) })),
        ...(music ? { music: music.token } : {}),
        ...(reference ? { reference: reference.token } : {}),
      });
      openProject(r);
      // Show the video the director built, not the empty starter composition.
      if (r.composition_id) useEditor.getState().selectComposition(r.composition_id);
      showDirector(r.ok ? "plan" : "progress");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const lastByStep = new Map(log.map((l) => [l.step, l.detail]));
  const range = spec.duration;
  return (
    <Modal title={spec.name} onClose={() => !running && onClose()} testId="ai-brief" wide>
      {backend.kind === "web" && <p className="pill warn">{CREATE_WITH_AI_DESKTOP_ONLY}</p>}
      <p className="muted small">{spec.description} Works best with: {spec.needs}</p>
      <label className="field">
        <span className="field-label">Topic</span>
        <input data-testid="ai-topic" maxLength={400} value={input.topic ?? ""} placeholder="What is the video about?" onChange={(e) => set("topic", e.target.value)} />
        {(input.topic?.length ?? 0) > 200 && <span className="warning small">At most 200 characters (now {input.topic!.length})</span>}
      </label>
      <label className="field">
        <span className="field-label">Describe your video, or paste a script</span>
        <textarea data-testid="ai-prompt" rows={4} value={input.prompt ?? ""} placeholder="One sentence per line. The question, claim or number you open with, what you show, how it ends." onChange={(e) => set("prompt", e.target.value)} />
        {(input.prompt?.length ?? 0) > 20000 && <span className="warning small">At most 20,000 characters (now {input.prompt!.length})</span>}
      </label>
      <div className="ai-media">
        <div className="ai-media-head">
          <span className="field-label">Footage and pictures</span>
          <button className="btn small" data-testid="ai-add-footage" disabled={running || backend.kind !== "desktop"} onClick={() => void pick("footage")}>
            <Clapperboard size={13} /> Add files
          </button>
          <button className="btn small" data-testid="ai-add-music" disabled={running || backend.kind !== "desktop"} onClick={() => void pick("music")}>
            <Music size={13} /> {music ? "Change music" : "Music or voice-over"}
          </button>
          <button className="btn small" data-testid="ai-add-reference" disabled={running || backend.kind !== "desktop"} onClick={() => void pick("reference")}>
            <Repeat size={13} /> {reference ? "Change reference" : "Reference video"}
          </button>
        </div>
        {footage.length === 0 && <p className="muted small">No footage yet. Without footage the video is typography on colour.</p>}
        <ul className="ai-files" data-testid="ai-files">
          {footage.map((f, i) => (
            <li key={f.token}>
              <span className="pill">{f.kind}</span>
              <span className="ai-file-name">{f.name}</span>
              <input className="ai-tags" placeholder="What it shows (tags, comma separated)" value={f.tags} onChange={(e) => setFootage((all) => all.map((x, j) => (j === i ? { ...x, tags: e.target.value } : x)))} />
              <button className="icon-button" aria-label={`Remove ${f.name}`} onClick={() => setFootage((all) => all.filter((_, j) => j !== i))}>
                <X size={13} />
              </button>
            </li>
          ))}
          {music && (
            <li>
              <span className="pill">music</span>
              <span className="ai-file-name">{music.name}</span>
              <button className="icon-button" aria-label="Remove music" onClick={() => setMusic(undefined)}>
                <X size={13} />
              </button>
            </li>
          )}
          {reference && (
            <li>
              <span className="pill">reference</span>
              <span className="ai-file-name">{reference.name}</span>
              <span className="muted small">Only its pacing and look are learned. None of its pictures or sound are used.</span>
              <button className="icon-button" aria-label="Remove reference" onClick={() => setReference(undefined)}>
                <X size={13} />
              </button>
            </li>
          )}
        </ul>
        {needsReference && <p className="warning small">Edit from Reference needs one reference video file (MP4 or MOV).</p>}
      </div>
      <div className="ai-row">
        <div className="field">
          <span className="field-label">Aspect ratio</span>
          <div className="seg" role="radiogroup">
            {RATIOS.map((r) => (
              <button key={r} role="radio" aria-checked={input.aspect === r} className={`chip${input.aspect === r ? " on" : ""}`} data-testid={`ai-aspect-${r}`} onClick={() => set("aspect", r)}>
                {r}
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          <span className="field-label">Length (seconds)</span>
          <input data-testid="ai-duration" type="number" min={range.min} max={range.max} value={input.duration_seconds ?? ""} onChange={(e) => set("duration_seconds", e.target.value === "" ? (undefined as never) : Number(e.target.value))} />
          {problem("duration_seconds") && <span className="warning small">{problem("duration_seconds")}</span>}
        </label>
        <label className="field">
          <span className="field-label">Mood</span>
          <input value={input.mood ?? spec.mood} maxLength={60} onChange={(e) => set("mood", e.target.value)} />
        </label>
      </div>
      <button className="btn ghost small" data-testid="ai-advanced" aria-expanded={advanced} onClick={() => setAdvanced((a) => !a)}>
        {advanced ? "Hide" : "Show"} more settings
      </button>
      {/* Kept mounted so values survive collapsing. */}
      <div className="ai-advanced" hidden={!advanced} data-testid="ai-advanced-section">
        <div className="ai-row">
          <label className="field">
            <span className="field-label">Audience</span>
            <input maxLength={200} value={input.audience ?? ""} onChange={(e) => set("audience", e.target.value)} placeholder="Who is it for?" />
          </label>
          <label className="field">
            <span className="field-label">Goal and call to action</span>
            <input maxLength={300} value={input.goal ?? ""} onChange={(e) => set("goal", e.target.value)} placeholder="Try it free. Link in bio." />
          </label>
        </div>
        <div className="ai-row">
          <label className="field">
            <span className="field-label">On camera</span>
            <select value={input.camera_mode ?? spec.camera_mode} onChange={(e) => set("camera_mode", e.target.value as never)}>
              <option value="on-camera">On camera</option>
              <option value="faceless">Faceless</option>
              <option value="mixed">Mixed</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Pacing</span>
            <select value={input.pacing ?? spec.pacing} onChange={(e) => set("pacing", e.target.value as never)}>
              <option value="slow">Slow</option>
              <option value="medium">Medium</option>
              <option value="fast">Fast</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Script</span>
            <select value={input.script_priority ?? "guide"} onChange={(e) => set("script_priority", e.target.value as never)}>
              <option value="verbatim">Use my script verbatim</option>
              <option value="guide">Use my script as a guide</option>
              <option value="write">Write the script for me</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Language</span>
            <input maxLength={40} value={input.language ?? "English"} onChange={(e) => set("language", e.target.value)} />
          </label>
        </div>
        <div className="ai-row">
          <label className="field">
            <span className="field-label">Compute and API budget</span>
            <select value={input.budget ?? "local"} onChange={(e) => set("budget", e.target.value as never)}>
              <option value="local">Local only</option>
              <option value="agent">My connected agent</option>
              <option value="api">API connection with a spending limit</option>
            </select>
            {input.budget === "api" && (
              <>
                <input type="number" step="0.01" min={0.01} max={10000} placeholder="Limit in USD" value={input.spending_limit_usd ?? ""} onChange={(e) => set("spending_limit_usd", e.target.value === "" ? undefined : Number(e.target.value))} />
                {problem("spending_limit_usd") && <span className="warning small">{problem("spending_limit_usd")}</span>}
              </>
            )}
          </label>
          <label className="field check">
            <input type="checkbox" checked={Boolean(input.research)} disabled={(input.budget ?? "local") === "local"} onChange={(e) => set("research", e.target.checked)} />
            <span>Online research{(input.budget ?? "local") === "local" ? " (needs a connected agent)" : ""}</span>
          </label>
        </div>
      </div>
      {problem("topic") && <p className="muted small" data-testid="ai-needs-topic">{problem("topic")}</p>}
      {error && (
        <p className="warning" data-testid="ai-error">
          {error}
        </p>
      )}
      {running && (
        <ol className="ai-progress" data-testid="ai-progress">
          {["import_media", "analyze_media", "analyze_reference", "plan", "build", "validate", "review"].map((s) => (
            <li key={s} className={lastByStep.has(s) ? "on" : ""}>
              <strong>{s.replace(/_/g, " ")}</strong> <span className="muted small">{lastByStep.get(s) ?? "waiting"}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="ai-row" data-testid="ai-maker-row">
        <label className="field">
          <span className="field-label">Who makes it</span>
          <select data-testid="ai-maker" value={maker} onChange={(e) => setMaker(e.target.value as "director" | AgentId)}>
            <option value="director">Built-in director: Native Editor Mode, offline, no AI model</option>
            {coding.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}: Pro production{a.available ? "" : " (not set up)"}
              </option>
            ))}
          </select>
          <span className="muted small" data-testid="ai-maker-note">
            {isPro
              ? `${makerInfo?.name ?? "The agent"} writes original scenes (HTML, Canvas, WebGL, SVG, your footage), LayerStage renders them in its sandbox and imports an editable timeline. You review and edit afterwards.`
              : "Plans and builds the video from LayerStage layers on this computer. Without footage it is typography on colour."}
          </span>
          {proReason && (
            <span className="warning small" data-testid="ai-maker-unavailable">
              {proReason} <button className="link" onClick={() => openSettings("connections")}>Connections</button>
            </span>
          )}
        </label>
        {isPro && (
          <label className="field">
            <span className="field-label">Reference link (optional)</span>
            <input data-testid="ai-reference-url" maxLength={1000} value={referenceUrl} placeholder="https://… (analysed only if it can really be opened)" onChange={(e) => setReferenceUrl(e.target.value)} />
          </label>
        )}
      </div>
      {maker === "codex" && <ModelControls scope="create" />}
      <p className="muted small" data-testid="ai-destination">
        {size.width}×{size.height} ({input.aspect ?? spec.aspect}) · 30 fps · {input.duration_seconds ?? spec.duration.default} s · {spec.name} → a new project “{(input.topic ?? "").trim() || spec.name}”, composition “video”
      </p>
      <div className="row-actions">
        <button className="btn" data-testid="ai-start" disabled={!canStart} onClick={() => void start()}>
          <Sparkles size={14} /> {running ? (isPro ? "Starting…" : "Directing…") : isPro ? "Generate with Pro production" : "Create"}
        </button>
        <button className="btn ghost" disabled={running} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
