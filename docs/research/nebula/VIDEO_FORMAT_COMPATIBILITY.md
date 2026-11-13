# Video Project Compatibility Research (Part 5)

Project Nebula. Retrieved 2026-11-09 (sandbox clock; report target date 2026-11-10). Source ids (OF-xx, CP-xx, FM-xx) are in `SOURCE_REGISTER.md`.

Labels: **VERIFIED** (read in a primary source), **ASSUMPTION** (technical inference, not tested), **HYPOTHESIS** (needs a test or customer evidence), **RECOMMENDATION**, **UNVERIFIED** (could not be confirmed). No importer was built or run for this report; every "lossless" or "partial" rating below is a **design judgement from reading specs and source, not a measured conversion result**.

## 0. Bottom line

1. **There is no common "video project" format for code-made videos.** Each ecosystem represents elements differently: OpenFilm as HTML pages inside a track/clip document, HyperFrames as HTML with `data-*` timing attributes plus a script-registered GSAP timeline, Remotion as React component trees whose timeline structure exists only after the code runs, Lottie as a declarative JSON, WAAPI/CSS as browser animation objects. (VERIFIED, sections 1 and 2.)
2. **Arbitrary HTML or JavaScript cannot be turned into editable layers.** What can be done is to *classify* each project by what the editor can safely know about it, and to expose only the controls that the classification supports. This is the capability tier model in section 4.
3. **Recommendation: adapter-based architecture around our own canonical, ID-stable project model (the "Nebula Project Model", NPM), not an OpenFilm-compatible internal representation.** OpenFilm's `film.html` is a good *dialect* to import and export (it already solves "a frame is a pure function of t"), but it is draft 0.1, has one implementation, stores text and motion inside opaque page clips, and does not model the entities we sell (brand tokens, recipes, asset IDs, quality-check results). Details in section 7.
4. **The agent contract must be narrow and checkable** (section 6): deterministic seek, stable element IDs, declared editable surfaces, assets by ID. Projects that do not meet it are accepted at a lower tier and the UI says so.

## 1. How each project type represents individual elements

