# MVP REQUIREMENTS

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs are in SOURCE_REGISTER.md section 3.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
This file is a **plan (RECOMMENDATION)**. No code was written. All time and size thresholds in acceptance tests are **HYPOTHESES** to be measured with the benchmark plan in PERFORMANCE_AND_HARDWARE.md section 9. Differentiator IDs (D01 to D13) are in PRODUCT_DIFFERENTIATION.md; problems P1 to P14 in REAL_CUSTOMER_PROBLEMS.md; layer model in UNIFIED_LAYER_ENGINE.md; the target hardware (T0 and T1 laptops, 8 to 16 GB RAM, no discrete GPU) and the MVP envelope in PERFORMANCE_AND_HARDWARE.md section 8.

## 0. Bottom line

1. **RECOMMENDATION** Build in this order: shell, scene graph with validator and structured import, image canvas, video timeline, local render, asset library, minimal MCP, agent skills (all v0.1); then object/background separation, text and font reconstruction, flat image-to-layers, full MCP and creative styles (v0.2); then video decomposition assist, character kits and power packs (later).
2. **RECOMMENDATION** Ship v0.1 as the **Case A product** (agent writes a native project, human edits it, honest levels, validated export). It needs no model beyond optional OCR and is the quickest to test. It is also the area where OpenFilm and HyperFrames are strongest (COMPETITOR_MAP.md section 4), so v0.1 is **not** enough to win users from them. It exists to prove the project model and to be tested by real users.
3. **RECOMMENDATION** Ship **flat image-to-layers in v0.2**, not v0.1. It is the best-evidenced user problem (P3 score 11, P1 10) but also the most crowded (Kokon, Scumble, Aixio, Qwen-Image-Layered; COMPETITOR_MAP.md section 1), and its quality on 8 to 16 GB laptops is unproven (PERFORMANCE_AND_HARDWARE.md section 5, all timings ASSUMPTION). Build it after the project model exists so its output lands in editable Level 2 layers with provenance, which is the only way it differs.
4. **Smallest demonstrable advantage (SDA)**: defined in section 3. In one sentence: *one brand change and one headline change update both a still and a video in the same project, only the intended nodes change, and the result is labelled Native, AI Reconstructed or Flattened per element.* If this cannot be shown to be faster or less error-prone than the participant's current workflow (CUSTOMER_VALIDATION_PLAN.md), the MVP has no advantage over free tools.
5. **Explicitly not in either release**: local Qwen-Image-Layered, local video inpainting, font identification claims, cloud relay for remote agents, real-time co-editing (PERFORMANCE_AND_HARDWARE.md section 8).

## 1. The 12 MVP candidates, ordered, with release assignment

Ordering rule (RECOMMENDATION): dependency first, then risk reduction, then evidence of customer demand. "Evidence" cites P-scores (REAL_CUSTOMER_PROBLEMS.md section 2) or competitor facts.

