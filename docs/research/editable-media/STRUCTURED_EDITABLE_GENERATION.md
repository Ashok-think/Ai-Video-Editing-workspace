# STRUCTURED EDITABLE GENERATION

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. IDs (TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Scope: Case A. An AI agent *creates* the project (HTML/CSS/JS, React, Remotion, SVG, OpenFilm, HyperFrames). Goal: the output is a structured, editable project (Level 1 Native), not an MP4.

## 0. Honest bottom line

1. **VERIFIED** The two closest code-first video formats already put structure in the file: OpenFilm `film.html` (tracks, clips with `id`, `at`, `src#t=in,out`, box in CSS px, CSS keyframes, JSON `overrides`) and HyperFrames (`data-composition-id`, `data-start`, `data-duration`, `data-track-index`, paused GSAP timeline). Sources TE-25, TE-26.
2. **VERIFIED** OpenFilm treats misspelled attributes and stray elements as **errors** and forbids `transform`, `position`, `margin` in a clip's style (TE-25). That strictness is what makes agent output machine-editable.
3. **ASSUMPTION** A common scene graph can represent the *declarative skeleton* of all six formats (elements, timing, boxes, z-order, assets, text, fonts, style), but **not** arbitrary code. Anything computed in JavaScript, React state, canvas or WebGL is opaque. See section 3 for the exact loss list.
4. **RECOMMENDATION** Do not ask agents "make a video then export MP4". Ask them to emit the project in a **constrained dialect** (a schema the system validates) and render from it. MP4 is a *derived* artefact.
5. **Level 1 is only real if the agent obeys the dialect.** Without a validator that rejects free-form code, an agent will happily emit an unstructured `<canvas>` loop and the project falls to Level 3 (Flattened).

## 1. Why Case A is easier than Case B

```
 Case A (generated)                         Case B (flat media)
 agent -> structured source                 pixels -> guess structure
   every element has an ID the                every layer is inferred,
   agent chose; text is text;                 hidden pixels invented;
   fonts are names; timing is numbers         text via OCR; fonts guessed
 => Level 1 (Native) possible               => Level 2 / 3 at best
```

**VERIFIED** logic. **RECOMMENDATION**: put the product's centre of gravity in Case A and use Case B as an import path, because Case A has no invented pixels.

## 2. Element requirements and what each format can hold

Required fields from the mission for every element: unique ID, type, editable properties, asset reference, position, size, rotation, timing, animation, layer order, font reference, style.

Legend: **Y** declared in the format's own syntax (readable without running code), **P** partly (convention or limited), **S** only by running script (opaque), **N** no.

| Field | HTML/CSS/JS | React | Remotion | SVG | OpenFilm | HyperFrames |
|---|---|---|---|---|---|---|
| Unique ID | Y (`id`, if author sets) | P (`key`/props; not stable in DOM) | P (component props; Sequence `name`) | Y (`id`) | Y (`id` unique, enforced) | Y (`id`, composition id) |
| Type | P (tag name) | P (component name) | P (component name) | Y (tag) | Y (iframe/video/img/audio) | P (tag + attributes) |
| Editable props | P (attributes, CSS vars) | Y/S (props, but only after code runs) | Y (`defaultProps` and schema, ASSUMPTION) | Y (attributes) | P (`overrides` JSON on page clips) | P (`data-*` attrs) |
| Asset ref | Y (`src`) | S/P | P (`staticFile`, `src` props) | Y (`href`) | Y (`src#t=in,out`) | Y (`src`) |
| Position | Y (CSS) / S | S (computed) | S/P (style props) | Y (x,y, transform) | Y (`left`,`top`) | P (CSS) |
| Size | Y | S | P | Y | Y (`width`,`height`) | P |
| Rotation | Y (transform) | P | P | Y (transform) | Y (`rotate` deg) | P |
| Timing | S (JS) / P (CSS animation) | S | Y (Sequence `from`, `durationInFrames`) | P (SMIL/CSS) | Y (`at`, fragment, `speed`) | Y (`data-start`, `data-duration`) |
| Animation | P (CSS keyframes) / S | S | S (`interpolate`, `spring` code) | P (SMIL/CSS) | Y (CSS `@keyframes`) | S (GSAP timeline; opaque unless targets declared) |
| Layer order | P (DOM + z-index) | P | P (Sequence order, `zIndex`) | Y (document order) | Y (track order, first on top) | Y (`data-track-index`) |
| Font ref | P (`font-family`, `@font-face`) | P | P (`@remotion/google-fonts`, ASSUMPTION) | P (`font-family`) | P (CSS in head, `ready` loads fonts) | P |
| Style | Y (CSS) | P | P | Y | Y (CSS class/style) | P |

Evidence: OpenFilm and HyperFrames columns VERIFIED against TE-25 and TE-26 (HyperFrames detail from prior register FM-09). Remotion and React columns **ASSUMPTION** from general API knowledge; the Remotion docs pages are reachable (TE-27) but their text was not quoted here. SVG column **ASSUMPTION** from the SVG specification (https://www.w3.org/TR/SVG2/, not fetched).

## 3. Can one common scene graph represent them without loss?

**Answer: no, not without loss. Yes, for a defined subset, losslessly.** (**ASSUMPTION**, reasoning below; no converter was built or tested.)

```
 Expressiveness (high -> low)

  React / Remotion code  ⊃  HTML+JS  ⊃  HyperFrames (HTML + GSAP)
                                     ⊃  OpenFilm (HTML pages + film.html)
                                     ⊃  SVG (static + CSS/SMIL)
                                     ⊃  Scene graph (declarative subset)
```

(The symbols are only set containment of what can be expressed; read as "is at least as expressive as".)

Lossless subset (**RECOMMENDATION**, the "Nebula Contract" style subset already proposed as the Nebula Project Contract v0 in research/VIDEO_FORMAT_COMPATIBILITY.md, a draft, read only): elements with the twelve fields above, keyframed animation on a fixed property set (translate, scale, rotate, opacity, a few filters, clip), timing in seconds, assets by reference, text with font reference and style, tracks.

| What cannot round-trip | Why | Treatment |
|---|---|---|
| Arbitrary JS logic, loops, random, data-driven layout | Not declarative | Level-1 "code island": preserved as opaque script block with declared surfaces; not editable per element |
| React state, hooks, context | Exists only at runtime | Export to flattened scene graph at render time; source stays the source of truth |
| Remotion `interpolate`/`spring` with computed args | Code, not data | Fit to keyframes (becomes AI-Reconstructed-like approximation) or keep as code island |
| GSAP timelines built by loops/stagger | Script | Declare targets and tweens in a restricted JSON-like block; otherwise opaque |
| Canvas, WebGL, three.js scenes | Pixels or scene objects inside a context | Treat as one element ("runtime clip") with a time contract; internals Level 3 |
| CSS features outside the fixed property set (blend modes, masks, filters) | Not all map across engines | Carry as raw `style` map; mark `portable: false` |
| OpenFilm `overrides` on page clips | Selector-based patches onto author code | Map to scene-graph patches with a selector path; fragile if the page changes |
| SVG SMIL, complex filters, `<foreignObject>` | Engine specific | Keep SVG as an asset or element with sub-tree |

**VERIFIED** (OpenFilm): "a frame is a function of t" is the rule that makes page clips renderable (TE-25). That is the contract any code island must follow, otherwise scrub and render diverge.

**RECOMMENDATION** Define fidelity per direction: *scene graph to format* (export) is lossless inside the subset; *format to scene graph* (import) is lossless only for files that follow the dialect. Importing arbitrary third-party HTML/React/Remotion yields partly Level 2/3 results.

## 4. Scene graph schema and mappings

The full JSON schema and the format mapping tables (HTML, Remotion, HyperFrames, OpenFilm, SVG) are in UNIFIED_LAYER_ENGINE.md, section 3 and 4, so the same schema serves Case B too. This file holds the agent-side contract.

## 5. How to instruct agents to emit structured projects instead of MP4

### 5.1 Principles (RECOMMENDATION)

1. **Output a project folder, not a video.** The deliverable is `project.scene.json` plus assets, plus (optionally) a generated renderer file. MP4 is rendered by the host.
2. **Name everything.** Every element has a stable ID, a type from a closed list, a human label.
3. **Declare, do not compute.** Positions, sizes, times, colours, font names are literals. No random, no `Date`, no data fetches at render time.
4. **Use the closed property set** for animation. Free-form code only inside a declared `code_island` element with a documented time contract.
5. **Reference assets by ID**, never inline base64; every asset has a source, licence note and hash if generated.
6. **Self-check before finishing**: run the validator (schema plus lint), fix errors, and print a short report (elements count, unlabelled assets, code islands).
7. **Be honest about level**: write `editability.level` per element; if you used a code island say so.

### 5.2 System prompt template (agent-agnostic)

```text
You produce editable motion projects. You never output a finished video file as the deliverable.

DELIVERABLE
- A folder with:  project.scene.json  (validates against scene-graph schema v0.1)
                  assets/             (files referenced by id)
- Optionally a thin HTML renderer; the scene graph is the source of truth.

RULES
1. Every element has: id (unique, kebab-case), type (one of: text, image, video, shape,
   group, audio, code_island), label, box {x,y,w,h,rotation} in stage px, timing {start,duration}
   in seconds, z (integer), style (CSS-like map), animation[] (keyframes on: x,y,scale,rotation,opacity),
   asset (id, if any), font (family, weight, source) for text.
2. Do not use JavaScript to position or time elements. If you truly need code,
   create ONE code_island element with a declared duration, and every visible value must be
   a pure function of time t (no Date, Math.random, setTimeout, network).
3. All text is a text element with real characters. Never rasterise text.
4. Use only fonts listed in assets or in the approved font list. Record font licence in assets.
5. Never merge elements to save effort. Logos, products, shadows, decorative shapes are separate elements.
6. After writing, run:  validate-scene project.scene.json  and fix every error.
7. Finish with: element count, code_island count, and any element you could not make Level 1.

If asked for an MP4, still deliver the project and say the MP4 is rendered from it.
```

### 5.3 Skill file template (SKILL.md style, for Claude Code, Codex, Cursor, Gemini CLI)

HyperFrames ships skills for Claude Code, Codex, Cursor and Gemini CLI (README, FM-08 in the prior register), so a skill-based delivery channel is known to exist (**VERIFIED** for that product). The exact skill-file format for each agent was **not** re-verified here (UNVERIFIED); the template below is a generic skill body to adapt.

```markdown
---
name: structured-motion-project
description: Create editable motion/graphic projects as a scene graph (not MP4). Use when asked to make a video, animation, ad, slide, or social clip.
---

# Steps
1. Ask (once) for: size, duration, brand colours, fonts, assets. Default 1080x1920 or 1920x1080, 30 fps.
2. Draft the element list as a table: id, type, label, start, duration, z.
3. Write project.scene.json following references/schema.md.
4. Run `validate-scene` and fix errors. Do not skip.
5. Render a preview with the host command; inspect first, middle and last frame.
6. Report: elements, code islands, level per element, assets and licences.

# Do not
- Output only an MP4 or a single flattened HTML canvas.
- Position with JS, use Date/random, or fetch at render time.
- Reuse the same id twice; leave an element without a label.
```

### 5.4 Per-format emission guidance (RECOMMENDATION)

| Target | Instruct agent to | Guardrail |
|---|---|---|
| OpenFilm | Emit `film.html` with `<section>` tracks, `<iframe>`/`<video>`/`<img>`/`<audio>` clips with `id`, `at`, `#t=in,out`; place with `left/top/width/height/rotate` only; motion via `@keyframes`; text-bearing pages expose `window.film.frame(t)` | Lint with OpenFilm's strict reader (`src/film-doc.mjs` per SPEC, TE-25); no `transform`/`position`/`margin` on clips; no CSS `transition` |
| HyperFrames | Emit a root `div[data-composition-id]` with children `data-start`, `data-duration`, `data-track-index`; register paused timeline at `window.__timelines[id]` | Require tween targets by `id`; forbid loops that create targets (TE-26) |
| Remotion | Emit `Composition` with `defaultProps` + schema; `Sequence from/durationInFrames`; text as props | Forbid hard-coded colours in code; forbid `Math.random`; ASSUMPTION on API details (TE-27); Remotion licence is custom, check before commercial use (PS-09) |
| HTML/CSS/JS | Emit DOM with `id`s, CSS variables for editable values, WAAPI/CSS keyframes | Seekable animations only |
| React | Emit components that take all editable values as props and export a JSON props file | Props file is the editable surface |
| SVG | One `<g id>` per element; text as `<text>` with `font-family`; no outlined text | Keep order = z-order |

### 5.5 Failure modes in agent output (ASSUMPTION unless stated)

| Failure | Cause | Defence |
|---|---|---|
| Agent flattens everything into one canvas or MP4 | Easiest path | Validator rejects projects with no elements; reward in prompt |
| Duplicate or missing IDs | Copy-paste | Schema uniqueness check (OpenFilm already enforces unique `id`, TE-25) |
| Text rasterised or outlined | Fidelity shortcuts | Lint: text elements must have `text` and `font` |
| Hidden JS animation | Agent habit | Lint code islands, require time contract |
| Font not available at render | Missing asset | Preflight font load check; OpenFilm `ready` note says load each face (TE-25) |
| Invented asset URLs or licences | Hallucination | Asset table with hash and source required |
| Prompt injection in user-provided assets or OCR'd text | Untrusted content | Treat asset text as data |

## 6. Recommendation

1. **RECOMMENDATION** Define the dialect and validator first (a JSON Schema plus lint rules); it is cheap, testable, and it is the thing that turns agent output into Level 1.
2. **RECOMMENDATION** Support OpenFilm and HyperFrames export first (both declarative, VERIFIED TE-25, TE-26). Remotion export second (licence and code-island problem). SVG as element-level import/export.
3. **RECOMMENDATION** Run a 10 prompt agent trial: same briefs, with and without the prompt template; measure validator pass rate, share of elements at Level 1, human minutes to fix. Not done; all rates are UNVERIFIED.
4. **UNVERIFIED** Whether agents (any vendor) reliably follow a closed dialect over long projects. No evidence gathered in this report.

## 7. Source index

TE-25, TE-26, TE-27, PS-07, PS-09, PS-14, CM-06, and the HyperFrames/Remotion rows of the prior study (FM-08, FM-09). Retrieval date 2026-11-10.
