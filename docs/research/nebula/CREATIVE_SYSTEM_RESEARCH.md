# Creative Styles, Templates, Skills, Recipes and the Personal Asset and Sound System (Parts 7 and 8)

Project Nebula. Retrieved 2026-11-09 (report target 2026-11-10). Source ids FM-, MC-, CR-, OF- are in `SOURCE_REGISTER.md`.

Labels: **VERIFIED** (read in a primary source), **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED**.

**Evidence limit, stated up front.** I could read what two open ecosystems actually ship (HyperFrames' catalog index and OpenFilm's library) and the browser/standards documentation. I did **not** find primary research (user studies, platform analytics) that proves which styles or templates drive results for each genre. Genre craft rules below are therefore **ASSUMPTION or HYPOTHESIS drawn from professional practice, not from a cited study**, and are written to be *testable* (each is expressed as a machine-checkable rule or a measurable acceptance test). Nobody should treat the style names as validated demand.

## PART 7. Styles, templates and skills

### 7.0 What exists already (VERIFIED)

| Ecosystem | What is shipped | Source |
|---|---|---|
| **HyperFrames catalog** | A catalog documented as 449 pages, of which 93 are "Scenes & demos"; blocks for transitions, captions, overlays, charts, maps, effects; 3D motion (e.g. "Glass Shard Title", "Cuboid Carousel", "Orbit Card"), app showcases, "Typed Prompt", "Code Terminal Run", "YouTube Lower Third"; install with `npx hyperframes add <name>`; `frame.md` "a DESIGN.md superset an agent can compose video from"; a design gallery with named looks (e.g. "Cobalt Grid", "Coral") | FM-08, FM-22, FM-23 |
| **OpenFilm library** (CC0 by OpenFilm; sounds generated with ElevenLabs on a paid plan; Microsoft Fluent Emoji MIT) | 71 effects, 64 motions, 21 sounds (boom, whoosh, riser, typing, ...), 57 stickers, 14 templates (e.g. beat-cut, brand-intro, cinema-open, flash-sale, how-to, news-flash, product-promo, travel-vlog), 78 text templates (callouts, chapters, info-compare, lower blocks, end credits ...), 61 transitions, 3 filters | OF-27 and repo listing (VERIFIED by directory listing of the source tarball) |
| **Remotion Editor Starter** | Static layer properties by default; **no keyframes and no transitions included** ("features not included") | FM-12 |

**Challenge.** Everything above is already free (MIT, Apache-2.0, CC0). Presets are therefore **not** a moat. Value must come from *composition* (profile + style + template + recipe), *validation* and *reproduction*, as the brief states.

### 7.1 Definitions (precise and non-overlapping)

| Concept | Definition | Contains | Owned by | Answers the question | Changes |
|---|---|---|---|---|---|
| **Visual style** | A set of design decisions applied to *any* content: tokens (palette, type scale, fonts, spacing, corner radii), **motion language** (easing curves, duration scale, entrance/exit vocabulary, transition set), image treatment (grade, grain), audio palette hints, and **rules** (what is forbidden) | Machine-readable JSON + reference frames | Nebula (curated) or user (forked) | "What does it look and feel like?" | Rarely; versioned |
| **Production template** | A parameterised *structure*: scenes, order, durations (min/target/max), slots (text, image, video, audio, data), layout per aspect ratio, default animation bindings, fit rules (what happens when text is long) | Project skeleton in the Nebula model (T2/T3) + slot schema | Nebula or user | "What is the shape of this kind of video?" | Per genre; versioned |
| **Agent skill** | Instructions that teach an *agent* how to use tools well: workflow, decision heuristics, pitfalls, examples, when to call which tool. Prose + small scripts; `SKILL.md` standard supported by Codex, Claude Code, Gemini/Antigravity, Cursor, Copilot (MC-14, MC-18, MC-27, MC-33, MC-36) | `SKILL.md`, references | Nebula | "How should the agent work?" | Often; no effect on a project's data |
| **Production recipe** | An ordered, parameterised, **replayable** plan: inputs (script, brand profile ID, assets), template ID, style ID, tool-call plan or op script, quality gates, export presets. Captured from a successful project (`save_recipe`) or authored | `recipe.json` | User/team | "How did we make that, and can we make it again with new inputs?" | Per user; versioned |
| **Creative profile** | Persistent preferences and constraints of a person or brand: brand tokens, fonts (licensed), logo assets, tone, default style, sound palette and mix rules, caption conventions, platform presets, banned words/effects, approval rules | Profile document + linked asset collections | User/team | "Who is this for, and what must always hold?" | Slowly; audited |

