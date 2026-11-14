/**
 * Keyboard shortcuts. The keys follow CapCut's desktop defaults where the
 * same action exists (Ctrl+B split, Q/W delete left/right, Ctrl+=/- zoom,
 * Shift+Z fit, ↑/↓ cut points, J/K/L), so people switching over keep their
 * habits. App.tsx handles them; this table is what Settings → Shortcuts shows.
 */
export interface Shortcut {
  keys: string[];
  action: string;
}

export interface ShortcutGroup {
  title: string;
  items: Shortcut[];
}

const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
/** "Ctrl" on Windows and Linux, "⌘" on macOS. */
export const MOD = isMac ? "⌘" : "Ctrl";

export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: "General",
    items: [
      { keys: [`${MOD}+N`], action: "New video" },
      { keys: [`${MOD}+Shift+N`], action: "New poster" },
      { keys: [`${MOD}+O`], action: "Open project folder" },
      { keys: [`${MOD}+Shift+H`], action: "Home" },
      { keys: [`${MOD}+E`], action: "Export" },
      { keys: [`${MOD}+,`], action: "Settings" },
      { keys: [`${MOD}+/`], action: "Keyboard shortcuts" },
      { keys: [`${MOD}+Z`], action: "Undo" },
      { keys: [`${MOD}+Shift+Z`, `${MOD}+Y`], action: "Redo" },
    ],
  },
  {
    title: "Playback",
    items: [
      { keys: ["Space"], action: "Play or pause" },
      { keys: ["L"], action: "Play; press again for 2× and 4×" },
      { keys: ["J"], action: "Play backwards; press again for 2× and 4×" },
      { keys: ["K"], action: "Pause" },
      { keys: ["←", "→"], action: "Previous or next frame" },
      { keys: ["Shift+←", "Shift+→"], action: "Back or forward 10 frames" },
      { keys: ["↑", "↓"], action: "Previous or next cut point" },
      { keys: ["Home", "End"], action: "First or last frame" },
    ],
  },
  {
    title: "Timeline",
    items: [
      { keys: [`${MOD}+B`, "S"], action: "Split at the playhead" },
      { keys: ["Q"], action: "Delete left of the playhead" },
      { keys: ["W"], action: "Delete right of the playhead" },
      { keys: ["A"], action: "Select tool" },
      { keys: ["B"], action: "Split tool (click a clip to cut it)" },
      { keys: ["V"], action: "Turn the selected clip on or off" },
      { keys: ["N"], action: "Snapping on or off" },
      { keys: [`${MOD}+=`, `${MOD}+-`], action: "Zoom the timeline in or out" },
      { keys: ["Shift+Z"], action: "Fit the timeline" },
    ],
  },
  {
    title: "Layers",
    items: [
      { keys: ["Shift+click", `${MOD}+click`], action: "Select several layers (click again to take one out)" },
      { keys: [`${MOD}+A`], action: "Select all layers" },
      { keys: [`${MOD}+C`, `${MOD}+X`, `${MOD}+V`], action: "Copy, cut or paste a layer" },
      { keys: [`${MOD}+D`], action: "Duplicate" },
      { keys: ["Delete", "Backspace"], action: "Delete" },
      { keys: ["Enter"], action: "Edit the selected text on the canvas" },
      { keys: ["Alt+arrows"], action: "Nudge by 1 px (Shift: 10 px). Plain arrows nudge in still images" },
      { keys: ["Esc"], action: "Deselect, or leave full screen" },
    ],
  },
  {
    title: "View",
    items: [
      { keys: ["F11"], action: "Full screen" },
      { keys: [`${MOD}+Shift+F`], action: "Full screen preview" },
      { keys: ["Esc"], action: "Leave full screen" },
    ],
  },
];
