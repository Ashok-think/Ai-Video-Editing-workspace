# Independent Kiro Research Audit & Prototype GO Plan

**Audit date:** 10 November 2026  
**Subject:** Local-first editable AI image + video workspace  
**Inputs:** 19 supplied Markdown files (18 distinct documents; `SOURCE_REGISTER (1).md` is byte-for-byte identical to `SOURCE_REGISTER.md`).  
**Decision:** **GO for a narrowly scoped engineering proof of concept; VALIDATE FURTHER for product-market fit; NO commercial launch authorization yet.**

> Supplied by the project owner on 13 November 2026 and stored here unchanged. Implementation status of each correction: [../specs/AUDIT_CORRECTIONS.md](../specs/AUDIT_CORRECTIONS.md).

## 1. Executive decision

Kiro's research is substantial and notably cautious. Its report labels explicitly distinguish facts read from vendor pages, assumptions, hypotheses and recommendations. No source code was implemented, model inference tested, or customers interviewed. A claim marked `VERIFIED` in the research generally means a primary page or repository *described* a feature, not that Kiro reproduced it.

**We can start** the native-editable (Case A) core project engine because a structured editable source is feasible under a restricted schema. We **cannot yet promise** accurate original-layer recovery from flattened images or videos. The flattened image path (Case B) needs empirical model testing; flattened video decomposition belongs to research, not the initial release.

## 2. Independent primary-source checks

| Claim | Result | Independent supporting source | Limit |
|---|---|---|---|
| OpenFilm: editable web-page films and local Studio | Supported | https://github.com/openfilm/openfilm | Source documentation, not our own test |
| HyperFrames `/reverse-any-video` project reconstruction | Supported | https://github.com/heygen-com/hyperframes/blob/main/AGENTS.md | Not proof of recovering original object layers; claims of fidelity untested |
| Kokon: cut objects and fill background, PSD export | Supported | https://kokon.app/image-to-layers/ | Text remains raster image, not editable text; requires significant GPU |
| Scumble: layered AI editing and MCP | Supported | https://github.com/DenRakEiw/scumble | Feature list not performance certification |
| Canva Magic Layers: flattened image to editable text/objects/backgrounds | **Now directly confirmed from Canva** | https://www.canva.com/newsroom/news/magic-layers/ and https://www.canva.com/en_gb/help/editable-magic-layers-variantb/ | Beta/availability and reconstruction quality vary; makes image-to-layers a stronger incumbent category than Kiro's first-hand evidence showed |
| Qwen-Image-Layered: layered RGBA extraction and Apache-2.0 | Supported | https://github.com/QwenLM/Qwen-Image-Layered | Weights, model format and local speed must be measured on intended hardware |
| Meta SAM 2.1 code/checkpoints Apache-2.0 | Supported | https://github.com/facebookresearch/sam2 | Licensed component, not a ready-made full decomposition engine |
| ProPainter restricted to noncommercial | Supported | https://github.com/sczhou/ProPainter | Do not bundle for commercial product without permission |
| FFmpeg LGPL by default; GPL with certain options | Supported | https://ffmpeg.org/legal.html | Compliance depends on the exact distributed binaries and how they are linked/bundled |
| New stateless MCP spec 2026-07-28 | Supported | https://blog.modelcontextprotocol.io/posts/2026-07-28/ and https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization | Local auth requirements in Kiro need clarification; compatibility requires legacy fallbacks |
| OpenFilm name and logo excluded from MIT code grant | Supported | https://github.com/openfilm/openfilm/blob/main/TRADEMARK.md | Avoid confusing brand identity |

These are selected high-impact independent checks, **not** certification of every date, price, trademark, licence, API, performance number and cited link in all files. Those still need release-time audits.

## 3. Corrections required BEFORE implementing the architecture

### C1 — Critical: The proposed project schema does not represent its own headline demo

