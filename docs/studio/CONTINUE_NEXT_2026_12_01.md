# START HERE — LayerStage continuation checkpoint

## Update, 2026-12-03 early morning (Kiro; website, release 4.5.10, Netlify)
- **Live:** website https://layerstage.netlify.app (Netlify site `layerstage`, id `ae8cca3b-1999-42ca-9365-ab50e0260855`). It is connected to this repository: push to `main` → Netlify build (package dir `apps/website`, `netlify.toml`) → production.
- **Release:** 4.5.10 is published at https://github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10. The repository was created in this session, public, README only.
  - Assets: installer (140,680,616 bytes, SHA-256 `35ff4b36…ad71`), blockmap, `latest.yml`, `SHA256SUMS.txt`.
  - The packaged 4.5.10 checked the feed and reported `latest`. The installed 4.5.8 on this PC was not installed over.
- **Website:** `apps/website`, built with Astro, a few React islands, Tailwind, GSAP and Lucide.
  - The hero is `src/components/ui/saas-hero.tsx` (adapted from 21st.dev).
  - Release facts are in `src/data/release.ts`; set `status`, `bytes`, `sha256` and `version` for each release.
  - Lighthouse: home 97 mobile and 100 desktop; download and setup 100.
- **Setup Center:** in three groups (Essential, AI connections, Optional extras). It was renamed from Better results everywhere.
- **Report:** `docs/hackathon/WEBSITE_AND_RELEASE_REPORT.md` (owner approvals, Kiroween gaps: private repo, no licence, no demo video, judge AI access). The judge guide is `docs/hackathon/JUDGE_TESTING_GUIDE.md`.
- **Next release:** bump the version, build with `C:\LayerStage\research\build-4.5.10.cmd` (copy it and change the version), run `C:\LayerStage\research\release-publish.ps1` (change the tag and paths), then update `release.ts` and push.

## Update, 2026-12-02 night (Kiro; Settings → Better results, 4.5.9)
- **What:** a Settings tab, "Better results" (`renderer/src/components/SetupPage.tsx`), also linked from Home, About and any notice that names it. Each row is green when found and red when missing, with an Install button only the person presses.
- **Rows** (`apps/desktop/src/shared/setup.ts`):
  - FFmpeg, needed for export: winget `Gyan.FFmpeg.Essentials`, a 110 MB download (GPL; installed by the person, not shipped).
  - Python: winget `Python.Python.3.12 --scope user`, 26 MB. Any 3.10 to 3.13 counts.
  - Whisper (English): `installManagedSpeech`, 87 MB.
  - Better speech-to-text: venv in `EXTRAS_DIR`, then `pip install faster-whisper soundfile` (about 350 MB).
  - Earshot: `EARSHOT_PIP_SPEC`, a GitHub archive at commit `7a7f7c5c…`, so git is not needed (about 350 MB).
- **Main:** `apps/desktop/src/main/setup-service.ts` with IPC `setupCheck`, `setupInstall` and the `setupProgress` event. Commands are fixed and ids validated (`isSetupId`). One install runs at a time.
- **FFmpeg after install:** a running app keeps its old PATH. `findInstalledFfmpeg()` scans the winget, Scoop and Chocolatey folders, then sets `LAYERSTAGE_FFMPEG`, which export workers and agents inherit. The path is saved in `userData/setup.json`, and `restore()` reads it at start.
- **Engine:** `python-find.ts` (`findPythons`, `pickPython`, `windowsPythonPaths`), which skips the WindowsApps stubs and finds `%LOCALAPPDATA%\Python\pythoncore-*` and `Programs\Python\Python3xx`. Earshot detection uses it too. New functions: `resetFfmpegCache()`, `resetExtrasCache()`. The install hints now name the Settings page. Kokoro is no longer in the install guide.
- **Checked here:** on this PC all 5 rows are green. A fresh-profile run (temp LOCALAPPDATA, no Python on PATH) showed Python, Whisper, speech and Earshot red. In a throwaway folder, Whisper (189 s), speech (108 s) and Earshot (250 s) each really installed through the service and turned green. The FFmpeg and Python winget installs were not run here, because both are already installed. `winget --version` did run through the same spawn path.

## Update, 2026-12-02 evening (Kiro; round 8, after two real Codex runs of the Elon brief)
- **Installed:** 4.5.8. **Commits:** `18ef496`, `1a1f206`, `9aa9ad0`.
- **Real runs:** Codex with ElevenLabs (found in `~/.codex/config.toml`) and Whisper; the timeline got voice, music and effects layers.
  - Run 1: muted colours and swell sounds (colourfulness 41).
  - Run 2: vibrant (colourfulness 103) and short hits only. It took 37 minutes: 30 renders and 30 rewrites for 10 scenes, and 4 imports.
  - Videos are in `C:/Users/ashok/Videos/LayerStage tests/`.
