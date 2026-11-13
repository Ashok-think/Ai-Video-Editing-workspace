# OPEN SOURCE AND LICENSING

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (PL-xx, TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md, which holds the URL for each ID.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
**This is engineering research, not legal advice.** Licence readings below describe what the text says and the practical engineering consequence; they have not been reviewed by a lawyer. Where a legal conclusion is needed (GPL aggregation, AGPL network use, patents, trademarks) the label is UNVERIFIED until counsel confirms.
Nothing was built, run, or forked. Repositories were read from codeload tarballs and raw files only.

## 0. Bottom line

1. **RECOMMENDATION: do not fork a competitor.** The five closest products split cleanly: **MIT** (OpenFilm, WeftCut, FableCut), **GPL-3.0** (SynthCut, Scumble) and **AGPL-3.0-only** (Kokon). Copying code from the GPL and AGPL group would force our whole app under those licences (or require their authors' permission). The MIT group can be studied and selectively reused, with notices kept, but none of them contains an editable image/video decomposition engine (see COMPETITOR_MAP.md), so there is little to fork anyway.
2. **Use as dependencies:** Electron (MIT), ONNX Runtime (MIT), the official MCP TypeScript SDK (MIT), FFmpeg as **LGPL shared libraries**, HyperFrames (Apache-2.0, with a packaging caveat), permissive models (SAM 2.1, BiRefNet, LaMa, PaddleOCR, Qwen-Image-Layered: all Apache-2.0 or MIT per the register).
3. **Isolate or avoid:** GPL FFmpeg (separate optional process only), Remotion (custom licence, optional exporter only), non-commercial or gated models (FLUX dev, RMBG-2.0, SAM 3, ProPainter, Depth Anything Base/Large, Surya weights, Qwen-Image 2.1 under `qwen-research`).
4. **Re-verified claims:** OpenFilm TRADEMARK.md (PS-04), OpenFilm bundled GPL FFmpeg (PS-05) and HyperFrames scoped packages with no licence field (PS-08) all hold; details in section 2.

## 1. Licence landscape at a glance

| Project | Repo | SPDX / licence | Stars (2026-11-10) | Last push | Stack | Source |
|---|---|---|---|---|---|---|
| OpenFilm | openfilm/openfilm | MIT; name and logo excluded | 5,558 | 2026-11-09 | Node packages + Electron desktop (`electron ^44.4.0`), Playwright | PL-21, PL-22, PL-23 |
| FableCut | ronak-create/FableCut | MIT | 786 | 2026-10-30 | Zero-dependency Node server + browser UI, ffmpeg on PATH | PL-26 |
| SynthCut (Relo) | Relo-video/SynthCut | GPL-3.0-or-later | 47 | 2026-07-21 | Electron + Remotion + onnxruntime-node + bundled GPL FFmpeg + whisper.cpp | PL-27 |
| WeftCut | WeftCut/WeftCut | MIT | 326 | 2026-11-10 | Electron 44, TypeScript, Rust (napi-rs), PixiJS/WebGPU, LGPL + GPL FFmpeg lanes | PL-28 |
| Kokon | GabrieleLozupone/kokon | AGPL-3.0-only (CLA lets the maintainer relicense; commercial licences available) | 326 | 2026-11-06 | Tauri 2 + Rust + stable-diffusion.cpp sidecar + `onnxruntime-web` | PL-29 |
| Scumble | DenRakEiw/scumble | GPL-3.0 | 174 | 2026-11-10 | Electron + ComfyUI/API providers + Rust kernels + `onnxruntime-node` | PL-30 |
| HyperFrames | heygen-com/hyperframes | Apache-2.0 repo; most `@hyperframes/*` npm packages have no licence field | 81,828 (PS-07) | 2026-11-10 (PS-07) | Bun/TypeScript monorepo | PS-07, PL-24 |
| Remotion | remotion-dev/remotion | Custom licence (SPDX NOASSERTION) | 72,067 (PS-09) | n/a | React + headless Chromium renderer | PS-09, PL-25 |

(Stars and dates are time sensitive; they come from the GitHub REST API on the retrieval date, PL-36.)

## 2. Re-verification of earlier claims (PS-04, PS-05, PS-06, PS-08)

| Claim | Result | Evidence | Label |
|---|---|---|---|
| **PS-04 OpenFilm TRADEMARK.md** | Holds. The MIT licence covers code, "not the OpenFilm name and logo". Without written permission you cannot name a modified version, product, hosted service or company "OpenFilm" or something confusable, use the logo, suggest endorsement, or use "openfilm" in a domain, package or account name "in a way that looks official". You can say "made with OpenFilm", "works with OpenFilm", "for the OpenFilm format", and fork while working on upstream changes. The file in the 0.3.2 npm tarball is byte-identical to the one on `main` | `TRADEMARK.md` in tarball and repo (`diff` identical) | VERIFIED |
| **PS-05 installer bundles GPL FFmpeg** | Holds from source. `apps/desktop/src/ffmpeg-runtime.mjs` states the installer ships its own ffmpeg/ffprobe in `runtime/ffmpeg` "with their license" and that these are "Static builds (GPL-3.0, as published)", pinned by SHA-256: Shaka static-ffmpeg-binaries n8.1.2-1 on macOS, gyan.dev essentials 9.0.2 on Windows. Installer binaries were **not** downloaded, so the claim "the shipped .dmg/.exe contains GPL FFmpeg" is inferred from the release script description | source file | VERIFIED (source), UNVERIFIED (binary) |
| **PS-06 OpenFilm has no MCP server** | Holds (0.3.2 package and `main`), see MCP_AGENT_INTEGRATION.md section 2 | npm tarball, repo tarball, issue search (12 hits, none an MCP server) | VERIFIED |
| **PS-08 HyperFrames scoped packages lack a licence field** | Holds. Registry `license` is null for `@hyperframes/core`, `player`, `producer`, `engine`, `studio`, `sdk`, `shader-transitions`, `aws-lambda`, `gcp-cloud-run`, `inspector` (all 0.9.28). `@hyperframes/share` and unscoped `hyperframes` declare Apache-2.0. The extracted `@hyperframes/core` tarball has a `LICENSE` file with Apache License 2.0 text but `package.json` lacks `license`. Repo LICENSE is Apache-2.0 | npm registry JSON, tarball | VERIFIED |

Consequences:
- **OpenFilm (RECOMMENDATION):** we may read and implement the OpenFilm film dialect and name an exporter "OpenFilm export" or "for the OpenFilm format". We may not call our product, package or domain "openfilm*", reuse its logo, or imply endorsement. If we copy MIT code we keep the copyright notice and licence text. If we ship OpenFilm's FFmpeg download logic, we inherit a GPL redistribution duty (source offer) for those binaries.
- **HyperFrames (RECOMMENDATION):** the repo-level Apache-2.0 plus the `LICENSE` in each tarball is likely sufficient evidence, but automated licence scanners will flag null licence fields. Pin versions, record the tarball `LICENSE` hash in our SBOM, and open an upstream issue asking for `"license": "Apache-2.0"` in each `package.json`. Whether a null field has legal weight is UNVERIFIED (legal reading).

## 3. Project-by-project study

### 3.1 OpenFilm (MIT, name excluded)
- **What it is (VERIFIED):** "films as web pages" plus a CLI and Studio editor; package `openfilm` 0.3.2, MIT, `bin` is only `openfilm`; exports `film-doc`, `render`, `skills`, `studio`; depends on `playwright-core` 1.61.1 only (PL-21, PL-22). Desktop app is Electron with `electron-updater`, bundling agent adapters (`@agentclientprotocol/claude-agent-acp`, `codex-acp`, `pi-coding-agent`) (PL-23).
- **Reusable:** the film dialect and SPEC (TE-25); skills/manual concept. Code is MIT.
- **Do not copy:** name, logo, GPL FFmpeg download pins as a licence shortcut.
- **Known weaknesses (VERIFIED report from one user):** issue #303 lists 46 defects on a 30 minute 1080p render, including render cannot resume and clip properties cannot be keyframed (CM-19).
- **Verdict:** **Use as import/export target; study; selectively reuse small MIT modules after audit.** Not a base to fork: it has no layer decomposition and no MCP server.

### 3.2 FableCut (MIT)
- **What (VERIFIED):** `fablecut` 1.18.0, "Zero-dependency browser video editor that AI agents can drive: JSON timeline, MCP server, REST API"; Node 18+, Chromium browser, ffmpeg on PATH; proxies, WebCodecs export lane, realtime MediaRecorder fallback; registers MCP server and three skills on install; listed in the official MCP registry (PL-26). No `package-lock.json` (zero dependencies means a tiny supply chain, but also no pinned lock).
- **Reusable:** JSON timeline ideas, MCP tool vocabulary, edit-ops and history modules as reading material. MIT with notice.
- **Weakness:** browser-based plus server; not a packaged desktop app with GPU model runners.
- **Verdict:** **Study; selective reuse of small modules.**

### 3.3 SynthCut by Relo (GPL-3.0-or-later)
- **What (VERIFIED):** Electron + `@aive/core`, `@aive/mcp` (94 MCP tools in README, CM-07 recorded 85 earlier), Remotion 4.0.481+, `onnxruntime-node ^1.26.0`, `ws`; Windows installer only ("no packaged installer for macOS or Linux yet"); bundles GPL FFmpeg as a subprocess, whisper.cpp (MIT) with `ggml-base.en.bin`, YuNet face model, an open font. Its own THIRD_PARTY_LICENSES says Remotion is "source-available, not OSI open-source" and "companies with 4 or more people need a paid license" (PL-27). Lockfile lists `@remotion/web-renderer` as `UNLICENSED` and `@remotion/compositor-*` with no licence field.
- **Contamination:** the project is GPL-3.0-or-later; any code we copy makes our combined work GPL.
- **Verdict:** **Study only / avoid code reuse.** Useful as evidence that a 94-tool MCP surface is shippable, and for its licence-notice format.

### 3.4 WeftCut (MIT)
- **What (VERIFIED):** v0.6.0, MIT; Electron 44, Node 24, TypeScript 7, Rust napi-rs core, PixiJS v8 WebGPU/WebGL preview, WebCodecs, mediabunny; MCP over Streamable HTTP on localhost with bearer token, stdio shim, history lock, single-writer actor; `docs/licensing.md` explains **two FFmpeg lanes** (LGPL shared libs for in-process decode, GPL CLI sidecar for encode) and build-time compliance gates (PL-28, PL-37). Lockfile: 1,000 packages, 798 MIT, 66 ISC, 53 Apache-2.0, **25 MPL-2.0**, no GPL/AGPL flagged (PL-28).
- **MPL-2.0 note (ASSUMPTION):** MPL-2.0 is file-level copyleft; using unmodified MPL packages as dependencies is normally fine, modifying them requires publishing those files. Counsel to confirm.
- **Reusable:** architecture and compliance patterns; MIT code with notice. Build burden is high (Node 24, Rust toolchain, libclang, per-OS C/C++ tools, `npm run bootstrap` fetching ffmpeg) (PL-28).
- **Verdict:** **Best architectural study target; selective code reuse possible; do not fork the whole editor** (it is a conventional NLE with no decomposition; macOS installer not verified).

### 3.5 Kokon (AGPL-3.0-only)
- **What (VERIFIED):** v0.12.0 Tauri 2 + React 19 + Rust workspace (`qls-core`, `qls-service`), `onnxruntime-web 1.30.0`, `ort =2.0.0-rc.14` for CPU matting, stable-diffusion.cpp sidecar (CUDA 12, Vulkan, Metal builds pinned by SHA-256 in `engine.json`), model presets by VRAM (about 12 GB first download), MCP server and local HTTP API, Docker image for CUDA. NOTICE: AGPL-3.0-only; "Commercial licenses for uses the AGPL does not allow are available from the copyright holder"; CLA grants the maintainer relicensing rights (PL-29).
- **Model licence trap (VERIFIED):** Qwen-Image 2.1 Turbo and its GGUF carry licence `other`, name `qwen-research` on Hugging Face, and Kokon's README says images are "for non-commercial use because of the model's license" (PL-29, PL-34).
- **Contamination:** AGPL covers network use; embedding any Kokon code in a hosted service or distributed app would trigger AGPL obligations (legal reading UNVERIFIED).
- **Verdict:** **Study only** (the sidecar-with-presets pattern is useful and is described in DESKTOP_ARCHITECTURE.md). Avoid code reuse. Do not use `qwen-research` weights in a commercial product.

### 3.6 Scumble (GPL-3.0)
- **What (VERIFIED):** v0.1.53, GPL-3.0, Windows only, Electron; AI image editor on ComfyUI, Comfy Cloud or provider API keys; 118 MCP tools; ships a `.mcpb` for Claude Desktop and `server.json` for the registry; `onnxruntime-node ^1.29.0`, `@comfyorg/sdk`, `@modelcontextprotocol/sdk`; Rust tile engine; PSD/OpenRaster export with layers; lockfile 477 packages, only flagged item `node-forge` `(BSD-3-Clause OR GPL-2.0)` which is a dual licence (choose BSD) (PL-30).
- **Verdict:** **Study only.** Useful references: the `.mcpb` packaging, the "where it ran" status line, layered PSD/OpenRaster export behaviour.

### 3.7 HyperFrames (Apache-2.0)
- **What (VERIFIED):** composition HTML with `data-composition-id`, `data-start`, `data-duration`, `data-track-index`, paused GSAP timeline (TE-26); monorepo; npm packages at 0.9.28 (PL-24).
- **Apache-2.0 benefits:** explicit patent grant and permissive reuse with NOTICE preservation.
- **Verdict:** **Use as a dependency / import-export adapter**, with the packaging caveat in section 2.

### 3.8 Remotion (custom licence)
- **What (VERIFIED, PL-25):** "Remotion License": free for individuals, for-profit organisations with up to 3 employees, non-profits, and evaluation; larger for-profit organisations need a company licence; "It is not allowed to copy or modify Remotion code for the purpose of selling, renting, licensing, relicensing, or sublicensing your own derivate of Remotion"; the LICENSE.md notes that Remotion 5.0 will change the licence slightly. npm `remotion` 4.0.542 licence field "SEE LICENSE IN LICENSE.md" (PL-01). The company price was not verified (PS-11 says do not use $250).
- **Consequence (RECOMMENDATION):** never make Remotion a required runtime dependency of a redistributed product; offer it as an **optional exporter** where the user (or their company) holds the appropriate licence, and say so in the UI.
- **Verdict:** **Optional dependency only; avoid as core.**

### 3.9 FFmpeg
See DESKTOP_ARCHITECTURE.md section 4.1. Summary: default LGPL-2.1+; GPL when GPL parts are enabled; **no proprietary licence available** (PL-07). `ffmpeg-static` npm is GPL-3.0-or-later (PL-01). WeftCut's two-lane design is the most careful pattern observed (PL-28). **Verdict: use as dependency (LGPL shared build); GPL encoder only as an optional separate-process download with a source offer.**

## 4. Dependency licence scan (from lock files)

Method: counted the `license` field for every package in each `package-lock.json` (VERIFIED for these fields; transitive licences not independently audited; packages with `null` are unknown).

| Project | Packages | Notable findings | Source |
|---|---|---|---|
| SynthCut | 769 | MIT 597, ISC 92, Apache-2.0 15, BSD 22, **GPL-3.0-or-later 4 (its own workspace packages)**, `@remotion/web-renderer` UNLICENSED, `@remotion/compositor-*` null (Remotion's custom licence) | PL-27 |
| WeftCut | 1,000 | MIT 798, ISC 66, Apache-2.0 53, **MPL-2.0 25**, BSD 32, null 3 | PL-28 |
| Kokon (npm) | 165 | MIT 86, Apache-2.0 26 (+ dual forms), BSD-3 12, MPL-2.0 12; Rust crates not scanned | PL-29 |
| Scumble | 477 | MIT 372, ISC 44, Apache-2.0 19, BSD 25; `node-forge` dual BSD-3 OR GPL-2.0 | PL-30 |
| OpenFilm | pnpm workspace | `openfilm` depends only on `playwright-core` 1.61.1; desktop adds ACP agent adapters, `electron-updater`, `undici`, `diff`; pnpm lock has no licence field so no scan | PL-21, PL-23 |
| FableCut | none | no dependencies, no lock | PL-26 |

RECOMMENDATION for our own repo: run `license-checker`/`cargo deny`/`pip-licenses` in CI, fail on GPL/AGPL/SSPL/BUSL/CC-BY-NC in the shipped dependency graph (excluding the optional sidecar pack), produce a THIRD_PARTY notice at build time (WeftCut and SynthCut both ship generated notices, PL-27, PL-28).

## 5. Model licences (rows cite the register)

| Model / tool | Licence as recorded | Register row | Decision (RECOMMENDATION) |
|---|---|---|---|
| SAM 1, SAM 2, SAM 2.1 | Apache-2.0 (cards and repo) | TE-01 | **Ship** (default segmenter). ONNX ports by `onnx-community` expose no licence tag in API metadata (PL-33): read each card before redistribution (UNVERIFIED) |
| SAM 3 / 3.1, SAM-Audio | SAM License, gated; redistribution only under same agreement; bans on weapons/military end uses; legal reading UNVERIFIED | TE-02, TE-03, TE-05 | **User-downloads-it-themselves only**; do not bundle or mirror |
| HQ-SAM, EfficientSAM, Grounding DINO, Florence-2 | Apache-2.0, Apache-2.0, Apache-2.0, MIT | TE-06 | Optional |
| YOLO11 (Ultralytics) | AGPL-3.0 | TE-06 | **Avoid** (contamination) |
| BiRefNet (and lite, HR, matting) | MIT | TE-07 | **Ship** (matting) |
| RMBG-2.0 / 1.4 | `other` / bria licences, gated; terms unreadable without acceptance | TE-08 | **Avoid** (commercial terms UNVERIFIED) |
| MODNet, ViTMatte | Apache-2.0 / MIT (repo), Apache-2.0 (cards) | TE-09 | Optional light matting (MODNet ONNX is 25.9 MB, PL-34) |
| LaMa (big-lama) | Apache-2.0 | TE-10 | **Ship** (inpainting) |
| SD 1.5 inpainting / SDXL inpainting | CreativeML OpenRAIL-M / OpenRAIL++ (use-based restrictions) | TE-10 | Avoid for default; review use restrictions |
| FLUX.1 Fill / Kontext dev, FLUX.2-dev | Non-commercial licences, gated | TE-11 | **Avoid** |
| FLUX.2-klein-4B | Apache-2.0 | TE-11 | Candidate; inpaint capability UNVERIFIED |
| Qwen-Image, Qwen-Image-Edit, Edit-2509 | Apache-2.0 | TE-12 | Candidate for edit/generate power pack |
| **Qwen-Image-Layered** | Apache-2.0 (card and repo) | TE-17 | **Power pack**; 57.7 GB repo, quantised variants below (PL-32) |
| **Qwen-Image 2.1 Turbo** (+ GGUF) | `other`, name `qwen-research`; Kokon says non-commercial | PL-29, PL-34 | **Avoid** in commercial builds |
| PaddleOCR, PP-OCRv5, PaddleOCR-VL | Apache-2.0 | TE-13 | **Ship** (mobile det+rec) |
| Tesseract, EasyOCR | Apache-2.0 | TE-14 | Fallback |
| Surya | Code Apache-2.0, weights modified AI Pubs Open RAIL-M (free only for research, personal, startups under $5M); older cards cc-by-nc-sa-4.0 | TE-15 | **Avoid** |
| see-through (anime) | Code Apache-2.0; layerdiff weights openrail++ | TE-18 | Study; niche |
| Aixio Layer v2 | No SPDX licence, no weights published | TE-19 | Cannot use |
| Depth Anything V2 Small, DA3 Small/Base | Apache-2.0 | TE-21 | Use Small/Base only |
| Depth Anything V2 Base/Large, DA3 Large/Giant, Video-DA Large | CC-BY-NC-4.0 | TE-21 | **Avoid** |
| Cutie, XMem | Repo MIT; weights licence UNVERIFIED | TE-22 | Check weights before use |
| ProPainter | S-Lab License 1.0, non-commercial | TE-23 | **Avoid** (commercial) |
| Demucs (adefossez fork) | MIT; music-trained | TE-24 | Optional audio stems |
| Whisper via whisper.cpp | MIT (SynthCut notice) | PL-27 | Optional captions |
| Font identification | No verified open model | TE-16 | Do not claim |

Rules (RECOMMENDATION):
1. Every model has a manifest entry with SPDX or licence name, URL, SHA-256, size and a flag `commercial_ok: true|false|unknown`. Unknown is treated as false in commercial builds.
2. Only ship or mirror models whose licences allow redistribution. Gated or custom-licence models are downloaded by the user directly from the publisher after the user accepts the terms.
3. Show the licence summary at install; record acceptance.
4. Outputs: Apache/MIT model outputs are not restricted by the model licence in the cards read (ASSUMPTION: no output clause was seen in the Apache-2.0 cards; custom licences may add output terms and must be read).

## 6. Reuse table

Verdict key: **Reuse code** (copy with notice, MIT/Apache only), **Dependency** (consume as package/binary), **Study only** (read, do not copy), **Avoid**.

| Item | Licence | Verdict | What to take | Contamination / risk | Build complexity | GPU requirement |
|---|---|---|---|---|---|---|
| OpenFilm film dialect and SPEC | MIT | **Dependency / adapter** (import-export) | film.html structure, overrides, `window.film` contract (TE-25) | Name/logo excluded (PS-04); do not use "openfilm" in names | Low | None |
| OpenFilm code (`film-doc`, render) | MIT | **Reuse code (selective)** after audit | parsers, problems checker | Keep notices; GPL FFmpeg only if we copy its download pins | Low to medium | None |
| OpenFilm desktop FFmpeg pins | MIT code, GPL binaries | **Study only** | Hash-pinned download idea | Redistributing GPL binaries needs a source offer | Medium | None |
| FableCut | MIT | **Reuse code (selective)** / study | JSON timeline, edit-ops, MCP tool vocabulary | Low | Low | None |
| SynthCut | GPL-3.0-or-later | **Study only / Avoid** | Notice format, tool-count evidence | Copying makes our app GPL; Remotion terms | Medium | Optional (onnxruntime) |
| WeftCut | MIT (+ LGPL libs, GPL CLI) | **Study; Reuse code (selective)** | MCP host, stdio shim, history lock, licensing gates, preview/export pipeline ideas | MPL-2.0 deps need notice; do not link GPL FFmpeg in-process | High (Node 24, Rust, libclang) | Optional (WebGPU) |
| Kokon | AGPL-3.0-only | **Study only** | Hardware-preset model download, sidecar layout | AGPL network clause; CLA gives maintainer relicensing rights; `qwen-research` model licence | High (Rust, CUDA/Vulkan/Metal) | NVIDIA 8-12 GB, AMD/Intel 12 GB+, Apple Silicon (PL-29) |
| Scumble | GPL-3.0 | **Study only** | `.mcpb` packaging, "where it ran" UX, layered PSD export | Copying makes our app GPL | High | Optional (ComfyUI) |
| HyperFrames | Apache-2.0 (repo); null licence fields on scoped npm | **Dependency / adapter** | composition format, `hyperframes` CLI | Record tarball LICENSE; ask upstream to fix metadata | Medium (Bun monorepo) | None |
| Remotion | Custom | **Dependency (optional exporter), Avoid as core** | React-to-video export for licensed users | Company licence at 4+ employees; no derivative selling | Medium | None |
| Electron | MIT | **Dependency** | Shell | Chromium notices | Medium | None |
| Tauri 2 | Apache-2.0 OR MIT | **Dependency (alternative shell)** | Shell | System-webview variance | Medium | None |
| ONNX Runtime | MIT | **Dependency** | Inference | EP packaging | Medium | CUDA/CoreML/DirectML/CPU |
| FFmpeg LGPL build | LGPL-2.1+ | **Dependency** | decode/mux/filters | Follow the ffmpeg.org checklist (PL-07) | Medium | Optional HW encoders |
| FFmpeg GPL build | GPL-3 | **Isolate (optional sidecar)** | x264/x265 encode | Source offer; separate process | Low | None |
| `ffmpeg-static` npm | GPL-3.0-or-later | **Avoid** | n/a | GPL binary inside npm | Low | None |
| MCP TypeScript SDK | MIT | **Dependency** | protocol | none | Low | None |
| stable-diffusion.cpp | MIT (repo; Kokon pins builds) | **Dependency (power pack)** | GGUF runner | Model licences decide; layered-model support UNVERIFIED | Medium | CUDA/Vulkan/Metal |
| YOLO / Ultralytics | AGPL-3.0 | **Avoid** | n/a | AGPL | n/a | n/a |

## 7. Commercial and redistribution restrictions to track

| Topic | Restriction | Action |
|---|---|---|
| GPL/AGPL code | Copying forces the same licence on the combined work | Do not copy SynthCut, Scumble, Kokon, Velorn, Frontstage, OpenChatCut (PS-12 licences, unverified today) |
| FFmpeg | LGPL checklist or GPL consequences (PL-07) | Default LGPL; GPL only as separate optional pack |
| Codecs and patents | H.264/HEVC/AAC royalties not researched | UNVERIFIED; counsel |
| Trademarks | OpenFilm name/logo (PL-22); other competitor marks unchecked; registers were unreachable earlier (PS-13) | Choose our own name; run a fresh name check; no legal clearance claimed |
| Fonts | Licence per font (Inter is SIL OFL 1.1 per OpenFilm and Kokon notices, PL-22, PL-29) | Embedding rules in the font manifest |
| Voice/music/SFX libraries | OpenFilm excludes `library/audio`, `voices`, `models` from its npm package (PL-21) | Record the licence per asset |
| Model terms | See section 5 | Manifest flags |
| Remote APIs | Provider terms and data retention | Disclose; user keys |

## 8. Open items
1. Counsel review of GPL aggregation for the optional encoder sidecar, MPL-2.0 handling, and Apache/MIT notice obligations. UNVERIFIED.
2. Read the licence of each `onnx-community` port before redistribution. UNVERIFIED.
3. Cutie/XMem weights licence. UNVERIFIED.
4. FLUX.2-klein-4B inpainting capability. UNVERIFIED.
5. Layered-model support in a C++ runner. UNVERIFIED.

## 9. Sources used in this file
All IDs are in SOURCE_REGISTER.md section 3 with URLs and retrieval date 2026-11-10: PL-01, PL-07, PL-21 to PL-30, PL-33, PL-34, PL-36; TE-01 to TE-27, CM-07, CM-19, PS-04 to PS-12 from earlier features.
