# Security and Reliability Research (Part 10)

Project Nebula. Retrieved 2026-11-09 (report target 2026-11-10). Source ids SE-, MC-, AR-, OF- are in `SOURCE_REGISTER.md`.

Labels: **VERIFIED** (read in a primary source), **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED**. This is engineering research, **not a security audit and not legal advice**. No control below has been implemented or penetration tested. Numeric limits are starting values to tune, not measured thresholds.

## 0. Why this product is unusually exposed

A cloud video workspace that accepts agent-written HTML and JavaScript and renders it in a browser engine on our servers is, by definition, a **remote code execution service with a media pipeline attached**. Competitors that avoid this do so by running locally: OpenFilm's Studio is "a server on your machine ... listens on 127.0.0.1 only" with a launch key and DNS-rebinding guard (VERIFIED, OF-13, OF-14), and its desktop app deliberately runs the agent locally so the app "never sees a token" (VERIFIED, OF-25). Moving to the cloud removes those protections and replaces them with the controls below. **Any plan that renders untrusted project code in a shared browser process is unacceptable (RECOMMENDATION).**

Threat actors to design for: (1) a malicious or compromised user uploading hostile projects/assets; (2) a prompt-injected agent acting with a legitimate user's token (assets or project text can carry instructions, MC-10); (3) other tenants; (4) leaked tokens; (5) abusive/cost-driving usage; (6) our own supply chain (npm dependencies, GPL FFmpeg builds).

## 1. Threat and control summary

| # | Topic (from the brief) | Principal risk | Concrete controls (RECOMMENDATION) | Evidence |
|---|---|---|---|---|
| 1 | Untrusted HTML and JavaScript execution | Code runs with network, filesystem, CPU; escapes to host or other tenants | Execute only inside per-job micro-VM or user-space-kernel sandbox; no ambient credentials; deny-by-default egress; static contract validation before execution | gVisor and Firecracker docs (SE-06, SE-07) |
| 2 | Sandboxed preview rendering | XSS and data theft from the editor origin; cookies; clickjacking | Serve previews from a **separate registrable domain** (not a subdomain of the app), `<iframe sandbox="allow-scripts">` without `allow-same-origin`, strict CSP, no cookies on the preview origin, postMessage protocol with schema validation | OpenFilm uses two origins on loopback for the same reason (VERIFIED, OF-13); web-security practice (ASSUMPTION, no source fetched) |
| 3 | Isolated rendering jobs | Cross-job leakage, persistence, resource abuse | One job = one fresh sandbox, read-only root, ephemeral scratch, destroyed on completion; workers have no database credentials; they fetch inputs via short-lived signed URLs and write outputs to a quarantine prefix | SE-06, SE-07 |
| 4 | File upload security | Malware, type confusion, huge files, polyglots | Allow-list by content sniffing, not extension or `Content-Type`; size caps; upload to quarantine bucket; scan; strip metadata; rename to random keys; never serve user content from the app origin | OWASP File Upload Cheat Sheet: validate type, "don't trust the Content-Type header", set size limit, run antivirus/sandbox (SE-01) |
| 5 | ZIP extraction security | Zip Slip path traversal, zip bombs, symlinks, device files | Extract in a sandboxed worker with a safe extractor: reject absolute paths, `..`, backslash tricks, symlinks, hardlinks, special files; cap entry count, per-file size, total uncompressed size, compression ratio and depth; extract to a fresh empty dir; verify canonical path stays inside root | Snyk Zip Slip: "arbitrary file overwrite critical vulnerability, which typically results in remote command execution" (SE-02); CWE-22 path traversal (SE-03); CWE-409 highly compressed data (SE-04); OWASP lists ZIP bombs as an attack (SE-01) |
| 6 | API credential encryption | Provider keys (BYOK) and OAuth tokens leak | Envelope encryption with a managed KMS, per-tenant data keys, secrets never logged or returned to agents; BYOK keys only usable by jobs of the owner; rotation and revocation UI; refresh tokens hashed or encrypted and rotated | ASSUMPTION (standard practice); OpenFilm stores BYOK keys locally (VERIFIED, audit section 5) |
| 7 | MCP authorization | Confused deputy, token passthrough, scope creep, stolen tokens | OAuth 2.1 resource server; RFC 9728 metadata; RFC 8707 audience-bound tokens; validate audience, issuer, expiry on every call; **never pass the user's token downstream**; minimal scopes per tool class; short-lived access (about 15 min) plus rotating refresh; PAT as a separate, revocable, scoped credential | MCP authorization and security best practices (MC-03, MC-10): "Token passthrough ... explicitly forbidden", confused deputy, SSRF |
| 8 | Cross-user access protection | IDOR, tenant bleed | Tenant ID in every row and every object key prefix; authorization check in a single policy layer on every read and write (project, asset, job, export); row-level security in the database as defence in depth; opaque random IDs; per-tenant cache keys | ASSUMPTION (standard practice) |
| 9 | Project ownership | Orphaned or hijacked projects | Explicit owner and role per project (owner, editor, viewer); transfer flow; agent tokens inherit the **user's** role, never more; separate "agent" actor label in the audit log | RECOMMENDATION |
| 10 | Asset URL security | Hot-linking, URL guessing, leakage | Private buckets; signed URLs with short TTL (minutes), bound to object key and method, optionally to a client token; no directory listing; unguessable keys; `Content-Disposition` and `X-Content-Type-Options: nosniff`; serve from a cookieless domain | SE-01 (OWASP); AR cloud docs (R2 pricing page shows free egress, see TECHNICAL_ARCHITECTURE.md) |
| 11 | Rendering resource limits | Cost-driving and denial of service | Per-job CPU, memory, wall-clock, frame-count, output-size and disk caps; per-plan concurrency quotas; kill on exceed; render queue with fair scheduling per tenant; cost estimate before export | OpenFilm worker budget about 1.5 GB per worker is a third-party report (OF-35, UNVERIFIED); Remotion docs on Lambda concurrency limits (FM-04) |
| 12 | Rate limiting | Abuse, runaway agent loops | Token bucket per user, per token, per IP, per tool; cheaper limits for write and render tools; idempotency keys; `429` with `Retry-After` surfaced in tool errors | MC-10 context; ASSUMPTION |
| 13 | Project conflict resolution | Lost edits when agents and humans edit concurrently | Revisions, op log, property-level three-way merge, human-edit priority, optional leases, branches; details in MCP_INTEGRATION_RESEARCH.md section 5 | OpenFilm local merge (VERIFIED, OF-16) |
| 14 | Audit history | No accountability for agent actions | Append-only audit of auth events, token issuance/revocation, tool calls (actor, client, scopes, project, revision, outcome), asset access, exports, deletions; user-visible history; tamper-evident (hash chain or write-once storage); redact secrets | RECOMMENDATION; OpenFilm `problems.jsonl` redaction exists locally (VERIFIED, OF-22) |
| 15 | User data deletion | Orphans in backups, caches, derivatives | Deletion jobs cascade to objects, derivatives, embeddings, search index, CDN cache purge, job logs; tombstones; retention schedule for backups; export-my-data; deletion certificate; vendor sub-processors must support deletion | Legal obligations (e.g. GDPR) **not researched here: UNVERIFIED, consult counsel** |

