/**
 * Full screen: the whole app (F11) or only the preview (Ctrl+Shift+F). Uses
 * the browser Fullscreen API, which Electron maps to a real full-screen
 * window, so Esc and the exit button behave the same in both builds.
 */
import { useEffect, useState } from "react";

export type FullscreenMode = "app" | "preview" | undefined;

const PREVIEW_SELECTOR = "[data-fullscreen-target='preview']";

export function fullscreenMode(): FullscreenMode {
  const el = document.fullscreenElement;
  if (!el) return undefined;
  return el.matches(PREVIEW_SELECTOR) ? "preview" : "app";
}

export async function exitFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
}

/** Toggles full screen for the app or the preview. Switching from one to the other goes straight there. */
export async function toggleFullscreen(mode: "app" | "preview") {
  const current = fullscreenMode();
  if (current === mode) return exitFullscreen();
  if (current) await exitFullscreen();
  const target = mode === "preview" ? document.querySelector<HTMLElement>(PREVIEW_SELECTOR) : document.documentElement;
  await target?.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
}

/** Current full-screen mode, updated when it changes (including when the system leaves full screen on Esc). */
export function useFullscreen(): FullscreenMode {
  const [mode, setMode] = useState<FullscreenMode>(() => (typeof document !== "undefined" ? fullscreenMode() : undefined));
  useEffect(() => {
    const on = () => setMode(fullscreenMode());
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return mode;
}