| Project type | Where the element list lives | Element identity | Time model | Animation model | Source |
|---|---|---|---|---|---|
| **OpenFilm `film.html`** (Protocol 0.1 draft) | A document: `<section>` = track, child `<iframe>`/`<video>`/`<img>`/`<audio>` = clip with `id`, `at`, `src#t=in,out`, `speed`, `volume`, `style` box, `overrides` JSON | Clip `id` attribute (stable, used by undo and merge) | Seconds, `at` per clip; page clips receive `t` through `window.film.frame(t)` | Page decides (any library). Studio-written keyframes are CSS `@keyframes <clipid>--<property>` in the film's `<style>` | OF-06, OF-17, OF-24 (VERIFIED) |
| **OpenFilm page clip** (an HTML page) | Inside the page's own DOM; Studio can edit text via `overrides` (`text`, `style`, ...) and `page-text.mjs` reading and writing page source with a `rev` | Only what the author gave (DOM ids); overrides address elements by selector/path | Pure function of `t`; host freezes `performance.now`, `Date`, `requestAnimationFrame`, CSS animation, `Math.random` | Anything seekable | OF-06, OF-21, audit section 7 (VERIFIED) |
| **HyperFrames composition** | HTML. Root `div` with `data-composition-id`, `data-start`, `data-width`, `data-height`; children carry `data-start`, `data-duration`, `data-track-index`; nested compositions via `data-composition-src` or inline `<template>` | `id` and `data-composition-id` | Seconds via `data-start` and `data-duration`; tracks via `data-track-index` | Script registers a **paused GSAP timeline** at `window.__timelines["<composition-id>"]`; README also lists CSS, Lottie, Three.js, Anime.js, WAAPI or "your own frame adapter" | FM-08, FM-09 (VERIFIED) |
| **Remotion project** | React code. `<Composition id width height fps durationInFrames component defaultProps>` registers a video; `<Sequence from durationInFrames>` places children; `<Series>`, `<TransitionSeries>`, `<AbsoluteFill>`, `<Audio>`, `<OffthreadVideo>`, `<Img>` are the primitives | Composition `id`; Sequence `name` is optional; **no element ID concept** for arbitrary JSX | Integer frames; `useCurrentFrame()` is the clock | `interpolate()`, `spring()`, CSS driven from the frame number | FM-01, FM-05, FM-06 (VERIFIED for the API names; element-ID absence is an ASSUMPTION from the docs, not a source statement) |
| **Remotion Editor Starter** (paid template, $600) | A JSON state with tracks and items saved by `saveState()` (default: browser localStorage; assets cached in IndexedDB) | Item IDs in editor state | Frames | **Layer properties are static, not animated** unless you build keyframes yourself; transitions not included | FM-12 (VERIFIED) |
| **Plain HTML + CSS animation** | DOM | Author's `id`s only | Wall clock unless made seekable | CSS `@keyframes`/transitions. Browsers expose them as `Animation` objects (`document.getAnimations()`), which can be paused and given a `currentTime` | FM-13, FM-14 (VERIFIED the API exists; seek-based frame capture is our ASSUMPTION, it is how OpenFilm and HyperFrames work, OF-21, FM-08) |
| **JavaScript (canvas, WebGL, three.js, p5, GSAP, rAF)** | Opaque code | None | Wall clock (`rAF`, `Date`) unless the author uses a frame function | Imperative | OF-06 (VERIFIED for the host contract); everything else ASSUMPTION |
| **React (non-Remotion)** | Component tree | Keys, if any | None | Libraries | ASSUMPTION: needs a wrapper to be seekable |
| **SVG animation** | DOM with SMIL (`<animate>`) or CSS/WAAPI | `id` attributes | SMIL has its own timeline | Declarative | ASSUMPTION (SMIL seek behaviour not fetched; **UNVERIFIED**) |
| **Web Animations API** | `Animation` objects with `KeyframeEffect` (target element, keyframes, timing) | Via the target element | Timeline `currentTime` | Declarative keyframes | FM-13 (VERIFIED the model) |
| **Lottie** | JSON: layers, shapes, keyframes with easing; specification maintained as the "Lottie Animation format" repository (118 stars, licence field NOASSERTION at retrieval) | Layer indices and names (`nm`) | Frames at a stated frame rate (`ip`, `op`, `fr`) | Declarative keyframes; **expressions** are a known fidelity risk between players | FM-15, FM-17 (VERIFIED existence and activity); lottie-web is MIT, 32,390 stars, last push 2025-09-01 (FM-16) |
| **Other code-video frameworks** | Revideo (MIT, 4,195 stars, pushed 2026-07-15), Motion Canvas (MIT, 19,740 stars, pushed 2026-07-02) | Generator-function scenes | Generators | Imperative, code-first | FM-18, FM-19 (VERIFIED repo facts only; formats not read, **UNVERIFIED**) |
| **JSON render APIs** (Shotstack Edit API, Creatomate RenderScript) | Declarative JSON: Shotstack timeline/tracks/clips; Creatomate `elements` array | Per-element ids/names | Seconds | Property keyframes in JSON | FM-20, FM-21 (VERIFIED they are declarative JSON; schemas not exhaustively read) |

**Reading the table.** Only three representations are *natively element-addressable and declarative*: Lottie JSON, Shotstack/Creatomate JSON, and OpenFilm's track/clip document (down to the clip). Everything else is code. That is the central compatibility fact.

## 2. Preserving editable text, media and animation

