# PERFORMANCE AND HARDWARE

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (PL-xx, TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md, which holds the URL for each ID.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.

**Timing rule:** every timing, memory-use or throughput figure in this file is labelled **ASSUMPTION** or **HYPOTHESIS** unless it is quoted from a README, model card, or issue, in which case the source ID is given and the hardware it was measured on is named. No model was downloaded or run. File sizes are real: they come from the Hugging Face `tree` API on the retrieval date (PL-31 to PL-34) and sums are simple arithmetic on those sizes (VERIFIED arithmetic).

## 0. Bottom line

1. **RECOMMENDATION:** The MVP must **not** require a GPU or a 40 GB generative model. Build the MVP around a **small-model layer assist pipeline** (auto-segment, matting, OCR, inpainting) that downloads about **0.4 to 0.6 GB** and runs on a CPU-only 8 GB laptop for single images. Treat the large generative decomposition model (Qwen-Image-Layered, 57.7 GB in its reference repo) as an **opt-in power pack or remote API**.
2. **Video decomposition on ordinary laptops must be chunked, keyframe-driven and resumable.** Per-frame matting of long clips on CPU is too slow to be interactive (ASSUMPTION, section 6); the design is "propose, review, propagate".
3. **GPU is an accelerator, never a requirement.** Every feature has a CPU or remote fallback (section 7).
4. **Competitor evidence for realistic GPU needs (VERIFIED):** Kokon's minimum for local Qwen-Image 2.1 editing is NVIDIA 12 GB VRAM (8 GB beta) or Apple Silicon, with about 12 GB of model downloads (PL-29). A generative-only product therefore excludes most ordinary laptops. This is the main reason for the layered, small-model MVP.

## 1. Hardware tiers

| Tier | Definition | Typical machine (examples, ASSUMPTION) | RAM | VRAM / accelerator | Storage free for app + models + cache |
|---|---|---|---|---|---|
| **T0** | CPU-only 8 GB laptop | 4 to 8 core x86 or ARM, no discrete GPU, 8 GB RAM | 8 GB | none (integrated GPU not used for AI) | 10 GB |
| **T1** | 16 GB laptop, integrated GPU | Intel Iris/Arc iGPU, AMD Radeon iGPU | 16 GB shared | iGPU via DirectML/Vulkan/OpenVINO (shared memory) | 20 GB |
| **T2** | Discrete GPU, 8 GB VRAM | RTX 3060 Ti / 4060 class, RX 7600 class | 16 GB | 8 GB | 40 GB |
| **T3** | Discrete GPU, 12 to 24 GB VRAM | RTX 3060 12 GB, 4070, 4080, 4090, RX 7900 XTX | 32 GB | 12 to 24 GB | 100 GB |
| **T4** | Apple Silicon | M1 to M4, 8 / 16 / 24 / 32+ GB unified memory | 8 to 64 GB unified | Metal / CoreML / ANE | 20 to 100 GB |

Evidence for the tier boundaries:
- Kokon's published matrix: NVIDIA 12 GB VRAM minimum (8 GB in beta, tested by users on RTX 3060 Ti and RTX 5050 Laptop), AMD and Intel via Vulkan at 12 GB or more (Intel Arc 12 GB+ beta), Apple M1 or newer; recommended NVIDIA 16 GB+ (PL-29). Mac presets are named by unified memory (16 to 24 GB, 32 to 36 GB, 48 GB, 64 GB+) and "the graphics part can use only about two thirds of it" (VERIFIED, PL-29).
- ProPainter's README GPU table: 1280x720, 50 frames needs 28 GB fp32 or 19 GB fp16 and 80 frames is out of memory at fp32 (25 GB fp16); 720x480, 80 frames needs 13 GB fp32 or 8 GB fp16 (VERIFIED, TE-23). This shows why video inpainting is T3 or remote only (and ProPainter is non-commercial anyway, TE-23).

## 2. Model download sizes (Hugging Face API, retrieved 2026-11-10)

Sizes are LFS file sizes in decimal MB (1 MB = 1,000,000 bytes). "Total" is the sum over every file in the repo (many repos hold several formats).

### 2.1 Segmentation: SAM 2.1 (Apache-2.0, TE-01)

| Variant | Params (README table) | Weights `.pt` | `model.safetensors` | Repo total | Video speed on A100 (README) |
|---|---|---|---|---|---|
| `facebook/sam2.1-hiera-tiny` | 38.9 M | 156.0 MB | 155.9 MB | 0.312 GB | 91.2 FPS |
| `facebook/sam2.1-hiera-small` | 46 M | 184.4 MB | 184.3 MB | 0.369 GB | 84.8 FPS |
| `facebook/sam2.1-hiera-base-plus` | 80.8 M | 323.6 MB | 323.5 MB | 0.647 GB | 64.1 FPS |
| `facebook/sam2.1-hiera-large` | 224.4 M | 898.1 MB | 897.9 MB | 1.796 GB | 39.5 FPS |

Source for sizes: PL-31. Source for params and FPS: SAM 2 README table; "Speed measured on an A100 with torch 2.5.1, cuda 12.4" (PL-35). An A100 is a data-centre GPU; consumer and CPU speeds are far lower (HYPOTHESIS, no consumer figure sourced).

ONNX ports (`onnx-community/sam2.1-hiera-*-ONNX`; licence tag not exposed by API, UNVERIFIED, PL-33). Two graphs: `vision_encoder` and `prompt_encoder_mask_decoder` (decoder is the same in all sizes):

| Port | vision_encoder fp32 | fp16 | int8 | q4f16 | Decoder (fp32 / fp16 / q4f16) |
|---|---|---|---|---|---|
| tiny | 134.1 MB | 67.0 MB | 52.6 MB | 28.5 MB | 21.0 / 10.5 / 4.6 MB |
| small | 162.5 MB | 81.2 MB | 59.7 MB | 32.5 MB | 21.0 / 10.5 / 4.6 MB |
| base-plus | 305.7 MB | 152.8 MB | 98.9 MB | 54.3 MB | 21.0 / 10.5 / 4.6 MB |
| large | 888.6 MB | 444.3 MB | 251.5 MB | 139.9 MB | 21.0 / 10.5 / 4.6 MB |

Design consequence (VERIFIED arithmetic, RECOMMENDATION): the encoder runs once per image, the small decoder runs per click, so interactive "select object" costs one encoder pass plus millisecond-scale decoder passes (the speed claim itself is ASSUMPTION). Tiny fp16 plus decoder fp16 is **77.5 MB**.

### 2.2 Matting and background removal

| Model | Licence (register) | File | Size | Source |
|---|---|---|---|---|
| BiRefNet (PyTorch) | MIT (TE-07) | `model.safetensors` | 444.5 MB | PL-31 |
| BiRefNet_lite (PyTorch) | MIT | `model.safetensors` | 177.6 MB | PL-31 |
| `onnx-community/BiRefNet_lite-ONNX` | MIT (card) | `model.onnx` / `model_fp16.onnx` | 224.0 / 114.5 MB | PL-33 |
| `onnx-community/BiRefNet-ONNX` | MIT (card) | `model.onnx` / `model_fp16.onnx` | 972.7 / 489.7 MB | PL-33 |
| `Xenova/modnet` (ONNX) | Apache-2.0 (TE-09) | `model.onnx` / fp16 / uint8 | 25.9 / 13.0 / 6.6 MB | PL-34 |

BiRefNet README figures (VERIFIED, PL-35): at 1024x1024, FP16 inference runs at "17 FPS" with "3.45GB GPU memory" on a single RTX 4090 (dated 2025-01-06); the README table lists inference GPU memory 4.8 GB FP32 and 3.5 GB FP16; runtimes 86.8 ms (A100 FP32), 69.4 ms (A100 FP16), 95.8 ms (4090 FP32), 57.7 ms (4090 FP16), 384 ms (V100 FP32), 152 ms (V100 FP16). The `refine_foreground` step is "~80ms now on 5090". These are GPU figures at 1024 px; CPU figures are not given.

### 2.3 Inpainting (fill what was behind a removed layer)

| Model | Licence | File | Size | Source |
|---|---|---|---|---|
| `smartywu/big-lama` | Apache-2.0 (TE-10) | `big-lama.zip` | 381.4 MB | PL-31 |
| `Carve/LaMa-ONNX` | Apache-2.0 (card) | `lama.onnx`, `lama_fp32.onnx` | 207.5 MB, 208.0 MB | PL-33 |
| `anyisalin/big-lama-onnx` | no licence in card metadata (UNVERIFIED) | `model.onnx`, `model_fp16.onnx` | 207.5 MB each (fp16 file has the same size as fp32: suspicious, UNVERIFIED) | PL-33 |

### 2.4 OCR (PaddleOCR PP-OCRv5, Apache-2.0, TE-13)

| Repo | Total repo size | Largest weight |
|---|---|---|
| `PaddlePaddle/PP-OCRv5_mobile_det` | 0.005 GB | n/a (small) |
| `PaddlePaddle/PP-OCRv5_mobile_rec` | 0.017 GB | `inference.pdiparams` 16.5 MB |
| `PaddlePaddle/PP-OCRv5_server_det` | 0.088 GB | `inference.pdiparams` 87.9 MB |
| `PaddlePaddle/PP-OCRv5_server_rec` | 0.085 GB | `inference.pdiparams` 84.4 MB |

Source: PL-34. Note: these are Paddle-format weights. Running them in ONNX Runtime requires a conversion step or the PaddleOCR runtime; I did not verify an official ONNX release or its size (UNVERIFIED). Tesseract (Apache-2.0, TE-14) is the fallback with no GPU need.

### 2.5 Generative layered decomposition: Qwen-Image-Layered (Apache-2.0, TE-17)

| Variant | Files | Size | Source |
|---|---|---|---|
| `Qwen/Qwen-Image-Layered` (reference diffusers repo) | transformer 5 shards (9.97, 9.99, 9.99, 9.93, 0.98 GB), text_encoder 4 shards (4.97, 4.99, 4.93, 1.69 GB), VAE 253.8 MB | **57.72 GB total** (33 files); transformer about 41.0 GB, text encoder about 16.6 GB | PL-32 |
| `Comfy-Org/Qwen-Image-Layered` | `qwen_image_layered_bf16.safetensors` 40.86 GB; `qwen_image_layered_fp8mixed.safetensors` 20.53 GB; VAE 253.8 MB | 61.65 GB total in repo (text encoder not in the three listed files) | PL-32 |
| `unsloth/Qwen-Image-Layered-GGUF` | Q2_K 7.74 GB; Q3_K_M 9.01 GB; Q3_K_S 9.22 GB; Q3_K_L 10.58 GB; Q4_0 11.85 GB; Q4_K_S 12.41 GB; Q4_K_M 12.84 GB; Q4_1 12.84 GB; Q5_K_M 15.40 GB; Q6_K 17.95 GB; Q8_0 22.35 GB; BF16/F16 40.87 GB | repo total 325.8 GB (all quants plus extras) | PL-32 |
| `OzzyGT/qwen-image-layered-bnb-4bit-transformer` | 2 shards (10.00 GB + 1.58 GB) | 11.58 GB | PL-32 |
| `OzzyGT/qwen-image-layered-bnb-4bit-text-encoder` | 2 shards (4.98 GB + 1.26 GB) | 6.24 GB | PL-32 |
| `zimengxiong/Qwen-Image-Layered-6bit` | transformer and text encoder shards of about 2.1 GB each | 31.01 GB | PL-32 |
| Other derivatives | T5B FP8, Disty0 SDNQ uint4, OzzyGT torchao float8 and SDNQ variants, `Rushikesh1907/Image_Layered` (81 downloads) | not sized | PL-32, TE-20 |

What the README says (VERIFIED, PL-32/PL-35): decomposes an image into multiple RGBA layers; example uses `num_inference_steps: 50`; `resolution: 640` with buckets 640 and 1024, "For this version, 640 is recommended"; no VRAM or timing figure is stated in the card text I read.
What it means (VERIFIED arithmetic + ASSUMPTION): a 4-bit transformer plus 4-bit text encoder is about **17.8 GB on disk** (11.58 + 6.24); a Q4_K_M GGUF transformer alone is 12.84 GB before adding a text encoder (about 16.6 GB at bf16). Whether any tier below T3 runs it is UNVERIFIED; my planning ASSUMPTION is T3 (12 GB with offload) as the practical minimum and T2 only with aggressive quantisation and offload, with long runtimes.

### 2.6 Other

| Model | Size | Source |
|---|---|---|
| `depth-anything/Depth-Anything-V2-Small` (Apache-2.0, TE-21) | 99.2 MB (`.pth`) | PL-34 |
| `IDEA-Research/grounding-dino-base` (Apache-2.0, TE-06) | 1.87 GB repo (about 0.93 GB per weight format) | PL-34 |
| whisper.cpp `ggml-base.en.bin` (SynthCut ships it) | size not read | PL-27 |
| Kokon first-run download (Qwen-Image 2.1 Turbo Q4_K_M 4.2 GB + Qwen3-VL 8B Q4_K_M text encoder + VAE + projector + upscaler 67 MB) | "about 12 GB"; 16 GB for the 32 GB+ preset | PL-29 |
| stable-diffusion.cpp engine zips pinned by Kokon | CUDA 12 Windows 338,016,915 bytes; Vulkan 30,155,040 bytes; Metal 35,213,648 bytes | PL-29 |

### 2.7 Pack definitions (RECOMMENDATION; sums are VERIFIED arithmetic on the sizes above)

| Pack | Contents | Approx download | Tier |
|---|---|---|---|
| **Basic** | SAM 2.1 tiny fp16 encoder + fp16 decoder (77.5 MB), BiRefNet_lite ONNX fp16 (114.5 MB), LaMa ONNX (207.5 MB), PP-OCRv5 mobile det+rec (about 22 MB, format caveat above) | **about 0.42 GB** | T0 and up |
| **Standard** | Basic, swap SAM 2.1 small (81.2 + 10.5 MB), BiRefNet ONNX fp16 (489.7 MB), MODNet fp16 (13 MB), Depth Anything V2 Small (99.2 MB) | **about 1.0 GB** | T1 and up |
| **High** | Standard with SAM 2.1 base-plus fp16 (152.8 + 10.5 MB), FLUX.2-klein or Qwen-Image-Edit GGUF for edits (size not measured) | several GB (UNVERIFIED) | T2 and up |
| **Power (layered generative)** | Qwen-Image-Layered Q4 GGUF 12.8 GB plus text encoder and VAE, via a GGUF runner (support UNVERIFIED) or ComfyUI fp8 20.5 GB | **about 17 to 40 GB** | T3, T4 with 32 GB+ |

## 3. RAM and VRAM budget

Everything below is an ASSUMPTION or HYPOTHESIS unless a source is given.

| Component | RAM (CPU path) | VRAM / unified memory (GPU path) | Label |
|---|---|---|---|
| Electron app, UI, preview of 1080p proxies | 0.6 to 1.2 GB | 0.2 to 0.5 GB for WebGL/WebGPU surfaces | ASSUMPTION (not measured) |
| Core engine + project (hundreds of elements) | 0.1 to 0.3 GB | none | ASSUMPTION |
| SAM 2.1 tiny/small ONNX | 0.4 to 1.0 GB | 0.5 to 1.5 GB | ASSUMPTION |
| BiRefNet at 1024 px | 1.5 to 3 GB | **3.5 GB FP16, 4.8 GB FP32** (BiRefNet README, PL-35) | VERIFIED for GPU numbers; CPU RAM ASSUMPTION |
| LaMa at 1024 px | 1 to 2 GB | 1 to 3 GB | ASSUMPTION |
| OCR | 0.3 to 0.8 GB | optional | ASSUMPTION |
| Qwen-Image-Layered quantised | 12 to 24 GB (offload) | Q4 file alone is 12.8 GB (VERIFIED size); runtime memory UNVERIFIED | file size VERIFIED, memory HYPOTHESIS |
| Video decompose (per chunk) | frames held in memory dominate: 1080p RGBA frame = 8.3 MB, so 60 frames = 0.5 GB | | VERIFIED arithmetic (1920*1080*4 bytes) |

T0 policy (8 GB RAM, RECOMMENDATION): run one model at a time, unload after use, cap image processing to 1024 px long edge for AI steps (full-resolution recomposition afterwards), memory-map ONNX weights, keep a hard ceiling of 3 GB for the AI worker, and stream video through proxies instead of holding frames.

## 4. Storage budget

| Item | Size | Label |
|---|---|---|
| App (Electron) | 0.2 to 0.4 GB installed | ASSUMPTION (not measured) |
| Basic pack | about 0.42 GB | VERIFIED arithmetic |
| Power pack | 17 to 40 GB | VERIFIED sizes |
| Proxies | 720p H.264 at about 6 Mbps is about 2.7 GB per hour (6 Mbit/s = 0.75 MB/s = 2.7 GB/h) | arithmetic VERIFIED; the 6 Mbps bitrate is an ASSUMPTION |
| Thumbnails, waveforms, masks | 5 to 20 percent of source footage size | ASSUMPTION |
| Decomposed video layers | Store mattes as 8-bit grayscale video or lossless intermediate; RGBA PNG per frame is large | ASSUMPTION |
| Render cache | user-set cap, default 10 GB, LRU | RECOMMENDATION |

## 5. Image processing time (per image, 1024 px long edge for AI steps)

All values are ASSUMPTIONS to be replaced by a benchmark harness (section 9). They are planning ranges, not measurements. Basis: the BiRefNet and SAM 2 README figures are GPU numbers only (PL-35), and no CPU figure for any model was found.

| Step | T0 CPU 8 GB | T1 iGPU 16 GB | T2 8 GB VRAM | T3 12 to 24 GB VRAM | T4 Apple Silicon 16 GB |
|---|---|---|---|---|---|
| SAM 2.1 tiny encode once per image | 1 to 5 s | 0.5 to 2 s | 0.1 to 0.5 s | under 0.3 s | 0.3 to 1.5 s |
| SAM 2.1 decode per click | under 0.3 s | under 0.2 s | under 0.05 s | under 0.05 s | under 0.1 s |
| BiRefNet_lite matte | 3 to 15 s | 1 to 5 s | 0.2 to 1 s | 0.1 to 0.5 s | 0.5 to 3 s |
| LaMa inpaint hole | 5 to 30 s | 2 to 10 s | 0.5 to 2 s | 0.3 to 1 s | 1 to 5 s |
| OCR full page (mobile det+rec) | 1 to 5 s | 1 to 3 s | 0.3 to 1 s | 0.3 to 1 s | 0.5 to 2 s |
| **Layer assist pipeline** (OCR + auto masks of about 8 objects + 3 mattes + 3 inpaints) | **1 to 4 min** | **0.5 to 2 min** | **15 to 60 s** | **10 to 40 s** | **30 to 120 s** |
| Qwen-Image-Layered, 4 layers at 640 px, 50 steps (power pack) | not supported | not supported | UNVERIFIED, likely many minutes | UNVERIFIED, likely 1 to 10 minutes (HYPOTHESIS) | UNVERIFIED |

Sourced reference points for generative speed (not our pipeline):
- Kokon, user report: RX 9060 XT 16 GB on Windows made a 16:9 1080p image at "Balanced" in about 80 s including model load (Vulkan beta); Kokon says it measures the first image and then shows realistic estimates (VERIFIED as a report, PL-29).
- see-through (anime layer decomposition): "demo 2-3 min per image at 1280" (VERIFIED as stated by the project, hardware not stated in the register row, TE-18).

## 6. Video decomposition time

Definition: split a clip into subject matte, background plate, text layers and optionally audio stems, at Level 2 (AI Reconstructed). Cost is frames times per-frame work, so the plan is **keyframes plus propagation**.

Sourced anchors:
- BiRefNet FP32 on A100 at 1024x1024: 86.8 ms; FP16 on RTX 4090: 57.7 ms (PL-35). Arithmetic for a 60 s clip at 30 fps = 1,800 frames: A100 FP32 about 156 s; 4090 FP16 about 104 s (VERIFIED arithmetic on the cited per-frame figures; it excludes decode, resize, encode and I/O).
- SAM 2.1 tiny video predictor: 91.2 FPS on A100 (README) means roughly 20 s for 1,800 frames on that hardware (VERIFIED arithmetic on a vendor figure; consumer hardware slower).
- ProPainter memory needs make GPU video inpainting a T3 task and it is non-commercial (TE-23).

Planning estimates for a 60 s, 1080p, 30 fps clip (1,800 frames) (all ASSUMPTION):

| Strategy | T0 CPU 8 GB | T1 iGPU | T2 8 GB | T3 12 to 24 GB | T4 Apple Silicon |
|---|---|---|---|---|---|
| Naive per-frame BiRefNet_lite matte at 1024 px | 1.5 to 7.5 hours | 0.5 to 2.5 hours | 6 to 30 minutes | 3 to 15 minutes | 15 to 90 minutes |
| **Recommended**: matte every 15th frame (120 keyframes) + SAM 2.1 tiny propagation, review, refine | 20 to 60 minutes | 10 to 30 minutes | 2 to 8 minutes | 1 to 4 minutes | 5 to 20 minutes |
| Lower resolution (512 px matte, upscale edges) | 2 to 4x faster than above | | | | |
| Video inpaint (background plate) | remote or "static plate from still frame" fallback | same | remote | ProPainter-class memory 8 to 19 GB at reduced size (TE-23), non-commercial | remote |

Design rules (RECOMMENDATION):
1. Show **time and memory estimates before** a job starts, calibrated by a one-time benchmark (Kokon: "measures your machine's speed with the first image and shows realistic time estimates from then on", PL-29).
2. Jobs are **chunked and resumable** (OpenFilm issue 303 reports a render that cannot resume, CM-19).
3. Default to **proxy resolution** for analysis, and run at full resolution only for final edges.
4. Offer a "static background" shortcut: when the camera is locked, one inpainted still serves as the background plate for the whole clip (cheap on all tiers; accuracy depends on motion, HYPOTHESIS).
5. Report which frames are Level 3 (Flattened) when tracking fails.

## 7. CPU fallback and degradation ladder

| Feature | T0 behaviour | Fallback if even that is too slow |
|---|---|---|
| Select object | SAM 2.1 tiny int8/fp16 on CPU EP; downscale to 768 px | Classical GrabCut or box-prompt only (ASSUMPTION about quality); remote API |
| Matting | BiRefNet_lite or MODNet at 512 px | Edge-aware feather on SAM mask |
| Inpainting | LaMa at 512 px tiles | Blur/stretch fill; remote API |
| Text detection | PP-OCRv5 mobile or Tesseract | Manual text layer creation |
| Image split into layers | Layer assist pipeline (section 5) | Remote API for generative decomposition; mark layers Level 2 |
| Video decompose | Keyframe + propagate at 512 px in chunks | Remote API; or Level 3 flattened plate |
| Export | Software encoder (needs GPL encoder pack or hardware encoder; see DESKTOP_ARCHITECTURE.md R2) | WebCodecs encode |

ONNX Runtime provides the CPU EP everywhere; GPU EPs are optional (PL-08). On Windows, DirectML is in sustained engineering and WinML is the forward path (PL-08), so plan the T1/T2 Windows path as DirectML now with a WinML migration (RECOMMENDATION).

## 8. MVP definition for ordinary creator laptops

**Target: T0 and T1 machines (8 to 16 GB RAM, no discrete GPU), also T4 8 GB Macs.** RECOMMENDATION.

Included (must work offline after a 0.4 to 0.5 GB download):
1. Create editable image (Case A) and editable video composition (Case A), Level 1 Native, exported to MP4, PNG, SVG, and the OpenFilm/HyperFrames dialects. (Release split per MVP_REQUIREMENTS.md: v0.1 exports MP4, PNG, SVG and OpenFilm; HyperFrames and Remotion export are v0.3.)
2. Import images and video, generate proxies, edit on the timeline.
3. **Layer assist for images** (release v0.2 in MVP_REQUIREMENTS.md): OCR to editable text candidates (user confirms and chooses a font), SAM 2.1 click/auto-select, BiRefNet_lite/MODNet matting, LaMa fill, all labelled Level 2 with provenance.
4. **Video assist (limited)** (release "later" in MVP_REQUIREMENTS.md, not in v0.1 or v0.2): subject matte from keyframes with SAM 2.1 propagation on clips up to about 30 to 60 s, chunked, with the static-background shortcut.
5. MCP server with the 25-tool surface (see MCP_AGENT_INTEGRATION.md), local only (minimal subset in v0.1, full surface in v0.2).
6. Quality checks and save/export.
7. Optional remote API for generative decomposition and character edits, user key, clearly labelled.

Explicitly excluded from the MVP:
- Local Qwen-Image-Layered or any model above about 1 GB (power pack, T3 and T4 32 GB+).
- Local video inpainting.
- Font identification (no verified open model, TE-16): offer font suggestions, not claims.
- Remote relay for cloud agents (design only, MCP_AGENT_INTEGRATION.md section 8).
- Real-time co-editing leases.

Acceptance targets to validate (HYPOTHESIS, to be measured, not claims):
- Layer assist pipeline on T0 finishes a 1024 px poster in under 5 minutes.
- Cold start under 5 s, peak RAM under 4 GB during AI steps on T0.
- 1080p timeline preview at 24 fps on T1 using proxies.
- A 30 s clip decomposes on T1 in under 30 minutes using keyframes.

## 9. Benchmark plan (turns every ASSUMPTION above into data)

1. Build a harness that runs each ONNX model on: Windows 11 (CPU, DirectML on iGPU, CUDA), macOS (CoreML ALL, CPUAndGPU, CPUAndNeuralEngine), Ubuntu (CPU, CUDA, OpenVINO). Report load time, first-inference time, steady-state latency, peak RSS and VRAM.
2. Use fixed inputs: five 1024 px posters, five photos, one 60 s 1080p clip.
3. Record the hardware tier, driver versions and ORT version (1.31.1 at the retrieval date, PL-01).
4. Publish results next to the model manifest so the app's time estimates cite real numbers.
5. Re-run for Qwen-Image-Layered Q4 GGUF and ComfyUI fp8 on T3 to replace the "UNVERIFIED likely minutes" row.

## 10. Sources used in this file
All IDs are in SOURCE_REGISTER.md section 3 with URLs and retrieval date 2026-11-10: PL-01, PL-08, PL-27, PL-29, PL-31 to PL-35; TE-01, TE-06, TE-07, TE-09, TE-10, TE-13, TE-14, TE-16, TE-17, TE-18, TE-20, TE-21, TE-23; CM-19.
