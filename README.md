<p align="center">
  <img src="docs/images/kiroween-hero.svg" width="1280" alt="LayerStage — AI makes the first cut. You keep every layer.">
</p>

<h1 align="center">LayerStage</h1>

<p align="center">
  <strong>Direct the AI. Keep the layers.</strong><br>
  A local-first image and video workspace where a person and an AI agent edit the same structured project, element by element.
</p>

<p align="center">
  <a href="https://github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10"><img src="https://img.shields.io/badge/Windows-v4.5.10-B9FF66?style=for-the-badge&labelColor=11131A" alt="Windows v4.5.10"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-BFAEFF?style=for-the-badge&labelColor=11131A" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Local--first-Your%20files-67E8C3?style=for-the-badge&labelColor=11131A" alt="Local first">
  <img src="https://img.shields.io/badge/Agents-ACP%20%2B%20MCP-FFCA7A?style=for-the-badge&labelColor=11131A" alt="ACP and MCP">
</p>

<p align="center">
  <a href="#see-it-in-25-seconds"><strong>Watch the demo</strong></a> ·
  <a href="#try-it-out-windows-v4510"><strong>Try the Windows release</strong></a> ·
  <a href="#not-another-prompt-to-mp4-black-box"><strong>Why it is different</strong></a> ·
  <a href="#built-with-kiro"><strong>Built with Kiro</strong></a>
</p>

> **Kiroween 2026 submission:** the agent does not get the final cut. Neither does a flattened export. You get the actual layers, timing, brand tokens and revision history, so the first draft is somewhere to start rather than something you are stuck with.

## See it in 25 seconds

<p align="center">
  <a href="docs/media/layerstage-kiroween-demo.mp4">
    <img src="docs/media/layerstage-kiroween-demo.gif" width="960" alt="LayerStage product tour: shared edits, an agent-generated editable timeline, playback and a scoped frame comment">
  </a>
</p>

<p align="center">
  <sub>A real-time product capture, not a concept render. Select the preview for the <a href="docs/media/layerstage-kiroween-demo.mp4">full-quality MP4</a>.</sub>
</p>

In this short tour:

1. **Edit once, update both formats.** Change the shared headline on a poster and find the same native text layer in the reel.
2. **Prompt an agent into structure.** Generate a video that opens as real scenes, text, shapes, timing and audio on a timeline.
3. **Direct the result.** Rewrite a generated layer, play it, then circle a region for a scoped frame comment.

## Not another prompt-to-MP4 black box

Most generative video tools hand you a finished rectangle. LayerStage hands you the project behind it.

| One change, every canvas | A generated video you can direct | Visual feedback with boundaries |
|---|---|---|
| <img src="docs/images/kiroween-shared-edit.png" width="400" alt="The shared headline updated in the reel after editing the poster"> | <img src="docs/images/kiroween-agent-timeline.png" width="400" alt="An agent-generated Kiroween video with editable layers on the timeline"> | <img src="docs/images/kiroween-frame-comment.png" width="400" alt="A frame comment circled around the layer to change"> |
| Shared copy and brand tokens keep related designs in sync without forcing their layouts to match. | `storyboard_create` makes native, frame-aligned clips. Rewrite the copy, restyle the brand, trim a scene or move a keyframe. | Circle what should change. `review_apply` rejects edits outside that scope and checks the remaining frames and sound. |

- **Human and agent edits share one history.** Every accepted change is a validated, revision-checked patch with undo and redo, not an invisible overwrite.
- **Your agent, your sign-in.** Use Claude Code, Codex, Gemini CLI, GitHub Copilot or an OpenAI-compatible model through ACP and MCP. LayerStage does not need your agent password.
- **Local-first by default.** Projects are readable folders, previews and exports render on your computer, and API keys are encrypted with the operating system key store.
- **AI involvement is visible.** `history.jsonl` records who made each change; exports can carry AI-assistance metadata and a visible label.

