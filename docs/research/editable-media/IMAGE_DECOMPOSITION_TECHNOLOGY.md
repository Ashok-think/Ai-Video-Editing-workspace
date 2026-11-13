# IMAGE DECOMPOSITION TECHNOLOGY

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (TE-xx, CM-xx, PS-xx) point to rows in SOURCE_REGISTER.md.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Scope: Case B, flat images (PNG, JPG, a generated image, a screenshot, a poster) turned into editable layers. Research only. No model was run for this report, so no quality number below is a measurement by us.

## 0. Honest bottom line

1. **VERIFIED** Open components for every step exist: promptable segmentation (SAM family), matting (BiRefNet, MODNet, ViTMatte), inpainting (LaMa, diffusion fill), OCR (PaddleOCR, Tesseract, EasyOCR, surya), and one-shot layer generators (Qwen-Image-Layered, see-through). Sources TE-01 to TE-20.
2. **VERIFIED** Two things are missing or weak in the open ecosystem: a verified open **font identifier** (TE-16, search found nothing usable) and a **self-hostable Aixio Layer v2** (TE-19, repo is README only).
3. **RECOMMENDATION** Never say "perfect reconstruction". A flat image has lost the hidden pixels behind every foreground object. Anything behind an object is **invented** by an inpainting or generation model. It looks plausible; it is not the original. Label it as such (Level 2, see UNIFIED_LAYER_ENGINE.md).
4. **VERIFIED** Real users of the nearest open model report problems: halos around layers, background not separated from product, 8 hour inference on one RTX 4090, out-of-memory on 49 GB (CM-13, issues 18, 29, 30, 22). These are user reports, not reproduced by us.
5. **VERIFIED** The "split a picture into layers locally and export PSD" idea is already shipped (Kokon, Scumble, Qwen-Image-Layered tooling; CM-02, CM-05, TE-17). It is a feature, not a moat. See COMPETITOR_MAP.md.

## 1. What a flat image loses (the physics of the problem)

```
Original scene (what existed)           Flat image (what you have)
+------------------------------+        +------------------------------+
| BACKGROUND (full sky/wall)   |        | pixels = composite           |
|   +----------+               |        |   +----------+               |
|   | PERSON   |  <- hides     |  --->  |   | PERSON   |  behind the   |
|   | (full    |   background |        |   | (visible |  person: NO   |
|   |  body)   |   behind them |        |   |  side)   |  DATA at all  |
|   +----------+               |        |   +----------+               |
| TEXT (vector, real font)     |        | text = anti-aliased pixels   |
| SHADOW (multiply blend)      |        | shadow baked into background |
+------------------------------+        +------------------------------+
```

Consequences (**VERIFIED** as logic, **ASSUMPTION** on exact severity per image):

| Lost information | Can it be recovered? | How it comes back | Honest label |
|---|---|---|---|
| Pixels hidden behind a foreground object | No. Only invented | Inpainting or layer generation | AI Reconstructed (invented) |
| Parts of a person hidden by hair, clothes, arms | No. Only invented | Layer generators with occlusion completion (see-through, Qwen-Image-Layered) | AI Reconstructed (invented) |
| Soft edges (hair, glass, smoke) | Estimated | Matting gives alpha plus foreground colour estimate; fringes remain | AI Reconstructed (approximate) |
| Original vector text and font | Partly: string by OCR, font by guess | OCR plus font matching | AI Reconstructed (string likely right, font often wrong) |
| Shadows and reflections baked into pixels | Rarely cleanly | Shadow detection plus inpainting, or leave in background | Often stays Flattened |
| Blend modes, filters, grain, JPEG artefacts | Not separable | Not attempted | Flattened |
| Layer order of overlapping elements | Inferred | Depth plus occlusion reasoning, or model output order | AI Reconstructed |

## 2. Pipeline