| Order | Candidate | Release | Why this position | Depends on | Differentiator | Problem evidence |
|---|---|---|---|---|---|---|
| 1 | **Desktop editor shell** (window, project open/save, undo history, settings, model/asset manager) | v0.1 | Everything runs inside it. Shell choice (Electron or Tauri) is covered in DESKTOP_ARCHITECTURE.md | none | none | n/a |
| 2 | **Native structured project import** (scene-graph v0.1 + validator + level computer; import of own dialect, OpenFilm film.html subset) | v0.1 | Foundation of D01/D02/D13; testable without any AI model | 1 | D01, D02, D13 | P9 (10), P11 (8), P8 (9) |
| 3 | **Image canvas and layer panel** (select, move, resize, rotate, text edit, z-order, group, visibility, level badges, token-linked fields) | v0.1 | Core editing surface for stills | 1, 2 | D02, D03 | P1 (10), P3 (11) |
| 4 | **Video timeline** (tracks, trim, move, text/shape/media nodes, basic keyframe values, playback) | v0.1 | Needed to demonstrate the cross-media SDA | 1, 2, 3 | D02 | P8 (9), P11 (8) |
| 5 | **Local rendering** (PNG/JPEG/SVG for stills; MP4 via FFmpeg with a browser or native frame source; OpenFilm export) | v0.1 | Output is the value; also the main CPU/RAM cost | 2, 3, 4 | D10 (OpenFilm only) | P9 (10) |
| 6 | **Asset library** (project assets, fonts with licences, imported CC0 OpenFilm items, search by name/tag; no AI search) | v0.1 | Needed by styles, templates and licence reporting | 1, 2 | D08 (manifest) | P13 (6, low) |
| 7 | **Video Director MCP** (minimal in v0.1: read project, validate, patch by id, render preview, export; full 25 tool surface in v0.2) | v0.1 minimal, v0.2 full | Agents are the main way Case A projects are made; MCP is table stakes (D07) | 2, 5 | D07, D03 | P11 (8) |
| 8 | **Agent skills** (SKILL.md packages: compose from brief, fill template, fix validator errors, re-skin; eval cases) | v0.1 | Without reliable skills the dialect is unused | 2, 7 | D01 | P11 (8), P8 (9) |
| 9 | **Reusable creative styles** (token style files, one creative profile with brand colours, fonts, logo; re-skin action) | v0.1 slice (tokens + re-skin), v0.2 full (profiles, characters, rules, templates with slots) | The cross-media SDA needs tokens; the full system is a larger investment (CREATIVE_STYLES_AND_TEMPLATES.md) | 2, 3, 4, 6 | D09 | P12 (5), P14 (7) |
| 10 | **Object and background separation** (SAM 2.1 click/auto select, BiRefNet_lite or MODNet matte, LaMa fill; manual brush refine) | v0.2 | Highest-demand image feature, GPU-optional | 3, 6 | D06, D04 | P3 (11), P6 (9), P4 (10) |
| 11 | **Basic text and font reconstruction** (PaddleOCR mobile detect+recognise, text boxes become editable text nodes after user confirms; font suggestions from installed/bundled fonts, no identification claim) | v0.2 | P1 is a top-2 problem; but fonts are weak (P2 score 6, no verified open font-ID model, TE-16) | 3, 10 | D04 | P1 (10), P2 (6) |
| 12 | **Flat image to layers** (the integrated pipeline: OCR + separation + background fill + level labelling + invented-area overlay + PSD/ORA export) | v0.2 | Integration of 10 and 11 into one flow with provenance; the crowded space, so it comes last and must be measured against Kokon and Scumble | 5, 10, 11 | D04, D02, D08 | P3 (11), P1 (10) |

Not in the 12 but listed so they are not forgotten: video decomposition assist (matte only, clips up to 30 to 60 s) in **later**; character kits (D11) in **later**; power pack with Qwen-Image-Layered Q4 in **later**; Remotion/HyperFrames import-export beyond OpenFilm in **v0.3**; cloud render and credits after validation of willingness to pay (BUSINESS_MODEL.md).

## 2. Requirements per candidate

Requirement IDs: `R<candidate order>.<n>`. Acceptance test IDs: `AT<order>.<n>`. Thresholds are HYPOTHESIS (to be measured). "T0/T1" = ordinary creator laptops per PERFORMANCE_AND_HARDWARE.md section 1.

### 2.1 Candidate 1: Desktop editor shell (v0.1)

Requirements
- R1.1 Windows 11 and macOS Apple Silicon builds; Linux build best effort. (ASSUMPTION: macOS Intel and Windows ARM not required.)
- R1.2 Single project folder with `project.scene.json` and `assets/`; autosave; undo/redo history stored as patches.
- R1.3 Offline after install. No account. No network calls except an explicit update check and opt-in remote AI (BUSINESS_MODEL.md section 2.3).
- R1.4 Installer under 500 MB without optional model packs (PERFORMANCE_AND_HARDWARE.md section 8 target is 0.4 to 0.5 GB for models; shell size not measured).
- R1.5 Model and asset manager that lists each file with SPDX/licence, size, SHA-256, `commercial_ok`.
Non-goals: plugin marketplace, real-time collaboration, cloud sync, mobile app, web app.
Acceptance tests
- AT1.1 Cold start to editable window in under 5 s on T0 (HYPOTHESIS from PERFORMANCE_AND_HARDWARE.md section 8).
- AT1.2 Disconnect network, create/edit/save/reopen a project: no errors, no network attempts (verify with a packet capture).
- AT1.3 Kill the process during an edit: restart restores state with at most the last 5 s lost.
Risks: Electron versus Tauri trade-offs (webview variance); code signing and notarisation cost; auto-update security. Mitigation: pick per DESKTOP_ARCHITECTURE.md; signed builds from the first public release (SynthCut is not code signed, COMPETITOR_MAP.md section 6, which is a trust penalty to avoid).

