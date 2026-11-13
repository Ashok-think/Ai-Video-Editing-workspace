# MCP AND AGENT INTEGRATION

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (PL-xx, TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md, which holds the URL for each ID.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Nothing here was built or run. No client was started; every install claim comes from the vendor's documentation text as fetched on the retrieval date. Client docs change fast: re-check before shipping.

## 0. Bottom line

1. **RECOMMENDATION:** Ship **one MCP server inside the desktop app** that exposes about 25 coarse, id-addressed tools plus one generic `project.apply_patch`. Offer **two connection paths**: Streamable HTTP on `127.0.0.1` with a bearer token (clients that support URLs) and a **stdio shim** (clients that launch commands; also the most compatible path). This is the same shape WeftCut ships today (PL-28, PL-37).
2. **Spec state (VERIFIED):** the latest MCP specification on modelcontextprotocol.io is **2026-07-28**; it is stateless (no `initialize` handshake, no `Mcp-Session-Id`), standardises two transports (stdio and Streamable HTTP), and lists HTTP+SSE as deprecated (PL-09). The previous revision is 2025-11-25 (PL-10). WeftCut's docs still describe `initialize` and `Mcp-Session-Id` sessions (PL-37), so it targets the older model. **Client uptake of 2026-07-28 is UNVERIFIED.** RECOMMENDATION: use the official TypeScript SDK (`@modelcontextprotocol/sdk` 1.32.2, `@modelcontextprotocol/server` and `client` 2.4.0 on npm, PL-01), and do **not** depend on protocol sessions for project state; use explicit handles in tool arguments, which is what the new revision itself recommends (PL-09, SEP-2567 text).
3. **Agents and the app edit one canonical project** through a revision-checked patch API (section 7). The app UI is just another client of the same core.
4. **Remote or cloud agents never reach the filesystem.** They reach a **relay** over an outbound-only connection with scoped, expiring capability tokens and project handles, no raw paths (section 8).
5. **OpenFilm has no MCP server** (re-verified today, section 2).

## 1. Specification facts that drive the design

| # | Fact | Label | Source |
|---|---|---|---|
| M1 | Latest spec revision: 2026-07-28. Key change: remove protocol-level sessions and `Mcp-Session-Id`; remove the `initialize` handshake; every request carries protocol version and client capabilities in `_meta`; servers MUST implement `server/discover`; servers that need cross-call state use "explicit, server-minted handles passed as ordinary tool arguments" | VERIFIED | PL-09 |
| M2 | Standard transports: stdio (newline-delimited JSON-RPC over a client-launched subprocess) and Streamable HTTP (each message an HTTP POST to one endpoint; replies as JSON or request-scoped SSE) | VERIFIED | PL-09 |
| M3 | HTTP+SSE transport is in the Deprecated registry (deprecated in 2025-03-26, reclassified under SEP-2596); Roots, Sampling, Logging deprecated in 2026-07-28; Dynamic Client Registration deprecated in favour of Client ID Metadata Documents | VERIFIED | PL-09 |
| M4 | Local HTTP servers: "MUST validate the Origin header on all incoming connections to prevent DNS rebinding attacks"; invalid Origin gets HTTP 403; "SHOULD bind only to localhost (127.0.0.1) rather than all network interfaces (0.0.0.0)" | VERIFIED (same text in 2025-11-25 and 2026-07-28) | PL-09, PL-10 |
| M5 | Authorization (HTTP): MCP servers MUST implement OAuth 2.0 Protected Resource Metadata (RFC 9728); clients and authorization servers SHOULD support OAuth Client ID Metadata Documents; PKCE and the `resource` parameter are used; clients record the authorization server `issuer` and check `iss` per RFC 9207 | VERIFIED | PL-09 |
| M6 | stdio implementations "SHOULD NOT follow" the HTTP authorization spec (credentials come from the environment) | VERIFIED (2025-11-25 text) | PL-10 |
| M7 | Security best practices page covers: confused deputy, token passthrough ("anti-pattern"), SSRF, session hijacking, local MCP server compromise, scope minimisation | VERIFIED (section headings read; full text not summarised) | PL-11 |
| M8 | Official MCP Registry is in preview; "breaking changes or data resets" possible; entries list `remotes` of type `streamable-http` | VERIFIED | PL-20 |

RECOMMENDATION (derived):
- Do not use SSE-only endpoints. Offer stdio and Streamable HTTP only.
- Reject any request whose `Origin` is present and not on an allow-list (none for local clients, since non-browser clients send no `Origin`). WeftCut leaves `Origin` unrestricted "for non-browser clients" and relies on loopback bind plus bearer (PL-37). Our stricter rule: **if an Origin header is present, reject it**, because a browser page should never talk to this server.
- Also validate the `Host` header against `127.0.0.1:<port>` and `localhost:<port>` (ASSUMPTION: standard DNS-rebinding defence, not stated in the pages as read).
- Random high port per launch, written to a `0600` auth file; random 32-byte token; rotate on demand. This matches WeftCut's verified approach (32-byte random hex bearer, `0600`, rotation keeps the same port, PL-37).

## 2. Re-verification of prior claims about OpenFilm and HyperFrames

| Ref | Claim being checked | Method | Result | Label | Source |
|---|---|---|---|---|---|
| PS-06 | OpenFilm has no MCP server of its own | (a) read `openfilm` 0.3.2 npm tarball; (b) downloaded the repo tarball (codeload, main) and grepped; (c) GitHub issue search `repo:openfilm/openfilm mcp` | (a) 0.3.2 `package.json` has no MCP SDK dependency, no `mcp` bin; `bin` is only `openfilm`. (b) `modelcontextprotocol`/`mcpServers` strings appear only in the Electron desktop app's code for **hosting other agents** (`agents.mjs`, `agent-skills.mjs`, `environment.mjs`, chat UI), where the desktop passes the user's own MCP servers through to Claude Code or Codex. No server implementation. (c) 12 issues match "mcp": #408 "Desktop: an MCP server named with underscores still names its tools", #303 (46 item defect list, includes "MCP tools missing"), #143 "keyless web research with Parallel Search MCP", others are version PRs or agent issues. None is an OpenFilm MCP server. npm search `openfilm mcp` returns no OpenFilm MCP package. | **VERIFIED: no OpenFilm MCP server as of 0.3.2 / main on 2026-11-10** | PL-21 |
| PS-04 | OpenFilm name and logo excluded from MIT grant (TRADEMARK.md) | Read `TRADEMARK.md` from the 0.3.2 tarball and from the repo main tarball (byte-identical) | Says code is MIT, "The license covers the code, not the OpenFilm name and logo". Allowed: "made with OpenFilm", "works with OpenFilm", "for the OpenFilm format", forking and keeping the name while upstreaming. Not allowed without permission: naming a modified version, product, hosted service or company "OpenFilm" or confusingly similar; using the logo; suggesting endorsement; using "openfilm" in a domain, package or account name "in a way that looks official" | **VERIFIED** (supersedes PS-04 "UNVERIFIED today") | PL-22 |
| PS-05 | OpenFilm desktop installer bundles static GPL-3.0 FFmpeg | Read `apps/desktop/src/ffmpeg-runtime.mjs` from the repo tarball | Header comment: the installer brings its own ffmpeg/ffprobe (`scripts/release.mjs` puts them in app resources `runtime/ffmpeg`, with their licence); "Static builds (GPL-3.0, as published)"; macOS: Shaka project build n8.1.2-1; Windows: gyan.dev essentials 9.0.2; each pinned by SHA-256. A from-source build downloads them on first use if none is on PATH | **VERIFIED from source (the installer binaries themselves were not downloaded or inspected)** | PL-23 |
| PS-08 | HyperFrames scoped npm packages lack a licence field | npm registry `latest` for each package; extracted `@hyperframes/core` 0.9.28 tarball | Registry `license` is **null** for `@hyperframes/core`, `/player`, `/producer`, `/engine`, `/studio`, `/sdk`, `/shader-transitions`, `/aws-lambda`, `/gcp-cloud-run`, `/inspector`. `@hyperframes/share` is Apache-2.0 and unscoped `hyperframes` is Apache-2.0. The `@hyperframes/core` tarball contains a `LICENSE` file whose text is the Apache License 2.0, but `package.json` has no `license` field. Repo `heygen-com/hyperframes` LICENSE is Apache-2.0 | **VERIFIED** (the claim holds; mitigated by the LICENSE file in the tarball and the repo licence) | PL-24 |
| PS-03 | OpenFilm npm latest | `registry.npmjs.org/openfilm` | 0.3.2 latest, MIT, versions 0.2.6 to 0.3.2 listed; GitHub release v0.3.2 (assets include `OpenFilm-0.3.2-arm64-mac.zip`, `latest-win-x64.yml`) | VERIFIED | PL-21 |

Notes:
- OpenFilm desktop's `package.json` pins `electron ^44.4.0` and `electron-builder 26.15.3` (VERIFIED, PL-23).
- OpenFilm's CLI depends on `playwright-core` (Apache-2.0), which downloads headless Chromium on first use (VERIFIED, PL-22 via THIRD_PARTY_NOTICES).

## 3. Client install mechanisms (from official docs, fetched 2026-11-10)

### 3.1 Summary matrix

| Client | CLI to add | Config file(s) | Transports documented | Auth documented | Packaging for distribution | Source |
|---|---|---|---|---|---|---|
| **OpenAI Codex** (`@openai/codex` 0.167.0 on npm, Apache-2.0, PL-01) | `codex mcp add <name> --env K=V -- <stdio command>`; `codex mcp add example --url https://... --oauth-client-id <id>`; `codex mcp list`; `codex mcp login <name>` (`--no-browser` for headless) | `~/.codex/config.toml`; project `.codex/config.toml` (trusted projects only); table `[mcp_servers.<name>]` | stdio (`command`, `args`, `env`, `env_vars`, `cwd`); Streamable HTTP (url) | `bearer_token_env_var` (env var name, sent as `Authorization`); OAuth via `codex mcp login`, optional static `oauth.client_id`/`client_secret` | Skills: directory with `SKILL.md` (required `name` and `description`) scanned from `.agents/skills` up to repo root, plus user/admin/system locations. Plugins: root `plugin.json` (portable Agent Plugins package), with `.codex-plugin/plugin.json` still supported as compatibility fallback; local and repo marketplaces; can package an MCP connection plus skills | PL-12, PL-13 |
| **Claude Code** | `claude mcp add --transport http <name> <url>`; `claude mcp add --transport stdio <name> -- <cmd> [args]` (`--env K=V`, `--scope`); `claude mcp add-json`; `claude mcp add --transport sse` only for old servers | `.mcp.json` (project scope), `~/.claude.json` (user and local scope); env var expansion in `.mcp.json`; JSON `type` field accepts `streamable-http` as alias of `http`; an entry with `url` but no `type` is a config error (read as stdio and skipped) | stdio, http (Streamable HTTP), ws, sse (docs: "The SSE ... transport is deprecated") | headers, `headersHelper`, OAuth for HTTP servers; WebSocket is header-only | Plugins: `/plugin install <name>@<marketplace>`; `/plugin marketplace add anthropics/claude-plugins-official`; plugin-provided MCP servers; skills are `SKILL.md` files with instructions; Claude Desktop installs `.mcpb` bundles | PL-14, PL-19 |
| **Gemini CLI** (`@google/gemini-cli` 0.67.0 on npm, Apache-2.0, PL-01) | `gemini mcp add [options] <name> <commandOrUrl> [args...]` with `-s/--scope user|project` (default project), `-t/--transport stdio|sse|http` (default stdio), `-e`, `-H/--header`, `--timeout`, `--trust`, `--include-tools`, `--exclude-tools` | `settings.json` key `mcpServers`: `command`, `args`, `url` (SSE endpoint), `httpUrl` (HTTP streaming endpoint), `headers`, `timeout`, `trust`, `includeTools`, `excludeTools` | stdio, SSE, Streamable HTTP | headers; docs list "OAuth support for remote MCP servers" | Extensions (`gemini-extension.json`, optional `GEMINI.md`) can bundle commands and MCP servers; extension gallery exists | PL-15 |
| **Cursor** | "Add to Cursor" one-click, Cursor Marketplace plugins, cursor.directory | `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global); stdio entry: `command`, `args`, `env`; remote entry: `url`, `headers`; `${workspaceFolder}`-style interpolation | stdio, SSE, Streamable HTTP (table in docs) | OAuth with dynamic client registration or static `auth: { CLIENT_ID, CLIENT_SECRET, scopes }`; fixed redirect URLs `https://www.cursor.com/agents/mcp/oauth/callback` and `http://localhost:8787/callback`; `envFile` for stdio only | Rules: `.cursor/rules/*.mdc`; `AGENTS.md` accepted as a simple alternative; extension API for programmatic MCP registration | PL-16 |
| **GitHub Copilot in VS Code** | Guided "Add MCP server" flow; GitHub MCP Registry (public preview) | Workspace-root `.mcp.json` when `chat.mcp.workspaceRootConfig.enabled` (experimental); `.vscode/mcp.json` and user-profile `mcp.json` (labelled deprecated in the guided flow); VS Code format uses top-level `servers` and `inputs` (for example `promptString`), portable files use top-level `mcpServers`; global Copilot config `$COPILOT_HOME/mcp-config.json` or `~/.copilot/mcp-config.json` | stdio, HTTP (per VS Code reference; details not re-read) | Input variables for secrets in the VS Code format; portable configs do not support input variables | Org and enterprise policy "MCP servers in Copilot" is **disabled by default** for Business and Enterprise plans; org can enforce a private MCP registry | PL-17, PL-18 |
| **GitHub Copilot CLI** (`@github/copilot` 1.0.108 on npm; licence field "SEE LICENSE IN LICENSE.md", so not an OSI licence by metadata, PL-01) | `copilot mcp add ...` (non-interactive), `/mcp add` (interactive form) | `~/.copilot/mcp-config.json`; project `.mcp.json` and `.github/mcp.json` (CLI walks from cwd up to the repo root); `mcpServers` object or bare top-level server map | stdio, HTTP | per server config | not researched | PL-18 |
| **Claude Desktop** | Open a `.mcpb` file (one-click install dialog) | `claude_desktop_config.json` for manual `mcpServers` entries (SynthCut documents this path, PL-27) | stdio (local bundles) | env/config fields from `manifest.json` | **MCPB**: zip with `manifest.json` (`manifest_version` 0.3 in the spec as read; `server.type` is `node`, `python` or `binary`); CLI `@anthropic-ai/mcpb` 2.1.2: `mcpb init`, `mcpb pack`; renamed from DXT (`.dxt` to `.mcpb`) | PL-19 |
| **Other MCP clients** | via the official **MCP Registry** (preview) and `server.json` | Scumble ships `server.json` and an `mcpb/` folder (PL-30); FableCut publishes to the official registry and Glama (PL-26) | any | | Registry entries list `remotes` of type `streamable-http` | PL-20 |

### 3.2 What this means for installation UX (RECOMMENDATION)

1. **Do not make users hand-edit JSON/TOML.** Add a **Connect agent** panel (WeftCut does: "Connect agent" shows snippets per client, rotation, and fault states, PL-37). It should render, per client, the exact command or file snippet:
   - Codex: `codex mcp add <app> -- <path-to-shim>` or a `[mcp_servers.<app>]` TOML block (stdio, no token in the file).
   - Claude Code: `claude mcp add --transport stdio <app> -- <path-to-shim>` or an `.mcp.json` entry.
   - Gemini CLI: `gemini mcp add <app> <path-to-shim>` (default transport stdio) or a `settings.json` entry.
   - Cursor: `.cursor/mcp.json` entry plus an "Add to Cursor" deeplink (deeplink format not captured from the page: UNVERIFIED).
   - VS Code Copilot / Copilot CLI: `mcpServers` entry for `~/.copilot/mcp-config.json` and a `servers` entry for the VS Code format.
   - Claude Desktop: a `.mcpb` file attached to every release (Scumble does this, PL-30).
2. **Prefer stdio via a shim for local clients.** Every client above documents stdio. It needs no token in the config file (the shim reads the live port and token from `<userData>/mcp_auth.json` on each connect, so port re-picks and token rotation self-heal; verified design in PL-37). Offer direct HTTP (URL + `Authorization: Bearer`) as the advanced path (Codex `bearer_token_env_var`, Claude `--header`, Gemini `-H`, Cursor `headers`).
3. **Ship skills next to the server.** A `SKILL.md` (Codex format verified, PL-13; Claude skills use `SKILL.md`, PL-14) that teaches the agent the editing workflow ("inspect, patch, run checks, export") is what makes the tools usable. OpenFilm ships a manual that "teaches your coding agent" (package description, PL-21); WeftCut and FableCut ship `skills/` folders and register skills on install (PL-26, PL-28).
4. **Also ship `AGENTS.md`/`CLAUDE.md`** in project templates; both files exist in OpenFilm, WeftCut, FableCut, Kokon and others (VERIFIED existence in tarballs, PL-23, PL-26, PL-28, PL-29). Whether each CLI reads them automatically was not re-verified for every client; Cursor documents `AGENTS.md` support (PL-16).
5. **Publish** to the official MCP Registry (preview) once the stdio package exists as an npm or MCPB artifact (PL-20), and keep a plugin manifest for Codex and Claude Code marketplaces later.
6. **Generate configs from one template** and test them in CI against each client's file schema; the formats differ in small, breaking ways (for example Claude's missing `type`, VS Code `servers` vs portable `mcpServers`, Gemini `url` = SSE vs `httpUrl` = HTTP).