```
 flat image
     |
     v
 [1 Analyse]  detection / OCR / segmentation / depth (parallel, cheap)
     |            |            |            |
     |   text boxes+strings   masks     depth map
     v            v            v            v
 [2 Propose layer plan]  (rule-based or VLM): background, objects, people, text, logos, decor
     |
     v
 [3 Extract each layer]  mask -> matte (alpha) -> RGBA cut-out
     |
     v
 [4 Rebuild background]  remove all moved/removed layers, inpaint holes
     |
     v
 [5 Convert text]        OCR string + font guess -> real text layer, erase glyph pixels from background
     |
     v
 [6 Assemble scene graph]  every layer = node with id, type, bbox, z-order, asset ref, provenance, confidence
     |
     v
 [7 Verify]  re-composite layers, diff against input (SSIM / pixel error), flag regions that differ
     |
     v
 project (Level 2 elements) + export (PSD / OpenFilm / HTML)
```

**RECOMMENDATION** Step 7 is mandatory. It is the only honest, cheap check we have: recompose all visible layers at their original positions and compare against the input. If the diff is above a threshold, mark the element or the whole image as lower confidence. Threshold values are HYPOTHESIS and need calibration on a test set.

## 3. Component survey (licences and state as of 2026-11-10)

Reading guide: "Card" means the Hugging Face API metadata. "Code" means the GitHub SPDX licence. Weights and code can carry different terms.

### 3.1 Segmentation, detection (masks and boxes)

| Model | Licence (card / code) | State | Notes | Label and source |
|---|---|---|---|---|
| SAM 1 (sam-vit-base, repo segment-anything) | Apache-2.0 / Apache-2.0 | Repo last push 2024-09-18, 55,117 stars | Point or box prompt gives one mask. No text prompt. Stable, permissive | VERIFIED TE-01 |
| SAM 2 / 2.1 (sam2.1-hiera-large, others) | Apache-2.0 / Apache-2.0 | Repo push 2026-05-30, 20,126 stars; model files last modified 2025-08-15 | Images and video, memory-based tracking. Permissive | VERIFIED TE-01 |
| SAM 3 (facebook/sam3) | card "other"; gated manual / repo NOASSERTION (custom SAM License, last updated 2025-11-19) | Created 2025-11-07, 2,004,798 downloads | Text and exemplar prompts ("all red shoes"), images and video | VERIFIED TE-02, TE-04 |
| SAM 3.1 (facebook/sam3.1) | card "other"; gated manual | Created 2026-03-26; Object Multiplex for faster joint multi-object tracking | Needs latest repo code. Speed claim is vendor's | VERIFIED metadata TE-02; speed UNVERIFIED |
| HQ-SAM, EfficientSAM | Apache-2.0 | HQ-SAM modified 2024-11, EfficientSAM 2024-02 | Finer boundaries / lighter. Older | VERIFIED TE-06 |
| Grounding DINO base | Apache-2.0 | 1.5M downloads | Text to boxes; often paired with SAM | VERIFIED TE-06 |
| Florence-2-large | MIT | Modified 2025-08-04 | Captioning, detection, OCR regions | VERIFIED TE-06 |
| Ultralytics YOLO11 | AGPL-3.0 | Modified 2026-06-26 | AGPL obligations for a networked product. Avoid as a core dependency unless AGPL is acceptable | VERIFIED licence TE-06; AGPL reading is RECOMMENDATION to get legal review |

**Segment Anything licence terms, in plain words** (**VERIFIED** text TE-03, **UNVERIFIED** legal effect, not legal advice):
- SAM 1 and SAM 2 are Apache-2.0. Standard permissive terms.
- SAM 3 and successors (SAM 3.1, SAM-Audio) use the custom **SAM License**: free to use and modify, but anything you distribute must carry the same agreement and a copy of it, research publications must acknowledge SAM, no reverse engineering of the materials, and trade-control end-use bans (military, warfare, nuclear, espionage, weapons, ITAR). The HF repos are **gated with manual approval**, so a user must accept terms and wait. The text read had no non-commercial clause, but it is not an OSI licence, so downstream legal review is needed before bundling the weights.
- **RECOMMENDATION** Default to SAM 2.1 (Apache-2.0, ungated) for the shipped baseline. Offer SAM 3 as an optional download the user accepts themselves, never bundled.

