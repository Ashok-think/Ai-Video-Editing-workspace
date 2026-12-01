# Sprint handoff: Project Cinematic Intelligence (AI Creative Studio)

Written 2026-11-24 so another session or account can continue. Deadline: 2026-12-04.

## 2026-11-27 continuation

The 4.5.0 Studio build is documented in [Windows and Studio verification](RELEASE_4.5.md). The sections below describe the earlier sprint state.

## 2026-12-01 continuation

The current implementation and actual video/model/audio evidence are documented in
[4.5.2 verification](RELEASE_4.5.2.md). The person explicitly clarified that the
**AI Creative Studio creation screen** may be polished; preserve Home and editor
chat. They approved the pinned optional local transcription download and test.
The earlier “not started” speech rows below are historical: the managed Windows
x64 tiny.en package and Windows narration route are now implemented and tested.

## Scope (from the person)
- Only the AI Creative Studio engines ("prompt work"). The Home/UI is done: do not change UI or the Layer Editor.
- Don't run tests that aren't needed. Run only the new tests and per-package typechecks.
- Pipeline goal: brief → intent → reference analysis → media → script/speech → storyboard → shots/subshots → assets → motion → captions → sound → draft render → visual/audio review → targeted revision → final render.
- Proof: real MP4s.
  - Demo A: 25 s, 9:16, "7 AI tools that transform video editing".
  - Demo B: talking head.
  - Demo C: reference style transfer.
- Captions must come from the real speech audio, never from script length. Don't download models without permission.
- Licence and provenance for every asset. No proprietary code or assets. Don't claim to beat HyperFrames without evidence.
- Commit to `main` in `C:\LayerStage\LayerStage-Git`. Never force-push.

## Product rule: it must work for every user
LayerStage ships to everyone. Installing something on the developer's machine proves nothing. Every feature must use one of these:
1. **Ships inside the installer.** Only small files with permissive licences: the motion kit, fonts, original CC0 sound effects, small models such as YuNet (232 KB) or the MediaPipe selfie segmenter (0.25 MB).
2. **Optional in-app download.** For large models, such as a whisper model of 75-142 MB. The app downloads it only after the person agrees, for example through an agent tool that takes an explicit confirmation in chat (no new UI). It checks the checksum and stores the file in the app's user-data folder. The developer uses the same flow, never a manual install.
3. **The person's own account.** ElevenLabs and similar services use a key the person adds in Settings, stored encrypted. Never ship a shared key.

Never require Python or manual installs. Never rely on things that exist only on the dev machine: Codex, the gyan FFmpeg 9.0.2 build with whisper, or the personal SFX zip, which must never be bundled.

