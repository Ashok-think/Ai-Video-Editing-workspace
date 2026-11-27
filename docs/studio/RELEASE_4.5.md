# LayerStage 4.5.0 Studio verification

## Generation pipeline

The existing Pro job supplies the destination composition, dimensions, frame rate and length. A connected agent calls the Studio playbooks and template registry, then plans a reel from timed narration, licensed images and a music selection. The planner aligns scenes to spoken phrases, groups native captions, fits subshots to speech and beats, and assigns effects to timed events. The motion kit renders each template deterministically. Production import keeps scene sources, caption layers and audio assets editable. The import is recorded against the job, and the Quality Director measures the result and can request a bounded revision.

The talking-head tools work with project video and audio assets. They plan and apply speech edits as revision-checked patches, key green or blue screens to VP9 with alpha, preview or apply colour adjustments, and add cleaned speech as a separate asset when it passes the speech checks. Music beds are synthesized in the TypeScript engine with a returned beat grid. [Studio tool registration](../../packages/mcp-server/src/tools.ts) · [Reel engine](../../packages/engine/src/studio-reel.ts) · [Editing tools](../../packages/mcp-server/src/editing-tools.ts) · [Quality Director](../../packages/engine/src/quality-director.ts)

## Proofs

| Deliverable | Status | Evidence |
| --- | --- | --- |
| Demo A circle revision | Tested | `C:/LayerStage/Studio-Proof/demo-a-v8/exports/pro-7-ai-tools-r33.mp4`. Only two scoped caption layers changed. All 750 frames matched with those layers hidden, and the audio matched. |
| Demo A rebuilt from a reel spec | Tested | `C:/LayerStage/Studio-Proof/reel-proof-a-final/exports/pro-7-ai-tools-r33.mp4`. The real MCP server built and exported a 25-second editable reel. Audio measured −16.3 LUFS, with music 11.02 dB under narration. Fifteen of 17 effects landed within a frame. Visual review flagged 17 short captions. |
| Demo A versus HyperFrames | Measured | The report compares the original render and the supplied trio using the same cut and audio measurements. Camera movements and cuts varied by clip. [Side-by-side comparison](COMPARISON.md) |
| Second reel spec | Tested | `C:/LayerStage/Studio-Proof/reel-proof-b-distinct/exports/pro-3-habits-of-r14.mp4`. Five text-led scenes, local synthesized narration transcribed with cached faster-whisper, and TypeScript-generated music. All 11 effects measured within one frame. Review flagged short captions and −18.8 LUFS playback. |
| Demo B with presenter footage | Approved, source missing | The installed MCP server created and tracked a transparent WebM from a synthetic green-screen fixture. Engine tests checked alpha export and editable cuts. The owner approved the presenter clip. The handoff path no longer contains the file. |
| Demo C reference transfer | Tested | `C:/LayerStage/Studio-Proof/demo-c-v2`. Original NASA imagery and synthesized music, with the supplied reference used for analysis. The revision addressed the end-of-track silence flagged in v1 and measured −14.9 LUFS. The export measured 51 cuts per minute against 52.99 in the reference. The camera-motion distributions differed. Build and comparison reports are in the project's `creative` directory. |

## Windows verification

- `pnpm typecheck` passed. The workspace test run passed 398 tests with two skipped. The MCP catalogue contains 69 tools. The five-second music render benchmark passed in the workspace run and failed on subsequent reruns on this machine.
- The installed-app production test rendered an agent package, edited it and reopened the project after restart. Installed MCP smoke calls exercised the packaged motion kit, Studio templates and skills, music generation and chroma key. An installed speech cut-plan smoke produced five keep ranges and proposed saving 3.035 seconds. Voice cleanup declined an edit after measuring a drop in speech coverage.
- The separate Pro-mode Electron suite timed out waiting for Home during its shared launch. Its scenarios remain unverified.
- Smart App Control blocked the unsigned NSIS setup executable during its build. The unpacked Windows app was installed per user at `%LOCALAPPDATA%/Programs/LayerStage`, with a Start menu shortcut. No Windows security settings were changed.
- FFmpeg remains external. Local Python extras are optional. This machine could not load Kokoro. The second reel used Windows synthesized narration and a cached transcription model. No models were downloaded during this continuation.
