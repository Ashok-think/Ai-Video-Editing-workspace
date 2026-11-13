# Cloud Software Architecture Research and Recommendation (Part 9)

Project Nebula. Retrieved 2026-11-09 (report target 2026-11-10). Source ids AR-, FM-, MC-, OF-, CP- are in `SOURCE_REGISTER.md`.

Labels: **VERIFIED** (read in a primary source), **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED**. Licence statements are reading of public licence texts and pricing pages, **not legal advice**; have counsel confirm before committing. No prototype was built; no benchmark was run; performance and cost figures that are not unit prices from a vendor page are **not measured**.

## 0. Decision in one paragraph

**RECOMMENDATION: build Nebula as a cloud platform around its own canonical, ID-stable Project Model, with adapters for OpenFilm, HyperFrames, Lottie, plain HTML and flat video, and with a single seekable-web-page render plane (headless Chromium plus FFmpeg) whose first implementation is the Apache-2.0 HyperFrames engine behind a thin `RenderEngine` interface.** Do not adopt Remotion in the core path (a per-render commercial licence applies to products like ours, and its editing UI is a separate $600 paid starter); do not adopt a managed engine such as Shotstack as the core (it cannot render arbitrary agent-written code and prices per output minute); use OpenFilm as an MIT **reference and adapter**, not as the foundation (local single-user design, draft 0.1 format, trademark limits). Total third-party licence fees on the core path: **$0** (MIT and Apache-2.0 components), with the Remotion adapter as an optional later add-on carrying a usage fee.

This is a **combination** (the brief allows "combine multiple technologies"), but it is one architecture: one model, one render plane, many adapters.

## 1. Options compared

### 1.1 The five options