`UNIFIED_LAYER_ENGINE.md` currently models a project with one `project.stage {width,height,fps}` and one `duration`. `MVP_REQUIREMENTS.md` section 3.1 demands a single project with both a **1080×1350 still** and an **1080×1920 eight-second video**, and one headline and brand change affecting both. The existing schema cannot natively describe two differently sized/time-based compositions in one project. The style token model does not automatically link copy text across compositions.

**Fix:** define `project.compositions[]`, each with its own `composition_id`, `kind` (image/video), stage, timebase, duration and node instances. Define shared `assets`, `style_tokens` and `content_variables` at project level. A headline should reference a shared content variable; distinct composition-specific layouts can render the same value. Distinguish `node_instance_id` from reusable `component_id`. Test two artboards and one cross-media update *before* building a full editor UI.

### C2 — High: Mixed meanings of Native / AI Reconstructed / Flattened

`UNIFIED_LAYER_ENGINE.md` section 1 says flat imports are Level 3 but its condition table calls an *original media clip trimmed or cropped* Level 1. Both can be true at different layers of abstraction: a native timeline **container** is editable while the internal pixels/text of an imported MP4 remain flattened. If rendered with just a single badge, users may wrongly think text baked into the MP4 is selectable.

**Fix:** report `container_editability`, `inner_content_editability` and, for reconstructed nodes, `property_editability` separately. Example: imported MP4 clip = Native for timeline trim, Flattened for embedded title text. An original video inside a container does not magically become native text and objects.

### C3 — High: The MVP is not minimal

Kiro's v0.1 bundles a desktop app, scene-graph conversion, full image canvas, timeline, rendering, asset library, MCP, skills, token system and OpenFilm export. Building everything simultaneously produces many failure sources before one hypothesis is validated.

**Fix:** start with a *thin vertical slice*: (1) composition schema and validator; (2) two compositions / shared brand tokens; (3) text/logo/shape editing; (4) one local PNG and one local MP4 render; (5) save/open, undo, atomic patch by id; (6) one stdio MCP client edits the same project. Defer general OpenFilm import, broad media formats, semantic asset library, complete effects, large style catalogue and image decomposition.

### C4 — High: H.264 output is proposed without a demonstrated compliant encoder path

`MVP_REQUIREMENTS.md` R5.2 assumes MP4/H.264 via an LGPL FFmpeg build by default, but `DESKTOP_ARCHITECTURE.md` R2 correctly points out that its licensing-safe default may lack a software H.264 encoder. An optional GPL executable is not automatically licence-safe merely because it is a separate process.

**Fix:** benchmark and audit available export paths on Windows and macOS (hardware H.264 APIs, WebCodecs, permitted software encoders, or an alternative initial video format). Record `ffmpeg -buildconf`, codecs/encoders available and notices for the *exact redistributed build*. Obtain licence review before distribution. Keep the prototype's distribution method separate from any commercial packaging.

### C5 — High: Code islands are executable untrusted code

A `code_island` self-declaration of `"pure_function_of_t"` does not enforce purity or prohibit network, filesystem access or runaway computation. A generated project can contain arbitrary JavaScript or browser content.

**Fix:** require an execution sandbox with restricted capabilities, limited network/filesystem access, timeouts, resource ceilings and explicit prompts before importing external active content. Treat project source and agent tool output as untrusted. Prefer declarative nodes in v0.1.

### C6 — Medium: Time representation will create export-sync risks

`UNIFIED_LAYER_ENGINE.md` stores seconds rounded to milliseconds. Many media timebases (e.g. 30000/1001 fps, arbitrary audio sample rates) are not exactly represented by 1-ms steps. Repeated trim/export can drift, especially with mixed source frame rates and audio.

**Fix:** store an integer tick timebase or rational frame/sample times, with display-time seconds derived for UI. Specify how time mapping, variable-frame-rate inputs and audio sync behave. Frame-determinism tests should compare decoded frames/audio at the same software/hardware environment, not arbitrary whole MP4 byte identity.

