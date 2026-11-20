# LayerStage: brief for coding agents (Codex, Claude Code, Kiro)

Read this first. It says what LayerStage is, how the code is laid out, what is done, what is next, and the rules for working here.

## 1. What LayerStage is

LayerStage is a local-first desktop app (Electron + React, TypeScript) where a person and an AI agent edit the **same** structured video or image project, layer by layer, and export on their own computer with FFmpeg.

Goal: a person uploads a reference video and writes a prompt. The AI then:
1. analyses the reference's visual language;
2. asks short questions if Collaborative Create is on;
3. plans original, relevant visuals and builds a sophisticated video;
4. reviews the result and saves an editable project.

The person can then circle an element, ask for a change, inspect it, undo it, or export. Deadline: 31 December 2026. **One genuinely impressive working video matters more than many generic features.**

## 2. Repository map (pnpm monorepo)

```
packages/core        project schema (Zod), validation, patch engine (atomic, inverse patches), tick timebase,
                     evaluate (display list at a tick), production manifest, Pro jobs,
                     review.ts (frame comments, scope checks), reference-profile.ts (Reference Style Profile)
packages/edits       editing operations, directed video builder (direct.ts), motion presets, looks,
                     reference-plan.ts (varied shot lists), pro-techniques.ts (technique registry)
packages/render      Canvas 2D painter shared by preview and export, hit testing
packages/engine      ProjectStore (lock, atomic write, history.jsonl), LocalRenderer (Skia), export (FFmpeg),
                     production.ts (import production packages, source-backed HTML scenes),
                     pro.ts (reference_analyze, audio_review), reviews.ts (comment store, applyReviewPatch,
                     verifyPreserved), reference-profile.ts (measureReferenceProfile), visual-review.ts
packages/mcp-server  stdio MCP server, scoped to one project folder. tools.ts + review-tools.ts
packages/agents      ACP client for Claude Code / Codex / Gemini / Copilot, OpenAI-compatible providers
apps/desktop         Electron main (project-service, scene-render.ts = sandboxed HTML scene renderer),
                     preload, renderer (Viewer, Timeline, Inspector, AgentPanel, CreateWithAi, Home,
                     FrameComments.tsx = Comment tool)
scripts/mars-reel    the reference-informed proof reel (scenes.ts, kit.js, build.ts, review-and-revise.ts)
docs/                architecture, project format, agents, research (docs/research/hyperframes/*)
```

Key contracts:
- **Project format.** `docs/specs/PROJECT_FORMAT.md`. `project.json` is data only (no code). Times are integer ticks, 705,600,000 per second. Every edit goes through `ProjectStore.apply/update`, a revision-checked patch. Never write `project.json` by hand.
- **Production package.** `packages/engine/src/production.ts`, `PRODUCTION_README`. Each scene is `scenes/<id>/index.html` and defines `window.layerstage = { duration, ready, seek(t) }`, deterministic, with no network. Titles, captions and audio are native layers in `manifest.json`.
- **Frame comments.** A mark becomes a `ReviewComment` stored in `reviews/comments.json`. The agent reads an `EditRequest` (`review_comments`) and edits through `review_apply`. Out-of-scope and no-op patches are refused. `verifyPreserved` proves nothing else changed.
- **Reference Style Profile.** `creative/references/<name>/profile.json`. The `measured` half is deterministic; the `interpretation` half is a vision model's reading, with frame times and confidence. Never place the reference's frames or sound in a video.

MCP tools added recently: `review_comments`, `review_frame`, `review_comment_add`, `review_apply`, `video_from_reference`, `reference_profile`, `reference_interpret`, `visual_review`. The full list is in `packages/mcp-server/test/mcp.test.ts`, which must be updated when you add a tool.

## 3. What is done (verified, on `main`)

- **Native Layer Editor.** Timeline, inspector, undo/redo, FFmpeg export, AI Creative Studio / Pro production packages, Codex and Claude connections.
- **Circle / comment editing.** The Comment button in the viewer lets you draw, confirm targets, then Save or Ask agent. The scoped agent revision is proven with Codex `gpt-6-sol` (`pnpm proof:circle`).
- **Reference Style Profile.** `measureReferenceProfile` (shots, camera movement, energy, flashes, hook, ending, audio), plus a Codex vision interpretation.
- **Visual review.** Technical findings, repeated compositions, differences from the reference and editorial notes. There are no scores, on purpose.
- **Proof reel "Mars, by rover".** 20 s, 9:16, with 11 source-backed Canvas scenes from NASA imagery, ElevenLabs narration and music, and native timed type. It was revised by circling, with 600/600 frames preserved. Project: `Documents/LayerStage/Mars by Rover`; report: `docs/research/hyperframes/MARS_REEL_PROOF.md`.
- **HyperFrames research.** Public source plus REA: `docs/research/hyperframes/HYPERFRAMES_ARCHITECTURE_AND_MAPPING.md`, `REA_HYPERFRAMES_FINDINGS.md`.
- **Tests.** Typecheck, all unit tests and 72 browser e2e tests pass. Electron e2e was not run in the last round.