## 4. Transports and when to use which

| Path | Use for | Pros | Cons | Label |
|---|---|---|---|---|
| **stdio shim** launched by the agent | Default for Codex, Claude Code, Gemini CLI, Cursor, Copilot, Claude Desktop | Works with every client; no network listener exposure to the agent config; token never in config | Needs the desktop app running (shim reports `launch_app` and status when it is not; WeftCut does this, PL-37); one process per client | VERIFIED (client support); RECOMMENDATION |
| **Streamable HTTP on 127.0.0.1:port/mcp** | Multiple agents at once, IDE plug-ins, scripts | One server, many clients; progress and list-changed notifications | Port and token change per launch unless the shim indirection is used; DNS-rebinding and local-malware surface (M4, M7) | VERIFIED (spec); RECOMMENDATION |
| **SSE (legacy)** | Never for new work | Only to talk to old clients | Deprecated (M3); Claude Code tries HTTP first and falls back to SSE (PL-14) | VERIFIED |
| **WebSocket** | Not needed | Claude Code supports `ws` (PL-14) | Not a standard MCP transport in the spec as read | VERIFIED (client), not recommended |
| **Remote relay (Streamable HTTP, OAuth)** | Cloud and remote agents (section 8) | No inbound port on the user's machine | Needs a hosted relay we operate | RECOMMENDATION |

