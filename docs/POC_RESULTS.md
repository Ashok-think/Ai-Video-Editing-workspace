# Proof of concept results

Measured 2026-11-13. Everything below was run, not estimated, unless marked otherwise.

## Pass criteria from the audit (section 5)

| Criterion | Result | How it was checked |
|---|---|---|
| The same text and colour edit updates both outputs | **Pass** | `patch.test.ts` (display lists), `export.test.ts` (PNG pixel at a brand-coloured point changes in the poster and in a reel frame), `mcp.test.ts` (agent changes both), e2e test 3 and 4 |
| Changing the poster layout does not change the reel layout | **Pass** | Every reel node hash and the whole reel composition hash are unchanged after a poster headline move; `diff.affected_compositions` is `["poster"]` |
| All unrelated node hashes remain unchanged | **Pass** | Same tests; variable and token edits change zero node definitions |
| The project reopens correctly | **Pass** | `store.test.ts`: reopen after write, asset hashes verified |
| Outputs can be decoded | **Pass** | PNG decoded and sampled; MP4 and WebM decoded by FFmpeg to exactly 240 frames |
| No hidden online dependency for local editing and rendering | **Pass** | Fonts and images are project files; rendering is Skia on the CPU; FFmpeg is local. No network call exists in the edit or export path |
| Agent and human edit the same project through checked atomic patches | **Pass** | 3 processes × 10 concurrent edits lose nothing; a stale editor edit after an agent write is rejected as a conflict and the editor reloads |
| One stdio MCP integration changes `headline` and `brand.primary` | **Pass** | `mcp.test.ts`, with both a 2026-07-28 client and a 2025-era client |
| Export a tested H.264 MP4, or label the alternative | **Pass with caveat** | H.264 via libx264 in a GPL dev build; VP9 WebM also works. Distribution path still open (see `specs/ENCODING_AND_LICENSING.md`) |
| Security tests pass | **Pass for what exists** | Path escape, symlink escape, code smuggling and asset tampering tests pass. Electron window hardening reviewed, not executed |

## Update 2026-11-13: professional workspace, agents, generated video

- The workspace was rebuilt as a full editor: a left rail with Media, Text, Shapes, Brand and Scenes; a viewer with handles, snapping guides and inline text editing; a sectioned inspector with keyframes; a multi-track timeline with split, trim, snapping and zoom; and an agent chat panel.
- **Agents:** the chat panel drives the person's own agent over ACP with the bundled MCP server. This is verified with a scripted ACP agent in unit tests and in the Electron smoke test. Real Claude Code, Codex, Gemini CLI and Copilot have not been run here.
- **Generated video:** `storyboard_create` builds an editable video as native layers. `pnpm demo:agent` measured the full flow on the same server: generate, then preview 5 scenes, then edit one layer, then export 270 frames (9 s, 1080×1920) with libx264 in 2.0 s.
- **Bug found by the new tests and fixed:** splitting a clip during a fade re-eased the cut curve. The cut segment is now sampled per frame, and a test checks that every frame is identical before and after a split.

## Update 2026-11-14: video and audio layers

- The format has `video` and `audio` nodes (see `specs/PROJECT_FORMAT.md`). The example reel now has a background video loop (45% opacity, muted), a music bed (70%, 0.5 s fade in, 1.5 s fade out) and a whoosh at 4.4 s. All three files are synthesised by FFmpeg test sources in `scripts/create-example.ts`.
- **Export**, measured on the 8 vCPU sandbox with the reel (240 frames, 1080×1920, one 720×1280 VP9 video layer decoded by FFmpeg, two audio clips mixed):

  | Format | Total | Render (ms per frame) | Peak RSS (Node) | Audio |
  |---|---|---|---|---|
  | MP4 (libx264 + AAC) | 4.2 s | 12.8 | 188 MiB | 2 clips, 48 kHz stereo, mean −23.4 dB, peak −8.6 dB |
  | WebM (VP9 + Opus) | 7.5 s | 14.1 | 195 MiB | 2 clips |

  Before the video layer the same reel rendered at about 3.8 ms per frame; decoding and scaling the video frame accounts for the difference. The output is exactly 8.00 s with one video and one audio stream.
- **Preview:** video layers are drawn from `<video>` elements seeked to the clip's source time; sound plays through WebAudio from the same clip list the exporter mixes. Browser tests check that the stage picture follows the playhead, that hiding the video changes it, and that waveforms decode from the files. Audio output itself is not checked automatically (headless browsers have no speaker); the export's audio stream and levels are.
- **Agents:** `media_add` places existing media; `storyboard_create` adds the project's music bed with fades. `pnpm demo:agent` still exports 270 frames in 1.9 s.
- **Bugs found and fixed while adding tests:** the export decoder would restart past the end of a file after 45 held frames and fail; a finished decoder now holds its last frame. The preview drew nothing for a video layer while its element was seeking, so the layer flickered while scrubbing; the last frame is now kept and drawn until the seek finishes.

## Update 2026-11-14: home screen, settings, shortcuts, connections, AI disclosure

