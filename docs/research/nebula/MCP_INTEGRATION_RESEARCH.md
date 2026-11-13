# Video Director MCP Research (Part 6)

Project Nebula. All pages retrieved 2026-11-09 (sandbox clock; report target 2026-11-10). Source ids MC-xx are in `SOURCE_REGISTER.md`. Vendor documentation pages mostly show **no publication date**, so "retrieved" is the date column; version numbers are given where the page states them.

Labels: **VERIFIED** (stated in the cited official page), **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED**. **Important distinction used throughout: "documented" is not "tested".** No agent was connected to a Nebula server for this report (no server exists). Every "works" below means *the vendor documents it*, not that we ran it. Where two clients document the same feature we still do not know they behave identically.

## 0. Bottom line

1. The MCP specification moved a lot: the current revision on modelcontextprotocol.io is **2026-07-28**, which **removes protocol sessions and the `initialize` handshake, makes MCP stateless, moves Tasks into an extension, and replaces the HTTP GET stream and `resources/subscribe` with `subscriptions/listen`** (MC-01, MC-02, VERIFIED). Clients are mixed: Claude Code documents support for 2026-07-28 on its "v2 runtime" and still connects to older servers (MC-17, VERIFIED). For Codex, Cursor, Copilot, Antigravity, Gemini CLI, Cline and OpenCode the docs we read **do not state which revision they speak** (**UNVERIFIED**). **RECOMMENDATION: build a stateless server that speaks 2025-11-25 and 2026-07-28, and treat anything beyond tools plus OAuth as optional per client.**
2. **Tools plus OAuth are the only features all seven clients clearly document.** Resources, prompts, progress, Tasks, subscriptions, elicitation and "MCP Apps" are uneven (section 3). Design every workflow so that it works with tools alone; use the other primitives as enhancements.
3. **Long jobs (preview, export) must use a job-handle pattern implemented as ordinary tools** (`start_export` returns `job_id`; `get_job` polls), with the Tasks extension as an optional upgrade. Reason: Claude Code moves calls older than two minutes into background tasks and Antigravity defaults to 180 s per tool call (section 3).
4. **Distribution is not uniform.** Official, reviewed distribution exists for Claude (developer portal, review), Codex/ChatGPT (plugin submission portal, review), Cursor (manually reviewed marketplace); Gemini CLI (self-listing by GitHub topic, "passes validation"); Copilot and Cline: **UNVERIFIED** for a publishing route beyond the MCP registry. Plan for review lead time **(duration unknown, not stated by any vendor)**.
5. **Competitors already ship remote MCP video editors** (ChatCut, Descript, Tella, invideo, HyperFrames hosted MCP; CP-09, CP-13, CP-20, CP-22, CP-24). The MCP itself is not a moat (see COMPETITOR_ANALYSIS.md).

## 1. MCP protocol features relevant to the Video Director

| Topic | What the current spec (2026-07-28) says | Design consequence | Source |
|---|---|---|---|
| **Streamable HTTP** | Single MCP endpoint over HTTP POST; **no `Mcp-Session-Id`**, no `initialize`; each request carries protocol version and client capabilities in `_meta`; `server/discover` RPC advertises versions and capabilities; standard headers `Mcp-Method`, `Mcp-Name` required on POST; **SSE stream resumability (`Last-Event-ID`) removed**: a broken response stream loses the in-flight request and the client must re-issue it | Stateless handlers behind a load balancer; idempotency keys on every mutating tool because clients re-issue lost calls | MC-02, MC-04 (VERIFIED) |
| **Authorization** | MCP server is an OAuth 2.1 **resource server**; MUST implement **Protected Resource Metadata (RFC 9728)**; clients MUST use **Resource Indicators (RFC 8707)**; servers MUST validate access tokens (audience); client registration via **Client ID Metadata Documents (SHOULD)**, pre-registration, or **Dynamic Client Registration (deprecated, kept for compatibility)**; clients MUST validate `iss` (RFC 9207) | Run our own authorization server (or a standards-compliant IdP) that supports CIMD, DCR and static clients, because client support differs (below) | MC-03 (VERIFIED) |
| **Security best practices** | Confused deputy, **token passthrough forbidden**, session hijacking, SSRF (clients and authorization servers), scope minimisation | Never forward the user's Nebula token to other services; issue audience-bound tokens; restrict our own outbound fetches | MC-10 (VERIFIED) |
| **Tools** | `inputSchema`, optional `outputSchema`, `structuredContent`; servers SHOULD return `tools/list` in deterministic order; `ttlMs`/`cacheScope` on list results; tool annotations (read-only/destructive hints) are widely used in earlier revisions, but a text search of the retrieved 2026-07-28 tools page found no `readOnlyHint` string, so their status in this revision is **UNVERIFIED** | Keep the tool list small and stable (prompt-cache friendly); annotate read-only vs destructive; return structured results | MC-02, MC-07 (VERIFIED except annotations, as marked) |
| **Resources** | URI-addressed context; `resources/read`; not-found error code changed to -32602 | Expose project snapshots, style guides and the capability report as resources, but **also** return them via tools because not every client lets the model read resources by itself | MC-08 (VERIFIED) |
| **Prompts** | Server-defined templated messages, user-invoked | Offer `/nebula-new-video`-style prompts; Copilot in VS Code exposes them as `/mcp.<server>.<prompt>` (MC-34) | MC-09 (VERIFIED) |
| **Server instructions** | `instructions` field read at initialize; **Codex documents using it as server-wide guidance and recommends keeping the first 512 characters self-contained** (MC-13). With the 2026-07-28 revision there is no initialize; where instructions go is **UNVERIFIED** (check `server/discover`) | Put the core workflow and constraints in a short instruction block, and ship the same in a skill | MC-13 (VERIFIED for Codex) |
| **Long-running jobs** | Tasks are now an **official extension** `io.modelcontextprotocol/tasks` (poll with `tasks/get`, input with `tasks/update`, statuses working, input_required, completed, failed, cancelled); servers may return a task handle unprompted | Implement job-handle tools first; add Tasks when the client negotiates the extension | MC-05 (VERIFIED) |
| **Progress notifications** | Request-scoped `notifications/progress` flow on the request's response stream | Useful for preview rendering; **Claude Code documents that progress does not extend the wall-clock timeout** but an idle window aborts calls that send neither a response nor progress (MC-17) | MC-06, MC-17 (VERIFIED) |
| **Notifications and synchronisation** | `listChanged` for tools, prompts, resources; `subscriptions/listen` replaces GET and `resources/subscribe`; clients opt in per type | Project-change notification is a bonus; fallback is `get_project_changes(sinceRevision)` | MC-02 (VERIFIED) |
| **Skills over MCP** | Extension `io.modelcontextprotocol/skills` (SEP-2640 **Final**): servers expose skill directories through Resources; the page says "SDK and host support is still being implemented" | Do not depend on it; ship skills via each client's plugin or skill mechanism (section 2) and optionally mirror them over MCP | MC-11 (VERIFIED) |
| **MCP Registry** | Official metadata registry, "currently in preview", backed by Anthropic, GitHub, PulseMCP, Microsoft | Publish a registry entry; do not assume any client uses it for install | MC-12 (VERIFIED) |
| **Tool security** | User consent and control principles; tool descriptions from servers are untrusted by clients | Our tool descriptions must not contain instructions that look like prompt injection; treat all text returned from asset/project content as untrusted data when returning it to the model (SECURITY_AND_INFRASTRUCTURE.md) | MC-01, MC-10 (VERIFIED) |
| **User authorization and revocation** | Tokens issued by our authorization server; Claude Code: removing a remote server deletes locally stored tokens and registration **but does not revoke tokens at the authorization server** (MC-17, VERIFIED) | We must offer a revocation UI and short-lived access tokens with rotating refresh tokens | MC-03, MC-17 |