| | A. Adapt OpenFilm (fork its Studio and server) | B. Integrate Remotion | C. Build on HyperFrames | D. Managed engine (Shotstack, Creatomate, similar) | **E. Own model + adapters + open render plane (recommended)** |
|---|---|---|---|---|---|
| **What it is** | MIT monorepo: Studio UI (React 19, Vite, Tailwind 4), Studio server, ops layer, Playwright+FFmpeg renderer, CLI, Electron desktop (OF-08, OF-09) | React-based programmatic video framework; Player, Lambda/SSR rendering, optional paid Editor Starter | Apache-2.0 HTML-to-video framework: CLI, core, engine (Puppeteer + `HeadlessExperimental.beginFrame` + FFmpeg), producer, studio, player, AWS Lambda and GCP Cloud Run packages | Hosted JSON-to-video APIs | Nebula Project Model + adapters (OpenFilm, HyperFrames, Lottie, HTML/WAAPI, flat video) + render plane using HyperFrames engine (swappable) + our own editor UI |
| **Licence** | MIT (VERIFIED, OF-03). Desktop `package.json` has no licence field (OF-09). Name/logo excluded, hosted service may not use the name (OF-05). Library content CC0 (OF-27) | Custom source-available "Remotion License": free for individuals, for-profit orgs with up to 3 employees, non-profits, evaluators; Company licence otherwise; no copying/modifying to sell your own derivative (FM-24, VERIFIED). Licence text says it "will slightly change" in Remotion 5.0 | Apache-2.0 at repo root; README: "no per-render fees or commercial-use thresholds" (FM-08, FM-10, VERIFIED). **The individual `@hyperframes/*` packages carry no `license` field in their package.json (VERIFIED on the repo), so the repo-level licence must be relied on; confirm with counsel (UNVERIFIED legal effect)** | Commercial terms per vendor | Our code + MIT/Apache components |
| **Licensing cost to us** | **$0** licence. Obligations: keep copyright and licence notices; rebrand; do not use "OpenFilm" | **Free only while we have 3 or fewer employees (and the licence may change in 5.0).** A product that renders for customers falls in the **"Remotion for Automators" tier: $0.01 per render, $100 per month minimum ("10,000 Renders $100"); "video editors, prompt-to-video apps, and embedding the Remotion Player" are named as the use case**. "Remotion for Creators": $25 per seat per month for manual, local, agent-assisted work. **Enterprise from $500 per month**. **Editor Starter: $600** (own licence plus Remotion licence). Cloud rendering costs (AWS Lambda) are separate. (FM-25, FM-12, VERIFIED page text). What counts as one "render" and Remotion's usage telemetry ("How Remotion reports rendering usage") were **not read: UNVERIFIED** | **$0** | Pay-as-you-go **$0.20/min**; plans **$39 to $499/month**; down to about **$0.05/min** at volume (CP-33, VERIFIED). Studio SDK repo licence reads NOASSERTION (CP-43) | **$0** on the core path |
| **Advantages** | Most complete open editor today: timeline with slip/slide/roll/ripple, inspector, proxies, versions, undo by clip id, NLE exports (OF-20, OF-23, audit sections 7, 8); the same op set runs in server and client | Largest ecosystem (71,980 stars at retrieval, CP-01); `<Player>` and Lambda; Remotion's AI docs describe coding-agent skills and plugins (CP-05) | Same render model the agents already use; deterministic frame capture; Lambda and Cloud Run packages; studio and player packages; skills for Claude Code, Codex, Cursor, Gemini CLI (FM-08); 81,586 stars, pushed 2026-11-09 | No render infrastructure to run; quick | Owns the asset that matters (ID-stable model, validation, recipes, profiles); no single upstream can break us; compatible with all open dialects |
| **Limitations** | Local single-user folder design with loopback security model (VERIFIED, OF-13); one maintainer org; protocol is draft 0.1 and "strict parser"; 0.3.x pre-1.0; third-party defect report (OF-35, unverified); cloud multi-tenant not designed; no MCP (VERIFIED absent); trade-dress risk if UI is copied (audit section 12) | Element structure hidden in React code; editor is a paid add-on whose starter has **no keyframes or transitions by default**; the company shut its own hosted MCP citing token cost and agent invocation problems (CP-04); licence terms may change | Pre-1.0 (0.9.26 on 2026-11-09), fast churn, 233 open issues at retrieval; owned by HeyGen, which runs a competing hosted MCP and Studio (CP-09, CP-10) so strategic dependency; `HeadlessExperimental.beginFrame` is an experimental Chrome API (ASSUMPTION about stability, requires `chrome-headless-shell`); GSAP-centred authoring | Cannot execute arbitrary agent-written HTML/React; per-minute cost scales with usage; lock-in on JSON schema; weak fit with "bring your own code" promise | More engineering up front; we own integration risk; must maintain adapters when dialects change |
| **Fit with the brief's four components** | A: no. B: partial (UI only locally). C: partial. D: no. | - | - | - | A to D all supported |
| **Multi-tenant cloud readiness** | Low | Medium (Lambda), editor must be built | Medium (Lambda/Cloud Run packages exist) | High (it is a service) | Designed for it |
| **Risk rating (qualitative)** | Medium-high | High (licence and structure) | Medium (upstream dependence) | High (strategic) | Medium (execution) |

### 1.2 Licence and cost detail by option

| Option | Licence cost summary | Hidden costs / obligations |
|---|---|---|
| A. OpenFilm | $0 | Rebrand; trademark compliance (OF-05); if the Electron desktop code is reused its missing licence field must be clarified (OF-09, UNVERIFIED); FFmpeg builds bundled by OpenFilm's installer are described as GPL-3.0 (OF-26), which matters if **we distribute** them (desktop companion) but a server-side use is a different question for counsel (UNVERIFIED) |
| B. Remotion | $0.01 per render, $100/month minimum (Automators), optional $25/seat (Creators), $600 Editor Starter, Enterprise from $500/month; free only to the "3 employees" threshold | Telemetry; licence changes in 5.0; AWS Lambda bill; per-customer render counting; customer-facing editor may require the Editor Starter licence and Remotion Player embedding falls in the Automators description |
| C. HyperFrames | $0 | Upstream churn; confirm package-level licence status; FFmpeg and Chromium licences apply; HeyGen competitor risk; no SLA |
| D. Shotstack and similar | $0.05 to $0.20 per output minute (Shotstack), or $39 to $499 plan | Egress/storage tiers (5 to 75 GB, CP-33), vendor lock-in, their terms of service |
| E. Recommended | $0 licence fees to start | Engineering cost; Remotion adapter later at $0.01 per render if demanded; own compute and storage bills |