### 7.2 How they compose (resolution order, RECOMMENDATION)

```
 Creative profile  (hard constraints + defaults)           [highest authority for brand rules]
        |
        v
 Visual style      (tokens + motion language; profile may override tokens, e.g. brand colours)
        |
        v
 Production template (structure + slots; takes tokens from style via variables)
        |
        v
 Recipe            (the plan that picks template/style/profile and fills slots; replayable)
        ^
        |  taught by
 Agent skill       (how the agent chooses and runs the recipe; never holds data)
```

Rules:
1. **Constraints flow down, defaults flow up.** The profile's *must* rules (logo safe area, banned fonts, loudness target) are enforced by `run_quality_checks` regardless of style.
2. **Style never contains content; template never contains brand data.** Template colours reference style tokens (`var(--nebula-accent)`); style tokens may be overridden by profile brand tokens. This is what allows "same template, five brands".
3. **A recipe records references and parameters, not copies.** Replaying with a newer style version offers a diff.
4. **Skills are the only artefact that is agent-specific.** Data (styles, templates, recipes, profile) is client-agnostic and reached through MCP tools and resources.
5. **Explain provenance:** each element stores `from: {template, slot}` and `styledBy: {style, token}` so the editor can answer "why is this red?".
6. **Template is not a fully editable project:** applying a template creates a project at the tier of its parts (T2/T3, see VIDEO_FORMAT_COMPATIBILITY.md); a template built from opaque scripts is T1 and must say so.

### 7.3 Making presets genuinely useful (and not decorative)

| Practice | Why | How to test |
|---|---|---|
| **Every style ships rules, not just a look**: min text size per aspect ratio, max words per line, contrast floor, allowed easing set, max simultaneous motions, banned effects | Turns style into a validator the agent cannot ignore | Automated checks run on 50 sample scripts; pass rate must be high without human fix |
| **Every template ships fit rules and three tested content lengths** (short, typical, overflowing) | Templates fail when content differs from the demo (HN launch commenters on iteration cost and templates, CU-05, CU-07; read earlier, quotes not reproduced here) | Golden-frame render tests on all three |
| **Slots are typed with constraints** (max chars, aspect, duration range, language direction) | Lets an agent fill without guessing | Schema validation on `apply_template` |
| **Recipe capture is automatic**: after an export, offer "save how this was made" with parameters pulled from the op log | The repeatable pillar needs zero extra work from the user | Time to produce video N+1 vs video 1 (HYPOTHESIS to validate: at least 50 percent faster) |
| **Style transfer is a diff, not a replace**: `restyle_project` reports which elements changed tokens | Prevents revision cascades (a top customer problem, see CUSTOMER_PROBLEM_RESEARCH.md) | Round-trip tests |
| **Licensing metadata on every preset asset** (fonts, music, sounds, stickers) | OpenFilm's own library mixes CC0, MIT and an AI-generated-sound notice (OF-27) | Licence audit pipeline |
| **Curate by genre outcome, not count** | The brief asks for 20+ styles and 20+ templates: ship them as *packs per genre* with owners | Usage telemetry: prune presets unused after 90 days |
| **Skills are tested with agents**: an eval set of briefs per skill, run weekly against Claude Code, Codex, Cursor | A skill that does not change agent behaviour is decoration | Pass rate on contract and quality checks |