### 2.2 Candidate 2: Native structured project import (v0.1)

Requirements
- R2.1 Scene-graph v0.1 per UNIFIED_LAYER_ENGINE.md section 3, including editability level fields, provenance list and `code_island` as a closed escape hatch.
- R2.2 Validator implementing the seven rules of section 3.4 of that file, plus lint rules: text overflow, contrast against style rule, missing font, unlicensed asset, level-without-provenance. Output is machine-readable (code, path, message, suggested patch).
- R2.3 Import: own dialect; OpenFilm `film.html` subset (clips, sections as tracks, boxes, CSS keyframes in the declared subset, overrides) with an explicit unsupported-feature report; unknown content becomes a Level 3 or `code_island` node, never dropped silently.
- R2.4 Patch API: `set`, `add`, `remove`, `reorder` by node id; atomic; produces a diff that includes the content hash of every node before and after.
- R2.5 Level computer as a pure function (rules in UNIFIED_LAYER_ENGINE.md section 1.1).
Non-goals: importing arbitrary HTML/CSS/JS, arbitrary GSAP, Remotion React code (export-first only), Premiere/Resolve project files, PSD import (v0.2).
Acceptance tests
- AT2.1 Corpus of 10 valid projects (5 authored, 5 agent-generated) validates; 20 seeded invalid projects (duplicate id, missing asset, overlap outside duration, text without font, and others) each produce the expected error code. 100 % of seeded errors detected (HYPOTHESIS target; it is a deterministic test).
- AT2.2 Import 10 real OpenFilm projects (from the openfilm/examples repo, BZ-01 notes two examples exist) and re-export to OpenFilm: render both with OpenFilm CLI, compare frames at 5 timestamps; mean absolute pixel difference under a tolerance set after the first run. If OpenFilm cannot be run in the test environment, mark the test UNVERIFIED rather than skipping silently.
- AT2.3 Patch `title.props.text` on a project: the diff lists exactly one changed node; all other node content hashes unchanged (D03).
- AT2.4 Agent gets a validator failure and fixes it in at most 3 repair rounds in at least 8 of 10 benchmark briefs (HYPOTHESIS, depends on the model used; record model and version).
Risks: schema becomes lowest common denominator (UNIFIED_LAYER_ENGINE.md section 6); format drift in OpenFilm/HyperFrames; designing for agents who actually prefer free-form code. Mitigation: closed core plus declared extensions; version pinning; agent eval.

### 2.3 Candidate 3: Image canvas and layer panel (v0.1)