## 2. Detailed design notes

### 2.1 Executing untrusted HTML/JS (items 1 to 3)

**The facts about the rendering approaches we compared (VERIFIED):** OpenFilm renders with Playwright-driven headless Chromium and pipes frames to ffmpeg (OF-21); HyperFrames seeks each frame in headless Chrome (README states "The renderer seeks each frame in headless Chrome", FM-08); Remotion renders with a headless browser, in the cloud on AWS Lambda (FM-04). All three therefore run authored JavaScript inside Chromium. None of the sources we read documents hardening for hostile code in a multi-tenant setting (**UNVERIFIED**; HyperFrames and Remotion have security policy pages that we did not read).

**Layered controls (RECOMMENDATION):**
1. **Static pre-check** (contract validation): reject `eval`/`Function`, `importScripts`, dynamic `import()` of remote URLs, `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource` unless to `nebula://asset`, service workers, and top-level navigation; scan HTML for `<meta http-equiv=refresh>`, `<form>`, external `<script src>`. This is a hint, not a boundary: JavaScript can always obfuscate.
2. **Runtime boundary:** run Chromium inside a micro-VM (Firecracker: "secure, multi-tenant, minimal-overhead execution", SE-07) or a gVisor sandbox ("strong layer of isolation between running applications and the host operating system", memory-safe application kernel with an OCI runtime `runsc`, SE-06). Keep Chromium's own sandbox enabled where the platform allows (the common Docker `--no-sandbox` workaround must not be used on shared hosts; ASSUMPTION, based on common practice and not sourced here).
3. **Network:** egress denied by default. Assets are mounted or served on a loopback asset server inside the sandbox; fonts and media are pre-fetched by our trusted ingest, not by the page. Block link-local and metadata addresses (SSRF class risk: MC-10 describes SSRF for MCP clients; SE-05 OWASP SSRF cheat sheet).
4. **Determinism as a security feature:** the contract forbids clock, randomness and network, which also removes covert channels and makes sandbox behaviour reproducible (OpenFilm already freezes `Date`, `performance.now`, `rAF`, VERIFIED).
5. **Time and memory:** hard wall-clock per frame and per job; a hung page kills the job.
6. **Output sanitisation:** only encoded video/audio/image bytes leave the sandbox; logs are bounded and scrubbed; no stdout passthrough to the agent without truncation (prompt-injection channel).