### 3.2 Matting and transparent extraction

| Model | Licence | State | Notes | Label and source |
|---|---|---|---|---|
| BiRefNet (and _HR, _lite, -matting, _dynamic) | MIT (card and repo) | 1,014,054 downloads for base; repo push 2026-10-25; lite modified 2026-08-29 | Dichotomous segmentation and matting variants; actively maintained. Best licence in class | VERIFIED TE-07 |
| RMBG-2.0 (Bria) | "other" bria-rmbg-2.0; gated auto | 407,616 downloads; modified 2026-10-21 | Licence body not readable without accepting gate. Bria terms are commonly non-commercial for weights | VERIFIED metadata; commercial terms UNVERIFIED (TE-08); non-commercial is an ASSUMPTION |
| RMBG-1.4 | "other" bria-rmbg-1.4 | Modified 2025-07-06 | Same caveat | VERIFIED metadata TE-08 |
| MODNet | Apache-2.0 (Xenova port; repo) | Repo last push 2024-05-06 | Portrait matting only, trimap free, fast. Stale | VERIFIED TE-09 |
| ViTMatte (small, base) | Apache-2.0 (cards); MIT (repo) | Cards 2023, repo push 2025-08-13 | **Needs a trimap** (a rough mask from SAM can supply it). Good for hair | VERIFIED licence TE-09; trimap requirement ASSUMPTION from method knowledge |

**RECOMMENDATION** Pipeline: SAM mask, erode/dilate into a trimap, ViTMatte or BiRefNet-matting for the alpha, then foreground colour estimation to remove background colour bleed (halos). The halo complaint on Qwen-Image-Layered (CM-13, issue 18) is the same failure class: premultiplied edges composited on a new background. **HYPOTHESIS** that decontaminating edge colours fixes most visible halos. Test first.

### 3.3 Inpainting and background reconstruction

| Model | Licence | State | Notes | Label and source |
|---|---|---|---|---|
| LaMa (big-lama) | Apache-2.0 card; repo Apache-2.0 | Repo last push 2025-02-05, 10,371 stars | Fast, structure-preserving, weak at creating new content or fine texture on large holes. Good for removing small objects and text from clean backgrounds | VERIFIED licence TE-10; behaviour ASSUMPTION |
| Stable Diffusion inpainting (v1.5) | creativeml-openrail-m | Modified 2024-09-06 | OpenRAIL use restrictions apply (usage terms, not just attribution) | VERIFIED licence TE-10 |
| SDXL inpainting 0.1 | openrail++ | 2023 | Same family of terms | VERIFIED TE-10 |
| FLUX.1 Fill dev | "other" flux-1-dev-non-commercial-license; gated auto | Modified 2025-06-27 | **Non-commercial** weights. Output terms need reading. Not shippable in a commercial product without a BFL licence | VERIFIED metadata TE-11; commercial reading UNVERIFIED |
| FLUX.2 klein 4B | Apache-2.0 | 428,006 downloads, modified 2026-02-24 | Permissive generation model. Whether it supports mask fill is UNVERIFIED | VERIFIED licence TE-11 |
| Qwen-Image-Edit / 2509 | Apache-2.0 | 554,908 downloads (2509) | Instruction editing; can be used to repaint a region by prompt. Heavy | VERIFIED licence TE-12; use as inpainter is ASSUMPTION |

**RECOMMENDATION** Two-tier inpainting: LaMa for cheap fills (small holes, text removal, plain backgrounds), a diffusion model (Qwen-Image-Edit or an SD/SDXL OpenRAIL model) for large holes where new content must be invented. Always keep the original image as a non-destructive reference layer so the user can discard the inpainted background.

### 3.4 OCR to real text

