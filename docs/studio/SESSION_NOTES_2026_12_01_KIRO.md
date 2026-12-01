# Kiro session notes, 2026-12-01 (working file)

Picked up from Codex, which stopped at its usage limit. HEAD is 5f5e87c, the same as origin/main.

## What Codex left uncommitted
- `apps/desktop/src/main/project-service.ts`:
  - a preview epoch, so a stale project never warms the renderer;
  - prewarm on HTML scene selection;
  - prewarm for `creative_scene:*` provenance;
  - timing fields `bindingLookup` / `sourceLookup` / `serviceTotal`.
- `apps/desktop/test/preview-prewarm.test.ts` (new, 9 cases).
- `apps/desktop/e2e-electron/preview-performance.spec.ts`: an opt-in benchmark (`LAYERSTAGE_PREVIEW_PROFILE=1`).
- Evidence in `C:/LayerStage/research/preview-2026-12-01/`: before.json, after.json, screenshots, release-audit.json.

## Plan, in order
1. Verify Codex's preview change: compare before.json and after.json, run the unit test and the desktop typecheck, then commit if they're good.
2. Remaining work from CONTINUE_NEXT_2026_12_01.md:
   - The installer lifecycle can't be tested safely on this machine without replacing the working install. Record it as blocked unless a VM is available.
   - Quality: the person wants better outputs, specialist agents inside LayerStage, posters, and editable results.
3. Check what exists for agents and skills (studio-skills.ts, quality-director.ts) and for posters. Fill the gaps.
4. Keep the handoff current and commit by file name.

## Progress
- [x] Preview change verified. The prewarm tests pass (9/9), and the node, web and e2e typechecks pass. For e2e, `electron-vite/node` types were added to `tsconfig.e2e.json`, because the new unit test imports project-service.ts.

### Matched preview measurement
Codex's opt-in benchmark ran 3 trials per mode, each in a fresh Electron profile on the same project copy (sha cc60bc6a…).

| First usable frame (ms) | before | after |
|---|---|---|
| Prewarm requested | 756, 678, 677 (median 678) | 1389, 549, 506 (median 549) |
| Cold renderer (opened 12.75 s earlier) | 482, 501, 493 (median 493) | 595, 581, 537 (median 581) |

- **Prewarm now works.** `windowSetup` fell from 79-88 ms to 1.5-2 ms. Before the fix, Studio scenes carry `creative_scene:*` provenance, which the old check didn't match, so they were never prewarmed.
- **Outlier.** The first "after" prewarm trial (1389 ms) spent 732 ms in `pageLoad`, which looks like first-run disk cache. The other two took 40 ms.
- **Cold path.** It didn't change in code (only the ~5 ms `bindingLookup` timing was added), yet the median rose by 88 ms, mostly `windowSetup` and `encode`. With 3 trials this can't be told apart from machine variance. Re-measure with more trials before claiming anything for the cold path.
- **Not reproduced.** The historical 0.86 → 1.34 s cold-preview change was not reproduced in these matched runs: cold stays around 0.5-0.6 s.

- [x] Committed and pushed as e4c50ea.

## Next: Poster Studio (the gap found)
Posters are native layers (text, image, rect) in an `image` composition, but nothing designs them, `visual_review` is video-only, and there are no poster skills or tools.

Plan:
1. `packages/edits/src/poster-layouts.ts` (pure):
   - layouts: full-bleed overlay, hero top, split, type-only, editorial column, big stat;
   - text fitting through a measure callback;
   - output: native layer ops with tokens, so everything stays editable.
2. `packages/engine/src/poster.ts`: measures text with the real fonts (napi canvas), builds into a project, exports a PNG, and runs `posterReview`:
   - contrast of each text layer against the pixels behind it;
   - minimum text size;
   - safe margins;
   - text overlap;
   - text inside the canvas;
   - balance.
3. MCP `poster-tools.ts`: `poster_layouts`, `poster_build`, `poster_review`.
4. A "poster" skill in studio-skills.ts.
5. Proof: 3 posters from real NASA images plus 1 type-only, looked at.

### Poster Studio: built
- `packages/edits/src/poster-layouts.ts` (pure):
  - 6 layouts (full-bleed, hero-top, split, type-only, editorial, big-stat), 5 formats (4:5, 9:16, 1:1, 16:9, A4) and 5 themes;
  - `fitText` picks the largest size that wraps into the box, then evens the lines out and avoids a one-word last line;
  - the photo is placed at its own aspect so its focus box stays visible;
  - a small-accent colour and a call-to-action colour that pass WCAG 4.5:1;
  - every layer uses brand/font tokens, so the person can restyle it in one place.
