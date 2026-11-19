# HyperFrames architecture, mapped to LayerStage

Date: 2026-11-19. Scope: the seven questions in the brief, answered from the public HyperFrames source, REA static analysis and permitted observation of the installed HyperFrames desktop app, then mapped to LayerStage packages with a build decision per feature. The proof that was built from it is described at the end.

## Sources and method

| Source | What was used | Limits |
|---|---|---|
| Public repository `heygen-com/hyperframes`, Apache-2.0, shallow clone of commit `6bd0b5d870ef197b1ff6d3d50d17944444c31a8f` at `C:\LayerStage\research\hyperframes` (outside this repository) | Read with `git grep` and the files themselves. Paths below are relative to that repository | Git LFS test videos not fetched |
| REA 6.9.0 (`rea-agents`, MIT) | `rea analyze-javascript-application` on `packages/studio` and `packages/studio-server`; `rea trace-application-feature` on selected modules and route strings. Evidence files are in `C:\LayerStage\research\rea-evidence\` | Static analysis only. REA labels every route and edge as an inferred candidate, not proof of runtime reachability. Vite's extension-less imports came back `not-found`, so some import edges did not resolve |
| Installed HyperFrames Studio desktop app (v0.1.0, build `b1123`, Electron 44) | Only files the app wrote into the user's own project folder (`~/.hyperframes-studio/<project>/`, its `.hyperframes/` state) and the app's plain build metadata (`resources/build.json`, `LICENSE`) | **Not done:** no ASAR extraction or static analysis of the app's bundled code, no debugger or CDP attachment, no reading of `account.bin`, `*.key`, tokens, session storage or other credential files, no network capture. The desktop shell is not in the public repository, so its code was treated as non-public |

No HyperFrames code or assets were copied into LayerStage. Everything below was implemented independently from the described behaviour.

### REA setup (what changed on this computer)

- `npx rea-agents setup --client kiro` is rejected by the published release 6.9.0. REA's docs say Kiro needs "a release after 6.9.0". REA was therefore registered for **Claude Code**, which is installed and supported.
- First `rea setup --client claude_code --dry-run --json` was reviewed. It planned two actions:
  1. add `mcpServers.rea` to `C:\Users\ashok\.claude.json`, preserving the rest;
  2. install the skill to `C:\Users\ashok\.claude\skills\reverse-engineer-anything`.

  No provider environment variables, no Hopper. After the review, `npm install --global rea-agents@6.9.0` and `rea setup --client claude_code --yes` were run.
- Backups: `C:\Users\ashok\.claude.json.pre-rea-<timestamp>.bak` (made by hand before setup) and `C:\Users\ashok\.claude.json.rea.backup` (made by REA).
- Verification: `claude mcp list` shows `rea: ... rea.mjs mcp - Connected`. The npm install blocked Frida's install script. Frida is only needed for dynamic instrumentation, which was not used.
- To undo: `claude mcp remove --scope user rea`, then delete `~/.claude/skills/reverse-engineer-anything`, then `npm uninstall -g rea-agents`.

## 1. How agents make visually complex videos instead of repetitive title cards

**Confirmed (source).** HyperFrames does this mostly with written craft rules, plus a review loop that measures what code can measure.

- **Story first.** The agent writes several storylines with different devices and forms before any visuals (`skills/hyperframes/SKILL.md:48`, `skills/hyperframes/references/story.md:17-57`).
- **SPEC.md.** A spec with GOAL, LOOK, OBJECTS, MOTION, SHOTS, BANNED and QA lines turns adjectives into numbers (`references/spec.md:11-48`).
- **BANNED list.** It names generated-looking defaults and grows after every film (`references/spec.md:50-64`).
- **Motion rules.** Pick eases by role and vary entrances within a film. Use 3 to 5 transition kinds, with at most a third of seams as hard cuts (`references/motion.md:10-42`).
- **Layered scenes.** Each scene is a sub-composition mounted through `data-composition-src` (`references/format.md:7-37`).
- **Catalog.** A searchable catalog of about 210 blocks and 238 components, each with a typed `registry-item.json` (`registry/`, `skills/hyperframes-registry/SKILL.md:16-55`).
- **Craft checks in `check`.** `dead_stretch` (over 3 s unchanged), `line_unread` (hold 0.5 s + 0.3 s per word), `first_frame_empty` and `film_silent` (`packages/cli/src/utils/craftAudit.ts:9-28,122-200`). Optional motion assertions live in `packages/cli/src/utils/motionAudit.ts:87`.
- **Snapshot review.** `snapshot --review` writes beat, seam and phone sheets for an agent or sub-agent to review (`packages/cli/src/commands/snapshotReview.ts:10-20`).

**Confirmed (behaviour).** The installed app's agent run (`.hyperframes/agent-runs.jsonl`, `app-history.jsonl`) shows the person's prompt carrying "moment" references from a hosted library. Each has an `id` and a `role` (hook, proof, turn, cta). `mechanic` lists entries such as `stagger`, `morph`, `kinetic_type` and `camera_push`, and `why` gives the reasoning. Each also has a source film credit and a `bundle` with a sha256. The agent's reply says it "Drew on M1024 ... M944 ...".

**Not verified.**
- No code-level detector for repeated entrances or layouts was found in `packages/cli` or `packages/lint`.
- The contents of the hosted "moments" bundles and Pro style templates were not fetched.

**LayerStage mapping.**

| HyperFrames mechanism | LayerStage today | Decision | Done here |
|---|---|---|---|
| Craft rules, BANNED list | `@layerstage/edits` `director-notes.ts` (`DIRECTOR_PLAYBOOK`) in MCP instructions | Independent | Kept |
| Layout and motion vocabulary | `edits/direct.ts` (`buildDirectedVideo`: roles, shapes, In/Out/Loop presets, transitions) | Independent | Reused |
| Varied layouts per scene | none | **Implement independently** | `edits/reference-plan.ts`: six layout recipes (hero, split block, card, stripes, ring, call to action). Neighbouring scenes never share a layout, entrance or transition |
| `check` craft audit | `engine/qa.ts` `reviewComposition` (rendered frames) | Independent | `auditVariety` in `reference-plan.ts`: repeated layout, transition or entrance, text unread, dead stretch over 3 s (thresholds chosen to match the published reading rule) |
| Block catalog | Templates, looks, motion presets | Possible licensed reuse later: the catalog source is Apache-2.0, but many blocks carry other licences (GSAP Standard Licence, OFL fonts, Pixabay SFX, shader MIT notices), so each block needs its own check | Not done |

## 2. How generated scenes stay editable

**Confirmed (source).**
- **HTML is the source.** Timing and tracks are HTML attributes; Studio edits rewrite the file (`packages/core/src/generators/hyperframes.ts:512-520`).
- **Stable `data-hf-id`.** It is a 32-bit FNV-1a hash of the tag, the sorted attributes and the element's own text. Ids already in the source are pinned and never re-minted (`packages/parsers/src/hfIdAssignment.ts:14-33,158-168`). They are written to disk on the first saved edit (`packages/studio-server/src/helpers/hfIdPersist.ts:107-136`).
- **Write-back.** `POST /projects/:id/file-mutations/patch-element/*` resolves the element by hfId, then id, then selector, and retries on version conflicts (`packages/studio-server/src/routes/files.ts:3450-3531`, `helpers/sourceMutation.ts:143-180`). Raw `PUT` requires `If-Match` (`files.ts:2946-2992`).

**REA evidence.** Tracing the string `/projects/:id/file-mutations/patch-element/*` reached 133 nodes. Resolved import edges run from `files.ts` to `sourceMutation.ts` (`patchElementInHtml`, `splitElementInHtml`, `wrapElementsInHtml`). Output: `rea-evidence/trace-studio-server-patch-element-route.json`.

**Confirmed (behaviour).** In the app's project, `index.html` elements carry `data-hf-id` values such as `hf-clip1` and `hf-sumn`. `.hyperframes/hf-ids-stamped.json` records a hash per file, and `element-map.txt` lists the element tree with ids.

**LayerStage mapping.** LayerStage already has the stronger form of this: declarative `project.json` with project-unique `node_id`s, edited only through the validated patch engine (`core/patch.ts`, `engine/store.ts`). There is no HTML to re-identify. **Decision: keep the native model.** No adapter is needed for editing. A HyperFrames HTML importer would be an adapter later; `docs/ARCHITECTURE.md` already lists it as intentionally missing.

## 3. How users select, circle and comment on an element at a frame

**Confirmed (source).**
- **Picker.** The runtime picker in `packages/core/src/runtime/picker.ts:252-277,362-419` hit-tests with `elementsFromPoint` and a "draws here" filter. Its payload (`inline-scripts/pickerApi.ts:8-18`) has **no time field**.
- **Selection time.** Studio reads the playhead (`usePlayerStore.getState().currentTime`) when the selection changes (`packages/studio/src/hooks/useStudioSelectionPublisher.ts:51-64`).
- **Marquee and crop.** A marquee multi-select exists (`marqueeCommit.ts`). `cropRect` is the crop-handle rectangle, not a comment region (`components/editor/domEditOverlayCrop.ts:23-38`).
- **No freehand tool.** No circle, lasso, pen or annotation tool was found in the public `studio`, `core` or `player` source.

**Confirmed (behaviour, schema only).** Each record in the app's `agent-runs.jsonl` has fields `target`, `kind`, `before`, `was`, `after`, `cropRect`, `mark` (`{"kind":"none","points":[]}`), `playhead`, `sentFrom` and `instruction`. So the desktop app's request format has room for a drawn mark with points, a crop rectangle and a playhead.

**Not verified.**
- What mark kinds the app supports, and how it resolves a mark to elements. The only recorded run has `mark.kind = "none"`, and the code is not public.
- No circle was drawn in the app for this study, because driving its UI would have required automation of a non-public program.

**LayerStage mapping and decision: implement independently.**
- `@layerstage/core` `review.ts`:
  - `ReviewMark` (circle, freehand or box; points in stage pixels) and `ReviewComment` (composition, tick, mark, text, author, base revision, targets, status, resolution).
  - `resolveMarkTargets` evaluates the display list at the exact tick. It scores each visible layer by how much of its box is inside the mark and penalises full-frame backgrounds.
- `@layerstage/engine` `reviews.ts`: `ReviewStore` saves to `reviews/comments.json` next to the project, never inside `project.json`.
- Desktop: `apps/desktop/src/renderer/src/components/FrameComments.tsx` adds a **Comment** tool to the viewer. You draw a loop, see which layers it resolved to (you can untick or tick candidates), type the comment, then **Save** or **Ask agent**. The overlay only exists while the tool is on, so the Layer Editor's select, move, resize and rotate handling is unchanged (`e2e/comments.spec.ts` checks both).
- IPC: `addComment` and `listComments` run through `shared/api.ts`, `preload`, `main/index.ts` and `project-service.ts`. The browser build has an in-memory version.

## 4. How the agent receives that context and makes a targeted revision

**Confirmed (source).**
- **Prompt builder.** `buildElementAgentPrompt` writes "HyperFrames element edit request v1" (`packages/studio/src/components/editor/domEditingAgentPrompt.ts:93-152`). It contains the composition, playback time, source file, DOM id, selector, bounds, text fields, inline and computed styles, the timeline block, the target HTML snippet, and **guardrail text** ("Make a targeted change to this element only ...", lines 29-36).
- **Delivery.** `useAskAgentModal` **copies the prompt to the clipboard** (`packages/studio/src/hooks/useAskAgentModal.ts:89-117`). Agents can also pull the selection with `hyperframes preview --selection/--context` (`packages/cli/src/commands/preview.ts`), or use 12 WebMCP tools registered in the page (`packages/studio/src/webmcp/useStudioAgentTools.ts:144-263`).
- **No enforcement.** Nothing in the public code checks that an agent's edit stayed on the target. The guardrails are text.

**REA evidence.** Tracing `src/hooks/useAskAgentModal.ts` found 31 nodes and 39 edges. Its imports are `buildElementAgentPrompt`, `formatTimelineBlock`, `readTagSnippetByTarget`, `copyTextToClipboard`, `studioApiFetch` and `usePlayerStore`. Output: `rea-evidence/trace-q4-useAskAgentModal.json`.

**Not verified.** How the desktop app passes `target`, `mark` and `playhead` to its agent ("Framey"). That code is not public.

**LayerStage mapping and decision: implement independently, with enforcement.**
- `buildEditRequest` (core) produces `layerstage.edit-request` v1 containing:
  - the instruction, and the frame (tick, seconds, timecode, frame number);
  - the circled area;
  - the target layers, with their stored node JSON and their box *at that frame*;
  - every other layer on screen, as context;
  - the scope, guardrails, and the same request as prompt text.
- `checkPatchScope` (core) **rejects** any operation outside the scope before anything is written:
  - other layers;
  - shared copy used elsewhere;
  - brand tokens;
  - composition, project or asset-removal operations.
- MCP tools (`packages/mcp-server/src/review-tools.ts`):
  - `review_comments` lists open comments as edit requests;
  - `review_frame` shows the frame with the mark drawn on it;
  - `review_comment_add` adds a comment;
  - `review_apply` checks scope, applies one revision-checked patch, checks the diff against the scope again, marks the comment resolved, and runs `verifyPreserved`.
- `verifyPreserved` (engine) renders both revisions with the target layers hidden and compares every frame byte for byte. It also compares the audio clip list.
- In the desktop app, **Ask agent** sends a short message to the chat agent (ACP). The agent then reads the full request over MCP; nothing goes through the clipboard.

## 5. How compositions, transitions, effects, music, SFX and narration are organised

**Confirmed (source).**
- **Clip attributes.** Clips are elements with `class="clip"`, `data-start` and `data-duration`. `data-track-index` is a Studio lane, and paint order comes from z-index (`skills/hyperframes/SKILL.md:22`). Media attributes include `data-media-start`, `data-volume`, `data-fade-in/out` and `data-playback-rate` (`references/format.md:74-95`).
- **Audio mix.** Per track: `atrim → volume → afade → adelay`. Volume automation becomes a piecewise expression, then `amix ... normalize=0`. Peaks are limited afterwards (`packages/engine/src/services/audioMixer.ts:364-374,959`, `packages/producer/src/services/render/stages/audioStage.ts`).
- **Shader transitions.** WebGL, pre-capturing both scenes (`packages/shader-transitions/README.md`).
- **Sound rules.** "The voice is the clock". The music bed sits around 0.14 under narration. SFX only play with a visible cause (`skills/hyperframes/references/sound.md`).
- **Captions.** Driven by word timings from TTS or transcription (`skills/media-use/audio/references/tts-to-captions.md`).

**Confirmed (behaviour).** The app's `index.html` puts scene hosts on track 1 (`data-track-kind="graphics"`, `data-composition-src="compositions/clipN.html"`), music on track 2 (`data-volume 0.5`, `data-fade-out 0.6`) and SFX on tracks 3 and 4. The SFX are pop, impact-bass, whoosh-short, typing, click and sparkle from the bundled set; their `CREDITS.md` names the Pixabay Content License.

**LayerStage mapping.**
- Compositions with nodes and `timing` already cover this.
- Audio: `audio` nodes with role music, sfx or voice, gain and fades. `audioClips` is shared by the WebAudio preview and the FFmpeg mix (`core/media.ts`, `engine/export.ts`), so the preview and the export apply the same gain rules. HyperFrames uses separate paths for preview and render.
- Transitions are overlay layers and motion presets (`edits/direct.ts`). SFX are bundled CC0 sounds (`packages/sfx`).
- **Decision: reuse what exists.** The proof uses all of it: the music bed, Windows-voice narration on a `voice` track, and SFX placed automatically on transitions.
- Shader transitions and volume automation are possible later work. The Apache-2.0 shader code could be ported, but LayerStage's renderer is Canvas 2D or Skia, so it would need an adapter.

## 6. How reference-video analysis feeds production

**Confirmed (source).** There are three routes.

1. **`reverse` (Pro).**
   - Measure the video: cuts, frames, look, energy and faces (`packages/cli/src/commands/measure.ts:16-37`, `measure/cuts.ts`, `measure/look.ts`).
   - Rebuild it as layers.
   - Verify with SSIM `diff` (`measure/diff.ts`).
2. **Style-sampling templates** pulled from HeyGen (`skills/style-sampling`).
3. **"Grammar only".** Shot lengths, entrances, transitions, palette roles and type scale go into SPEC.md; a reference's content is never used (`references/look.md:23`, `references/motion.md:72`).

**Confirmed (behaviour).** The desktop app sends hosted "moment" references (role, mechanic, why), as described in section 1.

**Not verified.** Server-side `reverse start` and the template contents.

**LayerStage mapping and decision.**
- Already present: `engine/analyze.ts` (shots, cuts, brightness, contrast, saturation, warmth, motion, beats) and `engine/reference.ts` `fingerprintFrom`.
- Added, independently:
  - `extractPalette` (main colours with share, luma and saturation);
  - `planFromReference`, which turns the measurements into a varied shot list. Scene lengths follow the reference's shot pattern in order, scaled to the target length and held long enough to read. Transitions are chosen by cut rate, the palette is split into roles with WCAG contrast at least 4.5:1, a look is picked from saturation and warmth, and loops from motion. **Every choice is returned with the measurement behind it.**
  - MCP tools `reference_analyze` and `video_from_reference`.
- Only numbers are taken from the reference. Its frames and sound are never placed in the video.

## 7. Previews, source revisions, undo/redo and exports

**Confirmed (source).**
- **Preview.** `fs.watch` feeds SSE `file-change` events, and Studio reloads (`packages/cli/src/server/fileWatcher.ts`, `studioServer.ts:1099-1145`).
- **History.**
  - Storage: a sha256 content-addressed blob store plus `log.jsonl`. Each entry holds per-file before and after hashes, `who`, `targets`, and `undoes`/`restoredTo`; redo is recorded as undoing the undo (`packages/studio-server/src/history/historyLog.ts:11-59,163`).
  - Interfaces: routes `/history`, `/undo`, `/restore` and others (`routes/history.ts:157-242`), and the `hyperframes history` CLI command.
- **Export.** Puppeteer calls `window.__hf.seek(t)` for each frame and captures it (`packages/engine/src/services/frameCapture.ts:2017`). FFmpeg receives the frames through `image2pipe` (`streamingEncoder.ts`).

**Confirmed (behaviour).**
- `.hyperframes/video-state.json` has `revisions` with an actor (`person "You"` or `agent "Framey"`), a label and per-file `before`/`after` blob paths under `~/.cache/hyperframes/history/<id>/blobs/`.
- `render-outputs.json` lists `renders/*.mp4`.

**LayerStage mapping.**
- Existing:
  - patches with `base_revision`, an inverse patch per revision (undo/redo in the editor), and `history.jsonl` with the actor;
  - the folder watcher in Electron main;
  - one Canvas 2D painter shared by the preview and the Skia exporter;
  - FFmpeg rawvideo export with a licence report and AI disclosure.
- **Decision: keep the native model.** Its revisions are finer-grained (per node, not per file), and the same painter makes "what you see is what you export" true by construction.
- Added: the proof records each review revision with a message naming the comment, and `verifyPreserved` gives a measured "nothing else changed" check that HyperFrames does not have.

## Proof (built in this session)

`pnpm proof:circle` (`scripts/circle-revision-proof.ts`) runs these steps end to end:
1. Synthesise a reference: six flat-colour shots with a moving block, no third-party material.
2. Measure it.
3. Build an editable 15.2 s, 9:16 video in its style through MCP (`video_from_reference`), with music, narration and SFX.
4. Export v1.
5. Circle the headline at 1.5 s and comment on it.
6. Let a real agent apply the change through `review_apply`.
7. Verify the result independently of what the agent reports.
8. Export v2.

**Delivered project:** `C:\Users\ashok\Documents\LayerStage\Circle Revision Proof (Codex)` (report in `proof/REPORT.md` and `proof/report.json`; agent transcript in `proof/agent-codex-transcript.json` and `proof/agent-codex-events.jsonl`).

**Agent:** the Codex CLI, `codex exec` with model `gpt-6-sol` and reasoning effort `high`. It was given only five LayerStage MCP tools (`review_comments`, `review_frame`, `review_apply`, `node_get`, `render_preview`), a read-only sandbox and `approval_policy="never"`, and the person's own Codex config was not loaded (`--ignore-user-config`). It called `review_comments`, then `review_frame`, then `review_apply` once. History records the change as `mcp:codex-mcp-client`.

Result:
- Only `directed-frameline-reel-s1-title` changed. Its text went from "Circle it. Fix it." to "Circle it. Ship it." and its colour from `#f3eee5` to `#ff6a2b`; position, size and timing were kept.
- 457 of 457 frames were identical with that layer hidden, and the audio was identical.
- Undo restores v1.
- v1 and v2 are both 1080x1920 H.264 + AAC, 15.23 s.

**Two fixes came from the first Codex run.** That run went against a throwaway project.
1. Codex guessed the op shape (`patch`, `changes`, `text`) and then sent an `update_node` with nothing to set. That empty patch was accepted and closed the comment without changing anything.
   - `checkPatchScope` now rejects an `update_node` without `set`/`unset` and names the right shape.
   - `applyReviewPatch` refuses a patch whose diff is empty, so the comment stays open.
2. Every edit request now carries `example_ops`: the exact operation with the target's current values. The tool description and the agent instructions show the same shape.

Tests cover both fixes.

**Claude Code** was also tried, with print mode and only the review tools. This computer's Claude Code goes through a third-party gateway (`ANTHROPIC_BASE_URL` host `api.xkiro.com`, model `stealth/big-pickle`), which Claude Code reports as `unrecognized_model`. It returned an empty reply in one run and hit the $1 budget guard in another, without calling a tool. That run is kept in `C:\Users\ashok\Documents\LayerStage\Circle Revision Proof`, where the script's scripted fallback agent made the change.
## Tests added

| Test | Covers |
|---|---|
| `packages/core/test/review.test.ts` (9) | Mark geometry, target resolution beats the background, off-screen layers ignored, scope rejection (including an empty `update_node`), private copy, edit request contents and `example_ops` |
| `packages/edits/test/reference-plan.test.ts` (5) | Palette roles and contrast, reference rhythm, no repeats, audit clean, slow and still references, builds valid editable layers, audit flags repeats |
| `packages/engine/test/reviews.test.ts` (5) | Comments on disk do not change the project, out-of-scope ops rejected with nothing written, a no-change patch refused with the comment left open, in-scope change resolves and preserves every frame, the check detects a change outside the target, palette extraction |
| `packages/mcp-server/test/review.test.ts` (1) | Full flow over stdio MCP: reference to video to circled comment to rejected out-of-scope patch to applied change to preservation to MP4 export to history actor |
| `packages/mcp-server/test/mcp.test.ts` | Tool catalogue updated with the six new tools |
| `apps/desktop/e2e/comments.spec.ts` (2) | Drawing a circle in the viewer, target shown, comment saved, project unchanged; Layer Editor selection still works after the tool |