### 2.2 Preview isolation (item 2)
- Preview iframe origin: `https://<random>.preview.<separate-domain>` per project or per session so that a malicious project cannot read another project's storage.
- No `allow-same-origin`; no top navigation; `allow-popups` off; `referrerpolicy=no-referrer`; CSP `default-src 'none'` plus explicit `media-src`/`img-src` to the signed asset host.
- The editor talks to the preview through `postMessage` with a fixed schema (`seek`, `play`, `ready`, `probeResult`). Pages never receive editor tokens.
- Previews are the same code as renders in a cheaper tier (lower resolution), so a preview-passes/render-fails mismatch is limited (the root cause of "silent wrong output" complaints in CUSTOMER_PROBLEM_RESEARCH.md; HYPOTHESIS that parity reduces them).

### 2.3 Uploads and ZIP (items 4 and 5)
Pipeline: client direct-to-bucket signed upload, size/type declared and re-checked server-side, object lands in `quarantine/`; worker in sandbox: sniff type, probe with a hardened parser (media parsers are a classic attack surface: run ffprobe/ffmpeg in the sandbox with seccomp and no network, ASSUMPTION), strip metadata, transcode if untrusted container; only then copy to `library/` with a new key.

ZIP/project bundles (import and `put_source_files`): enforce *all* of: max entries (for example 5,000), max single file (for example 1 GB), max total uncompressed (for example 10 GB, per plan), max ratio (for example 100:1), max nesting 0 for archives inside archives, reject symlinks/hardlinks/devices, normalise names to NFC and reject control characters and Windows reserved names, resolve each target path and verify `startsWith(root + sep)`. Also treat nested `film.html`/HyperFrames `data-composition-src` and Remotion bundles as untrusted source (never auto-run `npm install` scripts on our infrastructure outside a no-network sandbox: lifecycle scripts execute arbitrary code, ASSUMPTION based on npm behaviour).

### 2.4 Credentials (item 6)
- Three secret classes: (a) **user BYOK provider keys** (if we offer BYOK like OpenFilm's Settings -> Services, VERIFIED OF-28 for OpenFilm's model); (b) **our** OAuth signing keys and service secrets; (c) **tokens we issue** to agents.
- Store (a) with envelope encryption and per-tenant keys; decrypt only inside the job that needs it, pass via memory-backed env, never write to logs; show only last four characters in UI.
- (b) in a secret manager with rotation; JWKS rotation for access-token signing.
- (c) Opaque refresh tokens stored hashed; access tokens short-lived, audience = our MCP resource URI (RFC 8707, MC-03).
- **Do not store or proxy a user's agent subscription credentials** (see MCP_INTEGRATION_RESEARCH.md section 1; vendor terms not read, HYPOTHESIS that this is prohibited).

### 2.5 MCP authorization and revocation (items 7 to 9)
- Scopes proposed: `project:read`, `project:write`, `asset:read`, `asset:write`, `render:run`, `profile:read`, `profile:write`, `delete`. Destructive tools (delete project, delete asset, restore revision over unsaved work) require a fresh consent where the client supports elicitation (Cursor documents elicitation as supported, MC-31) and otherwise a confirmation parameter that the tool description tells the agent to obtain from the user.
- Per-workspace consent screen listing the client name, scopes and project access; user-visible "Connected agents" page with last used time and **Revoke** (Claude Code deletes local tokens when you remove a server but does **not** revoke at the authorization server, MC-17, VERIFIED; so our server must offer revocation).
- Token binding: refresh-token rotation with reuse detection; `iss` in authorization responses (RFC 9207; clients such as Claude Code and Codex validate it, MC-13, MC-17).
- Cross-user checks: the authorization layer resolves `(tokenSubject, tenant, projectId)` for every call; tool arguments never carry a tenant ID the server trusts.
- **Prompt-injection posture (HYPOTHESIS about severity):** a project's text, an asset's metadata or a catalogue description can contain instructions aimed at the agent. Controls: tool results mark user-generated text as data (quoted, length-limited); destructive and expensive tools require the confirmation path; spend/rate caps per token; audit log makes abuse visible.