Requirements
- R3.1 Canvas up to 4096 px on the long edge without freezing on T1 (stretch: larger via tiling, as Scumble's Rust tile engine claims 15,000 x 10,000, PL-30; our target is lower).
- R3.2 Layer panel: tree with groups, drag reorder, visibility, lock, rename, level badge (`N`, `AI`, `F`), token link indicator.
- R3.3 Text editing in place with the node's font, size, alignment; font picker with licence status; missing font warning.
- R3.4 Transform handles, snapping to safe area and grid tokens, multi-select, align, distribute.
- R3.5 Properties panel with token-linked fields (shows "linked to style" or "overridden").
- R3.6 Non-destructive adjustments (opacity, blend, simple filters). No destructive pixel painting in v0.1 except mask refine in v0.2.
Non-goals: brush engine, RAW processing, CMYK, plugin ecosystem, full Photoshop parity, PSD fidelity (export in v0.2).
Acceptance tests
- AT3.1 Open a 2048 x 2048 project with 20 layers: pan and zoom stay above 30 fps on T1 (HYPOTHESIS).
- AT3.2 Edit headline text and change font: result matches render; no layout jump beyond tolerance.
- AT3.3 Level badges: loading a project with mixed levels shows correct counts versus the level computer for all 10 test projects.
- AT3.4 Undo/redo 200 steps with no divergence from a stored snapshot hash.
Risks: text layout differences between canvas and renderer (UNIFIED_LAYER_ENGINE.md section 4.4 notes reflow). Mitigation: one text layout engine for canvas and export; golden image tests.

### 2.4 Candidate 4: Video timeline (v0.1)

Requirements
- R4.1 Tracks, clips (video, image, audio, text, shape), trim, move, split, snap, ripple optional.
- R4.2 Keyframes for the five core properties (x, y, scale, rotation, opacity) with easing from the token set; edit as values in a list in v0.1, curve editor later.
- R4.3 Playback with proxies at 1080p on T1 at 24 fps (PERFORMANCE_AND_HARDWARE.md section 8 target).
- R4.4 Same node model as the canvas: selecting a node in either shows the same properties.
- R4.5 Audio: waveform display, volume, fade; no mixing console.
Non-goals: multicam, colour grading panels, speed ramps, nested sequences, advanced audio, text-based editing, real-time collaboration.
Acceptance tests
- AT4.1 1080p timeline with 6 video tracks of proxy media plays at or above 24 fps for 60 s on T1 (HYPOTHESIS).
- AT4.2 Change a clip's start time by patch via MCP: UI reflects within 1 s and render matches.
- AT4.3 Keyframed project exported to OpenFilm CSS keyframes and re-imported loses no keyframe within the declared subset.
Risks: timeline UX is a large surface (WeftCut needs Rust, WebGPU and takes a heavy toolchain, PL-28); OpenFilm issue 303 shows resume and keyframe gaps in a comparable editor (CM-19). Mitigation: keep v0.1 timeline to what the dialect expresses; do not build an NLE.

### 2.5 Candidate 5: Local rendering (v0.1)

Requirements
- R5.1 Still export: PNG, JPEG, SVG (static subset), at 1x to 4x.
- R5.2 Video export: MP4 H.264 via FFmpeg using the LGPL build by default; a GPL encoder only as an optional separate download with source offer (OPEN_SOURCE_AND_LICENSING.md section 3.9).
- R5.3 Deterministic frame rendering: a frame is a function of project and time (UNIFIED_LAYER_ENGINE.md section 2 rule 3).
- R5.4 Resumable renders in chunks (OpenFilm issue 303 reports render cannot resume, CM-19).
- R5.5 OpenFilm export (film.html + assets). HyperFrames and Remotion export after v0.1.
- R5.6 Export dialog lists what the format loses, and writes a sidecar with levels and provenance.
Non-goals: ProRes, HDR, cloud render, 4K60 real-time, GPU-specific encoders in v0.1.
Acceptance tests
- AT5.1 Render a 30 s 1080p 30 fps project on T1 in under 3x real time, i.e. under 90 s (HYPOTHESIS; no measurement exists).
- AT5.2 Render the same project twice: identical frame hashes (determinism).
- AT5.3 Interrupt a render at 50 % and resume: final file matches an uninterrupted render.
- AT5.4 Build gate: dependency scan finds no GPL/AGPL code linked in the shipped binary (CI).
Risks: memory in browser-based frame capture (OpenFilm has a `browser-memory.mjs` module, BZ-01 package listing, indicating real memory management work); codec patents (UNVERIFIED, counsel); GPU variance. Mitigation: chunked rendering, LGPL default.

### 2.6 Candidate 6: Asset library (v0.1)

Requirements
- R6.1 Project asset panel with import, thumbnail, hash, source, licence, level.
- R6.2 Bundled starter content from CC0 sources only (OpenFilm library items, BZ-02) with a manifest and per-file licence; Fluent Emoji with MIT notice.
- R6.3 Font manager: installed fonts plus bundled OFL fonts; licence per font; embed rules.
- R6.4 Search by name and tag. No semantic search in v0.1 (OpenFilm already ships it, BZ-01, so it is not a differentiator, D12).
Non-goals: stock marketplace, cloud storage, AI generated sound libraries, music licensing.
Acceptance tests
- AT6.1 Every bundled file has a licence entry; CI fails if not (100 %).
- AT6.2 Import 500 assets: UI remains responsive, thumbnails under 2 s per image on T0.
- AT6.3 Removing a font used in a project triggers the missing-font validation error.
Risks: provenance of CC0 library contributions and AI-generated audio (BZ-02, UNVERIFIED legally). Mitigation: ship images/effects first; treat audio as optional.

### 2.7 Candidate 7: Video Director MCP (v0.1 minimal, v0.2 full)

Requirements
- R7.1 v0.1 tools (8, RECOMMENDATION): `project_get`, `project_validate`, `node_patch`, `node_add`, `node_remove`, `style_apply`, `render_preview`, `export`. Details follow MCP_AGENT_INTEGRATION.md; names here are placeholders.
- R7.2 v0.2 completes the 25-tool surface in PERFORMANCE_AND_HARDWARE.md section 8, adds image tools (select by point, matte, fill, ocr), history lock and agent session tags (patterns from WeftCut, PL-37).
- R7.3 Local only, bearer token file with mode 0600, localhost binding, no remote relay (relay is design only).
- R7.4 Every tool returns the validator output and the diff with content hashes.
Non-goals: hosted MCP (Remotion shut its hosted MCP on 2026-10-26, PS-10), tool-count competition (SynthCut 94, Scumble 118, PL-27, PL-30), OAuth, multi-agent concurrency.
Acceptance tests
- AT7.1 A third-party MCP client (Claude Code or any) lists tools and completes "make a 9:16 ad and change the headline" using only the 8 tools.
- AT7.2 Calling a tool with an invalid argument returns a structured error, never a crash (fuzz 200 inputs).
- AT7.3 Security: request without the token is refused; request from another host is not reachable.
Risks: MCP spec changes (PL-37 notes a pre-2026-07-28 model); tool misuse; prompt injection through asset text. Mitigation: pin SDK, validate all arguments, never execute project content as code outside the sandbox.

### 2.8 Candidate 8: Agent skills (v0.1)

Requirements
- R8.1 Ship 4 skills in v0.1: compose from brief (K01), fill template (K03), re-skin (K02), fix validator errors. The format follows OpenFilm and HyperFrames (SKILL.md + references, BZ-01, BZ-07).
- R8.2 Each skill ships an eval set (10 briefs) and a pass rate recorded per model version.
- R8.3 Skills reference tokens and slots, never literal brand values.
- R8.4 No skill claims capabilities the engine lacks (for example, no "perfect reconstruction").
Non-goals: a skill marketplace, skills requiring paid APIs, autonomous long-running agents, voice cloning of real people.
Acceptance tests
- AT8.1 Each skill passes its 10-brief eval at or above 70 % without human help on at least two different agent models (HYPOTHESIS; the numbers depend on the agent tested).
- AT8.2 A skill output never changes a node that was not named (D03 check).
- AT8.3 Every skill package contains a licence header, a version, an input schema and its eval set (CI check).
Risks: model dependency and drift; copyright of reproduced styles (HyperFrames style-sampling explicitly forbids copying a creator's face/voice/footage/logo, BZ-09; do the same).

### 2.9 Candidate 9: Reusable creative styles (v0.1 slice, v0.2 full)

Requirements (v0.1)
- R9.1 Token style file (schema in CREATIVE_STYLES_AND_TEMPLATES.md section 3.2) with colour, type, shape, motion groups; HyperFrames 18-token contract import/export (BZ-07).
- R9.2 One creative profile per project: palette, 2 fonts, logo. Re-skin action with diff preview.
- R9.3 6 fixture styles (S01, S07, S13, S15, S17, S21) and 8 fixture templates for testing, CC0/OFL assets only.
Requirements (v0.2)
- R9.4 Profiles shared across projects, characters/poses storage, rules (contrast, clearspace), templates with typed slots and aspect variants, `if_flat` hook to image-to-layers.
- R9.5 Style/template pack manifest with `asset_license` per file; a build fails on unknown licence.
Non-goals: marketplace, user-generated pack sales, style transfer by AI, "N styles" marketing counts.
Acceptance tests
- AT9.1 Change `color.brand` in the profile: only nodes linked to that token change, verified by content hashes (D03).
- AT9.2 One style applied to a still and a video from the same project yields identical palette and fonts in both exports (pixel colour sampling at 10 fixed points).
- AT9.3 Round trip a HyperFrames theme CSS: import, export, and the 18 token values equal.
- AT9.4 Fill a template slot with the maximum allowed string: linter passes and no overflow.
Risks: token system too rigid (agents bypass it with literal values); weak evidence of demand (P12 score 5). Mitigation: validate demand in tasks T5 and T6 before v0.2 profile work.

### 2.10 Candidate 10: Object and background separation (v0.2)

Requirements
- R10.1 Click or box select using SAM 2.1 (Apache-2.0, TE-01); automatic everything mode optional.
- R10.2 Matting with BiRefNet_lite (MIT) or MODNet (Apache-2.0) (TE-07, TE-09); manual brush refine of mask.
- R10.3 Background fill with LaMa (Apache-2.0, TE-10) for the region behind a moved or removed object; the filled area is stored as `invented_area_pct` and displayed as an overlay.
- R10.4 Output nodes are Level 2 with provenance (model, version, SHA-256).
- R10.5 Models downloaded on first use from a manifest; total default download under about 0.5 GB (PERFORMANCE_AND_HARDWARE.md section 8).
Non-goals: automatic semantic part separation (hair, limbs), anime part decomposition (see-through), video propagation, generative (diffusion) background reconstruction by default.
Acceptance tests
- AT10.1 On a set of 30 real AI-generated images (6 per category: product, portrait, poster, illustration, scene) at least 70 % of clicked objects produce a mask that a reviewer accepts without brush refinement (HYPOTHESIS; define reviewer rubric before measurement).
- AT10.2 Move a cut-out and recomposite: visible seam or halo in at most 20 % of images at normal zoom (HYPOTHESIS). Compare against Kokon's Layers lab on the same images if it can be run (UNVERIFIED, GPU needed).
- AT10.3 Time to select, cut, fill and move one object on T1 under 60 s median (HYPOTHESIS; PERFORMANCE_AND_HARDWARE.md section 5 gives ASSUMPTION timings).
- AT10.4 `invented_area_pct` is within 5 percentage points of an independent pixel count on 10 images.
Risks: quality of LaMa on large holes; halos (Qwen issue 18 shows halos are known, COMPETITOR_MAP.md section 6); user distrust of "magic". Mitigation: overlay, manual refine, honest labels.

### 2.11 Candidate 11: Basic text and font reconstruction (v0.2)

Requirements
- R11.1 PaddleOCR (Apache-2.0) mobile detection and recognition (TE-13) produce text boxes with confidence.
- R11.2 User confirms or edits the text; the node becomes Level 1 for the string after confirmation, with font field Level 2 until the user picks a font (UNIFIED_LAYER_ENGINE.md section 1 rules 1 and 2).
- R11.3 Font suggestion: ranked candidates from bundled OFL fonts by simple shape metrics; labelled "suggestion". **No font identification claim** (no verified open model, TE-16).
- R11.4 Text removal behind the new text: reuse candidate 10 fill for the original text area.
- R11.5 Languages: Latin script at launch; other scripts per PaddleOCR coverage, tested individually (UNVERIFIED).
Non-goals: handwriting, curved text on paths, vertical text, 3D text, perfect kerning, matching proprietary fonts.
Acceptance tests
- AT11.1 On 30 AI-generated posters with 1 to 8 words each, at least 80 % of words are read correctly, and for the rest the edit is one click away (HYPOTHESIS; AI-generated lettering often has misspellings, REAL_CUSTOMER_PROBLEMS.md P1 quote, so ground truth is what the user intends).
- AT11.2 Median time from import to a corrected headline layer under 90 s on T1 (HYPOTHESIS; baseline: retyping in Photopea).
- AT11.3 No UI text says "font identified"; states "closest match" only (review test).
Risks: AI-rendered letters are not a real font; matching is approximate; Aixio claims matched fonts but publishes no weights (TE-19, vendor claim). Mitigation: treat as Level 2; offer manual choice.

### 2.12 Candidate 12: Flat image to layers (v0.2)

Requirements
- R12.1 One flow: import a flat image, run OCR (11), auto/click separation (10), background fill, and produce a project with levels, provenance and invented-area overlay.
- R12.2 Export layered PSD and OpenRaster (ORA) with per-layer names; document the losses (UNIFIED_LAYER_ENGINE.md section 4.6 says text and effects are lossy, ASSUMPTION).
- R12.3 Reconstruction error report: recomposite the layers and compare to the original (mean absolute error, SSIM), stored in `editability.recompose_error`.
- R12.4 Runs on T0/T1 with the 0.5 GB model set; peak RAM under 4 GB (HYPOTHESIS from PERFORMANCE_AND_HARDWARE.md section 8).
- R12.5 Optional remote reconstruction through the user's key (fal Qwen-Image-Layered is $0.05 per image, BZ-22), labelled as remote; no data leaves the device otherwise.
Non-goals: parity with Qwen-Image-Layered quality offline, anime part decomposition, vector tracing, 3D reconstruction, multi-image batch in v0.2.
Acceptance tests
- AT12.1 Poster test: 1024 px poster finishes in under 5 minutes on T0 (HYPOTHESIS target stated in PERFORMANCE_AND_HARDWARE.md section 8).
- AT12.2 Recomposite error: SSIM at or above 0.95 on at least 80 % of the 30 test images (HYPOTHESIS; SSIM measures fidelity, not usefulness).
- AT12.3 Head-to-head task test (CUSTOMER_VALIDATION_PLAN.md tasks T1 to T3): median time to complete the standard edit at least 30 % lower than the participant's baseline tool, success rate not lower (HYPOTHESIS).
- AT12.4 Layered PSD opens in Photopea and GIMP with layer names and positions intact (manual test, tools named in BZ-16, BZ-19).
Risks: crowded space; quality below Kokon on GPU machines; hidden-region realism; PSD text fidelity. Mitigation: do not claim "better layers"; claim "inside the same project as video, with honest levels, usable without a GPU", and verify with users.

## 3. Smallest demonstrable advantage (SDA)

Definition (RECOMMENDATION): the smallest end-to-end scenario, runnable by a participant in under 10 minutes, in which the prototype beats the participant's own baseline on measured time or error count, **and** a free alternative cannot do the same scenario in one tool.

### 3.1 SDA for v0.1 ("one brand, two media, no collateral damage")

Scenario: a participant gives a one-line brief and a logo. The agent (through MCP) generates a project containing (a) a 1080 x 1350 still and (b) an 8 s 9:16 video built from the same nodes and the same style. The participant then makes two edits: change the brand colour in the profile and change the headline text. Both outputs update. The patch diff shows only the intended nodes changed. Export a PNG, an MP4 and an OpenFilm film. The panel shows a Level breakdown (mostly Native).

Why this is the smallest: it exercises D01, D02, D03, D09 slice, D13, shell, canvas, timeline, render, MCP, skills. It does not need a model download.

Baselines: (1) participant's usual flow (for example Canva or Photoshop for the still plus CapCut or an AI generator for the video), (2) OpenFilm alone for the video, Photopea alone for the still.

Pass thresholds (all HYPOTHESIS): at least 30 % less median time for the two edits across both media; zero unintended node changes; at least 4 of 6 participants say they would use it again for a recurring task. If the prototype is only on par with OpenFilm for video and Photopea for stills, **the v0.1 advantage is unproven** and the verdict is VALIDATE FURTHER or NO-GO per the gates.

Honest limit: this SDA does not show that users want it. It shows only that the mechanism works.

### 3.2 SDA for v0.2 ("a flat AI poster becomes an honest, editable poster and reel")

Scenario: participant supplies one of their own flat AI-generated posters. Within the prototype they: retype the headline (OCR then confirm), move the product object, replace the background, and export a PNG, a layered PSD, and a 6 s reel from the same layers. They can see which elements are AI Reconstructed and how much was invented.

Baselines: Photopea or Photoshop with manual cutting; Kokon or Scumble where hardware permits; HyperFrames reverse for the video side if the participant has access (UNVERIFIED availability).

Pass thresholds (HYPOTHESIS): at least 30 % lower median time than the participant's baseline for the full scenario; success rate (rubric in the validation plan) at least equal; SUS at least 68 (the common "average" convention; the threshold is borrowed convention, not derived here); at least 3 of 6 professionals would pay (stated, then tested via Van Westendorp).

### 3.3 What "advantage" does not mean
- Not "more layers" or "better masks" than Kokon: we have no data and Kokon uses larger models.
- Not "more styles" or "more templates".
- Not "first local layer splitter" (false).

## 4. Release plan summary

| Release | Contents (candidate numbers) | Target machines | Headline | Exit criterion |
|---|---|---|---|---|
| **v0.1 alpha** | 1, 2, 3, 4, 5, 6, 7 (minimal), 8, 9 (slice) | T0/T1, no GPU needed | "One project for a still and a video, written by your agent, edited by you, honestly labelled" | AT2.1 to AT2.4, AT5.2, SDA 3.1 pass in a 6 person test |
| **v0.2 beta** | 10, 11, 12, 7 (full), 9 (full) | T0/T1 CPU path; optional NVIDIA/Apple speedups | "Flat AI image to layers you can edit, with an honest invented-pixel report" | AT10.x to AT12.x, SDA 3.2 pass |
| **v0.3 and later** | HyperFrames/Remotion/PSD import, video matte assist (30 to 60 s clips), character kits, power pack (Qwen-Image-Layered Q4), cloud credits and cloud render, agency features | T2+ for power pack | Depends on validation gates | CUSTOMER_VALIDATION_PLAN.md gates |

Items deliberately left out of both releases and why:
- Video-to-pixel-layers (D05): weak evidence (P7 score 4), heavy, non-commercial inpainting models (TE-23).
- Local Qwen-Image-Layered: 57.7 GB repository, quantised variants only on T3+ (PL-32 in OPEN_SOURCE_AND_LICENSING.md section 5).
- SFX semantic search (D12): OpenFilm already ships it (BZ-01).
- Marketplaces and subscriptions: evidence not collected (BUSINESS_MODEL.md section 7).
- Collaboration, mobile, web: out of scope.

## 5. Cross-cutting risks

| Risk | Impact | Probability (HYPOTHESIS) | Mitigation |
|---|---|---|---|
| v0.1 judged "OpenFilm with a nicer canvas" | No adoption | Medium to high | Make cross-media SDA the demo; test with users who have both stills and video work |
| Image-to-layers quality below free GPU tools | Credibility | Medium | Publish benchmark with named hardware; offer remote reconstruction by user key |
| Agents fail the dialect | Core flow broken | Medium | Eval suite, repair loops, code island fallback, track pass rates by model |
| Licences of models/assets | Legal | Medium | Manifest, CI gate (BUSINESS_MODEL.md section 4) |
| Format drift (OpenFilm 0.3.2, HyperFrames 0.9.28, Remotion 5.0) | Exporter breakage | High | Pin versions, golden tests, loss lists |
| Scope creep into an NLE or Photoshop | Never ships | High | Non-goals in section 2; ruthless defer list |
| HeyGen extends HyperFrames to stills or layered output | Gap closes | Medium | Monitor monthly (PRODUCT_DIFFERENTIATION.md section 7); keep neutrality angle |
| Hardware too slow for T0 | Bad first impression | Medium | Degradation ladder (PERFORMANCE_AND_HARDWARE.md section 7); benchmarks before promise |

## 6. Sources

BZ-01, BZ-02, BZ-07, BZ-09, BZ-16, BZ-19, BZ-22 (this feature); CM-19, PL-27, PL-28, PL-30, PL-32, PL-37, PS-10, TE-01, TE-07, TE-09, TE-10, TE-13, TE-16, TE-19, TE-23 (earlier features); COMPETITOR_MAP.md, REAL_CUSTOMER_PROBLEMS.md, UNIFIED_LAYER_ENGINE.md, PERFORMANCE_AND_HARDWARE.md section 8, OPEN_SOURCE_AND_LICENSING.md. All retrieved 2026-11-10.
