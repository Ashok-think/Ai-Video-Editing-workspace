# EXECUTIVE SUMMARY: Editable AI Media Workspace

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs are in SOURCE_REGISTER.md.
Labels: VERIFIED (read or looked up in a primary source today), ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Editability levels used in every file: **Native** (Level 1: the app owns real text, shapes, clips), **AI Reconstructed** (Level 2: an AI guessed layers from a flat file, hidden pixels are invented), **Flattened** (Level 3: pixels or a rendered video only).
This is read-only research. Nothing was built, run or user-tested. No customer was interviewed. No name or licence has been legally cleared.

## 1. Verdict

**Verdict: VALIDATE FURTHER.** (RECOMMENDATION; consistent with PRODUCT_DIFFERENTIATION.md section 3.4, MVP_REQUIREMENTS.md section 0, CUSTOMER_VALIDATION_PLAN.md section 9.1 and BUSINESS_MODEL.md section 0.)

What that means in plain words:
- **Not GO.** No customer has been interviewed, no willingness to pay is measured, and the closest products (OpenFilm, Kokon, Scumble, HyperFrames Studio, Photopea, Affinity) are free. The idea of "split an image into layers on your own computer" is already shipped by others (COMPETITOR_MAP.md section 1).
- **Not NO-GO.** The problem class is real: users and builders keep hitting it (REAL_CUSTOMER_PROBLEMS.md), the open model parts exist (IMAGE_DECOMPOSITION_TECHNOLOGY.md), and one combination is not covered by anything inspected (section 2 below).
- **What to do (RECOMMENDATION):** run the 18 interview, 12 session, about 6 week validation study (CUSTOMER_VALIDATION_PLAN.md) with at most a thin v0.1 prototype or a disclosed Wizard-of-Oz, and decide GO, NO-GO or more validation from gates G1 to G5 (CUSTOMER_VALIDATION_PLAN.md section 9). Do not commit to v0.2, to a company, to a brand, or to paid infrastructure before then. The current standing before any data is VALIDATE FURTHER (HYPOTHESIS).

## 2. Strongest differentiator

**D01 combined with D02 (RECOMMENDATION, and a HYPOTHESIS until users confirm).** In one sentence: *a project is the unit of work, not an image or a video: an agent writes it in a strict dialect, a validator guarantees it is editable, an id-based patch changes only what was asked, and every element admits whether it is Native, AI Reconstructed or Flattened; the same project holds stills and video.* (PRODUCT_DIFFERENTIATION.md sections 0 and 3.1.)

- D01 = native-editable project generation through a dialect, a validator and an id patch API. D02 = one still-and-video layer model with per-element editability level and provenance. D03 (untouched layers stay identical), D13 (quality linter) and a slice of D09 (tokens and re-skin) complete the story.
- It ranks first (D01 72 of 100, D02 67) on a transparent, subjective weighted score and stays in the top two under every weighting tested except an extreme one (PRODUCT_DIFFERENTIATION.md section 2).
- **Honest limits (VERIFIED, critical):** D01 alone is not unique. OpenFilm (MIT, about 5,550 stars) and HyperFrames (81,828 stars, HeyGen backed, Pro $25 per month with "Reverse any video") already work in that field (BZ-06, BZ-08). The advantage exists only in the combination with stills, honest levels and format neutrality. **No differentiator scores high on defensibility;** the hard-to-copy parts are a tested corpus, a commercial-clean model manifest and working agent skills, all execution advantages a funded rival can copy (PRODUCT_DIFFERENTIATION.md section 0, points 5 and 6).
- **Not differentiators (VERIFIED):** image-to-layers (Kokon, Scumble, Aixio, Qwen-Image-Layered), MCP (Kokon, Scumble 118 tools, SynthCut 94, WeftCut, FableCut), click selection, more styles or templates, SFX search. Video to pixel layers (D05) is an empty space with weak demand evidence (problem P7 scores 4 of 12) and the lowest feasibility.

## 3. The 15 final questions and answers