| Engine | Licence | State | Strength | Label and source |
|---|---|---|---|---|
| PaddleOCR (PP-OCRv5, PaddleOCR-VL, VL-1.5) | Apache-2.0 repo and cards | Repo push 2026-09-16, 92,496 stars; VL-1.5 modified 2026-11-06 | Multilingual detection plus recognition with boxes. Best permissive default | VERIFIED TE-13 |
| Tesseract | Apache-2.0 (code and tessdata) | Repo push 2026-11-09, 77,430 stars | Good on clean scans, weak on stylised or curved text | VERIFIED TE-14 |
| EasyOCR | Apache-2.0 | Last push 2025-12-05, 30,134 stars | Easy, less accurate than newer engines | VERIFIED TE-14 |
| surya | **Code Apache-2.0, weights modified OpenRAIL-M** (free for research, personal, startups under $5M funding/revenue; paid beyond) | Repo push 2026-11-08, 21,587 stars. Older HF cards show cc-by-nc-sa-4.0 | Layout and line detection, 90+ languages | VERIFIED TE-15; accuracy claims UNVERIFIED |

OCR gives a string, a box and sometimes a polygon. It does **not** give font family, weight, letter spacing, exact baseline, gradient fill or stroke. Those are guessed from pixels (section 5).

### 3.5 Font identification

- **VERIFIED** (shallow search) No usable open, permissively licensed font-identification model was found on Hugging Face or by GitHub repo search (TE-16). The only named hit was a 27 star repo without a licence.
- **VERIFIED** Aixio Layer v2 states matched embedded fonts, but ships no weights (TE-19, CM-06). Vendor claim, not testable.
- **RECOMMENDATION** Do not build a classifier at first. Use **candidate matching by rendering**: render the OCR string in each candidate font from an open font set (Google Fonts, SIL OFL), compare to the glyph crop (edge-aware pixel distance), pick the best, and report a confidence. Fall back to the nearest of a few safe families (sans, serif, mono, display) and **label the font as "approximate"**. Licence caveat: only bundle fonts whose licence allows embedding; user-supplied fonts must be asset-referenced, not redistributed.
- **HYPOTHESIS** A rendered-match approach reaches usable matches for common sans and serif faces and fails on custom lettering, logos and heavily stylised display faces. Needs a benchmark we do not have.

### 3.6 Depth

| Model | Licence | Notes | Source |
|---|---|---|---|
| Depth Anything V2 Small | Apache-2.0 | Permissive size | TE-21 |
| Depth Anything V2 Base, Large | CC-BY-NC-4.0 | Non-commercial | TE-21 |
| Depth Anything 3 Small, Base | Apache-2.0 | Permissive sizes | TE-21 |
| Depth Anything 3 Large, Giant | CC-BY-NC-4.0 | Non-commercial | TE-21 |

**VERIFIED** The pattern repeats: code repos are Apache-2.0 but the larger weights are CC-BY-NC-4.0. A card check per model is needed, never "Depth Anything is Apache". Depth helps with layer ordering and parallax effects (2.5D), not with recovering hidden pixels.

### 3.7 One-shot layer generators

| Model | Licence | What it does | Known limits | Source |
|---|---|---|---|---|
| Qwen-Image-Layered | Apache-2.0 (card and repo) | Image to N RGBA layers; N set by a `layers` parameter (example 4); Gradio export to pptx, zip, psd; edit single RGBA layer with Qwen-Image-Edit | User reports: halos (issue 18), background not separated from product (29), 8 hours on RTX 4090 (30), OOM on 49 GB (22). No text-to-real-text conversion (Aixio table, CM-06). Derivatives exist: GGUF, 6bit, bnb-4bit, FP8, ComfyUI (118,070 downloads) | VERIFIED TE-17, CM-13 |
| see-through (shitagaki-lab) | Repo Apache-2.0; LayerDiff 3D weights **openrail++**; body parsing weights Apache-2.0 | Anime characters to up to 23 inpainted layers with drawing order, 19 body parts, pseudo-depth, PSD; about 2-3 min per image at 1280 on ZeroGPU demo | **Anime only** (title says so). Photoreal faces and clothes are out of scope. Marigold depth weights not readable by API | VERIFIED TE-18 |
| Aixio Layer v2 | No licence in repo; no weights published | Claims image, text, vector, background layers, editable text, PowerPoint output | Cannot be self-hosted. Vendor benchmark only | VERIFIED TE-19; benchmark UNVERIFIED |
| Kokon Layers lab | AGPL-3.0 app | Click-to-cut, paints background behind, PSD export. Marked experimental | See COMPETITOR_MAP.md | VERIFIED CM-02 |