### 1.3 Illustrative unit economics (arithmetic on VERIFIED unit prices; not a forecast)

| Scenario | Remotion Automators | Shotstack | Own render plane |
|---|---|---|---|
| 10,000 exports per month, 1 minute each | 10,000 x $0.01 = $100 (minimum met) plus Lambda compute | 10,000 min x $0.05 to $0.20 = $500 to $2,000 (plans: Volume $499 for 10,000 min, CP-33) | Compute + storage; **unit prices for AWS Lambda were not retrievable (page placeholders), so UNVERIFIED**; measure render seconds per output second first |
| 100,000 exports per month, 1 minute each | $1,000 plus compute | $5,000 to $20,000 (arithmetic; volume pricing beyond listed tiers **UNVERIFIED**) | Scales with compute; reserved capacity possible |
| Storage of 10 TB of assets/exports | n/a | their storage tiers | Cloudflare R2 Standard $0.015/GB-month = $150 for 10 TB; **egress free**; Class A operations $4.50 per million, Class B $0.36 per million (AR-02, VERIFIED) |

**Inference (ASSUMPTION):** per-minute managed engines are cheaper than our own plane at low volume and more expensive at scale; but they do not meet the "run the agent's own code" requirement, so price is secondary.

## 2. Reference architecture (recommended)

```
                    +---------------------------------------------------------+
  Agents            |                    EDGE / API GATEWAY                   |
 (Codex, Claude     |  TLS, WAF, rate limits, auth (OAuth 2.1 resource server)|
  Code, Antigravity,+----------+---------------------------+------------------+
  Cursor, Copilot,             |                           |
  OpenCode...)    MCP over     v                           v
  ----------------> Streamable HTTP         +--------------------------+      Web app (React + TS)
                    +------------------+    |   REST / WebSocket API   |<---- timeline, inspector,
                    | VIDEO DIRECTOR   |    | (editor backend, BFF)    |      library, profile, exports
                    | MCP SERVER       |    +-----------+--------------+      preview iframe (sandboxed,
                    | (stateless)      |                |                      separate origin)
                    +--------+---------+                |
                             |   same domain services    |
                             v                           v
        +----------------------------------------------------------------------+
        |                      NEBULA CORE SERVICES                            |
        |  Project service  | Asset service  | Style/Template/Recipe/Profile    |
        |  (revisions, op   | (ingest, index,| service (versioned content)      |
        |   log, branches,  |  search, ACL)  | Quality-check service            |
        |   merge, locks)   |                | Import service (adapters)        |
        +--------+----------+-------+--------+------------+--------------------+
                 |                  |                     |
       +---------v------+   +-------v--------+   +--------v----------+   +-----------------+
       | PostgreSQL     |   | Object storage |   | Job queue         |   | Search/vector   |
       | projects, ops, |   | (S3-compatible)|   | (Postgres-backed  |   | (pgvector or    |
       | revisions,     |   | quarantine/    |   |  first; Redis or  |   |  dedicated)     |
       | tenants, audit |   | library/exports|   |  Temporal later)  |   |                 |
       +----------------+   +-------+--------+   +--------+----------+   +-----------------+
                                    |                     |
                                    |           +---------v-----------------------------+
                                    |           |  SANDBOXED WORKER POOL (micro-VM /    |
                                    |           |  gVisor), no ambient creds, no egress |
                                    |           |  - ingest/probe/scan workers          |
                                    |           |  - analysis workers (waveform, LUFS)  |
                                    |           |  - RENDER PLANE: RenderEngine iface   |
                                    |           |     impl 1: HyperFrames engine        |
                                    |           |     (headless Chrome + FFmpeg)        |
                                    |           |     impl 2 (later): own Playwright    |
                                    |           |     host (OpenFilm reference)         |
                                    |           |     optional: Remotion adapter        |
                                    |           +---------+-----------------------------+
                                    v                     v
                                  CDN (signed URLs, cookieless domain) --> previews, exports, webhooks
```

## 3. Technology choices by area (the 17 topics in the brief)