- `packages/engine/src/poster.ts`:
  - `posterMeasure` uses the project's real font files;
  - `buildPoster` (fonts + composition → native layers → PNG → review);
  - `posterReview` renders the poster with the text hidden, then measures each line box: WCAG contrast at the 10th/90th luminance percentiles, size, margins, overlap, outside the canvas, and text coverage.
- MCP `poster-tools.ts`: `poster_layouts`, `poster_build`, `poster_review`, registered in tools.ts with POSTER_INSTRUCTIONS.
- New "Poster Designer" skill in studio-skills.ts (12 skills now).
- Tests: poster-layouts 6/6, studio-skills 10/10.
- Proof: `scripts/poster-proof/run.ts` → `C:/LayerStage/Studio-Proof/poster-proof-v2` (5 posters, strip.jpg).
  - v1 found contrast failures in 3 of 5: accent kickers and CTAs (3.27 to 4.31:1), plus credits 21 px from the edge.
  - v2 adds readable accent/CTA tokens, a scrim placed relative to the text block, and lifted credits. All 5 pass: minimum contrast 4.58 to 8.08, no findings.
  - I looked at the strip: real NASA photos, credits shown, text fitted with no overflow.

## Round 2 (person's request, 2026-12-01 evening)
1. Install the newest version on this PC and remove the previous one (the person asked for this explicitly). Keep the user data, projects and old installers.
2. Keep the two modes separate:
   - **AI Creative Studio** generates the video itself with agents (images, SFX, fonts, colours, speech, cuts, B-roll, motion), reviews and corrects itself, asks the person questions when unsure, and is revised by circle + prompt (not layer editing).
   - **Normal editor** makes editable videos with tools.
3. Review and correct everywhere.
4. Posters must look professional and less "AI": add open-licence poster stills/photos, more layouts and tools, and Canva-like editing.

Progress:
- [ ] Build an installer from HEAD as 4.5.3, uninstall 4.5.1, install 4.5.3, launch-check it

### Round 2 results
- **Installed on this PC:** 4.5.3 replaced 4.5.1, and 4.5.4 follows with this round's work.
  - 4.5.1 had no registered uninstaller, so its folder was moved to `C:/LayerStage/backups/LayerStage-4.5.1-app` as a rollback copy.
  - User data was backed up to `C:/LayerStage/backups/userdata-before-4.5.3-*`.
  - 4.5.3 installed silently, registered "LayerStage 4.5.3" with an uninstaller, opened its window, and the Start menu shortcut points to it.
- **Single-instance lock:** the desktop app now takes one, so a second launch focuses the open window instead of starting a second editor on the same profile.
- **`ff4fe5d` Open-licence photos:** `media_search` / `media_fetch` (engine `open-media.ts`).
  - Sources: Openverse, Wikimedia Commons and NASA, all keyless.
  - Only licences that allow commercial use and changes (CC0, PDM, NASA, CC BY; BY-SA on request). Logos and insignia are skipped.
  - Ids are re-resolved through the source's own API; downloads are https and public hosts only, capped at 30 MB; JPEG/PNG/WebP, stored at 2560 px or less.
  - Provenance goes to `creative/media-provenance.json`. 4 unit tests (fake fetch); a live smoke fetched one image from each source.
- **`bb3f81f` Poster Studio upgrade:**
  - 4 new layouts (magazine, duotone, swiss, collage) and 6 font pairings.
  - The build self-corrects legibility: it measures, then rebuilds with darker scrims, then soft boxes behind small text, at most 2 corrections.
  - The Poster skill and the Studio job prompt use real open photos and ask one question when a meaning-changing choice is unclear.
  - Proof `C:/LayerStage/Studio-Proof/poster-open-v5/strip.jpg`: 6 posters from live Commons, Openverse and NASA photos. All pass, and one self-corrected from 1.75:1 to 8.08:1.