### C7 — High: User validation thresholds are internally inconsistent / selection-biased

`CUSTOMER_VALIDATION_PLAN.md` says evaluate G1 "after the first 12 interviews" but its threshold is measured **out of 18**. Its screener S4 tries to recruit **at least 10 of 18** who already answer "yes" to element-level editing, while G1 asks whether **10 of 18** report the problem. That preselects an intended GO result. G4 uses **12 professional participants** although the initial quotas ensure only *at least 6* paid professionals.

**Fix:** select interviewees with predefined exposed/non-exposed strata rather than pre-enforcing success on H1; define genuine denominator and sample quota per gate; evaluate 18 only after 18. Establish `n=12 professional` recruitment explicitly if G4 is to use 12. Do not call these samples population prevalence. A diary/prototype study can test utility, but genuine willingness to pay requires stronger evidence than stated prices (for example paid pilots or actual purchase behavior).

### C8 — Medium: MCP auth claim is too categorical

`MCP_AGENT_INTEGRATION.md` M5 states "MCP servers MUST implement OAuth 2.0 Protected Resource Metadata". In the official July 2026 *authorization* spec, authorization is explicitly **optional** for MCP implementations; when the HTTP OAuth authorization flow is implemented, metadata requirements apply. Local bearer-only HTTP may work with configured clients but should not be described as generally standards-compliant OAuth authentication.

**Fix:** make stdio the first supported local integration, prove one Codex/Claude-compatible client works; implement loopback HTTP only after designing a client-compatible auth story and testing Origin/Host protections, tokens and protocol negotiation. Support modern and legacy MCP clients.

### C9 — Medium: Hardware performance targets are unsupported

The reported ~0.42GB Basic model pack is an estimate of downloaded weights, **not** peak memory. The 8GB CPU 1–4 minute image reconstruction and under-4GB peak RAM assumptions have no test data. 1080p H.264 export speed on integrated graphics is equally unproven.

**Fix:** benchmark cold/hot model time, peak RSS, resize overhead, frame render, MP4 export, thermal throttling and RAM usage on one actual 8GB Windows CPU-only laptop and a 16GB machine. v0.1 must work without downloading any models.

### C10 — Medium: Competition and uniqueness claims are provisional

Canva officially documents flat-image Magic Layers, including real editable text. HyperFrames offers video-to-editable-project *rebuilding*. OpenFilm provides hand-editable agent-generated films. Kokon and Scumble offer image layers and MCP. A "unified project" advantage is **not** yet a customer-validated gap, and a competing design system may already handle some still/video cross-use. Do not pitch "first" or "never done".

**Fix:** prove measurable superiority for a narrow creator task, not feature count. Compare the same supplied poster, image-to-reel and text/font edits against Canva Magic Layers (where available), Kokon, Scumble, OpenFilm and HyperFrames.

### C11 — Medium: Project format interchange is a promise until round-trip tests

OpenFilm, HyperFrames, React and Remotion can contain arbitrary code. Only an explicitly restricted declarative subset can be imported and exported losslessly. Preserve unsupported code as opaque assets and report conversion loss; never market general Remotion/HTML imports as fully editable until tested.

### C12 — Medium: Legal and business caveats

A GitHub repository's license is not always the same as downloadable model weights, individual fonts, bundled assets and executable media encoders. "GPL/AGPL code forces the entire app under GPL" is too broad without analysing integration and distribution facts. The recommended product names are **not** trademark-cleared. Prices, revenue and user willingness to pay are not validated. License screening needs independent release-specific review.

## 4. Technical readiness matrix

