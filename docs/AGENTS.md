# Agents in LayerStage

LayerStage connects to coding agents in two directions:

| Direction | How | Use it when |
|---|---|---|
| **The agent runs inside LayerStage** (the chat panel) | LayerStage starts your own agent over the **Agent Client Protocol (ACP)** and attaches its MCP server | You want to direct edits while watching the editor |
| **LayerStage runs inside your agent** (terminal, IDE) | Your agent starts `packages/mcp-server` over **stdio MCP** | You already work in Claude Code, Codex, Cursor and similar tools. See [MCP_SETUP.md](MCP_SETUP.md) |

Both paths use the same MCP tools and the same validated, revision-checked patch engine. Every agent change is a numbered revision that you can undo in the editor.

## Connect Claude step by step

**Settings → Connect agents** in the app shows the same steps, checks each one on your computer, and has a **Test** button that really starts the agent.

**How it works:** you install and sign in to Claude Code once, in a terminal. After that LayerStage starts it for you in the background whenever you chat (through Claude Code's official ACP adapter, fetched with `npx`), connected to the open project. You do not type into a terminal again.

**A. Claude in LayerStage's chat panel** (Windows, macOS or Linux):

1. Install Claude Code from https://claude.com/download.
2. Open a terminal (on Windows: Start → Terminal), run `claude`, and sign in with your Claude account. If `claude` already works for you, this step is done.
3. Install Node.js 22 or newer from https://nodejs.org.
4. In LayerStage, open a project, then Settings → **Connect agents** → **Test** next to Claude Code. The first test can take up to a minute while the adapter downloads. It should say **Ready**.
5. Choose **Claude Code** at the top of the chat panel and type what you want, for example *"Make a 10 second video about our summer sale"*.

**B. LayerStage's tools inside Claude Desktop, Claude Code or Codex:**

1. Settings → Connect agents → **Use LayerStage from your agent app** → **Add LayerStage to Claude Desktop** (or Claude Code, or Codex).
   - Claude Desktop: LayerStage adds an entry to `claude_desktop_config.json` and keeps a backup (`…before-layerstage.json`). Quit Claude Desktop completely and open it again.
   - Claude Code: LayerStage runs `claude mcp add --scope user …`. Start a new `claude` session and type `/mcp`.
   - Codex: LayerStage runs `codex mcp add …`. Start a new `codex` session and type `/mcp`.
2. Keep LayerStage open. The server always works on the project that is open in LayerStage (follow mode), so you set it up once for every project.

The server runs inside LayerStage's own program (`LayerStage.exe` with `ELECTRON_RUN_AS_NODE=1`), so nothing else needs installing. "Set it up by hand instead" shows the same entries to copy.

## API keys (OpenAI-compatible)

No agent program? Settings → **API keys** connects any service that speaks the OpenAI chat completions API, or a model on your own computer:

1. Pick a preset (OpenAI, OpenRouter, Google Gemini, Groq, DeepSeek, Mistral, Together, Ollama, LM Studio) or type a base URL.
2. Paste the API key (not needed for Ollama or LM Studio).
3. **Check connection and load models.** LayerStage calls `GET <base>/models`, adds `/v1` itself if needed, and lists the models.
4. Pick a model, name the connection, and **Save**. It appears in the chat panel's agent list.

LayerStage runs the conversation: it offers the model the same LayerStage MCP tools, runs each tool call through the MCP server and shows the steps. The model must support **tool calling**. Turn on "Model accepts images" for vision models so they can look at preview frames.

Keys are encrypted with the operating system's key store (DPAPI on Windows, Keychain on macOS, the Secret Service on Linux), stay in the main process, and are sent only to the base URL you entered. `http://` is allowed only for this computer and the local network. Edits are recorded as `mcp:<model> via <connection name>`.

## Skills

Settings → **Skills** holds instructions every agent follows, in Claude Code's `SKILL.md` format (front matter with `name` and `description`, then markdown). Write one, or import a `SKILL.md` file. Enabled skills are added to each agent's first message, for Claude Code, Codex and API models alike. LayerStage's own `layerstage` skill is built in. **Install in Claude Code** copies a skill to `~/.claude/skills/<name>/SKILL.md` so Claude Code uses it outside LayerStage too.

### If it does not work

- **Do not run the `npx … claude-agent-acp` command yourself.** It is the adapter LayerStage talks to in the background, and it only understands machine messages. Typing into it prints `"Parse error"`, which is expected.
- `'C:\Program' is not recognized` in the chat: fixed in this version. Older builds could not start agents when Node.js is installed in `C:\Program Files`.
- `Claude Code is not set up` or a sign-in error: run `claude` once in a terminal and finish signing in, then press **Test** again.
- An API model chats but never edits: it does not support tool calling. Pick another model.
- After the first start, `npx` downloads the adapter once (a few seconds). Later starts are quicker.

## AI disclosure

Every accepted change is appended to the project's `history.jsonl` with who made it: `desktop-editor` for you, `mcp:<client name>` for an agent (for example `mcp:claude-code`). The name comes from the agent's MCP connection; a patch cannot set it, so an agent edit is never recorded as yours. Layers an agent creates carry `provenance.source: "agent"` with the same name.

Exports use this:

- **Metadata, always:** PNG text chunks (`Software`, `Comment`, `AI-Assisted`) and MP4/WebM tags (`title`, `comment`, `description`; WebM also `software` and `ai_assisted`), for example *"Created with LayerStage. AI-assisted by Claude Code (5 layers generated, 1 edited)."*
- **Visible label, optional:** a small "Made with AI · LayerStage" label in the bottom-right corner. Settings → AI disclosure chooses "when an AI was involved" (default), "always" or "never". Agents can ask for `label: "never"` in `export_composition` only when the person asks.
- Agents are told to say what they generated or changed and that it was made in LayerStage.

This is not C2PA Content Credentials (signed manifests). That is a possible next step.

## Chat panel: supported agents

| Agent | Started as | Account |
|---|---|---|
| Claude Code | `claude-agent-acp` (official ACP adapter, Apache-2.0) from PATH, otherwise `npx -y @agentclientprotocol/claude-agent-acp@0.107.0` | Your Claude subscription. Install Claude Code and sign in once in a terminal |
| Codex | `codex-acp` from PATH, otherwise `npx -y @agentclientprotocol/codex-acp@2.6.0` | Your ChatGPT account. Install Codex and sign in once |
| Gemini CLI | `gemini --acp` | Your Google account or API key, configured in Gemini CLI |
| GitHub Copilot CLI | `copilot --acp` | Your GitHub Copilot subscription |

LayerStage never sees a password, token or API key. Each agent runs as your own program with your own sign-in.

The picker shows which agents it found on this computer. To force a specific command (a different install path, or a test agent), set `LAYERSTAGE_AGENT_CLAUDE`, `LAYERSTAGE_AGENT_CODEX`, `LAYERSTAGE_AGENT_GEMINI` or `LAYERSTAGE_AGENT_COPILOT`, for example `LAYERSTAGE_AGENT_CLAUDE="/opt/bin/claude-agent-acp"`.

## What the agent is allowed to do

- It is started in the project folder with the MCP server `layerstage`, scoped to that folder. This is the app's own bundled copy, run as Node inside the LayerStage binary. It also gets the MCP servers you added under **Settings → MCP servers**.
- File reads and writes requested through ACP are **refused**. The agent must use the MCP tools, so every change is validated before it is written.
- Permission requests for `layerstage` tools and for servers you added in LayerStage are allowed once. Tools of MCP servers you set up in Claude Code or Codex themselves (for example Higgsfield) are allowed while **Let Claude Code and Codex in LayerStage use the MCP servers you added to them** is on (the default). Everything else is rejected: shell commands, file edits, deletes, moves and web access. LayerStage trusts only the structured tool name and the start of the title, so a shell command that mentions "layerstage" is still a shell command.
- Its first message includes short instructions: read `project_summary` first, use `variable_set` and `token_set` for shared copy and brand changes, check `render_preview`, and do not export unless asked.
- **@ mentions** in the composer pass layer, composition and asset ids to the agent.

## Generating a video

Ask for a video, for example: *"Make a 9 second teaser for our beta launch: three points about editable layers, end with Try the beta"*. The agent writes the copy and calls `storyboard_create`. That tool builds a **native, editable** video composition:

- a title scene, one scene per point and a call-to-action scene, with frame-aligned timing;
- real text layers that use your brand fonts and colours (as tokens, so a brand change restyles the video);
- shapes and your logo, with keyframe animations;
- every element as its own clip on the timeline;
- the project's music bed (an audio asset whose id mentions music), faded in and out, unless the agent passes `music: false`.

Agents can also place video and audio that is in the project with `media_add`, for example *"put the whoosh under the call to action at 4.4 seconds"*.

## References: "make it like this"

Press the paperclip in the chat to attach an image or video, for example a CapCut or TikTok video you like. LayerStage imports it and points the agent at it. The agent calls `media_frames` to see it and rebuilds it as editable layers: layout, colours, fonts from the library and motion. It does not copy the file into your video. Only use references you are allowed to use; LayerStage does not take apart CapCut or other apps.

## Cinematic edits, filters and sound effects

Ask *"make a cinematic edit of my clips to this song"*. The agent calls `cinematic_edit`: LayerStage finds the beat, cuts the clips on it, adds slow push-ins, a film grade, letterbox bars, fades and a whoosh or impact on the cuts. Every shot, sound and bar is its own layer, so you can move, trim or delete any of it. The same is in the editor under **Auto cut**. Agents also use `filter_apply`, `adjust_set` and `sfx_add`.

## Programs such as HyperFrames, FFmpeg and Remotion

By default agents in LayerStage cannot run programs or change files on your computer. In **Settings → MCP servers → Let agents run programs** choose:

- **Never** (default): only LayerStage's tools.
- **Ask each time**: the chat shows the command (for example `npx hyperframes render intro.html`) and waits for **Allow once** or **Refuse**.
- **Always**: the agent runs commands without asking. Only use this if you trust the agent and the request.

The agent renders what LayerStage cannot make itself (a 3D or particle shot, an HTML motion graphic) into the project's `renders/` folder, imports it with `media_import` and places it on the timeline. Titles stay LayerStage text layers. Whatever the setting, an agent can never edit `project.json` directly. HyperFrames and FFmpeg are free; Remotion needs a company licence above its free tier.

## What a reply changed

Under every reply the chat shows what changed (layers, shared copy, brand, new compositions) with the revision numbers. Click a layer to select it. If a reply changed nothing, the chat says so. When an API model only says what it will do, LayerStage asks it once to really do it.

## Voice-overs and AI video clips (bring your own)

LayerStage does not build in ElevenLabs, Higgsfield, Kling or Veo. You connect their MCP servers with your own account, and the agent uses them:

1. **Settings → MCP servers** shows the steps. Hosted servers that sign in with OAuth (ElevenLabs `https://api.elevenlabs.io/v1/mcp`, Higgsfield `https://mcp.higgsfield.ai/mcp`) are added to Claude Code (`claude mcp add --transport http --scope user higgsfield https://mcp.higgsfield.ai/mcp`, then `/mcp` to sign in) or to Codex (`codex mcp add higgsfield --url …` and `codex mcp login higgsfield`). LayerStage's Claude Code and Codex chats then use them.
2. Servers that take an API key, or run on your computer, can be added in LayerStage itself (a command such as `uvx elevenlabs-mcp` with `ELEVENLABS_API_KEY`, or a URL with an `Authorization` header). They work with every agent in the chat, including API models, where their tools appear as `<server>__<tool>`. **Test** starts the server and lists its tools. Keys are encrypted like API keys.
3. Ask, for example, *"add a voice-over that reads the script, with captions that follow it"*. The agent generates the audio, brings it in with `media_import`, places it with `media_add`, and passes the word timing to `captions_add`.

Generated clips are flattened pixels: the agent keeps titles and captions as LayerStage text layers on top, so they stay editable. Generating uses your credits with that service.

The editor opens the new composition automatically. Nothing is rendered to pixels until you export.

`scripts/agent-session-demo.ts` (`pnpm demo:agent`) runs this flow end to end over MCP:
1. read the project;
2. generate the video;
3. check preview frames;
4. edit one scene;
5. export the MP4.

![Frames of an agent-generated video, before and after one edit](images/agent-generated-frames.png)

## Browser preview

The browser build (`pnpm preview`) cannot start programs, so it offers a **demo assistant** instead. It handles a few fixed commands with rules, not AI, and says so in the panel. It exists so the chat, steps and timeline flow can be tried without installing anything.

## Tested

- `packages/agents/test/session.test.ts` starts a real ACP agent process (a scripted test agent built with the official ACP SDK). That agent starts the LayerStage MCP server it is given and edits the project. The test checks the edits on disk, the streamed tool steps and the reply.
- `apps/desktop/e2e-electron/app.spec.ts` runs the same scripted agent inside the packaged Electron app through the chat panel. It runs in CI.
- **Not tested here:** the real Claude Code, Codex, Gemini CLI and Copilot programs. They need accounts that the build environment does not have. The launch commands follow each vendor's documented ACP mode (see [OPENFILM_REFERENCE.md](OPENFILM_REFERENCE.md) for the prior art).
