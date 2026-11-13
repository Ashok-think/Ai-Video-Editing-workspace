# DESKTOP ARCHITECTURE: Local-First Editable Media Workspace

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (PL-xx, TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md, which holds the URL for each ID.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Editability vocabulary: Level 1 Native, Level 2 AI Reconstructed, Level 3 Flattened (see UNIFIED_LAYER_ENGINE.md).
Nothing here was built or run. This is research, not legal advice.

## 0. Bottom line

1. **RECOMMENDATION:** Build the MVP on **Electron** (current stable 45.2.3, PL-01) with a UI-agnostic **core engine in a Node utility process**, **FFmpeg as an LGPL-only shared build plus an optional separate-process encoder**, **ONNX Runtime for the small models** (segmentation, matting, OCR, inpainting), and **a separate sidecar process for the heavy generative models** (GGUF through a stable-diffusion.cpp style runner). The MCP server lives in the Electron main process, with a stdio shim for clients that only launch commands.
2. **Why not Tauri 2 first:** Tauri 2 is a good shell (PL-01, PL-04, and Kokon proves it works with a GPU sidecar, PL-29), but it uses three different system webviews (PL-03). The editor's preview, WebCodecs decode and WebGPU compositing then behave differently on Windows, macOS and Linux, and I could not verify codec or WebGPU behaviour for WKWebView or WebKitGTK from primary sources (section 3). That is a **product risk for a video timeline**, not for an image tool. VALIDATE FURTHER with a one-week spike before ruling Tauri out.
3. **Why not native (Qt, Swift, WinUI):** three codebases or a Qt port; no reuse of the HTML/Remotion/OpenFilm/HyperFrames render model; slower to iterate. RECOMMENDATION: rejected for MVP.
4. **Why not browser-only:** local file access, FFmpeg, GPU model runtimes and secure MCP bridging all become harder. Keep a web build as a **later, reduced** target (section 2.4).
5. **Keep the core separable** so the shell can be swapped (Electron to Tauri) without rewriting the engine. This is the main hedge.

## 1. Verified version and ecosystem facts

| # | Fact | Value | Label | Source |
|---|---|---|---|---|
| D1 | Electron latest stable on npm | 45.2.3, MIT; Chromium 156.0.8078.80, Node 24.22.2, released 2026-11-04 | VERIFIED | PL-01 |
| D2 | Electron majors in support window | 42.11.18, 43.8.7, 44.10.2, 45.2.3 are the current patch lines on npm dist-tags; Electron targets every other Chromium major, release cadence 8 weeks | VERIFIED (dist-tags); cadence from docs | PL-01, PL-02 |
| D3 | Electron repo | electron/electron, MIT, 123,833 stars | VERIFIED | PL-36 |
| D4 | Tauri crate / npm | `tauri` crate 2.12.5 (updated 2026-11-06); `@tauri-apps/cli` and `@tauri-apps/api` 2.12.4, Apache-2.0 OR MIT; `wry` 0.57.2 | VERIFIED | PL-01 |
| D5 | Tauri repo | tauri-apps/tauri, Apache-2.0, 112,653 stars | VERIFIED | PL-36 |
| D6 | Tauri webviews | Windows: WebView2 (Chromium based, self-updating, preinstalled on Windows 11, installer ensures it on older Windows). macOS: WKWebView. Linux: webkit2gtk. WebKit on macOS is updated only with OS updates and unsupported macOS versions get no WebKit updates | VERIFIED | PL-03 |
| D7 | Tauri sidecar | `bundle.externalBin` in tauri.conf.json; binary must exist per target triple (for example `my-sidecar-x86_64-unknown-linux-gnu`, `my-sidecar-aarch64-apple-darwin`); spawned via the shell plugin `sidecar()` with the file name only | VERIFIED | PL-04 |
| D8 | ONNX Runtime latest | `onnxruntime-node` and `onnxruntime-web` 1.31.1 (MIT); PyPI `onnxruntime` 1.31.1 and `onnxruntime-gpu` 1.31.1; PyPI `onnxruntime-directml` is at 1.24.4 (older than the main line) | VERIFIED | PL-01 |
| D9 | `ort` Rust crate | 2.0.0-rc.15 (release candidate, not stable 2.0) | VERIFIED | PL-01 |
| D10 | DirectML status | ONNX Runtime docs: "DirectML is in sustained engineering ... new feature development has moved to WinML" | VERIFIED | PL-08 |
| D11 | CoreML EP | Targets CPU, GPU and Apple Neural Engine; `ModelFormat=MLProgram` needs macOS 12+; compute units `CPUAndNeuralEngine`, `CPUAndGPU`, `ALL`; docs recommend ANE devices for best performance | VERIFIED | PL-08 |
| D12 | WebGPU in browsers | caniuse: Chrome and Edge 113+ supported; Safari 26.0 to 27.x "partial"; Firefox "disabled by default" on all listed versions; Safari iOS 26 supported | VERIFIED | PL-05 |
| D13 | FFmpeg licence | Default LGPL v2.1 or later; optional parts are GPL v2 or later and "if those parts get used the GPL applies to all of FFmpeg"; not available under proprietary terms "not even in exchange for payment"; LGPL checklist: build without `--enable-gpl` and `--enable-nonfree`, dynamic linking, ship source, document configure line | VERIFIED | PL-07 |
| D14 | `ffmpeg-static` npm | licence field GPL-3.0-or-later (the package ships a GPL build) | VERIFIED (registry metadata); binary contents not inspected | PL-01 |
| D15 | `@ffmpeg/ffmpeg` (wasm) | 0.12.15, MIT wrapper; the licence of the bundled wasm core was NOT checked | VERIFIED (wrapper); core licence UNVERIFIED | PL-01 |

Interpretation notes:
- **D6 vs D12 (RECOMMENDATION):** WebView2 gives Chromium WebGPU on Windows by the same engine as Edge (ASSUMPTION that WebView2 exposes WebGPU by default; caniuse lists Edge only, not WebView2). WKWebView follows Safari's WebGPU state, which caniuse lists as "partial" for Safari 26 to 27 (the exact WKWebView behaviour is **UNVERIFIED**). WebKitGTK WebGPU and codec support is **UNVERIFIED** (no primary source read; treat as unavailable until a spike proves otherwise).
- **Tauri video codec limits are UNVERIFIED.** I did not find a primary document that lists H.264, HEVC, AV1 or ProRes support for WKWebView or WebKitGTK. WebKitGTK codec availability typically depends on distro GStreamer plugins (ASSUMPTION from general knowledge, not read today). RECOMMENDATION: never rely on the webview to decode user footage; decode in a sidecar or via WebCodecs only where the spike passes, and always make proxies.

## 2. Shell comparison

### 2.1 Electron vs Tauri vs native vs web

| Criterion | Electron 45 | Tauri 2 | Native (Qt / Swift + WinUI) | Web only (PWA) |
|---|---|---|---|---|
| Rendering engine consistency across OS | Same Chromium 156 on all three OS (VERIFIED, PL-01) | Different engine per OS (VERIFIED, PL-03) | Native toolkit per OS; Qt is one code base | Whatever the user's browser is |
| WebGPU / WebCodecs in the editor UI | Chromium: supported (caniuse Chrome 113+, PL-05); on Linux depends on Vulkan driver (ASSUMPTION) | Windows likely, macOS partial, Linux UNVERIFIED | Not applicable; write your own compositor | Chrome and Edge yes; Safari partial; Firefox off by default (PL-05) |
| Installer size | Larger, bundles Chromium (ASSUMPTION: roughly 100 to 200 MB before models; not measured) | Smaller shell (ASSUMPTION: tens of MB; Kokon ships a Tauri app, size not measured) | Small to medium | None |
| Heavy native work | Node utility processes, N-API addons, child processes | Rust core, sidecars | Native | Not feasible; wasm only |
| Sidecar binaries (FFmpeg, runners) | child_process; electron-builder `extraResources` (OpenFilm and WeftCut do this, PL-23, PL-28) | `externalBin` with target-triple names (PL-04); Kokon does this (PL-29) | Native | Impossible |
| Rust ecosystem | napi-rs addons (WeftCut uses Rust core through napi, PL-28) | First class | Possible | wasm |
| Security model | Needs explicit hardening: context isolation, sandboxed renderers, no Node in renderer, IPC allow-list (RECOMMENDATION; Electron security docs not re-read today) | Capability/permission system per window (ASSUMPTION from general knowledge, not re-read today) | OS-native | Browser sandbox plus File System Access API |
| Existing editors built this way | OpenFilm desktop (Electron ^44.4.0, PL-23), WeftCut (Electron 44, PL-28), SynthCut (Electron, PL-27), Scumble (Electron, PL-30) | Kokon (Tauri 2 + Rust + `onnxruntime-web` 1.30.0, PL-29) | None among the studied tools | FableCut (Node server + Chromium browser, PL-26) |
| Auto-update | `electron-updater` is used by OpenFilm, WeftCut, SynthCut, Scumble (PL-23, PL-27, PL-28, PL-30) | `tauri-plugin-updater` used by Kokon (PL-29) | Custom | Not needed |

Observed pattern (VERIFIED from manifests): **four of the five competitor desktop tools I read are Electron; the Tauri one (Kokon) is an image tool, not a timeline editor.** This is evidence of what shipped, not proof of what is best (HYPOTHESIS: Electron is the pragmatic default for video editors because preview needs a predictable media stack).

Counter-evidence to weigh (VERIFIED): OpenFilm issue 303 reports a 46 item defect list including that a 30 minute render cannot resume (CM-19). That is an engine design gap, not a shell gap.

### 2.2 Native

RECOMMENDATION: do not choose native for the MVP. A native compositor must reimplement text shaping, CSS-like animation, font fallback and effect shaders that the web stack already provides, and our canonical project model (UNIFIED_LAYER_ENGINE.md) is declarative and maps naturally to a DOM/canvas renderer. Native would be justified only if the product were a pure Apple Silicon app (AVFoundation, Metal) or needed frame-accurate pro codecs, neither of which is in the MVP.

### 2.3 Hybrid: Tauri shell with a bundled Chromium renderer

HYPOTHESIS: one could use Tauri for the shell and a bundled headless Chromium (as OpenFilm and HyperFrames do through Playwright, PL-22 for OpenFilm's `playwright-core` dependency that "downloads a headless Chromium on first use") only for rendering. That removes the codec question for exports but not for the live preview. It also adds Chromium weight, removing Tauri's size advantage. Not recommended unless the spike shows the system webview preview is unusable.

### 2.4 Web editing engine (optional later target)

| Engine | What it is | Licence | Fit | Source |
|---|---|---|---|---|
| WebCodecs + WebGPU + Canvas in the UI | Browser primitives. WeftCut preview uses PixiJS v8, WebGPU/WebGL, WebCodecs `VideoDecoder` pool, mediabunny | Primitives are platform APIs; PixiJS licence not read | Good for preview on Chromium | PL-28 |
| Remotion | React video framework, renders frames in headless Chromium | Custom licence, SPDX NOASSERTION; free for individuals, for-profit orgs with up to 3 employees, non-profits; larger companies need a paid company licence; copying or modifying to sell a derivative is disallowed (PS-09, PL-25) | Study or use as a dependency only under its licence; do not make it the core of a redistributable open product | PL-25 |
| OpenFilm film.html dialect | Tracks as sections, clips as iframe/video/img/audio, CSS keyframes, overrides JSON, `window.film` (TE-25) | MIT code; name and logo excluded (PL-22) | Good import/export target and format study | TE-25, PL-22 |
| HyperFrames | `data-composition-id`, `data-start`, `data-duration`, paused GSAP timeline (TE-26) | Apache-2.0 repo (PS-07); several scoped npm packages have no licence field (PL-24) | Good import/export target | TE-26, PL-24 |
| WebAssembly FFmpeg | `@ffmpeg/ffmpeg` 0.12.15 MIT wrapper (PL-01) | Core licence UNVERIFIED | Fallback for a web build only | PL-01 |

RECOMMENDATION: the canonical project (project.scene.json, see UNIFIED_LAYER_ENGINE.md) is the source of truth. Remotion, OpenFilm and HyperFrames are **export/import adapters**, not the engine.

## 3. Webview limits that matter for a media editor

| Question | Windows (WebView2) | macOS (WKWebView) | Linux (webkit2gtk) |
|---|---|---|---|
| Engine | Chromium based, self-updating (VERIFIED, PL-03) | WebKit, updated with macOS only (VERIFIED, PL-03) | WebKit via system package (VERIFIED, PL-03) |
| WebGPU | Edge 113+ supported (VERIFIED, PL-05); WebView2 exposure UNVERIFIED | Safari 26 to 27 "partial" (VERIFIED, PL-05); WKWebView exposure UNVERIFIED | UNVERIFIED |
| WebCodecs | UNVERIFIED for WebView2 (Chromium feature, probably yes: ASSUMPTION) | UNVERIFIED | UNVERIFIED |
| H.264 / HEVC / AV1 / ProRes `<video>` | UNVERIFIED (ASSUMPTION: OS codecs) | UNVERIFIED (ASSUMPTION: OS codecs) | UNVERIFIED (ASSUMPTION: depends on distro) |
| Version predictability | Good | Tied to user's macOS version | Tied to distro |

RECOMMENDATION (spike, 1 week, VALIDATE FURTHER): on a clean Windows 10, Windows 11, macOS 13, macOS 15 and Ubuntu 22.04 and 24.04 install, load a test page that reports `navigator.gpu`, `VideoDecoder.isConfigSupported` for H.264/HEVC/AV1/VP9, and `HTMLVideoElement.canPlayType` for the same plus ProRes. This is the only way to settle D6 versus D12 for Tauri. If macOS and Linux fail, choose Electron outright.

## 4. Media pipeline

### 4.1 FFmpeg: LGPL vs GPL

| Option | Licence consequence | Used by | Source |
|---|---|---|---|
| LGPL-only shared libraries (`--enable-gpl` and `--enable-nonfree` off), dynamically linked, replaceable | App code can stay under its own licence if LGPL conditions are met; source, build recipe and replaceability must be provided (D13) | WeftCut decode lane: BtbN `-lgpl-shared` assets on Windows/Linux, self-built on macOS (PL-28) | PL-07, PL-28 |
| GPL static build run as a separate process (CLI) | GPL obligations attach to the binary: ship licence text and a source offer; process boundary is the argument that the app is not a derivative (legal reading UNVERIFIED) | OpenFilm (Shaka n8.1.2-1 on macOS, gyan.dev essentials 9.0.2 on Windows, PL-23), SynthCut (gyan.dev or BtbN, PL-27), WeftCut encode lane (PL-28) | PL-23, PL-27, PL-28 |
| GPL FFmpeg linked in-process | Whole app becomes GPL | none recommended | PL-07, PL-28 (WeftCut doc: "moving GPL code in-process would contaminate the app") |
| `ffmpeg-static` npm | Package licence is GPL-3.0-or-later (D14) | not used by studied tools | PL-01 |

Consequences (RECOMMENDATION):
- Default to an **LGPL build** for decode, filters and muxing.
- **Software H.264/HEVC encode needs libx264/libx265, which are GPL** (ASSUMPTION from general FFmpeg knowledge, consistent with WeftCut shipping GPL builds specifically for x264 and x265 encode, PL-28). In an LGPL-only build you therefore rely on platform hardware encoders (VideoToolbox, Media Foundation, NVENC, AMF, QSV; availability per build UNVERIFIED) or WebCodecs encode in Chromium. This is the main practical cost of the LGPL path and must be tested on the CPU-only tier.
- If a GPL encoder sidecar is shipped, treat it as optional and downloadable, keep it a separate process, and publish the source offer. WeftCut does exactly this and records the configure banner and SHA-256 per build in a manifest (PL-28).
- Patent and codec licensing (H.264/HEVC royalties) is a separate question from copyright licence and was **not researched** (UNVERIFIED).

### 4.2 Preview vs export

| Stage | Recommended path | Fallback |
|---|---|---|
| Live preview | Proxies (H.264 720p/1080p, short GOP) decoded by WebCodecs or `<video>` in the renderer, composited with Canvas/WebGL; WebGPU where available | Software canvas at reduced resolution |
| Final render | Render each frame from the scene graph in the same engine as preview, pipe raw frames to the encoder (WeftCut: OffscreenCanvas worker, PBO readback, rawvideo over IPC to native ffmpeg, PL-28) | CPU path, slower, same output |
| Resume | Render in chunks with a manifest so a crash does not lose a long export (addresses OpenFilm issue 303 gap, CM-19; RECOMMENDATION) | Restart |

FableCut and WeftCut both use proxies and offer multiple export lanes (WebCodecs, ffmpeg, realtime MediaRecorder fallback) (PL-26, PL-28). Proxy and fallback-lane design is therefore a pattern with working precedents, not an invention.

## 5. Local AI inference stack

### 5.1 Runtime choices

| Runtime | Strengths | Limits | Use for | Source |
|---|---|---|---|---|
| ONNX Runtime (`onnxruntime-node` 1.31.1) | One API, many execution providers; MIT | Big models in ONNX are awkward; EP packaging per OS is the real work | SAM 2.1 (ONNX ports exist), BiRefNet, MODNet, LaMa, OCR, small detectors | PL-01, PL-08, PL-33 |
| ONNX Runtime Web (WebGPU/WASM) | In-renderer inference, zero install | WebGPU availability varies by webview (section 3) | Optional UI-side previews; Kokon uses `onnxruntime-web` 1.30.0 | PL-29 |
| stable-diffusion.cpp style runner (GGUF; CUDA 12, Vulkan, Metal builds) | Runs quantised diffusion models in 8 to 12 GB VRAM; Kokon ships it as a sidecar, with a CUDA 12 Windows zip of 338,016,915 bytes pinned by SHA-256 (PL-29) | Model support lags upstream; engine licence MIT (repo `leejet/stable-diffusion.cpp`, PL-36) | Qwen-Image style generation and layered decomposition if the runner supports the layered architecture (UNVERIFIED) | PL-29, PL-36 |
| PyTorch sidecar (Python) | Day-one support for new research models | 2 to 10 GB install, CUDA/driver fragility, harder to sign and update | Power-user tier, optional download | ASSUMPTION |
| Remote AI API | No local hardware needed | Cost, privacy, availability | Fallback tier for decomposition and generation, user key | Scumble supports provider keys (PL-30) |

### 5.2 Execution providers per platform (RECOMMENDATION)

| Platform | Primary | Secondary | CPU fallback |
|---|---|---|---|
| Windows, NVIDIA | CUDA EP (needs matching CUDA/cuDNN runtime shipped or downloaded; version coupling is the build burden: ASSUMPTION) | DirectML (sustained engineering, PL-08) or WinML | ONNX Runtime CPU EP |
| Windows, AMD/Intel | DirectML now, evaluate WinML next (PL-08) | Vulkan via ggml runners (Kokon Vulkan builds, PL-29) | CPU EP |
| macOS Apple Silicon | CoreML EP with MLProgram, ANE+GPU (PL-08) | Metal builds of ggml runners (Kokon, "Metal engine (beta)", PL-29) | CPU EP |
| Linux, NVIDIA | CUDA EP | Vulkan | CPU EP |
| Linux, AMD/Intel | Vulkan (ggml runners), OpenVINO for Intel (listed in ONNX Runtime EP table, PL-08) | ROCm EP is listed as deprecated (PL-08) | CPU EP |
| Browser/webview | WebGPU EP of ONNX Runtime Web (EP listed, PL-08) | WASM | WASM |

Rules:
- **RECOMMENDATION:** probe the hardware once at first run, store a capability record (GPU vendor, VRAM, driver, RAM, CPU features), and map it to a **model preset**, as Kokon does (presets by VRAM; Mac presets by unified memory, PL-29).
- **RECOMMENDATION:** every AI feature has a CPU or remote fallback; a missing GPU must degrade to slower or smaller, never to "unsupported" (see PERFORMANCE_AND_HARDWARE.md).
- Do not claim ONNX conversion exists for every model. SAM 2.1 ONNX ports exist (PL-33); the licence tag is not exposed on the ports' API metadata (UNVERIFIED, inherit from the Apache-2.0 base model per TE-01 only after reading each port's card). Qwen-Image-Layered ships as safetensors, ComfyUI bf16/fp8 and GGUF (PL-32), but running the layered GGUF in a C++ runner is **UNVERIFIED**.

## 6. Product concerns

### 6.1 Local rendering
See 4.2. Add: render in a **child process separate from the UI** so a crash does not lose the project; write frames to a cache keyed by (scene hash, frame index) so edits re-render only dirty ranges (RECOMMENDATION).

### 6.2 Project storage
RECOMMENDATION (details in UNIFIED_LAYER_ENGINE.md):
- A project is a **folder** (`MyProject.efm/`) with `project.scene.json`, `assets/` (content addressed by BLAKE3 or SHA-256), `derived/` (masks, depth maps, proxies, thumbnails, regenerable), `history/` (append-only patch log and checkpoints), `provenance/` (model name, version, seed, prompt per generated asset).
- Folder, not a single file, so Git, cloud-drive sync and external tools work; export to a zip bundle for sharing.
- OpenFilm stores films as web pages with versions in git (PS-14, VERIFIED for 0.3.1); we diverge by using a patch log so agent and human edits merge deterministically.

### 6.3 Asset management
- Import copies or hard-links into `assets/` by hash (de-duplicates, makes the project portable). A "link, do not copy" mode for multi-GB footage stores a relative or volume-relative reference with a re-link dialog.
- Proxies and thumbnails live under `derived/` and are always rebuildable.
- Fonts: record family, weight, source (system, bundled, downloaded) and the licence; refuse to embed fonts whose licence forbids it (RECOMMENDATION).

### 6.4 Model downloads
RECOMMENDATION, modelled on Kokon's verified behaviour (hardware-derived preset, ~12 GB first run, SHA-256 verified downloads, reuse of existing ComfyUI model folders, PL-29):
1. Ship the app with **no large models**. First run offers "Basic" (about 0.3 to 1 GB, see PERFORMANCE_AND_HARDWARE.md) and optional packs.
2. Download from a manifest (URL, size, SHA-256, licence, minimum app version), resume on failure, verify, then atomically move into the models folder.
3. Show the licence for each model **before** download and record acceptance. Gated models (SAM 3 `facebook/sam3`, `briaai/RMBG-2.0`, per TE-02 and TE-08) need the user's own Hugging Face acceptance; the app must not redistribute them.
4. Allow "use models I already have" folder pointers (Kokon, PL-29).
5. Store models outside the project folder (shared across projects), under the OS app-data directory.

### 6.5 Optional remote AI APIs
RECOMMENDATION: a provider interface with **per-provider data-flow disclosure** (what leaves the machine), user-owned keys stored in the OS keychain (Electron `safeStorage`, ASSUMPTION about API availability; not re-read), and a visible "ran locally / ran remotely" tag on each result. Scumble shows the same idea: status line says where each result ran (PL-30). Remote results are imported as Level 2 or Level 3 elements with provenance.

### 6.6 Local MCP
See MCP_AGENT_INTEGRATION.md. Summary: Streamable HTTP on 127.0.0.1 with a random bearer token and Origin validation, plus a stdio shim, as WeftCut does (PL-28, PL-37) and as the MCP spec requires for Origin (PL-09).

### 6.7 Secure filesystem access
RECOMMENDATION:
- The renderer has **no filesystem access**. All file operations go through the main/core process.
- Agents never receive raw paths. They receive **project handles and asset IDs** (see MCP_AGENT_INTEGRATION.md section 8). Imports by path are accepted only after a user-approved root grant, canonicalised (realpath) and checked for containment to defeat `..` and symlink escapes.
- The core runs with a per-project root; writes outside `project/` and the models directory are denied by default.
- Tokens, API keys and model licences live in the OS keychain or app-data, never in the project folder.

## 7. Recommended architecture

```
 +---------------------------------------------------------------------------+
 |                              USER'S MACHINE                               |
 |                                                                           |
 |  +-------------------+   IPC allow-list    +---------------------------+  |
 |  | Electron renderer |<------------------->|  Electron main process    |  |
 |  | (React UI, canvas,|   (no fs, no node)  |  window mgmt, updater,    |  |
 |  |  timeline, WebGPU |                     |  keychain, permissions    |  |
 |  |  preview)         |                     |  MCP HTTP server          |  |
 |  +-------------------+                     |  127.0.0.1:port/mcp       |  |
 |                                            |  + bearer + Origin check  |  |
 |  +-------------------+                     +-------------+-------------+  |
 |  | MCP stdio shim    |--- reads port/token -------------+|                |
 |  | (launched by      |                                  v                |
 |  |  Codex, Claude    |                     +---------------------------+  |
 |  |  Code, Gemini,    |                     |  CORE ENGINE (utility proc)|  |
 |  |  Cursor, Copilot) |                     |  canonical project model, |  |
 |  +-------------------+                     |  patch API, revisions,    |  |
 |                                            |  locks, asset store,      |  |
 |   Local agents (stdio or HTTP)             |  job queue, quality checks|  |
 |                                            +------+------+------+------+  |
 |                                                   |      |      |         |
 |        +------------------------------------------+      |      +------+  |
 |        v                                                 v             v  |
 | +---------------+  +--------------------+  +----------------+  +---------+|
 | | RENDER WORKER |  | AI WORKER          |  | HEAVY MODEL    |  | FFmpeg  ||
 | | headless/off- |  | onnxruntime-node   |  | SIDECAR        |  | LGPL    ||
 | | screen canvas |  | SAM2.1, BiRefNet,  |  | GGUF runner    |  | shared  ||
 | | frames->pipe  |  | LaMa, OCR, depth   |  | (CUDA/Vulkan/  |  | libs +  ||
 | |               |  | EPs: CUDA, CoreML, |  | Metal) layered |  | optional||
 | |               |  | DirectML, CPU      |  | decomposition  |  | GPL enc ||
 | +---------------+  +--------------------+  +----------------+  +---------+|
 |                                                                           |
 |  Project folder: project.scene.json, assets/, derived/, history/          |
 |  Models folder (OS app-data), downloaded on demand with SHA-256           |
 +----------------------------+----------------------------------------------+
                              | outbound only (optional)
                              v
        Remote AI APIs (user keys)        Relay for cloud agents (section 8 of
                                          MCP_AGENT_INTEGRATION.md)
```

Why this shape (RECOMMENDATION, with evidence):
- It mirrors the closest working analogue, WeftCut: Electron main hosts the localhost MCP server, a Rust/Node core is transport-free, a stdio shim exists for clients, FFmpeg has an LGPL decode lane and a GPL sidecar lane (PL-28, PL-37).
- It keeps heavy and fragile components (GGUF runner, GPU EPs) in separate processes that can crash, be replaced, or be downloaded optionally, as Kokon does with its sidecar (PL-29).
- It keeps the engine independent of the shell. HYPOTHESIS: if the Tauri spike passes on all three OS, the Electron main/renderer can be swapped for Tauri + Rust IPC while the core, workers and sidecars stay the same.

### 7.1 Build and complexity honesty

| Item | Burden | Label |
|---|---|---|
| Code signing and notarisation (macOS), SmartScreen reputation (Windows) | SynthCut and Scumble ship unsigned installers and warn users (CM-07, PL-30); WeftCut has no verified macOS installer (PL-28). Expect real cost | VERIFIED (competitor state); our cost ASSUMPTION |
| CUDA/cuDNN bundling | Large, version coupled; Kokon bundles CUDA runtime with the app (README: "the CUDA runtime comes with Kokon", PL-29) | VERIFIED (competitor); our cost ASSUMPTION |
| Three-OS CI with GPU tests | Hosted CI has no GPUs (ASSUMPTION); needs self-hosted runners or manual hardware matrix | ASSUMPTION |
| Native addons (napi-rs, ffmpeg-next) | WeftCut needs Node 24, Rust toolchain, libclang to build (PL-28) | VERIFIED |

### 7.2 MVP boundary
MVP uses only: Electron shell, core engine, proxies + preview, LGPL FFmpeg, ONNX Runtime CPU/DirectML/CoreML for SAM 2.1 tiny/small, BiRefNet lite, LaMa and PaddleOCR mobile, and remote API fallback for heavy decomposition. The GGUF sidecar and Qwen-Image-Layered are an **opt-in power pack**. Rationale and numbers are in PERFORMANCE_AND_HARDWARE.md.

## 8. Risks and open validation items

| # | Risk or unknown | Action | Label |
|---|---|---|---|
| R1 | WKWebView / WebKitGTK codecs and WebGPU unverified | Section 3 spike | UNVERIFIED |
| R2 | LGPL-only FFmpeg lacks software H.264/HEVC encode | Test hardware encoders and WebCodecs encode on tiers; decide on optional GPL pack | HYPOTHESIS |
| R3 | Electron installer size and memory on 8 GB laptops | Measure a blank Electron app plus preview of 1080p proxies | ASSUMPTION |
| R4 | Patent/royalty exposure for H.264/HEVC distribution | Out of scope here; needs counsel | UNVERIFIED |
| R5 | EP packaging per OS (CUDA, CoreML, DirectML) | Build a per-OS matrix in CI; DirectML is in sustained engineering (PL-08) | VERIFIED (status) |
| R6 | MCP spec moved to stateless revision 2026-07-28 while clients may still speak 2025-11-25 | Support both through the SDK (see MCP_AGENT_INTEGRATION.md) | VERIFIED (spec), UNVERIFIED (client uptake) |

## 9. Sources used in this file
All IDs are in SOURCE_REGISTER.md section 3 with URLs and retrieval date 2026-11-10: PL-01 (npm, crates.io, PyPI registries), PL-02 (Electron timelines), PL-03 (Tauri webview versions), PL-04 (Tauri sidecar), PL-05 (caniuse WebGPU), PL-07 (ffmpeg.org/legal), PL-08 (ONNX Runtime EP docs), PL-09 (MCP spec 2026-07-28), PL-22 to PL-25, PL-26 to PL-30, PL-32, PL-33, PL-36, PL-37.