### API keys versus subscription authentication (do not confuse)

- **MCP OAuth** authenticates *the user to Nebula* (resource ownership). It says nothing about which model the agent uses.
- The user's **agent subscription** (ChatGPT/Codex plan, Claude plan, Copilot plan) pays for the model. A cloud Nebula **must not run a user's agent on our servers using their subscription credentials**: OpenFilm's desktop app avoids this by running the agent locally and "never sees a token" (VERIFIED in OF-25 docstring), and it cites vendor terms; the terms themselves were **not re-read here, so the prohibition is UNVERIFIED for each vendor** (HYPOTHESIS).
- **Bearer tokens/API keys** into MCP configs are supported by Codex (`bearer_token_env_var`), Cursor (`headers`), Claude Code (`headers`, `headersHelper`), Gemini (`headers`), Copilot (`--header`), Antigravity (`Authorization` header) and are the fallback for CI. Keep them as personal access tokens scoped like OAuth tokens.

## 2. Per-agent integration research

Columns required by the brief: installation method; plugin or extension availability; remote MCP compatibility; authentication; skill installation; limitations; required configuration; official marketplace; publishing approval.

### 2.1 OpenAI Codex

| Field | Finding | Source / label |
|---|---|---|
| Installation method for a remote MCP | `codex mcp add <name> --url https://...` (with `--oauth-client-id` for pre-registered clients); or edit `~/.codex/config.toml` or project `.codex/config.toml` (trusted projects only); or the app/IDE "Connect to a custom MCP" form (STDIO or Streamable HTTP) | MC-13 (VERIFIED) |
| Plugin or extension | **Plugins** package skills, `mcp.json`, assets, hooks. Portable "Agent Plugins" format with root `plugin.json`; `.codex-plugin/plugin.json` still supported; Codex also sets `CLAUDE_PLUGIN_ROOT`/`CLAUDE_PLUGIN_DATA` for compatibility with existing plugin hooks | MC-16 (VERIFIED) |
| Remote MCP compatibility | **Streamable HTTP** supported, STDIO supported. Docs do not mention SSE (**UNVERIFIED** whether supported) | MC-13 (VERIFIED) |
| Authentication | Bearer token (env var); **OAuth with CIMD and DCR**; ChatGPT session auth for trusted first-party servers; `codex mcp login <name>` (`--no-browser` available); callback `http://127.0.0.1/callback`; the CLI validates `iss` where the authorization server advertises `authorization_response_iss_parameter_supported` | MC-13 (VERIFIED) |
| Skill installation | A skill is a folder with `SKILL.md` (`name`, `description` required); scanned in `.agents/skills` from CWD up to repo root, user `$HOME/.agents/skills`, admin and system locations; installed with `$skill-installer <name>`; skills ship inside plugins | MC-14 (VERIFIED) |
| Limitations | `startup_timeout_sec` default 10; tool allow/deny lists (`enabled_tools`, `disabled_tools`); an OAuth 403 insufficient scope does not trigger re-login automatically; Tasks and progress support **UNVERIFIED**; revision spoken **UNVERIFIED** | MC-13 (VERIFIED/UNVERIFIED as marked) |
| Required configuration | Server URL; for pre-registered OAuth clients register the exact callback URL printed by `codex mcp add`; tool approval mode per plugin (`default_tools_approval_mode = "prompt"`) | MC-13, MC-16 (VERIFIED) |
| Official marketplace | **Yes: a "universal plugin directory" shared by ChatGPT and Codex**; local and repo marketplaces are separate for team distribution; Workspace admins can sync a GitHub marketplace | MC-15, MC-16 (VERIFIED) |
| Publishing approval | **Yes**: "submit it through the plugin submission portal" with a "full review"; for public submission a remote HTTPS MCP endpoint is submitted; the submission/review page itself returned 404 so **review criteria and timing are UNVERIFIED**; ChatGPT Enterprise gates MCP publishing behind admin permissions (off by default) | MC-16, MC-43 (VERIFIED the existence of review; criteria UNVERIFIED) |