### 7.4 Genre research (ASSUMPTION unless marked)

Each row: the working craft rules the style/template/skill should encode, what to measure, and what is already available as open material.

| Genre | What makes it work (craft rules to encode) | Machine-checkable rules | Open material to learn from | Template/skill implications |
|---|---|---|---|---|
| **Kinetic typography** | Words timed to speech or beat; one idea per beat; consistent motion verb set; hierarchy by scale not colour | Word onset within +/-100 ms of transcript timing; max 7 words on screen; contrast floor; no more than 2 simultaneous moving text blocks | OpenFilm word sidecar `.vtt` and caption presets (VERIFIED, audit section 7); HyperFrames caption blocks (FM-22) | Needs transcript/word-timing input; template with per-word tracks (T3 text elements) |
| **Cinematic typography** | Slow tracking, depth, restrained palette, long holds, letterbox, grain | Min hold time, max 2 fonts, letterbox safe area | OpenFilm `cinema-open` template; HyperFrames 3D title blocks (FM-22) | Style with film-grade tokens; often WebGL/3D, so likely T1 unless native |
| **Editorial motion** | Grid-driven layouts, strong type pairing, mask reveals, restrained transitions | Grid snap, type-scale compliance | HyperFrames "frame.md"/design catalog (FM-08) | Style with grid tokens; template with column slots |
| **Product advertisements** | Hook in first 3 s, benefit per scene, product on screen, CTA with end card, brand colours, loudness suitable for ads | Hook text by 1.5 s; CTA present in last 3 s; logo safe area; platform max duration | OpenFilm `product-promo`, `flash-sale` templates | Recipe-heavy: vary by product and platform; brand profile dominant |
| **Educational explainers** | Chunked steps, diagrams building up, captions on, pacing under 160 wpm, recap | Caption coverage 100 percent; text-on-screen duration >= reading time (about 3 words/s, a rule of thumb, ASSUMPTION) | OpenFilm `how-to`, `callout-step`, `info-*` text templates; HyperFrames chart blocks | Template with step slots and diagram elements; skill covers script-to-scene splitting |
| **Podcast videos** | Waveform or captions, speaker labels, clip highlights, chapter markers, consistent intro/outro | Audio levels (LUFS target), caption sync, speaker label present | HyperFrames audio/caption blocks (FM-22) | Audio-first template; needs word timings; loudness checks matter most |
| **Social media reels** | 9:16, captions burned in, hook, fast cuts, safe zones for platform UI | Safe area per platform, caption size, duration limits, first-frame text | OpenFilm `beat-cut`, `weekend-vlog`, `follow` text template | Platform presets (export presets with limits; platform limits must be re-verified before launch, **UNVERIFIED here**) |
| **Documentary** | Lower thirds, archival footage handling, interview sync, ambient sound beds, chapter titles | Lower-third safe area, J/L cuts, loudness | OpenFilm `chapter-*`, `lower-block` text templates, `news-flash` | Footage-heavy: mostly T0/T2 media clips, little generated motion |
| **UI demonstrations** | Cursor choreography, zoom-to-region, step callouts, typed prompts, terminal runs | Zoom target within safe area, text legibility at 1080p, steps synced to narration | HyperFrames "Typed Prompt", "Code Terminal Run", "3D UI Reveal", "ChatGPT Exchange" blocks (FM-22) | Strong fit with agent-made video (dev marketing hypothesis, CUSTOMER_PROBLEM_RESEARCH.md) |
| **3D motion graphics** | Camera moves, lighting, depth of field, material consistency | Frame time budget in the renderer, determinism | HyperFrames 3D catalog (7 blocks listed in the 3D motion group, FM-22) | Runtime-heavy: T1 unless parameter surfaces declared; most expensive to render |
| **Luxury branding** | Minimal elements, slow easing, generous negative space, serif/high-contrast type, restrained sound | Max elements per frame, easing floor, no bright saturated stickers | OpenFilm `brand-intro` | Style with strict "less" rules; profile enforces the brand guide |
| **Music visualizers** | Beat/onset-locked motion, frequency bands, loops cleanly | Onset alignment error, FPS, loopability | OpenFilm beat-cut (beat marks, audit section 7) | Needs audio analysis (onsets, bands) as an asset-derived feature, reused by Part 8 indexer |

