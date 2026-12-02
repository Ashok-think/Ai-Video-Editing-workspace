/**
 * Settings → Better results: the programs LayerStage can use when they are on
 * this computer. Each is checked (green when found, red when missing) and is
 * installed only when the person presses its Install button.
 */

export type SetupItemId = "ffmpeg" | "python" | "whisper" | "speech" | "earshot";

export interface SetupItemInfo {
  id: SetupItemId;
  name: string;
  /** What it does for the person, in one or two sentences. */
  purpose: string;
  /** Needed for a main feature (video export), not only for better results. */
  required: boolean;
  /** About how much it downloads. */
  size: string;
  /** Where it comes from and its licence. */
  source: string;
  /** A page to get it by hand. */
  url: string;
  /** Another item it needs first. */
  needs?: SetupItemId;
}

export interface SetupItem extends SetupItemInfo {
  installed: boolean;
  /** What was found, or why it is missing, in plain words. */
  detail: string;
  /** LayerStage can install it here when the person presses Install. */
  installable: boolean;
  /** Why it cannot be installed with one press yet ("Install Python first"). */
  blocked?: string;
}

export interface SetupProgress {
  id: SetupItemId;
  /** The installer's latest line. */
  line?: string;
  /** 0 to 100, when the installer reports it. */
  percent?: number;
}

export type SetupInstallResult = { ok: true; item: SetupItem } | { ok: false; error: string; item?: SetupItem };

export const SETUP_ITEMS: readonly SetupItemInfo[] = [
  {
    id: "ffmpeg",
    name: "FFmpeg",
    purpose: "Exports your videos as MP4 and WebM and reads the sound in your media. Needed to export video.",
    required: true,
    size: "110 MB download",
    source: "FFmpeg essentials build by gyan.dev, installed with winget (GPL-3.0). It stays a separate program on your computer; LayerStage does not ship it.",
    url: "https://www.gyan.dev/ffmpeg/builds/",
  },
  {
    id: "python",
    name: "Python",
    purpose: "Runs the speech and sound tools below. Editing and export do not need it.",
    required: false,
    size: "26 MB download (Python 3.12)",
    source: "Python 3.12 from the Python Software Foundation, installed with winget for your user only (PSF licence). Any Python 3.10 to 3.13 you already have works too.",
    url: "https://www.python.org/downloads/windows/",
  },
  {
    id: "whisper",
    name: "Whisper (English)",
    purpose: "Hears the words in a voice-over, so captions and cuts land on the spoken words. Runs on this computer. English only.",
    required: false,
    size: "87 MB download",
    source: "whisper.cpp b5454 and the tiny.en model (MIT), checked against fixed SHA-256 hashes.",
    url: "https://github.com/ggml-org/whisper.cpp",
  },
  {
    id: "speech",
    name: "Better speech-to-text (many languages)",
    purpose: "faster-whisper: more exact word timing than Whisper (English), and captions in about 100 languages. Runs on this computer.",
    required: false,
    size: "About 350 MB, plus a 145 MB speech model the first time it runs",
    source: "faster-whisper and soundfile from PyPI (MIT and BSD), in LayerStage's own Python folder.",
    url: "https://github.com/SYSTRAN/faster-whisper",
    needs: "python",
  },
  {
    id: "earshot",
    name: "Earshot sound design",
    purpose: "Makes clean sound effects from a description (a soft click, a deep hit) on this computer, so agents do not fall back on stock whooshes.",
    required: false,
    size: "About 350 MB",
    source: "Earshot by Leonxlnx from GitHub, a fixed version (MIT). Every sound it makes is yours to use.",
    url: "https://github.com/Leonxlnx/earshot",
    needs: "python",
  },
];

export const SETUP_IDS: readonly SetupItemId[] = SETUP_ITEMS.map((i) => i.id);

export function isSetupId(id: unknown): id is SetupItemId {
  return typeof id === "string" && (SETUP_IDS as readonly string[]).includes(id);
}