- **Speed:** one Quality Director pass (`MAX_QUALITY_PASSES = 1`), at most two renders per scene, and a 15-minute budget in the pipeline prompt.
- **Sound:**
  - `production_import` levels SFX to `SFX_TARGET_DB = -27` from their measured loudness.
  - `soundsLikeWhoosh` judges by name, attack (150 ms or more) and length.
  - The retired bundled sounds (`RETIRED_SOUNDS`: whoosh, whoosh-fast, swoosh-down, glitch) are kept in the catalog but never offered.
  - `SFX_PLACEMENT_GUIDE` and `sfxGuide()` are in the pipeline SFX step.
  - Prefs folders are `Assets for editing/soundeffects` (SFX, indexed with attack times) plus the whole `Assets for editing` (BG music, backgrounds, fonts).
- **Look:** `LOOK_RULE` (clean, vibrant, real) and `CAMERA_RULE` are in every style and the scene step. The Quality Director `muted_colour` check fixes a median colourfulness under 45 (off for black-and-white briefs). Black-and-white styles are opt-in.
- **Styles:** a new `kinetic-launch` style from `ee83ff59`. Home's "Start in a style" cards replace the caption-style templates and open AI Studio with the style preset (`sessionStorage layerstage.studio.style`).
- **Captions:**
  - AI adds none unless asked.
  - Captions panel → Auto captions: `captionWords` IPC → faster-whisper base.en (or base for other languages) or whisper.cpp tiny.en → `buildCaptions` with words. Earlier captions are replaced.
  - "Apply to all captions" copies the selected caption's transform and style.
- **Duplicates:** `importMediaFile` reuses an asset with the same sha256, kind and name (`name`, `name-N`).
- **Edit mode:** instruction 14 in `packages/mcp-server/src/tools.ts` is now a director's brief.
- **Launch video brief** for the person: `C:/Users/ashok/Videos/LayerStage tests/LayerStage-launch-brief.txt`.

## Update, 2026-12-02 afternoon (Kiro; rounds 5–6: training styles, audio first, pipelines)
- **Commits:**
  - `1c479b2`: 12 studio styles from `C:/LayerStage/training`, the `studio_styles` tool, the "Circle to change" brush, Pro output always finished.
  - `3ccf42b`: audio first, the script pop-up, own audio, ElevenLabs from Codex, pipelines, no whoosh.
- **Audio rules** (`packages/edits/src/pipelines.ts` `audioIntent`):
  - A script in the brief is used word for word.
  - No script: the job starts in planning; each direction carries a `script`, and the pop-up (`ScriptChoicePopup`) offers recommended, the other, "My own script" or "No narration".
  - Own recording (attached audio plus "this is my audio", or picked in the pop-up): Whisper times it and the picture is cut to it.
  - "No audio" or "no narration" mean exactly that.
  - Local TTS voices are never used.
- **ElevenLabs:**
  - It is read from `~/.codex/config.toml` and `~/.claude.json` (`apps/desktop/src/main/agent-mcp-config.ts`) when Settings → MCP servers → "Let Claude Code and Codex in LayerStage use the MCP servers you added" is on.
  - Without it, a pop-up offers no narration or the person's audio.
  - The API keys page now says ElevenLabs does not go there.
- **Pipelines** (`studio_pipeline`): own-audio, script-voice, reference-edit (the Demo C recipe), music-cut, picture-only. The Pro prompt includes the chosen one.
- **Sound:**
  - The person's folders are kept in `<userData>/sound-prefs.json` and reach agents as `LAYERSTAGE_IMPORT_DIRS`.
  - Whoosh is avoided by default (`LAYERSTAGE_AVOID_SOUNDS`).
  - `earshot_make` makes sounds with Earshot.
  - The person's library (`Documents/Assets for editing/soundeffects`, 805 files, 779 usable) has an `index.json`.
  - The Drive zips were not downloaded (the person said no).
- **Real Codex run:** the Elon brief plus the klickpin reference, 2026-12-02 13:31. Results are in `C:/LayerStage/research/elon-run`. The local spec `apps/desktop/e2e-electron/local-elon-real.spec.ts` is not committed.

