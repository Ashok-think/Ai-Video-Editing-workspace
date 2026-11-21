import { useEffect, useMemo, useState } from "react";
import { audioClips, secondsToTicks, ticksToSeconds, type Composition, type Project } from "@layerstage/core";
import { detectBeats, type BeatAnalysis } from "@layerstage/edits";
import { decodeAudio } from "./media.ts";

export function useMusicBeats(project: Project, comp: Composition, selected: string | undefined, enabled: boolean) {
  const song = comp.nodes.find((node) => node.type === "audio" && node.role === "music" && node.node_id === selected)
    ?? comp.nodes.find((node) => node.type === "audio" && node.role === "music" && !node.hidden && node.volume > 0);
  const assetId = song?.type === "audio" ? song.asset_id : undefined;
  const key = assetId ? project.assets[assetId]?.sha256 : undefined;
  const [result, setResult] = useState<{ key: string; analysis: BeatAnalysis }>();
  useEffect(() => {
    if (!enabled || !assetId || !key) return;
    let live = true;
    void decodeAudio(project, assetId).then((audio) => {
      if (!live || !audio) return;
      // Beat analysis needs transients, not full-rate multichannel PCM.
      const step = Math.max(1, Math.floor(audio.sampleRate / 12000));
      const length = Math.floor(Math.min(audio.length, audio.sampleRate * 600) / step);
      const mono = new Float32Array(length);
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const samples = audio.getChannelData(channel);
        for (let index = 0; index < length; index++) mono[index] = mono[index]! + samples[index * step]! / audio.numberOfChannels;
      }
      setResult({ key, analysis: detectBeats(mono, audio.sampleRate / step) });
    });
    return () => { live = false; };
  }, [assetId, enabled, key]);

  return useMemo(() => {
    if (!enabled || !song || !result || result.key !== key) return [];
    const clip = audioClips(project, comp.composition_id).find((entry) => entry.node_id === song.node_id);
    if (!clip) return [];
    const source = ticksToSeconds(clip.source_start);
    const duration = ticksToSeconds(clip.duration);
    return result.analysis.beats.flatMap((beat, index) => {
      const strength = result.analysis.strength[index] ?? 0;
      if (strength < .04 || beat < source || beat >= source + duration) return [];
      return [{ tick: clip.start + secondsToTicks(beat - source), strong: strength >= .28 }];
    });
  }, [comp.composition_id, enabled, key, project, result, song]);
}