| Content | What preserves editability | What destroys it |
|---|---|---|
| **Text** | The string and style live in a declared binding: an IR text element, an OpenFilm `overrides.text`, a Remotion prop, or a `data-nebula-id` element whose text node the editor may rewrite | Text baked into a canvas/WebGL texture, text built by string concatenation in JS, text inside SVG paths, text rendered in a video |
| **Media** | The clip references an asset ID plus in/out points (OpenFilm: `src#t=in,out`; HyperFrames: `<video data-start data-duration>`; Remotion: `<OffthreadVideo src startFrom>`) | Media loaded by code from computed URLs; media concatenated into one flattened video |
| **Animation** | Declarative keyframes (Lottie, WAAPI, CSS `@keyframes`, IR keyframes) or a seekable timeline object whose tweens can be listed (GSAP timeline, ASSUMPTION that `getChildren()` enumerates tweens; **UNVERIFIED**, not read) | Imperative loops, physics/particle simulation, shader time uniforms, any `Math.random`/`Date` dependence |

**RECOMMENDATION.** The editor must show, per element, *why* a control is disabled ("animation is produced by script, tier T1") rather than hide it. OpenFilm's own limit is instructive: CSS `transition` on clips is an error and clip boxes animate only through `keyframes` or CSS animations (VERIFIED, audit section 3).

## 3. Mapping source projects into a common timeline

A common timeline needs only: canvas (width, height, fps), duration, **tracks** (ordered, hide/mute/lock), **clips** (start, duration, source in/out, speed, volume), and **layers inside page clips** (optional, only at tier T2 or T3). OpenFilm's model is almost exactly this (VERIFIED), which is why it is a convenient interchange dialect.

| Source | Mapping to timeline |
|---|---|
| OpenFilm | 1:1 tracks and clips. Page clips become `runtime` clips (T1/T2). |
| HyperFrames | `data-track-index` = track; each element with `data-start`/`data-duration` = clip; nested `data-composition-id` = sub-timeline. The GSAP timeline inside stays opaque (T1) unless its targets are declared. |
| Remotion | One `<Composition>` = one timeline of a single `runtime` clip (T1) by default. To expose structure, run the composition in a headless browser with an instrumented `<Sequence>` (a wrapper that reports `from`/`durationInFrames`/`name`) and read the observed tree. **ASSUMPTION**: works for static structure, fails when sequences are produced from fetched data at render time. |
| Lottie | One clip per animation file (T3 for supported features), time = `(op - ip) / fr`. |
| CSS/WAAPI/SVG/plain JS | One `runtime` clip with a declared duration. |
| Rendered video | One media clip (T0). |

## 4. Capability-based import system (tiers)

Every imported project receives a **capability report** per clip and per element. The editor derives its UI from the report.

| Tier | Name | What the editor can do | What the import stores | Typical sources |
|---|---|---|---|---|
| **T0** | Flattened | Trim, move, speed, volume, fade, transitions, overlay on the timeline, export | Video file, plus original source reference if known | Any MP4/MOV/WebM; projects that failed validation; Remotion/JS projects the agent chose to export flat |
| **T1** | Runtime clip (opaque) | T0 operations plus re-render at any resolution or fps, deterministic scrub in preview, time remapping that the contract allows | Source bundle + `nebula.json` runtime descriptor (engine, entry, duration, fps, size). Rendered by the matching runtime. | OpenFilm page clip, HyperFrames composition without declared surfaces, Remotion composition, canvas/WebGL, three.js |
| **T2** | Parameterised runtime clip | T1 plus edit *declared surfaces*: text content/style, colours, fonts, asset slots, numeric parameters, per-element timing offsets. Change is a **patch** (prop value, override, attribute), never a rewrite of author code | T1 plus `surfaces[]` (binding kind, element ID, type, constraints) and a sidecar override file | OpenFilm overrides, HyperFrames elements with `data-nebula-id`, Remotion `defaultProps` + zod-like schema, templates |
| **T3** | Native | Full element editing: text, shapes, images, video, keyframes, easing, transitions, layers, groups | IR elements and keyframes; code is *generated* on export | Projects created or converted into the IR, Lottie (supported subset), JSON render-API edits |

**Tier assignment is an output of validation, not a user choice.** A project can mix tiers (a T3 title card, a T1 data-visualisation clip, a T0 stock clip).

### Lossless, partial, runtime wrapper, flatten only