## Update, 2026-12-01 night (Kiro; round 4, the 11-point "one coherent workflow" brief)
- **Commits:** `9b7f84e` (media-type routing, agent lock, honest status, no export during a job, providers, poster vision and reference analysis, flat Studio posters, questions first), then the round 4b commit with Circle Frame, the stages panel and layout fixes (see `git log`).
- **Circle Frame (brief point 10):**
  - Data: `frame` on image and video nodes (`MediaFrame` in `core/schema.ts`): circle or rounded, border, shadow, zoom 1–8, pan -1..1.
  - Drawing: `paint.ts` `framed()`, shared by preview and export.
  - UI: Shapes → Frames → "Circle frame", which applies to the selected photo or clip or adds the newest photo. The Inspector has a Frame section on the image and video tabs.
  - Tests: `engine/test/media-frame.test.ts` (6, including a real PNG export) and the browser e2e "Circle frame masks a photo".
- **Production stages panel** in the Activity panel (`ProductionStages`): every stage with its state, "N of M stages done", the current action, the providers and the audio layers. There are no time estimates.
- **"Will make: Video/Poster/Image" chip** in the composer in Pro mode. It uses the same `detectMediaType` that runs on send.
- **Layout fixes from the person's screenshots:**
  - The fitted canvas keeps clear of the zoom chip.
  - A narrow viewer puts the view controls on a second transport row instead of under the timeline.
  - The media filter chips wrap, so there is no horizontal scrollbar.
  - Modal bodies have padding (the delete dialog text was flush with the edge).
  - The swiss poster layout without a photo gets an accent block instead of an empty half.
- **Pro prompt:** step 5 no longer asks for native titles (only speech-timed captions). A look-and-motion rule was added (no pale frames, no shot held still for more than ~2 s).
- **Needs the person (Codex / ElevenLabs):** required tests 1–4, 9, 12 and 13 with a real agent. The ElevenLabs voice runs only if an ElevenLabs MCP server is connected.

## Update, 2026-12-01 evening (Kiro; details in SESSION_NOTES_2026_12_01_KIRO.md, rounds 2-3)
- **Installed on this PC: LayerStage 4.5.5** (HEAD `17c43e1`).
  - 4.5.1's folder is kept at `C:/LayerStage/backups/LayerStage-4.5.1-app` as a rollback copy; user data is backed up in `C:/LayerStage/backups/`.
  - The app takes a single-instance lock.
- **Two modes, as the person defined them:**
  - **AI Creative Studio (video and poster):** the output is finished and revised by circle + prompt. Posters use `studio-poster.ts` → `poster_build`, `render_preview`, `poster_review` and `poster_revise`, which resolves the comment.
  - **Normal editor:** editable layers. Home has 10 poster templates, and the Brand kit has plain names and derived readable colours.
- **New agent tools:** `media_search`, `media_fetch` (open-licence photos), `poster_layouts`, `poster_build`, `poster_review`, `poster_revise`. There are 10 poster layouts and 6 font pairings.
- **Tests run:** desktop unit 49/49, browser 22/22, Electron poster-template, Home and Studio, MCP 17/17, poster/open-media/skills suites, and the installed-app template test.
- **Next:**
  - The person tests the Studio poster and video with Codex connected.
  - Approval-required comments vs `poster_revise` (it applies directly, undoable).
  - Ranking open-media results is basic.

## Update, 2026-12-01 afternoon (Kiro session; details in SESSION_NOTES_2026_12_01_KIRO.md)

- **`e4c50ea` Preview prewarm:** Codex's unfinished `project-service.ts` change was verified and committed.
  - What it does: prewarms on `creative_scene:*` provenance and on HTML scene selection; a preview epoch keeps closed or switched projects from warming; previews report timing fields.
  - Checks: 9 unit tests pass, and the node, web and e2e typechecks pass (`tsconfig.e2e.json` now loads `electron-vite/node` types).
  - Matched benchmark, 3 trials each: prewarmed first frame, median 678 → 549 ms (`windowSetup` ~80 → ~2 ms). The cold path didn't change in code (493 → 581 ms median, within machine variance at n=3).
  - The historical 0.86 → 1.34 s cold change was **not reproduced** (cold stays at 0.5-0.6 s).
- **`d4f039b` Poster Studio:**
  - `poster_layouts`, `poster_build` and `poster_review`: native, token-styled layers; 6 layouts, 5 formats, 5 themes; text fitted with the real fonts; review measured on the real pixels.
  - A new "Poster Designer" skill (12 skills).
  - Proof: `C:/LayerStage/Studio-Proof/poster-proof-v2/strip.jpg`.
- **Still open, unchanged:**
  - NSIS install/uninstall on an isolated machine. It wasn't attempted here because it would touch the working 4.5.1 install.
  - Wider category/long-form quality evaluation.
  - The 4.1-4.4 feature audit.
  - Posters aren't in the Creative Studio UI flow yet (agent tools only; the UI is out of scope unless the person asks).

