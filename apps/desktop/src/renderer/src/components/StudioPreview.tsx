import { useState } from "react";
import { ticksToSeconds } from "@layerstage/core";
import { useComposition, useEditor } from "../store.ts";
import { DraftScenePreview, usePro } from "./ProPanel.tsx";
import { Viewer } from "./Viewer.tsx";

const views = ["Main", "Storyboard", "Compare"] as const;

export function StudioPreview({ dir }: { dir: string }) {
  const key = "layerstage.studio.view." + dir;
  const [view, setView] = useState<(typeof views)[number]>(() => views.find((name) => name === localStorage.getItem(key)) ?? "Main");
  const project = useEditor((s) => s.project);
  const backend = useEditor((s) => s.backend);
  const comp = useComposition();
  const activity = usePro((s) => s.state);
  const shots = comp?.kind === "video" ? comp.nodes.flatMap((node) => node.type === "video" && !node.hidden && node.timing ? [{ node, timing: node.timing }] : []).sort((a, b) => a.timing.start - b.timing.start) : [];
  const choose = (next: typeof view) => {
    if (next !== "Main") useEditor.getState().setPlaying(false);
    setView(next);
    localStorage.setItem(key, next);
  };
  return <div className="studio-preview">
    <div className="studio-view-controls" role="group" aria-label="Studio view">
      {views.map((name) => <button key={name} type="button" className="chip" aria-pressed={view === name} onClick={() => choose(name)}>{name}</button>)}
      {comp && <span className="muted small">{comp.stage.width} × {comp.stage.height}</span>}
    </div>
    {view === "Main" ? <Viewer /> : <section className="studio-view-content" aria-label={view}>
      {view === "Storyboard" && <>
        {activity?.job?.status === "paused" && <button className="btn small" onClick={() => usePro.getState().show()}>Review direction and approve</button>}
        {activity?.draftScenes?.length && activity.job && <DraftScenePreview scenes={activity.draftScenes} fps={activity.job.target.fps} />}
        <div className="studio-shot-grid">{project && shots.map(({ node: shot, timing }) => {
          const url = backend?.assetUrl(project, shot.asset_id);
          return <button key={shot.node_id} className="studio-shot" type="button" onClick={() => { useEditor.getState().setTick(timing.start); choose("Main"); }}>
            {url && <video src={`${url}#t=${ticksToSeconds(shot.source_start ?? 0)}`} muted playsInline preload="metadata" aria-hidden="true" />}
            <strong>{shot.name}</strong><span className="muted small">{ticksToSeconds(timing.start).toFixed(1)} s · {ticksToSeconds(timing.duration).toFixed(1)} s shot</span>
          </button>;
        })}</div>
        {!shots.length && !activity?.draftScenes?.length && <p className="muted">Draft scenes and planned shots appear here as the production progresses.</p>}
      </>}
      {view === "Compare" && <>
        <div className="studio-shot-grid">{project && activity?.variants?.map((variant, index) => {
          const version = project.compositions.find((item) => item.composition_id === variant.composition_id);
          const clip = version?.nodes.find((node) => node.type === "video" && !node.hidden);
          const url = clip?.type === "video" ? backend?.assetUrl(project, clip.asset_id) : undefined;
          return <article key={variant.composition_id} className="studio-shot">
            {url && <video src={url} controls muted playsInline preload="metadata" aria-label={`Opening shot of variant ${index + 1}`} />}
            <button className="btn small ghost" onClick={() => { useEditor.getState().selectComposition(variant.composition_id); choose("Main"); }}>Open variant {index + 1}</button>
          </article>;
        })}</div>
        {!activity?.variants?.length && <p className="muted">Finished variants will appear here. Set variants in the Studio brief to produce alternate cuts.</p>}
      </>}
    </section>}
  </div>;
}