**HYPOTHESIS** One-shot generators produce a *different image* when recomposed (they regenerate pixels rather than cut them). A cut-based pipeline (SAM, matte, inpaint) preserves original pixels where visible and only invents hidden ones. For fidelity, **RECOMMENDATION**: prefer cut-based for visible content, use generative layering only to propose structure or fill hidden regions, and run the recomposition diff (step 7).

## 4. Per-operation feasibility ratings

Scale: **A** reliable on typical inputs with open permissive tools; **B** works with manual correction; **C** research grade or only on narrow domains; **D** not feasible, do not promise. All ratings are **ASSUMPTION** from the model capabilities in section 3, not measurements, unless stated.

| # | Operation | Rating | Tools | Main failure | Mitigation |
|---|---|---|---|---|---|
| 1 | Foreground/background separation | A- | BiRefNet, SAM 2.1 | Cluttered scenes, transparent objects | Show mask, allow click correction |
| 2 | Instance segmentation (objects, products, people) | A- | SAM 2.1 / SAM 3 + detector | Over/under-split objects | Click prompts |
| 3 | Transparent layer extraction (alpha cut-out) | B | SAM + ViTMatte / BiRefNet-matting | Hair, glass, motion blur, colour halos | Edge colour decontamination; diff check |
| 4 | Background reconstruction (inpaint behind removed object) | B (small holes A-, large holes C) | LaMa, diffusion fill | Invented content, texture mismatch, repeats | Mark as invented; keep original |
| 5 | Move a layer without holes | B | Needs #3 plus #4 | Hole shows seam or smear | Fill only revealed area; offer feather |
| 6 | Object removal | B | #2 plus #4 | Shadows and reflections remain | Include shadow mask; manual brush |
| 7 | Recolour | B+ | Mask + HSL/adjustment layer (non-destructive) | Highlights, reflections, spill | Adjustment layer, not destructive pixels |
| 8 | Replace object/product | C+ | Cut-out + paste + relight; or Qwen-Image-Edit | Lighting, perspective, shadows mismatch | Present as AI Reconstructed |
| 9 | OCR to text string and box | A- on clean, B on stylised | PaddleOCR | Stylised/curved/small text | Human review; confidence |
| 10 | Convert text to editable text layer (string) | B | OCR + glyph erase + inpaint | Residual glyph pixels, wrong line breaks | Show fallback overlay |
| 11 | Font identification | C | Render-and-match; no verified open model | Custom lettering, logos | Report "approximate", never claim exact |
| 12 | Text style (colour, stroke, shadow, gradient) | C+ | Pixel sampling | Gradients, textures, 3D text | Fall back to image layer |
| 13 | Character/person part split (hair, face, clothes) | B for anime (see-through), C for photos | see-through; human parsing models (not verified here) | Occluded parts invented; photoreal weak | Domain flag per project |
| 14 | Logo extraction | B (as raster cut-out), D (as vector) | Segmentation + alpha | Vectorisation is a separate problem; not evaluated | Keep as raster; offer vector trace as optional |
| 15 | Shadow/decorative layer separation | C | Heuristic + inpaint | Shadows physically baked into surfaces | Leave in background (Flattened) |
| 16 | Depth-based layer order / 2.5D parallax | B | Depth Anything (check size licence) | Depth errors on glass, thin structures | Manual reorder |
| 17 | Full one-shot decomposition (Qwen-Image-Layered class) | C | Qwen-Image-Layered | Halos, merged background, long inference, memory | Use as a proposal only |
| 18 | Image to PSD export | A- | psd-tools or similar; Qwen tooling exports psd | Blend modes, text engine data, smart objects | Rasterise text if needed; list losses |
| 19 | Non-destructive editing | A | Our scene graph: transforms and adjustments are metadata | None technical | Core design requirement |
| 20 | Exact recovery of the original layered file | **D** | n/a | Information is gone | Never claim it |