Localhost HTTP threats to design against (RECOMMENDATION, informed by M4 and M7):
- **DNS rebinding / drive-by from a web page:** loopback bind, Host and Origin validation, bearer token required on every request, no CORS headers.
- **Other local users or malware:** token file mode `0600` on POSIX; Windows ACL equivalent (WeftCut notes Windows maps `0600` approximately, PL-37); per-session keys optional.
- **Port squatting:** if the preferred port is taken, pick another and update the auth file (WeftCut: "an occupied port ..." handled, PL-37).
- **Prompt injection via media:** text recognised by OCR in an imported image, subtitles, file names and metadata are **untrusted input**. Return them to the agent as data fields with a `untrusted: true` marker and never as instructions. (HYPOTHESIS: injection through media content is a realistic attack for an editing tool; no incident was verified.)
- **Confused deputy and token passthrough:** the relay must never forward a client's token to another service (M7).

## 5. Authentication design

| Context | Mechanism | Label |
|---|---|---|
| Local stdio | None on the wire; the OS user boundary is the trust boundary. The shim obtains a session credential from the auth file | RECOMMENDATION; consistent with M6 |
| Local HTTP | `Authorization: Bearer <32-byte random>`; rotate on demand; never log | RECOMMENDATION; matches WeftCut (PL-37) |
| Remote relay | OAuth 2.1 style per MCP authorization: the relay is the protected resource, publishes Protected Resource Metadata (RFC 9728), accepts PKCE and `resource` indicators, validates audience, supports Client ID Metadata Documents; do not rely on Dynamic Client Registration (deprecated, M3, M5) | RECOMMENDATION grounded in VERIFIED spec text |
| Per-agent identity | Every request is tagged with the client name declared by the client (WeftCut records `Agent { client }`, PL-37) and an **agent grant id** | RECOMMENDATION |
| Client-specific | Codex `bearer_token_env_var` and `codex mcp login`; Claude headers or OAuth; Gemini `-H`; Cursor static OAuth block (PL-12, PL-14, PL-15, PL-16) | VERIFIED |