Optional extras are allowed (the person's decision). Examples are a whisper-capable FFmpeg plus a model, or Python plus Earshot. The app detects each extra and shows it as found ✓ or not found ✗. For a missing one, it says what the extra improves and how to install it. Everything still works without them. LayerStage never installs them itself.

Facts that drive this:
- FFmpeg is **not bundled** (see `apps/desktop/electron-builder.yml`). Users bring their own through PATH or `LAYERSTAGE_FFMPEG`.
- The ffmpeg-static dev binary is 6.1.1 and has **no whisper filter**. So the FFmpeg whisper route in `engine/speech.ts` is a dev-only extra, not the user path.

Caption timing for users, in order:
1. The TTS's own alignment, when the studio makes the voice. Free and exact.
2. A local speech engine that LayerStage ships itself. Options:
   - **whisper.cpp CLI:** MIT, native, fast, but needs per-OS builds in CI.
   - **transformers.js + onnxruntime-web:** Apache-2.0 and MIT, one WASM build for every OS, slower.
   - The model comes from the in-app opt-in download either way. Pick one. The recommendation is transformers.js first, for one build on every OS.
3. Cloud speech-to-text with the person's own key: ElevenLabs Scribe.
4. Last, an estimate that is visibly labelled as one.

Audio decoding can use Chromium's Web Audio API, so speech does not depend on FFmpeg.

Sound effects for users:
- The bundled original CC0 library. Grow it with `scripts/make-sfx.mjs`, which synthesizes sounds in Node.
- The person's own library, which LayerStage indexes for them.
- Earshot only if the person already has it.

## Repo state
- `C:\LayerStage\LayerStage-Git`, branch `main`, HEAD `f38406e` (pushed).
- **Never touch** these three files. They carry someone else's unstaged edits: `apps/desktop/e2e-electron/real-agent.spec.ts`, `packages/core/src/production.ts`, `packages/core/test/pro.test.ts`.
- New, uncommitted work from this sprint:
  - `docs/studio/AUDIT.md`, `docs/studio/TECH_MATRIX.md`, and this file
  - `packages/core/src/speech.ts`, `packages/core/test/speech.test.ts`
  - `packages/edits/src/semantic.ts`, `packages/edits/test/semantic.test.ts`
  - `packages/edits/src/subshots.ts`, `packages/edits/test/subshots.test.ts`. Both files were already tracked; `planSubshots` was appended and `chooseSubshots` is unchanged.
  - `packages/edits/src/sound-design.ts`, `packages/edits/test/sound-design.test.ts`
  - `packages/engine/src/speech.ts`, `packages/engine/test/speech.test.ts`
  - `packages/engine/src/sound-library.ts`, `packages/engine/src/earshot.ts`, `packages/engine/test/sound-library.test.ts`
  - `packages/mcp-server/src/speech-tools.ts`, `packages/mcp-server/src/sound-tools.ts`

## Feature status

| Feature | Status | Evidence / note |
|---|---|---|
| M1 audit of prior productions | Implemented | `docs/studio/AUDIT.md`. Contact sheets are in `C:\LayerStage\research\audit\` |
| Tech/licence matrix | Implemented | `docs/studio/TECH_MATRIX.md`. GSAP is rejected (Webflow licence bars competing tools). HyperFrames blocks are Apache-2.0 but load GSAP from a CDN |
| Speech timeline contracts and caption chunking (core `speech.ts`) | Implemented, tested | 9 tests |
| Transcript import: Scribe, ElevenLabs alignment, whisper.cpp `-ojf`, OpenAI verbose_json, generic | Implemented, tested | engine `speech.ts`, 15 tests |
| Voice activity, validation against audio, estimate fallback (labelled estimated), save/load | Implemented, tested | Same 15 tests |
| Local whisper through FFmpeg's `whisper` filter (`max_len=1`) | Implemented, dev-only | Works only with an FFmpeg 8+ built with whisper, which most users won't have. The user route is a bundled speech engine plus the opt-in model download (see Product rule). **Not built yet** |
| Semantic mentions, emphasis, speech events | Implemented, tested | edits `semantic.ts` |
| Multi-clock subshot planner (speech/music/visual) | Implemented, tested | `planSubshots`, 13 tests across semantic and subshots |
| Event-anchored SFX planner, beat clock, ducking, placement sync check | Implemented, tested | edits `sound-design.ts`, 10 tests |
| SFX measure/classify/index, zip import with provenance, rendered sync check | Implemented, tested | engine `sound-library.ts`, 11 tests |
| User SFX library indexed | Implemented | `C:\LayerStage\research\sfx-library\index.json`: 17 usable, 2 blocked. `Car3.mp3` (over 20 s, may really be an SFX) and the "SoFaygo Type Beat" (unknown rights). Licence: "unknown (user-supplied archive, no licence file)" |
| Earshot provider | Optional only; detection tested | Never required or auto-installed, because users won't have Python. It is used only if the person already has it. Grow the bundled CC0 library instead |
| Bundled speech engine plus opt-in model download tool | **Not started** | The main gap for users' captions. See Product rule |
| MCP speech, sound and motion tools | Implemented | Registered in `tools.ts`: `speech_*`, `subshot_plan`, `sound_*`, `earshot_status`, `motion_kit`, `motion_kit_install`. Barrels and package imports are wired; core, edits, engine and mcp-server typecheck. `mcp.test.ts` was not run |
| Python extras: faster-whisper, Kokoro-82M, beat bed, Earshot | Implemented, used in Demo A | `packages/engine/python/layerstage_extras.py`, `beatbed.py`, `engine/src/python-extras.ts`. They live in a venv at `%LOCALAPPDATA%\LayerStage\extras` (Python 3.12), and `detectCapabilities` shows each one as ✓/✗ with the install guide. **Windows Smart App Control** sometimes blocks pip DLLs (spaCy, CTranslate2). The probe imports each one for real, and Kokoro falls back to espeak G2P. `speech_transcribe` prefers faster-whisper. No tests were added |
| Audio mix hang fix (FFmpeg 9) | Implemented, tested | `export.ts` uses `apad=whole_dur=…`. The endless `apad` hung the mix at `time=<duration>`. `media.test.ts` passes, 9 tests |
| audioReview SFX timing uses each sound's measured hit | Implemented | It also counts measured spoken words and `creative/sound-plan.json` anchors as events. Demo A v4: no findings |
| M3 motion kit v2 (seek-driven DOM/CSS components) | Implemented, tested | `packages/engine/motion-kit/` (`motion.js` is 1,781 lines) and `src/motion-kit.ts`, 6 tests. The demo renders: `C:\LayerStage\research\motion-kit\demo.mp4`. Frame 150 is byte-identical across an 8 s and a 6 s render. The lead has **not yet reviewed** the visual quality, so look at `sheet.jpg` there. It is not yet copied into production workspaces |
| Optional extras shown as found / not found with install guidance | Implemented | `detectCapabilities` in `engine/src/pro.ts` now reports `speech-to-text` (FFmpeg whisper filter or whisper.cpp plus a model) and `earshot`, each with what it improves and how to install it. It also sets `word-timing` when a measured speech timeline exists. The Pro panel's "This computer" list already shows ✓/✗. The engine typechecks; no tests were added |
| M5 deep reference style transfer | Partially working | The existing `reference-profile.ts` and `visual-review.ts` are on main. Nothing new this sprint |
| M6 interactive directing / circle revisions | Partially working | Circle revisions exist on main (`review.ts`, `reviews.ts`, MCP review tools). Interactive directing was not started |
| Demo A (25 s, 9:16) | Implemented, measured | `scripts/studio-demo-a/` (`build.ts`, `scenes.ts`, `common.js`, `common.css`). The export is `C:\LayerStage\Studio-Proof\demo-a-v8\exports\pro-7-ai-tools-r32.mp4`. v3 is kept as the "before review fixes" build: music only 3 dB under the voice and 11 audio findings. Results:<br>- Narration from Kokoro; words measured from the audio with faster-whisper: 58 words, coverage 0.82, onset offset 27.5 ms, 85 ms median from Kokoro's own times.<br>- 9 scenes on motion kit v2 with 28 subshots: 64.8 cuts/min (the reference has 66), median shot 0.85 s, max hold 1.5 s. 18 native caption chunks.<br>- 16 event-anchored SFX from the person's library plus bundled CC0. Sync on the export: median 13.5 ms, 11/16 within a frame.<br>- Audio: -16.3 LUFS, music 11 dB under the voice, no findings. `visual_review`: no findings.<br>**Not done:** a circle revision and a side-by-side with the HyperFrames clip |
| Demo B | **Blocked** | Needs only the person's OK to use the green-screen clip; faster-whisper now gives the transcript |
| Demo C | Deferred | |
| M8 regression and Windows build | Deferred | |

## Next steps (updated 2026-11-25, after Demo A)
1. **Rebuild Demo A:**
   ```
   pnpm --filter @layerstage/mcp-server build
   C:\LayerStage\research\demo-a\build.cmd <new-folder-name>
   ```
   The inputs are in `C:\LayerStage\research\demo-a\`. Regenerate the voice and transcript with `voice.cmd`, and the music with `layerstage_extras.py music --seconds 25 --stinger 22`.
2. **Demo A polish:**
   - A circle revision through the review tools.
   - A side-by-side against `Downloads\Vertical Social Clips Trio 2026-11-19 21.15.mp4`. Make no "better than" claims without the numbers.
   - The export's 5 SFX that measure outside a frame are quiet ones under the music. Check them by ear.
3. **Demo B:** with the person's OK, run `speech_transcribe` (faster-whisper) on the green-screen avatar clip, chroma-key it, and build subshots and cut-ins over the continuous speech.
4. **Demo C:** a reference style transfer from `refs\editorial\videos\DeKZK_ZNbUN.mp4`, using `reference_profile`, then `rhythmFor`, then `planSubshots`.
5. Run `packages/mcp-server/test/mcp.test.ts` once, because the tool list changed. Then commit.

## Next steps, in order (original plan, mostly done)
1. **Wire the new modules.**
   - Barrels:
     - core: `export * from "./speech.ts";`
     - edits: `export * from "./semantic.ts";` and `export * from "./sound-design.ts";` (subshots is already exported)
     - engine: `export * from "./speech.ts";`, `export * from "./sound-library.ts";` and `export * from "./earshot.ts";`
   - Switch the relative cross-package imports to package imports:
     - `edits/src/semantic.ts:11`
     - `engine/src/speech.ts:29`
     - `engine/src/sound-library.ts:24`
     - `engine/src/earshot.ts:18`
     - `mcp-server/src/sound-tools.ts:20-22`
     - `mcp-server/src/speech-tools.ts:22-25`
     - optionally `engine/test/sound-library.test.ts:15` and `edits/test/semantic.test.ts:2`
   - `@layerstage/edits` is only a devDependency of engine. Use `import type`, or move it to dependencies.
   - In `packages/mcp-server/src/tools.ts`, next to `registerReviewTools(server, { current, actor })` (about line 1625):
     - Call `registerSpeechTools(server, { current })` and `registerSoundTools(server, { current })`.
     - Add `SPEECH_INSTRUCTIONS` and `SOUND_INSTRUCTIONS` wherever `REVIEW_INSTRUCTIONS` is used.
   - Paths outside the project must be in `LAYERSTAGE_IMPORT_DIRS`, or passed as `folders`.
2. **Finish motion kit v2.** It is already built to the spec below. Look at the demo sheet, fix what looks weak, and make `productionWorkspace` copy the kit into scene folders.
   - Put it in `packages/engine/motion-kit/` (`motion.js` IIFE as `window.LSM`, `motion.css`, `catalog.json`, `README.md`, `demo/index.html`), plus `packages/engine/src/motion-kit.ts` (`MOTION_KIT_DIR`, `motionKitCatalog()`, `copyMotionKit(sceneDir)`, `copyKitFonts(sceneDir, files)`) and one test.
   - **Runtime:**
     - `LSM.scene({ duration, fonts, images, build(tl, stage) })` sets `window.layerstage = { duration, ready, seek }`.
     - A timeline with `to`, `set`, `stagger`, `keys` and `on`.
     - Props: transforms, opacity, filter (blur, brightness), clip-path inset/circle, strokeDashoffset, CSS vars.
     - Easings: including a closed-form spring and cubic-bezier.
     - A seeded rng and value noise.
   - **Components:** kineticText (slot, mask-up, blur-in, scale-pop, typewriter), wordHit, card3d, deviceFrame, cursor with clicks, typeOn, waveform with playhead, counter, progress, maskReveal, transition (whip, zoom-through, flash, iris), camera (punch-ins, seeded shake), lightSweep, grain, background, callout (SVG draw-on), chips, indexBadge, reframe 16:9→9:16, cutout (luma key on black), captionLine (karaoke), beatPulse.
   - **Rules:** all motion is computed in `seek(t)`. No CSS animations or transitions, no `Date`, no unseeded random, no network. Write original code: no GSAP or HyperFrames code.
   - Render the demo with `apps\desktop\node_modules\electron\dist\electron.exe apps\desktop --render-scene <req.json>` (see `SceneRenderRequest` in `apps/desktop/src/main/scene-render.ts`). Then look at a contact sheet.
   - Make `productionWorkspace` (in `packages/engine/src/production.ts`; that file is safe, unlike core's `production.ts`) or an MCP tool copy the kit into scene folders.
3. **Build the user caption route.**
   - Add a bundled local speech engine (see Product rule) with word timestamps, and decode audio through Web Audio.
   - Add a `speech_model_download` tool. It downloads only when called with `confirm: true` after the person agrees in chat, verifies the checksum, and saves to user data.
   - Add a Scribe provider that uses the person's own key.
   - Keep the FFmpeg whisper route as an extra for people whose FFmpeg has it.
4. **Get the Demo A audio.**
   - Use Codex after 2026-11-27 14:17 with `C:\LayerStage\research\demo-a\codex-audio-prompt.md` via `node C:\LayerStage\research\codex-task.mjs --prompt <file> --out <md>`. Or call ElevenLabs REST directly if the person sets `ELEVENLABS_API_KEY`. Never print the key.
   - Get the narration plus Scribe word timestamps plus a 26 s 120 BPM instrumental. About 7,544 credits are left; keep the spend under ~900.
4. **Build Demo A (1080x1920, 30 fps).**
   - Speech timeline from Scribe JSON → `groupCaptions` (native caption texts) → mentions and events → `planSubshots` (max hold 1.4 s at high energy) → `planSoundDesign` with the user library → HTML scenes built with the motion kit → `production_import` → export.
   - Then `visual_review` and one circle revision. Then `verifyRenderedSync`, and compare against `C:\Users\ashok\Downloads\Vertical Social Clips Trio 2026-11-19 21.15.mp4` (the person's own HyperFrames output).
   - Narration: "Editing used to take hours. These seven AI tools make it minutes. One: auto captions, timed to every word. Two: edit video by editing the text. Three: remove any background. Four: an AI voice in any language. Five: auto reframe for vertical. Six: B-roll that finds itself. Seven: cuts that land on the beat. Now you just direct."
   - Visuals: original animated demonstrations of each capability plus real licensed images (NASA images in `C:\LayerStage\research\nasa\`, with `provenance.json`). No brand logos or screenshots. Never call NASA photos AI-generated.
5. **Demo B:** the green-screen avatar clip `C:\Users\ashok\Downloads\ElevenLabs_2026-11-23T17_29_23_Bunty - Punchy Crisp and Reel 720x1280 261123-2308 green-screen.mp4` (62 s; chroma key gives the subject mask). It needs the person's OK plus a transcript. **Demo C:** reference `C:\LayerStage\research\refs\editorial\videos\DeKZK_ZNbUN.mp4` (reference-only).
6. Run only the new tests, per-package `tsc --noEmit`, and `packages/mcp-server/test/mcp.test.ts`. Then commit the new files (not the three protected ones) and push without force.

## Questions for the person
1. Local speech engine: transformers.js (one build for every OS, slower), or whisper.cpp (faster, per-OS builds)? The recommendation is transformers.js.
2. ElevenLabs for the demos: will the person add their key (Settings for users, an env var for the dev build script), or wait for the Codex reset on Nov 27?
3. Is the green-screen ElevenLabs avatar clip OK to use for Demo B?
4. Does the person have the rights to "SoFaygo Type Beat - LØRE.mp3", and is `Car3.mp3` an SFX? Neither is ever bundled.

Already decided: no Python or Earshot install, no manual model download on the dev machine. Large models go through the in-app opt-in download only.

## Windows gotchas
- PowerShell 5: use `;` instead of `&&`. `R` is an alias, so never name a helper `R`. There is no `Join-String`.
- Write UTF-8 without a BOM: `[IO.File]::WriteAllText(path, text, (New-Object Text.UTF8Encoding $false))`.
- Multi-line `str_replace` fails on CRLF files; anchor on single lines.
- The MCP SDK times out after 60 s by default; pass `{ timeout }`. Use `stderr: "inherit"` for spawned MCP servers.
- For a manually started MCP server, set `LAYERSTAGE_SCENE_RENDERER='["<abs electron.exe>","<abs apps/desktop>"]'`.
- Codex `exec` on Windows can't write files or run a shell. Use it only for MCP calls; Kiro writes the code.