| Area | Recommendation | Alternatives considered | Evidence / label |
|---|---|---|---|
| **Frontend framework** | React 19 + TypeScript + Vite | Next.js for marketing shell only | OpenFilm Studio UI is React 19 + Vite + Tailwind 4 (VERIFIED, audit section 2); Remotion and HyperFrames studio ecosystems are TS/React (VERIFIED); team-skill argument is an ASSUMPTION |
| **Editing canvas** | DOM-overlay editing on top of the live sandboxed preview: the preview iframe reports element rectangles and IDs by `postMessage`; the editor draws selection handles in the parent and sends ops. No re-implementation of the renderer in Canvas2D | Fabric/Konva canvas editors (not researched, UNVERIFIED); WebGL | OpenFilm selects "anything in the picture" (VERIFIED UI observation, OF-30). ASSUMPTION that same-pixels fidelity beats a parallel renderer |
| **Timeline rendering** | Custom virtualised timeline component (DOM/Canvas hybrid), ops-driven | Reuse Remotion Timeline (paid, licence), reuse OpenFilm's `Timeline.tsx` (MIT but 5,092 lines tied to its model) | Size of OpenFilm's timeline shows scope (VERIFIED, OF-31) |
| **Video preview** | Sandboxed iframe running the same runtime as the renderer, seeking by `t`; background H.264 **proxies** for heavy footage; WebCodecs for client-side decode of proxies later | Server-rendered preview streams (latency) | OpenFilm proxies (VERIFIED, audit section 7); WebCodecs is a browser API with codec notes (MDN, CR-06) but not universally available (UNVERIFIED for all targets) |
| **Media processing** | FFmpeg/ffprobe in sandboxed workers; separate LGPL-only build for anything we ship to users if possible | Managed transcoding services | FFmpeg builds in OpenFilm's installer are described as GPL-3.0 (VERIFIED, OF-26); licence consequences UNVERIFIED |
| **Rendering infrastructure** | Job-per-sandbox on autoscaled workers (start with a managed container platform or Kubernetes with gVisor/Firecracker); chunked rendering (split time ranges, then concatenate) | AWS Lambda distributed rendering as HyperFrames and Remotion provide (VERIFIED existence, FM-04, FM-08) | Lambda price per GB-second not retrievable (placeholders on the pricing page), so cost UNVERIFIED; Remotion states Lambda is its "fastest and most scalable" path (FM-04, vendor claim) |
| **Project database** | PostgreSQL: tenants, projects, revisions, op log (append-only), snapshots (JSONB), jobs, audit | Document DB | ASSUMPTION; row-level security supports tenancy |
| **Object storage** | S3-compatible; Cloudflare R2 candidate: $0.015/GB-month standard, free egress, Class A $4.50/M, Class B $0.36/M | AWS S3 (price page not extractable, UNVERIFIED) | AR-02 (VERIFIED) |
| **Background job queues** | Start with Postgres-backed queue (simple, transactional with project state); move to Temporal or a managed workflow engine when job graphs get complex | Redis/BullMQ, SQS | ASSUMPTION |
| **WebSocket/event sync** | WebSocket (or SSE) from backend to editors with revision events; MCP side uses `listChanged` plus `get_project_changes`; fan-out via Postgres LISTEN/NOTIFY first, Redis pub/sub at scale | CRDT (Yjs/Automerge) for live co-editing | CRDT not needed in v1 because agents act through ops; revisit for multi-human live editing (HYPOTHESIS) |
| **MCP server hosting** | Stateless HTTP service (containers or serverless) behind the gateway; works with 2025-11-25 and 2026-07-28 revisions; the 2026-07-28 spec removes protocol sessions, making stateless horizontal scaling the natural fit | Single-instance stateful server | MC-02 (VERIFIED) |
| **Agent authentication** | Authorization server supporting CIMD, DCR and static clients; audience-bound short-lived tokens; PATs | Third-party IdP with MCP support (**not researched, UNVERIFIED**) | MC-03, MC-13, MC-31 (VERIFIED) |
| **Multi-tenancy** | Shared database with `tenant_id` + RLS; per-tenant object prefix and KMS data key; per-tenant quotas; dedicated render sandboxes per job | Database-per-tenant for enterprise | RECOMMENDATION |
| **Project versioning** | Op log + periodic snapshots = revisions; named versions as immutable pointers; branches for exploration; content-addressed assets | Git per project in the cloud (OpenFilm uses a private git repo locally, VERIFIED OF-18) | Git is a poor fit for multi-tenant op-level merge (ASSUMPTION), good for source bundles |
| **Asset storage** | Quarantine, library, derived (proxies, peaks, thumbnails), exports; content hash keys | | See CREATIVE_SYSTEM_RESEARCH.md |
| **CDN** | Edge cache for public-safe derived media (thumbnails, peaks) and signed URLs for private media; cookieless domain; purge on delete | | AR-02 (R2 free egress) |
| **Export delivery** | Signed download URLs with expiry; webhooks; optional publish integrations later; export presets per platform | | RECOMMENDATION |