## 6. Proposed tool list

Design rules (RECOMMENDATION):
- **Coarse, id-addressed tools.** Competitors expose 85 to 118 tools (SynthCut README now says 94 MCP tools, CM-07 recorded 85; Scumble 118 tools, PL-27, PL-30). HYPOTHESIS: very large tool lists cost agent context and hurt tool selection; no measurement was made. Keep about 25 tools, with `project.apply_patch` as the escape hatch for anything not covered.
- Every mutating tool takes `project_id` (a handle, never a path), `base_revision`, optional `idempotency_key`, and returns `new_revision`, `changed_ids`, `warnings`, `level_changes` (Native / AI Reconstructed / Flattened transitions).
- Every read tool returns **ids, bounding boxes, text, level, and provenance**, never pixel dumps, unless asked for a preview image.
- Every long-running tool returns a `job_id`; `job.status { wait_s <= 60 }` blocks like WeftCut's `get_export_status` (PL-37).
- Tool annotations: mark read-only vs destructive vs open-world so clients can gate approvals (ASSUMPTION: annotation support differs per client; not verified here).

| # | Tool | Purpose (mission item) | Key arguments | Returns | Mutates | Notes |
|---|---|---|---|---|---|---|
| 1 | `project.list` / `project.open` / `project.create` | Open or create a project, get a handle | `name`, `template`, `size`, `fps`, `duration_s` | `project_id`, `revision`, summary | create | Handles only; no paths |
| 2 | `project.get` | Read scene graph slice | `project_id`, `select` (ids, types, time range), `depth` | nodes with ids, boxes, text, level, provenance | no | Pagination required |
| 3 | `project.apply_patch` | Generic id-addressed edits | `base_revision`, `ops[]` (set, add, remove, move, reorder) | revision, per-op result | yes | Core of section 7 |
| 4 | `image.create_editable` | **Create editable image**: agent writes a structured design (Case A) | `canvas`, `elements[]` (text, shape, image ref, group) or `brief` | `project_id`, elements at Level 1 | yes | Level 1 Native |
| 5 | `video.create_composition` | **Create editable video composition** | `canvas`, `fps`, `tracks[]`, `clips[]`, `animations[]` | `project_id`, timeline | yes | Level 1; can import OpenFilm or HyperFrames dialect |
| 6 | `asset.import` | **Import media** | `source` (user-granted `grant_id` + relative path, or `upload_ref`), `kind`, `copy` | `asset_id`, probe info, proxy job | yes | Never an absolute path from the agent |
| 7 | `image.split_layers` | **Split image into layers** (Case B) | `asset_id` or `element_id`, `mode` (fast_cpu, balanced, best), `max_layers` | `job_id`; later layers with level 2, confidence, invented-pixel mask | yes | Local model or remote fallback; see PERFORMANCE_AND_HARDWARE.md |
| 8 | `video.decompose` | **Decompose video** into tracks (subject matte, background plate, text, audio stems) | `asset_id`, `range`, `targets[]`, `quality` | `job_id`; elements at Level 2/3 | yes | Heavy; chunked and resumable |
| 9 | `select.objects` | **Select objects** by point, box, text prompt, or existing id | `target`, `prompt` or `points[]`, `time` | `selection_id`, mask ref, bbox, candidates ranked | no (derived cache) | SAM 2.1 class models |
| 10 | `text.edit` | **Edit text** | `element_id`, `text`, `range`, `style` | revision | yes | Elevates OCR text to Level 1 only after confirm (see UNIFIED_LAYER_ENGINE.md rules) |
| 11 | `text.set_font` | **Change fonts** | `element_id`, `family`, `weight`, `size`, `fallback` | revision, `font_resolution` (exact, substitute, missing) | yes | Font identification has no verified open model (TE-16); suggest, do not claim |
| 12 | `element.transform` | **Move elements** | `element_id`, `x,y,w,h,rotate,anchor,z` | revision | yes | Batched form accepts many ids |
| 13 | `background.replace` | **Replace backgrounds** | `target` (scene, element), `with` (asset, color, generated prompt), `inpaint` | `job_id` or revision | yes | Needs matting + inpainting (TE-07, TE-10) |
| 14 | `character.edit` | **Edit characters** (pose, expression, outfit, identity-preserving changes) | `element_id` or `selection_id`, `instruction`, `reference_asset_ids[]` | `job_id`; new Level 2 element | yes | Highest risk; only through remote or power-pack models; always shows provenance |
| 15 | `animation.add` | **Add animations** | `element_id`, `preset` or `keyframes[]`, `start`, `duration`, `easing` | revision | yes | Presets map to the scene graph, exported as CSS/GSAP/Remotion |
| 16 | `audio.add_sfx` | **Add SFX** | `track_id`, `at`, `asset_id` or `query` or `prompt`, `gain`, `duck_under` | revision, `asset_id` | yes | Library search or generation; record licence of each asset |
| 17 | `timeline.modify` | **Modify timeline** | `op` (split, trim, ripple_delete, move, reorder, speed, link), `clip_id`, times | revision | yes | Frame-exact, rational time |
| 18 | `quality.run_checks` | **Run quality checks** | `scope`, `checks[]` (text_overflow, safe_area, contrast, missing_fonts, missing_assets, audio_loudness, black_frames, dropped_frames, level_report, licence_report) | findings with ids and suggested patches | no | Read-only; returns patches the agent may apply |
| 19 | `project.save` | **Save** | `message`, `checkpoint: bool` | `revision`, `checkpoint_id` | yes | Flushes the patch log; creates a named checkpoint |
| 20 | `project.history` / `project.restore` | List, diff, revert | `from`, `to`, `checkpoint_id` | diffs | restore | Subject to the history lock (section 7.4) |
| 21 | `export.start` | **Export** (mp4, webm, png, svg, psd, pptx, zip, OpenFilm, HyperFrames, Remotion) | `format`, `range`, `preset` | `job_id` | no | Reports Level 3 flattening in the output manifest |
| 22 | `job.status` / `job.cancel` | Poll or cancel any job | `job_id`, `wait_s` | state, progress, result refs | no | |
| 23 | `preview.render` | Return a still or short clip for the agent to inspect | `time`, `scale`, `region` | image content or asset ref | no | Cheap vision loop for the agent |
| 24 | `session.begin` / `session.end` | Optional work session with history lock and checkpoint on entry | `lock: bool` | `session_id` | yes | WeftCut's `begin_agent_session` analogue (PL-37) |
| 25 | `capabilities.get` | What this machine can do now | none | tiers, installed models, GPU, disabled tools, license-gated features | no | Lets the agent choose `mode` safely |