## 4. What is next (in priority order)

1. **Reel pacing closer to the reference.** The reel cuts at 36 cuts/min against the reference's 66.
   - Add inserts within sentences (detail crops, second angles, flash cuts) so energy rises through the middle as the reference's does (47/80/89/47 cuts/min).
   - Fix the `visual_review` warnings: lines too brief to read, two names near the side edge, and the 22 px credit line.
   - Rebuild with `scripts/mars-reel/build.ts`, then `review-and-revise.ts`. Compare `proof/comparison.jpg`.
2. **Home screen (spec section 9).**
   - Two main choices, **AI Creative Studio** and **Layer Editor**, each with Video or Image/Poster.
   - Remove the nine large format cards from Home. Keep the code paths for backward compatibility.
   - One prominent prompt field with attachments and reference upload.
   - Compact ratio, duration and agent selectors. Infer genre and style from the prompt. Keep Recent Projects prominent.
   - Files: `apps/desktop/src/renderer/src/components/Home.tsx`, `CreateWithAi.tsx`; e2e in `apps/desktop/e2e/workspace.spec.ts`.
3. **Collaborative Create mode (spec section 5).**
   - Auto Create: no questions unless rights, payment or a missing input requires one.
   - Collaborative: short questions at four checkpoints (after the reference analysis, after creative directions, before final production, during review).
   - Persist answers in the creative job and never ask twice.
4. **More marks.** Arrow, region and pinned-at-timestamp comments in `FrameComments.tsx` plus `core/review.ts` `ReviewMark`. Add per-revision accept/revert in the chat.
5. **Source-backed scene editing.** Selecting individual elements inside HTML/SVG scenes (stable ids, as HyperFrames' `data-hf-id`). Canvas, 3D and external scenes stay parameter-only plus agent-assisted. Never claim pixels are layer-editable.
6. **Skills.** Install only licence-permitted skills in the correct agent folders. `claude-video-effects` is MIT; the NextPhase packs are "adapt independently". See `docs/skill-audit.md`. The agent must report the techniques and engines it actually used (manifest `techniques`).
7. **Packaging.** Build the installer (`pnpm dist`), run the Electron e2e tests, and replace the installed app only after the new installer is verified.

## 5. Rules

- Work in `C:\LayerStage\LayerStage-Git`. Commit and push **directly to `main`**: no pull requests and no force-push.
- Before every push: `pnpm typecheck`, `pnpm test`, and `pnpm test:e2e` when the UI changed. Fix failures first.
- **Do not touch** the three pre-existing uncommitted edits (`apps/desktop/e2e-electron/real-agent.spec.ts`, `packages/core/src/production.ts`, `packages/core/test/pro.test.ts`) unless the owner asks. Stage only your own files.
- **Preserve** the native Layer Editor, the project store and patch history, the existing MCP tools, undo/redo, circle editing and the installed app.
- **Licences.**
  - No proprietary HyperFrames code or assets.
  - Apache-2.0 / MIT / CC0 components only after checking each one's own licence file. GSAP has its own licence, so do not bundle it by default.
  - Reference videos are analysis input only.
  - Record the source and licence of every asset (manifest `sources`).
- **Honesty.** Never present a measured check as listening or watching. Never claim an unrun test passed. No "viral" or "professional" scores.
- **Windows practicalities.**
  - The MCP client SDK's default request timeout is 60 s. Pass `{ timeout }` for exports and reviews.
  - Do not pipe a child process's stderr without reading it (it stalls). Use `stderr: "inherit"`.
  - Text files use LF line endings (`.gitattributes`).
- **Scene renderer from a dev checkout.** Set `LAYERSTAGE_SCENE_RENDERER='["apps/desktop/node_modules/electron/dist/electron.exe","apps/desktop"]'` (absolute paths) for MCP servers you start yourself.

## 6. Useful commands

```bash
pnpm install && pnpm build
pnpm typecheck && pnpm test && pnpm test:e2e
pnpm dev                                  # desktop app
pnpm proof:circle --agent codex           # circle-and-revise proof on a synthetic reel
tsx scripts/mars-reel/preview.ts --images <nasa jpgs> --out <dir> --at 0.5 [scene ids]
tsx scripts/mars-reel/build.ts --images <dir> --audio <dir> --profile <dir> --interpretation <json> --out <new project dir>
tsx scripts/mars-reel/review-and-revise.ts --project <project dir>
```

Inputs that are not in the repository (on the owner's machine):
- NASA images and their provenance: `C:\LayerStage\research\nasa`
- ElevenLabs audio: `C:\LayerStage\research\audio`
- Reference profile: `C:\LayerStage\research\refs\profile-DeL0qoEvYmD`
- Codex interpretation: `C:\LayerStage\research\codex-interpret.md`
- Reference media: `C:\LayerStage\research\refs\editorial`. It is reference only, so never commit it.

REA (reverse-engineering MCP) is registered for Codex and VS Code. Use it for permitted JavaScript/Electron architecture questions on public code, and cite its evidence IDs.