## 4. Why not the alternatives (the justification)

1. **Not "A. fork OpenFilm" as the foundation.** Strengths are real (full editor, MIT), but the system is a **local, single-user, folder-based** product whose security and sync assumptions (loopback, file watcher, local git) do not hold in a cloud service (VERIFIED facts in audit sections 2, 5, 8). Its format is draft 0.1; its authors are a young project (repo created 2026-10-04, OF-02). We would inherit upstream's roadmap and strict parser while needing multi-tenancy, MCP, asset library and profiles that it lacks. We should still **reuse ideas and, where useful, code** under MIT: the pure op layer, the three-way merge concept, the contact-sheet QA idea, the NLE exporters, timeline interaction patterns.
2. **Not "B. Remotion" in the core.** Cost: as soon as we render for customers the **Automators** terms apply ($0.01 per render, $100 per month minimum), and a customer-facing editor suggests the **Editor Starter** ($600) with its own licence. Technical: the structure of a Remotion project is code, so most imports are tier T1; the company itself shut down its hosted MCP on 2026-10-26 (CP-04). Remotion is the format many agents already write (CP-05), so we **support it later as an adapter** with explicit pass-through costs, gated by demand.
3. **Not "C. only HyperFrames".** It is the closest technical fit for the render plane, but it is pre-1.0, moves daily, and belongs to a company that offers a competing hosted MCP and studio (CP-09, CP-10). Use its Apache-licensed engine behind our interface; do not make its authoring model our product's data model.
4. **Not "D. Shotstack or similar".** Cannot run arbitrary agent code; our differentiation (import, validate, edit anything an agent made) is not reachable. Possible use: a fallback for simple JSON-only templates; not in v1.
5. **Why E can fail (challenge):** (a) team capacity: building the editor, import/adapters, MCP and a sandboxed render plane is a large programme; (b) dependency on HyperFrames engine quality (pin versions, vendor if needed; Apache-2.0 allows forking); (c) agent projects may rarely meet the contract (HYPOTHESIS; first metric); (d) the MCP layer is not defensible by itself because competitors already ship remote MCP editors (CP-13, CP-20, CP-22, CP-24).

## 5. Phased plan (sequencing; durations deliberately not estimated)

| Phase | Goal | Key deliverables | Exit test |
|---|---|---|---|
| 0. Spike | Prove the render plane and contract | Sandbox worker rendering a HyperFrames project and an OpenFilm page clip; `validate_project`; determinism probe | 20 agent-made projects from 3 different agents: percent at T1 or better, render success rate |
| 1. Core | Model, MCP, import | Nebula Project Model v0, OpenFilm and HyperFrames adapters, stateless MCP with OAuth, asset upload, preview/export jobs | A creator completes agent-made project to export through MCP and opens it in the browser |
| 2. Editor | Edit what we declared editable | Timeline, inspector for T2/T3, text and timing edits, sync with agent edits, revisions | Concurrent agent+human edit tests pass; no silent overwrites |
| 3. Repeatability | Profiles, styles, templates, recipes | First 6 styles, 8 templates, 3 skills; recipe capture | Time to second video vs first (target set after measurement) |
| 4. Distribution | Marketplaces, Remotion adapter, companion app | Claude/Codex/Cursor listings; optional Remotion adapter priced pass-through; desktop companion | Install-to-first-export funnel |