Mapping check against the mission list: create editable image (4), create editable video composition (5), import media (6), split image into layers (7), decompose video (8), select objects (9), edit text (10), change fonts (11), move elements (12), replace backgrounds (13), edit characters (14), add animations (15), add SFX (16), modify timeline (17), run quality checks (18), save (19), export (21). All covered.

Resources and prompts (RECOMMENDATION): expose `project://{id}/tracks`, `/assets`, `/history`, `/session` as MCP resources (WeftCut publishes `project://tracks`, `project://settings`, `project://session`, PL-37) and a few prompts ("restyle this slide deck", "cut this interview to 60 s"). Roots and Sampling are deprecated in the latest spec (M3), so do not depend on them.

## 7. One canonical project for agents and the app

### 7.1 Model
- A single **project core** process owns the scene graph and is the **only writer** (single-writer actor). The GUI and every MCP connection send commands to it. WeftCut uses the same pattern: "The single-writer actor serializes all mutations regardless of source; each tool call commits or rejects whole" (PL-37).
- Every element has a stable **UUID** (not an array index) and a level tag (Native, AI Reconstructed, Flattened) plus provenance (model, version, seed, source asset, confidence).
- Project state has a monotonically increasing **revision** (integer) and a content hash.

### 7.2 Patch API
```
project.apply_patch {
  project_id, base_revision, idempotency_key, author: {kind:"agent"|"user", client, grant_id},
  ops: [
    {op:"set",    id:"el_81", path:"/text/content", value:"Sale ends Friday"},
    {op:"set",    id:"el_81", path:"/style/font", value:{family:"Inter", weight:700}},
    {op:"move",   id:"el_82", to:{x:120,y:64}},
    {op:"add",    parent:"tr_2", node:{type:"image", asset:"as_17", box:{...}}},
    {op:"remove", id:"el_90"}
  ],
  expect: { level_not_lower_than: "AI_RECONSTRUCTED" }   // optional invariant
}
=> { new_revision: 143, changed_ids:[...], results:[...], warnings:[...] }
```
Rules (RECOMMENDATION):
1. **All-or-nothing** per call, as WeftCut does ("each tool call commits or rejects whole", PL-37).
2. **Id-addressed**, not path-addressed, so inserts by another actor do not shift targets.
3. **Idempotency keys** make retries safe when a client disconnects.
4. Ops are validated against the schema and invariants (element exists, time ranges valid, fonts resolvable, level never silently improves).