| Conversion | Result | Notes |
|---|---|---|
| Nebula IR to OpenFilm `film.html` (tracks, media clips, volume, speed, trims, fades, markers) | **Lossless (ASSUMPTION)** for the subset the OpenFilm reader accepts; strict parser: "unknown attributes or stray elements are errors" (VERIFIED, audit section 3) | Needs the reader to be run as the oracle in tests; not done |
| OpenFilm `film.html` to IR (structure) | **Lossless for tracks/media clips**; **partial** for page clips (kept as T1/T2) | |
| Nebula IR text/shape/keyframe elements to OpenFilm | **Partial**: must be emitted as generated page clips; text edit then flows through `overrides`. Re-import recovers elements only if Nebula writes `data-nebula-id` and a sidecar | |
| HyperFrames to IR | **Partial**: timing/tracks from `data-*` attributes are declarative; GSAP content is script (T1/T2) | |
| IR to HyperFrames | **Partial/lossless for the subset we generate** (we control the HTML), but reading back after the agent edits it is partial | |
| Remotion to IR | **Partial at best**; default T1 wrapper; structure only via instrumented run | Licence applies (section 5, TECHNICAL_ARCHITECTURE.md) |
| IR to Remotion code | **Generation is possible** (ASSUMPTION), one-way; hand-edited code does not come back | |
| Lottie to IR | **Lossless only for the supported feature subset**, **partial** otherwise (expressions, some effects), else T1 via a Lottie player | |
| CSS/WAAPI to IR | **Partial**: simple keyframe animations map; JS-driven changes do not | |
| SVG/SMIL to IR | **Partial/UNVERIFIED** | |
| Any project to rendered video | **Always possible if it renders**, always **lossy as to editability** (T0) | Distinguish *video export* from *editable project export* |
| IR to NLE (FCPXML, xmeml, Jianying) | **Partial**: runtime clips pre-rendered to alpha video; OpenFilm already does this (VERIFIED, OF-23) | Real-NLE fidelity UNVERIFIED |

**Requires a runtime wrapper (T1 minimum):** Remotion/React compositions, three.js/WebGL/canvas, p5, any GSAP timeline, any page that only exposes `frame(t)`.
**Can only be imported flattened (T0):** projects that use wall clock/randomness/network at render time and cannot be made deterministic; screen recordings; third-party renders; closed formats (Premiere, Resolve, Final Cut) unless we write an NLE importer (out of scope; OpenFilm only *exports* to them, VERIFIED).

## 5. Preserving source code and project metadata (items 8 and 9 of the brief)

**RECOMMENDATION: dual storage.**
1. **Source of truth for code-owned projects** is the *agent's source tree* stored verbatim as an immutable, content-addressed snapshot (like OpenFilm's `.film/history` private git, VERIFIED OF-18) plus our own commit graph in the cloud database.
2. **Editor changes never rewrite author code except through declared bindings.** The editor writes a **sidecar overlay** (`nebula.overlay.json`: element ID, property, value, revision, author) and, optionally, applies it by generating a patch the agent can read. OpenFilm uses the same idea with `overrides` (VERIFIED).
3. **Metadata kept per project:** project ID (UUIDv7, never reused), creator tool and version, source dialect and version (e.g. `openfilm-protocol 0.1`), capability report, asset manifest with content hashes, fonts, licence information, brand-profile ID, recipe ID, render settings, and full history of agent sessions (client name from MCP `clientInfo`).

### ID retention (item 9)

| Level | Rule |
|---|---|
| Project ID | Minted by Nebula at `create_project` or `import_project`; the agent never invents it. |
| Element ID | Contract requires `data-nebula-id="<slug>"` on every editable DOM element (HTML dialects), `<NebulaEl id="...">` helper or `id` prop in Remotion, `id` on OpenFilm clips. IDs are stable strings, unique per project, never recycled. |
| ID lost after an agent rewrite | Fallback matching (RECOMMENDATION): exact ID, then (type, text, position in parent) similarity, then ask. OpenFilm's `person-merge.mjs` does rename matching by content similarity when an agent write renames clips (VERIFIED existence, OF-16; algorithm not independently tested). |
| Asset ID | Content hash + stable Nebula asset ID; source URLs are never identity. |