## 6. UI inspiration note (reference)

The founder asked for an interface "like OpenFilm's". The verified UI observations, the list of generic NLE conventions that are safe to emulate, and the trade-dress and copyright cautions are in `OPENFILM_TECHNICAL_AUDIT.md` section 12. Summary (RECOMMENDATION, not legal advice): copy the **interaction model** (agent chat beside a timeline, click-in-picture selection, versions as a first-class panel, @-mentions of assets, dockable panes), not the **expression** (name, logo, the teal palette as a set, icon sequence, verbatim microcopy, pixel layout). MIT permits reuse of UI code with notices, but a reused UI inherits the look, so rebrand and redesign if any UI code is forked. The OpenFilm name must not appear in a hosted service (OF-05).

## 7. Open questions (UNVERIFIED)

- Legal effect of the missing per-package `license` fields in `@hyperframes/*` (repo is Apache-2.0).
- What Remotion counts as a "render" and what its telemetry reports; the 5.0 licence changes.
- AWS Lambda/S3 current unit prices (the pages returned template placeholders).
- Render throughput (seconds of compute per output second) for the HyperFrames engine and OpenFilm renderer; none was measured.
- GPL/LGPL implications of FFmpeg builds for server-side versus distributed use.
- Whether Chrome's `HeadlessExperimental.beginFrame` remains supported long term.

## Sources
FM-01 to FM-12, FM-24, FM-25, AR-01 to AR-04, MC-02, MC-03, CP-01, CP-04, CP-05, CP-09, CP-10, CP-13, CP-20, CP-22, CP-24, CP-33, CP-43, OF-02 to OF-05, OF-08, OF-09, OF-13, OF-18, OF-20, OF-23, OF-26, OF-27, OF-30, OF-31, OF-35 (see SOURCE_REGISTER.md).

## Direct source links (retrieved 2026-11-09; full detail in SOURCE_REGISTER.md)