### 7.3 Versioning and conflicts
| Situation | Behaviour |
|---|---|
| `base_revision` equals current | Apply |
| `base_revision` older, and no touched id changed since | **Auto-rebase** (non-overlapping edits merge) |
| `base_revision` older, and a touched id changed | Reject with `conflict { ids, current_values, yours, theirs, suggested_rebase_patch }`; the agent re-reads and retries (WeftCut: "a conflicting commit fails its invariants and the agent re-reads and retries", PL-37) |
| User drag in the UI while an agent patches the same element | Last committed wins by revision order; the loser gets `conflict`; the UI shows an "agent edited this" marker and one-click undo |
| Long jobs (decompose, split) | Job result is applied as a patch against the revision at **job start**; if its target ids changed, result is held as a **proposal** the user or agent must merge |
| Crash or restart | Replay patch log from last checkpoint |

Version history: every committed patch is recorded with author (user or agent client name), timestamp and inverse patch for undo; named **checkpoints** on `project.save`. OpenFilm stores versions in git and has a 3-way merge (PS-14, VERIFIED for 0.3.1); WeftCut records every edit as `Agent {client}` or `User` in history and checkpoints (PL-37). RECOMMENDATION: adopt the author tagging; skip git as the live store, but export a git-friendly folder layout.

