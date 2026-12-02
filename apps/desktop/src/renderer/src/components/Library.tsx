import { ASSET_SCHEME, type SavedSound } from "../../../shared/api.ts";
/**
 * CapCut-style library pages for videos: a list of categories on the left and
 * the items on the right. Effects, filters and text styles apply to the
 * selected layers; with nothing selected, a filter grades the whole video.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Film, Image as ImageIcon, Music, Play, Plus, Sparkles, Square, Upload, Wand2 } from "lucide-react";
import { TICKS_PER_SECOND, findComposition, isVisualNode, ticksPerFrame, type Adjust, type AudioRole, type Node, type Project } from "@layerstage/core";
import { DEFAULT_SECONDS, LOOKS, addAudio, applyLook, applyStyleToText, detectBeats, lookAdjust, planAutoCut, setMotion, type Look } from "@layerstage/edits";
import { adjustFilter } from "@layerstage/render";
import { OFFERED_SFX, SFX_LIBRARY, soundAssetId, type LibrarySound } from "@layerstage/sfx";
import { WEB_IMPORT_ACCEPT } from "../backend.ts";
import { SoundWave } from "./SoundWave.tsx";
import { librarySoundUrl } from "../font-library.ts";
import { decodeAudio } from "../media.ts";
import { useComposition, useEditor } from "../store.ts";
import { PresetTile, SLOT_LABEL, SLOT_PRESETS, type Slot } from "./EditTabs.tsx";
import { StyleGridPublic } from "./CreatorPanels.tsx";

/** A page with categories on the left (as in CapCut) and their content on the right. */
export function LibraryPage<T extends string>({ title, items, value, onChange, children, testId }: { title: string; items: { id: T; label: string }[]; value: T; onChange(id: T): void; children: ReactNode; testId?: string }) {
  return (
    <div className="lib-page" data-testid={testId}>
      <nav className="lib-nav" aria-label={title}>
        {items.map((i) => (
          <button key={i.id} className={value === i.id ? "on" : ""} data-testid={`lib-${i.id}`} onClick={() => onChange(i.id)}>
            {i.label}
          </button>
        ))}
      </nav>
      <div className="lib-content">{children}</div>
    </div>
  );
}

/** The layers the library acts on: the selection in the open composition. */
function useSelection(): { project?: Project; nodes: Node[] } {
  const project = useEditor((s) => s.project);
  const comp = useComposition();
  const ids = useEditor((s) => s.selectedNodeIds);
  return { ...(project ? { project } : {}), nodes: (comp?.nodes ?? []).filter((n) => ids.includes(n.node_id)) };
}

function Target({ nodes, empty }: { nodes: Node[]; empty: string }) {
  return <p className={`lib-target${nodes.length ? "" : " none"}`} data-testid="lib-target">{nodes.length ? `Applies to ${nodes.length === 1 ? `“${nodes[0]!.name}”` : `${nodes.length} selected layers`}` : empty}</p>;
}

// ------------------------------------------------------------------ effects

