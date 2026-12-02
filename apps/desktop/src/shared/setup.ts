/**
 * Settings → Setup Center: what LayerStage can use when it is on this
 * computer, in three groups. Essential: FFmpeg. AI connections: Codex,
 * Claude Code and ElevenLabs. Optional extras: Whisper, Python, faster-whisper,
 * Earshot and the person's own sound library. Each is checked (green when
 * found, red when missing). Programs install only when the person presses
 * Install; connections are made on the Settings page that owns them.
 */

export type SetupItemId = "ffmpeg" | "codex" | "claude" | "elevenlabs" | "whisper" | "python" | "speech" | "earshot" | "sounds";
export type SetupGroup = "essential" | "agents" | "extras";
/** install: LayerStage installs it on a press. connect: set up on another Settings page. choose: the person picks a folder. */
export type SetupAction = "install" | "connect" | "choose";

export interface SetupItemInfo {
  id: SetupItemId;
  group: SetupGroup;
  action: SetupAction;
  name: string;
  /** What it does for the person, in one or two sentences. */
  purpose: string;
  /** Needed for a main feature (video export), not only for better results. */
  required: boolean;
  /** About how much it downloads (install items). */
  size?: string;
  /** What account it needs and who may charge for it (connect items). */
  account?: string;
  /** Where it comes from and its licence. */
  source: string;
  /** A page to get it by hand, or its official setup page. */
  url: string;
  /** Another item it needs first. */
  needs?: SetupItemId;
  /** The Settings page where a connect item is set up. */
  connect_tab?: "connections" | "mcp";
}

export interface SetupItem extends SetupItemInfo {
  installed: boolean;
  /** What was found, or why it is missing, in plain words. */
  detail: string;
  /** LayerStage can install (or choose) it here when the person presses the button. */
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

export const SETUP_GROUPS: readonly { id: SetupGroup; title: string; note: string }[] = [
  { id: "essential", title: "Essential", note: "Needed to export video and to read the sound in your media." },
  { id: "agents", title: "AI connections", note: "AI Studio needs one of Codex or Claude Code. Edit mode also works with an API key (Settings → API keys) or with no AI at all. Narration needs ElevenLabs, or your own recording." },
  { id: "extras", title: "Optional extras", note: "Better captions, timing and sound. LayerStage works without them." },
];

export const SETUP_ITEMS: readonly SetupItemInfo[] = [
  {
    id: "ffmpeg",
    group: "essential",
    action: "install",
    name: "FFmpeg",
    purpose: "Exports your videos as MP4 and WebM and reads the sound in your media. Needed to export video.",
    required: true,
    size: "110 MB download",
    source: "FFmpeg essentials build by gyan.dev, installed with winget (GPL-3.0). It stays a separate program on your computer; LayerStage does not ship it.",
    url: "https://www.gyan.dev/ffmpeg/builds/",
  },
  {
    id: "codex",
    group: "agents",
    action: "connect",
    connect_tab: "connections",
    name: "Codex",
    purpose: "OpenAI's coding agent. Runs AI Studio productions and edits in the chat panel.",
    required: false,
    account: "A ChatGPT plan that includes Codex, or an OpenAI API key. OpenAI sets the limits and any cost.",
    source: "Installed and signed in by you (npm install -g @openai/codex, then codex). LayerStage starts it through its ACP adapter, which needs Node.js 22 or newer.",
    url: "https://github.com/openai/codex",
  },
  {
    id: "claude",
    group: "agents",
    action: "connect",
    connect_tab: "connections",
    name: "Claude Code",
    purpose: "Anthropic's coding agent. Runs AI Studio productions and edits in the chat panel.",
    required: false,
    account: "A Claude plan that includes Claude Code, or an Anthropic API account. Anthropic sets the limits and any cost.",
    source: "Installed and signed in by you (irm https://claude.ai/install.ps1 | iex, then claude). LayerStage starts it through its ACP adapter, which needs Node.js 22 or newer.",
    url: "https://code.claude.com/docs/en/setup",
  },
  {
    id: "elevenlabs",
    group: "agents",
    action: "connect",
    connect_tab: "mcp",
    name: "ElevenLabs voice",
    purpose: "Narration for AI Studio, with word timing. Optional: use your own recording, or make videos without a voice.",
    required: false,
    account: "Your ElevenLabs account. Voices use its credits.",
    source: "ElevenLabs' hosted MCP server (https://api.elevenlabs.io/v1/mcp), connected in Codex or Claude Code with your own sign-in, or added under Settings → MCP servers.",
    url: "https://elevenlabs.io/docs/eleven-api/resources/mcp-server",
  },
  {
    id: "whisper",
    group: "extras",
    action: "install",
    name: "Whisper (English)",
    purpose: "Hears the words in a voice-over, so captions and cuts land on the spoken words. Runs on this computer. English only.",
    required: false,
    size: "87 MB download",
    source: "whisper.cpp b5454 and the tiny.en model (MIT), checked against fixed SHA-256 hashes.",
    url: "https://github.com/ggml-org/whisper.cpp",
  },
  {
    id: "python",
    group: "extras",
    action: "install",
    name: "Python",
    purpose: "Runs the two tools below. Editing and export do not need it.",
    required: false,
    size: "26 MB download (Python 3.12)",
    source: "Python 3.12 from the Python Software Foundation, installed with winget for your user only (PSF licence). Any Python 3.10 to 3.13 you already have works too.",
    url: "https://www.python.org/downloads/windows/",
  },
  {
    id: "speech",
    group: "extras",
    action: "install",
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
    group: "extras",
    action: "install",
    name: "Earshot sound design",
    purpose: "Makes clean sound effects from a description (a soft click, a deep hit) on this computer.",
    required: false,
    size: "About 350 MB",
    source: "Earshot by Leonxlnx from GitHub, a fixed version (MIT). Every sound it makes is yours to use.",
    url: "https://github.com/Leonxlnx/earshot",
    needs: "python",
  },
  {
    id: "sounds",
    group: "extras",
    action: "choose",
    name: "Your sound library",
    purpose: "A folder of your own sound effects and music that agents look in first. Without one, LayerStage uses its bundled impact, riser, pop and click sounds (CC0).",
    required: false,
    source: "Folders you choose on this computer. LayerStage reads them; it never uploads them.",
    url: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
];

export const SETUP_IDS: readonly SetupItemId[] = SETUP_ITEMS.map((i) => i.id);

export function isSetupId(id: unknown): id is SetupItemId {
  return typeof id === "string" && (SETUP_IDS as readonly string[]).includes(id);
}