### 7.4 Locking
- Prefer **optimistic concurrency** over locks. WeftCut chose "No edit locks or per-agent state" for edits, plus a **history lock** while an agent work session is active so a user's or other agent's `undo` cannot undo an agent mid-task (`HistoryLocked` error names the holder; session ends on close, timeout, or user Unlock) (PL-37). RECOMMENDATION: copy this.
- Add **soft element leases** (optional, 30 s TTL) for text elements being typed in by the user, so agents get a `busy` warning instead of clobbering a cursor. HYPOTHESIS: needed for realtime co-editing; not needed for MVP.
- Reap abandoned sessions (WeftCut reaps after 90 s of no stream or 30 min idle, PL-37; values are their defaults, not requirements).
- Because the 2026-07-28 spec removes protocol sessions (M1), our `session_id` is an **application-level handle in tool arguments**, not a transport session.

### 7.5 What agents may not change silently
- Level promotions (OCR text to Native text), font substitutions, and invented-pixel regions must be reported in `level_changes` and surfaced in the UI.
- Quality checks run automatically after any batch of patches and return findings; the agent decides whether to fix.

## 8. Safe access for remote and cloud agents

Problem: a cloud agent (for example a hosted coding agent, or a chat assistant using a connector) cannot reach `127.0.0.1` on the user's machine, and exposing the filesystem or opening an inbound port is unacceptable.

