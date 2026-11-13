# SOURCE REGISTER

Project Nebula research. Later features append rows below. Status values: RETRIEVED, PARTIAL, UNRETRIEVED.
Retrieval dates use the sandbox clock (2026-11-09). The report target date is 2026-11-10.
Claim labels used across all deliverables: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.

## How the OpenFilm sources were read

`git clone` of github.com is blocked in this sandbox. The source was read instead from a GitHub-generated tarball of the
`main` branch (codeload.github.com, HTTP 200, 50.7 MB), the npm tarball `openfilm@0.3.1` (`npm pack`), `npm view`
metadata, the GitHub REST API (via curl, HTTP 200) and the live site openfilm.dev. Files cited as
`repo:<path>` are paths inside that tarball. The latest commit on `main` per the API at retrieval was
`758b1a3888819bf191db191f690c4ca2fcb292af` (the tarball was fetched seconds earlier, so an exact match is not proven).
The repository `package.json` versions read 0.3.2 on `main`; the newest published GitHub release and npm package was 0.3.1.

## OpenFilm sources (FEAT-001)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| OF-01 | https://github.com/openfilm/openfilm | 2026-11-09 | Repo exists; README (MIT, Node 22.2+, ffmpeg, headless Chromium, `npx skills add openfilm/openfilm`) | RETRIEVED |
| OF-02 | https://api.github.com/repos/openfilm/openfilm | 2026-11-09, re-fetched 2026-11-10 | Created 2026-10-04, pushed 2026-11-09, 35 open issues, SPDX MIT; stars: **5,549 at the 2026-11-10 05:31 UTC re-fetch (the single snapshot cited in all files)**, 5,511 to 5,512 on 2026-11-09 (superseded) | RETRIEVED |
| OF-03 | https://github.com/openfilm/openfilm/blob/main/LICENSE | 2026-11-09 | MIT, "Copyright (c) 2026 OpenFilm contributors"; identical copy in packages/openfilm/LICENSE | RETRIEVED |
| OF-04 | https://github.com/openfilm/openfilm/blob/main/THIRD_PARTY_NOTICES.md | 2026-11-09 | Notices list only Inter (OFL-1.1), React/React DOM (MIT), Lucide (ISC), playwright-core (Apache-2.0) | RETRIEVED |
| OF-05 | https://github.com/openfilm/openfilm/blob/main/TRADEMARK.md | 2026-11-09 | MIT covers code, not name and logo; forks need own name and icon; "hosted service" may not use the name | RETRIEVED |
| OF-06 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/SPEC.md | 2026-11-09 | OpenFilm Protocol 0.1 (draft): film.html, window.film, frame(t), hosts, versioning | RETRIEVED |
| OF-07 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/package.json | 2026-11-09 | Published package: one runtime dependency (playwright-core 1.61.1), exports map, files list excluding bulky library media | RETRIEVED |
| OF-08 | https://github.com/openfilm/openfilm/blob/main/package.json and pnpm-workspace.yaml | 2026-11-09 | Monorepo layout: packages/*, apps/*, pnpm 9.15.9, Node >=22.18 for development | RETRIEVED |
| OF-09 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/package.json | 2026-11-09 | Desktop app deps: Electron 44, electron-builder, ACP adapters, pi-coding-agent, gsap, lexical, zustand; no license field | RETRIEVED |
| OF-10 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/bin/openfilm.mjs | 2026-11-09 | CLI commands and help text (open, look, render, get, canvas, skills, skill, update, doctor) | RETRIEVED |
| OF-11 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/MANUAL.md and manual/*/SKILL.md | 2026-11-09 | The manual an agent is told to follow; skills edit, media, canvas | RETRIEVED |
| OF-12 | https://github.com/openfilm/openfilm/blob/main/skills/openfilm/SKILL.md | 2026-11-09 | The installable skill is a thin pointer to `npx -y openfilm@latest` | RETRIEVED |
| OF-13 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/server.mjs | 2026-11-09 | Studio server: 127.0.0.1 only, launch key, two origins, DNS-rebinding guard | RETRIEVED |
| OF-14 | https://github.com/openfilm/openfilm/blob/main/SECURITY.md | 2026-11-09 | "Studio is a server on your machine ... listens on 127.0.0.1 only" | RETRIEVED |
| OF-15 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/websocket.mjs | 2026-11-09 | Hand-written server-to-page WebSocket for events | RETRIEVED |
| OF-16 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/person-merge.mjs and person-edits.mjs | 2026-11-09 | Three-way merge of agent writes versus person edits, in memory, inferred base | RETRIEVED |
| OF-17 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/ops.mjs | 2026-11-09 | Edit operation vocabulary on film.html (set, move, insert, remove, split, props, stage, track, reorder, captions, keyframes) | RETRIEVED |
| OF-18 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/history.mjs | 2026-11-09 | Versions are a private git repo in `.film/history`; media stored by content outside git | RETRIEVED |
| OF-19 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/auto-versions.mjs | 2026-11-09 | Auto versions: idle 2 min, max 10 min, agent-turn boundaries | RETRIEVED |
| OF-20 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/ui/src/editor/undo.ts | 2026-11-09 | Undo computed by clip id from two film values, not file snapshots | RETRIEVED |
| OF-21 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/render.mjs, encoders.mjs, host.mjs, shared.mjs, loudness.mjs | 2026-11-09 | Renderer: Playwright Chromium frames, ffmpeg encode, BT.709, audio mix via ffmpeg, loudness | RETRIEVED |
| OF-22 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/look.mjs and problems.mjs | 2026-11-09 | Quality inspection (`look`) and local problem log with redaction | RETRIEVED |
| OF-23 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/exports.mjs, nle.mjs, fcpxml.mjs, jianying.mjs | 2026-11-09 | Exports: video codecs, GIF, stems, stills, xmeml/FCPXML, Jianying/CapCut drafts | RETRIEVED |
| OF-24 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/clip-motion.mjs | 2026-11-09 | Keyframes written as CSS @keyframes in film.html's style | RETRIEVED |
| OF-25 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/agents.mjs and agent-skills.mjs | 2026-11-09 | Desktop chat drives agents over Agent Client Protocol (ACP); list of supported agents; handling of agents' own MCP servers | RETRIEVED |
| OF-26 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/ffmpeg-runtime.mjs | 2026-11-09 | Installer bundles static FFmpeg builds described as GPL-3.0; pinned sha256 | RETRIEVED |
| OF-27 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/library/LICENSE.md | 2026-11-09 | Library content CC0 1.0 by OpenFilm; emoji stickers Microsoft Fluent Emoji MIT; sounds generated with ElevenLabs on a paid plan | RETRIEVED |
| OF-28 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/providers/openfilm.mjs and sign-in.mjs | 2026-11-09 | OpenFilm account service (credits, `POST /v1/media/run`), PKCE sign-in to localhost | RETRIEVED |
| OF-29 | https://github.com/openfilm/openfilm/blob/main/CONTRIBUTING.md | 2026-11-09 | Contributions are MIT, no CLA; provider policy; trademark pointer | RETRIEVED |
| OF-30 | https://github.com/openfilm/openfilm/blob/main/docs/openfilm.webp | 2026-11-09 | Official Studio screenshot (1280x720) used for the UI observations | RETRIEVED |
| OF-31 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/ui/src/globals.css, components/BrandLogo.tsx, WorkspaceEditor.tsx, Timeline.tsx | 2026-11-09 | Design tokens, logo SVG, dockable panes, 5,092-line timeline component | RETRIEVED |
| OF-32 | https://api.github.com/repos/openfilm/openfilm/commits?per_page=5 | 2026-11-09 | Commit activity: v0.3.2 on 2026-11-09, v0.3.1 on 2026-11-08 | RETRIEVED |
| OF-33 | https://api.github.com/repos/openfilm/openfilm/releases?per_page=6 | 2026-11-09 | Latest GitHub release v0.3.1 (2026-11-08) with macOS and Windows installers; no Linux desktop installer in the asset list returned | RETRIEVED |
| OF-34 | https://api.github.com/search/issues?q=repo:openfilm/openfilm+mcp+in:title,body | 2026-11-09 | 12 issues mention MCP, all about agents' own MCP servers or search providers; none is an OpenFilm MCP server | RETRIEVED |
| OF-35 | https://github.com/openfilm/openfilm/issues/303 | 2026-11-09 | Third-party 46-item defect list from a 30 minute film on 0.2.6 (render resume, no clip keyframes at that version, no loudness chain, MCP tools not reaching model). A user report, not verified by us | RETRIEVED |
| OF-36 | https://registry.npmjs.org/openfilm (via `npm view openfilm`, `npm pack openfilm`) | 2026-11-09 | openfilm@0.3.1, MIT, 15 versions, 1 dependency, 50.9 MB unpacked, maintainer animspark | RETRIEVED |
| OF-37 | `npm view <pkg> license` for 27 direct dependencies (see audit section 9) | 2026-11-09 | Declared licence of each direct dependency | RETRIEVED (declared field only; licence texts not read) |
| OF-38 | https://openfilm.dev/ | 2026-11-09 | Product site (FAQ and README claims as relayed by orchestrator briefing) | RETRIEVED |
| OF-39 | https://openfilm.dev/terms/ (Last updated November 3, 2026) | 2026-11-09 | Terms: MIT governs code; optional service with credits (500 credits per US dollar); name and logo excluded from MIT; library usable commercially | RETRIEVED |
| OF-40 | https://openfilm.dev/privacy/ (Last updated November 3, 2026) | 2026-11-09 | Local-first: projects stay on computer; no analytics; service receives only what user sends | RETRIEVED |
| OF-41 | https://openfilm.dev/pricing | 2026-11-09 | Returned HTTP 404. Pricing is stated to be on the account's own Pricing page, which is behind login | UNRETRIEVED (prices UNVERIFIED) |
| OF-42 | https://github.com/openfilm/examples | 2026-11-09 | Examples repo named in README; contents not audited | UNRETRIEVED (examples licences UNVERIFIED) |
| OF-43 | Installer binaries (OpenFilm-arm64.dmg, OpenFilm-Setup-x64.exe) | 2026-11-09 | Not downloaded. Bundled FFmpeg build flags, bundled notices and signing state are UNVERIFIED from the binary; only the source-side description in OF-26 was read | UNRETRIEVED |
| OF-44 | Transitive dependency licences (pnpm-lock.yaml lists 538 package entries) | 2026-11-09 | Lockfile read only for count. Per-package licence texts for transitive packages were not enumerated | UNRETRIEVED (transitive licences UNVERIFIED, see audit section 9) |
| OF-45 | Live Studio UI run (interactive) | 2026-11-09 | Not run in this sandbox. UI observations come from the official screenshot (OF-30) and source (OF-31) | UNRETRIEVED (live interaction UNVERIFIED) |

## Competitor sources (FEAT-002, Part 2). All retrieved 2026-11-09

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| CP-01 | https://api.github.com/repos/remotion-dev/remotion (and /releases/latest) | 2026-11-09 | Remotion: 71,980 stars, SPDX NOASSERTION, created 2020-06-23, pushed 2026-11-09, 209 open issues, release v4.0.542 on 2026-11-09 | RETRIEVED |
| CP-02 | https://www.remotion.dev/docs/license | 2026-11-09 | Remotion licence and pricing entry point (free eligibility, company licence) | PARTIAL (page nav and headings read; full text via CP-06) |
| CP-03 | https://www.remotion.dev/pricing | 2026-11-09 | Free for individuals and companies up to 3 people; Company licence $250 [ERRATUM: $250 is Mux credits, the Company License is pay according to usage; see FM-25 and the correction note below]; Creators $25/mo per seat; Automators $0.01 per render, $100/mo minimum; Enterprise from $500/mo, Editor Starter included | RETRIEVED |
| CP-04 | https://www.remotion.dev/docs/ai/mcp | 2026-11-09 | Hosted Remotion MCP shut down 2026-10-26; reasons given (token cost, install difficulty, unreliable agent invocation, duplicates /remotion-docs skill) | RETRIEVED |
| CP-05 | https://www.remotion.dev/docs/ai/ | 2026-11-09 | Remotion AI docs: coding agents, skills, plugins, WebMCP nav entry | PARTIAL (WebMCP page not read) |
| CP-06 | https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md | 2026-11-09 | Custom two-tier Remotion licence (free for individuals/small companies; company licence for larger for-profits) | PARTIAL (first 900 chars read) |
| CP-07 | https://github.com/heygen-com/hyperframes and https://api.github.com/repos/heygen-com/hyperframes | 2026-11-09 | HyperFrames: Apache-2.0, 81,574 stars, created 2026-03-10, pushed 2026-11-09, 234 open issues, v0.9.26; README: skills, Claude Code plugin, Studio app downloads | RETRIEVED |
| CP-08 | https://hyperframes.studio/pricing | 2026-11-09 | Free plan (3 AI clips/mo, 5 cloud exports/mo) and Pro $25/mo (25,000 credits); Studio free with own Claude Code; supported agents list | RETRIEVED |
| CP-09 | https://hyperframes.heygen.com/guides/mcp | 2026-11-09 | Hosted HyperFrames MCP (beta) at mcp.heygen.com/mcp/hyperframes/, HeyGen account, cloud rendering, stated current limits; docs nav lists browser editor pages | RETRIEVED |
| CP-10 | https://hyperframes.heygen.com/studio-app | 2026-11-09 | Studio app for Mac/Windows/Linux, free, sign in with HeyGen account | RETRIEVED |
| CP-11 | https://hyperframes.heygen.com/guides/free-agents | 2026-11-09 | "HyperFrames is free; the agent is the only cost"; OpenCode free models in Studio; Code2Video benchmark claim (vendor) | RETRIEVED |
| CP-12 | https://api.npmjs.org/downloads/point/last-week/{remotion,hyperframes,openfilm} | 2026-11-09 | Weekly npm downloads 2026-11-02 to 2026-11-08: remotion 3,425,895; hyperframes 1,397,675; openfilm 13,349 | RETRIEVED |
| CP-13 | https://github.com/ChatCut-Inc/agent-plugin (README, API) | 2026-11-09 | ChatCut agent plugins: remote MCP api.chatcut.io/api/external-mcp/mcp (OAuth), Desktop local MCP, supported agents, Apache-2.0, 1,023 stars, created 2026-06-25 | RETRIEVED |
| CP-14 | https://chatcut.io/pricing | 2026-11-09 | ChatCut tiers: Free (60 min web export), $21 annual / $25 monthly (100 credits), $38 / $50 (200 credits), $141 / $200 (800 credits) | RETRIEVED |
| CP-15 | https://github.com/VelornLabs/velorn (README, API, releases) | 2026-11-09 | Velorn: GPL-3.0, 527 stars, v0.3.37 on 2026-10-12, 100+ MCP tools (README), generation needs local ComfyUI | RETRIEVED |
| CP-16 | https://velorn.ai | 2026-11-09 | Velorn site: open source, Director Mode, MCP automation, downloads for three OSes | RETRIEVED |
| CP-17 | https://github.com/x777/frontstage (README, API, releases) | 2026-11-09 | Frontstage candidate: GPL-3.0, 14 stars, v0.2.0 2026-09-12, 51-tool MCP server (README claim), fal.ai and OpenRouter BYOK; identity vs founder's "Frontstage" UNVERIFIED | RETRIEVED |
| CP-17x | https://frontstage.ai , https://frontstage.video , https://cutline.video | 2026-11-09 | Connection failed | UNRETRIEVED |
| CP-18 | https://github.com/aviralj02/cutline , https://github.com/Aepzie/cutline , https://github.com/Mehal45/Cutline , https://github.com/jt2qrtp29t-netizen/Cutline (READMEs, API) | 2026-11-09 | Four unrelated "Cutline" repos (0 to 10 stars each); none confirmed as the intended product | RETRIEVED (identity UNVERIFIED) |
| CP-19 | https://www.tella.com/pricing | 2026-11-09 | Tella Pro $13 and Premium $19 per user/month; credits power the Tella Agent; export formats | RETRIEVED |
| CP-20 | https://www.tella.com/mcp | 2026-11-09 | Tella remote MCP (api.tella.com/mcp), supported clients, Video Skills directory | RETRIEVED |
| CP-21 | https://www.descript.com/pricing | 2026-11-09 | Descript Hobbyist/Creator/Business prices (two figures shown per plan, annual vs monthly), media hours, AI credits | RETRIEVED (annual/monthly assignment inferred) |
| CP-22 | https://www.descript.com/mcp and https://help.descript.com/developers | 2026-11-09 | Descript hosted MCP: sign in with Descript account, edits land in a project; API docs exist | PARTIAL (API docs not read) |
| CP-23 | https://invideo.io/pricing | 2026-11-09 | invideo Starter listed $10/seat/mo annual (struck $20), 400 credits, multiplayer on higher tiers | PARTIAL (upper tiers not captured) |
| CP-24 | https://invideo.io/mcp/ | 2026-11-09 | invideo MCP at mcp.invideo.io/mcp; marketing claim of NLE timeline editing; CLI repo named | RETRIEVED (behaviour UNVERIFIED) |
| CP-25 | https://www.capcut.com/pricing | 2026-11-09 | CapCut Free, Pro $19.99/mo, Ultra $79/mo, Seedance per-second prices | RETRIEVED |
| CP-26 | https://higgsfield.ai/pricing | 2026-11-09 | Page loads but plan prices not extractable | UNRETRIEVED (prices UNVERIFIED) |
| CP-27 | https://higgsfield.ai/mcp | 2026-11-09 | Higgsfield MCP at mcp.higgsfield.ai/mcp; generation and remake tools | RETRIEVED |
| CP-28 | https://runwayml.com/pricing | 2026-11-09 | Runway Free; first paid tiers $12 and $28 annual ($15, $35 monthly); Runway MCP listed on paid tiers | PARTIAL (plan names not captured) |
| CP-29 | https://runway.com/mcp | 2026-11-09 | Runway MCP for ChatGPT, Claude, Grok Bot, Cursor, Replit; generation focus | RETRIEVED |
| CP-30 | https://www.veed.io/pricing and https://www.veed.io/mcp | 2026-11-09 | JavaScript app shell; prices and MCP not readable | UNRETRIEVED |
| CP-31 | https://www.adobe.com/products/premiere/plans.html , /products/premiere.html | 2026-11-09 | HTTP 403 | UNRETRIEVED |
| CP-32 | https://www.blackmagicdesign.com/products/davinciresolve | 2026-11-09 | Resolve free version and Studio "Buy Online Now $236" displayed | RETRIEVED |
| CP-33 | https://shotstack.io/pricing/ | 2026-11-09 | Shotstack pay-as-you-go 20 cents/min and plans $39 to $499/month; AI generation during render; white-label editor | RETRIEVED |
| CP-34 | https://shotstack.io/docs/guide/ | 2026-11-09 | Docs entry reachable; "Agentic video editing" shown in nav; detail page 404 | PARTIAL |
| CP-35 | https://news.ycombinator.com/item?id=50368804 (Launch HN: Kino AI, 2026-11-04) via https://hn.algolia.com/api/v1/items/50368804 | 2026-11-09 | Kino AI (YC S23) launch: Remotion-based, multiplayer, review, templates; community comments | RETRIEVED |
| CP-36 | https://kino.ai/pricing | 2026-11-09 | Kino plan structure (Free, Editor, Editor Plus), credits, proxy storage, Seedance $75 per seat per month; dollar prices not rendered | PARTIAL |
| CP-37 | https://kino.ai/docs/mcp | 2026-11-09 | Kino MCP is local through the desktop app (127.0.0.1:45680), free tier 100 metered MCP calls per week | RETRIEVED |
| CP-38 | https://api.github.com/search/repositories?q=topic:remotion , topic:hyperframes , "mcp video editor" , "agent video editing mcp" , topic:video-editing+topic:mcp | 2026-11-09 | Discovery of new competitors with stars, licences, push dates | RETRIEVED |
| CP-39 | GitHub API repo records for OpenMontageInc/OpenMontage, 0xsline/OpenChatCut, palmier-io/palmier-pro, jub0t/Concat, pireel/pireel, WeftCut/WeftCut, ronak-create/FableCut, cartesiancs/cartcut, KyaniteLabs/kinocut, kajisho5/ffmpeg-skill, digitalsamba/claude-code-video-toolkit, nexu-io/html-video, mrbuslov/capcut-ai-editor, xuliang2024/cutcli-cookbook | 2026-11-09 | Stars, licences, created and last push dates used in COMPETITOR_ANALYSIS section 4 | RETRIEVED (descriptions only; code not audited) |
| CP-40 | https://github.com/hetpatel-11/Adobe_Premiere_Pro_MCP , https://github.com/leancoderkavy/premiere-pro-mcp , https://github.com/Dakkshin/after-effects-mcp | 2026-11-09 | Third-party MCP wrappers for Premiere and After Effects (839, 503, 876 stars) | RETRIEVED (API records only) |
| CP-41 | https://news.ycombinator.com/item?id=46732672 (Show HN: FreeMotion) | 2026-11-09 | Browser Remotion editor for the Claude Code workflow | RETRIEVED |
| CP-43 | https://github.com/shotstack/shotstack-studio-sdk | 2026-11-09 | Shotstack Studio SDK: 61 stars, NOASSERTION licence, pushed 2026-11-03 | RETRIEVED (API record) |
| CP-45 | https://github.com/remotion-dev/remotion/discussions and https://github.com/heygen-com/hyperframes/discussions (list pages) | 2026-11-09 | Ecosystem companions (Lampo, 1human, Veyrul) posted in discussions | RETRIEVED (titles; some bodies read) |
| CP-46 | https://news.ycombinator.com/item?id=50291424 (Show HN: Tella agentic video editing, 2026-10-29) | 2026-11-09 | Tella in-app agent uses the same tools as its MCP | RETRIEVED |

## Customer evidence sources (FEAT-002, Parts 4 and 12). All retrieved 2026-11-09

The CU ids used in `CUSTOMER_PROBLEM_RESEARCH.md` are the evidence-log ids in section 1 of that file. Every id below can be resolved from this register alone: one row per id with its URL, date, read depth and status. Read depth is explained in `CUSTOMER_PROBLEM_RESEARCH.md` section 1.0; "title only" means the content was not read and the item is a title-level signal, not a verified finding. Ids CU-98 and CU-99a to CU-99d (unreachable sources) follow in the families table. Where the grouped family table further down gives a more cautious status, that status governs.

### Per-id rows

| id | URL | date | read depth (see CUSTOMER_PROBLEM_RESEARCH.md section 1.0) | status |
|---|---|---|---|---|
| CU-01 | https://github.com/remotion-dev/remotion/discussions/6841 | 2026-03-15 | Full (discussion body, web fetch) | RETRIEVED |
| CU-02 | https://github.com/heygen-com/hyperframes/issues/3285 | 2026-08-15 | Full (issue 3285 body via GitHub API) | RETRIEVED |
| CU-03 | https://www.adithyan.io/blog/codex-text-effects-toolchain | 2026-02 (HN 2026-02-09) | Full (blog post) | RETRIEVED |
| CU-04 | https://news.ycombinator.com/item?id=46945931 (comment id 46946179) | 2026-02-09 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-05 | https://news.ycombinator.com/item?id=50368804 (comment id 50369261) | 2026-11-04 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-06 | https://news.ycombinator.com/item?id=46732672 | 2026-01-23 | Full (Show HN item, CP-41) | RETRIEVED |
| CU-07 | https://news.ycombinator.com/item?id=50368804 (comment id 50369794) | 2026-11-04 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-08 | https://github.com/remotion-dev/remotion/issues/11630 and https://github.com/remotion-dev/remotion/issues/10736 | 2026-09-24, 2026-08-22 | Not recorded (issues 11630, 10736 retrieved) | RETRIEVED (depth not recorded) |
| CU-10 | https://github.com/heygen-com/hyperframes/issues/6708 | 2026-10-29 | Full (issue 6708 body) | RETRIEVED |
| CU-11 | https://github.com/heygen-com/hyperframes/issues/6181 | 2026-10-24 | Full (issue 6181 body) | RETRIEVED |
| CU-12 | https://github.com/heygen-com/hyperframes/discussions/7200 | 2026-11-05 | Full (discussion 7200 retrieved) | RETRIEVED |
| CU-13 | https://github.com/remotion-dev/remotion/discussions/13001 | 2026 (date not read) | Title | RETRIEVED (title only) |
| CU-20 | https://github.com/heygen-com/hyperframes/issues/6530 | 2026-10-27 | Full (issue 6530 body) | RETRIEVED |
| CU-21 | https://github.com/heygen-com/hyperframes/issues/7406 | 2026-11-08 | Full (issue 7406 body) | RETRIEVED |
| CU-22 | https://github.com/heygen-com/hyperframes/issues/6606 | 2026-10-28 | Full (issue 6606 body) | RETRIEVED |
| CU-23 | https://github.com/heygen-com/hyperframes/issues/7407 | 2026-11-08 | Full (issue 7407 body) | RETRIEVED |
| CU-24 | https://github.com/heygen-com/hyperframes/issues/4435 and https://github.com/heygen-com/hyperframes/issues/5888 | 2026-09-24, 2026-10-19 | Title (issues 4435 and 5888) | RETRIEVED (title only) |
| CU-25 | https://github.com/heygen-com/hyperframes/pull/7410 | 2026-11-08 | Not recorded (PR 7410 listed as retrieved; the register does not list it among bodies read) | RETRIEVED (depth not recorded) |
| CU-26 | https://github.com/openfilm/openfilm/issues/303 | 2026-10-29 | Partial (issue 303 read to item 5 of 46) | PARTIAL |
| CU-27 | https://github.com/openfilm/openfilm/issues/57 , https://github.com/openfilm/openfilm/issues/181 , https://github.com/openfilm/openfilm/issues/209 | 2026-10-17, 10-22, 10-24 | Title (issues 57, 181, 209) | RETRIEVED (title only) |
| CU-28 | https://github.com/0xsline/OpenChatCut/issues/223 , https://github.com/0xsline/OpenChatCut/issues/175 | 2026-10-19, 2026-09-26 | Issue 223 Title; issue 175 Partial (body partly read) | PARTIAL |
| CU-29 | https://github.com/remotion-dev/remotion/issues/12817 | 2026-10-29 | Title (Remotion issue 12817) | RETRIEVED (title only) |
| CU-30 | https://github.com/remotion-dev/remotion/discussions/5204 | 2025-04-28 | Title (Remotion discussion 5204) | RETRIEVED (title only) |
| CU-31 | https://github.com/heygen-com/hyperframes/issues/5885 | 2026-10-19 | Title (HyperFrames issue 5885) | RETRIEVED (title only) |
| CU-35 | https://github.com/heygen-com/hyperframes/pull/5602 | 2026-10-14 | Not recorded (PRs 5602, 6546, 6791 not itemised in the register) | RETRIEVED (depth not recorded) |
| CU-36 | https://github.com/openfilm/openfilm/issues/303 (item 4) | 2026-10-29 | Partial (issue 303, item 4) | PARTIAL |
| CU-37 | https://github.com/remotion-dev/remotion/issues/12439 | 2026-10-21 | Title (Remotion issue 12439) | RETRIEVED (title only) |
| CU-40 | https://github.com/heygen-com/hyperframes/issues/340 | 2026-04-19 | Full (issue 340 body) | RETRIEVED |
| CU-41 | https://news.ycombinator.com/item?id=50368804 (comment id 50370451) | 2026-11-04 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-42 | https://github.com/heygen-com/hyperframes/discussions/5172 and https://github.com/remotion-dev/remotion/discussions/12049 | 2026 | Title (discussions 5172 and 12049) | RETRIEVED (title only) |
| CU-45 | https://github.com/openfilm/openfilm/pull/61 , #172, #173, #178, #191, #192, #193, #426 | 2026-10-17 to 2026-11-09 | Title (eight OpenFilm PRs) | RETRIEVED (title only) |
| CU-46 | https://github.com/0xsline/OpenChatCut/issues/225 | 2026-10-21 | Title (OpenChatCut issue 225) | RETRIEVED (title only) |
| CU-47 | https://kino.ai/docs/mcp (nav shows "Import from other editors") | 2026-11-09 | Page (navigation entry only) | RETRIEVED |
| CU-50 | https://www.remotion.dev/docs/ai/mcp | page updated 2026-11-09 | Page (Remotion MCP page, same as CP-04) | RETRIEVED |
| CU-51 | https://github.com/openfilm/openfilm/issues/303 (item 5) | 2026-10-29 | Partial (issue 303, item 5) | PARTIAL |
| CU-52 | https://github.com/remotion-dev/remotion/issues/11809 , https://github.com/remotion-dev/remotion/issues/12439 , https://github.com/heygen-com/hyperframes/issues/5467 | 2026-09-29, 2026-10-21, 2026-10-11 | Title (Remotion issues 11809, 12439; HyperFrames issue 5467) | RETRIEVED (title only) |
| CU-53 | https://news.ycombinator.com/item?id=50368804 (comment id 50369261) | 2026-11-04 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-55 | https://github.com/heygen-com/hyperframes/discussions/5957 | 2026-10-20 | Full (discussion 5957 retrieved) | RETRIEVED |
| CU-56 | https://news.ycombinator.com/item?id=50368804 (comment id 50370367) | 2026-11-04 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-60 | https://news.ycombinator.com/item?id=50368804 (comment id 50369429) | 2026-11-04 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-61 | https://github.com/heygen-com/hyperframes/issues/6708 | 2026-10-29 | Full (issue 6708 body) | RETRIEVED |
| CU-62 | https://github.com/remotion-dev/remotion/discussions/12123 | 2026-10-08 | Title (Remotion discussion 12123) | RETRIEVED (title only) |
| CU-63 | https://github.com/heygen-com/hyperframes/pull/7135 | 2026-11-04 | Not recorded (PR 7135) | RETRIEVED (depth not recorded) |
| CU-65 | https://news.ycombinator.com/item?id=50368804 (comment id 50375834) | 2026-11-06 | Full (individual HN comments, Algolia API) | RETRIEVED |
| CU-66 | https://github.com/remotion-dev/remotion/discussions/13062 | 2026 | Title (Remotion discussion 13062) | RETRIEVED (title only) |

### Source families and retrieval status (grouped view)



| id range | URL family | what it proves | status |
|---|---|---|---|
| CU-01 | https://github.com/remotion-dev/remotion/discussions/6841 | Request for hands-on editing (body read via web fetch) | RETRIEVED |
| CU-02, 10, 11, 20 to 25, 40, 52 (HyperFrames) | https://github.com/heygen-com/hyperframes/issues/{3285,6708,6181,6530,7406,6606,7407,4435,5888,340,5467} and /pull/7410 | User reports on editing, revisions, rendering and style reuse; issue bodies for 6708, 7407, 6606, 6530, 340, 6181, 3285, 7406 read via GitHub API | RETRIEVED (4435, 5888, 5885, 5467 titles only) |
| CU-12, 55 | https://github.com/heygen-com/hyperframes/discussions/{7200,5957} | Caption retiming companion (founder-affiliated); token-usage request | RETRIEVED |
| CU-26, 27, 36, 51 (OpenFilm) | https://github.com/openfilm/openfilm/issues/{303,57,181,209} | 46-defect report on a 30 minute film; Windows and render issues | RETRIEVED (303 read to item 5 only; others titles) |
| CU-45 | https://github.com/openfilm/openfilm/pull/{61,172,173,178,191,192,193,426} | Export-fidelity PRs | RETRIEVED (titles) |
| CU-28, 46 (OpenChatCut) | https://github.com/0xsline/OpenChatCut/issues/{175,223,225} | Windows export failures, agent export request | RETRIEVED (175 body partial; others titles) |
| CU-29, 37, 52 (Remotion) | https://github.com/remotion-dev/remotion/issues/{12817,12439,11809} and /discussions/{5204,13001,12123,13062,12049} | Render hang, skill drift, titles of discussion posts | RETRIEVED (titles only) |
| CU-08 | https://github.com/remotion-dev/remotion/issues/{11630,10736} | Maintainer building visual editing | RETRIEVED |
| CU-03 | https://www.adithyan.io/blog/codex-text-effects-toolchain | Creator case study: 8 to 9 hours, "took longer than manual editing" | RETRIEVED |
| CU-04 | https://news.ycombinator.com/item?id=46945931 | Reader reaction to the same post | RETRIEVED |
| CU-05, 07, 41, 53, 56, 60, 65 | https://news.ycombinator.com/item?id=50368804 (comments) | Launch HN comments on iteration cost, templates, nudging, exports | RETRIEVED |
| CU-50 | https://www.remotion.dev/docs/ai/mcp | Remotion MCP shutdown (same as CP-04) | RETRIEVED |
| CU-98 | Reddit: https://www.reddit.com/r/ClaudeAI/ , https://old.reddit.com/ , r/remotion , r/vibemotion | HTTP 403 "Blocked" for HTML and JSON | UNRETRIEVED |
| CU-99a | Discord invites (HyperFrames https://discord.gg/fzbdWyjphr, Velorn) | Invite page only; no message content | UNRETRIEVED |
| CU-99b | YouTube search and video comment pages | Search page is a script shell; no comments obtained | UNRETRIEVED |
| CU-99c | Trustpilot, G2, Capterra, Product Hunt for Descript, CapCut, VEED, invideo, Runway, Tella, ChatCut | HTTP 403 | UNRETRIEVED |
| CU-99d | HN Algolia comment searches ("remotion", "hyperframes", "claude code video editing") | Few relevant comments; other results irrelevant | RETRIEVED (low yield) |

## FEAT-003 sources (Parts 5 to 10)

Method note: pages were fetched with `curl` (User-Agent Mozilla/5.0) on 2026-11-09 and converted to text; saved copies are in `.agents/scratch-nebula/f3/` (outside the deliverable folder). Documentation pages mostly show **no publication date**, so the retrieval date is the only date; version numbers and dates are given when the page or API states them. "RETRIEVED" means the page loaded and the cited facts were read; it does not mean the product was tested. Search terms against the retrieved MCP 2026-07-28 tools page found no `readOnlyHint` string (annotation status in that revision is UNVERIFIED).

**Correction note on CP-03 (added by FEAT-003, original row left unchanged):** the Remotion pricing page re-read on 2026-11-09 shows "$250 Mux credits (for new Mux customers)" beneath the Company License card. The CP-03 phrase "Company licence $250" appears to have mistaken that Mux credit line for a licence price. The Company License is shown as "Pay according to usage". Use FM-25 for Remotion prices.

### Formats and project compatibility (FM)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| FM-01 | https://www.remotion.dev/docs/composition | 2026-11-09 | Remotion `<Composition>` registers a video (id, size, fps, duration, component, props) | RETRIEVED |
| FM-02 | https://www.remotion.dev/docs/player | 2026-11-09 | Remotion Player embeds compositions in a web app | RETRIEVED (not read in depth) |
| FM-03 | https://www.remotion.dev/docs/ssr | 2026-11-09 | Server-side rendering path exists | RETRIEVED (not read in depth) |
| FM-04 | https://www.remotion.dev/docs/lambda | 2026-11-09 | Lambda rendering: parallel functions each render a part; AWS concurrency limit applies; "fastest and most scalable" (vendor claim) | RETRIEVED |
| FM-05 | https://www.remotion.dev/docs/sequence | 2026-11-09 | `<Sequence>` time placement primitive | RETRIEVED |
| FM-06 | https://www.remotion.dev/docs/interpolate | 2026-11-09 | `interpolate()` animation primitive | RETRIEVED |
| FM-07 | https://www.remotion.dev/docs/lottie | 2026-11-09 | Remotion has a Lottie integration | RETRIEVED (not read in depth) |
| FM-08 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/README.md | 2026-11-09 | HyperFrames: HTML + data attributes, seekable animation (GSAP, CSS, Lottie, Three.js, Anime.js, WAAPI), headless Chrome seeks each frame, FFmpeg encode, packages, Apache-2.0, "no per-render fees or commercial-use thresholds", skills for Claude Code, Codex, Cursor, Gemini CLI | RETRIEVED |
| FM-09 | https://hyperframes.heygen.com/concepts/compositions | 2026-11-09 | `data-composition-id`, `data-start`, `data-duration`, `data-track-index`, nested compositions, `window.__timelines[...]` registering a paused GSAP timeline | RETRIEVED |
| FM-10 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/LICENSE | 2026-11-09 | Apache License 2.0 text at repo root | RETRIEVED |
| FM-11 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/packages/engine/README.md and package.json files of core, engine, producer, studio, player, aws-lambda, gcp-cloud-run, sdk; `npm view` of `hyperframes` and `@hyperframes/*` | 2026-11-09 | Engine uses Puppeteer and `HeadlessExperimental.beginFrame`, `window.__hf` seek protocol; 0.9.26 published 2026-11-09; **no `license` field in the scoped packages' package.json** (CLI package `hyperframes` declares Apache-2.0) | RETRIEVED |
| FM-12 | https://www.remotion.dev/docs/editor-starter , /features-not-included , /buy , /persistance | 2026-11-09 | Editor Starter: $600, own licence plus Remotion licence, layer properties static (no keyframes), no transitions included, state saved to localStorage by default, assets cached in IndexedDB | RETRIEVED |
| FM-13 | https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API | 2026-11-09 | Web Animations API model | RETRIEVED |
| FM-14 | https://developer.mozilla.org/en-US/docs/Web/API/Document/getAnimations | 2026-11-09 | `document.getAnimations()` returns Animation objects for CSS animations/transitions | RETRIEVED |
| FM-15 | https://lottie.github.io/lottie-spec/latest/ | 2026-11-09 | Lottie specification site exists | RETRIEVED (not read in depth) |
| FM-16 | https://api.github.com/repos/airbnb/lottie-web | 2026-11-09 | lottie-web: MIT, 32,390 stars, last push 2025-09-01 | RETRIEVED |
| FM-17 | https://api.github.com/repos/lottie/lottie-spec | 2026-11-09 | lottie-spec: 118 stars, licence NOASSERTION, pushed 2026-06-23 | RETRIEVED |
| FM-18 | https://api.github.com/repos/redotvideo/revideo | 2026-11-09 | Revideo: MIT, 4,195 stars, pushed 2026-07-15 | RETRIEVED (repo facts only) |
| FM-19 | https://api.github.com/repos/motion-canvas/motion-canvas | 2026-11-09 | Motion Canvas: MIT, 19,740 stars, pushed 2026-07-02 | RETRIEVED (repo facts only) |
| FM-20 | https://shotstack.io/docs/api/ | 2026-11-09 | Shotstack Edit, Serve and Ingest APIs; JSON edits posted to the API | RETRIEVED (the-edit-json guide URL returned 404) |
| FM-21 | https://creatomate.com/docs/json/introduction | 2026-11-09 | Creatomate RenderScript JSON with an `elements` array | RETRIEVED (pricing page not analysed) |
| FM-22 | https://hyperframes.heygen.com/_llms/catalog.txt and /_llms/catalog/catalog/scenes-and-demos.txt | 2026-11-09 | HyperFrames catalog: 449 pages; 93 scenes and demos; 3D motion blocks; UI, terminal, chat blocks | RETRIEVED |
| FM-23 | https://hyperframes.studio/design (linked from README) | 2026-11-09 | Named design looks and `frame.md` | UNRETRIEVED (cited via README only) |
| FM-24 | https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md | 2026-11-09 | Free licence for individuals, for-profit organisations with up to 3 employees, non-profits, evaluators; Company licence otherwise; no selling a derivative; note that licence "will slightly change" in Remotion 5.0 | RETRIEVED |
| FM-25 | https://www.remotion.dev/pricing (re-read) | 2026-11-09 | Free for individuals and companies of up to 3 people; Automators $0.01 per render, $100/month minimum, 10,000 renders for $100, named uses "video editors, prompt-to-video apps, and embedding the Remotion Player"; Creators $25/month per seat; Enterprise from $500/month; $250 is Mux credits | RETRIEVED |
| FM-26 | https://www.remotion.dev/docs/license (index page) | 2026-11-09 | Links: License FAQ, Terms and Conditions, **Telemetry ("How Remotion reports rendering usage")** | RETRIEVED (sub-pages not read; what counts as a render is UNVERIFIED) |

### MCP specification and agent integrations (MC)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| MC-01 | https://modelcontextprotocol.io/specification/latest | 2026-11-09 | Latest revision is 2026-07-28; features: resources, prompts, tools; extensions: Tasks, Skills over MCP, MCP Apps | RETRIEVED |
| MC-02 | https://modelcontextprotocol.io/specification/latest/changelog | 2026-11-09 | Changes since 2025-11-25: stateless, no sessions, no initialize, `server/discover`, `subscriptions/listen`, Tasks extension, MRTR, no SSE resumption, `ttlMs`/`cacheScope`, OTel trace context | RETRIEVED |
| MC-03 | https://modelcontextprotocol.io/specification/latest/basic/authorization | 2026-11-09 | OAuth 2.1, RFC 9728 required, RFC 8707 resource indicators, CIMD preferred, DCR deprecated, `iss` validation | RETRIEVED |
| MC-04 | https://modelcontextprotocol.io/specification/latest/basic/transports | 2026-11-09 | Streamable HTTP transport rules | RETRIEVED (read via changelog summary and search; not exhaustively) |
| MC-05 | https://modelcontextprotocol.io/specification/latest/basic/utilities/tasks | 2026-11-09 | Tasks extension: durable handles, polling, statuses, `tasks/update` | RETRIEVED |
| MC-06 | https://modelcontextprotocol.io/specification/latest/basic/utilities/progress | 2026-11-09 | Progress notifications | RETRIEVED (not read in depth) |
| MC-07 | https://modelcontextprotocol.io/specification/latest/server/tools | 2026-11-09 | Tool definition, `outputSchema`, `structuredContent` | RETRIEVED |
| MC-08 | https://modelcontextprotocol.io/specification/latest/server/resources | 2026-11-09 | Resources | RETRIEVED (not read in depth) |
| MC-09 | https://modelcontextprotocol.io/specification/latest/server/prompts | 2026-11-09 | Prompts | RETRIEVED (not read in depth) |
| MC-10 | https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices | 2026-11-09 | Confused deputy, token passthrough forbidden, SSRF, scope guidance | RETRIEVED |
| MC-11 | https://modelcontextprotocol.io/extensions/skills | 2026-11-09 | Skills over MCP extension `io.modelcontextprotocol/skills`, SEP-2640 Final, host support still being implemented | RETRIEVED |
| MC-12 | https://modelcontextprotocol.io/registry/about | 2026-11-09 | Official MCP Registry in preview | RETRIEVED |
| MC-13 | https://developers.openai.com/codex/mcp | 2026-11-09 | Codex MCP: STDIO and Streamable HTTP, bearer, OAuth (CIMD, DCR), `codex mcp add/login`, config.toml, server instructions (first 512 chars), tool allow lists | RETRIEVED |
| MC-14 | https://developers.openai.com/codex/skills | 2026-11-09 | Codex skills: `SKILL.md`, `.agents/skills` scan order, `$skill-installer` | RETRIEVED |
| MC-15 | https://developers.openai.com/codex/plugins | 2026-11-09 | Codex plugins, Plugins Directory, marketplaces | RETRIEVED |
| MC-16 | https://developers.openai.com/codex/plugins/build | 2026-11-09 | Plugin packaging (root `plugin.json`, `mcp.json`), universal directory shared by ChatGPT and Codex, publish through submission portal with review | RETRIEVED |
| MC-17 | https://code.claude.com/docs/en/mcp | 2026-11-09 | Claude Code MCP: `claude mcp add --transport http`, OAuth via /mcp, v1/v2 runtimes (v2 speaks 2026-07-28), tasks beta (v2.1.304+), timeouts, auto-backgrounding after 2 minutes, output caps | RETRIEVED |
| MC-18 | https://code.claude.com/docs/en/skills | 2026-11-09 | Claude Code skills (SKILL.md) | RETRIEVED (not read in depth) |
| MC-19 | https://code.claude.com/docs/en/plugins | 2026-11-09 | Claude Code plugins | RETRIEVED |
| MC-20 | https://code.claude.com/docs/en/plugin-marketplaces | 2026-11-09 | `.claude-plugin/marketplace.json`, any git repo can be a marketplace, reserved official names | RETRIEVED |
| MC-21 | https://code.claude.com/docs/en/discover-plugins | 2026-11-09 | `/plugin marketplace add`, official `claude-plugins-official` marketplace | RETRIEVED |
| MC-22 | https://claude.com/docs/directory/publish (reached via https://clau.de/plugin-directory-submission) | 2026-11-09 | Anthropic directory submission: open to paid plans, automated validation and security scan, human review of new plugin listings, MCP connectors Community vs Verified, skills ride in a plugin | RETRIEVED |
| MC-23 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/README.md | 2026-11-09 | Gemini CLI now for Code Assist Standard/Enterprise; free and Google AI Pro/Ultra moved to Antigravity CLI on 2026-06-18 | RETRIEVED |
| MC-24 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/tools/mcp-server.md | 2026-11-09 | Gemini CLI MCP: `httpUrl`, `url`, headers, timeout 600,000 ms, trust, include/exclude tools, resources, OAuth with discovery and DCR | RETRIEVED |
| MC-25 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/extensions/index.md , reference.md , writing-extensions.md | 2026-11-09 | Extensions: install from GitHub URL, `gemini-extension.json`, bundles MCP, skills, commands | RETRIEVED |
| MC-26 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/extensions/releasing.md | 2026-11-09 | Gallery listing by `gemini-cli-extension` topic, crawler 24 to 48 hours, validation | RETRIEVED |
| MC-27 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/skills.md | 2026-11-09 | Gemini skills tiers, `.agents/skills` alias, activate_skill consent | RETRIEVED |
| MC-28 | https://antigravity.google/docs/mcp | 2026-11-09 | Antigravity CLI MCP: Streamable HTTP only, `serverUrl`, manual OAuth, 180 s tool and 300 s connect default timeouts | RETRIEVED |
| MC-29 | https://antigravity.google/docs/cli/gcli-migration | 2026-11-09 | `agy plugin import gemini` converts Gemini extensions | RETRIEVED |
| MC-30 | https://antigravity.google/docs/skills and /docs/plugins | 2026-11-09 | Antigravity skills (`SKILL.md`), `agy plugin`, official marketplace default | RETRIEVED (publishing rules not found) |
| MC-31 | https://cursor.com/docs/context/mcp | 2026-11-09 | Cursor MCP: SSE and Streamable HTTP, OAuth, static OAuth, fixed redirect URLs, supports tools, prompts, resources, roots, elicitation, MCP Apps; allowlist; approval | RETRIEVED |
| MC-32 | https://cursor.com/docs/plugins | 2026-11-09 | Cursor plugins and Agent Plugins standard; Marketplace plugins manually reviewed; team marketplaces | RETRIEVED |
| MC-33 | https://cursor.com/docs/context/skills | 2026-11-09 | Cursor skills locations | RETRIEVED |
| MC-34 | https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/extend-copilot-chat-with-mcp | 2026-11-09 | Copilot MCP in VS Code, Visual Studio, JetBrains, Xcode; prompts and resources in VS Code; org policy "MCP servers in Copilot" | RETRIEVED |
| MC-35 | https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers | 2026-11-09 | Copilot CLI `copilot mcp add --transport http`, HTTP vs deprecated SSE, `~/.copilot/mcp-config.json` | RETRIEVED |
| MC-36 | https://docs.github.com/en/copilot/concepts/agents/about-agent-skills | 2026-11-09 | Copilot agent skills locations, `gh skill` | RETRIEVED |
| MC-37 | https://docs.github.com/en/copilot/concepts/agents/copilot-cli/about-cli-plugins | 2026-11-09 | Copilot plugins across VS Code, CLI, app, cloud | RETRIEVED |
| MC-38 | https://docs.windsurf.com/windsurf/cascade/mcp (redirected to https://docs.devin.ai/desktop/devin-local/customizations) | 2026-11-09 | Windsurf MCP docs now resolve to Devin Local docs: stdio, Streamable HTTP, SSE, OAuth, per-tool approval | RETRIEVED (redirect; Windsurf IDE-specific status UNVERIFIED) |
| MC-39 | https://docs.cline.bot/mcp/mcp-overview | 2026-11-09 | Cline remote servers: `streamableHttp` recommended, omitting `type` defaults to SSE | RETRIEVED |
| MC-40 | https://opencode.ai/docs/mcp-servers/ | 2026-11-09 | OpenCode remote Streamable HTTP, OAuth by default | RETRIEVED |
| MC-41 | https://api.github.com/repos/openfilm/openfilm/issues/87 | 2026-11-09 | OpenFilm removed Gemini CLI from its chat because Google stopped serving it to personal accounts on 2026-06-18 (closed 2026-10-18); quotes Antigravity FAQ (FAQ itself not read) | RETRIEVED |
| MC-42 | https://api.github.com/repos/google-gemini/gemini-cli and /releases/latest | 2026-11-09 | Apache-2.0, 108,746 stars, v0.67.0 on 2026-11-04, pushed 2026-11-09 | RETRIEVED |
| MC-43 | https://developers.openai.com/codex/plugins/submit | 2026-11-09 | Returned HTTP 404; submission and review criteria therefore UNVERIFIED | UNRETRIEVED |
| MC-44 | https://github.com/mcp | 2026-11-09 | GitHub MCP registry page loads; content not analysed | PARTIAL |
| MC-45 | https://code.visualstudio.com/docs/copilot/customization/mcp-servers | 2026-11-09 | HTTP 500 | UNRETRIEVED |
| MC-46 | https://claude.ai/settings/plugins/submit | 2026-11-09 | HTTP 403 (login required) | UNRETRIEVED |

### Creative system and browser APIs (CR)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| CR-01 | https://developer.mozilla.org/en-US/docs/Web/API/File_System_API | 2026-11-09 | File System API overview | RETRIEVED |
| CR-02 | https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker | 2026-11-09 | `showDirectoryPicker`: limited availability, not Baseline, secure context, experimental | RETRIEVED |
| CR-03 | https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system | 2026-11-09 | OPFS is Baseline, widely available | RETRIEVED |
| CR-04 | https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/native-filesystem-api.json | 2026-11-09 | caniuse data for File System Access API: latest listed versions Chrome 160, Edge 156, Opera 139 yes; Firefox 162, Safari TP, iOS Safari 27.2, Chrome Android 157 no | RETRIEVED |
| CR-05 | https://developer.mozilla.org/en-US/docs/Web/API/Window/queryLocalFonts | 2026-11-09 | `queryLocalFonts`: limited availability | RETRIEVED |
| CR-06 | https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API | 2026-11-09 | WebCodecs API and codec notes | RETRIEVED |
| CR-07 | https://caniuse.com/webcodecs | 2026-11-09 | Support table page | PARTIAL (page loaded, table not analysed) |
| CR-08 | OpenFilm library listing (source tarball `packages/openfilm/library/*`) | 2026-11-09 | Counts: effects 71, motions 64, sounds 21, stickers 57, templates 14, text 78, transitions 61, filters 3 | RETRIEVED (directory counts) |

### Architecture, pricing and licensing (AR)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| AR-01 | `npm view` for `hyperframes`, `@hyperframes/*`, `remotion`, `@remotion/*` | 2026-11-09 | HyperFrames 0.9.26 (2026-11-09), Remotion 4.0.542 (2026-11-09) with licence "SEE LICENSE IN LICENSE.md" | RETRIEVED |
| AR-02 | https://developers.cloudflare.com/r2/pricing/ | 2026-11-09 | R2 Standard $0.015/GB-month, Infrequent Access $0.01/GB-month, Class A $4.50/M, Class B $0.36/M, egress free | RETRIEVED |
| AR-03 | https://aws.amazon.com/lambda/pricing/ | 2026-11-09 | Page loads but prices are unrendered template placeholders | UNRETRIEVED (prices UNVERIFIED) |
| AR-04 | https://aws.amazon.com/s3/pricing/ | 2026-11-09 | Same placeholder problem | UNRETRIEVED (prices UNVERIFIED) |
| AR-05 | https://developers.cloudflare.com/stream/pricing/ | 2026-11-09 | Cloudflare Stream: $5 per 1,000 minutes stored, $1 per 1,000 minutes delivered | RETRIEVED (not used in the recommendation) |
| AR-06 | https://creatomate.com/pricing and https://json2video.com/pricing/ | 2026-11-09 | Plan prices visible (Creatomate $45, $108, $274 per month; JSON2Video $49.95, $99.95) but plan limits not extracted | PARTIAL (prices not relied on) |
| AR-07 | https://shotstack.io/pricing/ (CP-33) | 2026-11-09 | Reused from CP-33 | RETRIEVED |

### Security (SE)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| SE-01 | https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html | 2026-11-09 | Validate type (do not trust Content-Type), allow-list extensions, size limit, antivirus/sandbox, ZIP and XML bomb risk | RETRIEVED |
| SE-02 | https://security.snyk.io/research/zip-slip-vulnerability | 2026-11-09 | Zip Slip: arbitrary file overwrite, typically RCE; disclosed 2018-06-05 | RETRIEVED |
| SE-03 | https://cwe.mitre.org/data/definitions/22.html | 2026-11-09 | CWE-22 path traversal | RETRIEVED |
| SE-04 | https://cwe.mitre.org/data/definitions/409.html | 2026-11-09 | CWE-409 improper handling of highly compressed data | RETRIEVED |
| SE-05 | https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html | 2026-11-09 | SSRF prevention guidance | RETRIEVED |
| SE-06 | https://gvisor.dev/docs/ | 2026-11-09 | gVisor: application kernel in a memory-safe language, OCI runtime `runsc` | RETRIEVED |
| SE-07 | https://raw.githubusercontent.com/firecracker-microvm/firecracker/main/README.md | 2026-11-09 | Firecracker: secure, multi-tenant, minimal-overhead micro-VMs | RETRIEVED |

## FEAT-004 sources (Parts 11, 13, 14, 15 and the founder's request on names and UI)

Method note: cloud prices were read from the **official AWS Price List API** JSON files (`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<Service>/current/us-east-1/index.json`), which replace the unrendered marketing pages AR-03 and AR-04. Other price pages were fetched with `curl` (User-Agent Mozilla/5.0) on 2026-11-09 and converted to text. Working copies are in `.agents/scratch-nebula/f4/`.

### Business model and infrastructure prices (BM)

| id | URL | retrieval date | what it proves | status |
|---|---|---|---|---|
| BM-01 | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/us-east-1/index.json | 2026-11-09 (file publication date 2026-10-19) | Fargate US East (N. Virginia): x86 $0.04048 per vCPU-hour, $0.004445 per GB-hour; ARM $0.03238 and $0.00356 | RETRIEVED |
| BM-02 | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/us-east-1/index.json | 2026-11-09 (publication 2026-10-30) | Lambda x86 $0.0000166667 per GB-second (first 6 billion), ARM $0.0000133334; requests $0.20 per million; ephemeral storage $0.0000000309 per GB-second | RETRIEVED |
| BM-03 | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.json | 2026-11-09 (publication 2026-11-09) | S3 Standard $0.023 per GB-month (first 50 TB), $0.022 next 450 TB; PUT/COPY/POST/LIST $0.005 per 1,000; GET $0.004 per 10,000 | RETRIEVED |
| BM-04 | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.json | 2026-11-09 (publication 2026-11-03) | Data transfer out to the internet from US East: $0.09 per GB first 10 TB, $0.085 next 40 TB, $0.07 next 100 TB, $0.05 beyond 150 TB | RETRIEVED |
| BM-05 | https://cloud.google.com/run/pricing | 2026-11-09 | Cloud Run instance-based pricing (tier 1): $0.000018 per vCPU-second, $0.000002 per GiB-second; free tier 240,000 vCPU-seconds and 450,000 GiB-seconds | RETRIEVED (tier 1 column only) |
| BM-06 | https://fly.io/docs/about/pricing/ | 2026-11-09 | Machine prices: shared-cpu-1x 256 MB $2.19 per month, shared-cpu-2x 2 GB $13.39, performance-1x 2 GB $33.00, performance-2x 4 GB $66.00; volumes $0.15 per GB-month | RETRIEVED |
| BM-07 | https://modal.com/pricing | 2026-11-09 | CPU $0.0000131 per core-second, memory $0.00000222 per GiB-second, egress and volume prices listed | RETRIEVED (CPU-only; not tested with Chromium) |
| BM-08 | https://www.hetzner.com/cloud/ | 2026-11-09 | Cloud plans from EUR 5.99 per month; "General Purpose" dedicated-vCPU line shown "starting from" EUR 43.49 per month excluding VAT; exact plan names and specs not captured | PARTIAL |
| BM-09 | https://stripe.com/pricing | 2026-11-09 | 2.9 percent + 30 cents per successful domestic card transaction; +1.5 percent international cards; +1 percent currency conversion | RETRIEVED |

### Name and trademark-adjacent checks (NM). Checks run 2026-11-09 from the sandbox

| id | method | what it covers | status |
|---|---|---|---|
| NM-01 | `GET https://registry.npmjs.org/<name>`: HTTP 404 means no package of that exact name; 200 means taken | npm package names | RETRIEVED (exact-name only; scoped packages and similar names not searched) |
| NM-02 | `GET https://api.github.com/users/<name>` (user or organisation exists = 200) and `GET https://api.github.com/search/repositories?q=<name>+in:name` (total_count) | GitHub accounts and repositories whose name contains the string | RETRIEVED (unauthenticated; rate limited; one run per name) |
| NM-03 | RDAP lookups: .com `https://rdap.verisign.com/com/v1/domain/<name>.com`; .dev and .app `https://pubapi.registry.google/rdap/domain/<name>.<tld>`; .io and .ai `https://rdap.identitydigital.services/rdap/domain/<name>.<tld>` (endpoints from https://data.iana.org/rdap/dns.json; `rdap.org` returned HTTP 429). HTTP 404 means no registration record; 200 means registered. Validated against google.com/.dev/.io/.ai (200) and a nonsense name (404) | Domain registration status | RETRIEVED. **404 is not a purchase guarantee** (reserved, premium or quarantined names, registry delays) |
| NM-04 | `GET https://pypi.org/pypi/<name>/json` and `https://crates.io/api/v1/crates/<name>` for five finalists on 2026-11-09, then for all 11 names on 2026-11-10 (all HTTP 404, no package) | PyPI and crates.io names | RETRIEVED (all 11 names) |
| NM-08 | `GET https://registry.modelcontextprotocol.io/v0/servers?search=<name>` | 2026-11-10 | MCP registry: 0 servers for each of the 11 names | RETRIEVED (name search only) |
| NM-09 | `GET https://itunes.apple.com/search?term=<name>&entity=software&limit=5` | 2026-11-10 | Apple App Store: no app whose name contains any of the 11 strings (results were fuzzy unrelated matches, for example "Reel.AI", "Frame.io") | RETRIEVED (Apple only; Google Play not reachable) |
| NM-10 | `GET https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=<name>.bsky.social` | 2026-11-10 | Bluesky: HTTP 400 (handle not resolved) for all 11 names; control handle `bsky.app` resolved | RETRIEVED |
| NM-11 | `https://registry.npmjs.org/-/v1/search?text=<name>`; GitHub `search/issues`, `search/commits`, `search/repositories` with the bare name | 2026-11-10 | npm full-text total 0 for all 11. GitHub text: all 0 except `reelfinish` (1 unrelated PR, 2 commits, one titled "ReelFinish Update"), `temperframe` (1 repo, `romancewastaken/TemperFramework`) and `cuttemper` (1 repo, `Andy-177/MCPFP-CutTemperature`) | RETRIEVED (unauthenticated, rate limited) |
| NM-12 | `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch="<name>"` | 2026-11-10 | 0 hits for all 11 names | RETRIEVED |
| NM-13 | `https://x.com/<name>` probe with a browser User-Agent | 2026-11-10 | 404 for 10 names and for a random control handle; 200 for `reelfinish` only (suggests an existing profile; weak signal, X pages are not reliably readable) | RETRIEVED (weak) |
| NM-14 | `GET https://api.github.com/search/code?q=<name>` | 2026-11-10 | HTTP 401 "Requires authentication" | UNRETRIEVED (GitHub code search unavailable without a token) |
| NM-05 | General web search (DuckDuckGo returned a robot challenge; Bing returned unrelated results through the fetch tool) | Existing products, companies, trademarks | **UNRETRIEVED**: no web or trademark-register search could be completed |
| NM-06 | USPTO, EUIPO, WIPO trademark registers | Trademarks | **UNRETRIEVED**: not queried. No legal clearance of any kind is claimed |
| NM-07 | https://nebula.tv , https://api.github.com/search/repositories?q=nebula+in:name&sort=stars , https://registry.npmjs.org/-/v1/search?text=nebula , RDAP nebula.com | Conflicts for the codename "Nebula" | RETRIEVED: nebula.tv serves a site titled "Nebula" (Nebula streaming service, identity from general knowledge, not re-verified); nebula.com is registered (RDAP 200) and nebula.io serves a site (HTTP 200); 19,768 GitHub repositories contain "nebula" in the name, top by stars `slackhq/nebula` 18,514 and `vesoft-inc/nebula` 12,465; npm search "nebula" total 992 |

## Verification-status legend

| Label | Meaning |
|---|---|
| RETRIEVED | The page or API loaded on the stated date and the cited facts were read in it |
| PARTIAL | Loaded, but only part of the content was readable or analysed; claims that rely on the unread part are UNVERIFIED |
| UNRETRIEVED | Could not be loaded or read (HTTP error, login wall, script shell, blocked); every dependent claim in the reports is marked UNVERIFIED |
| VERIFIED (in reports) | The fact was read in a primary source on the stated date |
| ASSUMPTION | A number or behaviour chosen by the author; the assumption registers (BUSINESS_MODEL_AND_UNIT_ECONOMICS.md section 9) list them |
| HYPOTHESIS | A claim that needs customer or technical evidence; see CUSTOMER_VALIDATION_PLAN.md |
| RECOMMENDATION | Advice by the author |
| UNVERIFIED | Not found or not checkable; this is not the same as "absent" |

Dates: documentation pages usually show no publication date, so the retrieval date (sandbox clock 2026-11-09) is given. The reports target 2026-11-10.

## All UNRETRIEVED items (affected claims are UNVERIFIED)

| id | what | why | effect |
|---|---|---|---|
| OF-41 | openfilm.dev/pricing | HTTP 404; prices are behind login | OpenFilm service credit prices unknown (only "500 credits per US dollar" from terms, OF-39) |
| OF-42 | github.com/openfilm/examples | Not audited | Example licences unknown |
| OF-43 | OpenFilm installer binaries | Not downloaded | Bundled FFmpeg flags, notices and signing unverified |
| OF-44 | Transitive dependency licences (538 lockfile entries) | Only counted | Full licence scan not done |
| OF-45 | Live Studio UI run | Not possible | UI observations rely on the official screenshot and source |
| CP-17x | frontstage.ai, frontstage.video, cutline.video | Connection failed | Those products unverified |
| CP-26 | higgsfield.ai/pricing | Prices not extractable | Higgsfield prices unknown |
| CP-30 | veed.io/pricing, veed.io/mcp | JavaScript shell | VEED prices and MCP unknown |
| CP-31 | adobe.com Premiere pages | HTTP 403 | Adobe pricing unknown |
| CU-98 | Reddit (www, old, JSON) | HTTP 403 | Reddit evidence absent |
| CU-99a | Discord invites | Invite page only | Discord evidence absent |
| CU-99b | YouTube search and comments | Script shell | YouTube evidence absent |
| CU-99c | Trustpilot, G2, Capterra, Product Hunt | HTTP 403 | Review-site evidence absent |
| FM-23 | hyperframes.studio/design | Cited via README only | Design looks unverified |
| MC-43 | developers.openai.com/codex/plugins/submit | HTTP 404 | Codex plugin review criteria unknown |
| MC-45 | code.visualstudio.com Copilot MCP page | HTTP 500 | Copilot MCP details taken from docs.github.com only |
| MC-46 | claude.ai/settings/plugins/submit | HTTP 403 | Submission portal not seen |
| AR-03 | aws.amazon.com/lambda/pricing | Template placeholders | **Superseded** by BM-02 (official price list API) |
| AR-04 | aws.amazon.com/s3/pricing | Template placeholders | **Superseded** by BM-03 |
| NM-05 | General web search for name conflicts | Search engines blocked or unusable | Product and company conflicts for candidate names not checked |
| NM-06 | Trademark registers (USPTO, EUIPO, WIPO) | Not queried | No trademark clearance |
| NM-14 | GitHub code search | HTTP 401 without a token | Code-level name use not checked |
| NM-15 | Google Play, Instagram, TikTok, general web search (DuckDuckGo retried 2026-11-10: no parseable results) | Login walls or blocked | Product-level and social-handle uniqueness remain UNVERIFIED |
| (no id) | Kino AI dollar prices | Page showed "Loading" | Kino prices unknown (CP-35, CP-37 give only the free tier) |
| (no id) | Willingness-to-pay evidence | Not found in any source | Every price in the business model is a competitor anchor, not demand evidence |
| (no id) | Market-size figures | Not sourced | Deliberately omitted from all reports |
| (no id) | Any hands-on operation of a competitor product | Not done | "Advertised" integrations remain UNVERIFIED |