## 6. Supported project contract for agents using Video Director MCP (proposal)

Name: **Nebula Project Contract v0 (draft)**. **RECOMMENDATION**, based on conventions that OpenFilm (VERIFIED) and HyperFrames (VERIFIED) already impose on authors.

**MUST (hard errors at `validate_project`):**
1. Declare canvas size, fps, duration in `nebula.json` or the dialect's own metadata.
2. **Determinism:** frame output depends only on the time value. No `Date.now`, unseeded `Math.random`, `setTimeout`/`setInterval` driven visuals, network fetches at render time, or autoplaying media. (OpenFilm freezes clock APIs, HyperFrames seeks each frame, VERIFIED; so this is the common denominator.)
3. Every user-editable element carries a stable ID (section 5).
4. Assets are referenced by Nebula asset URI (`nebula://asset/<id>`), never by raw external URL.
5. Fonts are declared (family, weight, asset ID or licensed source).
6. No access to anything outside the project sandbox (no `file:`, no cross-origin frames).

**SHOULD (warnings, lowering the tier):**
7. Declare `surfaces[]` (editable text, colour, image slots, numeric params) so the project reaches T2.
8. Use declarative animation (WAAPI/CSS keyframes, or a GSAP timeline registered as in HyperFrames) rather than imperative loops.
9. Put brand values in design tokens that reference the creative profile (`var(--nebula-brand-primary)`), not hard-coded hex.
10. Keep scenes as separate sub-compositions so scenes map to timeline clips.

**MAY:** include `recipe.json` describing how the project was produced (inputs, style, template IDs) so it can be reproduced.

## 7. Adapter architecture versus an OpenFilm-compatible internal representation

| Criterion | OpenFilm-compatible IR (use `film.html` as canonical) | Adapter architecture around Nebula Project Model |
|---|---|---|
| Maturity of the format | Draft 0.1, one implementation, 15 npm versions, created 2026-10-04 (VERIFIED, OF-02, OF-06, OF-36) | Ours; can version deliberately |
| Fit for our entities (brand tokens, recipes, asset IDs, check results, per-user access) | None of these exist in the format; extra data goes into `.film/` or sidecars | Native |
| Multi-user and cloud | Local single-user folder model (VERIFIED, audit section 2); atomic file writes, local git | Designed for it |
| Element-level editing | Only at clip level, and by overrides for page text | Native in T3 |
| Strict parser | Rejects unknown attributes; our extensions would fail other tools | Not an issue |
| Interop and reuse | Can reuse reader, ops layer, renderer (MIT, OF-03) | Reuse as adapters and libraries instead of the core |
| Lock-in and risk | Upstream spec changes break us; trademark prohibits the name in a hosted service (VERIFIED, OF-05) | None |
| Cost | Engineering saved up front | Higher initial design cost |

**RECOMMENDATION (decision): adapter-based.** Keep an **OpenFilm adapter** (import and export) and reuse the MIT `ops.mjs`-style pure operation vocabulary (set, move, insert, remove, split, props, keyframes) as a *design reference* for our op log, because it already encodes "both the server and the editor apply the same pure ops" (VERIFIED, OF-17). Re-assess if the OpenFilm protocol reaches a stable 1.0 with multiple implementations (HYPOTHESIS: unlikely before 2027).

## 8. Architecture diagram: import and runtime