### 8.1 Architecture (RECOMMENDATION)
```
 Cloud agent  ---HTTPS (Streamable HTTP, OAuth)--->  RELAY (our service)
                                                         ^
                                                         | outbound-only, TLS,
                                                         | initiated by the app,
                                                         | mutual auth
                                                    Desktop app (core)
```
1. **Outbound relay.** The desktop app opens an outbound WebSocket or HTTP/2 stream to the relay and keeps it open. The cloud agent connects to the relay's public MCP endpoint. The relay forwards **validated MCP requests** down the existing stream. No inbound port, no UPnP, no tunnel to the loopback server.
2. **Scoped tokens.** The user creates a **grant** in the app: project(s), tool allow-list (read-only, edit, export), asset classes, expiry (default 1 hour), maximum cost/compute, and whether remote model calls are allowed. The relay issues a short-lived, audience-bound access token (resource indicator = relay MCP URL) tied to the grant. The app can revoke at any time. This follows the MCP authorization model (OAuth, PRM, PKCE, resource indicators, M5) and the "scope minimisation" guidance (M7).
3. **Capability-based handles, no raw paths.** The remote agent only ever sees `project_id`, `asset_id`, `element_id`, and **upload/download refs** (one-time, size-limited, expiring URLs on the relay). It cannot name a path. `asset.import` from remote accepts only `upload_ref`, never `path`.
4. **Data minimisation.** The relay is a router, not a store: no project data at rest, previews streamed on demand and never persisted (ASSUMPTION about our own implementation; must be enforced and audited).
5. **Tool filtering.** The remote grant defaults to a subset: no `export.start` to arbitrary destinations, no `asset.import` from local grants, no destructive `project.restore`. Everything else behind explicit user confirmation in the app.
6. **Prompt-injection containment.** Untrusted content (OCR text, subtitles, metadata) is labelled; destructive or costly actions from a remote grant require on-screen user approval (RECOMMENDATION; matches the intent of M7's confused-deputy and local-server-compromise guidance).
7. **No token passthrough.** The relay never forwards the agent's token to the app or third-party services; it mints its own downstream credential (M7: token passthrough is an anti-pattern).
8. **Auditing.** A visible activity log in the app listing each remote call (tool, ids, author, result) with one-click revoke.

### 8.2 Alternatives considered
| Option | Verdict |
|---|---|
| Open a public tunnel (ngrok-style) to the loopback server | Rejected: exposes the whole tool surface; relies on one bearer token |
| Give cloud agent a filesystem mount or sync folder | Rejected: raw paths and unscoped data |
| Run the agent only locally | Safe, and the MVP default; limits cloud agents to a cloud edition |
| Relay only for "cloud project" copies uploaded by the user | Acceptable and simplest first step: project snapshot in cloud, no desktop connection; loses local GPU |

Status: **UNVERIFIED** whether any studied competitor ships such a relay. Kokon, Scumble, WeftCut and SynthCut document local MCP only (PL-28, PL-29, PL-30, PL-27).

## 9. Test plan before committing (VALIDATE FURTHER)

1. Install the shim and HTTP path in each of Codex, Claude Code, Gemini CLI, Cursor, VS Code Copilot, Copilot CLI and Claude Desktop; confirm tool discovery and one mutating call.
2. Verify which clients speak the 2026-07-28 stateless revision versus 2025-11-25 and test the SDK fallback.
3. Run a DNS-rebinding test against the loopback server from a browser page (expect 403) and a token-less request (expect 401).
4. Concurrency test: agent patch during UI drag on the same element; verify conflict result and undo.
5. Measure tool-list token cost for 25 tools versus 94 or 118 (turns the context-cost HYPOTHESIS in section 6 into a number).

## 10. Sources used in this file
All IDs are in SOURCE_REGISTER.md section 3 with URLs and retrieval date 2026-11-10: PL-01, PL-09 to PL-20 (MCP spec and client docs), PL-21 to PL-24 (OpenFilm and HyperFrames re-verification), PL-26 to PL-30 (competitor repos), PL-37 (WeftCut MCP document); TE-16 and CM-07 from earlier features.