### 2.2 Claude Code

| Field | Finding | Source / label |
|---|---|---|
| Installation | `claude mcp add --transport http <name> https://host/mcp`; `claude mcp add-json`; `.mcp.json` per project (approval step); `/mcp` panel for status and authentication; SSE and WebSocket types also exist | MC-17 (VERIFIED) |
| Plugin | **Yes**: plugins bundle skills, MCP connector references, commands, agents; `.claude-plugin/marketplace.json` marketplaces; `/plugin marketplace add owner/repo`, `/plugin install name@marketplace` | MC-19, MC-20, MC-21 (VERIFIED) |
| Remote MCP | Streamable HTTP ("http") and legacy SSE; two client runtimes: v1 (TypeScript SDK 1.x) and **v2 (SDK 2.0, protocol 2026-07-28)**; v2 asks servers if they support the newer revision; v2 receives `list_changed` over a held-open stream; reconnects: five attempts then failed | MC-17 (VERIFIED) |
| Authentication | OAuth 2.0 via `/mcp`; dynamic client registration by default with a random local callback port; `--callback-port` fixes the port for a pre-registered redirect URI, and `--client-id`/`--client-secret` supply pre-configured credentials; headers and `headersHelper` for tokens; v2 fails sign-in on unexpected `iss`, and sends credentials only to HTTPS or loopback token endpoints | MC-17 (VERIFIED) |
| Skills | `SKILL.md` folders (project path `.claude/skills/<name>/SKILL.md` seen in the docs; personal and plugin-bundled skills also documented, exact personal path not re-read); custom commands have been merged into skills | MC-18 (VERIFIED for the project path) |
| Limitations | Output warning above 10,000 tokens, default cap 25,000 (`MAX_MCP_OUTPUT_TOKENS`); calls older than 2 minutes in the main conversation move to a background task; idle timeout aborts calls with no response and no progress; **progress does not extend the wall-clock timeout**; **MCP tasks (extension) are in public beta in the CLI, require v2.1.304+**; tool search is on by default (tool descriptions matter) | MC-17 (VERIFIED) |
| Required configuration | URL, optional transport flag, OAuth callback handled by CLI | MC-17 (VERIFIED) |
| Marketplace | **Yes**: Anthropic's directory (`claude-plugins-official` is pre-registered on first interactive start); any git repo can be a marketplace; reserved official names refused | MC-21, MC-20 (VERIFIED) |
| Publishing approval | **Yes, but open**: "Anyone on a paid Claude plan can submit, there's no partner program"; every submission is checked; plugin bundles get automated validation and security scan every version and a **person reviews a new listing**; MCP connectors are scanned and by default listed as **Community**, may be escalated to **Verified** review; review time "isn't fixed"; skills are not a standalone submission type, they ride in a plugin; submit the server as a connector **and** the plugin bundle whose skills teach Claude how to use it | MC-22 (VERIFIED) |

### 2.3 Gemini CLI and Google's replacement, Antigravity CLI (**important status change**)

| Field | Finding | Source / label |
|---|---|---|
| Status | The gemini-cli README states Gemini CLI is now for **Gemini Code Assist Standard/Enterprise and Code Assist for GitHub on Google Cloud**; free individual access and Google AI Pro/Ultra **moved to Antigravity CLI (`agy`) on June 18, 2026**. Repo: Apache-2.0, 108,746 stars, latest release v0.67.0 (2026-11-04), pushed 2026-11-09. OpenFilm removed Gemini CLI from its chat on the same grounds and cites Antigravity's FAQ that wrapping it in third-party apps is unsupported (the Antigravity FAQ itself was **not** read: UNVERIFIED) | MC-23, MC-42, MC-41 (VERIFIED for README and issue text) |
| Installation (Gemini CLI) | `mcpServers` in settings JSON; extensions installed with `gemini extensions install <github-url>` | MC-24, MC-25 (VERIFIED) |
| Plugin/extension (Gemini CLI) | **Extensions** package prompts, MCP servers, commands, themes, hooks, sub-agents, agent skills; manifest `gemini-extension.json`; settings array for user-supplied values | MC-25, MC-26 (VERIFIED) |
| Remote MCP (Gemini CLI) | Streamable HTTP via `httpUrl`; SSE via `url`; custom `headers`; `timeout` default 600,000 ms; `trust` bypasses confirmations; `includeTools`/`excludeTools`; MCP resources discovered; **OAuth 2.0 with automatic discovery, 401 detection, dynamic client registration** | MC-24 (VERIFIED) |
| Skills | Open Agent Skills standard; discovered in built-in, extension, user (`~/.gemini/skills/` or `~/.agents/skills/`) and workspace (`.gemini/skills/` or `.agents/skills/`) tiers; activation via `activate_skill` with a user consent prompt | MC-27 (VERIFIED) |
| Marketplace (Gemini CLI) | **Gallery** at geminicli.com; listing needs a public GitHub repo, `gemini-cli-extension` topic, `gemini-extension.json` at the root; a crawler indexes it in 24 to 48 hours; "will appear in the gallery if it passes validation" | MC-26 (VERIFIED) |
| Publishing approval | **Automated validation, no human approval described** | MC-26 (VERIFIED for the page; human review absent **as far as the page states**) |
| **Antigravity CLI (`agy`)** | MCP supported in App, CLI and IDE; CLI config `~/.gemini/config/mcp_config.json` or `<workspace>/.agents/mcp_config.json`; **remote servers must use Streamable HTTP; legacy SSE and `httpUrl` are not supported**; `serverUrl` (or `url`); manual `oauth.clientId` for servers without CIMD/DCR; default **180 s per tool call, 300 s to connect** (`timeoutSeconds`); plugins via `agy plugin`, official marketplace default `@antigravity-plugins-official`; `agy plugin import gemini` converts Gemini extensions; skills use `SKILL.md` | MC-28, MC-29, MC-30 (VERIFIED). Publishing approval to the Antigravity marketplace: **UNVERIFIED** |
| Limitations | Gemini CLI users on personal accounts are gone; we must target Antigravity CLI for individual Google users and Gemini CLI only for Code Assist enterprise users. Our own tool outputs must stay inside the 180 s default or use the job pattern | |