Saved **2026-12-01** at the person's request before account credits run out.
This is a handoff, **not a claim that the whole release is complete**.

## First instructions for the next session

1. Work in **`C:/LayerStage/LayerStage-Git`**, not the environment's older
   `C:/LayerStage/Ai-Video-Editing-workspace-main` copy.
2. Read this file, `AGENTS.md`, and `docs/studio/RELEASE_4.5.2.md`.
3. Inspect `git status`, current branch and HEAD. The implementation is committed
   on **main as `52f64ed`**, following `0cd0263`. A final documentation commit may
   follow it; check `git log` and `origin/main`. Only the three protected user edits
   should remain dirty. Do not reset, clean, stash indiscriminately or rebuild
   completed features.
4. Preserve these **three pre-existing user changes**. Do not stage, revert or
   overwrite them:
   - `apps/desktop/e2e-electron/real-agent.spec.ts`
   - `packages/core/src/production.ts`
   - `packages/core/test/pro.test.ts`
5. Grain/framing, both targeted scene proofs and the packaged-application smoke
   are **complete**. Preserve those results and proceed to the remaining lifecycle,
   performance and broader quality work below. No force pushes or public update
   publication of an unverified installation flow.

Suggested user message for a fresh session:

> Continue from docs/studio/CONTINUE_NEXT_2026_12_01.md. Preserve the three protected
> dirty files, Home, editor chat, projects and previous installers. The implementation
> commit is52f64ed; verify Git/origin state. Reuse completed grain/framing/video and
> packaged-app evidence. Continue the remaining installer lifecycle, matched preview
> performance and broader quality work. Avoid repeating broad tests unless changes
> or failures justify it.

## What the person wants / constraints

- Keep the two modes: AI Creative Studio and the existing native Layer Editor.
- Polish **only the AI Creative Studio creation screen**. Preserve Home and the
  existing right-hand editor chat. This was explicitly clarified by the person.
- Use the existing authenticated Codex/ChatGPT connection. **Do not require Claude
  Pro or another OpenAI API subscription.** Available models must come from the
  real connection, and selection must reach subsequent requests.
- Better actual videos: readable captions, coherent scene handovers, real assets
  chosen/framed for the story, portable speech, original licensed techniques,
  editable source/native layers and separate audio tracks.
- The person approved local Windows narration with music/SFX and explicitly
  approved the optional pinned whisper.cpp/tiny.en download/test. **It is already
  installed and tested; do not download or synthesize again just to repeat proof.**
- Paid permissions were asserted generally, but no authenticated paid Orion
  package was available. Public Orion pages were studied; no private code/styles
  were extracted. Use actual accessible, licence-permitted sources.
- Preserve all user projects and old installers. Clean only identified unwanted
  owned caches/temp items; do not indiscriminately delete Downloads or AppData.
- Do not claim to beat HyperFrames or promise virality without evidence.

## Completed in the preceding pushed milestone

`0cd0263` — “Fix Studio captions, scene readiness and reel build reliability”.
It was pushed. Prior work included readable-caption segmentation/font fitting,
invalid/estimated timing rejection, exclusive reel-build lock, image readiness,
stale-preview race fix and editable data-chart source recipes. Its checks were
417 unit passes / 2 skipped, typecheck, desktop build, 3 focused browser passes
and an actual 30-frame Electron chart render. See
`docs/studio/ORION_FOLLOWUP_2026_11_29.md` and local
`C:/LayerStage/research/orion-followup-2026-11-29/index.html`.

## Implemented in commit52f64ed

### Studio and model selection

- New `StudioStartingPoints.tsx` with five original SVG directions. Choosing one
  keeps an existing brief. `CreateWithAi.tsx` and scoped `styles.css` changes give
  the Studio a larger brief and separate production settings.
- No source changes to `Home.tsx` or `AgentPanel.tsx`.
- Dynamic model/reasoning controls preserved. A real authenticated Electron test
  fetched the catalogue, sent Astra/low then Sol/medium in the **same session**,
  and verified accepted active selections plus saved preferences.
- Fixed an obsolete test assertion “Worked” to the actual existing “Completed”
  label. The provider requests worked; the stale assertion caused the first test
  failure. The focused real test then passed in 38.7 seconds.

### Speech beyond this development PC

- `windows-speech.ts`: installed Windows desktop voices via fixed PowerShell/C#
  System.Speech helper and JSON stdin, hidden process, staged output, real native
  onset events. Supports actual installed voice names through the MCP schema.