Notes: ratings 3, 4, 5, 8 and 11 are where product promises most often outrun the technology.

## 5. Text to real text, step by step

```
 crop region -> OCR (string, polygon, confidence)
      |
      +-- low confidence or script unsupported? -> keep as image layer (Flattened) + flag
      v
 estimate: baseline angle, font size (line height), colour (median of stroke pixels),
           alignment, letter spacing (from OCR box width vs rendered width)
      v
 font match by rendering candidates (section 3.5) -> family + confidence
      v
 render candidate text layer; compare to crop; accept if diff below threshold else keep image
      v
 erase original glyph pixels from background layer (inpaint the stroke mask only)
```

Honest limits (**ASSUMPTION**): multi-line paragraphs may reflow differently; fonts not installed on the viewer machine change line breaks, so the project must either embed the font (licence permitting) or record a font reference with fallback. Text on curves, in perspective, with 3D effects or inside logos stays an image layer.

## 6. Failure modes and risk analysis

| Risk | Likelihood | Impact | Source of evidence | Mitigation |
|---|---|---|---|---|
| Users believe reconstructed layers are the original | High | Trust loss, wrong edits | Product behaviour (logic) | Level labels per element (UNIFIED_LAYER_ENGINE.md) |
| Halos on cut-outs | High | Visible quality defect | CM-13 issue 18 | Edge decontamination, matting rather than hard masks |
| Inpainted background has invented or repeated content | High on large holes | Looks fake | Method behaviour, ASSUMPTION | Two-tier inpaint, user approval |
| Hardware demands (8 hour run, OOM) | Medium | Unusable on consumer GPUs | CM-13 issues 30, 22 | Quantised variants exist (TE-17); offer cut-based path that needs far less |
| Licence contamination (CC-BY-NC depth, FLUX non-commercial, surya weights, ProPainter, SAM License) | High if unchecked | Legal | TE-03, TE-08, TE-11, TE-15, TE-21 | Per-model licence manifest, default to permissive; legal review UNVERIFIED |
| Gated weights block first-run experience | Medium | Friction | TE-02 (gated manual) | Prefer ungated Apache models by default |
| Font mismatch | High | Text reflows, looks off | TE-16 | Approximate label; embed or reference fonts |
| Face and person images raise privacy and consent issues | Medium | Legal and ethical | ASSUMPTION | Local processing default; no biometric identification features |
| Model churn (weights replaced, repos moved) | Medium | Reproducibility | runwayml SD inpainting id no longer resolves (TE-10) | Pin hashes; cache locally |
| Prompt-injection or hostile files via OCR text fed to an agent | Low-Medium | Agent misbehaviour | ASSUMPTION | Treat OCR output as data, never instructions |

## 7. Recommendation for a first image build

1. **RECOMMENDATION** Cut-based pipeline with permissive defaults: SAM 2.1, BiRefNet or ViTMatte, LaMa, PaddleOCR. Optional modules the user installs: SAM 3, Qwen-Image-Layered, Qwen-Image-Edit, see-through for anime.
2. **RECOMMENDATION** Store every layer with provenance (which model, version, licence id, prompt) and a confidence in the scene graph so Level 2 is machine-readable.
3. **RECOMMENDATION** Validate with 50 real user images before building UI. Measure recomposition error, user minutes to fix, and rate of "good enough". Without this, every rating above stays ASSUMPTION.
4. **UNVERIFIED** Whether any customer pays for image-to-layers when Kokon and Qwen-Image-Layered are free. See REAL_CUSTOMER_PROBLEMS.md and COMPETITOR_MAP.md.

## 8. Source index

All rows are in SOURCE_REGISTER.md section 3: TE-01 to TE-24 for models, CM-02, CM-05, CM-06, CM-13 for competitors and issues. Retrieval date 2026-11-10 for all.