### 2.4 Cursor

| Field | Finding | Source / label |
|---|---|---|
| Installation | Customize page, `mcp.json` (`url`, `headers`), deeplink "Add to Cursor" on marketplace entries | MC-31 (VERIFIED) |
| Plugin | **Yes**: Cursor Plugins (`.cursor-plugin/plugin.json`; rules, skills, agents, commands, MCP, hooks) and the **Agent Plugins** open standard (root `plugin.json`) | MC-32 (VERIFIED) |
| Remote MCP | SSE and Streamable HTTP, with OAuth; protocol feature table: **Tools, Prompts, Resources, Roots, Elicitation, MCP Apps all "Supported"** | MC-31 (VERIFIED) |
| Authentication | OAuth, with **static OAuth** client credentials in `mcp.json` (`auth.CLIENT_ID`, `CLIENT_SECRET`, `scopes`); fixed redirect URLs `https://www.cursor.com/agents/mcp/oauth/callback` and `http://localhost:8787/callback` (register both); DCR supported | MC-31 (VERIFIED) |
| Skills | `.agents/skills/` or `.cursor/skills/` (project), `~/.agents/skills/`, `~/.cursor/skills/` (user); user-level skills are not copied to cloud agents unless synced | MC-33 (VERIFIED) |
| Limitations | Approval before tool use by default; Enterprise **MCP allowlist** can block our server; Tasks/progress support not stated (**UNVERIFIED**) | MC-31 (VERIFIED/UNVERIFIED) |
| Marketplace | **Yes**: Cursor Marketplace (official plugins) plus third-party cursor.directory; team marketplaces on Teams (1) and Enterprise (unlimited) | MC-32 (VERIFIED) |
| Publishing approval | **Yes: "Every plugin is manually reviewed before it's listed"**, submitted through the Cursor team (criteria and time not stated) | MC-32 (VERIFIED) |

### 2.5 GitHub Copilot

| Field | Finding | Source / label |
|---|---|---|
| Installation | VS Code `.vscode/mcp.json` (with "Start" CodeLens), Visual Studio/JetBrains/Xcode `mcp.json`, Copilot CLI `/mcp add` or `copilot mcp add --transport http NAME URL` (config in `~/.copilot/mcp-config.json`); one doc page says GitHub "handles MCP server configuration and authentication" so a server added once is reused across Copilot surfaces | MC-34, MC-35 (VERIFIED) |
| Plugin | **Yes**: "Plugins package related customizations" (skills, agents, MCP, LSP) for VS Code, Copilot CLI (from a registered marketplace), the Copilot app, cloud agent; VS Code uses the Agent Plugins format | MC-37 (VERIFIED) |
| Remote MCP | HTTP (Streamable HTTP) and SSE ("deprecated in the MCP specification but still supported") in the CLI; remote with OAuth in Visual Studio via CodeLens **Auth**; JetBrains/Xcode example uses a PAT header | MC-34, MC-35 (VERIFIED) |
| Authentication | OAuth (Visual Studio, VS Code), PAT/headers; DCR/CIMD support **UNVERIFIED** | MC-34 |
| Skills | Open Agent Skills standard; project `.github/skills`, `.claude/skills`, `.agents/skills`; personal `~/.copilot/skills` or `~/.agents/skills`; `gh skill` installs from GitHub repos; availability varies by surface ("do not assume a personal skill is available to an agent running in the cloud") | MC-36 (VERIFIED) |
| Limitations | **Organisation/enterprise policy "MCP servers in Copilot" must be enabled** for Business/Enterprise plans; VS Code supports prompts (`/mcp.server.prompt`) and resources ("Add Context"); the VS Code MCP docs page returned HTTP 500 so VS Code-specific details are only from the GitHub docs | MC-34 (VERIFIED) |
| Marketplace | MCP registry (GitHub MCP Registry; organisations can configure their own MCP registry URL in JetBrains); plugin marketplaces exist ("registered marketplace"); a **central official publishing route for third parties: UNVERIFIED** | MC-34, MC-37, MC-44 |
| Publishing approval | **UNVERIFIED** | |

### 2.6 Other MCP-compatible agents

| Agent | Installation | Remote / auth | Skills / plugins | Marketplace and approval | Source |
|---|---|---|---|---|---|
| **Windsurf / Devin Local** | `docs.windsurf.com` MCP page **now redirects to Devin Docs** (Cognition) "Devin Local Customizations": project `.devin/mcp_config.json`, user `~/.config/devin/mcp_config.json`; "Windsurf Plugins" bring Devin to JetBrains, VS Code and other editors | stdio, Streamable HTTP, SSE, **OAuth for each**; approval prompt before each MCP tool by default; enterprise registries/allowlists in team settings | Not read in detail (**UNVERIFIED**) | Enterprise MCP registry; public route **UNVERIFIED** | MC-38 (VERIFIED for redirect and quoted facts) |
| **Cline** | `cline_mcp_settings.json`; "Remote Servers" tab | Streamable HTTP "recommended"; **omitting `type` defaults to legacy SSE**, so documentation for our users must say `"type": "streamableHttp"`; OAuth "Authorize" action exists | Not read (**UNVERIFIED**) | Cline MCP marketplace: **UNVERIFIED** (page text did not describe it) | MC-39 (VERIFIED) |
| **OpenCode** | `opencode mcp add NAME --url https://...` (global with `--global`) or `opencode.json` | Remote = Streamable HTTP; **"Remote servers use OAuth by default"**; `/mcps` to sign in | Skills **UNVERIFIED** | No marketplace described; N/A | MC-40 (VERIFIED) |
| **ChatGPT / Claude.ai web connectors, Claude Desktop** | Not researched in this feature | | | **UNVERIFIED** | |
| **OpenFilm desktop chat** (reference) | Drives Claude Code, Codex, Copilot, Cursor, OpenCode and others over ACP; **Gemini CLI removed** | Uses each agent's own MCP | | | OF-25, MC-41 |