### 2.6 Limits, quotas and rate limiting (items 11 and 12) (starting values, ASSUMPTION)

| Resource | Free/trial | Paid | Notes |
|---|---|---|---|
| Concurrent render jobs per tenant | 1 | 2 to 8 | Fair queue; preview jobs have separate pool |
| Max job wall-clock | 10 min | 60 min | Longer renders must be chunked |
| Max sandbox memory | 4 GB | 8 GB | Browser render workers; OpenFilm reports about 1.5 GB per worker (OF-35, unverified) |
| Max output | 1080p, 5 min | 4K, 60 min | Cost-driven |
| Max upload | 500 MB | 5 GB | Resumable |
| MCP calls | 60/min per token | 300/min | Write/render tools lower; `429` + `Retry-After` |
| Exports per day | 5 | by plan | Also protects against cost abuse |

### 2.7 Audit and deletion (items 14 and 15)
- Audit record fields: `time, tenant, actor (user|agent|system), clientInfo, tokenId, tool, projectId, revisionBefore/After, opSummary, ip hash, outcome`. Retention default 1 year (business decision).
- Deletion: soft-delete 7 to 30 days (undo), then hard-delete job; backups age out on a stated schedule; CDN purge; revoke all signed URLs by rotating the per-object nonce; delete embeddings and search entries; confirm to user. Sub-processors list must show deletion support. Deletion semantic for shared projects (owner vs collaborator) must be defined.

## 3. Reliability