Changes made after the project owner tried the Windows build:
- The app opens on a **home screen** (new video, new poster, recent projects). New projects are created in `Documents/LayerStage` with an empty composition and two open-licence fonts.
- **Settings**: five themes including Light, seven accent colours, the shortcut list, **Connections** (what is installed, setup steps, MCP snippets with real paths), AI disclosure.
- **Shortcuts** follow CapCut's defaults where the action exists; a native File/Edit/View/Help menu sends the same commands.
- **Full screen** for the app (F11) and for the preview, with Esc and an exit button.
- **Selection:** layers that hang off the stage can be clicked beside it and are outlined; clicking a clip that is not on screen moves the playhead into it; drops land on the stage.
- **AI disclosure:** `history.jsonl` records who made each change; exports write it into PNG, MP4 and WebM metadata and can paint a visible label. Verified by reading the files back (`disclosure.test.ts`) and in the Electron smoke test.

## Test counts

| Suite | Tests | Command |
|---|---|---|
| core | 52 | `pnpm --filter @layerstage/core test` |
| edits (operations, storyboard, workflow) | 20 | `pnpm --filter @layerstage/edits test` |
| agents (ACP session with a real ACP process) | 4 | `pnpm --filter @layerstage/agents test` |
| render | 4 | `pnpm --filter @layerstage/render test` |
| engine (store, export, media, disclosure) | 28 | `pnpm --filter @layerstage/engine test` |
| desktop (store, home, asset byte ranges) | 9 | `pnpm --filter @layerstage/desktop test` |
| mcp-server | 10 | `pnpm --filter @layerstage/mcp-server test` |
| editor UI end to end (Playwright, Chromium) | 36 | `pnpm test:e2e` |
| Electron app smoke (real app, CI) | 10 | `pnpm --filter @layerstage/desktop test:electron` |

## Performance (CLI export, `pnpm bench`, 3 runs each)

Machine: cloud server, Intel Xeon Platinum 8488C, **8 logical CPUs, 31 GiB RAM, no GPU**, Linux, Node 22.23. This is **not** an 8 GB creator laptop; treat the numbers as an upper bound on speed.

| Export | Frames | Total time | Render per frame | Peak RSS (Node process) | File size |
|---|---|---|---|---|---|
| Poster PNG 1080×1350 | 1 | 51 to 56 ms | 48 to 51 ms (mostly PNG encoding) | 96 to 113 MiB | 61 KB |
| Reel frame PNG 1080×1920 | 1 | 66 ms | 63 to 64 ms | 122 to 141 MiB | 13 KB |
| Reel MP4 H.264 (libx264, CRF 18) 8 s, 30 fps | 240 | 1.76 to 1.82 s | 3.8 to 3.9 ms | 215 to 232 MiB | 143 KB |
| Reel WebM VP9 (CRF 30, cpu-used 4) 8 s, 30 fps | 240 | 6.13 to 6.17 s | 4.7 to 4.9 ms | 216 to 228 MiB | 166 KB |

Observations:

- Frame painting is cheap (about 4 ms per 1080×1920 frame on one core). Encoding dominates: H.264 runs at about 4.5× real time, VP9 at about 1.3× real time on this machine.
- Peak RSS excludes the FFmpeg child process, which was not measured separately.
- The example is simple (flat shapes, three fonts, one small image). Photographic layers, many layers or 4K will be slower; not measured.
- Project open and validate: 16 ms.

## Not verified here (honest gaps)

1. **The Electron app was built but not launched.** The build sandbox has no GTK or display server, so `electron` cannot start. The editor UI was tested through the browser build, which runs the same React components and patch engine with an in-memory backend instead of the Electron bridge. The main process, preload bridge, `layerstage-asset://` protocol, folder watcher and export utility process compile and are code-reviewed but have not run. **First thing to do on a real machine:** `pnpm install && pnpm build && pnpm dev`, open the example, edit, export MP4, and run the MCP server on the same folder.
2. No measurement on an 8 GB Windows CPU-only laptop or a 16 GB Mac (audit C9).
3. Agent client configs (Codex, Claude Code, Gemini CLI, Cursor, Copilot) are documented from each vendor's format but were not run; only the SDK client was.
4. No creator has used it yet.

## Decision

**Prototype gate: GO**, conditional on item 1 above passing on a real Windows or macOS machine. The schema supports two compositions, edits preserve unrelated nodes, local PNG and video export work, and the security tests that exist pass.

**Private alpha: not yet.** Needs: the desktop app verified on target hardware, an encoder path that can be distributed, and the first creator sessions from the corrected validation plan.

## Recommended next steps, in order

1. Run the desktop app on Windows and macOS; fix what breaks; measure startup time, memory and MP4 export on an 8 GB laptop.
2. Decide the distributable H.264 path (hardware encoders with an LGPL FFmpeg plus user override) and test it on both OSes.
3. Put the prototype in front of 5 creators with their own AI-generated poster and reel (corrected study, G3 task).
4. Add the smallest useful asset import (drag in a PNG/JPG as an image layer) and text-overflow and safe-area checks for agents.
5. Only then start the image path: OCR to editable text candidates and object cut-outs on a blinded test set, compared against Canva Magic Layers, Kokon and Scumble.