| Area | Readiness for investigation | Include in first prototype? |
|---|---|---|
| Native editable text/shapes/images | Strong for a constrained dialect | **Yes** |
| Same brand text/color reused in still and video | Feasible with corrected project model | **Yes** |
| Local rendering of declarative compositions | Established techniques, performance untested | **Yes, one format per media type** |
| UI timeline with scrub/trim | Feasible, scope carefully | **Very basic** |
| Local stdio MCP with revision-based patching | Strong implementation precedent | **Yes, one external client** |
| Image OCR -> editable text candidate | Available models, accuracy untested | **Next stage** |
| Object cutout/background fill | Available components, needs user quality benchmark | **Next stage** |
| Native layered PSD/ORA import/export | Technically plausible but complex fidelity | **Later** |
| Recover original font or hidden pixels | Not reliably possible | **Do not promise** |
| Fully editable arbitrary flattened MP4 | Research-hard, no guaranteed source recovery | **No** |
| Full video-to-temporal-layer reconstruction | High memory, quality and licensing risk | **Research only** |
| Paid commercial release | Demand and legal feasibility unknown | **Not yet** |

## 5. The first proof of concept (exact scope)

Create a single offline workspace project folder containing:
- Two compositions: `poster` 1080×1350 static and `reel` 1080×1920, 8 seconds at 30 fps.
- Shared content variables: `headline`, `cta`; shared style tokens: `brand.primary`, `font.heading`; shared logo/image asset refs.
- Three scene/layer types initially: editable text, image/logo and rectangle. Optional music asset can wait until after the core visual render works.
- A visible elements panel; click text to change content, font or position; a very simple timeline for the reel and deterministic keyframes for opacity/position.
- Save/reopen/undo/redo. An agent and human edit the same project through checked atomic patches keyed by stable IDs, returning revision, diff and structured validation errors.
- Export poster PNG and reel MP4 with a tested H.264 path; or clearly label an alternative export until that path is verified.
- Provide a single stdio MCP integration to change `headline` and `brand.primary`.

**Pass criteria:** the same text/color edits update both outputs; changing the poster layout does not accidentally change the reel layout; all unrelated node hashes remain unchanged; the project reopens correctly; outputs can be decoded; no hidden online dependency for local editing/rendering. Test with at least a few real creator workflows before expanding.

## 6. What to send Kiro next (corrective mission)

> **MODE: CORRECT RESEARCH + BUILD A THIN LOCAL PROOF-OF-CONCEPT. DO NOT BUILD THE FULL PRODUCT.**
>
> Read the attached audit and all existing research documents. Keep research source documents intact; write corrected schemas/specifications separately. First fix C1–C8, especially multi-composition schema, shared content variables, editability semantics, encoding/legal assumptions, active-code sandbox, timebase, and validation study selection bias. Then implement only the first proof-of-concept outlined above, without AI image/video decomposition. Recheck exact npm versions and all distributed dependencies before installation. Do not reuse GPL/AGPL code or gated/noncommercial weights. Use an Electron or simple Chromium-based shell only if its actual installation/startup/preview performance is measured on target hardware. Use a separate renderer process and immutable assets; never execute untrusted project code with filesystem/network privileges. Run unit, integration, and end-to-end export tests. Document test commands, measured RAM/render times and remaining gaps. Keep each feature independently testable. Deliver a runnable local project, test evidence, a short demo and a GO/NO-GO recommendation based on real results—not README claims. Do not buy domains, create billing infrastructure, start a company or claim customer demand in this iteration.

## 7. Release gates

**Prototype GO:** project schema supports two compositions, editing preserves unrelated nodes, local PNG + video exports work, and security tests pass.

**Private alpha GO:** selected real creators can complete the same editing tasks versus their actual baseline faster or with fewer errors; no data loss; UI is comprehensible; CPU-only performance measured.

**Image reconstruction GO:** on a blinded image set, OCR/text replacement, cutout, background reconstruction and layer export meet predefined tolerances; compare against real competitors.

**Commercial GO:** repeat-use evidence, actual willingness to pay, no unresolved license/trademark issues, safe installers and defensible positioning.

**Final decision:** Start engineering validation, **not** feature-complete build. Kiro's research provides a useful map, but is not proof of product-market fit or an implementation specification ready to use unchanged.
