# Security model (audit correction C5, with parts of C8)

## Threats considered

1. A project file (from an agent, a download or a colleague) tries to run code or read files.
2. An agent, through MCP, tries to read or write outside the project.
3. Two writers (the editor and an agent) corrupt or silently overwrite each other's edits.
4. The renderer process is compromised through content it displays.

## Controls in this prototype

| Control | Where | Tested |
|---|---|---|
| The project format is declarative data only. No code, script, HTML or URL nodes exist; unknown keys fail validation. | `packages/core/src/schema.ts` | `validate.test.ts`: "rejects code or scripts smuggled into a node" |
| Asset paths must match `assets/<file>`; every resolved path is checked against the project folder after `realpath`, so `..`, absolute paths and symlinks out of the folder are refused. | `packages/engine/src/paths.ts` | `store.test.ts`: "confines file access ... including through symlinks" |
| Asset files are content-addressed and hash-checked (`verifyAssets`). | `store.ts` | "detects asset files that were changed outside the app" |
| Writes take an exclusive lock, re-read, check `base_revision`, validate the whole result and replace the file atomically. | `store.ts` | concurrent-process test (3 processes × 10 edits, no loss); stale-writer conflict tests |
| MCP server is bound to one folder at start-up; no tool takes a path; exports use server-chosen names inside `exports/`. | `packages/mcp-server/src/tools.ts` | `mcp.test.ts`: "exports into the project's exports folder only" |
| Renderer: `contextIsolation`, `sandbox`, no `nodeIntegration`, CSP without remote scripts, navigation and new windows blocked, IPC accepted only from the app window. | `apps/desktop/src/main/index.ts`, `index.html` | Reviewed; not executed in CI (no display in the build sandbox) |
| Assets reach the renderer only through `layerstage-asset://project/assets/<file>` served from the open project. | `project-service.ts` | Reviewed |
| Missing media fails the export instead of producing a frame without it. | `renderer.ts` | `export.test.ts` |
| Exports run in an Electron utility process. | `project-service.ts` | Reviewed |

## Active content in future importers (not implemented)

When importers for HTML, React, Remotion or HyperFrames projects are added:

- Treat every imported project and every agent tool output as untrusted.
- Convert only a declared declarative subset to native nodes. Keep everything else as an opaque asset, flagged `flattened`, with a written conversion-loss report.
- If a runtime wrapper must execute imported code to capture frames, run it in a separate, sandboxed process with no network, read-only access to a copy of the project, a wall-clock timeout, memory and CPU limits, and an explicit user confirmation before first run. A self-declared "pure function of time" is never trusted.

## MCP transport and authorization (C8)

- v0.1 supports **stdio only**. The client launches the server, so there is no listening socket to protect.
- Authorization in the MCP 2026-07-28 specification is optional. When an HTTP transport with OAuth is used, the protected-resource-metadata requirements apply. A loopback HTTP transport is deferred until a client-compatible auth design exists; when added it must validate `Origin` and `Host`, use a per-session token, and negotiate the protocol version.
- The server is built on the MCP TypeScript SDK v2 `serveStdio`, which serves both 2026-07-28 clients and 2025-era (initialize handshake) clients. Both paths are covered by tests.

## Known gaps

- Electron window hardening was not executed end to end here (no GUI available in the build sandbox).
- No code signing, auto-update or crash reporting yet.
- No per-agent permission levels (for example read-only agents). Every MCP client that can start the server can edit that one project.