### 7.5 Proposed packs (to satisfy "20+ styles, 20+ templates") (RECOMMENDATION; names are placeholders, not validated demand)

**Styles (24):** Kinetic Pop, Kinetic Mono, Cinema Slow, Cinema Noir, Editorial Grid, Editorial Serif, Product Clean, Product Bold, Explainer Friendly, Explainer Technical, Podcast Wave, Podcast Quote, Reel Punch, Reel Soft, Documentary Plain, Documentary Archive, UI Demo Light, UI Demo Dark, 3D Glass, 3D Matte, Luxury Ivory, Luxury Black, Visualizer Bars, Visualizer Particles.

**Templates (24):** Kinetic Lyric, Kinetic Announcement, Cinematic Title Sequence, Cinematic Trailer, Editorial Feature, Editorial Quote, Product Launch 30 s, Product Feature Tour, Flash Sale, Explainer 60 s, How-To Steps, Release Notes Video, Podcast Clip, Podcast Episode Promo, Reel Hook-Cut, Reel Testimonial, Documentary Chapter, Interview With Lower Thirds, UI Walkthrough, Terminal Demo, 3D Logo Reveal, Luxury Brand Film, Music Visualizer Loop, Event Recap.

**Skills (8):** `nebula-director` (overall workflow and when to ask), `nebula-contract` (writing contract-compliant projects), `nebula-brand` (using and updating the creative profile), `nebula-sound` (SFX/music placement), `nebula-captions`, `nebula-quality-fix` (act on check results), `nebula-recipes`, `nebula-import-existing` (bringing Remotion/HyperFrames/OpenFilm work in).

**Team and cost realism (HYPOTHESIS):** 24 styles x rules x tests plus 24 templates x three content lengths x aspect ratios is a large content-engineering effort; ship 6 styles and 8 templates first, chosen by the dev-marketing segment hypothesis, then expand by usage.

## PART 8. Personal asset and sound design system

### 8.1 How creators can connect their own assets

| Mechanism | What it is | Browser/OS support (VERIFIED where cited) | Pros | Cons | Recommendation |
|---|---|---|---|---|---|
| **Upload (drag and drop, multi-file, resumable)** | Standard HTTPS upload to object storage via signed URLs | Universal | Works everywhere, simplest security model | Large libraries are slow to upload; duplicates | **Primary path** |
| **File System Access API: directory picker** (`showDirectoryPicker`) | Browser reads a user-chosen folder, keeps handles | MDN: **Limited availability, not Baseline, secure context only, experimental** (CR-02). caniuse (CR-04, retrieved from the caniuse data file): Chrome 160, Edge 156, Opera 139 **yes**; **Firefox 162 no, Safari TP no, iOS Safari 27.2 no, Chrome for Android 157 no** | Can index a local folder in place without uploading; incremental rescans | Chromium desktop only; permission re-prompts each session (handle persistence behaviour not read: **UNVERIFIED**); cannot work for headless agents | **Optional power feature on Chromium; never the only path** |
| **`<input type=file webkitdirectory>` / drag-drop folders** | Older directory selection | Support not re-verified here (**UNVERIFIED**) | Wider than FSA | One-shot, no live handle | Fallback |
| **Origin private file system (OPFS)** | Sandboxed browser-private storage | MDN: **Baseline, widely available** (CR-03) | Fast local cache for proxies, waveforms, thumbnails | Not user-visible; quota limits (**UNVERIFIED**) | Use as cache, not as library |
| **Local font access** (`queryLocalFonts`) | Enumerate installed fonts | MDN: **Limited availability** (CR-05) | Convenient | Not universally supported; licensing of installed fonts is the user's responsibility | Optional |
| **Desktop companion app** (watch folders, background indexing, upload deltas) | Small Tauri or Electron app, authenticates with the same OAuth, watches chosen folders | Not browser dependent | Handles huge libraries, any browser, can index locally and upload only metadata/embeddings, can serve the local agent | A second product to ship, sign, notarise and update; OpenFilm already needs an installer with GPL FFmpeg (OF-26) | **Phase 2**: build after upload+web proves the demand |
| **Cloud storage connectors** (Drive, Dropbox, S3) | OAuth to the storage provider | Provider-specific (**not researched here**, UNVERIFIED) | Matches where creators keep files | Each connector is a security surface | Later |
| **Agent-side upload via MCP** | `upload_asset` returns a signed URL; the agent `curl`s a local file | Works for Claude Code, Codex etc. that have a shell (ASSUMPTION; not tested) | Lets local agents push files | Agents without shell cannot; large-file reliability | Include, test |

