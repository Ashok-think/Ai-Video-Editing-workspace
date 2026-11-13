# AI Video Editing Workspace (working title: AIVW)

A local-first desktop workspace where an AI agent and a person edit the **same** structured image and video project, element by element, and render it on their own computer.

This repository is the **thin proof of concept** defined in section 5 of the independent audit ([docs/research/INDEPENDENT_AUDIT.md](docs/research/INDEPENDENT_AUDIT.md)). It is not the full product. AI decomposition of flat images and videos is deliberately **not** included yet.

![Poster composition in the editor](docs/images/editor-poster.png)
![Reel composition with timeline](docs/images/editor-reel.png)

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
| Image-to-layers, OCR, object cut-outs, video decomposition | **Not started** (next stage per the audit) | |
| Running the packaged Electron app on Windows and macOS laptops | **Not yet verified** (see [docs/POC_RESULTS.md](docs/POC_RESULTS.md)) | |

## Stack and why

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript everywhere (TS 7) | One project model shared by the editor, the exporter and the MCP server |
| Project model | `@aivw/core`: Zod 4 schema, validator, id-addressed patch engine, integer tick timebase | Strict, declarative data (no code execution), exact frame times, atomic edits |
| Rendering | `@aivw/render`: one Canvas 2D painter used by the preview and the exporter | What you see in the editor is what gets exported |
| Local engine | `@aivw/engine`: Skia via `@napi-rs/canvas` (MIT, prebuilt for Win/macOS/Linux) plus FFmpeg as a child process | Fast CPU rendering with no browser or GPU needed; ~3.8 ms per 1080×1920 frame measured |
| Desktop shell | Electron 45 + electron-vite + React 19 + Zustand | Same Chromium on every OS, sandboxed renderer, utility process for exports |
| Agent integration | `@aivw/mcp-server` on the official MCP TypeScript SDK v2 (stdio) | Negotiates 2026-07-28 and still serves 2025-era clients |
| Tests | Vitest (unit and integration), Playwright (UI end to end) | 73 unit and integration tests plus 10 end-to-end tests |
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
```

CLI:

```bash
pnpm aivw validate examples/launch-kit
pnpm aivw export examples/launch-kit -c poster            # PNG
pnpm aivw export examples/launch-kit -c reel -f mp4       # H.264
pnpm aivw export examples/launch-kit -c reel -f webm      # VP9
pnpm bench                                                # timings and memory
```

Exports go to `<project>/exports/` with a `.report.json` next to each file. The report records frame count, timings, peak memory and the FFmpeg build's version, configure flags and licence.

## Connect an AI agent

```bash
pnpm build
node packages/mcp-server/dist/server.js --project examples/launch-kit
```

The repository includes a `.mcp.json` for Claude Code that starts the server on the example project. Setup for Codex, Gemini CLI, Cursor and GitHub Copilot is in [docs/MCP_SETUP.md](docs/MCP_SETUP.md). The agent skill is in [skills/aivw/SKILL.md](skills/aivw/SKILL.md).

## Repository layout

```
packages/core        project schema, validation, patches, time model, evaluation (pure TS, no I/O)
packages/render      Canvas 2D painter and hit testing (browser and Node)
packages/engine      project store (locking, atomic writes), PNG/MP4/WebM export, aivw CLI
packages/mcp-server  stdio MCP server scoped to one project folder
apps/desktop         Electron editor (main, preload, React renderer) and its browser build
examples/launch-kit  example project: poster + reel sharing copy, brand tokens, fonts and logo
skills/aivw          agent skill describing the project contract
docs/                architecture, specs (audit corrections), MCP setup, PoC results, research
```

## Licensing notes (not legal advice)

- No licence has been chosen for this repository's own code yet; treat it as proprietary until one is added.
- Bundled fonts are SIL Open Font License 1.1; their notices are in `examples/launch-kit/assets/*-OFL.txt`. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- The `ffmpeg-static` development dependency downloads a **GPL-3.0** FFmpeg build. It is used for local development and tests only and must not be shipped inside a closed-source installer. See [docs/specs/ENCODING_AND_LICENSING.md](docs/specs/ENCODING_AND_LICENSING.md).
- No GPL or AGPL application code and no AI model weights are used.