```
 Agent (Codex / Claude Code / Gemini CLI / Cursor / Copilot / ...)
        |  MCP tools (create_project, import_project, apply_ops, ...)
        v
 +----------------------- Video Director MCP (remote) ------------------------+
 |  auth/tenant check -> project service -> op log + revision store           |
 +-------+----------------------------------------------+---------------------+
         | source bundle / media / nebula.json          | ops (revisioned)
         v                                              v
 +-------------------+     +--------------------------------------------+
 | IMPORT PIPELINE   |     |  NEBULA PROJECT MODEL (canonical, ID-stable)|
 | 1 safe unpack     |     |  tracks / clips / elements / keyframes      |
 | 2 detect dialect  |---->|  asset refs / tokens / surfaces / checks    |
 | 3 static analysis |     |  + tier per clip and element (T0..T3)       |
 | 4 sandbox probe   |     +----+---------------+---------------+--------+
 |   (render frames, |          |               |               |
 |    find elements) |          v               v               v
 +---+---------------+   Editor UI (web)   Preview runtime   Export/Render
     |                   timeline, inspector (sandboxed        workers
     |                   for T2/T3 surfaces   iframe, seek(t)) (Chromium + FFmpeg,
     v                                                         per-dialect runtime)
 ADAPTERS (one per dialect, each declares capabilities)
  - openfilm (film.html)   - hyperframes (data-* + GSAP timeline)
  - remotion (T1 wrapper, optional T2 via props schema)
  - lottie (JSON)          - html-css-waapi (seekable subset)
  - flat-video (T0)        - future: shotstack/creatomate JSON
```

## 9. Synchronising agent changes with the visual editor (item 10)

**Facts (VERIFIED).** OpenFilm already does local sync: a file watcher notices an agent's writes, `person-merge.mjs` performs a three-way merge of the agent's write against the person's live edits using an *inferred base*, and the editor undo works per clip ID (audit sections 2, 7, 8). The Remotion Editor Starter has save/load of state but its model is separate from code (FM-12).