export function EffectsLibrary() {
  const comp = useComposition();
  const edit = useEditor((s) => s.edit);
  const setNotice = useEditor((s) => s.setNotice);
  const { project, nodes } = useSelection();
  const [slot, setSlot] = useState<Slot | "text">("in");
  if (!project || !comp) return null;
  const visual = nodes.filter((n): n is Exclude<Node, { type: "audio" }> => isVisualNode(n) && !n.locked);
  const texts = visual.filter((n) => n.type === "text");
  const apply = (preset: string | null, label: string) => {
    if (comp.kind !== "video") return setNotice({ kind: "info", text: "Animations play in videos. Use Animate in the inspector to make a video of this poster." });
    if (!visual.length) return setNotice({ kind: "info", text: "Select one or more layers on the timeline or the canvas first." });
    const s = slot as Slot;
    const ops = visual.flatMap((n) => setMotion(comp, n, { [s]: preset ? { preset, seconds: n.motion?.[s]?.seconds ?? DEFAULT_SECONDS[s] } : null }));
    void edit(`${SLOT_LABEL[s]} ${label} (${visual.length === 1 ? visual[0]!.name : `${visual.length} layers`})`, ops);
  };
  return (
    <LibraryPage<Slot | "text"> title="Effects" testId="effects-library" value={slot} onChange={setSlot} items={[{ id: "in", label: "In" }, { id: "out", label: "Out" }, { id: "loop", label: "Loop" }, { id: "text", label: "Text looks" }]}>
      <Target nodes={visual} empty="Select layers first; then click an effect." />
      {slot === "text" ? (
        texts.length ? (
          <StyleGridPublic project={project} testId="lib-text-style" onPick={(id) => void edit(`Style ${id}`, texts.flatMap((t) => applyStyleToText(project, t as never, id)))} />
        ) : (
          <p className="empty">Select text layers to give them a look.</p>
        )
      ) : (
        <div className="motion-grid">
          <PresetTile slot={slot} preset={{ id: "none", label: "None" }} on={false} text={false} onPick={() => apply(null, "none")} />
          {SLOT_PRESETS[slot]
            .filter((p) => !p.textOnly || (texts.length > 0 && texts.length === visual.length))
            .map((p) => (
              <PresetTile key={p.id} slot={slot} preset={p} on={visual.length > 0 && visual.every((n) => n.motion?.[slot]?.preset === p.id)} text={texts.length > 0} onPick={() => apply(p.id, p.label)} />
            ))}
        </div>
      )}
    </LibraryPage>
  );
}

// ------------------------------------------------------------------ filters

/** A small sample picture with the look applied, as CSS (the same values the renderer uses). */
export function LookSwatch({ look }: { look?: Look }) {
  const a = look ? lookAdjust(look) : undefined;
  const t = a?.temperature ?? 0;
  return (
    <span className="look-swatch" style={a ? { filter: adjustFilter(a) || undefined } : undefined}>
      <span className="look-sky" />
      <span className="look-sun" />
      <span className="look-ground" />
      {t !== 0 && <span className="look-cast" style={{ background: t > 0 ? "#ff8a1e" : "#1e78ff", opacity: (Math.abs(t) / 100) * 0.7 }} />}
      {(a?.vignette ?? 0) > 0 && <span className="look-vignette" style={{ opacity: (a!.vignette! / 100) * 0.9 }} />}
    </span>
  );
}

