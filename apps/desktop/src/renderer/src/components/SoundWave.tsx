import { useEffect, useRef, useState } from "react";
import { decodeAudio, decodeAudioSource, measureWaveform } from "../media.ts";
import type { Project } from "@layerstage/core";

type Source = { project: Project; assetId: string } | { url?: string; assetId: string };

export function SoundWave({ source, label, onSeek }: { source: Source; label: string; onSeek(position: number): void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [peaks, setPeaks] = useState<Float32Array>();
  const { assetId } = source;
  const project = "project" in source ? source.project : undefined;
  const url = "url" in source ? source.url : undefined;
  const hash = project?.assets[assetId]?.sha256;
  useEffect(() => {
    let live = true;
    setPeaks(undefined);
    const target = ref.current;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const job = url ? decodeAudioSource("library-sound:" + assetId, url) : project ? decodeAudio(project, assetId) : undefined;
      void job?.then((buffer) => {
        if (live && buffer) setPeaks(measureWaveform(buffer, 80 / buffer.duration).peaks);
      });
    });
    if (target) observer.observe(target);
    return () => { observer.disconnect(); live = false; };
    // The hash captures the media bytes while unrelated project revisions leave the waveform intact.
  }, [assetId, hash, url]);

  return <button type="button" ref={ref} className="sound-wave" data-testid={"library-wave-" + assetId} data-ready={peaks ? "1" : "0"}
    aria-label={"Audition " + label} onClick={(e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      onSeek(e.detail ? Math.min(.99, Math.max(0, (e.clientX - rect.left) / rect.width)) : 0);
    }}>
    {peaks ? <svg viewBox="0 0 160 25" preserveAspectRatio="none" aria-hidden="true">
      {Array.from(peaks, (peak, index) => {
        const x = (index + .5) * 160 / peaks.length;
        const height = Math.max(1, peak * 11);
        return <line key={index} x1={x} x2={x} y1={12.5 - height} y2={12.5 + height}/>;
      })}
    </svg> : <span>Waveform</span>}
  </button>;
}