### 2.7 Cross-client capability matrix (what the docs say)

| Feature | Codex | Claude Code | Gemini CLI | Antigravity CLI | Cursor | Copilot | Cline | OpenCode |
|---|---|---|---|---|---|---|---|---|
| Streamable HTTP | Yes | Yes | Yes (`httpUrl`) | Yes (only) | Yes | Yes | Yes | Yes |
| Legacy SSE | not stated | Yes | Yes (`url`) | No | Yes | Yes (deprecated) | Yes (default if untyped) | not stated |
| OAuth | Yes (CIMD, DCR) | Yes | Yes (DCR) | Yes (CIMD, DCR, manual) | Yes (DCR, static) | Yes (varies by surface) | Yes | Yes (default) |
| Resources | not stated | listed | Yes | Yes (IDE "resources") | Yes | Yes (VS Code) | not stated | not stated |
| Prompts | not stated | listed | not stated | not stated | Yes | Yes (VS Code) | not stated | not stated |
| Server instructions | Yes (first 512 chars) | not stated | not stated | not stated | not stated | not stated | not stated | not stated |
| Tasks extension | not stated | **Yes, beta, v2.1.304+** | not stated | not stated | not stated | not stated | not stated | not stated |
| Rev 2026-07-28 | not stated | **Yes (v2 runtime)** | not stated | not stated | not stated | not stated | not stated | not stated |
| Plugins | Yes | Yes | Extensions | Yes (`agy plugin`) | Yes | Yes | n/a | n/a |
| Skills (`SKILL.md`) | Yes | Yes | Yes | Yes | Yes | Yes | **UNVERIFIED** | **UNVERIFIED** |
| Reviewed marketplace | Yes (portal) | Yes (portal) | Gallery (validation) | **UNVERIFIED** | Yes (manual) | **UNVERIFIED** | **UNVERIFIED** | no |

"not stated" means the pages we read did not mention it; it does not mean unsupported. **Every cell with "Yes" is documentation, not a test.**

## 3. Constraints that shape the Video Director design

1. **Timeouts:** Antigravity 180 s per call (configurable); Gemini CLI 600 s default; Claude Code backgrounds at 2 minutes and aborts idle calls; Codex `startup_timeout_sec` 10 s (connection). Every tool must return in well under 60 s (RECOMMENDATION: p95 under 10 s) and use job handles for anything longer.
2. **Output size:** Claude Code caps MCP tool output at 25,000 tokens by default and warns at 10,000. Never return whole project documents; return summaries, element IDs and resource links; page large lists.
3. **Token cost and tool count:** Remotion shut down its hosted MCP on 2026-10-26 citing token cost, install difficulty and unreliable agent invocation (CP-04, VERIFIED). Claude Code's default tool search mitigates count but not description size. **RECOMMENDATION: about 24 coarse tools, each description under about 120 words, batch edits through one `apply_ops` tool.**
4. **Local file access:** a remote MCP cannot read the agent's local files. The agent must upload (`upload_asset` returning a signed upload URL, or small base64 for tiny files) or use a local companion/CLI. This is the largest friction in the whole concept (HYPOTHESIS, to be tested with real agents).
5. **Auth friction:** OAuth sign-in happens in a browser from a terminal agent; headless/SSH hosts need `--no-browser` flows (Codex documents one). Provide PAT fallback.
6. **Corporate policy:** Copilot Business/Enterprise requires the "MCP servers in Copilot" policy; Cursor Enterprise has an MCP allowlist; Codex Enterprise gates MCP publishing. Segment risk for enterprise buyers.

## 4. Video Director MCP: central API design (RECOMMENDATION)

### 4.1 Principles

- **Director, not chatbot:** the server holds the creative state (profile, style, template, recipe, project model) and returns *structured next-step guidance and validation results*, not prose generation. No LLM runs server-side for core tools (keeps cost predictable, avoids MCP-vs-model confusion).
- **Everything is addressable by stable IDs** (project, scene, element, asset, job, revision).
- **Every mutating tool takes `ifRevision` and an idempotency key** and returns the new revision plus an op summary.
- **Read tools are cheap and paginated; write tools are batched.**
- **Tool results include a `next` array** of suggested tool names (guidance for weaker models).

### 4.2 Core tool catalogue (24 tools; annotations: R = read-only, W = writes project, D = destructive, A = async job)