**Q1. Is this a real and recurring customer problem?**
(REAL_CUSTOMER_PROBLEMS.md sections 0, 2, 3, 4; BUSINESS_MODEL.md section 7; CUSTOMER_VALIDATION_PLAN.md section 1) **VERIFIED** The problem class is real in public evidence: 14 problems were scored. Top scores: P3 moving or cutting out objects 11, P1 AI text not editable 10, P4 removed person leaves a hole 10, P9 no source project file 10, P6 backgrounds 9, P8 one scene fix needs full regeneration 9, P11 agent code is hard for creators 8. **UNVERIFIED** Recurring: no usage data exists. Reddit, Product Hunt, Trustpilot, G2, Capterra and YouTube were unreachable, the sample skews technical, hit counts are not frequencies, and projects per month with element-level edits was never measured. **RECOMMENDATION** Treat "real" as supported and "recurring" as a HYPOTHESIS until the diary study (CUSTOMER_VALIDATION_PLAN.md section 5.2 and BUSINESS_MODEL.md section 7) reports.

**Q2. Which competitors already solve parts of it?**
(COMPETITOR_MAP.md sections 1, 3, 4, 5, 6) **VERIFIED** Image to layers: Kokon (AGPL-3.0, 326 stars, local, PSD, MCP), Scumble (GPL-3.0, 174 stars, 118 MCP tools), Aixio Layer v2 (vendor benchmark UNVERIFIED), Qwen-Image-Layered (Apache-2.0, 2,178 stars, user-reported halos and 8 hour runs). Free layer editors: Photopea, GIMP, Krita, Affinity (BUSINESS_MODEL.md section 6). Video and agent editors: at least eight open-source ones (SynthCut, Kerf, WeftCut, FableCut, OpenChatCut, Velorn, Frontstage, MakeMyClip Editor), OpenFilm (MIT, about 5,550 stars) and HyperFrames (Pro $25 per month, "Reverse any video"). None separates pixel layers inside a rendered video. **ASSUMPTION** The only gap seen is README-level: one local workspace for a still, a video and agent-made code as one project. **RECOMMENDATION** Do not pitch "first local AI layer splitter".

**Q3. Can we separate images into editable text, characters, objects and backgrounds?**
(IMAGE_DECOMPOSITION_TECHNOLOGY.md sections 0, 3, 4, 5, 7; REAL_CUSTOMER_PROBLEMS.md P1, P5, P6) **Partly, never perfectly.** ASSUMPTION ratings (no model was run): foreground and instance separation A-, alpha cut-outs B, small-hole background fill B (large holes C), OCR to text string A- on clean text and B on stylised, text as an editable layer B, text style C+, **font identification C (no verified open font-ID model)**, one-shot decomposition with Qwen-Image-Layered C, PSD export A-. Characters are handled as objects (instance segmentation plus matting); separately animatable rigged characters are not delivered by this pipeline (see Q5). Everything behind an object is invented. The open parts are permissive (SAM 2.1, BiRefNet, LaMa, PaddleOCR). **RECOMMENDATION** v0.2 feature and table stakes, not a moat.

**Q4. Can we do the same for flattened videos while preserving temporal consistency?**
(VIDEO_DECOMPOSITION_TECHNOLOGY.md sections 0, 4, 5, 6, 7, 8) **Only narrowly.** ASSUMPTION ratings: single-object segmentation and tracking B+ (SAM 2.1, Cutie, XMem), temporal alpha matte B-, background plate B+ for a static camera and C for a moving camera, fitted keyframes B for translate, scale, rotate, opacity, **temporal consistency of invented content C**, whole-film decomposition and recovery of the original project **D**. The best open video inpainter, ProPainter, is **non-commercial (S-Lab License 1.0)** and memory hungry (VERIFIED, TE-23). Consistency measures: a source time map per element, tracks at source frame rate with recorded fit error, chunks with overlap, fixed seeds (section 6, RECOMMENDATION). Scope for any first build: short shots, static or gentle camera, 1 to 5 salient objects, user clicks. Demand evidence is weak (P7 scores 4 of 12, REAL_CUSTOMER_PROBLEMS.md). Release: **later**, not v0.1 or v0.2 (MVP_REQUIREMENTS.md section 4).

