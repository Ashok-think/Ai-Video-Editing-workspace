/**
 * App settings, kept on this computer (localStorage of the app window):
 * look and feel, and how exports disclose AI involvement.
 */
import { create } from "zustand";

export type Theme = "dark" | "midnight" | "slate" | "light" | "system";
export type Accent = "violet" | "blue" | "teal" | "green" | "orange" | "pink" | "red";
/** Visible label on exports: never, only when an AI agent was involved, or always. File metadata is always written. */
export type LabelMode = "never" | "ai" | "always";
export type SettingsTab = "guide" | "connections" | "setup" | "api" | "mcp" | "skills" | "appearance" | "shortcuts" | "ai" | "about";

export const THEMES: { id: Theme; label: string; swatch: [string, string, string] }[] = [
  { id: "dark", label: "Graphite", swatch: ["#0e0f11", "#17181c", "#e8e9ed"] },
  { id: "midnight", label: "Midnight", swatch: ["#050608", "#0c0d10", "#e8e9ed"] },
  { id: "slate", label: "Slate", swatch: ["#1b2028", "#232a35", "#edf1f6"] },
  { id: "light", label: "Light", swatch: ["#eef0f3", "#ffffff", "#16181d"] },
  { id: "system", label: "Match Windows / macOS", swatch: ["#0e0f11", "#ffffff", "#8d919c"] },
];

export const ACCENTS: { id: Accent; label: string; color: string }[] = [
  { id: "violet", label: "Violet", color: "#8b7bff" },
  { id: "blue", label: "Blue", color: "#4f8dff" },
  { id: "teal", label: "Teal", color: "#22c3b0" },
  { id: "green", label: "Green", color: "#46c165" },
  { id: "orange", label: "Orange", color: "#ff8a3d" },
  { id: "pink", label: "Pink", color: "#ff5fa2" },
  { id: "red", label: "Red", color: "#f0524f" },
];

interface Saved {
  theme: Theme;
  accent: Accent;
  label: LabelMode;
}

interface SettingsState extends Saved {
  open: SettingsTab | undefined;
  setTheme(theme: Theme): void;
  setAccent(accent: Accent): void;
  setLabel(label: LabelMode): void;
  openSettings(tab?: SettingsTab): void;
  closeSettings(): void;
}

const KEY = "layerstage.settings.v1";
const DEFAULTS: Saved = { theme: "dark", accent: "violet", label: "ai" };

function load(): Saved {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const parsed = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
    return {
      theme: THEMES.some((t) => t.id === parsed.theme) ? parsed.theme! : DEFAULTS.theme,
      accent: ACCENTS.some((a) => a.id === parsed.accent) ? parsed.accent! : DEFAULTS.accent,
      label: (["never", "ai", "always"] as const).includes(parsed.label as LabelMode) ? parsed.label! : DEFAULTS.label,
    };
  } catch {
    return DEFAULTS;
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ theme: s.theme, accent: s.accent, label: s.label }));
  } catch {
    // Storage unavailable: settings last for this session.
  }
}

/** Applies the theme and accent to the page. "system" follows the OS light or dark setting. */
export function applyAppearance(theme: Theme, accent: Accent) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
  if (resolved === "dark") delete root.dataset.theme;
  else root.dataset.theme = resolved;
  if (accent === "violet") delete root.dataset.accent;
  else root.dataset.accent = accent;
}

export const useSettings = create<SettingsState>((set, get) => {
  const update = (patch: Partial<Saved>) => {
    set(patch);
    const s = get();
    save(s);
    applyAppearance(s.theme, s.accent);
  };
  return {
    ...load(),
    open: undefined,
    setTheme: (theme) => update({ theme }),
    setAccent: (accent) => update({ accent }),
    setLabel: (label) => update({ label }),
    openSettings: (tab = "appearance") => set({ open: tab }),
    closeSettings: () => set({ open: undefined }),
  };
});

if (typeof window !== "undefined" && typeof matchMedia !== "undefined") {
  const s = useSettings.getState();
  applyAppearance(s.theme, s.accent);
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    const now = useSettings.getState();
    if (now.theme === "system") applyAppearance(now.theme, now.accent);
  });
}
