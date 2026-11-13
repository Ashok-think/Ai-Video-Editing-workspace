# UNIFIED LAYER ENGINE

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. IDs (TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
This file is a **design proposal** (RECOMMENDATION). Nothing here was built or run. Facts about external formats are labelled with their source; the schema itself is our invention and therefore not "verified" by anything except a read-through against the format sources.

## 0. Purpose

One layer model that serves:
- an **image canvas** (a single frame, static layers), and
- a **video timeline** (the same layers, with time),
- produced by **Case A** (agent writes a structured project) or **Case B** (AI decomposes flat media).

An image is the special case of a project whose duration is 0 (or 1 frame) and whose elements have no animation.

```
            Case A                          Case B
   agent emits structured          flat image/video -> decomposition
   project (Level 1)               (Level 2 / 3 elements)
            \                          /
             v                        v
        +-------------------------------+
        |   SCENE GRAPH (one model)     |   project.scene.json + assets/
        |   nodes: id,type,box,time,    |
        |   anim,z,asset,font,style,    |
        |   provenance,level            |
        +---------------+---------------+
                        |
      +-----------------+------------------+----------------+
      v                 v                  v                v
  Image canvas     Video timeline     Exporters        Agent/MCP API
  (t = 0, layers)  (tracks, clips)    OpenFilm, HF,    (patch by id)
                                      Remotion, HTML,
                                      SVG, PSD, MP4
```

## 1. Editability levels

Vocabulary is fixed by the mission and used across all deliverables: **Level 1 Native**, **Level 2 AI Reconstructed**, **Level 3 Flattened**.

| Level | Name | Definition | Typical origin | What the user can do | What must be disclosed |
|---|---|---|---|---|---|
| 1 | Native | The element exists exactly as authored: text is text, shape is shape, media is the original asset, timing and animation are the author's own values | Case A project; imported OpenFilm/HyperFrames file that follows the dialect | Everything the element's type allows, lossless round trip | Nothing beyond code islands |
| 2 | AI Reconstructed | The element was inferred by a model from flat media. Structure is plausible, not guaranteed original. Part of its pixels or parameters may be **invented** | Image/video decomposition | Move, scale, recolour, hide, replace; edits are non-destructive | Which model/version, confidence, which pixels are invented, recomposition error |
| 3 | Flattened | Pixels only. No separable structure | Whatever the pipeline could not separate; unsupported imports; baked effects | Crop, scale, position, filters on the whole | "Cannot edit inner content" |

Rules (**RECOMMENDATION**):
1. **Level never improves silently.** An element can be promoted to Level 1 only by a human action that replaces it with a native element (for example retyping OCR text into a real text node and picking a font).
2. **Level is the minimum over parts.** A text element with exact string (OCR confirmed by user) but a guessed font is Level 2 for its font attribute; the element reports Level 2 with a per-field breakdown.
3. **A project's level is a distribution, not one badge.** Show counts and percent of area/time per level, plus the worst.
4. **Never claim perfect reconstruction** in UI, docs or prompts. The strongest permitted wording for Level 2 is "reconstructed by model X; hidden regions are generated".

### 1.1 Labelling design

Per element:

```json
"editability": {
  "level": 2,
  "label": "AI Reconstructed",
  "fields": { "geometry": 1, "pixels": 2, "text": 2, "font": 2, "timing": 1, "animation": 2 },
  "invented_area_pct": 38.0,
  "confidence": 0.81,
  "provenance_ref": "prov_17",
  "recompose_error": 0.014,
  "notes": ["hidden background behind subject was inpainted", "font matched approximately"]
}
```

Per project:

```json
"editability": {
  "summary": { "level1": 14, "level2": 9, "level3": 2 },
  "area_pct_by_level": { "1": 41.2, "2": 49.9, "3": 8.9 },
  "worst_level": 3,
  "case": "A|B|mixed",
  "source_media": ["assets/input.png"],
  "disclosure": "Elements marked AI Reconstructed contain model-generated pixels and may differ from the original."
}
```

How the level is decided (rule table, RECOMMENDATION):

| Condition | Level |
|---|---|
| Element authored by agent/human in the dialect, all fields literal | 1 |
| Element is original media cut by trim/crop only (no model) | 1 |
| Cut-out by model; visible pixels original, edges matted | 2 (pixels), geometry 2 |
| Layer pixels include inpainted/generated area | 2 with `invented_area_pct` > 0 |
| OCR text with confidence below threshold or font approximate | 2 (text/font fields) |
| Whole image kept as one raster because segmentation failed | 3 |
| Code island (opaque script) | 1 for timing/box, 3 for inner content |
| Imported file outside the dialect | 3 unless parsed into the subset |

Thresholds for confidence and error are **HYPOTHESIS** and need calibration on real data.

UI labelling (RECOMMENDATION): colour plus text, not colour alone; badge on layer rows (`N`, `AI`, `F`); a project banner listing counts; a "show invented pixels" overlay mode; export dialogs that list what each format will lose.

## 2. Image canvas and video timeline from one model

**Idea**: a `stage` has size and fps; `timeline.duration` is 0 for a still. Every node has `timing` (start, duration) and `box` (static) plus optional `animation` tracks. A still image is a project with `duration: 0`; an image layer is a node with `timing.start: 0, duration: null` (whole project).

```
 IMAGE canvas (duration 0)            VIDEO timeline (duration 8 s)
 z-order stack                        tracks (z by track order)
 +---------------------+              t:  0    2    4    6    8
 | text "SALE"        |  z=4          T3 [   title ====     ]
 | product cutout     |  z=3          T2 [ product ===========]
 | shadow             |  z=2          T1 [ bg plate ==============]
 | background         |  z=1          audio [ music ~~~~~~~~~~~~ ]
 +---------------------+              same nodes; only timing/animation differ
```

Unifying rules:
1. **One node type set** for both: `text`, `image`, `video`, `shape`, `group`, `audio`, `adjustment`, `code_island`.
2. **Z-order**: integer `z` within a parent; on a timeline `track` maps to `z` (OpenFilm: first section is on top, TE-25; HyperFrames: `data-track-index`, TE-26). RECOMMENDATION: store `z` and `track` both; track is the timeline UI grouping, z the paint order, with rule "higher track index above" or the inverse made explicit in `stage.z_policy`.
3. **Time-invariant nodes** have no `animation`; they render the same at any t. This is exactly OpenFilm's "a frame is a function of t" (TE-25), so image export is `render(t=0)`.
4. **Decomposition output maps naturally**: a decomposed image gives nodes with `timing` = whole project; a decomposed video gives nodes whose `timing` = track visible range and `animation` = fitted keyframes.
5. **Non-destructive**: transforms, crops, colour adjustments are stored as parameters; original pixels remain in `assets/` and the node references them (`asset.crop`, `adjustments[]`).

## 3. Concrete scene-graph schema (v0.1 draft)

Design constraints from the formats: OpenFilm needs unique ids and positions in stage px with `rotate` in degrees clockwise about centre (TE-25); HyperFrames uses seconds for start and duration (TE-26); Remotion counts frames (ASSUMPTION, TE-27). So we store **seconds as decimals rounded to ms** (as OpenFilm does, TE-25) and `stage.fps` for frame-based exports.

### 3.1 Example document

```json
{
  "schema": "scene-graph/0.1",
  "project": {
    "id": "prj_01",
    "title": "Aura Pods ad",
    "stage": { "width": 1080, "height": 1920, "fps": 30, "background": "#000000", "z_policy": "higher_z_on_top" },
    "duration": 8.0,
    "case": "A",
    "editability": { "summary": { "level1": 4, "level2": 0, "level3": 0 }, "worst_level": 1, "disclosure": "" }
  },
  "assets": [
    { "id": "ast_font_inter", "kind": "font", "family": "Inter", "weight": 700, "uri": "assets/fonts/Inter-Bold.woff2",
      "license": "OFL-1.1 (ASSUMPTION: verify per file)", "sha256": "..." },
    { "id": "ast_pod", "kind": "image", "uri": "assets/pod.png", "width": 1200, "height": 1200, "alpha": true,
      "source": "generated", "sha256": "..." },
    { "id": "ast_bed", "kind": "audio", "uri": "assets/bed.mp3", "duration": 30.0, "sha256": "..." }
  ],
  "nodes": [
    {
      "id": "bg", "type": "shape", "label": "Background",
      "parent": null, "z": 1,
      "box": { "x": 0, "y": 0, "w": 1080, "h": 1920, "rotation": 0, "anchor": "center" },
      "timing": { "start": 0.0, "duration": null },
      "style": { "fill": "#0b1020", "opacity": 1, "blend": "normal", "radius": 0 },
      "props": { "shape": "rect" },
      "animation": [],
      "editability": { "level": 1 }
    },
    {
      "id": "product", "type": "image", "label": "Earbuds",
      "parent": null, "z": 2,
      "box": { "x": 140, "y": 600, "w": 800, "h": 800, "rotation": -6, "anchor": "center" },
      "timing": { "start": 0.5, "duration": 7.5 },
      "asset": { "ref": "ast_pod", "crop": null, "source_range": null },
      "style": { "opacity": 1, "filter": "none", "shadow": null },
      "animation": [
        { "prop": "y", "keys": [ { "t": 0.0, "v": 700, "ease": "ease-out" }, { "t": 0.8, "v": 600 } ] },
        { "prop": "scale", "keys": [ { "t": 0.0, "v": 0.9 }, { "t": 0.8, "v": 1.0 } ] },
        { "prop": "opacity", "keys": [ { "t": 0.0, "v": 0 }, { "t": 0.4, "v": 1 } ] }
      ],
      "editability": { "level": 1 }
    },
    {
      "id": "title", "type": "text", "label": "Headline",
      "parent": null, "z": 3,
      "box": { "x": 80, "y": 220, "w": 920, "h": 200, "rotation": 0, "anchor": "top-left" },
      "timing": { "start": 1.0, "duration": 5.0 },
      "props": { "text": "Aura Pods", "align": "center", "line_height": 1.1, "letter_spacing": 0 },
      "font": { "ref": "ast_font_inter", "family": "Inter", "weight": 700, "size": 120, "fallback": ["Helvetica", "sans-serif"] },
      "style": { "color": "#7fd4ff", "stroke": null, "shadow": null, "opacity": 1 },
      "animation": [ { "prop": "opacity", "keys": [ { "t": 0, "v": 0 }, { "t": 0.5, "v": 1 } ] } ],
      "editability": { "level": 1 }
    },
    {
      "id": "music", "type": "audio", "label": "Music bed",
      "parent": null, "z": 0,
      "timing": { "start": 0.0, "duration": 8.0 },
      "asset": { "ref": "ast_bed", "source_range": [0.0, 8.0] },
      "props": { "volume": 0.5, "fade": [0.5, 1.0], "speed": 1.0 },
      "editability": { "level": 1 }
    }
  ],
  "provenance": [
    { "id": "prov_17", "tool": "sam2.1-hiera-large", "license": "Apache-2.0", "version": "sha:665f8e2", "run": "2026-11-10T00:00:00Z" }
  ]
}
```

(The sha prefix in `version` is the Hugging Face revision seen in the API for facebook/sam2.1-hiera-large, VERIFIED TE-01. Other example values are made up.)

### 3.2 Field reference

| Field | Type | Required | Meaning | Notes |
|---|---|---|---|---|
| `id` | string, unique, `[a-z0-9_-]+` | yes | Stable identifier | Agents patch by id. OpenFilm enforces unique clip ids (TE-25) |
| `type` | enum | yes | text, image, video, shape, group, audio, adjustment, code_island | closed list |
| `label` | string | yes | Human name | |
| `parent` | id or null | yes | Group nesting | Groups carry transform for children |
| `z` | int | yes | Paint order within parent | Maps to track order on timelines |
| `box` | {x,y,w,h,rotation,anchor} | visual types | Stage px, degrees clockwise | Matches OpenFilm box semantics (TE-25) |
| `timing` | {start,duration} | yes | Seconds; `duration: null` = until project end | Round to ms |
| `asset` | {ref, crop, source_range} | media types | Asset id, crop rect, source in/out in file seconds | OpenFilm `#t=in,out` (TE-25) |
| `props` | object | per type | Type specific editable properties (text string, shape kind, volume, speed) | Closed per type |
| `font` | {ref,family,weight,size,fallback} | text | Font reference with fallback | ref points to an asset (embedded) or null (system) |
| `style` | object | no | Fill, stroke, opacity, blend, radius, shadow, filter | CSS-like names; `portable:false` when beyond the shared set |
| `animation` | array of {prop, keys[]} | no | Keyframes in node-local time; property from fixed set | Set: x, y, scale, rotation, opacity, plus declared extras |
| `editability` | object | yes | Level and per-field levels, confidence, invented area, provenance_ref | Section 1.1 |
| `decomposition` | object | Case B only | `source_asset`, `mask_asset`, `track_asset`, `occludes: [ids]`, `inpaint_mask` | See 3.3 |
| `code_island` props | {entry, contract} | code_island | Script entry and the time contract (pure function of t) | Opaque |

### 3.3 Case B additions

```json
"decomposition": {
  "source": { "asset": "ast_input", "frame": 0 },
  "mask": "assets/masks/product.png",
  "matte": "alpha_vitmatte",
  "inpaint": { "region_asset": "assets/inpaint/bg_fill.png", "method": "lama", "invented_area_pct": 12.4 },
  "track": { "asset": "assets/tracks/obj_07.json", "frames": [120, 310], "fit_error_px": 2.1 },
  "occlusion_order": ["person", "chair"]
}
```

The `track` file keeps the raw per-frame positions so fitted keyframes can be reverted (see VIDEO_DECOMPOSITION_TECHNOLOGY.md section 6).

### 3.4 Validation rules (RECOMMENDATION)

1. ids unique; parents exist; no cycles.
2. All `asset.ref` exist in `assets`.
3. `timing.start >= 0`; `start + duration <= project.duration` unless `duration` null.
4. Text nodes need `props.text` and `font`.
5. Animation props in the allowed set; keys sorted by `t`.
6. `editability.level` present; project summary equals recomputed counts.
7. A `code_island` must declare `contract: "pure_function_of_t"`.

## 4. Mapping tables

Mapping direction: scene graph to format (export) and format to scene graph (import). "Loss" tells what is dropped or approximated. All format facts are labelled; mapping itself is **RECOMMENDATION** and untested (no converter was written).

### 4.1 OpenFilm (film.html), source TE-25, version 0.3.1 local copy (0.3.2 now on npm, drift UNVERIFIED)

| Scene graph | OpenFilm | Direction | Loss / note |
|---|---|---|---|
| project.stage width, height | `<meta name="viewport" content="width=..., height=...">` | both | fps is not in the file (rate chosen at render), so fps is stored in our sidecar |
| track (group of non-overlapping nodes by z) | `<section>`, first on top | both | Overlaps need separate tracks; export must split nodes into tracks |
| node id | clip `id` | both | Unique across film |
| node type video / image / audio | `<video>` / `<img>` / `<audio>` | both | |
| node type text, shape, group, code_island | A **page** clip: `<iframe src="scenes/x.html">` with `window.film.frame(t)` | export | Text is inside the page; round trip via `overrides[].text` only for existing elements |
| timing.start | `at` | both | Seconds, ms |
| asset.source_range | `src="...#t=in,out"` | both | |
| props.speed, props.volume | `speed`, `volume` | both | |
| box x,y,w,h | `style="left: ; top: ; width: ; height:"` | both | `position`, `transform`, `margin` forbidden on clips |
| box.rotation | `rotate` in style | both | |
| style.opacity/filter/radius/clip | clip `style` / `class` | both | |
| animation (x,y,scale,rotation,opacity) | CSS `animation` + `@keyframes` in head (`translate`, `rotate`, `scale`, `opacity`) | export | CSS `transition` is an error; easing must map to CSS timing functions |
| props.fade | override entry without `at`: `fade: [in,out]` | both | |
| per-element tweaks on page clips | `overrides` JSON (`at` selector, `t`, `s`, `r`, `style`, `text`, `lock`) | both | Selector-based, fragile |
| disabled | `disabled` | both | |
| locked/hidden/muted track | track flags | both | |
| captions | `<track kind="captions">` + WebVTT | both | |
| editability, provenance, decomposition | not in file | sidecar | Put in `.film/` style sidecar or our own file (OpenFilm says editor state lives in `.film/`, TE-25) |

### 4.2 HyperFrames, source TE-26 (page reachable; detail from prior register FM-09)

| Scene graph | HyperFrames | Loss / note |
|---|---|---|
| project | root `div[data-composition-id][data-width][data-height]` | |
| node id | element `id` | |
| timing.start / duration | `data-start`, `data-duration` | Seconds |
| track / z | `data-track-index` | |
| asset | `src` on `video`/`img`/`audio` | |
| box, style | CSS | Absolute positioning by CSS |
| animation | tweens in a **paused GSAP timeline** registered at `window.__timelines[id]` | Script; export generates it from keyframes (lossless in our subset); import of arbitrary GSAP is lossy (opaque unless targets declared) |
| nested project | `data-composition-src` or inline `<template>` | |
| editability/provenance | `data-nebula-*` attributes or sidecar | Prior study proposed `data-nebula-id` |

### 4.3 Remotion (ASSUMPTION on API details, TE-27; licence custom, PS-09)

| Scene graph | Remotion | Loss / note |
|---|---|---|
| project.stage, fps, duration | `<Composition width height fps durationInFrames>` | seconds x fps -> frames; rounding |
| node timing | `<Sequence from durationInFrames>` | |
| node type | components: `<Img>`, `<OffthreadVideo>`, `<Audio>`, `<div>`/`<svg>` | |
| props | `defaultProps` + schema | Editable surface |
| animation | generated `interpolate(frame, [..], [..])` | Export lossless in subset; import of hand-written `spring` code is lossy |
| z | Sequence/DOM order or `zIndex` | |
| fonts | `@remotion/google-fonts` or `@font-face` | ASSUMPTION |

### 4.4 HTML/CSS/JS and React

| Scene graph | HTML | React |
|---|---|---|
| node | element with `id`, `data-type` | component with `id` prop |
| box | CSS `left/top/width/height/transform: rotate` | same |
| animation | WAAPI/CSS `@keyframes` driven by a seek function | same, or props from timeline state |
| text/font | text node, `font-family`, `@font-face` | same |
| code_island | script module | component |
| Loss | Layout reflow differs from absolute boxes if text wraps | Hooks/state not captured |

### 4.5 SVG (ASSUMPTION from SVG spec, https://www.w3.org/TR/SVG2/, not fetched)

| Scene graph | SVG | Loss / note |
|---|---|---|
| node | `<g id>` / `<rect>` / `<text>` / `<image>` | |
| box | x, y, width, height, `transform="rotate()"` | |
| z | document order | |
| text/font | `<text font-family>` | Text layout engines differ |
| animation | SMIL `<animate>` or CSS | SMIL support and seek control are UNVERIFIED here |
| Loss | Blend, filter, mask support varies; video not natively representable (use `<foreignObject>`; UNVERIFIED) | |

### 4.6 Round-trip summary

| Format | Export from graph | Import to graph | Honest verdict |
|---|---|---|---|
| OpenFilm | Lossless inside subset (text via page clip) | Lossless for clips, tracks, boxes, CSS keyframes; page internals opaque | Best fit (declarative by design, VERIFIED TE-25) |
| HyperFrames | Lossless inside subset | Timing/tracks declarative; GSAP opaque | Good fit |
| Remotion | Lossless inside subset | Weak: code | Export-first |
| HTML/JS | Lossless inside subset | Only dialect files | Dialect required |
| React | Via props | Weak | Export-first |
| SVG | Static lossless, animation partial | Static good | Element level only |
| PSD | Raster layers, text maybe | Raster layers | Case B interchange; text and effects lossy (ASSUMPTION; the Qwen tooling exports psd, TE-17) |

## 5. Engine architecture

```
 +--------------------------------------------------------------+
 | Scene graph store (JSON, versioned in git-like history)      |
 +---------+-------------------------+--------------------------+
           |                         |
   +-------v--------+        +-------v---------+
   | Patch API      |        | Render service  |
   | (set/add/move/ |        | render(t) -> px |
   |  delete by id) |        | browser engine  |
   +-------+--------+        +-------+---------+
           |                         |
   +-------v--------+        +-------v---------+
   | Validator +    |        | Exporters       |
   | level computer |        | OF, HF, RM, SVG |
   +-------+--------+        | PSD, MP4        |
           |                 +-----------------+
   +-------v--------------------------+
   | Decomposition workers (Case B)   |
   | image: SAM2.1, matting, LaMa,OCR |
   | video: tracker, plate, fit       |
   +----------------------------------+
```

- **Patch API** (RECOMMENDATION): JSON Patch style operations keyed by node id (`set`, `add`, `remove`, `reorder`), so an agent over MCP edits `title.props.text` without rewriting files. MCP integration is covered in other deliverables.
- **Render service**: for parity with OpenFilm and HyperFrames, render in a browser engine by seeking to `t` (VERIFIED approach for both products: OpenFilm host awaits `frame(t)` then captures, TE-25; HyperFrames seeks each frame, prior register FM-08). Our own renderer is **ASSUMPTION**, cost unmeasured.
- **Level computer**: pure function from graph to levels (rules in 1.1).

## 6. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Schema becomes a lowest-common-denominator and agents cannot express what they want | Agents bypass it with code islands | Keep closed core small, extension via `portable:false` style map and code islands |
| Format drift (OpenFilm 0.3.2 now published, HyperFrames fast release cadence: 0.9.26 on 2026-11-09 in prior register) | Exporters break | Pin versions, golden-file tests (UNVERIFIED that none exists) |
| Level labels ignored or gamed | Users overtrust | Block exports claiming "original" for Level 2; always show disclosure |
| Provenance with model licences (CC-BY-NC depth, FLUX non-commercial, ProPainter, SAM License) | Commercial misuse | `provenance.license` stored; export warns when a node used a non-commercial model (TE-11, TE-21, TE-23, TE-03) |
| Sidecar data lost when file is edited elsewhere | Level and provenance vanish | Embed ids in files (`data-*`, `id`); recompute level conservatively to 3 when unknown |
| PSD export promises more than it can carry | User disappointment | List losses per export |
| Over-engineering before demand is proven | Wasted build | Validate first; see REAL_CUSTOMER_PROBLEMS.md and COMPETITOR_MAP.md |

## 7. Recommendation

1. **RECOMMENDATION** Build the scene graph, validator, level computer and OpenFilm export first. It is small, testable, and covers Case A fully and Case B stills.
2. **RECOMMENDATION** Treat the schema as a draft. Test it on 10 real OpenFilm projects and 10 HyperFrames compositions: import then export, diff the output. Not done; any claim of losslessness stays ASSUMPTION until then.
3. **RECOMMENDATION** Pair it with the decomposition docs: IMAGE_DECOMPOSITION_TECHNOLOGY.md for Case B stills, VIDEO_DECOMPOSITION_TECHNOLOGY.md for Case B video, STRUCTURED_EDITABLE_GENERATION.md for the Case A contract.
4. **UNVERIFIED** Whether users want a new format at all, given Kokon and Scumble already export PSD and tools such as OpenFilm already exist (CM-02, CM-05, PS-01). The value is the combination, not any single piece.

## 8. Source index

TE-01, TE-03, TE-11, TE-17, TE-21, TE-23, TE-25, TE-26, TE-27 in SOURCE_REGISTER.md; PS-01, PS-09; prior register rows FM-08, FM-09 (research/SOURCE_REGISTER.md, read only). Retrieval date 2026-11-10.
