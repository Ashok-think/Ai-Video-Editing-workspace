# LayerStage 4.5.2 — readable stories and measured audio

Verified implementation milestone after `0cd0263`, recorded on 2026-12-01. The installed app,
previous installers and user projects are preserved. Home and the right-hand
Layer Editor chat have no source changes in this milestone.

## What changed

- **Creation screen:** a larger creative brief, separate production settings,
  editable starting directions and original SVG artwork. Selecting a direction
  preserves an existing draft. Real Codex model/reasoning controls remain connected
  to the provider catalogue.
- **Captions:** readable clauses can cross adjacent picture cuts. Native onset
  boundaries that include a breathing pause no longer force an orphan final word.
  Article-led continuations receive a small split penalty; this is an English
  heuristic, not a grammatical parser. Actual bundled-font fitting still applies.
- **Scene handovers:** established first frames for the relevant templates,
  corrected image focal boxes and shared credit clipping, speech-led picture
  changes, and optional music markers. Native caption chunks are omitted from
  source scenes that do not consume them, preserving useful render caches.
- **HTML/SVG text evidence:** bounded real Chromium glyph/layout inspections at
  opening, closing, handover and uniform sample frames. Evidence follows the actual
  video hash through import, cache, rerender and undo. Missing, stale, truncated,
  failed or uncovered trimmed evidence cannot count as a clean review.
- **Beat assets:** `studio_asset_plan` saves ranked metadata reasons, purpose,
  source intervals, focal crops and protected choices. Saved image choices feed
  matching reel segments. Explicit choices take precedence. Changed file hashes,
  reference-only media and identical-content aliases are rejected, including
  references attached to unfinished creative jobs. The planner does not infer
  image meaning or ownership from pixels.
- **Portable speech:** Windows desktop voices with native onset events and JSON
  stdin; optional verified whisper.cpp/tiny.en installation through `speech_setup`.
  No Python or additional API account is required for these Windows x64 routes.
  Downloads require explicit consent, fixed byte counts and SHA-256 verification.
  Language-aware transcription preserves configured-model priority and reports
  provider failures. Non-English/auto requests never silently use tiny.en.
- **Original visual vocabulary:** `editorial-frame` and `diagram-flow`, bringing
  the editable source registry to 17 techniques. No proprietary competitor styles
  or paid packages were incorporated.
- **Audio:** measured speech-window music gain replaces the constant volume.
  Conservative common gain on this production's native tracks uses actual
  loudness, true-peak headroom and editable-volume limits. It is revision checked,
  undoable and remeasured; source files, timing and relative balances stay intact.
  Clipping inspection now uses unclamped physical stereo channels, correcting
  false positives from the earlier mono downmix. Fast `reviews:false` builds keep
  their existing opt-out semantics.

## Actual evidence