| # | Tool | Purpose | Ann. | Brief-required category |
|---|---|---|---|---|
| 1 | `get_workspace` | Account, workspace, plan, creative profile summary, quotas, capability list of this server | R | session start |
| 2 | `create_project` | New project from blank, template, recipe, or prompt brief (title, size, fps, duration, profile ID, style ID, template ID) | W | Creating projects |
| 3 | `import_project` | Register a source bundle (upload ID or Git URL) in a dialect; returns import job and capability report | W, A | Importing projects |
| 4 | `get_project` | Summary: revision, tiers, scenes, element index (IDs, types, time ranges), open issues; `detail` parameter for subtrees | R | Reading projects |
| 5 | `get_project_changes` | Ops since revision N, including person edits | R | Synchronizing project changes |
| 6 | `put_source_files` | Write or patch source files of a code-owned project (base revision required); returns model diff and validation | W | Synchronizing / Importing |
| 7 | `apply_ops` | Batch edit operations on the canonical model (see 4.3) | W | Creating scenes, Adding elements, Editing text, animations, timing |
| 8 | `create_scene` | Add scene with duration, layout, background, optional template | W | Creating scenes |
| 9 | `add_element` | Add text, image, video, audio, shape, lottie, runtime clip, caption track to a scene | W | Adding elements |
| 10 | `edit_text` | Change text content, typography, fit, reveal animation | W | Editing text |
| 11 | `edit_animation` | Set keyframes, easing, presets on an element | W | Editing animations |
| 12 | `edit_timing` | Move/trim/split/ripple, change durations, align to beats or markers | W | Editing timing |
| 13 | `list_styles` / `apply_style` | Browse and apply a visual style (tokens, type scale, motion language) | R / W | Applying styles |
| 14 | `list_templates` / `apply_template` | Browse and instantiate a production template with slot values | R / W | Applying templates |
| 15 | `search_assets` | Search the user's libraries plus licensed catalogue; filters: type, tags, duration, mood, licence | R | Searching assets |
| 16 | `get_asset` | Metadata, waveform summary/peaks, transcript, licence, usage history | R | Searching assets |
| 17 | `upload_asset` | Start an upload (signed URL, size/type declared) and register an asset | W | assets |
| 18 | `suggest_sound_effects` / `add_sound_effect` | Given a timeline moment (time or element/marker), return ranked SFX candidates; place one with offset, gain, fade | R / W | Adding sound effects |
| 19 | `run_quality_checks` | Deterministic checks (section 4.4), returns issues with element IDs and fix hints | R, A | Running quality checks |
| 20 | `create_preview` | Low-res render of a time range or whole project; returns job and preview URL; optional contact-sheet frames | A | Creating previews |
| 21 | `export_video` | Final render with preset (platform, codec, loudness); returns job | A | Exporting videos |
| 22 | `get_job` | Status, progress, result URLs, errors; supports `wait` up to 20 s | R | long-running |
| 23 | `get_creative_profile` / `update_creative_profile` | Read or change brand tokens, fonts, tone, default style, sound palette | R / W | profiles |
| 24 | `save_recipe` / `list_recipes` / `run_recipe` | Capture how a project was produced; rerun with new inputs | W | repeatable production |
| (+) | `branch_project`, `restore_revision`, `delete_*` | Branching, version restore, deletion (destructive, `D`) | W, D | versioning |

Resources (nice to have, never required): `nebula://project/{id}`, `.../scene/{id}`, `nebula://style/{id}`, `nebula://contract` (the project contract), `nebula://skill/{name}`. Prompts: `new_video`, `fix_quality_issues`, `restyle_project`, `make_variant`.

### 4.3 `apply_ops` vocabulary
Modelled on the pure op set that OpenFilm uses (set, move, insert, remove, split, props, stage, track, reorder, captions, keyframes; VERIFIED, OF-17). Each op carries `elementId`, expected prior value hash (optional, for fine-grained conflict detection) and returns per-op status (`applied`, `conflict`, `rejected`).

### 4.4 Quality checks (answers "validate")
Deterministic and explainable: contract conformance, determinism probe (render the same `t` twice and compare, OpenFilm does exactly this in `look`, VERIFIED OF-10/OF-22), black frames, long stills, loudness (LUFS/true peak), text overflow and safe areas, minimum contrast ratio, minimum text size per platform, missing/unlicensed assets, font availability, caption sync, duration vs platform limits, brand token violations. OpenFilm has the visual QA subset but "no brand, legal, accessibility or platform-spec checks" (VERIFIED absent, audit section 7), so this is a real differentiator opportunity.

## 5. One canonical project, many agents: conflict model (RECOMMENDATION)

Facts to build on: OpenFilm merges an agent's file write with a person's live edits by three-way merge, and "the person's edit is a conflict and stands (the agent is told)" (VERIFIED, OF-16, source comment). Multi-client concurrent writing is the new problem for the cloud.

| Mechanism | Rule |
|---|---|
| **Revision numbers** | Monotonic per project. Reads return `revision`; writes require `ifRevision`. |
| **Operation log** | Append-only log of ops (`actor`, `clientInfo`, `sessionId`, `baseRevision`, `ops`, `result`). Source of audit history and undo. |
| **Optimistic concurrency** | If `ifRevision` is stale, the server tries to **rebase** the ops: non-overlapping elements/properties auto-merge; overlapping ones return `conflict` with current values. No silent last-write-wins. |
| **Property-level granularity** | Conflict is evaluated per `(elementId, property)`, not per file, so two agents editing different elements never conflict. |
| **Human priority** | A property most recently edited by a human in the editor within a window (default 5 min) is **protected**: agent ops on it return `conflict: human_edit` unless `force` plus user confirmation (elicitation where supported). |
| **Soft locks** | `lock_scope` (optional) leases a scene or element for N minutes to an actor to prevent two agents regenerating the same scene; expires automatically. |
| **Branches** | `branch_project` for exploratory agent work ("try three styles"); merge back as a reviewed proposal; humans can accept per scene. |
| **Idempotency keys** | Needed because the 2026-07-28 transport removed stream resumability and clients must re-issue lost requests. |
| **Source-owned projects** | Agent file writes are diffed into ops (section 9 of VIDEO_FORMAT_COMPATIBILITY.md); same revision rules apply. |
| **Notifications** | `listChanged` where available, plus `get_project_changes`; every tool result includes `revision` and `changedSince` so agents notice interleaved edits without subscriptions. |

## 6. Rollout and approval plan (RECOMMENDATION)

1. **Week 0 to 2:** implement the remote server stateless over Streamable HTTP with OAuth (CIMD + DCR + static clients) and a PAT fallback. Test against Claude Code, Codex, Cursor, Antigravity CLI, Copilot CLI, OpenCode manually and record results in a compatibility matrix (turning each "documented" into "tested").
2. **Skills first:** the most portable asset is a `SKILL.md` bundle (supported by Codex, Claude Code, Gemini/Antigravity, Cursor, Copilot, MC-14, MC-18, MC-27, MC-33, MC-36), installed from a Git repo; it needs no review.
3. **Then reviewed marketplaces:** Claude directory (MCP connector + plugin bundle), Codex plugin submission (HTTPS remote endpoint), Cursor marketplace (manual review), Gemini/Antigravity gallery (topic-based listing). Budget unknown review time.
4. **Register in the MCP Registry** (preview) for discoverability.

