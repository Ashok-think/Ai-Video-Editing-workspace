# Connect an agent to a project (stdio MCP)

This page covers running LayerStage's tools inside your agent. To run your agent inside LayerStage's chat panel instead, see [AGENTS.md](AGENTS.md).

**Installed app:** you do not need Node.js or this repository. In LayerStage open Settings → Connect agents → **Add LayerStage to Claude Desktop / Claude Code / Codex**. It writes an entry like this (with the real paths), which runs the server inside the app's own program in **follow mode**: it always serves the project open in LayerStage, so one setup works for every project.

```json
{ "mcpServers": { "layerstage": {
  "command": "C:\\Users\\you\\AppData\\Local\\Programs\\LayerStage\\LayerStage.exe",
  "args": ["<the app's bundled server.js>", "--follow", "C:\\Users\\you\\AppData\\Roaming\\LayerStage\\current-project.json"],
  "env": { "ELECTRON_RUN_AS_NODE": "1" } } } }
```

`--follow <file>` reads the open project's folder from that file on every call (the app rewrites it when you open a project). With no project open, tools answer "No project is open in LayerStage". The rest of this page is for running the server from a checkout of the repository.

Build once:

```bash
pnpm install && pnpm build
```

The server is one command. Replace the paths with absolute paths on your machine:

```bash
node /path/to/Ai-Video-Editing-workspace/packages/mcp-server/dist/server.js --project /path/to/your-project
```

It serves exactly one project folder. Agents cannot pass file paths to any tool.

**Verified in this repository:** the official MCP TypeScript SDK v2 client, both in 2026-07-28 mode and in 2025-era (initialize) mode (`packages/mcp-server/test/mcp.test.ts`). The client configurations below follow each vendor's documented format but were **not run in this sandbox**. Test each one on your machine.

## Claude Code

This repository includes `.mcp.json`, which starts the server on `examples/launch-kit` when Claude Code runs from the repository root. Or add it yourself:

```bash
claude mcp add layerstage -- node /abs/path/packages/mcp-server/dist/server.js --project /abs/path/to/project
```

## OpenAI Codex CLI

```bash
codex mcp add layerstage -- node /abs/path/packages/mcp-server/dist/server.js --project /abs/path/to/project
```

or in `~/.codex/config.toml`:

```toml
[mcp_servers.layerstage]
command = "node"
args = ["/abs/path/packages/mcp-server/dist/server.js", "--project", "/abs/path/to/project"]
```

## Gemini CLI

`~/.gemini/settings.json` (or `.gemini/settings.json` in a project):

```json
{ "mcpServers": { "layerstage": { "command": "node", "args": ["/abs/path/packages/mcp-server/dist/server.js", "--project", "/abs/path/to/project"] } } }
```

## Cursor

`.cursor/mcp.json`:

```json
{ "mcpServers": { "layerstage": { "command": "node", "args": ["/abs/path/packages/mcp-server/dist/server.js", "--project", "/abs/path/to/project"] } } }
```

## GitHub Copilot in VS Code

`.vscode/mcp.json`:

```json
{ "servers": { "layerstage": { "type": "stdio", "command": "node", "args": ["/abs/path/packages/mcp-server/dist/server.js", "--project", "/abs/path/to/project"] } } }
```

## Tools

| Tool | What it does |
|---|---|
| `project_summary` | Revision, compositions, nodes (ids, boxes, text, timing, editability), variables and tokens with where each is used |
| `node_get` | One node's JSON, per-property editability and dependencies |
| `variable_set` | Change shared copy, for example `headline`; every composition updates |
| `token_set` | Change a brand colour (`#rrggbb`) or font token (font `asset_id`) |
| `project_apply_patch` | Any atomic, revision-checked patch; returns `inverse_patch` for undo |
| `storyboard_create` | Generate a new editable video from a title, up to 5 points and a call to action, using the brand kit |
| `composition_create` | Add an empty still or video composition (9:16, 4:5, 1:1 or 16:9) |
| `captions_add` | Word-by-word captions from a script as timed text clips, in a style, at the top, middle or bottom |
| `style_apply` | Give text layers a look: bold captions, highlight box, neon, explainer, minimal, retro or news |
| `motion_apply` | Entrance or exit animation for layers: pop, zoom-punch, slide-up, slide-left, drop, spin-in, bounce, shake, fades |
| `media_add` | Place a video or audio file that is already in the project on a video composition's timeline (start, length, trim into the file, volume, role). Agents cannot import new files: no tool takes a path |
| `project_validate` | Validate the project and check asset hashes |
| `render_preview` | PNG of one frame (≤ 720 px wide) returned to the agent |
| `export_composition` | Local PNG, MP4 (H.264) or WebM (VP9) into `exports/`. The file's metadata says it was made with LayerStage and which agent helped; `label` ("ai" by default, "always" or "never") controls the visible "Made with AI · LayerStage" label |

Every change made through these tools is recorded in the project's `history.jsonl` under `mcp:<your client's name>`, taken from the MCP connection. See [AGENTS.md](AGENTS.md#ai-disclosure).

Try it: ask the agent to "change the headline to *Launch day* and make brand.primary #2255ff, then show me a preview of the reel at 6 seconds", or "make a 9 second teaser video for our beta launch". If the desktop app has the same folder open, the change appears in the editor within a moment.

Install the agent skill from `skills/layerstage/SKILL.md` where your agent supports skills, so it knows the project contract.
