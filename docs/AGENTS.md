# Agents in LayerStage

LayerStage connects to coding agents in two directions:

| Direction | How | Use it when |
|---|---|---|
| **The agent runs inside LayerStage** (the chat panel) | LayerStage starts your own agent over the **Agent Client Protocol (ACP)** and attaches its MCP server | You want to direct edits while watching the editor |
| **LayerStage runs inside your agent** (terminal, IDE) | Your agent starts `packages/mcp-server` over **stdio MCP** | You already work in Claude Code, Codex, Cursor and similar tools. See [MCP_SETUP.md](MCP_SETUP.md) |

Both paths use the same MCP tools and the same validated, revision-checked patch engine. Every agent change is a numbered revision that you can undo in the editor.

## Connect Claude step by step

**Settings → Connections** in the app shows the same steps, checks each one on your computer, and fills in the exact paths.

**A. Claude in LayerStage's chat panel** (Windows, macOS or Linux):

1. Install Claude Code from https://claude.com/download.
2. Open a terminal (on Windows: Start → Terminal), run `claude`, and sign in with your Claude account. You only do this once.
3. Install Node.js 22 or newer from https://nodejs.org. LayerStage starts Claude Code through its ACP adapter with `npx`.
4. Restart LayerStage. Settings → Connections should show **Claude Code · Ready**.
5. Open a project, choose **Claude Code** at the top of the chat panel, and type what you want, for example *"Make a 10 second video about our summer sale"*.

**B. LayerStage's tools inside the Claude Desktop app:**

1. Open a project in LayerStage, then Settings → Connections.
2. Copy the **Claude Desktop** snippet. In Claude Desktop open Settings → Developer → Edit config, paste the `layerstage` entry under `mcpServers` and save. On Windows the file is `%APPDATA%\Claude\claude_desktop_config.json`.
3. Restart Claude Desktop. The `layerstage` tools appear in the chat's tool list.

The snippet runs the MCP server inside LayerStage's own program (`LayerStage.exe` with `ELECTRON_RUN_AS_NODE=1`), so nothing else needs installing. Each snippet serves one project folder. For **Claude Code** in a terminal, copy the `claude mcp add …` command instead.

### If it does not work

- **Do not run the `npx … claude-agent-acp` command yourself.** It is the adapter LayerStage talks to in the background, and it only understands machine messages. Typing into it prints `"Parse error"`, which is expected.
- `'C:\Program' is not recognized` in the chat: fixed in LayerStage after 0.1.0 (PR #5). Older builds could not start agents when Node.js is installed in `C:\Program Files`. Install the newer build.
- `Claude Code is not set up` or a sign-in error: run `claude` once in a terminal and finish signing in, then restart LayerStage.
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

- It is started in the project folder with exactly one MCP server, `layerstage`, scoped to that folder. This is the app's own bundled copy, run as Node inside the LayerStage binary.
- File reads and writes requested through ACP are **refused**. The agent must use the MCP tools, so every change is validated before it is written.
- Permission requests for `layerstage` tools are allowed once. Everything else is rejected: shell commands, edits to other files and web access.
- Its first message includes short instructions: read `project_summary` first, use `variable_set` and `token_set` for shared copy and brand changes, check `render_preview`, and do not export unless asked.
- **@ mentions** in the composer pass layer, composition and asset ids to the agent.

## Generating a video

Ask for a video, for example: *"Make a 9 second teaser for our beta launch: three points about editable layers, end with Try the beta"*. The agent writes the copy and calls `storyboard_create`. That tool builds a **native, editable** video composition:

- a title scene, one scene per point and a call-to-action scene, with frame-aligned timing;
- real text layers that use your brand fonts and colours (as tokens, so a brand change restyles the video);
- shapes and your logo, with keyframe animations;
- every element as its own clip on the timeline;
- the project's music bed (an audio asset whose id mentions music), faded in and out, unless the agent passes `music: false`.

Agents can also place video and audio that is already in the project with `media_add`, for example *"put the whoosh under the call to action at 4.4 seconds"*. They cannot import new files; import them in the Media panel first.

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