export function FiltersLibrary() {
  const comp = useComposition();
  const edit = useEditor((s) => s.edit);
  const setNotice = useEditor((s) => s.setNotice);
  const { project, nodes } = useSelection();
  const [strength, setStrength] = useState(100);
  if (!project || !comp) return null;
  const pictures = nodes.filter((n) => n.type === "image" || n.type === "video");
  const current = pictures.length ? (pictures[0] as { adjust?: Adjust }).adjust?.look : comp.grade?.look;
  const apply = (id: string | undefined, label: string) => {
    try {
      const ops = applyLook(project, { composition_id: comp.composition_id, ...(pictures.length ? { node_ids: pictures.map((p) => p.node_id) } : {}) }, id, strength);
      void edit(`Filter ${label} (${pictures.length ? (pictures.length === 1 ? pictures[0]!.name : `${pictures.length} clips`) : "whole video"})`, ops);
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  };
  return (
    <div className="panel-body" data-testid="filters-library">
      <p className={`lib-target${pictures.length ? "" : " none"}`} data-testid="lib-target">
        {pictures.length ? `Applies to ${pictures.length === 1 ? `“${pictures[0]!.name}”` : `${pictures.length} clips`}` : `Applies to the whole ${comp.kind === "video" ? "video" : "image"}, like an adjustment layer. Select a clip to filter only that.`}
      </p>
      <div className="look-grid">
        <button className={`look-tile${!current ? " on" : ""}`} data-testid="look-none" onClick={() => apply(undefined, "none")}>
          <LookSwatch />
          <span>None</span>
        </button>
        {LOOKS.map((l) => (
          <button key={l.id} className={`look-tile${current === l.id ? " on" : ""}`} data-testid={`look-${l.id}`} title={l.description} onClick={() => apply(l.id, l.label)}>
            <LookSwatch look={l} />
            <span>{l.label}</span>
          </button>
        ))}
      </div>
      <div className="field motion-duration">
        <span className="field-label">Strength</span>
        <input type="range" min={10} max={100} step={5} value={strength} data-testid="look-strength" onChange={(e) => setStrength(Number(e.target.value))} />
        <span className="muted small">{strength}%</span>
      </div>
      <p className="panel-foot">Filters are colour settings, not baked pixels: fine-tune them in the inspector's Adjust tab, or in Adjust here for the whole video.</p>
    </div>
  );
}

// ------------------------------------------------------------------ adjust

const ADJUST_ROWS: { key: Exclude<keyof Adjust, "look">; label: string; min: number }[] = [
  { key: "brightness", label: "Brightness", min: -100 },
  { key: "exposure", label: "Exposure", min: -100 },
  { key: "contrast", label: "Contrast", min: -100 },
  { key: "saturation", label: "Saturation", min: -100 },
  { key: "temperature", label: "Temperature", min: -100 },
  { key: "tint", label: "Tint", min: -100 },
  { key: "fade", label: "Fade", min: 0 },
  { key: "vignette", label: "Vignette", min: 0 },
];

/** CapCut's Adjust sliders. Values commit when the slider is released. */
export function AdjustSliders({ value, onCommit, testId = "adjust" }: { value: Adjust | undefined; onCommit(next: Adjust): void; testId?: string }) {
  const [draft, setDraft] = useState<Adjust>(value ?? {});
  useEffect(() => setDraft(value ?? {}), [value]);
  const commit = (next: Adjust) => {
    const clean: Adjust = {};
    for (const [k, v] of Object.entries(next) as [keyof Adjust, number | string][]) if (v !== undefined && v !== 0 && k !== "look") (clean as Record<string, unknown>)[k] = v;
    // A hand-tuned look is no longer the named preset.
    onCommit(clean);
  };
  return (
    <div className="adjust-sliders" data-testid={testId}>
      {ADJUST_ROWS.map((r) => {
        const v = (draft[r.key] as number | undefined) ?? 0;
        return (
          <div key={r.key} className="adjust-row">
            <span className="field-label">{r.label}</span>
            <input
              type="range"
              min={r.min}
              max={100}
              value={v}
              data-testid={`${testId}-${r.key}`}
              onChange={(e) => setDraft({ ...draft, [r.key]: Number(e.target.value) })}
              onPointerUp={() => commit(draft)}
              onKeyUp={() => commit(draft)}
            />
            <button className="adjust-value" title="Reset" onClick={() => commit({ ...draft, [r.key]: 0 })}>
              {v}
            </button>
          </div>
        );
      })}
      <button className="btn small ghost" data-testid={`${testId}-reset`} onClick={() => commit({})}>
        Reset all
      </button>
    </div>
  );
}

export function AdjustLibrary() {
  const comp = useComposition();
  const edit = useEditor((s) => s.edit);
  if (!comp) return null;
  return (
    <div className="panel-body" data-testid="adjust-library">
      <p className="lib-target none">Adjusts the whole {comp.kind === "video" ? "video" : "image"}, on top of every layer (an adjustment layer). Select a clip and use the inspector's Adjust tab to change only that clip.</p>
      <AdjustSliders testId="grade" value={comp.grade} onCommit={(grade) => void edit("Adjust whole video", [{ op: "update_composition", composition_id: comp.composition_id, set: { grade } }])} />
    </div>
  );
}

// ------------------------------------------------------------------ sounds

const SOUND_PURPOSES = [
  ["all", "All sounds"], ["hit", "Impacts"], ["whoosh", "Whooshes"], ["build-up", "Risers"],
  ["ambient", "Ambience"], ["transition", "Transitions"], ["ui", "Interface"], ["music", "Music"], ["voice", "Voice"],
] as const;

export function SoundsLibrary() {
  const comp = useComposition();
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  const setNotice = useEditor((s) => s.setNotice);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string>();
  const [saved, setSaved] = useState<SavedSound[]>([]);
  const [search, setSearch] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => { try { const ids = JSON.parse(localStorage.getItem("layerstage.sound-favorites") ?? "[]"); return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []; } catch { return []; } });
  const matches = (id: string, label: string) => (id+" "+label).toLowerCase().includes(search.trim().toLowerCase()) && (!onlyFavorites || favorites.includes(id));
  const star = (id: string) => <button className="icon-button" aria-label={`Favorite ${id}`} aria-pressed={favorites.includes(id)} onClick={() => {
    const ids = favorites.includes(id) ? favorites.filter((old) => old !== id) : [...favorites,id];
    setFavorites(ids); localStorage.setItem("layerstage.sound-favorites", JSON.stringify(ids));
  }}>{favorites.includes(id) ? "?" : "?"}</button>;
  const [purpose, setPurpose] = useState<(typeof SOUND_PURPOSES)[number][0]>("all");
  useEffect(() => () => audio.current?.pause(), []);
  useEffect(() => {
    let live = true;
    void backend?.savedSounds?.().then((items) => { if (live) setSaved(items); }, () => undefined);
    return () => {live = false;};
  }, [backend]);
  if (!comp || !backend || !project) return null;
  const preview = (id: string, url: string | undefined, position?: number) => {
    if (!url) return;
    const previous = audio.current;
    if (previous && playing === id && position === undefined) { previous.pause(); setPlaying(undefined); return; }
    previous?.pause();
    const player = previous?.getAttribute("src") === url ? previous : new Audio(url);
    audio.current = player;
    const seek = () => {
      if (audio.current === player && Number.isFinite(player.duration)) player.currentTime = player.duration * (position ?? 0);
    };
    if (Number.isFinite(player.duration)) seek(); else player.onloadedmetadata = seek;
    setPlaying(id);
    const ended = () => { if (audio.current === player) setPlaying(undefined); };
    player.onended = ended;
    void player.play().catch(ended);
  };
  const add = async (id: string, label: string, role: AudioRole, library?: LibrarySound, reusable = false) => {
    if (comp.kind !== "video") return setNotice({ kind: "info", text: "Audio goes in video compositions." });
    try {
      const dir = useEditor.getState().dir;
      const added = library ? await backend.addLibrarySound(id) : undefined;
      const imported = reusable ? await backend.addSavedSound?.(id) : undefined;
      const state = useEditor.getState();
      if (state.dir !== dir || state.compositionId !== comp.composition_id) return;
      if (added) state.adopt(added.project);
      if (imported?.project) state.adopt(imported.project);
      if (imported && !imported.imported.length) throw new Error(imported.errors[0] ?? "Sound unavailable.");
      const updated = useEditor.getState();
      const c = findComposition(updated.project!, comp.composition_id);
      if (!c || c.kind !== "video") return;
      const tpf = ticksPerFrame(c.fps);
      const built = addAudio(updated.project!, c, added?.asset_id ?? imported?.imported[0] ?? id, Math.round(updated.tick / tpf) * tpf, role);
      const op = built.ops[0];
      if (op?.op === "add_node" && op.node.type === "audio") {
        if (role === "sfx") { op.node.fade_in = 0; op.node.fade_out = 0; }
        op.node.name = label;
      }
      if (await edit(`Add ${label}`, built.ops)) select(built.id);
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  };
  const library = OFFERED_SFX.filter((sound) => purpose === "all" || purpose === sound.category || (purpose === "whoosh" && /whoosh|swoosh/.test(sound.id)));
  const roles = new Map(project.compositions.flatMap((item) => item.nodes.flatMap((node) => node.type === "audio" ? [[node.asset_id, node.role] as const] : [])));
  const local = Object.entries(project.assets).flatMap(([id, asset]) => {
    if (asset.kind !== "audio" || SFX_LIBRARY.some((sound) => soundAssetId(sound) === id)) return [];
    const label = asset.path.split("/").at(-1) ?? id;
    const kind = /ambien/.test(id) ? "ambient" : roles.get(id) ?? (/voice|narrat/i.test(id) ? "voice" : /music|song|bed/i.test(id) ? "music" : "sfx");
    return purpose === "all" || purpose === kind ? [{ id, label, role: kind === "ambient" ? "sfx" as const : kind }] : [];
  });
  return (
    <div className="sound-list" data-testid="sounds-library">
      {backend.importSoundPack && <div className="row-actions">{(["folder","zip"] as const).map((kind) => <button key={kind} className="btn small" onClick={() => {
        void backend.importSoundPack!(kind).then((result) => {
          const store = useEditor.getState(); if (result.project) store.externalChange(result.project);
          void backend.savedSounds?.().then(setSaved, () => undefined);
          if (result.errors.length || result.imported.length) store.setNotice({kind:result.errors.length ? "error" : "info",text:result.errors.join(", ") || "Imported " + result.imported.length + " sounds"});
        }).catch((e: Error) => useEditor.getState().setNotice({kind:"error",text:e.message}));
      }}>Import {kind === "zip" ? "ZIP" : "folder"}</button>)}</div>}
      <label className="field"><span className="field-label">Purpose</span>
        <select value={purpose} onChange={(event) => setPurpose(event.target.value as typeof purpose)}>
          {SOUND_PURPOSES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="field">Search sounds<input type="search" value={search} onChange={(e) => setSearch(e.target.value)}/></label>
      <label><input type="checkbox" checked={onlyFavorites} onChange={(e) => setOnlyFavorites(e.target.checked)}/> Favorites only</label>
      {library.filter((s) => matches(s.id,s.label)).map((s) => (
        <div key={s.id} className="sound-row" data-testid={`sound-${s.id}`}>
          <button className="icon-button" aria-label={`Listen to ${s.label}`} onClick={() => preview(s.id, librarySoundUrl(s))}>
            {playing === s.id ? <Square size={12} /> : <Play size={13} />}
          </button>
          <span className="sound-name">
            <span>{s.label}</span>{star(s.id)}
            <span className="muted">{s.seconds.toFixed(1)} s</span>
            <SoundWave source={{ assetId:s.id, url:librarySoundUrl(s) }} label={s.label} onSeek={(position) => preview(s.id, librarySoundUrl(s), position)} />
          </span>
          <button className="btn small" data-testid={`sound-add-${s.id}`} title="Add at the playhead" onClick={() => void add(s.id, s.label, "sfx", s)}>
            <Plus size={12} /> Add
          </button>
        </div>
      ))}
      {local.filter((item) => matches(item.id,item.label)).map((item) => <div className="sound-row" key={item.id}>
        <button className="icon-button" aria-label={`Listen to ${item.label}`} onClick={() => preview(item.id, backend.assetUrl(project, item.id))}>
          {playing === item.id ? <Square size={12} /> : <Play size={13} />}
        </button>
        <span className="sound-name">{item.label}
          <SoundWave source={{ project, assetId:item.id }} label={item.label} onSeek={(position) => preview(item.id, backend.assetUrl(project, item.id), position)} />
        </span>{star(item.id)}
        <button className="btn small" onClick={() => void add(item.id, item.label, item.role)}><Plus size={12} /> Add</button>
      </div>)}
      {saved.filter((sound) => !Object.values(project.assets).some((asset) => asset.sha256 === sound.id) &&
        matches(sound.id, sound.name + " " + sound.purpose) && (purpose === "all" || purpose === sound.purpose)
      ).map((sound) => {
        const url = ASSET_SCHEME + "://saved-sound/" + sound.id;
        const role = sound.purpose === "music" || sound.purpose === "voice" ? sound.purpose : "sfx";
        return <div className="sound-row" key={sound.id} data-testid="saved-sound">
          <button className="icon-button" aria-label={"Listen to " + sound.name} onClick={() => preview(sound.id, url)}>
            {playing === sound.id ? <Square size={12}/> : <Play size={13}/>}
          </button>
          <span className="sound-name">{sound.name}<span className="muted">Saved pack ? {sound.purpose}</span>
            <SoundWave source={{assetId:sound.id, url}} label={sound.name} onSeek={(position) => preview(sound.id, url, position)}/>
          </span>{star(sound.id)}
          <button className="btn small" onClick={() => void add(sound.id, sound.name, role, undefined, true)}><Plus size={12}/> Add</button>
        </div>;
      })}
      {!local.length && !library.length && !saved.length && <p className="panel-foot">Import audio from the Media panel to use it here.</p>}
      {library.length > 0 && <p className="panel-foot">Bundled effects are CC0. Sounds are added at the playhead as separate clips.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ cinematic auto edit

export function CinematicPanel() {
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const comp = useComposition();
  const edit = useEditor((s) => s.edit);
  const setNotice = useEditor((s) => s.setNotice);
  const fileRef = useRef<HTMLInputElement>(null);
  const audio = useMemo(() => Object.entries(project?.assets ?? {}).filter(([, a]) => a.kind === "audio").sort((a, b) => (b[1].duration ?? 0) - (a[1].duration ?? 0)), [project?.assets]);
  const visuals = useMemo(() => Object.entries(project?.assets ?? {}).filter(([, a]) => a.kind === "video" || a.kind === "image"), [project?.assets]);
  const [music, setMusic] = useState<string>("");
  const [clips, setClips] = useState<string[] | undefined>();
  const [look, setLook] = useState("cinematic");
  const [pace, setPace] = useState<"fast" | "medium" | "calm">("fast");
  const [seconds, setSeconds] = useState(20);
  const [letterbox, setLetterbox] = useState(true);
  const [sfx, setSfx] = useState(true);
  const [busy, setBusy] = useState<string>();
  if (!project || !backend) return null;
  const musicId = music && project.assets[music] ? music : audio[0]?.[0] ?? "";
  const defaultClips = visuals.filter(([, a]) => a.kind === "video").length ? visuals.filter(([, a]) => a.kind === "video").map(([id]) => id) : visuals.map(([id]) => id);
  const chosen = (clips ?? defaultClips).filter((id) => project.assets[id]);
  const songSeconds = musicId ? (project.assets[musicId]!.duration ?? 0) / TICKS_PER_SECOND : 0;

  const importFiles = async (files?: File[]) => {
    const r = await backend.importAssets(files);
    if (r.project) useEditor.getState().externalChange(r.project);
    if (r.errors.length) setNotice({ kind: "error", text: r.errors.join("; ") });
  };

  const run = async () => {
    if (!musicId) return setNotice({ kind: "info", text: "Import a song first." });
    if (!chosen.length) return setNotice({ kind: "info", text: "Import some video clips or pictures first." });
    try {
      setBusy("Listening for the beat…");
      const buffer = await decodeAudio(project, musicId);
      if (!buffer) throw new Error("This browser cannot decode the song. Try an MP3, M4A or WAV file.");
      const mono = new Float32Array(buffer.length);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const d = buffer.getChannelData(c);
        for (let i = 0; i < d.length; i++) mono[i]! += d[i]! / buffer.numberOfChannels;
      }
      const beats = detectBeats(mono, buffer.sampleRate);
      const sounds: { whoosh?: string; impact?: string; riser?: string } = {};
      if (sfx) {
        setBusy("Adding sound effects…");
        for (const id of ["whoosh", "impact", "riser"] as const) {
          const added = await backend.addLibrarySound(id);
          useEditor.getState().adopt(added.project);
          sounds[id] = added.asset_id;
        }
      }
      setBusy("Cutting…");
      const latest = useEditor.getState().project!;
      const stage = comp?.kind === "video" ? comp.stage : { width: 1080, height: 1920 };
      const plan = planAutoCut(latest, {
        music_asset_id: musicId,
        music_duration: songSeconds,
        beats,
        clips: chosen.map((id) => ({ asset_id: id, kind: latest.assets[id]!.kind as "video" | "image", ...(latest.assets[id]!.duration ? { duration: latest.assets[id]!.duration! / TICKS_PER_SECOND } : {}) })),
        seconds: Math.min(seconds, songSeconds || seconds),
        look,
        letterbox,
        sfx: sounds,
        pace,
        stage: { width: stage.width, height: stage.height },
      });
      if (await edit(`Cinematic edit (${Math.round(beats.bpm)} BPM, ${plan.shots} shots)`, plan.ops)) {
        useEditor.getState().selectComposition(plan.composition_id);
        setNotice({ kind: "info", text: `Cut ${plan.shots} shots to the beat (${Math.round(beats.bpm)} BPM). Every shot, sound and bar is its own layer on the timeline.` });
      }
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="panel-body cinematic" data-testid="cinematic-panel">
      <p className="lib-target none">
        <Wand2 size={13} /> Cuts your clips on the beat of a song, adds push-ins, a film grade, letterbox bars, fades and sound effects. Everything stays editable.
      </p>
      <label className="field">
        <span className="field-label">Song</span>
        <div className="row-actions">
          <select data-testid="cine-music" value={musicId} onChange={(e) => setMusic(e.target.value)}>
            {audio.length === 0 && <option value="">No audio yet</option>}
            {audio.map(([id, a]) => (
              <option key={id} value={id}>
                {id} · {((a.duration ?? 0) / TICKS_PER_SECOND).toFixed(0)}s
              </option>
            ))}
          </select>
          <button className="btn small" onClick={() => (backend.kind === "web" ? fileRef.current?.click() : void importFiles())}>
            <Upload size={12} /> Import
          </button>
          <input ref={fileRef} type="file" multiple hidden accept={WEB_IMPORT_ACCEPT} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void importFiles(f); }} />
        </div>
      </label>
      <div className="field">
        <span className="field-label">Clips ({chosen.length})</span>
        <div className="cine-clips">
          {visuals.map(([id, a]) => (
            <label key={id} className="check-row">
              <input type="checkbox" data-testid={`cine-clip-${id}`} checked={chosen.includes(id)} onChange={(e) => setClips(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))} />
              {a.kind === "video" ? <Film size={12} /> : <ImageIcon size={12} />} {id}
            </label>
          ))}
          {visuals.length === 0 && <span className="muted small">Import video clips or pictures.</span>}
        </div>
      </div>
      <div className="field motion-duration">
        <span className="field-label">Length</span>
        <input type="range" min={5} max={Math.max(5, Math.min(120, Math.floor(songSeconds) || 60))} value={Math.min(seconds, Math.max(5, Math.floor(songSeconds) || 60))} onChange={(e) => setSeconds(Number(e.target.value))} />
        <span className="muted small">{Math.min(seconds, Math.floor(songSeconds) || seconds)}s</span>
      </div>
      <div className="field">
        <span className="field-label">Cuts</span>
        <div className="segmented small">
          {(["fast", "medium", "calm"] as const).map((p) => (
            <button key={p} className={pace === p ? "on" : ""} onClick={() => setPace(p)}>
              {{ fast: "Every 2 beats", medium: "Every 4", calm: "Every 8" }[p]}
            </button>
          ))}
        </div>
      </div>
      <span className="field-label">Look</span>
      <div className="look-grid small">
        {[{ id: "none", label: "None" } as const, ...LOOKS.slice(0, 7)].map((l) => (
          <button key={l.id} className={`look-tile${look === l.id ? " on" : ""}`} onClick={() => setLook(l.id)}>
            <LookSwatch {...("adjust" in l ? { look: l } : {})} />
            <span>{l.label}</span>
          </button>
        ))}
      </div>
      <label className="check-row">
        <input type="checkbox" checked={letterbox} onChange={(e) => setLetterbox(e.target.checked)} /> Letterbox bars (film look)
      </label>
      <label className="check-row">
        <input type="checkbox" checked={sfx} onChange={(e) => setSfx(e.target.checked)} /> Sound effects (whoosh, riser, impact)
      </label>
      <button className="btn primary" data-testid="cine-run" disabled={Boolean(busy)} onClick={() => void run()}>
        <Sparkles size={13} /> {busy ?? "Make cinematic edit"}
      </button>
      <p className="panel-foot">
        <Music size={11} /> Use music you have the rights to. Agents can do this too: ask “make a cinematic edit of my clips to this song”.
      </p>
    </div>
  );
}