## Try it out: Windows v4.5.10

**[Download LayerStage-4.5.10-windows-x64-setup.exe](https://github.com/Ashok-think/layerstage-releases/releases/download/v4.5.10/LayerStage-4.5.10-windows-x64-setup.exe)** (134 MB) or open the [v4.5.10 release notes](https://github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10).

1. Run the installer and choose **Only for me** if you do not want an administrator install.
2. Open **Setup Center** on Home and install FFmpeg when you are ready to export video.
3. Start with a video or poster, or connect your own Codex or Claude Code account for AI Studio. The editor itself does not require an AI account.

Windows 10/11 x64. The installer is **not code-signed yet**, so Windows may show a SmartScreen warning. Verify the published SHA-256 before running it, and keep SmartScreen and your antivirus enabled:

```powershell
Get-FileHash .\LayerStage-4.5.10-windows-x64-setup.exe -Algorithm SHA256
# Expected: 35ff4b36d3b0657815f971abfef8a78ade3cdf08c789c1a8e28ca148c069ad71
```

Prefer the source? Use the [quick start](#quick-start). The browser preview includes a clearly labelled scripted demo assistant, not a hosted AI model.

## Built with Kiro

LayerStage was developed as an agentic engineering project, with the context and checks kept in the repository rather than lost in a chat transcript:

- **Steering:** [`.kiro/steering`](.kiro/steering) records repository-specific workflow rules for Kiro.
- **Specs and decisions:** [`requirements.md`](requirements.md), [`docs/specs`](docs/specs) and the [independent audit](docs/research/INDEPENDENT_AUDIT.md) define the project contract and its honest boundaries.
- **Agent-native implementation:** Kiro and other coding agents can use the same LayerStage MCP tools as the product, with scoped, validated edits.
- **Evidence over claims:** unit, integration, browser and Electron tests cover the shared patch model, exports, MCP tools and editor workflows. CI runs from [`.github/workflows`](.github/workflows).

```text
 You ── canvas, timeline, frame comments ──┐
                                           ├─ validated patch engine ── readable project folder
 Agent ── ACP / LayerStage MCP tools ──────┘                │
                                                   Canvas 2D + FFmpeg
                                                    PNG / MP4 / WebM
```

One project model. One patch engine. Two kinds of collaborator.

---

## The workspace

- **Home** (opens first): **New video** or **New poster** in 9:16, 16:9, 1:1 or 4:5, which opens straight into the editor; recent projects with thumbnail, size and length; open a folder; connect an agent. New projects go to `Documents/LayerStage`.
- **Left rail:** Media (import video, audio, images and fonts; drag onto the canvas or add at the playhead), Text presets, Shapes, Brand kit (colours, fonts, shared copy) and Scenes (compositions with live thumbnails; new 9:16, 4:5, 1:1 or 16:9 still or video).
- **Viewer:** composition tabs and click-to-select. Move, resize and rotate handles with snapping guides; double-click text to type on the canvas; drag media in; safe-area guides; frame-accurate transport.
- **Inspector:** per-axis editability badges; text and shared copy; typography; brand swatches; position and size with alignment; drag-to-scrub number fields; timing; animation presets and keyframes at the playhead; for video and audio clips: source file, in-point, volume (0 to 200%), fit, and for audio the role (music, effect, voice) and fade in and out.
- **Timeline:** a track per layer, with drag to reorder, hide, lock, move, trim at either edge, and split at the playhead (S). Also duplicate, delete, snapping to the playhead and clip edges (N), zoom, keyframe markers and image filmstrips. Audio tracks sit under the picture tracks with waveforms shaped by volume and fades, and a mute button. Trimming the start of a video or audio clip moves its in-point in the file, and a clip cannot be stretched past the end of its file. Still compositions show a layer stack instead.
- **Agent chat:** your own Claude Code, Codex, Gemini CLI or Copilot over ACP, with the LayerStage MCP server attached. It shows steps live, takes `@` mentions, and opens agent-generated videos automatically. See [docs/AGENTS.md](docs/AGENTS.md).

- **Video projects look like CapCut, posters like Canva:** a video opens with a tab strip across the library (Media, Audio, Text, Captions, Effects, Templates, Shapes, Brand, Scenes) and the full-width timeline; a still keeps the side rail.
- **Creator tools:** word-by-word captions from a script (as editable, timed text clips); seven original looks (bold captions, highlight box, neon, explainer, minimal, retro, news) for captions, titles and whole videos; ten motion presets (pop, zoom punch, slide, drop, spin, bounce, shake, fades); text outline, shadow or glow, box and capitals; templates on the home screen that open a finished, editable video. Agents get the same tools (`captions_add`, `style_apply`, `motion_apply`, `storyboard_create` with `style`).
- **Settings** (gear, Ctrl+,): themes (Graphite, Midnight, Slate, Light, or follow the system) and seven accent colours; the shortcut list; **Connections** for Claude Code, Codex, Gemini CLI and Copilot with a check of what is installed, setup steps, and copy-paste MCP commands for Claude Desktop, Claude Code, Codex and VS Code; AI disclosure.
- **Full screen:** the whole app (F11, or the button in the title bar) or only the preview (the "Full screen" button under the player, or Ctrl+Shift+F). Esc or the "Exit full screen" button leaves it.
- **AI disclosure:** every change is recorded with who made it (you, or an agent by name) in `history.jsonl`. Exports say so in their metadata, for example "Created with LayerStage. AI-assisted by Claude Code (5 layers generated)", and by default carry a small visible "Made with AI · LayerStage" label when an AI was involved. AI-made layers show an **AI** badge.

Shortcuts follow CapCut's desktop defaults where the same action exists: Space play, Ctrl+B split, Q/W delete left/right of the playhead, A select tool, B split tool, V clip on/off, ←/→ frame, ↑/↓ cut points, J/K/L, Ctrl+= / Ctrl+- zoom, Shift+Z fit, Ctrl+C/X/V layers, Ctrl+D duplicate, Delete, Alt+arrows nudge, Ctrl+Z / Ctrl+Shift+Z, Esc. The full list is under Settings → Shortcuts (Ctrl+/).

## What works today

| Capability | Status | Evidence |
|---|---|---|
| One project with two compositions: a 1080×1350 still poster and a 1080×1920 8 s reel at 30 fps | Done | `examples/launch-kit`, `packages/core/test/validate.test.ts` |
| Shared copy (`headline`, `subhead`, `cta`) and brand tokens (`brand.primary`, `font.heading`, ...) used by both | Done | `packages/core/test/patch.test.ts` |
| One headline or colour change updates both outputs; a poster layout change leaves every reel node byte-identical | Done | core, engine (pixel check), e2e tests |
| Text, image and rectangle layers; click on the canvas to select; drag to move; inspector edits; hide and lock | Done | `apps/desktop/e2e/editor.spec.ts` |
| Basic timeline: scrub, play, frame step, move and trim clips in whole frames, keyframe markers | Done | e2e |
| Undo and redo through inverse patches; every edit saved immediately as a new revision | Done | core, desktop store, e2e |
| Agent and editor edit the same folder through atomic, revision-checked patches; stale writes become conflicts, never silent overwrites | Done | `packages/engine/test/store.test.ts`, `apps/desktop/test/store.test.ts` |
| Local stdio MCP server: change the headline and `brand.primary`, apply patches, render previews, export | Done, for 2026-07-28 and 2025-era MCP clients | `packages/mcp-server/test/mcp.test.ts` |
| Local PNG export, H.264 MP4 and VP9 WebM export with a licence report per file | Done (dev FFmpeg build is GPL; see below) | `packages/engine/test/export.test.ts` |
| Per-axis editability: container, inner content, per property (Native / AI reconstructed / Flattened) | Done | `packages/core/test/evaluate.test.ts`, inspector |
| Agent generates a new **editable** video (`storyboard_create`): title, points and CTA scenes as real layers with brand tokens, timing and keyframes | Done; opens on the timeline | `packages/edits/test/storyboard.test.ts`, `mcp.test.ts`, e2e test, `pnpm demo:agent` |
| Chat panel drives an ACP agent that edits through the bundled MCP server | Done with a scripted ACP agent; real Claude, Codex, Gemini and Copilot not run here (accounts needed) | `packages/agents/test/session.test.ts`, Electron smoke test |
| Split, duplicate, trim from both edges, animation presets, keyframe at the playhead, new compositions | Done | `packages/edits/test/operations.test.ts`, e2e |
| Video and audio layers: import (probed with FFmpeg), video drawn on the stage, music and sound effects with volume and fades, waveforms, in-point trim, split; preview sound via WebAudio; export decodes the video and mixes the sound (AAC in MP4, Opus in WebM) | Done | `packages/engine/test/media.test.ts`, `packages/core/test/media.test.ts`, `apps/desktop/e2e/media.spec.ts`, Electron smoke test |
| Agents place media (`media_add`) and generated videos get the project's music bed | Done | `mcp.test.ts`, `storyboard.test.ts` |
| Home screen, new video and poster, recent projects; settings with themes; CapCut-style shortcuts; full screen with Esc | Done | `apps/desktop/e2e/workspace.spec.ts`, Electron smoke test |
| Agent connections that really test; one-click setup for Claude Desktop, Claude Code and Codex (MCP follow mode); OpenAI-compatible API keys with model lists; skills | Done | `packages/agents/test/openai.test.ts`, `mcp.test.ts`, Electron smoke test |
| AI disclosure: history of who changed what, metadata in PNG/MP4/WebM, optional visible label, AI badges | Done | `packages/core/test/credits.test.ts`, `packages/engine/test/disclosure.test.ts`, `mcp.test.ts`, e2e |
| Bring-your-own generators: agents use the MCP servers people connect (ElevenLabs, Higgsfield, ...), import the results with `media_import`, and time captions to the voice-over | Done; real ElevenLabs and Higgsfield not run here (accounts needed) | `packages/mcp-server/test/media-import.test.ts`, `mcp.test.ts`, `packages/agents/test/session.test.ts`, `openai.test.ts`, e2e, Electron smoke test |
| Settings → MCP servers: add servers (program or URL) with encrypted keys, Test lists their tools; Claude Code and Codex chats can use servers set up in those programs | Done | `packages/agents/test/*.test.ts`, e2e, Electron smoke test |
| Auto-update from GitHub releases (no server of our own): background download, SHA-512 check, "Restart to update"; unsigned macOS and Linux .deb show a download link | Done; needs the one-time setup in [docs/RELEASING.md](docs/RELEASING.md) | `apps/desktop/test/updates.test.ts`, e2e, Electron smoke test |
| Home: rename, duplicate and delete (to the Recycle Bin or Trash) projects | Done | e2e, Electron smoke test |
| Several layers at once (Shift or Ctrl/Cmd-click): align, space evenly, move, duplicate, delete; J/K/L shuttle with reverse and 2×/4× | Done | `packages/edits/test/selection.test.ts`, e2e |
| Font library: 47 open-licence fonts (bold caption, fun, clean, elegant, handwritten, retro, Hindi) with a CapCut-style picker in the inspector and the Text tab; copied into the project with its licence | Done | `packages/fonts/test`, `packages/engine/test/fonts.test.ts`, e2e |
| Agents change text colour, font and size for many layers at once (`text_style_set`), animate everything (`composition_animate`, typewriter, pulse, float) and look at references (`media_frames`); **Animate** turns a poster into a video | Done | `packages/edits/test/text-animate.test.ts`, `mcp.test.ts`, e2e |
| CapCut-style library for videos: categories on the left that apply to the selected clips (Effects In/Out/Loop, Text looks, Filters, Adjust, Sound effects, Auto cut); stills keep a simple Canva-style rail | Done | `apps/desktop/e2e/capcut-panel.spec.ts` |
| Colour: 10 film looks and Adjust sliders per clip (inspector Adjust tab) or for the whole video (adjustment layer); the same values in the preview and the export | Done | `packages/edits/test/cinematic.test.ts`, `mcp.test.ts`, e2e |
| Cinematic auto edit: beat detection, cuts on the beat, push-ins, grade, letterbox, fades and bundled CC0 sound effects, all editable; agents call `cinematic_edit` | Done | `packages/edits/test/cinematic.test.ts`, `packages/sfx/test`, `mcp.test.ts`, e2e |
| Keyframes like CapCut: ◇ next to Scale, X, Y, Rotation and Opacity, < > to jump between keys; once a property has keys, changes in the inspector or on the canvas set a key at the playhead | Done | `packages/edits/test/selection.test.ts`, e2e |
| Settings → MCP servers → "Let agents run programs" (Never, Ask each time, Always): agents may render clips with HyperFrames, FFmpeg or Remotion into `renders/` and place them; "Ask each time" shows the command in the chat; `project.json` can never be edited directly | Done | `packages/agents/test/session.test.ts`, e2e |
| Chat: shows what each reply changed (click a layer to select it) or that nothing changed; asks a model once more when it only announced an edit; retries dropped gateway connections; attach a reference image or video | Done | `packages/agents/test/openai.test.ts`, e2e |
| Image-to-layers, OCR, object cut-outs, video decomposition | **Not started** (next stage per the audit) | |
| Electron app launched and driven end to end (edit, agent edit, MP4 export) | Done in CI on macOS and Linux; Windows in progress | `apps/desktop/e2e-electron/app.spec.ts` |
| Installers for Windows (.exe), macOS (.dmg) and Linux (.AppImage, .deb) | Built by the *Release* workflow on a version tag, or by *Desktop installers* when started by hand | [docs/PLATFORMS.md](docs/PLATFORMS.md), [docs/RELEASING.md](docs/RELEASING.md) |

## Stack and why

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript everywhere (TS 7) | One project model shared by the editor, the exporter and the MCP server |
| Project model | `@layerstage/core`: Zod 4 schema, validator, id-addressed patch engine, integer tick timebase | Strict, declarative data (no code execution), exact frame times, atomic edits |
| Editing operations | `@layerstage/edits`: add, duplicate, split, animate, storyboard | One implementation shared by the editor UI and the MCP server |
| Agents | `@layerstage/agents`: ACP client (official SDK, Apache-2.0) and agent registry | Runs the person's own agent with their own sign-in |
| Rendering | `@layerstage/render`: one Canvas 2D painter used by the preview and the exporter | What you see in the editor is what gets exported |
| Local engine | `@layerstage/engine`: Skia via `@napi-rs/canvas` (MIT, prebuilt for Win/macOS/Linux) plus FFmpeg as a child process | Fast CPU rendering with no browser or GPU needed; ~3.8 ms per 1080×1920 frame measured |
| Desktop shell | Electron 45 + electron-vite + React 19 + Zustand; installers by electron-builder | One code base for Windows, macOS and Linux with the same Chromium everywhere; sandboxed renderer; utility process for exports. Plain-language explanation in [docs/PLATFORMS.md](docs/PLATFORMS.md) |
| Agent integration | `@layerstage/mcp-server` on the official MCP TypeScript SDK v2 (stdio) | Negotiates 2026-07-28 and still serves 2025-era clients |
| Tests | Vitest (unit and integration), Playwright (UI end to end, Electron smoke) | 127 unit and integration tests, 36 UI end-to-end tests, 10 Electron app tests |
| Package manager | pnpm workspaces | Strict, fast, monorepo friendly |

## Quick start

Requirements: Node.js 22.12 or newer and pnpm (`corepack enable`).

```bash
pnpm install
pnpm build           # CLI, MCP server, desktop app and browser build
pnpm test            # unit and integration tests
pnpm test:e2e        # editor UI end-to-end tests (Playwright, Chromium)

pnpm dev             # desktop app (Electron)
pnpm dev:web         # same editor in a browser, in-memory, at http://localhost:5174
pnpm dist            # installer for the current OS into apps/desktop/release/
pnpm preview         # build and serve the browser preview at http://127.0.0.1:4180
pnpm demo:agent      # act as an agent over MCP: generate, check, edit and export a video
```

CLI:

```bash
pnpm layerstage validate examples/launch-kit
pnpm layerstage export examples/launch-kit -c poster            # PNG
pnpm layerstage export examples/launch-kit -c reel -f mp4       # H.264
pnpm layerstage export examples/launch-kit -c reel -f webm      # VP9
pnpm bench                                                # timings and memory
```

Exports go to `<project>/exports/` with a `.report.json` next to each file. The report records frame count, timings, peak memory and the FFmpeg build's version, configure flags and licence.

## Connect an AI agent

**In the installed app:** open **Settings → Connect agents** (or **Connect Claude** on the home screen). It checks what is installed, has a **Test** button that really starts the agent, and adds LayerStage to Claude Desktop, Claude Code or Codex with one click. **API keys** connects any OpenAI-compatible provider or a local model (base URL, key, model list), **MCP servers** connects your own voice, music and video generators (ElevenLabs, Higgsfield, ...), and **Skills** adds instructions every agent follows. **How it works** explains it all. Step-by-step guide: [docs/AGENTS.md](docs/AGENTS.md#connect-claude-step-by-step).

**From a checkout of this repository:**

```bash
pnpm build
node packages/mcp-server/dist/server.js --project examples/launch-kit
```

The repository includes a `.mcp.json` for Claude Code that starts the server on the example project. Setup for Codex, Gemini CLI, Cursor and GitHub Copilot is in [docs/MCP_SETUP.md](docs/MCP_SETUP.md). The agent skill is in [skills/layerstage/SKILL.md](skills/layerstage/SKILL.md).

## Repository layout

```
packages/core        project schema, validation, patches, time model, evaluation (pure TS, no I/O)
packages/edits       editing operations and the storyboard (editable video) generator
packages/agents      ACP client that runs Claude Code, Codex, Gemini CLI or Copilot with the MCP server attached
packages/render      Canvas 2D painter and hit testing (browser and Node)
packages/engine      project store (locking, atomic writes), PNG/MP4/WebM export, layerstage CLI
packages/mcp-server  stdio MCP server scoped to one project folder
apps/desktop         Electron editor (main, preload, React renderer) and its browser build
examples/launch-kit  example project: poster + reel sharing copy, brand tokens, fonts and logo
skills/layerstage          agent skill describing the project contract
docs/                architecture, platforms, releasing and auto-update, OpenFilm reference, specs (audit corrections), MCP setup, PoC results, research
```

## Licensing notes (not legal advice)

- LayerStage’s own source code is licensed under the [MIT License](LICENSE).
- Bundled fonts are SIL Open Font License 1.1 or Apache 2.0; their notices are in `examples/launch-kit/assets/*-OFL.txt`. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- The `ffmpeg-static` development dependency downloads a **GPL-3.0** FFmpeg build. It is used for local development and tests only and must not be shipped inside a closed-source installer. See [docs/specs/ENCODING_AND_LICENSING.md](docs/specs/ENCODING_AND_LICENSING.md).
- No GPL or AGPL application code and no AI model weights are used.
