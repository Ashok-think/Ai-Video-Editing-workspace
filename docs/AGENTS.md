# Agents in LayerStage

LayerStage connects to coding agents in two directions:

| Direction | How | Use it when |
|---|---|---|
| **The agent runs inside LayerStage** (the chat panel) | LayerStage starts your own agent over the **Agent Client Protocol (ACP)** and attaches its MCP server | You want to direct edits while watching the editor |
| **LayerStage runs inside your agent** (terminal, IDE) | Your agent starts `packages/mcp-server` over **stdio MCP** | You already work in Claude Code, Codex, Cursor and similar tools. See [MCP_SETUP.md](MCP_SETUP.md) |

Both paths use the same MCP tools and the same validated, revision-checked patch engine. Every agent change is a numbered revision that you can undo in the editor.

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