**Key constraint (VERIFIED by design of MCP):** a remote MCP server cannot read the user's disk. Everything the agent can "discover" must already be in, or be pushed to, the cloud library, or be exposed by a local companion.

### 8.2 Asset indexing system (design)

```
 ingest (upload / companion / agent upload)
   -> quarantine bucket
   -> scan: type sniffing by content, size/duration limits, malware scan, container sanity
   -> probe (ffprobe-style): format, codecs, duration, fps, resolution, channels, sample rate, bit depth
   -> content hash (SHA-256)           -> exact duplicate detection
   -> derived media: proxy video, thumbnails/contact sheet, audio peaks JSON (waveform) at 2-3 zoom levels
   -> audio analysis: integrated LUFS, true peak, silence map, onset/transient list, tempo estimate,
                       spectral summary (centroid, band energy), duration class (hit / short / bed / loop)
   -> perceptual fingerprint (audio fingerprint; image/video pHash)   -> near-duplicate detection
   -> embeddings: audio-text (for "soft whoosh"), image-text (for "red sneaker on white"), text (filename/tags/transcript)
   -> metadata + tags (user, rules, model-suggested) + licence record + provenance
   -> search index (full-text + vector + structured filters), per-library ACL
```

| Capability asked in the brief | Design | Notes / label |
|---|---|---|
| Searchable metadata | Postgres rows + JSONB; full-text index on name, tags, description, transcript | ASSUMPTION: Postgres is enough to start |
| Asset categorisation | Type (sfx, music, voice, image, video, overlay, font, logo, lottie, 3D), plus user-defined categories; auto-suggest by duration class and features | |
| Audio waveform generation | Peaks JSON computed server-side (and cached client-side in OPFS); multiple zoom levels | OpenFilm shows waveforms in its timeline (VERIFIED, audit section 7) |
| Duration and format detection | ffprobe-style probe in an isolated worker | FFmpeg is GPL when built with GPL parts; OpenFilm's installer bundles GPL-3.0 builds (VERIFIED, OF-26); see licensing in TECHNICAL_ARCHITECTURE.md |
| Tags | User tags, controlled vocabulary for SFX intent (whoosh, impact, riser, click, pop, ambience, transition, UI), model-suggested tags flagged as suggested | |
| Collections | Ordered/unordered sets, shareable within a workspace; a **sound palette** is a collection with roles (e.g. "title hit", "transition", "UI click") referenced from the creative profile | |
| Semantic search | **Hybrid**: BM25 + vector; filters first (duration, licence, loudness), vectors second; separate embedding models per modality. Model choice and licence **UNVERIFIED** (not researched here) | HYPOTHESIS that semantic audio search is good enough for SFX intent; must be evaluated on a labelled set |
| Duplicate detection | Exact (SHA-256), near-duplicate (fingerprint), "same asset different encode" grouping; show duplicates in the UI, never auto-delete | |
| Personal libraries | Per-user and per-workspace libraries; library-level ACL, sharing within workspace only; **no cross-tenant sharing** | |