- `managed-speech.ts`: optional Python-free Windows x64 whisper.cpp CPU package
  plus English tiny.en, explicit confirmation, pinned URLs/bytes/SHA-256, bounded
  archive extraction, atomic install/pointer, retained notices, verified status.
- Actual approved download succeeded. Actual transcription of the original
  10.52-second voice produced 24 measured words in 1,409 ms; 90.8% voiced coverage,
  median onset offset 7.5 ms. Brand transcription and one onset needed review.
- David and Zira actual native speech proofs passed validation. The native unit
  integration test is opt-in (`LAYERSTAGE_NATIVE_SPEECH_TEST=1`); do not repeatedly
  synthesize during ordinary tests.
- `reel-speech.ts` shares language-aware routing with build/dry-run. Configured
  model wins; auto/non-English never silently uses tiny.en. Optional Python extras
  remain fallbacks, not requirements. Imported measured alignment is preserved.
- `speech_setup` is registered. No further model download is needed for this
  checkpoint. English tiny.en/Windows x64 limitations must remain explicit.

### Captions, scene text and handovers

- Captions cross adjacent caption-enabled picture cuts. A native onset tail with
  breathing space no longer forces an orphan final word. A weak article-led
  continuation penalty avoids splits such as “a clear” / “idea” when the phrase
  fits. This is a heuristic, not a full grammar model.
- Bounded actual Chromium DOM/SVG glyph/layout inspection: first/last frames,
  handover hints and uniform samples, at most 12 per scene. Stable source IDs,
  technical clipping/font failures and labelled heuristic small/overlap checks.
- Sidecar follows the active video hash/dimensions through import, cache,
  rerender and undo. Missing/stale/failed/truncated or zero-visible-trim coverage
  cannot pass. Native caption conflicts are inspected when geometry is supported.
- Fixed actual shared credit clipping and late/clipped voice-wave headline/badge.
  Relevant existing templates now show a subject at the cut. Photos use their
  own focal boxes. Music pulses guide rather than force image cuts.
- Only device-captions serializes the chunks it paints; unrelated native-caption
  changes no longer pollute other scene-source cache data.

### Story-beat assets and original techniques

- `beat-asset-plan.ts` and `studio_asset_plan`: metadata-only deterministic ranking,
  claim/proof/context/reveal purpose, role, focal boxes, measured video intervals,
  ranked reasons and protected choices. Saved in `creative/asset-plan.json`.
- `reel-asset-plan.ts` consumes matching saved image choices if segment images are
  omitted, preserves explicit choices, checks current/disk hashes.
- `reference-assets.ts` excludes reference-only assets, equal-content aliases,
  references in unfinished Pro jobs and renamed file-path imports.
- Added original `editorial-frame` and `diagram-flow`; registry now **17**.
  Both actual 4-second proofs rendered 96/96 frames, deterministic seeks and zero
  DOM findings. No competitor proprietary assets/code were bundled.
- Director/research/story playbooks and Pro prompt now select inspected real
  media for each beat and allow custom scenes/footage instead of forcing all
  subjects into listicle/UI-card patterns.

### Measured audio / mastering

- `reel-audio.ts` replaces the fixed .12 music volume with actual exporter-stem
  speech-window balance and physical stereo peak constraints. Actual gain .1909
  achieved music **10.00 dB below narration**.
- `reel-mastering.ts` applies a common linear gain only when every audio clip is
  owned by the new production. Revision checked, undoable, source/ratio preserving,
  native-volume limit 2, actual post-measurement required. `reviews:false` keeps
  the existing fast/no-review opt-out.
- Fixed `audioReview` to mix float stereo and measure physical L/R clipping/peak;
  mono remains for RMS/silence/voice balance. Earlier mono downmix could falsely
  show clipping from a safe correlated stereo mix.
- Final proof common factor **1.202264 (+1.60 dB)**: PCM **−15.9 LUFS / −1.4 dBTP**;
  actual encoded MP4 **−16.0 LUFS / −1.5 dBTP**, zero review requests.
- All 5 native audio clips edited, inverse-restored and reopened exactly. r22 and
  r23 H.264 video packet payloads are byte-identical; only audio changed.
- Last tiny mastering evidence fix also requires a matching composition ID before
  `verified=true`. Focused wrong-composition regression passed. File has 8 cases;
  the preceding broad run contained the earlier 7 cases.

## Exact evidence and projects to preserve

Main evidence folder: **`C:/LayerStage/research/studio-next-2026-11-30/`**.
The folder name reflects when this multi-day work began.