| Concern | Control |
|---|---|
| **Render failures and silent wrong output** (top customer problem in CUSTOMER_PROBLEM_RESEARCH.md) | Determinism probe (render the same `t` twice), frame-count/duration/audio checks on every export, automatic contact sheet and loudness report, refuse to mark an export "success" if checks fail; keep the failing job's logs |
| **Idempotent jobs and retries** | Job IDs and idempotency keys; chunked renders retried per chunk; output assembled only when all chunks verified |
| **Lost MCP responses** | The 2026-07-28 transport removed stream resumption, so clients re-issue (MC-02); mutating tools must be idempotent |
| **Backpressure** | Queue depth limits, per-tenant concurrency, graceful "queued, position N" status through `get_job` |
| **Durability** | Object storage with versioning for project snapshots; database point-in-time recovery; tested restore |
| **Observability** | Trace context propagation (the MCP revision documents OpenTelemetry `traceparent` conventions in `_meta`, MC-02), per-job logs, SLOs for preview latency and export success rate |
| **Dependency and supply chain** | Lock files, SBOM, scan; pin Chromium and FFmpeg builds and record their licences (GPL FFmpeg in OpenFilm's installer, OF-26) |

## 4. Residual risks (honest list)
- Sandboxed Chromium escapes exist historically (ASSUMPTION); micro-VM isolation limits blast radius but costs startup latency and money (see TECHNICAL_ARCHITECTURE.md cost section).
- Prompt injection through agents cannot be fully prevented by the server.
- Compliance (GDPR, SOC 2 and similar) was **not researched** (UNVERIFIED); enterprise buyers will ask.
- Content moderation and copyright takedown handling for exported videos were **not researched** (UNVERIFIED).

## Sources
SE-01 to SE-07, MC-02, MC-03, MC-10, MC-13, MC-17, MC-31, FM-04, FM-08, OF-13, OF-14, OF-16, OF-21, OF-22, OF-25, OF-26, OF-28, OF-35 (see SOURCE_REGISTER.md).

## Direct source links (retrieved 2026-11-09; full detail in SOURCE_REGISTER.md)

| id | URL | what it proves | status |
|---|---|---|---|
| FM-04 | https://www.remotion.dev/docs/lambda | Lambda rendering: parallel functions each render a part; AWS concurrency limit applies; "fastest and most scalable" (vendor claim) | RETRIEVED |
| FM-08 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/README.md | HyperFrames: HTML + data attributes, seekable animation (GSAP, CSS, Lottie, Three.js, Anime.js, WAAPI), headless Chrome seeks each frame, FFmpeg encode, packages, Apache-2.0, "no per-render fees or commercial-use thresholds", skills for Claude Code, Codex, Cursor, Gemini CLI | RETRIEVED |
| MC-02 | https://modelcontextprotocol.io/specification/latest/changelog | Changes since 2025-11-25: stateless, no sessions, no initialize, `server/discover`, `subscriptions/listen`, Tasks extension, MRTR, no SSE resumption, `ttlMs`/`cacheScope`, OTel trace context | RETRIEVED |
| MC-03 | https://modelcontextprotocol.io/specification/latest/basic/authorization | OAuth 2.1, RFC 9728 required, RFC 8707 resource indicators, CIMD preferred, DCR deprecated, `iss` validation | RETRIEVED |
| MC-10 | https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices | Confused deputy, token passthrough forbidden, SSRF, scope guidance | RETRIEVED |
| MC-13 | https://developers.openai.com/codex/mcp | Codex MCP: STDIO and Streamable HTTP, bearer, OAuth (CIMD, DCR), `codex mcp add/login`, config.toml, server instructions (first 512 chars), tool allow lists | RETRIEVED |
| MC-17 | https://code.claude.com/docs/en/mcp | Claude Code MCP: `claude mcp add --transport http`, OAuth via /mcp, v1/v2 runtimes (v2 speaks 2026-07-28), tasks beta (v2.1.304+), timeouts, auto-backgrounding after 2 minutes, output caps | RETRIEVED |
| MC-31 | https://cursor.com/docs/context/mcp | Cursor MCP: SSE and Streamable HTTP, OAuth, static OAuth, fixed redirect URLs, supports tools, prompts, resources, roots, elicitation, MCP Apps; allowlist; approval | RETRIEVED |
| OF-13 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/server.mjs | Studio server: 127.0.0.1 only, launch key, two origins, DNS-rebinding guard | RETRIEVED |
| OF-14 | https://github.com/openfilm/openfilm/blob/main/SECURITY.md | "Studio is a server on your machine ... listens on 127.0.0.1 only" | RETRIEVED |
| OF-16 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/person-merge.mjs and person-edits.mjs | Three-way merge of agent writes versus person edits, in memory, inferred base | RETRIEVED |
| OF-21 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/render.mjs, encoders.mjs, host.mjs, shared.mjs, loudness.mjs | Renderer: Playwright Chromium frames, ffmpeg encode, BT.709, audio mix via ffmpeg, loudness | RETRIEVED |
| OF-22 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/look.mjs and problems.mjs | Quality inspection (`look`) and local problem log with redaction | RETRIEVED |
| OF-25 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/agents.mjs and agent-skills.mjs | Desktop chat drives agents over Agent Client Protocol (ACP); list of supported agents; handling of agents' own MCP servers | RETRIEVED |
| OF-26 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/ffmpeg-runtime.mjs | Installer bundles static FFmpeg builds described as GPL-3.0; pinned sha256 | RETRIEVED |
| OF-28 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/providers/openfilm.mjs and sign-in.mjs | OpenFilm account service (credits, `POST /v1/media/run`), PKCE sign-in to localhost | RETRIEVED |
| OF-35 | https://github.com/openfilm/openfilm/issues/303 | Third-party 46-item defect list from a 30 minute film on 0.2.6 (render resume, no clip keyframes at that version, no loudness chain, MCP tools not reaching model). A user report, not verified by us | RETRIEVED |
| SE-01 | https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html | Validate type (do not trust Content-Type), allow-list extensions, size limit, antivirus/sandbox, ZIP and XML bomb risk | RETRIEVED |
| SE-02 | https://security.snyk.io/research/zip-slip-vulnerability | Zip Slip: arbitrary file overwrite, typically RCE; disclosed 2018-06-05 | RETRIEVED |
| SE-03 | https://cwe.mitre.org/data/definitions/22.html | CWE-22 path traversal | RETRIEVED |
| SE-04 | https://cwe.mitre.org/data/definitions/409.html | CWE-409 improper handling of highly compressed data | RETRIEVED |
| SE-05 | https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html | SSRF prevention guidance | RETRIEVED |
| SE-06 | https://gvisor.dev/docs/ | gVisor: application kernel in a memory-safe language, OCI runtime `runsc` | RETRIEVED |
| SE-07 | https://raw.githubusercontent.com/firecracker-microvm/firecracker/main/README.md | Firecracker: secure, multi-tenant, minimal-overhead micro-VMs | RETRIEVED |