### 8.3 How an AI agent discovers and places the right sound effect at a specific moment

**Inputs the agent has:** timeline moment = a timestamp, a marker, or (best) an element event `{elementId, event: enter | exit | hit | cut}`. The server knows the motion type, velocity, duration and scene mood because it holds the canonical model (not only rendered pixels).

```
 1. agent -> suggest_sound_effects(project, moment, intent?, max=5)
 2. server derives query:
      intent tags from motion semantics (fast slide-in -> "whoosh"; text slam -> "impact"; UI toggle -> "click";
        scene transition -> "swish/riser")
      duration window (<= time until next sound / event)
      loudness class (relative to dialog/music already on the timeline)
      user's sound palette first, then licensed catalogue (profile policy: "own assets only" possible)
      licence filter (commercial use required?)
 3. rank: hybrid text/vector score + palette bonus + recent-use diversity penalty - clipping risk
 4. return candidates: assetId, preview URL (short-lived signed), duration, transientOffsetMs, LUFS, licence,
      why-ranked, "alignmentHint": start = eventTime - transientOffset
 5. agent -> add_sound_effect(assetId, moment, offset, gain, fadeIn/Out, ifRevision)
 6. server places clip on an SFX track, applies ducking rule from profile, re-runs loudness/clipping check,
      returns revision + any quality issues
```

Why transient offset matters: a whoosh whose peak is 180 ms after the file start should start 180 ms *before* the visual hit (ASSUMPTION based on standard sound-design practice; test with listening review).

**Failure modes to design for:** no match (return "none" + nearest, never invent), licence block (return reason), asset still processing (return job), too many SFX (quality check flags density > a profile limit).

### 8.4 File permissions, licensing and cloud storage privacy (RECOMMENDATION)