- `index.html`: top-level viewer, model/creation screenshots and test links.
- `product-proof/index.html`: r12, r22, r23, actual frames and complete evidence.
- Final video: `product-proof/exports/pro-layerstage-your-idea-2-r23.mp4`.
- `product-proof/mastering-result.json`, `native-editability.json`,
  `encoded-audio.json`, `video-only-identity.json`, `quality-result.json` and
  `proof-report.json` (check exact filenames in the viewer).
- The isolated project is at `product-proof`; export revision 23, current project
  revision 25 after edit/inverse verification; composition contents match.
- Source first scene:
  `product-proof/creative/productions/layerstage-your-idea-your-edit-mx3bi7un/scenes/idea`.
- `codex-catalog.json`, `codex-turns.json`, `creative-studio-models.png`,
  `chat-models.png`: real catalogue and selected-model requests.
- `manual-*`, `layer-editor-poster.png`, `layer-editor-video.png`: actual Windows
  Electron editing and export evidence.
- `new-techniques/`: original technique proof clips/sources/results.
- `hyperframes-comparison/index.html`, `comparison.json`, `inputs.json`,
  `paired-frames.png`, `REVIEW.md`: controlled public CLI comparison.
- Previous native speech/model proofs:
  `C:/LayerStage/research/studio-next-2026-11-29/`.
- Proof source: **`scripts/studio-next-proof/build.ts`**. Do not rerun the entire
  frozen proof just to regenerate files; reuse it and target only changed scenes.
- `source-checkpoint.json`: complete owned changed-path snapshot and protected
  paths. A separate source-only checkpoint archive is saved beside it.

## HyperFrames comparison and its completed quality patch

The actual cached HyperFrames CLI 0.9.78 rendered 360 frames / 12 s / 1080×1920 /
30 fps / H.264 CRF18 using the same brief, original r12 reference, source image,
narration, music/SFX stems and common gains. Six media/four font hashes match.
No paid account, cloud render or download was used. The background preview was
stopped after review.

This is a comparison of **agent-authored public-tool compositions**, not the
hosted HyperFrames AI planner. Do not claim general superiority. Native HF audio
mixing was 2.5 dB hotter despite identical gains; its original is preserved, and
an explicitly labelled optional volume-matched playback derivative is provided.

Actual frame review found HF's dominant real-UI crop easier to read than
LayerStage's smaller inset, and LayerStage's global animated grain made UI text
noisy and the file larger (33 MB vs .786 MB; different texture/composition entropy,
**not an encoder-superiority result**).

**The bounded fix is complete:**

- Optional `look.grain` 0..0.08, omitted preserves theme; use 0 for clean UI proof.
- Optional editorial `framing: "overview" | "detail"`, default overview.
- Existing scene parameters should expose grain/framing, no new duplicate
  template/library/core schema. Dominant detail must use the real supplied focus.
- Files involved: `studio-reel.ts` look/segment validation and serialization,
  `studio-tools.ts` Zod schema, `studio.js` grain use, `editorial-frame.js`, registry
  metadata and focused tests.
- Actual controlled first-scene proof:
  `C:/LayerStage/research/studio-next-2026-12-01/product-proof-detail/index.html`.
  122frames,12cleanDOMsamples,5passingfocalchecks and exact software-seek pixels.
- Separate corrected-focus usability proof:
  `C:/LayerStage/research/studio-next-2026-12-01/product-proof-detail-corrected/index.html`.
  Same source and mastered audio, explicitly changed focus `[14,18.75,61,36]` keeps
  the complete brief heading, first word and both prompt lines. Same checks pass.
  Both original controlled results and r23/HF baselines remain intact.
- `scripts/studio-next-proof/detail-scene.ts` reproduces these bounded scene tests.
  Do not rerender the complete film or repeat these tests just to recreate evidence.

## Test/build results — do not blindly repeat

- `pnpm typecheck`: passed on latest application source; final log
  `typecheck-release.log`. The finalized detail-scene script separately passed
  `tsc -p tsconfig.scripts.json` afterward.
- Full **`pnpm test` passed: 487 passed / 3 skipped across nine packages** in
  `unit-tests-serial.log`. This includes 176 engine passes, 60 MCP passes, 36 desktop
  passes; last tiny wrong-composition regression separately passed afterward.
- Browser full suite: **79 passed / 2 skipped**, `browser-tests.log`. UI has not
  changed after this suite. Do not rerun solely for docs or audio/source changes.
- Real authenticated model test: **1 passed**, `electron-model-followup.log`.
- Manual real Electron edit/undo/redo/save/reopen/PNG/MP4 workflow: **1 passed**,
  `electron-tests.log` (that first run also contains the stale model-test failure).
