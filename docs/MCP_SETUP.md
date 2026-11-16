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
| `captions_add` | Word-by-word captions as timed text clips, in a style, at the top, middle or bottom. Pass `words` (each with start and end seconds) or a text-to-speech `alignment` (character timing, as ElevenLabs returns it) for exact timing; with only `text` the timing is estimated |
| `text_style_set` | Change colour (`#rrggbb` or a colour token), font, size or `size_scale`, alignment, capitals, spacing of one, several (`node_ids`), every text layer of compositions (`composition_ids`) or every text layer (`all: true`). A library font name such as "Bebas Neue" is added to the project for you. One undo step |
| `fonts_list` | The project's fonts and the bundled library: 47 open-licence fonts in bold, fun, clean, elegant, handwritten, retro and Hindi (Devanagari) groups |
| `motion_set` | CapCut-style In, Out and Loop animations for layers in a video, each with a length in seconds; `none` removes one. The editor's Animation tab shows the same choices |
| `composition_animate` | Animate every layer at once. On a still poster it makes a new video in which the layers enter one after another, still linked to the shared copy and brand |
| `media_frames` | Shows the agent an image asset or up to 8 frames of a video asset, for example a reference the person attached in the chat, so it can rebuild it as editable layers |
| `filter_apply` | A film look (cinematic, moody, warm-film, golden-hour, cool-blue, noir, vintage, vivid, matte, dramatic) at a strength, on chosen picture and video layers or on the whole composition (like an adjustment layer); `none` removes it |
| `adjust_set` | Colour by hand: brightness, exposure, contrast, saturation, temperature, tint, fade and vignette, on layers or the whole composition |
| `sfx_add` | Place a bundled sound effect (whoosh, fast whoosh, impact, riser, pop, click, glitch, swoosh down) at a time, as its own audio clip |
| `cinematic_edit` | Cuts the project's clips on the beat of a song into a new video: push-ins, a film grade, letterbox bars, fades and sound effects on the cuts. Every shot, sound and bar is its own editable layer |
| `style_apply` | Give text layers a look: bold captions, highlight box, neon, explainer, minimal, retro or news |
| `motion_apply` | Entrance or exit animation for layers: pop, zoom-punch, slide-up, slide-left, drop, spin-in, bounce, shake, typewriter (text types itself out), pulse, float, fades |
| `media_import` | Bring in an image, video or audio file made by another tool, for example a voice-over or an AI video clip: a public `https` link, or the full path of a file in the project, Downloads, Desktop, Movies or Videos, Music, the temp folder or a folder in `LAYERSTAGE_IMPORT_DIRS`. At most 500 MB; the file must decode as real media; links to this computer or the local network are refused. `generator` records what made it |
| `media_add` | Place a video or audio file that is in the project on a video composition's timeline (start, length, trim into the file, volume, role) |
| `project_validate` | Validate the project and check asset hashes |
| `render_preview` | PNG of one frame (≤ 720 px wide) returned to the agent |
| `export_composition` | Local PNG, MP4 (H.264) or WebM (VP9) into `exports/`. The file's metadata says it was made with LayerStage and which agent helped; `label` ("ai" by default, "always" or "never") controls the visible "Made with AI · LayerStage" label |

`media_import` is the only tool that reads outside the project folder, and only media files from the folders above. No tool writes outside the project.

## Generated media from other MCP servers

LayerStage does not integrate voice or video services. Connect their MCP servers to your agent, and the agent moves the results into the project:

1. The agent calls the generator, for example ElevenLabs text-to-speech or a Higgsfield video model.
2. It calls `media_import` with the link or saved file it got back.
3. It places the clip with `media_add`, and for a voice-over passes the word timing to `captions_add`.
4. Titles and captions stay LayerStage text layers on top, so they remain editable. The generated clip itself is flattened pixels.

Hosted servers that sign in with OAuth (ElevenLabs at `https://api.elevenlabs.io/v1/mcp`, Higgsfield at `https://mcp.higgsfield.ai/mcp`) are added to Claude Code with `claude mcp add --transport http --scope user <name> <url>`, then `/mcp` to sign in; or to Codex with `codex mcp add <name> --url <url>` and `codex mcp login <name>`. Inside the desktop app, **Settings → MCP servers** shows these steps and also starts servers that take an API key for every agent in the chat.

Every change made through these tools is recorded in the project's `history.jsonl` under `mcp:<your client's name>`, taken from the MCP connection. See [AGENTS.md](AGENTS.md#ai-disclosure).

Try it: ask the agent to "change the headline to *Launch day* and make brand.primary #2255ff, then show me a preview of the reel at 6 seconds", or "make a 9 second teaser video for our beta launch". If the desktop app has the same folder open, the change appears in the editor within a moment.

Install the agent skill from `skills/layerstage/SKILL.md` where your agent supports skills, so it knows the project contract.