| id | URL | what it proves | status |
|---|---|---|---|
| AR-01 | `npm view` for `hyperframes`, `@hyperframes/*`, `remotion`, `@remotion/*` | HyperFrames 0.9.26 (2026-11-09), Remotion 4.0.542 (2026-11-09) with licence "SEE LICENSE IN LICENSE.md" | RETRIEVED |
| AR-02 | https://developers.cloudflare.com/r2/pricing/ | R2 Standard $0.015/GB-month, Infrequent Access $0.01/GB-month, Class A $4.50/M, Class B $0.36/M, egress free | RETRIEVED |
| AR-03 | https://aws.amazon.com/lambda/pricing/ | Page loads but prices are unrendered template placeholders | UNRETRIEVED (prices UNVERIFIED) |
| AR-04 | https://aws.amazon.com/s3/pricing/ | Same placeholder problem | UNRETRIEVED (prices UNVERIFIED) |
| CP-01 | https://api.github.com/repos/remotion-dev/remotion (and /releases/latest) | Remotion: 71,980 stars, SPDX NOASSERTION, created 2020-06-23, pushed 2026-11-09, 209 open issues, release v4.0.542 on 2026-11-09 | RETRIEVED |
| CP-04 | https://www.remotion.dev/docs/ai/mcp | Hosted Remotion MCP shut down 2026-10-26; reasons given (token cost, install difficulty, unreliable agent invocation, duplicates /remotion-docs skill) | RETRIEVED |
| CP-05 | https://www.remotion.dev/docs/ai/ | Remotion AI docs: coding agents, skills, plugins, WebMCP nav entry | PARTIAL (WebMCP page not read) |
| CP-09 | https://hyperframes.heygen.com/guides/mcp | Hosted HyperFrames MCP (beta) at mcp.heygen.com/mcp/hyperframes/, HeyGen account, cloud rendering, stated current limits; docs nav lists browser editor pages | RETRIEVED |
| CP-10 | https://hyperframes.heygen.com/studio-app | Studio app for Mac/Windows/Linux, free, sign in with HeyGen account | RETRIEVED |
| CP-13 | https://github.com/ChatCut-Inc/agent-plugin (README, API) | ChatCut agent plugins: remote MCP api.chatcut.io/api/external-mcp/mcp (OAuth), Desktop local MCP, supported agents, Apache-2.0, 1,023 stars, created 2026-06-25 | RETRIEVED |
| CP-20 | https://www.tella.com/mcp | Tella remote MCP (api.tella.com/mcp), supported clients, Video Skills directory | RETRIEVED |
| CP-22 | https://www.descript.com/mcp and https://help.descript.com/developers | Descript hosted MCP: sign in with Descript account, edits land in a project; API docs exist | PARTIAL (API docs not read) |
| CP-24 | https://invideo.io/mcp/ | invideo MCP at mcp.invideo.io/mcp; marketing claim of NLE timeline editing; CLI repo named | RETRIEVED (behaviour UNVERIFIED) |
| CP-33 | https://shotstack.io/pricing/ | Shotstack pay-as-you-go 20 cents/min and plans $39 to $499/month; AI generation during render; white-label editor | RETRIEVED |
| CP-43 | https://github.com/shotstack/shotstack-studio-sdk | Shotstack Studio SDK: 61 stars, NOASSERTION licence, pushed 2026-11-03 | RETRIEVED (API record) |
| CR-06 | https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API | WebCodecs API and codec notes | RETRIEVED |
| FM-01 | https://www.remotion.dev/docs/composition | Remotion `<Composition>` registers a video (id, size, fps, duration, component, props) | RETRIEVED |
| FM-02 | https://www.remotion.dev/docs/player | Remotion Player embeds compositions in a web app | RETRIEVED (not read in depth) |
| FM-03 | https://www.remotion.dev/docs/ssr | Server-side rendering path exists | RETRIEVED (not read in depth) |
| FM-04 | https://www.remotion.dev/docs/lambda | Lambda rendering: parallel functions each render a part; AWS concurrency limit applies; "fastest and most scalable" (vendor claim) | RETRIEVED |
| FM-05 | https://www.remotion.dev/docs/sequence | `<Sequence>` time placement primitive | RETRIEVED |
| FM-06 | https://www.remotion.dev/docs/interpolate | `interpolate()` animation primitive | RETRIEVED |
| FM-07 | https://www.remotion.dev/docs/lottie | Remotion has a Lottie integration | RETRIEVED (not read in depth) |
| FM-08 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/README.md | HyperFrames: HTML + data attributes, seekable animation (GSAP, CSS, Lottie, Three.js, Anime.js, WAAPI), headless Chrome seeks each frame, FFmpeg encode, packages, Apache-2.0, "no per-render fees or commercial-use thresholds", skills for Claude Code, Codex, Cursor, Gemini CLI | RETRIEVED |
| FM-09 | https://hyperframes.heygen.com/concepts/compositions | `data-composition-id`, `data-start`, `data-duration`, `data-track-index`, nested compositions, `window.__timelines[...]` registering a paused GSAP timeline | RETRIEVED |
| FM-10 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/LICENSE | Apache License 2.0 text at repo root | RETRIEVED |
| FM-11 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/packages/engine/README.md and package.json files of core, engine, producer, studio, player, aws-lambda, gcp-cloud-run, sdk; `npm view` of `hyperframes` and `@hyperframes/*` | Engine uses Puppeteer and `HeadlessExperimental.beginFrame`, `window.__hf` seek protocol; 0.9.26 published 2026-11-09; **no `license` field in the scoped packages' package.json** (CLI package `hyperframes` declares Apache-2.0) | RETRIEVED |
| FM-12 | https://www.remotion.dev/docs/editor-starter , /features-not-included , /buy , /persistance | Editor Starter: $600, own licence plus Remotion licence, layer properties static (no keyframes), no transitions included, state saved to localStorage by default, assets cached in IndexedDB | RETRIEVED |
| FM-24 | https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md | Free licence for individuals, for-profit organisations with up to 3 employees, non-profits, evaluators; Company licence otherwise; no selling a derivative; note that licence "will slightly change" in Remotion 5.0 | RETRIEVED |
| FM-25 | https://www.remotion.dev/pricing (re-read) | Free for individuals and companies of up to 3 people; Automators $0.01 per render, $100/month minimum, 10,000 renders for $100, named uses "video editors, prompt-to-video apps, and embedding the Remotion Player"; Creators $25/month per seat; Enterprise from $500/month; $250 is Mux credits | RETRIEVED |
| MC-02 | https://modelcontextprotocol.io/specification/latest/changelog | Changes since 2025-11-25: stateless, no sessions, no initialize, `server/discover`, `subscriptions/listen`, Tasks extension, MRTR, no SSE resumption, `ttlMs`/`cacheScope`, OTel trace context | RETRIEVED |
| MC-03 | https://modelcontextprotocol.io/specification/latest/basic/authorization | OAuth 2.1, RFC 9728 required, RFC 8707 resource indicators, CIMD preferred, DCR deprecated, `iss` validation | RETRIEVED |
| MC-13 | https://developers.openai.com/codex/mcp | Codex MCP: STDIO and Streamable HTTP, bearer, OAuth (CIMD, DCR), `codex mcp add/login`, config.toml, server instructions (first 512 chars), tool allow lists | RETRIEVED |
| MC-31 | https://cursor.com/docs/context/mcp | Cursor MCP: SSE and Streamable HTTP, OAuth, static OAuth, fixed redirect URLs, supports tools, prompts, resources, roots, elicitation, MCP Apps; allowlist; approval | RETRIEVED |
| OF-02 | https://api.github.com/repos/openfilm/openfilm | Created 2026-10-04, pushed 2026-11-09, 35 open issues, SPDX MIT; stars: **5,549 at the 2026-11-10 05:31 UTC re-fetch (the single snapshot cited in all files)**, 5,511 to 5,512 on 2026-11-09 (superseded) | RETRIEVED |
| OF-03 | https://github.com/openfilm/openfilm/blob/main/LICENSE | MIT, "Copyright (c) 2026 OpenFilm contributors"; identical copy in packages/openfilm/LICENSE | RETRIEVED |
| OF-05 | https://github.com/openfilm/openfilm/blob/main/TRADEMARK.md | MIT covers code, not name and logo; forks need own name and icon; "hosted service" may not use the name | RETRIEVED |
| OF-08 | https://github.com/openfilm/openfilm/blob/main/package.json and pnpm-workspace.yaml | Monorepo layout: packages/*, apps/*, pnpm 9.15.9, Node >=22.18 for development | RETRIEVED |
| OF-09 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/package.json | Desktop app deps: Electron 44, electron-builder, ACP adapters, pi-coding-agent, gsap, lexical, zustand; no license field | RETRIEVED |
| OF-13 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/server.mjs | Studio server: 127.0.0.1 only, launch key, two origins, DNS-rebinding guard | RETRIEVED |
| OF-18 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/history.mjs | Versions are a private git repo in `.film/history`; media stored by content outside git | RETRIEVED |
| OF-20 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/ui/src/editor/undo.ts | Undo computed by clip id from two film values, not file snapshots | RETRIEVED |
| OF-23 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/exports.mjs, nle.mjs, fcpxml.mjs, jianying.mjs | Exports: video codecs, GIF, stems, stills, xmeml/FCPXML, Jianying/CapCut drafts | RETRIEVED |
| OF-26 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/ffmpeg-runtime.mjs | Installer bundles static FFmpeg builds described as GPL-3.0; pinned sha256 | RETRIEVED |
| OF-27 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/library/LICENSE.md | Library content CC0 1.0 by OpenFilm; emoji stickers Microsoft Fluent Emoji MIT; sounds generated with ElevenLabs on a paid plan | RETRIEVED |
| OF-30 | https://github.com/openfilm/openfilm/blob/main/docs/openfilm.webp | Official Studio screenshot (1280x720) used for the UI observations | RETRIEVED |
| OF-31 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/ui/src/globals.css, components/BrandLogo.tsx, WorkspaceEditor.tsx, Timeline.tsx | Design tokens, logo SVG, dockable panes, 5,092-line timeline component | RETRIEVED |
| OF-35 | https://github.com/openfilm/openfilm/issues/303 | Third-party 46-item defect list from a 30 minute film on 0.2.6 (render resume, no clip keyframes at that version, no loudness chain, MCP tools not reaching model). A user report, not verified by us | RETRIEVED |