**Q5. What can be edited natively, reconstructed approximately or not recovered?**
(UNIFIED_LAYER_ENGINE.md section 1; IMAGE_DECOMPOSITION_TECHNOLOGY.md section 4; VIDEO_DECOMPOSITION_TECHNOLOGY.md section 4) **Native** (Level 1): anything authored in the app or in an imported project that follows the dialect: real text, shapes, clips, the author's own timing and animation, lossless round trip. **AI Reconstructed** (Level 2): objects, cut-outs, background plates, OCR text and fitted keyframes inferred from flat media; hidden pixels are invented and must be disclosed with model, confidence and invented-area overlay. **Not recovered or Flattened** (Level 3): exact original layered file (D, do not claim it), font identity (C), whole-film video decomposition (D), anything the pipeline cannot separate, baked effects, free-form code (a closed code island). Level never improves silently, and a project's level is a distribution, not one badge (UNIFIED_LAYER_ENGINE.md section 1 rules 1 to 4).

**Q6. What computer vision and generative technologies should we use?**
(IMAGE_DECOMPOSITION_TECHNOLOGY.md section 3; VIDEO_DECOMPOSITION_TECHNOLOGY.md section 3; PERFORMANCE_AND_HARDWARE.md section 2; OPEN_SOURCE_AND_LICENSING.md; DESKTOP_ARCHITECTURE.md section 5) **RECOMMENDATION** Segmentation SAM 2.1 (Apache-2.0); matting BiRefNet_lite; inpainting LaMa; OCR PaddleOCR PP-OCRv5 (Apache-2.0); video tracking Cutie or XMem (MIT); audio separation Demucs (MIT); depth as an optional helper. Run small models through ONNX Runtime, heavy generative models (Qwen-Image-Layered, 57.7 GB in the reference repo) only as an opt-in power pack in a separate sidecar or a remote API. Avoid or isolate non-commercial or gated models: ProPainter, RMBG-2.0, SAM 3, FLUX dev, Qwen-Image 2.1 under qwen-research. **UNVERIFIED** All licence readings are engineering reading, not legal advice, and no model was run.

**Q7. Can we make the application genuinely local-first?**
(DESKTOP_ARCHITECTURE.md sections 0, 5, 6, 7; PERFORMANCE_AND_HARDWARE.md sections 0, 7, 8; MCP_AGENT_INTEGRATION.md sections 4, 8) **Yes for the core, with stated exceptions.** RECOMMENDATION: Electron (45.2.3, MIT, VERIFIED) with a UI-agnostic core in a Node utility process, LGPL-only FFmpeg for local render, ONNX Runtime for small models, projects and assets on disk, and a localhost MCP server with a bearer token. Target T0 and T1 laptops (8 to 16 GB RAM, no discrete GPU) with a 0.4 to 0.6 GB model set; GPU is an accelerator, never a requirement. Exceptions: the large generative model is an opt-in power pack or remote API, Kokon's local generative edit needs NVIDIA 12 GB VRAM (PL-29), model downloads need network once, and remote agents need an outbound-only relay. Every timing is an ASSUMPTION or HYPOTHESIS because no model was run. Tauri 2 is not ruled out (one-week spike).