### Still open
- Canva-like editing in the UI: poster templates on Home's "New poster", and a brand-colour/font panel for the tokens. Not started; it needs a UI decision from the person.
- AI Studio circle + prompt revision exists (review tools). A wider test across real briefs is not done.
- Ranking open-media search results by relevance is basic (the source's own order). Previews must still be looked at.
## Round 3 (person's request): posters in both modes
- **AI Creative Studio, video AND image (poster):**
  - The output is finished, not layer-editable. The agent analyses the prompt, finds real photos, designs professionally, and reviews itself.
  - The person revises by circle + prompt, the same for posters as for video.
  - The agent asks a question only when something important is unclear.
- **Normal editor (editable):**
  - "New poster" offers templates (the Poster Studio layouts).
  - A brand panel (colours/fonts tokens) if easy.
  - The agent in chat uses the same tools.
- The person will test manually with Codex connected, so the in-app wiring must work end to end.
### Round 3 results
- **Editable poster templates:**
  - 10 templates on Home ("Poster templates", real rendered thumbnails, a format picker) build a poster of native layers through `NewProjectRequest.template`.
  - Sample photos: 4 CC0, PDM and NASA photos in `packages/engine/poster-templates` (shipped as an extraResource).
  - The layers are marked as the person's own (authored provenance).
  - Proof: `scripts/poster-proof/templates.ts`. All 40 builds (10 templates x 4 formats) have 0 problems.
  - Wide formats switch hero-top and editorial to split.
- **Brand panel:** the existing Brand kit now shows plain names (Text, Background, Accent, Button...). On Poster Studio posters, changing text, background or accent recomputes the accent-text and button colours (WCAG 4.5:1). An Electron test covers a template opening and a brand change.
- **AI Creative Studio poster:**
  - The image output now gets a finished-poster brief (`studio-poster.ts`): one message, ask only when a fact the poster must state is missing, real photos via media_search, `poster_build`, `render_preview` plus `poster_review`, at most 3 revision rounds.
  - Circled comments on posters are sent as `poster_revise` with comment_id. `poster_revise` rebuilds from the saved spec (`creative/posters/<id>.json`), measures, corrects legibility and resolves the comment. MCP test: build → comment → revise → resolved.
- **Not done:**
  - Approval-required comments: `poster_revise` applies directly (undoable) and does not create an approval proposal.
  - The real Codex end-to-end Studio poster run is for the person to test manually.
## Round 4 (person's 11-point brief): one coherent workflow
Order of work:
1. Evidence first: today's screenshots in `C:/Users/ashok/Pictures/Screenshots` and the `studio-video-2` project/exports.
2. Media-type routing (4): Studio Production never turns a poster or image into a video; the type is visible before generation.
3. Task state (6, 7, 11): one authoritative state (queued, working, reviewing, waiting for approval, completed, cancelled, failed); no "completed" while work runs; the reviewer is bounded and never exports; export needs explicit approval; an activity panel shows stages, providers and changes.
4. Agent lock (5): lock editing during agent turns and unlock on finish, cancel or failure.
5. Poster canvas vision (1), reference-driven posters (2), briefing questions (3).
6. Providers (8): ElevenLabs voice and Whisper captions, the active provider shown, no silent fallback.
7. Studio is fully generative (9): no editable text unless asked.
8. Circle frame (10).
9. Layout/alignment bugs from the screenshots.
10. End-to-end tests.
### Round 4 evidence (the person's screenshots and exports)
- **Routing (4):** chat "Pro production" in a poster project produced a 16:9 video "Riverside / Fresh Saturday" (screenshot 174309). `AgentPanel.onSend` in pro mode always calls `sendPro` (video).
- **Studio poster (9):** it was built as editable layers with AI badges (171017, 173427); the person wants finished, non-editable output. The first Studio poster left half the canvas empty (163629).
- **Reference poster (2):** "THE EDGE" (huge orange type over a full photo) produced a swiss layout (173427); the reference was not followed.
- **Status (6):** "Completed · 20 steps · 2 failed" and "No changes to the project in this reply" were shown while work continued; "Production cancelled" appeared mid-work.
- **Layout:**
  - The zoom chip overlaps the canvas top-right.
  - The viewer footer (ratio + Full screen) is cut off or overlaps the transport.
  - Left tabs are truncated ("Captior").
  - The Layers header is clipped in the studio.
- **Exports the person disliked:**
  - `untitled-video-6` "3 tips": static text cards, 1 photo.
  - `studio-video-2` solar 16:9: pale, small, nearly static diagrams, 577 kb/s.

### Round 4 results
- `9b7f84e`: routing, agent lock and Stop, honest turn status, no export during a Pro job, bounded Quality Director passes, provider-aware prompts, poster canvas vision (`poster_inspect`, images in `poster_build`/`poster_revise`), `poster_reference` analysis, the big-type layout, flat Studio posters, questions first.
- Round 4b:
  - Circle Frame (schema, patch, evaluate, paint, Inspector Frame section, Shapes → Frames).
  - The `ProductionStages` panel and the "Will make" chip.
  - Layout fixes: the canvas keeps clear of the zoom chip, the transport wraps when narrow, the filter chips wrap, modal padding, and an accent block in the swiss layout without a photo.
  - Pro prompt: no native titles; the look-and-motion rule.
- Screenshots 175010–180832 were viewed. New findings:
  - The delete dialog had no padding (fixed).
  - The viewer footer slid under the timeline with the Inspector open (fixed).
  - Codex's solar job still used native AI text labels. The prompt now forbids them, except captions.
- Tests:
  - core 30, edits 19, engine 20 + media-frame 6, MCP 17, desktop unit 55.
  - Browser e2e 35, including the new circle frame test, run against a fresh web build. `vite preview` serves the built bundle, so rebuild with `vite build --config vite.web.config.ts` before running e2e.
  - Typechecks are clean.
