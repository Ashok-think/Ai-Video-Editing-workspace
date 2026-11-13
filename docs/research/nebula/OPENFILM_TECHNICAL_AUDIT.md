# OpenFilm Deep Audit and Code-Reuse and Licensing Report

Project Nebula, Part 3. Retrieved 2026-11-09 (report target date 2026-11-10).
Source ids (OF-xx) refer to `SOURCE_REGISTER.md`. File references like `repo:path` are paths in the OpenFilm repository
(https://github.com/openfilm/openfilm, branch `main`, read as a tarball; see register for the exact method).

Labels: **VERIFIED** (read in a primary source), **ASSUMPTION** (technical inference), **HYPOTHESIS** (needs testing),
**RECOMMENDATION** (our advice), **UNVERIFIED** (could not be retrieved or checked).

## 0. Bottom line

1. **VERIFIED** OpenFilm is a very young (repository created 2026-10-04, OF-02), fast-moving (releases 0.3.1 on 2026-11-08 and 0.3.2 on 2026-11-09, OF-32), MIT-licensed (OF-03), local-first project. About 163,600 lines of non-test JS/TS and 355 test files (our count of the tarball).
2. **VERIFIED** It is a **single-user, localhost, filesystem-based** editor. Studio binds to 127.0.0.1, uses a launch key, stores a project as a folder, and keeps history as a private git repo inside that folder (OF-13, OF-14, OF-18). There is no account-level project storage, no multi-user model, no cloud project sync in the code we read.
3. **VERIFIED** It has **no MCP server**. Agents operate it by running the `openfilm` shell command and by editing files (`film.html`, pages) directly (OF-10, OF-11, OF-34). The desktop chat speaks the **Agent Client Protocol (ACP)**, which is not MCP (OF-25).
4. **RECOMMENDATION** Treat OpenFilm as (a) a legally reusable, well-specified **format and reference renderer** and (b) a **UI/UX reference**, not as a drop-in cloud editing foundation. Reuse the format (`film.html` + `window.film`), the strict parser, the pure edit-op layer and the render pipeline concepts. Re-implement the server, storage, auth, collaboration, job system and MCP layer.
5. **Caution on the concept** (see section 11): the founder's differentiator ("agent-made projects, edited in the cloud, with an MCP") overlaps with what OpenFilm already does locally. The gap OpenFilm leaves open is cloud, teams, governance and repeatability, not agent control or editing as such.

## 1. Scope and method

- **VERIFIED** Read: repo tree, LICENSE, THIRD_PARTY_NOTICES, TRADEMARK, SECURITY, CONTRIBUTING, package manifests, SPEC.md, CLI source, Studio server and UI source, desktop app source, skills, manual, library licence, release and issue metadata, terms and privacy pages (OF-01 to OF-40).
- **UNVERIFIED** Not done: running Studio interactively, running a render, downloading installers (OF-43), reading licence texts of transitive dependencies (OF-44), reading the examples repo (OF-42), seeing the paid OpenFilm service pricing (OF-41).

## 2. Architecture

**VERIFIED** (OF-08, OF-07, OF-09, directory listing). pnpm monorepo:

| Path | Role |
|---|---|
| `packages/openfilm` | The published npm package `openfilm`: format reader (`src/film-doc.mjs`), host/renderer (`src/host.mjs`, `src/render.mjs`), `look`, CLI (`bin/openfilm.mjs`), Studio server (`studio/server/*`, 151 files incl. tests), Studio UI (`studio/ui`, React 19 + Vite + Tailwind 4), the library (`library/`), manual and SPEC |
| `apps/desktop` | Electron shell around Studio plus a chat panel that runs the user's own coding agents over ACP. `private: true`, not published to npm |
| `packages/shared` | Types shared between the desktop clients (chat turn events, markdown parsing). Not published |
| `skills/openfilm` | The skill installed by `npx skills add openfilm/openfilm`; a pointer to `npx -y openfilm@latest` |

Runtime pieces **VERIFIED**: Node 22.2+ (published package engines) / Node >=22.18 (dev monorepo); `playwright-core` 1.61.1 driving headless Chromium (downloaded on first use); `ffmpeg` and `ffprobe` as external executables found on PATH or bundled by the desktop installer (OF-26). The only runtime npm dependency of the published package is `playwright-core` (OF-07, OF-36). The UI is prebuilt into `studio/ui/dist` and the dev-time UI libraries are bundled into it.

Data flow **VERIFIED** (OF-13, OF-15, OF-16): browser UI <-> Studio HTTP API (key-protected) + WebSocket event stream <-> project folder on disk. A file watcher (`studio/server/watch.mjs`) notices changes by agents and feeds them through the merge layer to the pages.

## 3. The film.html format and project specification

**VERIFIED** (OF-06, "OpenFilm Protocol 0.1 (draft)"):

- A film is `film.html`: `<meta name="viewport" content="width=..., height=...">` for the stage (default 1920x1080), a head with CSS and `@keyframes` but no script, and a body of `<section>` elements, each a **track** (first on top). Tracks carry `hidden`, `muted`, `locked`.
- Clips are `<iframe>` (a page), `<video>`, `<img>`, `<audio>`. Attributes: `src` with media fragment `#t=in,out`, `id`, `at`, `speed` (0.1 to 100), `volume`, `disabled`, `size`, `style` for `left/top/width/height/rotate`, and `overrides` (JSON: element tweaks inside page clips, and a clip `fade: [in, out]`).
- A **page** is any web page that sets `window.film = { frame(t), duration?, ready?, width?, height? }`. The page "may be written with any library or none: three.js, p5, Canvas 2D, WebGL, GSAP, SVG, plain DOM".
- **The one rule**: a frame is a pure function of `t`. The host holds `performance.now`, `Date`, `requestAnimationFrame`, CSS animation and `Math.random` at `t` (reference: `FILM_CLOCK` in `repo:packages/openfilm/src/host.mjs`).
- Captions are WebVTT files referenced from a `<track kind="captions">`; words are sidecar `.vtt` files; sound is always a clip, never recorded from a page.
- A film can be a clip of another film (`<iframe src="parts/intro/film.html">`).
- The parser is strict: unknown attributes or stray elements are errors with line numbers. The reference reader is `repo:packages/openfilm/src/film-doc.mjs` (1,144 lines).
- Versioning: "This is version 0.1." Attributes may be added; absence keeps meaning. Marked draft.
- Editor state does not live in film.html; it lives in `.film/` (history, caches). Studio state of the film beside it (`closure.mjs` STUDIO_STATE).

**Assessment (Q8, multi-framework compatibility).** **VERIFIED** the page contract is framework-agnostic by design (any library that can be driven by `t`). **ASSUMPTION** this makes OpenFilm's format a good *scene interchange* layer for web-rendered content (Remotion-like React, GSAP, three.js, Lottie-in-canvas could all be wrapped as pages). It is **not** a multi-NLE project format: native video editors (Premiere, Resolve, Final Cut, CapCut) are reached by export only (section 8). It is draft 0.1, one implementation, one maintainer organisation, so a standard-in-practice claim would be premature. **RECOMMENDATION** adopt it as an import/export dialect and watch for spec breakage, but keep our own canonical internal model.

Known limits **VERIFIED** from SPEC and the third-party issue OF-35 (written against 0.2.6, status on 0.3.2 not re-tested by us): CSS `transition` on clips is an error; clip box properties cannot be animated except via `keyframes`/CSS animation `translate/rotate/scale`; no per-clip audio processing chain beyond volume and fade (the 0.3.x `--loudness` flag in the CLI help suggests part of this was later addressed, **VERIFIED** in `bin/openfilm.mjs` help).

## 4. CLI

**VERIFIED** (OF-10). Commands: `open [folder|url]`, `look [what] [t|a-b]`, `render [a-b]`, `get [what]`, `canvas [apply <steps>]`, `skills`, `skill <name|add|remove>`, `update`, `doctor`. Running `openfilm` with no args prints the manual (MANUAL.md) that is the agent's entire briefing. Exit codes 0/1/2. `render` options: `--out`, `--fps`, `--4k`, `--scale`, `--blur`, `--samples`, `--shutter`, `--alpha`, `--workers`, `--subtitles`, `--loudness=<n>`. `open` can fetch a GitHub or GitLab repository or folder (without history) into the projects library. The CLI talks to a running Studio (`studio/client.mjs`) and starts one if needed; `look` and `render` open an unseen project in Studio first "so the person watches it".

## 5. Studio, desktop app, skills, agent integrations

### Studio
**VERIFIED** (OF-13, OF-31): one Node process with two origins: `http://127.0.0.1:<port>` (editor pages and API, launch key as cookie or `x-studio-key`, browser writes must carry the editor's own Origin) and `http://localhost:<port+1>` (the film's project files, read only, for the preview iframe). Both reject requests whose Host is not an own loopback address (DNS-rebinding guard). The key stays in page addresses, so copying the address opens Studio anywhere on the machine.

### Desktop app
**VERIFIED** (OF-09, OF-25, OF-26, OF-33): Electron 44 app; installers for macOS (arm64, x64 dmg/zip) and Windows (x64 exe) in release v0.3.1. The release asset list returned no Linux desktop installer (**UNVERIFIED** whether one exists elsewhere). Updates via `electron-updater` from `https://openfilm.dev/download/desktop` in official builds (OF-31 product.official.json); source builds ship an empty feed. It adds a chat panel that runs the *user's own* installed agent. It bundles static FFmpeg builds (section 9).

### Skills
**VERIFIED** (OF-10, OF-11, OF-12): a skill is a folder with `SKILL.md`. Looked up in the project's `skills/`, then the user's Skills folder, then the official ones. `openfilm skill add <GitHub address|folder>` installs from GitHub or GitLab. The official manual names three core skills (`edit`, `media`, `canvas`). A skill-catalog seed ships in the package (`skill-catalog-seed.json`). Note: a skill is prose instructions plus files, not an executable plugin API.

### Agent integrations (advertised versus verified)
- **VERIFIED in source**: the desktop chat's agent list is "Claude Code, Codex, GitHub Copilot, Cursor, OpenCode, CodeBuddy, Qwen Code, Kimi, MiniMax Code or DeepSeek Harness", driven over ACP (JSON-RPC over stdio: `initialize`, `session/new`, `session/prompt`, `session/update`, `session/request_permission`) (OF-25). Claude Code and Codex use the Apache-2.0 adapters `@agentclientprotocol/claude-agent-acp` and `codex-acp`.
- **VERIFIED**: **Gemini CLI is not in that list**; issue #87 (closed 2026-10) reports Google stopped serving it to personal accounts (OF-34 search result). Its status in plain-CLI mode (agent runs `openfilm` itself) was not tested: **UNVERIFIED**.
- **VERIFIED**: any agent that can run a shell command can use the CLI (README, FAQ per OF-01, OF-38). We did **not** run any agent end to end: "works with X" is **UNVERIFIED** as a tested integration for every agent except as read in code.
- **VERIFIED** (Q6 detail): agents are told by the desktop app to work "in the project's folder, with the `openfilm` command on its PATH ... and a few lines saying where it is" (OF-25 docstring).
- **VERIFIED** credential handling: the app runs the user's own agent installation and "never sees a token", citing Anthropic's terms about not holding or passing on subscription credentials (OF-25 docstring). This is directly relevant for us: **a cloud product cannot run a user's Claude Code subscription on our servers** without the same ToS risk (separate research item; **HYPOTHESIS** that it is prohibited, to be confirmed against the vendor terms in the integrations feature).

## 6. MCP implementation

**VERIFIED**: there is **no OpenFilm MCP server** and no `@modelcontextprotocol` dependency in any manifest or source (grep of the tarball for `modelcontextprotocol` returned nothing in code or manifests). All "MCP" mentions in the source concern the *user's own agents' MCP servers*, which the desktop app hides or lets through per agent (`agent-skills.mjs`), and one search provider named "Parallel Search MCP" (issue #143). Issue #303 (third party, 0.2.6) describes MCP tools of a bring-your-own-key agent not reaching the model; status on current main not retested (**UNVERIFIED**). Keep separate: **MCP** (tool protocol to a server) versus **ACP** (editor-to-agent protocol) versus **model API connectivity** (provider keys in Settings -> Services).

**Q6 answer: Can external AI agents operate its editor?** **VERIFIED yes, indirectly.** Not by remote tool calls, but by (1) running the CLI and (2) editing `film.html` and page files in the project folder. Studio detects those writes and merges them with the person's live edits. There is no remote, authenticated, network-reachable agent API. **ASSUMPTION**: a remote "Video Director" MCP is genuinely unoccupied ground here; whether it is unoccupied in the wider market is for the competitor feature.

## 7. Editor internals: timeline, preview, renderer, audio, text, animation

- **Timeline editor** **VERIFIED**: `studio/ui/src/components/Timeline.tsx` is 5,092 lines; supports move, trim, roll, slip, slide, split, ripple, insert, paste, track organise (with undo, per the 0.3.2 commit message, OF-32), lock/hide/mute, markers, thumbnails, waveforms. Edits are expressed as ops (`studio/server/ops.mjs`, OF-17) that "both Studio's server (which writes the file) and its editor (which shows the change at once) apply, so the two never disagree". Pure functions: strong reuse candidate.
- **Preview runtime** **VERIFIED**: the film is itself served as a page that includes the reference host timeline (`src/timeline.mjs`, 1,772 lines); the editor shows it in an iframe on the second origin. Heavy footage gets H.264 **proxies** generated in the background (`proxies.mjs`, hardware-encoded when available). Preview performance in a browser tab for long projects: **UNVERIFIED** (issue #303 reports problems for a 30 minute film on 0.2.6).
- **Renderer** **VERIFIED** (OF-21): frames are drawn by Playwright headless Chromium page instances in parallel (`--workers`), captured by viewport screenshot, piped to `ffmpeg` (default MP4 H.264 `libx264 crf 16`, BT.709 tagged, AAC 192k; WebM VP9+Opus; MOV ProRes 4444 for alpha), with optional hardware encoders (VideoToolbox, NVENC, QSV, AMF, MF). Motion blur by sub-frame averaging. Render resume code exists on main (`render-resume.mjs`, `render-ranges.mjs`; issue #303's "cannot resume" complaint was written against 0.2.6). Worker count is bounded by RAM (per-worker 1.5 GB budget per issue #303, which cites `src/render.mjs`; we did not re-verify the constant).
- **Audio support** **VERIFIED**: sound clips and video audio mixed by ffmpeg filtergraph: per clip trim, `volume`, `adelay`, `aresample=48000`, stereo, summed with `amix` (`src/shared.mjs`). Fades via `overrides.fade`. Loudness: `look` reports LUFS and true peak; `render --loudness=<n>` normalises to a target with a limiter (`src/loudness.mjs`). Sidecar WebVTT words/transcripts; local ASR (`local-asr.mjs`) and TTS/music/SFX via connected services or the library. No multi-band editing, ducking or per-clip effect chain was found (**VERIFIED absent** in `shared.mjs`; sidechain/ducking grep per issue #303 claim not independently confirmed).
- **Text editing** **VERIFIED**: text lives in page clips; Studio edits text via `overrides` (`text`, `style`, `t`, `s`, `r`, `lock`), via `page-text.mjs` (read/write page source with `rev` for optimistic concurrency), and inspector components (`TextInspector.tsx`, `FontFamilyPicker.tsx`, `CaptionInspector.tsx`, `CaptionPresets.tsx`). Project fonts supported (`project-fonts.mjs`). Library includes text templates and two OFL-licensed CJK fonts.
- **Animation system** **VERIFIED**: CSS `@keyframes` and `animation` in `film.html`'s style; Studio writes per-property keyframes as `@keyframes <clipid>--<property>` (`src/clip-motion.mjs`, OF-24); pages animate themselves from `t` using any library. Transitions are pages or overlapping fading clips (library has ~dozens, e.g. `library/transitions/*`).
- **Quality inspection** **VERIFIED**: `openfilm look` produces PNG contact sheets or dense sheets, mix loudness, "a check that the same t draws the same picture", and with `--full` scans a rendered film for white flashes, frames unlike neighbours, long stills (6 s or more) and black frames (OF-10, OF-22). A `problems.jsonl` log with secret redaction exists. This is a **visual QA aid for an agent**, not a policy-level validator (no brand, legal, accessibility, or platform-spec checks found; **VERIFIED absent** from CLI help). That is a gap for our "validate" pillar.

## 8. Storage, export, undo/redo, versions

- **Project storage** **VERIFIED**: a project is a **folder on disk** (`film.html`, `pages/`, `assets/`, `skills/`, hidden `.film/`). Writes are atomic via temp-file + rename (`atomic.mjs`), with Windows retry logic. Library of projects lives in a user-level folder (`~/Movies/OpenFilm` on macOS per help text). Linked external files and relinking are supported (`media-links.mjs`, `files.mjs`).
- **Export pipeline** **VERIFIED** (OF-23): video (h264, hevc, vp9, prores422hq, prores4444, hevc_alpha, PNG sequence), GIF, audio mix and stems, posters and scene stills, subtitles, slides, and **timeline export for NLEs**: xmeml v4 (Final Cut Pro 7 XML, opened by Premiere and Resolve), FCPXML, and Jianying/CapCut draft folders. Web-page clips are pre-rendered to alpha MOV in NLE exports ("a web page ... is always rendered"). 0.3.2 notes: "Preserve effects and visible captions in editing-project exports". **Note the distinction** the brief asks for: *video export* (a finished MP4) versus *editable project export* (xmeml/FCPXML/Jianying). OpenFilm does both, but motion-graphic pages become flattened media in the editable export, so editability is partial. Fidelity of these exports in real NLEs: **UNVERIFIED** (only `jianying.mjs` states a test: "tested with 剪映 11.6 on macOS").
- **Undo and redo** **VERIFIED** (OF-20): editor-side, computed by clip id from before/after film values so that undoing one clip "without putting back what the agent changed meanwhile". Session-local UI state; not persisted as a history (that is the version system).
- **Version management** **VERIFIED** (OF-18, OF-19): a private git repository in `.film/history` that never touches a project `.git`; media stored by content outside git (clones where the filesystem allows). Named versions, auto-versions (idle 2 min, forced after 10 min), pre-agent-turn snapshots, checkout, discard, copy-to-new-project, previews of old versions on the film origin, deleted-version tracking. This is **local git per project with no remote**; there is no branch/merge workflow for people.

## 9. Licence and dependency audit (code-reuse and licensing report)

### 9.1 Repository and package
- **VERIFIED** `LICENSE` is the standard MIT text, "Copyright (c) 2026 OpenFilm contributors" (OF-03). Identical file in `packages/openfilm/LICENSE`. GitHub API reports SPDX `MIT` (OF-02). npm reports MIT (OF-36). `packages/shared/package.json` declares MIT. `apps/desktop/package.json` has **no `license` field** (**VERIFIED**; the root MIT applies to the repository by LICENSE file, but a downstream auditor will see missing metadata).
- **VERIFIED** CONTRIBUTING: "What you contribute is under the MIT license ... There is no agreement to sign" (OF-29). **Consequence**: no CLA, so copyright is held by many contributors under MIT; re-licensing to something else is not possible without them, but we do not need to: MIT permits closed-source commercial use if we retain the notice. **ASSUMPTION** (not legal advice; confirm with counsel).
- **VERIFIED** `TRADEMARK.md` (OF-05): "The license covers the code, not the OpenFilm name and logo." Not allowed without permission: naming a modified version, product, hosted service or company "OpenFilm" or confusingly similar; using the logo or a look-alike; implying endorsement; using "openfilm" in domain/package/account names that look official. Allowed: "works with OpenFilm", "for the OpenFilm format", "made with OpenFilm". Terms page repeats this (OF-39 section 9).

### 9.2 Direct dependency licences (declared via `npm view`, 2026-11-09, OF-37)

| Package | Where used | Declared licence | Note |
|---|---|---|---|
| playwright-core 1.61.1 | published runtime dep | Apache-2.0 | Downloads Chromium at runtime (BSD-3 plus many third-party components in Chromium; **UNVERIFIED** in detail) |
| react, react-dom | Studio UI, desktop (bundled) | MIT | Listed in THIRD_PARTY_NOTICES |
| lucide-react 0.469 | UI icons (bundled) | ISC | Listed in notices |
| @fontsource-variable/inter | UI font (bundled) | OFL-1.1 | Listed in notices. Font itself is not sold alone, OFL obligations are about the font file |
| @xyflow/react 12.12 | canvas view (bundled in `studio/ui/dist`, found in `CanvasView-*.js`) | MIT | **NOT in THIRD_PARTY_NOTICES.md** (notice gap in upstream; we must carry our own notices) |
| tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react | build only | MIT | Build tooling |
| typescript | build only | Apache-2.0 | |
| zod | shared, desktop | MIT | |
| zustand | desktop UI | MIT | |
| lexical, @lexical/react | desktop prompt editor | MIT | |
| gsap 3.x | desktop devDependency | "Standard 'no charge' license" (https://gsap.com/standard-license), **not an OSI open-source licence** | **Flag.** Declared in `apps/desktop/package.json`; our grep found only a CSS comment mentioning `gsap.quickTo` and no import in `.ts/.tsx/.mjs` of the desktop app, so it may be unused (**VERIFIED no import found; bundling state UNVERIFIED**). Do not copy it. If any copied UI code imports GSAP, its licence has field-of-use limits that must be read |
| electron | desktop | MIT | Electron redistributes Chromium and Node; their notices travel with it |
| electron-builder, electron-updater | desktop | MIT | |
| undici, diff (BSD-3-Clause), pe-library, resedit | desktop | MIT / BSD-3-Clause | |
| @agentclientprotocol/claude-agent-acp, codex-acp, sdk | desktop | Apache-2.0 | These adapters launch the *user's* Claude Code / Codex; they do not include those programs |
| @earendil-works/pi-coding-agent, pi-codemode 1.1.0 | desktop "own key" agent | MIT | Vendor unknown to us; **UNVERIFIED** provenance and maintenance |
| @changesets/cli, tsx | dev | MIT | |

**VERIFIED** no direct dependency is declared AGPL or GPL. **UNVERIFIED** the licences of the roughly 538 package entries in `pnpm-lock.yaml` (OF-44); the published `openfilm` package has only one runtime dependency (`playwright-core`, which has none of its own per `npm view`), so the *CLI/Studio server* surface is small, but the UI bundle and the desktop app's transitive trees were not enumerated. **RECOMMENDATION** before any reuse, run an SBOM/licence scan (for example `pnpm licenses list` or ScanCode) on the exact commit and on the built bundle; do not rely on this table for transitive packages.

### 9.3 Non-npm components that carry their own licences
- **FFmpeg (VERIFIED, OF-26)**: the desktop installer bundles **static FFmpeg builds the source describes as "GPL-3.0, as published"** (macOS: Shaka project static builds `n8.1.2-1`; Windows: gyan.dev essentials build `9.0.2`), each pinned by sha256, with FFmpeg's `COPYING.GPLv3` and source references placed beside them. The CLI otherwise calls an `ffmpeg` found on PATH. MIT code that *executes* a separate GPL binary as a subprocess is generally treated as aggregation rather than linking, but **shipping** GPL binaries obliges the distributor to provide corresponding source and licence text. **For a cloud product**: if we run FFmpeg on our servers and only return output files, GPL distribution duties are not triggered by hosting alone (**ASSUMPTION**, not legal advice; AGPL is the one that reaches network use, and FFmpeg is GPL/LGPL not AGPL). If we ship FFmpeg to users (desktop, container images given to customers), GPL applies. x264/x265 are GPL-2.0+ encoders and carry **patent-pool** exposure for H.264/HEVC (MPEG LA/Access Advance); this is a commercial-distribution risk, separate from copyright (**ASSUMPTION**, needs counsel). Hardware encoders (NVENC and similar) have their own driver licences.
- **Chromium** downloaded by Playwright: BSD-3-Clause plus third-party components; H.264/AAC in Chromium builds depend on the build (Playwright's headless shell vs Chrome). **UNVERIFIED** codec licensing of the Playwright-downloaded binary.
- **Fonts**: library text component ships SmileySans and ZCOOL KuaiLe with OFL texts (`library/text/text/files/fonts/*-OFL.txt`) (**VERIFIED**, directory listing). OFL permits bundling and embedding but forbids selling the font alone and reserved-name misuse.
- **Library media (VERIFIED, OF-27)**: `library/LICENSE.md` says transitions, effects, text, moving stickers, filters and templates are by OpenFilm contributors; sounds and music were "made by OpenFilm with ElevenLabs' sound effects and music models on a paid plan, which gives OpenFilm their rights"; all dedicated to the public domain under **CC0 1.0**; emoji stickers are Microsoft Fluent Emoji (MIT). **Caveats**: (1) CC0 is OpenFilm's *assertion*; whether AI-generated audio can be put in the public domain, and whether the ElevenLabs plan terms permit CC0 redistribution, is **UNVERIFIED** (ElevenLabs terms not read in this feature); (2) the library audio is **not in the git repository or the npm package** (the `files` list excludes `library/audio`, `library/voices`, `library/models`, `library/vectors.*`); it is fetched from `https://openfilm.dev/library` (default host in `studio/server/library.mjs`) and the Terms say "Searching it is free, and may change or stop at any time" (OF-39). We cannot assume a stable hosted library. Remaining in-repo library size is ~51 MB. (3) The `voices.json` entries and any model weights (`local-models.json`) were not audited: **UNVERIFIED**.
- **OpenFilm service and account terms (VERIFIED, OF-39, OF-40)**: optional; credits at 500 per US dollar; prices on an in-account Pricing page (**UNRETRIEVED**, OF-41); users own their films; the service keeps none of the output; model makers' policies apply. The MIT code does not depend on the service. Sign-in uses an OAuth-like PKCE flow to a loopback listener (OF-28). We must not point at this service or reuse its API without a separate agreement (**RECOMMENDATION**).
- **Skills and examples**: skills in the repo are covered by the repo MIT unless a skill says otherwise (**ASSUMPTION**). The `openfilm/examples` repository was not read; its licence is **UNVERIFIED** (OF-42). Community skills installed from third-party GitHub repositories carry their own licences.

### 9.4 Reuse matrix

| Component | Reusable under MIT? | Fit for cloud | Verdict |
|---|---|---|---|
| Format spec text (SPEC.md) and `film-doc.mjs` strict parser | Yes, with notice | Excellent (pure Node, no I/O beyond reading) | **Reuse / interoperate** |
| `ops.mjs`, `clip-motion.mjs`, `track-layout.mjs`, `person-merge.mjs` (pure value-in/value-out) | Yes | Good as a basis for a collaborative op layer | **Reuse selectively; they model one agent + one person, not N users** |
| Host/renderer (`host.mjs`, `render.mjs`, `shared.mjs`, `encoders.mjs`, `loudness.mjs`) | Yes | Needs wrapping in a job/queue/worker model; GPU and memory caps; sandboxing of untrusted pages | **Reuse as render worker core after hardening** |
| `look.mjs`, `problems.mjs` | Yes | Fine | **Reuse concept; extend with real policy checks** |
| Studio server (`server.mjs`, `projects.mjs`, `files.mjs`, `history*.mjs`, `watch.mjs`) | Yes | Built on local disk, fs.watch, a single launch key, OS-specific code | **Do not adopt; redesign** |
| Studio UI (React) | Yes (code) | Uses local HTTP API shapes and local-path assumptions | **Possible fork for prototyping only; see UI section 12** |
| Desktop app | Yes | Not relevant to cloud | **Skip** |
| Library (templates, transitions, effects) | CC0 (asserted) | Content, not infrastructure | **Usable; re-verify provenance** |
| Name, logo, "OpenFilm" in domains/packages | No (TRADEMARK.md) | | **Must not use** |

## 10. Answers to the ten Part 3 questions

**1. Can we reuse parts of OpenFilm?** **VERIFIED** yes legally: MIT permits use, modification, sublicensing and sale if the copyright and permission notice are kept (OF-03). Technically the cleanly reusable parts are the format reader, op layer, render pipeline and parts of the UI. Keep the notice for every file copied, and add notices for bundled packages that upstream omitted (for example `@xyflow/react`).

**2. Can OpenFilm become our initial editing foundation?** **Partially, as a prototype and as a format.** **ASSUMPTION**: forking Studio gives a working timeline editor in weeks rather than months, but you inherit a 5,092-line timeline component and about 163,600 lines of other code from a project 5 weeks old with daily releases (OF-02, OF-32): high upstream churn and merge cost. **RECOMMENDATION**: build on the *format and pure libraries*, fork the UI only as a throw-away prototype, and plan a proper cloud-native editor core within the first phase.

**3. Which parts work only on local machines?** **VERIFIED**: Studio server on 127.0.0.1 with a launch key (OF-13); project = folder on disk with `fs.watch` (OF-15 watch.mjs); `.film/history` private git on local disk with filesystem clones for media (OF-18); folder pickers, Reveal-in-Finder, drafts into Jianying/CapCut folders; hardware encoders on the user's GPU; ffmpeg and Chromium installed or downloaded locally; the user's own agent installation and credentials (OF-25); the desktop auto-updater; keys stored in local files; local ASR/cutout models.

**4. Which parts would require redesigning for cloud use?** (**ASSUMPTION** unless noted)
- Identity, tenancy, authorisation (the launch key model is single-user; **VERIFIED** SECURITY.md).
- Storage: object store + metadata database instead of a folder; content-addressed media; signed URLs; the second-origin read-only preview trick (`localhost:<port+1>`) must become a per-project isolated origin.
- Filesystem watcher -> event/change feed.
- Version history: replace the local git with a hosted history (could still be git-like) and a remote.
- Render: job queue, autoscaling workers, GPU/CPU sizing, retry/resume, cost metering, and **sandboxing of arbitrary HTML/JS pages** (a film page is arbitrary web code: SSRF, data exfiltration, crypto-mining, infinite loops). OpenFilm's host assumes pages are the user's own code on the user's own machine.
- Agent control: a remote authenticated API (MCP) in place of a shell and shared disk.
- Proxy/transcode pipeline off the user's disk.
- Real-time collaboration protocol (section 10 Q5).

**5. Can multiple users work on projects safely?** **VERIFIED no, not by design.** The merge layer (`person-merge.mjs`, `person-edits.mjs`) reconciles **one person plus agents** writing the same folder: three-way merge by clip, field and key; "where both changed a thing differently, the person's stands"; the writer's copy is *inferred* ("which, Studio cannot know, so it is inferred"); the record is "Studio's, in memory, and starts afresh when Studio does"; with two agents "a write is not signed". `page-text.mjs` uses optimistic `rev` checks. There is no user model, locking beyond a track `locked` flag meaning "the person's", no presence beyond a project-open check (`project-presence.mjs` only checks file existence), no CRDT/OT (a search for crdt, yjs, collaborat*, multiplayer found no collaboration code). **Multi-user safety would have to be designed from scratch**; the merge concepts are a useful starting point, but inferred-base merging is not adequate for N concurrent humans.

**6. Can external AI agents operate its editor?** Yes via the CLI and file edits on the same machine (section 6). No remote tool API, no MCP. Agents also cannot click the UI; they change `film.html`/pages and the UI follows. The canvas can be driven with `openfilm canvas apply` JSON steps. **VERIFIED**.

**7. How does project synchronization work?** **VERIFIED**: there is no cloud sync. Synchronisation exists only (a) between the editor UI and the folder via the file watcher and a WebSocket event stream with revisions (`watch.mjs`, `websocket.mjs`); (b) between agent writes and person edits via the in-memory three-way merge; (c) by `openfilm open <github url>` (one-shot copy without history) and export of timeline/media; (d) users could put the project folder in git/Dropbox themselves, but the tool's `.film/history` is a private repo and caches are local (**ASSUMPTION** about user workflows). Network-share media references have recent fixes (0.3.2 notes, OF-32), which hints at users syncing via NAS.

**8. Is its project format suitable for multi-framework compatibility?** See section 3. For *web-rendered scenes*: yes, conceptually strong and explicit. For *cross-NLE interchange*: only through lossy export. For *deterministic server rendering*: it is a good fit because the contract is "same t, same picture", but the SPEC itself admits repeated frames are only equal within tolerance. 

**9. Can we develop a cloud-based commercial product around suitable MIT-licensed components?** **VERIFIED** MIT permits it (OF-03), including closed-source, with the notice retained; contributions are MIT with no CLA (OF-29). Conditions: (a) do not use the OpenFilm name, logo, a confusable name, domain or package name (OF-05); (b) do not copy the visual identity (section 12); (c) satisfy third-party licences: GPL for any bundled FFmpeg you *distribute*, OFL for fonts, MIT/ISC/Apache notices; (d) re-verify the CC0 library claims and prefer our own content for anything we market; (e) run a proper transitive licence scan. **Legal review is required**; this report is not legal advice.

**10. What must remain independently implemented?** **RECOMMENDATION**:
- Remote **Video Director MCP** server and auth (nothing to reuse; verified absent).
- Multi-tenant identity, projects, permissions, audit log, billing.
- Collaboration (presence, concurrent editing, comments, approvals).
- Cloud storage and asset pipeline; render farm and job orchestration; sandbox for untrusted pages.
- Brand/style/recipe/template **system as data** with policy validation (OpenFilm has skills and templates, but not an organisational brand governance layer; **VERIFIED** no brand-kit concept in CLI/manual headers; confirm with a full grep in follow-up).
- Production validation beyond `look` (loudness targets per platform, caption presence, safe areas, brand colours, file specs).
- Name, logo, UI visual identity.
- Any integration with vendor-subscription agents (credentials cannot be held server-side, section 5).

## 11. Challenging the concept (what the audit means for Nebula)

- **VERIFIED** OpenFilm already does: agent-made projects, editing in a timeline UI, quality check, multiple export routes, skills and templates, five UI languages, desktop and CLI. The founder's pillars A to D are not empty space; OpenFilm is a free, MIT, fast-moving competitor on C and D, and a partial one on B.
- **VERIFIED** What it does *not* do (as of the files read): remote MCP, cloud workspace, teams, governance, hosted rendering, organisation brand systems.
- **HYPOTHESIS** A cloud product will be compared to a free local tool that is improving daily; value must come from team workflow, governance and reliability, not from "an editor for agent videos". **RISK**: OpenFilm's authors could add a cloud tier (they already run an account and credit service, OF-39), and the commit cadence suggests they can. Their own FAQ pitch is local-first privacy (OF-40), which is also a differentiation point for a cloud competitor to address (enterprise customers may prefer local).
- **Evidence strength**: single-snapshot audit of a 5-week-old project. Stars (5,549 at the 2026-11-10 05:31 UTC snapshot, OF-02; 5,511 to 5,512 were read on 2026-11-09) show attention, not paid demand. Issue #303 shows real-world limits for long-form films (a third-party report, unverified by us).

## 12. UI patterns: inspiration versus copyright and trade-dress concerns

Founder request: "i want like openfilms interface you can check i mean". Source: official screenshot `docs/openfilm.webp` (OF-30), design tokens and components (OF-31). A live interactive session was not possible (**UNVERIFIED**, OF-45).

### Observed (VERIFIED from screenshot and source)
- **Window layout**: macOS-style title bar with project name centred; **left** media pane (search, filter, sort, new folder, add; "No media yet / Import media" empty state); **centre** viewer (black stage, time `00:00:00 / 00:00:00`, play, aspect-ratio chip 16:9, fullscreen); **inspector** pane ("Nothing selected. Click anything in the picture ... or a clip on the timeline"); **right** chat panel with "Describe your film. Type @ to use a file from this project" and a model chip ("Opus 5.5 High"); **bottom** timeline with tool dropdown, undo, redo, split/scissor, snap toggle (teal), zoom slider, fit, caption toggle; empty hint "Drag assets here to start your film, or ask your agent to make one."
- **Dockable panes**: panels are movable via drag with drop targets, resizable seams, double-click seam to 50% (`WorkspaceEditor.tsx`). Panels: assets (library), viewer, inspector, timeline, chat, canvas. Layer panel, version history, export dialog, canvas (node graph with `@xyflow/react`).
- **Theme**: light default, dark available; cool gray neutrals (`--bg-app #e4e4e8`, `--bg-panel #fbfbfc`, text `#161619`), one **brand teal accent** (selection tint `rgba(0,163,174,0.13)`), "main action is ink", per-kind clip colours "one quiet color each at one lightness, under white words", Inter variable font, 16px radius token.
- **Brand mark**: a playhead over two clips forming an "F" (`BrandLogo.tsx`), plus `docs/logo-*.svg`.
- **Interaction ideas**: click-in-picture selection; @-mentions of project files in chat; "what changed while the agent worked" notes; auto versions; contact-sheet `look`.

### Generic, safe to emulate as inspiration (RECOMMENDATION; **not legal advice**)
Standard NLE conventions are functional and widely used: media pool left, viewer centre, inspector right, timeline bottom; transport and zoom controls; snap and split tools; dockable resizable panes; empty states with instructions; light/dark themes; chat/agent side panel with file mentions; version history panel; export dialog; node canvas for planning. Copyright protects expression, not ideas or functional layout, but trade dress and overall look-and-feel can be protected in some jurisdictions when distinctive and non-functional (**ASSUMPTION**; jurisdiction-specific; take counsel).

### Raises copyright or trade-dress concern (RECOMMENDATION: avoid)
- The OpenFilm **name, logo, "F" playhead mark** and look-alikes (explicitly excluded from MIT, OF-05).
- Copying **exact CSS, token values as a set, SVG icons set up as a distinctive composition, illustration/cover art, empty-state copy and microcopy verbatim**, translations (the i18n files are code under MIT, but copying brand voice makes the product look affiliated).
- Reproducing the **overall screen pixel-for-pixel** (same panes, same proportions, same teal, same icon sequence and same hint strings) so that users could think the product is OpenFilm's, which also conflicts with the "do not suggest the project made or endorses your work" rule.
- Using the screenshot, library preview art or marketing video in our own marketing without permission (the MIT file covers code; the licence status of `docs/openfilm.webp` as an image asset is **UNVERIFIED**; the LICENSE does not mention images specifically, though it covers "associated documentation files").
- **Note**: MIT code includes the UI source. Copying MIT UI *code* is allowed with notices, but then the visual result inherits the look. So if we fork UI code we must rebrand (colours, logo, copy, icon set) and redesign distinctive composition.

### Suggested approach (RECOMMENDATION)
Emulate the *interaction model* ("agent chat beside a real timeline, click-to-select in the picture, versions as a first-class panel, @-mention assets") with our own visual language, own palette, own icon set (Lucide is ISC, fine) and own copy. Do a design review against OpenFilm screenshots before launch.

## 13. Open questions and what could not be checked

- Interactive behaviour of Studio, performance on long projects, and render times (not run).
- Real-world behaviour of each agent (Codex, Claude Code, Gemini CLI, Cursor, Copilot) with the CLI. Source evidence only.
- OpenFilm service pricing and API terms (pricing page not retrievable, OF-41).
- Transitive dependency licences and the exact FFmpeg build configurations in installers (OF-43, OF-44).
- ElevenLabs terms behind the CC0 audio claim.
- The `openfilm/examples` repository (OF-42).
- Whether issue #303 defects persist on 0.3.2.
- Maintainer organisation, funding, governance and roadmap (not found in the repository files read; **UNVERIFIED**). A project this new with a single npm maintainer account (animspark, OF-36) carries bus-factor and direction-change risk.

## 14. Direct source links (all retrieved 2026-11-09)

- Repository: https://github.com/openfilm/openfilm
- LICENSE (MIT): https://github.com/openfilm/openfilm/blob/main/LICENSE
- Third-party notices: https://github.com/openfilm/openfilm/blob/main/THIRD_PARTY_NOTICES.md
- Trademark policy: https://github.com/openfilm/openfilm/blob/main/TRADEMARK.md
- Security policy: https://github.com/openfilm/openfilm/blob/main/SECURITY.md
- Contributing: https://github.com/openfilm/openfilm/blob/main/CONTRIBUTING.md
- Format spec: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/SPEC.md
- Manual: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/MANUAL.md
- CLI entry: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/bin/openfilm.mjs
- Format reader: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/film-doc.mjs
- Renderer: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/render.mjs
- Host: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/host.mjs
- Quality check: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/look.mjs
- Studio server: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/server.mjs
- Merge layer: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/person-merge.mjs
- Edit ops: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/ops.mjs
- Version history: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/history.mjs
- Exports: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/exports.mjs
- Undo: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/ui/src/editor/undo.ts
- Design tokens: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/ui/src/globals.css
- Library licence: https://github.com/openfilm/openfilm/blob/main/packages/openfilm/library/LICENSE.md
- Desktop agents (ACP): https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/agents.mjs
- Desktop FFmpeg runtime: https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/ffmpeg-runtime.mjs
- Official screenshot: https://github.com/openfilm/openfilm/blob/main/docs/openfilm.webp
- Releases (API): https://api.github.com/repos/openfilm/openfilm/releases
- Repo metadata (API): https://api.github.com/repos/openfilm/openfilm
- Issue 303 (third-party defect list, 0.2.6): https://github.com/openfilm/openfilm/issues/303
- npm package: https://www.npmjs.com/package/openfilm
- Terms (updated 2026-11-03): https://openfilm.dev/terms/
- Privacy (updated 2026-11-03): https://openfilm.dev/privacy/
- Site: https://openfilm.dev/