**Q8. Can a supported AI agent generate a project that is editable from the beginning?**
(STRUCTURED_EDITABLE_GENERATION.md sections 0, 1, 5, 6; MCP_AGENT_INTEGRATION.md sections 0, 6, 7; MVP_REQUIREMENTS.md sections 2.7, 2.8) **Yes, if the output is constrained (Case A).** VERIFIED: OpenFilm `film.html` and HyperFrames already put structure in the file, and OpenFilm treats misspelled attributes as errors. RECOMMENDATION: agents emit a validated dialect, not free code, via skill files and about 25 id-addressed MCP tools plus `project.apply_patch` with revision checks; MP4 and PNG are derived from the project. ASSUMPTION: a common scene graph can hold the declarative skeleton of six formats but not arbitrary code; an agent that writes free-form canvas or React code falls to Flattened or a closed code island. **VERIFIED** OpenFilm has no MCP server; MCP client uptake of spec 2026-07-28 is UNVERIFIED. Nothing was tested with a real agent (MCP_AGENT_INTEGRATION.md section 9 is the test plan).

**Q9. Can one editing engine support both images and videos?**
(UNIFIED_LAYER_ENGINE.md sections 0, 2, 3, 4.6, 6, 7; STRUCTURED_EDITABLE_GENERATION.md section 3) **Yes by design (RECOMMENDATION).** An image is a project of duration 0 with no animation. One scene graph carries each node's level, provenance and confidence, with a pure-function level computer and seven validator rules. Round trips are lossless only inside a declared subset, and the lowest common denominator risk is stated. Nothing here was implemented or tested.

**Q10. What is our strongest genuine differentiator?**
(PRODUCT_DIFFERENTIATION.md sections 0, 2, 3, 5, 6; CUSTOMER_VALIDATION_PLAN.md section 9.3) **D01 combined with D02 (RECOMMENDATION, and a HYPOTHESIS until users confirm).** In one sentence: *a project is the unit of work, not an image or a video: an agent writes it in a strict dialect, a validator guarantees it is editable, an id-based patch changes only what was asked, and every element admits whether it is Native, AI Reconstructed or Flattened; the same project holds stills and video.* It ranks first (D01 72 of 100, D02 67) on a subjective weighted score. **Honest limits (VERIFIED):** D01 alone is not unique (OpenFilm, HyperFrames); no differentiator scores high on defensibility; the hard-to-copy parts are execution advantages a funded rival can copy. Not differentiators: image-to-layers, MCP, click selection, styles and templates, SFX search. See section 2 above.