| Concern | Control |
|---|---|
| **Consent and scope** | Folder connection grants indexing of that folder only; show which files were indexed and let users remove them; companion app and browser handles are revocable. |
| **Private by default** | Assets are visible only to their owner/workspace; signed URLs short-lived (minutes) and bound to the object path; no public listing. |
| **Local-first indexing option** | Companion computes metadata and embeddings locally and uploads only derived data; originals upload only when placed in a project or exported (reduces exposure; costs UX complexity). |
| **No training on user assets** | State it in the terms and in product copy (a legal and trust decision for the company; not researched here). |
| **Licensing record** | Per asset: source, licence type, commercial use flag, attribution text, expiry, proof link/file. User attests on upload. `run_quality_checks` blocks export when an asset flagged "non-commercial" is used in a project marked commercial. We do **not** adjudicate licences. |
| **Catalogue assets** | Only ship content with clear licences (CC0 like OpenFilm's library, OF-27, or properly licensed packs). AI-generated sounds carry the generator's terms (OpenFilm discloses ElevenLabs paid-plan use, OF-27). |
| **Fonts** | Fonts are licensed software; store licence note; embedding rules differ per foundry; warn when exporting editable projects that embed a font file (**UNVERIFIED** per-foundry terms). |
| **Deletion** | Delete asset removes object, derivatives, embeddings, index entries and project references (projects show "missing asset"); see SECURITY_AND_INFRASTRUCTURE.md. |
| **Third-party model services** | If embeddings or analysis use an external API, assets leave our boundary: disclose, allow opt-out, prefer self-hosted models. |
| **Agent access** | Agent tokens get `assets:read` scope and only through search/get tools; no raw bucket access; the agent never receives long-lived URLs. |

## Open questions and assumptions to test

1. HYPOTHESIS: creators accept uploading libraries rather than running a companion (test with 10 interviews, including the dev-marketing segment).
2. HYPOTHESIS: semantic audio search quality is adequate; measure top-3 hit rate on 200 labelled intents.
3. UNVERIFIED: FSA directory handle persistence across sessions, platform export limits, cloud connector APIs, embedding model licences.
4. ASSUMPTION: transient-aligned SFX placement is noticeably better than naive start-at-time placement; run an A/B listening test.

## Sources
FM-08, FM-12, FM-22, FM-23, MC-14, MC-18, MC-27, MC-33, MC-36, CR-01 to CR-07, OF-26, OF-27, CU-05, CU-07 (see SOURCE_REGISTER.md).

## Direct source links (retrieved 2026-11-09; full detail in SOURCE_REGISTER.md)

| id | URL | what it proves | status |
|---|---|---|---|
| CR-01 | https://developer.mozilla.org/en-US/docs/Web/API/File_System_API | File System API overview | RETRIEVED |
| CR-02 | https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker | `showDirectoryPicker`: limited availability, not Baseline, secure context, experimental | RETRIEVED |
| CR-03 | https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system | OPFS is Baseline, widely available | RETRIEVED |
| CR-04 | https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/native-filesystem-api.json | caniuse data for File System Access API: latest listed versions Chrome 160, Edge 156, Opera 139 yes; Firefox 162, Safari TP, iOS Safari 27.2, Chrome Android 157 no | RETRIEVED |
| CR-05 | https://developer.mozilla.org/en-US/docs/Web/API/Window/queryLocalFonts | `queryLocalFonts`: limited availability | RETRIEVED |
| CR-06 | https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API | WebCodecs API and codec notes | RETRIEVED |
| CR-07 | https://caniuse.com/webcodecs | Support table page | PARTIAL (page loaded, table not analysed) |
| FM-08 | https://raw.githubusercontent.com/heygen-com/hyperframes/main/README.md | HyperFrames: HTML + data attributes, seekable animation (GSAP, CSS, Lottie, Three.js, Anime.js, WAAPI), headless Chrome seeks each frame, FFmpeg encode, packages, Apache-2.0, "no per-render fees or commercial-use thresholds", skills for Claude Code, Codex, Cursor, Gemini CLI | RETRIEVED |
| FM-12 | https://www.remotion.dev/docs/editor-starter , /features-not-included , /buy , /persistance | Editor Starter: $600, own licence plus Remotion licence, layer properties static (no keyframes), no transitions included, state saved to localStorage by default, assets cached in IndexedDB | RETRIEVED |
| FM-22 | https://hyperframes.heygen.com/_llms/catalog.txt and /_llms/catalog/catalog/scenes-and-demos.txt | HyperFrames catalog: 449 pages; 93 scenes and demos; 3D motion blocks; UI, terminal, chat blocks | RETRIEVED |
| FM-23 | https://hyperframes.studio/design (linked from README) | Named design looks and `frame.md` | UNRETRIEVED (cited via README only) |
| MC-14 | https://developers.openai.com/codex/skills | Codex skills: `SKILL.md`, `.agents/skills` scan order, `$skill-installer` | RETRIEVED |
| MC-18 | https://code.claude.com/docs/en/skills | Claude Code skills (SKILL.md) | RETRIEVED (not read in depth) |
| MC-27 | https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/skills.md | Gemini skills tiers, `.agents/skills` alias, activate_skill consent | RETRIEVED |
| MC-33 | https://cursor.com/docs/context/skills | Cursor skills locations | RETRIEVED |
| MC-36 | https://docs.github.com/en/copilot/concepts/agents/about-agent-skills | Copilot agent skills locations, `gh skill` | RETRIEVED |
| OF-26 | https://github.com/openfilm/openfilm/blob/main/apps/desktop/src/ffmpeg-runtime.mjs | Installer bundles static FFmpeg builds described as GPL-3.0; pinned sha256 | RETRIEVED |
| OF-27 | https://github.com/openfilm/openfilm/blob/main/packages/openfilm/library/LICENSE.md | Library content CC0 1.0 by OpenFilm; emoji stickers Microsoft Fluent Emoji MIT; sounds generated with ElevenLabs on a paid plan | RETRIEVED |
