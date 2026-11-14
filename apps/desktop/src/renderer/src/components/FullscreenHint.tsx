import { useEffect, useState } from "react";
import { Minimize2 } from "lucide-react";
import { exitFullscreen, useFullscreen } from "../fullscreen.ts";

/**
 * While in full screen: a short "Press Esc to exit" message, and an exit
 * button that stays in the corner (it fades until the pointer moves).
 */
export function FullscreenHint() {
  const mode = useFullscreen();
  const [showText, setShowText] = useState(false);
  const [awake, setAwake] = useState(true);

  useEffect(() => {
    if (!mode) return;
    setShowText(true);
    const t = setTimeout(() => setShowText(false), 3500);
    return () => clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    if (!mode) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setAwake(true);
      clearTimeout(timer);
      timer = setTimeout(() => setAwake(false), 2500);
    };
    wake();
    window.addEventListener("pointermove", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
    };
  }, [mode]);

  if (!mode) return null;
  // The preview's own full-screen element shows its exit button inside it (see Viewer); this one covers the app.
  return (
    <>
      {showText && (
        <div className="fs-toast" role="status" data-testid="fullscreen-hint">
          Full screen · press <kbd>Esc</kbd> to exit
        </div>
      )}
      {mode === "app" && (
        <button className={`fs-exit${awake ? "" : " sleepy"}`} data-testid="exit-fullscreen" onClick={() => void exitFullscreen()} title="Exit full screen (Esc)">
          <Minimize2 size={15} /> Exit full screen
        </button>
      )}
    </>
  );
}