- Actual original template/DOM/native speech/transcription/render proofs above.
- `desktop-build-final.log`: source desktop build passed, before the last small
  grain/framing/evidence changes. Final packaging must build frozen latest source.
- Earlier full runs encountered real media contention/timeouts and an overly
  short 5 s reel-build fixture timeout. Fixed the fixture timeout to 30 s and added
  **`packages/engine/vitest.config.ts` with `fileParallelism:false`**, so multiple
  FFmpeg worker pools do not starve performance/preservation checks. Serial full
  run passed; no performance assertion was weakened. Earlier failed logs remain.
- Avoid heavy concurrent video encodes during timing-sensitive unit benchmarks.

## Windows release status — BUILT AND PACKAGED APP SMOKE PASSED

- App package version is **4.5.2**.
- Candidate NSIS build succeeded:
  `release-4.5.2/LayerStage-4.5.2-windows-x64-setup.exe`, **138,910,962 bytes**,
  plus blockmap/latest.yml in the main local evidence folder. This older candidate's
  redundant unpacked folder has since been recycled; its installer is preserved.
- **This candidate predates the final grain/framing and tiny evidence fixes. It
  is not the final tested release. Do not publish/install it as verified.**
- Final latest-source NSIS output is instead in
  `C:/LayerStage/research/studio-next-2026-12-01/release-4.5.2-final`:
  **138,994,632bytes**. Its unpacked app **passed** real open/edit/undo/redo/save/
  reopen/PNG/MP4 testing in21.9s with isolated data. Receipt/log/hashes:
  `C:/LayerStage/research/studio-next-2026-12-01/packaged-smoke`.
- No signing certificate is configured. Earlier4.5.1 was rejected by Code Integrity,
  but this final4.5.2 unpacked application launched successfully. Do not describe
  the current payload as blocked. Installation/uninstallation lifecycle and
  acceptance on another machine remain untested; no public update was published.
- Actual installed per-user `resources/app.asar/package.json` was checked on
  December 1 and reports **4.5.1**, correcting the earlier assumed 4.5.0 state.
  The entire installed folder, old installers and projects are preserved.
  Electron executable FileVersion45.3.2 is not the LayerStage app version.
- Initial packaging failed because a correctly declared/locked `tslib@2.9.1`
  target directory was missing. Restored **only** that pinned cached package from
  an isolated offline install (no downloads/config edits). Builder26.18.0 then
  succeeded. `packaging-dependency-repair.json` records the repair.

Commands used for the final build (not a request to repeat it):

```powershell
# Canonical cwd: C:/LayerStage/LayerStage-Git
$env:ELECTRON_RUN_AS_NODE=$null
pnpm --filter @layerstage/desktop run build
pnpm --filter @layerstage/desktop exec electron-builder --win nsis --x64 --publish never --config.electronDist=C:/LayerStage/LayerStage-Git/apps/desktop/node_modules/electron/dist --config.directories.output=C:/LayerStage/research/studio-next-2026-12-01/release-4.5.2-final
```

The focused unpacked-app open/edit/save/reopen/export smoke has completed using
`LAYERSTAGE_APP_EXECUTABLE=<.../win-unpacked/LayerStage.exe>` and isolated data.
Do not repeat it just to recreate evidence. Test the remaining installer lifecycle
on an isolated machine as safely supported. If Windows blocks a future launch,
record the exact error and stop that path. **Never bypass Windows security or
change policy.** Do not overwrite the working install or publish update metadata.

## Remaining work in order

1. Verify Git/origin synchronization and preserve the three protected dirty files.
   Implementation52f64ed is complete. Do not recreate the completed proofs/builds.
2. Test NSIS install/uninstall on an isolated machine/VM without replacing the
   working installation; validate production signing/distribution acceptance.
   The packaged payload smoke already passed; this remaining step is different.
3. Reproduce the historical0.86→1.34s cold-preview change under matched conditions;
   profile startup/assets/compile/render/cache/FFmpeg and report matched numbers.
4. Wider category/long-form/real-footage and human quality evaluation. A hosted-AI
   HyperFrames comparison requires actual authorized access; the public CLI
   comparison is already done and cannot substantiate hosted-planner superiority.
5. Audit earlier4.1–4.4 requested editing features against actual code/evidence,
   not stale requirement documents, before claiming every old phase complete.
   Existing presets, style references, SFX metadata/waveforms, beat markers,
   Explorer drops, native editing and circle revisions must be preserved.
6. Keep this handoff and release/evidence records current at each new milestone;
   commit/push verified owned changes, without tagging/publishing unverified updates.

