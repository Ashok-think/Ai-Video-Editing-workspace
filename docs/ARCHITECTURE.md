# Architecture (proof of concept)

## Principle

The **project folder is the source of truth**. Everything else (the desktop editor, the CLI, the MCP server used by agents) is a client that reads it and changes it only through one patch engine.

```
                         ┌──────────────────────────────────────────┐
                         │  project folder                          │
                         │  project.json   (schema aivw.project v1) │
                         │  assets/        fonts, images (immutable)│
                         │  exports/       PNG, MP4, WebM + reports │
                         └───────────────▲──────────────────────────┘
                                         │ lock file + atomic rename
                         ┌───────────────┴───────────────┐
                         │ @aivw/engine  ProjectStore     │
                         │ apply(patch): re-read, check   │
                         │ base_revision, validate, write │
                         └──▲───────────────▲──────────▲──┘
                            │               │          │
     ┌──────────────────────┴───┐  ┌────────┴──────┐  ┌┴─────────────────────┐
     │ Electron main process     │  │ aivw CLI      │  │ @aivw/mcp-server     │
     │ - folder watcher          │  │ validate,     │  │ stdio, one project   │
     │ - aivw-asset:// protocol  │  │ export, bench │  │ no path arguments    │
     │ - export utility process  │  └───────────────┘  └──────────▲───────────┘
     └──────▲───────────────────┘                                  │ MCP (2026-07-28
            │ narrow IPC bridge (contextIsolation, sandbox)        │  or 2025 era)
     ┌──────┴────────────────────┐                      ┌──────────┴───────────┐
     │ React renderer             │                      │ Codex, Claude Code,  │
     │ layers, canvas, inspector, │                      │ Gemini CLI, Cursor,  │
     │ timeline, undo/redo        │                      │ Copilot, ...         │
     └────────────────────────────┘                      └──────────────────────┘

  Shared by all of them:
  @aivw/core   schema, validator, patch engine, editability, tick time, evaluation
  @aivw/render paint(display list) → Canvas 2D (browser canvas or Skia in Node)
```

## Packages

| Package | Runs in | Responsibility |
|---|---|---|
| `@aivw/core` | anywhere | Schema (Zod), semantic validation, `applyPatch` (atomic, inverse, diff), `evaluateComposition` (display list at a tick), `computeEditability`, tick timebase |
| `@aivw/render` | browser and Node | `paintDisplayList`, text layout, image fit, hit testing |
| `@aivw/engine` | Node | `ProjectStore` (lock, atomic write, path confinement, content-addressed asset import), `LocalRenderer` (Skia), `exportPng`, `exportVideo`, FFmpeg discovery and licence report, CLI |
| `@aivw/mcp-server` | Node | MCP tools over stdio, scoped to one folder |
| `@aivw/desktop` | Electron | Main (project service, watcher, protocol, IPC), preload (bridge), renderer (editor UI), export worker |

## Data model in one paragraph

A project has `compositions[]`, each with `kind` (`image` or `video`), its own stage, and for video an exact frame rate and a duration in integer ticks. Nodes (`text`, `image`, `rect`) have stable, project-unique ids. Copy that should be the same everywhere lives in `variables`; colours and fonts live in `tokens`; files live in `assets`. Text nodes reference variables, styles reference tokens, so one patch updates every composition. Full spec: [specs/PROJECT_FORMAT.md](specs/PROJECT_FORMAT.md).

## Edit flow

1. A client reads the project and its `revision`.
2. It sends `{ base_revision, ops[] }`.
3. The store takes the lock, re-reads `project.json`, rejects with `conflict` if the revision moved, applies all ops to a copy, validates the whole result, then writes atomically.
4. The response carries the new revision, an inverse patch (undo) and a diff listing changed nodes, variables, tokens and `affected_compositions`.
5. The desktop main process watches the folder; when another process (the MCP server) writes, the editor receives the new project and shows a notice.

## Rendering flow

`evaluateComposition(project, id, tick)` resolves tokens, variables and fonts, samples keyframes and timing, and returns a flat display list. The painter draws it. The editor paints into a browser canvas; the exporter paints into a Skia canvas and streams raw RGBA frames to FFmpeg at exact tick times (`frame × ticksPerFrame`). Fonts are always project files registered under deterministic aliases, so the preview and export use the same glyphs.

## Process and security model

See [specs/SECURITY.md](specs/SECURITY.md). In short: the renderer is sandboxed with no Node access, assets are served only from the open project's `assets/` folder, exports run in a separate utility process, the MCP server accepts no file paths, and the project format contains no executable code.

## What is intentionally missing

AI layer extraction, OCR, audio, PSD/ORA, OpenFilm/Remotion/HyperFrames import, components with overrides, collaboration, cloud anything. The order in which to add them is in [POC_RESULTS.md](POC_RESULTS.md).