Local evidence is under
`C:\LayerStage\research\studio-next-2026-11-30\` (the work began on November 30).

- `product-proof/index.html`: original r12, corrected r22 and mastered r23 videos,
  actual exported frames and full quality requests.
- Final r23: 12 s, 1080×1920, 30 fps, H.264 CRF 18; 3 source-backed visual clips,
  3 native captions and 5 separate audio tracks. Quality Director reports zero
  requests, including 36 sampled DOM frames across 3 complete scenes.
- Native PCM measures **−15.9 LUFS / −1.4 dBTP**. The encoded MP4 independently
  measures **−16.0 LUFS / −1.5 dBTP**. Music measures **10.00 dB below narration**.
  The common mastering factor is **1.202264 (+1.60 dB)**.
- `native-editability.json`: editing all audio clips, applying the inverse,
  reopening and verifying exact composition restoration.
- `video-only-identity.json`: corrected r22 and mastered r23 H.264 packet payloads
  are byte-identical; the final mastering revision changed only native audio.
- `codex-catalog.json`, `codex-turns.json`, `creative-studio-models.png` and
  `chat-models.png`: the real authenticated catalogue, Astra/low followed by
  Sol/medium in the same session, and accepted active request selections.
- `manual-*`: real Electron edit/undo/redo/save/reopen and PNG/MP4 exports.
- `new-techniques/`: two original 4 s render proofs, deterministic seek checks and
  bounded text inspections. Both rendered 96/96 frames with no DOM findings.

## Limits and interpretation

DOM inspection cannot read text baked into canvas, video or raster images; it
samples at most 12 frames per scene and does not establish arbitrary occlusion or
perceptual contrast. Small text and overlap checks are explicitly heuristic.
Source-backed scene containers and their exposed parameters remain editable;
rendered pixels are not represented as independent native layers.

The optional managed transcription package is initially Windows x64 and English
tiny.en. Transcripts, especially names, need review. Other languages can use a
suitable configured model, an existing provider or measured imported alignment.

The 41 s first build and 79.8 s revision observed during concurrent work are not
matched performance benchmarks. One unchanged diagram scene reused its cache at
0 ms; the mastering-only final revision performed no HTML renders. The historical
0.86→1.34 s cold-preview regression has not been reproduced in a matched test here.
No general speed or creative-superiority claim follows from these figures.

The earlier research remains in `ORION_FOLLOWUP_2026_11_29.md` and the local
`research/ecosystem-2026-11-29/index.html`. Orion's public documentation was studied;
no authenticated paid Orion package was available or copied.

## Final checks and Windows candidate

- Full unit suite: **487 passed / 3 skipped**, with serial media integration files
  to avoid FFmpeg worker-pool contention. Subsequent affected checks passed:
  Studio reel 19, mastering 8, MCP schema 5 and real MCP tool-catalogue 1.
- Full typecheck passed, including desktop and proof scripts.
- Full browser suite: **79 passed / 2 skipped**. Home and editor chat were verified
  in place; choosing a Studio direction preserves a written brief.
- Authenticated Codex switching: **1 passed**, with real accepted selections.
- Development Electron manual-edit workflow: **1 passed**.
- Final **packaged Windows 4.5.2** manual-edit workflow: **1 passed** in 21.9 s,
  exercising opening, editing, undo/redo, saving, reopening and PNG/MP4 exports.
  Its isolated projects are separate from the installed application and user work.
- NSIS build completed in
  `C:/LayerStage/research/studio-next-2026-12-01/release-4.5.2-final`.
  Installer: **138,994,632 bytes**. Hashes, signature state and exact test scope:
  `../packaged-smoke/release-receipt.json` beside that release directory.
- The application and installer are unsigned. Unlike the earlier 4.5.1 candidate,
  this final unpacked application launched successfully on this computer. The
  NSIS install/uninstall lifecycle and another-machine signing acceptance were
  **not** tested. No installed app was replaced and no update was published.

The final build reused the already installed, pinned Electron45.3.2 distribution
through electron-builder's supported `electronDist` option after a duplicate
download stalled. No Windows security settings or executable-launch barriers were
bypassed. The actual installed ASAR metadata was checked: it reports **4.5.1**;
the earlier 4.5.0 assumption was stale. Its complete folder is preserved.

## Comparison-led refinement and cleanup

The actual public HyperFrames CLI comparison is in
`research/studio-next-2026-11-30/hyperframes-comparison/index.html`: matched media,
reference, duration/aspect/fps/CRF; both actual videos and paired decoded frames.
It compares agent-authored public-tool compositions, not the hosted AI planner.
Native audio mixing differs despite identical track gains; original and explicitly
volume-matched playback versions are labelled separately. No winner is claimed.

It identified a meaningful LayerStage weakness: an overly small UI inset and
animated grain. Added optional bounded `look.grain` and editorial `framing`
parameters, with backward-compatible defaults and existing editable scene controls.
Zero grain skips the grain layer entirely; detail mode fits the supplied focus
inside the dominant source panel. This uses real imagery rather than more effects.

Separate proof: `research/studio-next-2026-12-01/product-proof-detail/index.html`.
The controlled same-focus first-scene comparison rendered only 122 frames,
with 12 clean DOM samples and five passing focal-containment samples. Software
Chromium random-access seeks matched exactly. The scene was 16,208,253 bytes before
and 1,115,236 after; this reflects changed composition/texture entropy and is **not**
an encoder-efficiency claim. Raster focus choices still need actual visual review.
The original full r23 video and HyperFrames baseline remain unchanged.

A separately labelled corrected-focus variant is also complete at
`product-proof-detail-corrected/index.html` beside the first scene proof. It changes
the source focus to `[14,18.75,61,36]` so the full brief heading and both prompt lines
are visible. It passed the same DOM, focal and software-seek checks, keeps identical
source-image and mastered-audio bytes, and is 1,132,790 raw scene bytes. This crop
result is distinct from the controlled same-focus comparison above.

Cleanup recycled seven audited obsolete compiled/icon-cache folders plus the
redundant older 4.5.2 unpacked build after the final application smoke passed:
**479,131,055 logical bytes (about457MiB)**. The earlier installer, installed app,
only discovered prior 4.5.1 rollback payload, source, projects, models and proof
assets remain. The Recycle Bin was **not emptied**; these are recoverable moves,
not a claim of reclaimed physical disk space. Receipts and bin verification are
in the November30 evidence folder (`cleanup-*-Dec1.json`).