## 7. Open questions
- Which revisions Codex, Cursor, Copilot and Antigravity speak (UNVERIFIED).
- Whether Codex surfaces progress or Tasks (UNVERIFIED).
- Review criteria for Codex and Cursor (not published on the pages we could read).
- Copilot third-party publishing route (UNVERIFIED).
- Vendor ToS on running subscription-authenticated agents server-side (not read; HYPOTHESIS of prohibition).

## Sources
MC-01 to MC-44 plus OF-16, OF-17, OF-25, CP-04, CP-09, CP-13, CP-20, CP-22, CP-24 (see SOURCE_REGISTER.md).

## Direct source links (retrieved 2026-11-09; full detail in SOURCE_REGISTER.md)

| id | URL | what it proves | status |
|---|---|---|---|
| CP-04 | https://www.remotion.dev/docs/ai/mcp | Hosted Remotion MCP shut down 2026-10-26; reasons given (token cost, install difficulty, unreliable agent invocation, duplicates /remotion-docs skill) | RETRIEVED |
| CP-09 | https://hyperframes.heygen.com/guides/mcp | Hosted HyperFrames MCP (beta) at mcp.heygen.com/mcp/hyperframes/, HeyGen account, cloud rendering, stated current limits; docs nav lists browser editor pages | RETRIEVED |
| CP-13 | https://github.com/ChatCut-Inc/agent-plugin (README, API) | ChatCut agent plugins: remote MCP api.chatcut.io/api/external-mcp/mcp (OAuth), Desktop local MCP, supported agents, Apache-2.0, 1,023 stars, created 2026-06-25 | RETRIEVED |
| CP-20 | https://www.tella.com/mcp | Tella remote MCP (api.tella.com/mcp), supported clients, Video Skills directory | RETRIEVED |
| CP-22 | https://www.descript.com/mcp and https://help.descript.com/developers | Descript hosted MCP: sign in with Descript account, edits land in a project; API docs exist | PARTIAL (API docs not read) |
| CP-24 | https://invideo.io/mcp/ | invideo MCP at mcp.invideo.io/mcp; marketing claim of NLE timeline editing; CLI repo named | RETRIEVED (behaviour UNVERIFIED) |
| MC-01 | https://modelcontextprotocol.io/specification/latest | Latest revision is 2026-07-28; features: resources, prompts, tools; extensions: Tasks, Skills over MCP, MCP Apps | RETRIEVED |
| MC-02 | https://modelcontextprotocol.io/specification/latest/changelog | Changes since 2025-11-25: stateless, no sessions, no initialize, `server/discover`, `subscriptions/listen`, Tasks extension, MRTR, no SSE resumption, `ttlMs`/`cacheScope`, OTel trace context | RETRIEVED |
| MC-03 | https://modelcontextprotocol.io/specification/latest/basic/authorization | OAuth 2.1, RFC 9728 required, RFC 8707 resource indicators, CIMD preferred, DCR deprecated, `iss` validation | RETRIEVED |
| MC-04 | https://modelcontextprotocol.io/specification/latest/basic/transports | Streamable HTTP transport rules | RETRIEVED (read via changelog summary and search; not exhaustively) |
| MC-05 | https://modelcontextprotocol.io/specification/latest/basic/utilities/tasks | Tasks extension: durable handles, polling, statuses, `tasks/update` | RETRIEVED |
| MC-06 | https://modelcontextprotocol.io/specification/latest/basic/utilities/progress | Progress notifications | RETRIEVED (not read in depth) |
| MC-07 | https://modelcontextprotocol.io/specification/latest/server/tools | Tool definition, `outputSchema`, `structuredContent` | RETRIEVED |
| MC-08 | https://modelcontextprotocol.io/specification/latest/server/resources | Resources | RETRIEVED (not read in depth) |
| MC-09 | https://modelcontextprotocol.io/specification/latest/server/prompts | Prompts | RETRIEVED (not read in depth) |
| MC-10 | https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices | Confused deputy, token passthrough forbidden, SSRF, scope guidance | RETRIEVED |
| MC-11 | https://modelcontextprotocol.io/extensions/skills | Skills over MCP extension `io.modelcontextprotocol/skills`, SEP-2640 Final, host support still being implemented | RETRIEVED |
| MC-12 | https://modelcontextprotocol.io/registry/about | Official MCP Registry in preview | RETRIEVED |
| MC-13 | https://developers.openai.com/codex/mcp | Codex MCP: STDIO and Streamable HTTP, bearer, OAuth (CIMD, DCR), `codex mcp add/login`, config.toml, server instructions (first 512 chars), tool allow lists | RETRIEVED |
| MC-14 | https://developers.openai.com/codex/skills | Codex skills: `SKILL.md`, `.agents/skills` scan order, `$skill-installer` | RETRIEVED |
| MC-15 | https://developers.openai.com/codex/plugins | Codex plugins, Plugins Directory, marketplaces | RETRIEVED |
| MC-16 | https://developers.openai.com/codex/plugins/build | Plugin packaging (root `plugin.json`, `mcp.json`), universal directory shared by ChatGPT and Codex, publish through submission portal with review | RETRIEVED |
| MC-17 | https://code.claude.com/docs/en/mcp | Claude Code MCP: `claude mcp add --transport http`, OAuth via /mcp, v1/v2 runtimes (v2 speaks 2026-07-28), tasks beta (v2.1.304+), timeouts, auto-backgrounding after 2 minutes, output caps | RETRIEVED |
| MC-18 | https://code.claude.com/docs/en/skills | Claude Code skills (SKILL.md) | RETRIEVED (not read in depth) |
| MC-19 | https://code.claude.com/docs/en/plugins | Claude Code plugins | RETRIEVED |
| MC-20 | https://code.claude.com/docs/en/plugin-marketplaces | `.claude-plugin/marketplace.json`, any git repo can be a marketplace, reserved official names | RETRIEVED |
| MC-21 | https://code.claude.com/docs/en/discover-plugins | `/plugin marketplace add`, official `claude-plugins-official` marketplace | RETRIEVED |
| MC-22 | https://claude.com/docs/directory/publish (reached via https://clau.de/plugin-directory-submission) | Anthropic directory submission: open to paid plans, automated validation and security scan, human review of new plugin listings, MCP connectors Community vs Verified, skills ride in a plugin | RETRIEVED |
| MC-23 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/README.md | Gemini CLI now for Code Assist Standard/Enterprise; free and Google AI Pro/Ultra moved to Antigravity CLI on 2026-06-18 | RETRIEVED |
| MC-24 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/tools/mcp-server.md | Gemini CLI MCP: `httpUrl`, `url`, headers, timeout 600,000 ms, trust, include/exclude tools, resources, OAuth with discovery and DCR | RETRIEVED |
| MC-25 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/extensions/index.md , reference.md , writing-extensions.md | Extensions: install from GitHub URL, `gemini-extension.json`, bundles MCP, skills, commands | RETRIEVED |
| MC-26 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/extensions/releasing.md | Gallery listing by `gemini-cli-extension` topic, crawler 24 to 48 hours, validation | RETRIEVED |
| MC-27 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/skills.md | Gemini skills tiers, `.agents/skills` alias, activate_skill consent | RETRIEVED |
| MC-28 | https://antigravity.google/docs/mcp | Antigravity CLI MCP: Streamable HTTP only, `serverUrl`, manual OAuth, 180 s tool and 300 s connect default timeouts | RETRIEVED |
| MC-29 | https://antigravity.google/docs/cli/gcli-migration | `agy plugin import gemini` converts Gemini extensions | RETRIEVED |
| MC-30 | https://antigravity.google/docs/skills and /docs/plugins | Antigravity skills (`SKILL.md`), `agy plugin`, official marketplace default | RETRIEVED (publishing rules not found) |
| MC-31 | https://cursor.com/docs/context/mcp | Cursor MCP: SSE and Streamable HTTP, OAuth, static OAuth, fixed redirect URLs, supports tools, prompts, resources, roots, elicitation, MCP Apps; allowlist; approval | RETRIEVED |
| MC-32 | https://cursor.com/docs/plugins | Cursor plugins and Agent Plugins standard; Marketplace plugins manually reviewed; team marketplaces | RETRIEVED |
| MC-33 | https://cursor.com/docs/context/skills | Cursor skills locations | RETRIEVED |
| MC-34 | https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/extend-copilot-chat-with-mcp | Copilot MCP in VS Code, Visual Studio, JetBrains, Xcode; prompts and resources in VS Code; org policy "MCP servers in Copilot" | RETRIEVED |
| MC-35 | https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers | Copilot CLI `copilot mcp add --transport http`, HTTP vs deprecated SSE, `~/.copilot/mcp-config.json` | RETRIEVED |
| MC-36 | https://docs.github.com/en/copilot/concepts/agents/about-agent-skills | Copilot agent skills locations, `gh skill` | RETRIEVED |
| MC-37 | https://docs.github.com/en/copilot/concepts/agents/copilot-cli/about-cli-plugins | Copilot plugins across VS Code, CLI, app, cloud | RETRIEVED |
| MC-38 | https://docs.windsurf.com/windsurf/cascade/mcp (redirected to https://docs.devin.ai/desktop/devin-local/customizations) | Windsurf MCP docs now resolve to Devin Local docs: stdio, Streamable HTTP, SSE, OAuth, per-tool approval | RETRIEVED (redirect; Windsurf IDE-specific status UNVERIFIED) |
| MC-39 | https://docs.cline.bot/mcp/mcp-overview | Cline remote servers: `streamableHttp` recommended, omitting `type` defaults to SSE | RETRIEVED |
| MC-40 | https://opencode.ai/docs/mcp-servers/ | OpenCode remote Streamable HTTP, OAuth by default | RETRIEVED |
| MC-41 | https://api.github.com/repos/openfilm/openfilm/issues/87 | OpenFilm removed Gemini CLI from its chat because Google stopped serving it to personal accounts on 2026-06-18 (closed 2026-10-18); quotes Antigravity FAQ (FAQ itself not read) | RETRIEVED |
| MC-42 | https://api.github.com/repos/google-gemini/gemini-cli and /releases/latest | Apache-2.0, 108,746 stars, v0.67.0 on 2026-11-04, pushed 2026-11-09 | RETRIEVED |
| MC-43 | https://developers.openai.com/codex/plugins/submit | Returned HTTP 404; submission and review criteria therefore UNVERIFIED | UNRETRIEVED |
| MC-44 | https://github.com/mcp | GitHub MCP registry page loads; content not analysed | PARTIAL |
| OF-10 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/bin/openfilm.mjs | CLI commands and help text (open, look, render, get, canvas, skills, skill, update, doctor) | RETRIEVED |
| OF-16 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/person-merge.mjs and person-edits.mjs | Three-way merge of agent writes versus person edits, in memory, inferred base | RETRIEVED |
| OF-17 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/ops.mjs | Edit operation vocabulary on film.html (set, move, insert, remove, split, props, stage, track, reorder, captions, keyframes) | RETRIEVED |
| OF-22 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/look.mjs and problems.mjs | Quality inspection (`look`) and local problem log with redaction | RETRIEVED |
| OF-25 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/agents.mjs and agent-skills.mjs | Desktop chat drives agents over Agent Client Protocol (ACP); list of supported agents; handling of agents' own MCP servers | RETRIEVED |