**Cloud design (RECOMMENDATION).**
1. **Every change is an op** with `{projectId, baseRevision, actor, ops[]}`. The server applies ops to the canonical model and increments `revision`. A read tool returns `revision` and an ETag; every write tool requires `ifRevision`.
2. **Code-owned projects:** agent writes via `put_source_files(base_revision)`; the server runs the same pipeline (unpack, validate, probe) and produces a *model diff* keyed by element IDs. Person edits (sidecar overlay) are re-applied by three-way merge on element ID and property. Conflicts are reported, not silently overwritten, to the agent in the tool result.
3. **Push to editor:** WebSocket/SSE from the project service to open editors (revision events). **Push to agents:** MCP list-changed and resource subscription notifications where the client supports them (client support varies; see MCP_INTEGRATION_RESEARCH.md); otherwise the agent polls `get_project_changes(sinceRevision)`.
4. **Named versions** are immutable snapshots (cloud analogue of OpenFilm's auto versions at idle 2 min and agent-turn boundaries, VERIFIED OF-19).

## 10. What not to promise (challenge)

- "Open any AI-generated video project and edit every layer" is **false** for arbitrary code. Honest claim: "Projects built to the Nebula contract are fully editable; everything else opens at the tier we can prove, and you always see which."
- A **template is not a fully editable project** unless its surfaces are declared; a **video export is not an editable project export**.
- **HYPOTHESIS**: agents given the contract in a skill and a `validate_project` tool will meet it often enough; this must be measured (first prototype metric: percentage of agent-made projects reaching T2 or better).

## Source list (see SOURCE_REGISTER.md for dates and status)

OF-03, OF-05, OF-06, OF-16, OF-17, OF-18, OF-19, OF-21, OF-23, OF-24, OF-36, CP-06, CP-07, FM-01 to FM-21.

## Direct source links (retrieved 2026-11-09; full detail in SOURCE_REGISTER.md)

| id | URL | what it proves | status |
|---|---|---|---|
| CP-06 | https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md | Custom two-tier Remotion licence (free for individuals/small companies; company licence for larger for-profits) | PARTIAL (first 900 chars read) |
| CP-07 | https://github.com/heygen-com/hyperframes and https://api.github.com/repos/heygen-com/hyperframes | HyperFrames: Apache-2.0, 81,574 stars, created 2026-03-10, pushed 2026-11-09, 234 open issues, v0.9.26; README: skills, Claude Code plugin, Studio app downloads | RETRIEVED |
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
| FM-13 | https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API | Web Animations API model | RETRIEVED |
| FM-14 | https://developer.mozilla.org/en-US/docs/Web/API/Document/getAnimations | `document.getAnimations()` returns Animation objects for CSS animations/transitions | RETRIEVED |
| FM-15 | https://lottie.github.io/lottie-spec/latest/ | Lottie specification site exists | RETRIEVED (not read in depth) |
| FM-16 | https://api.github.com/repos/airbnb/lottie-web | lottie-web: MIT, 32,390 stars, last push 2025-09-01 | RETRIEVED |
| FM-17 | https://api.github.com/repos/lottie/lottie-spec | lottie-spec: 118 stars, licence NOASSERTION, pushed 2026-06-23 | RETRIEVED |
| FM-18 | https://api.github.com/repos/redotvideo/revideo | Revideo: MIT, 4,195 stars, pushed 2026-07-15 | RETRIEVED (repo facts only) |
| FM-19 | https://api.github.com/repos/motion-canvas/motion-canvas | Motion Canvas: MIT, 19,740 stars, pushed 2026-07-02 | RETRIEVED (repo facts only) |
| FM-20 | https://shotstack.io/docs/api/ | Shotstack Edit, Serve and Ingest APIs; JSON edits posted to the API | RETRIEVED (the-edit-json guide URL returned 404) |
| FM-21 | https://creatomate.com/docs/json/introduction | Creatomate RenderScript JSON with an `elements` array | RETRIEVED (pricing page not analysed) |
| OF-02 | https://api.github.com/repos/openfilm/openfilm | Created 2026-10-04, pushed 2026-11-09, 35 open issues, SPDX MIT; stars: **5,549 at the 2026-11-10 05:31 UTC re-fetch (the single snapshot cited in all files)**, 5,511 to 5,512 on 2026-11-09 (superseded) | RETRIEVED |
| OF-03 | https://github.com/openfilm/openfilm/blob/main/LICENSE | MIT, "Copyright (c) 2026 OpenFilm contributors"; identical copy in packages/openfilm/LICENSE | RETRIEVED |
| OF-05 | https://github.com/openfilm/openfilm/blob/main/TRADEMARK.md | MIT covers code, not name and logo; forks need own name and icon; "hosted service" may not use the name | RETRIEVED |
| OF-06 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/SPEC.md | OpenFilm Protocol 0.1 (draft): film.html, window.film, frame(t), hosts, versioning | RETRIEVED |
| OF-16 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/person-merge.mjs and person-edits.mjs | Three-way merge of agent writes versus person edits, in memory, inferred base | RETRIEVED |
| OF-17 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/ops.mjs | Edit operation vocabulary on film.html (set, move, insert, remove, split, props, stage, track, reorder, captions, keyframes) | RETRIEVED |
| OF-18 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/history.mjs | Versions are a private git repo in `.film/history`; media stored by content outside git | RETRIEVED |
| OF-19 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/auto-versions.mjs | Auto versions: idle 2 min, max 10 min, agent-turn boundaries | RETRIEVED |
| OF-21 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/render.mjs, encoders.mjs, host.mjs, shared.mjs, loudness.mjs | Renderer: Playwright Chromium frames, ffmpeg encode, BT.709, audio mix via ffmpeg, loudness | RETRIEVED |
| OF-23 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/studio/server/exports.mjs, nle.mjs, fcpxml.mjs, jianying.mjs | Exports: video codecs, GIF, stems, stills, xmeml/FCPXML, Jianying/CapCut drafts | RETRIEVED |
| OF-24 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/src/clip-motion.mjs | Keyframes written as CSS @keyframes in film.html's style | RETRIEVED |
| OF-36 | https://registry.npmjs.org/openfilm (via `npm view openfilm`, `npm pack openfilm`) | openfilm@0.3.1, MIT, 15 versions, 1 dependency, 50.9 MB unpacked, maintainer animspark | RETRIEVED |