## Latest incremental receipt (2026-12-01)

After the initial checkpoint, the person asked to **continue working** and keep
this handoff current for another agent. The grain/framing implementation is now
code-frozen. Engine and MCP typechecks and the scripts typecheck passed. Focused
checks passed: Studio reel **19/19**, mastering **8/8**, MCP speech/schema **4/4**.
These are additional affected checks; the earlier broad suite remains 487/3.
Actual detail-scene DOM/focal/motion proof is being completed separately.

A latest-source desktop build passed (`desktop-build-latest.log`). A separate
final package build is running into
`C:/LayerStage/research/studio-next-2026-12-01/release-4.5.2-final`;
inspect `installer-build-latest.log` and actual outputs before claiming success.
Do not replace the installed app or overwrite the earlier candidate. Cleanup is
being audited for obsolete build copies/intermediates only; no additional removal
has yet been claimed at this receipt.

### Superseding final verification / cleanup receipt

- Latest source typechecks passed. Additional MCP grain/framing consistency test
  passed: schema **5/5**; actual tool catalogue **1/1**. Studio reel19/mastering8
  passed. The original full suite was487/3; the additional focused counts overlap.
- Final offline/pinned-runtime NSIS packaging **succeeded**. Final installer is
  **138,994,632bytes** in the Dec1 final-release folder.
- **Final unpacked Windows application smoke passed**: real open/edit/undo/redo/
  save/reopen/PNG/MP4. Log and hashes:
  `C:/LayerStage/research/studio-next-2026-12-01/packaged-smoke/`.
  The installed application was not replaced. NSIS install/uninstall lifecycle,
  public update publication and another-machine signing remain untested.
- Grain/framing actual first-scene proof completed at
  `C:/LayerStage/research/studio-next-2026-12-01/product-proof-detail/index.html`:
  122frames,12cleanDOMsamples,5passingfocalchecks, exact software seek pixels.
  The same-focus controlled version is preserved. The separate corrected-focus
  variant is also complete and linked from the viewer: its heading and full
  prompt lines are visible,12DOMsamples/5focalchecks pass,software seeks match.
- Cleanup **performed**:7obsoletecompiled/cachepaths plus the redundant Nov30
  4.5.2unpackedbuild, **479,131,055logicalbytes (~457MiB)**, moved to Recycle Bin.
  The eight entries are verified in the bin; superseded-build receipt is separate.
  Bin was not emptied. Earlier installer,
  installed4.5.1,onlyprior4.5.1rollback,source,models,projects/proofs stay preserved.
- Current source checkpoint ZIP and checksum are referenced by
  `research/studio-next-2026-11-30/source-checkpoint-latest.json`. It includes the
  protected files for recovery only; **do not stage those protected edits**.
- Implementation is now committed as52f64ed; check actual Git/origin state and
  the latest documentation commit before resuming. The three protected edits
  remain uncommitted and untouched.

## Practical environment and preservation notes

- **`ELECTRON_RUN_AS_NODE=1` is set in the environment. Clear it in the child shell
  before real Electron launches.** Otherwise a render can exit0 without rendering.
- Dev scene-renderer setting for an MCP server started manually:

```powershell
$env:LAYERSTAGE_SCENE_RENDERER='["C:/LayerStage/LayerStage-Git/apps/desktop/node_modules/electron/dist/electron.exe","C:/LayerStage/LayerStage-Git/apps/desktop"]'
```

- The desktop renderer accepts `--render-scene request.json` and writes a result
  JSON plus optional `.text-review.json`. Preserve sandbox/no-network restrictions.
- Windows computer-use helper was unavailable on the last attempt (native pipe
  not found, including reset/retry). Native Electron testing worked. If computer
  use is needed, read its skill and reacquire a live window; never reuse stale
  handles or bypass authentication/security dialogs.
- Cleanup already performed earlier: **17 allowlisted items / 375,119,474 bytes**
  were moved to Windows Recycle Bin. Receipt/script at
  `research/orion-followup-2026-11-29/cleanup-receipt.json` and `cleanup.ps1`.
  **Recycle Bin was not emptied**, so this remains recoverable and does not itself
  reclaim disk capacity until emptied. Do not claim otherwise or delete projects.
- Keep downloaded speech models, proof source assets, source-backed project
  folders/history and previous installers. Old unknown temp directories were left
  intact rather than guessed safe.
- Prior research: `research/ecosystem-2026-11-29/index.html` and JSON source/license
  register; `docs/studio/ORION_FOLLOWUP_2026_11_29.md`; existing HyperFrames research
  under `docs/research/hyperframes`. Do not redo all research before implementing.