**Q11. Why would customers choose us over free alternatives?**
(BUSINESS_MODEL.md section 6; PRODUCT_DIFFERENTIATION.md sections 3.3, 4; MVP_REQUIREMENTS.md section 3) **HYPOTHESIS, not demonstrated.** Reasons that may hold: one project model across stills and video, honest per-element levels with provenance, a commercial-clean model pack (Kokon's default model is a licence problem, not a quality problem), an agent loop with a validator, no account or credits, and open formats. Reasons they will not: for stills only, Kokon and Photopea are free and sufficient; if users only make code-based videos, OpenFilm already does it; HyperFrames Pro is a strong, well-backed competitor; v0.1 alone does not beat OpenFilm or HyperFrames. **RECOMMENDATION** Prove it with the smallest demonstrable advantage: one brand change and one headline change update both a still and a video, only the intended nodes change (MVP_REQUIREMENTS.md section 3.1). Gate G2 and G3 decide it (CUSTOMER_VALIDATION_PLAN.md section 9).

**Q12. What makes them return?**
(BUSINESS_MODEL.md section 7; CUSTOMER_VALIDATION_PLAN.md section 5.2; CREATIVE_STYLES_AND_TEMPLATES.md; PRODUCT_DIFFERENTIATION.md section 3.2) **UNVERIFIED.** No usage data exists. **HYPOTHESIS** Return drivers: reusable brand and style profiles across projects (T5, T6 tasks), repeat variant production (aspect ratios, languages, re-skins), and an agent workflow that keeps working on the same project. Styles and templates are test material for the token system, not a moat (volume is not scarce: OpenFilm ships 158 library items, HyperFrames 210 blocks and 239 components). Measured by a diary study of 6 for 2 weeks; if median projects with element-level edits is below 4 per month, a subscription is the wrong model (BUSINESS_MODEL.md section 7). Gate G5 covers recurring use.

**Q13. What makes them pay?**
(BUSINESS_MODEL.md sections 0, 1, 3, 6, 9; CUSTOMER_VALIDATION_PLAN.md section 5.1) **VERIFIED** The editor itself cannot be the paid thing; comparable tools are free, and the market charges for metered cloud work and seats (individual price points cluster at $8 to $25 per month). **HYPOTHESIS** Most plausible payers: professionals and agencies handling AI-generated client assets on deadlines (time saved, provenance record, licence-clean toolchain), and teams producing many variants. Hobbyists, students and "remove a background" users will likely not pay (Pixelcut $8 to $10 per month). **RECOMMENDATION** Free local Case A tier; first paid offer a perpetual licence with 12 months of updates and a commercial-clean model pack (HYPOTHESIS price $79 to $149, no benchmark verified), then optional cloud credits with a bring-your-own-key default, then premium packs and an agency licence to be tested. Charge only after at least 5 professionals say they would pay (Van Westendorp pricing in the interviews). No market size is claimed. Adobe and Canva prices are UNVERIFIED (HTTP 403).

**Q14. Which name is best after trademark and domain screening?**
(BRAND_NAME_SCREENING.md sections 0, 2, 4, 5, 7, 8) **No name is cleared.** VERIFIED lookups: of the 10 shortlisted names, FrameWeave, SceneSmith, SceneForge and Motion Canvas have serious conflicts (live US marks, an existing 650 star project, App Store apps, the 19,752 star MIT library motion-canvas/motion-canvas) and should be dropped; Layerloom and EditLoom carry "Loom" family risk. Twenty original names were screened. **RECOMMENDATION** Best by screening: **StratReel**, then **LayerStage** and **Layerwick** (backups FrameWick, Pentimo). **UNVERIFIED** Indian, EU, UK and WIPO registers could not be searched, so a professional trademark search (India Classes 9, 41, 42, plus US, EU, UK) is required before adoption. Do not commit to a brand before validation.

**Q15. What should we build first?**
(MVP_REQUIREMENTS.md sections 0, 1, 3, 4; PERFORMANCE_AND_HARDWARE.md section 8; DESKTOP_ARCHITECTURE.md section 7.2; CUSTOMER_VALIDATION_PLAN.md section 0) **RECOMMENDATION** Before building: a thin v0.1 prototype or disclosed Wizard-of-Oz for the validation study only. If validation passes, **v0.1** is the Case A product: desktop shell, scene graph with validator and OpenFilm-subset import, image canvas, video timeline, local render, asset library, minimal MCP, agent skills, and a slice of styles (tokens and re-skin). **v0.2:** object and background separation, text reconstruction, the integrated flat image to layers flow with provenance, full MCP, full creative profiles, licence manifest report. **v0.3 and later:** HyperFrames and Remotion import and export, video matte assist, character kits, power pack. Video decomposition is not in v0.1 or v0.2 (Q4).

**Final: GO / NO-GO / VALIDATE FURTHER.**
**VALIDATE FURTHER.** (RECOMMENDATION; see section 1 and CUSTOMER_VALIDATION_PLAN.md section 9.1.) Not GO: no customer interviewed, no willingness to pay measured, closest products are free. Not NO-GO: the problem class is real in public evidence and one combination is uncovered by anything inspected.

## 4. Biggest risks and what would change the verdict

1. **Free alternatives are good enough** (VERIFIED prices): if more than half of interviewees say so and name no unmet need, the verdict becomes NO-GO (gate G2).
2. **No demand for a combined still-and-video project** (HYPOTHESIS, never tested): if the hands-on prototype wins fewer than 30 % of tasks, NO-GO (gate G3).
3. **Fast followers** (VERIFIED): Kokon reached 326 stars within five weeks of creation; HyperFrames Pro already sells "Reverse any video"; OpenFilm or HyperFrames could extend to stills.
4. **Licence and model risk**: gated or non-commercial models, changing terms (Qwen 2.1 turned research-only, BZ-20).
5. **Honesty risk**: promising perfect reconstruction. Decomposed layers are AI Reconstructed with invented areas, and some operations (font identification, whole-film decomposition, exact recovery) must not be promised.
6. **Evidence is thin and technical-skewed**; star counts and prices are time-bound snapshots (stars moved by tens during the day, for example OpenFilm 5,549 to 5,581 on 2026-11-10, so each file quotes the value it fetched).

Things that would move the verdict to **GO** (CUSTOMER_VALIDATION_PLAN.md section 9.1): G1 and G3 are GO, G2 is not NO-GO, and at least one of G4 or G5 is GO.

## 5. Index of the 18 files

| # | File | One line |
|---|---|---|
| 1 | EXECUTIVE_SUMMARY.md | This file: verdict, strongest differentiator, the 15 final questions answered, index. |
| 2 | COMPETITOR_MAP.md | Who ships what (image layers, video editors, agents), identity resolution of names, and the README-level gap. |
| 3 | REAL_CUSTOMER_PROBLEMS.md | 14 scored problems (P1 to P14) from public evidence, with the evidence limits stated. |
| 4 | PRODUCT_DIFFERENTIATION.md | 13 candidate differentiators, weighted ranking, and the critical case for D01 + D02. |
| 5 | IMAGE_DECOMPOSITION_TECHNOLOGY.md | Pipeline, component licences, and 20 per-operation feasibility ratings for flat images. |
| 6 | VIDEO_DECOMPOSITION_TECHNOLOGY.md | Pipeline, licences (ProPainter blocked), and 19 ratings; how objects become timeline elements. |
| 7 | STRUCTURED_EDITABLE_GENERATION.md | Why agents should emit a validated dialect (Case A) instead of flat output or free code. |
| 8 | UNIFIED_LAYER_ENGINE.md | One scene graph for stills and video, with Native, AI Reconstructed and Flattened levels. |
| 9 | DESKTOP_ARCHITECTURE.md | Electron-first design, FFmpeg, ONNX Runtime, sidecars, MCP placement, and the Tauri spike. |
| 10 | MCP_AGENT_INTEGRATION.md | About 25 tool MCP surface, transports, spec 2026-07-28, patch API, remote relay, security. |
| 11 | OPEN_SOURCE_AND_LICENSING.md | Licence landscape, fork versus reuse versus dependency verdicts, and gated model list. |
| 12 | PERFORMANCE_AND_HARDWARE.md | Hardware tiers T0 to T4, model sizes, timing assumptions, and the laptop MVP envelope. |
| 13 | CREATIVE_STYLES_AND_TEMPLATES.md | Style, template, skill and creative profile definitions; coverage matrix; why volume is not a moat. |
| 14 | MVP_REQUIREMENTS.md | 12 ordered candidates, requirements and acceptance tests, the smallest demonstrable advantage, v0.1 and v0.2 split. |
| 15 | BUSINESS_MODEL.md | Verified price benchmarks, revenue streams, why people would not pay, and recommendations. |
| 16 | CUSTOMER_VALIDATION_PLAN.md | 18 interviews, 12 task sessions, gates G1 to G5 mapped to GO, NO-GO and VALIDATE FURTHER. |
| 17 | BRAND_NAME_SCREENING.md | 10 shortlisted and 20 new names screened across registries and handles; top three; no clearance. |
| 18 | SOURCE_REGISTER.md | Every source ID with URL, label and retrieval date (2026-11-10), including the name-check and register attempts. |

## 6. Reading order for a decision maker (RECOMMENDATION)

1. This file, then PRODUCT_DIFFERENTIATION.md section 0 and COMPETITOR_MAP.md section 1 (what is already taken).
2. MVP_REQUIREMENTS.md section 0 and CUSTOMER_VALIDATION_PLAN.md section 9 (what to build and how to decide).
3. BUSINESS_MODEL.md section 0 and OPEN_SOURCE_AND_LICENSING.md section 0 (money and legal constraints).
4. BRAND_NAME_SCREENING.md only when a professional trademark search has been commissioned.
