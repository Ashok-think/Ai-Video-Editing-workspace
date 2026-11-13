# CREATIVE STYLES AND TEMPLATES

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (BZ-xx, CM-xx, TE-xx, PL-xx, PS-xx) are in SOURCE_REGISTER.md section 3 (BZ rows were added by this feature).
Labels: VERIFIED (read or counted in a primary source today), ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Editability vocabulary: Native (Level 1), AI Reconstructed (Level 2), Flattened (Level 3), as defined in UNIFIED_LAYER_ENGINE.md section 1.
Scope: read-only research. The style, template and skill catalogues below are **design proposals (RECOMMENDATION)**. Nothing was built, rendered or user-tested, so no style here is claimed to look good, only to be expressible.

## 0. Bottom line

1. **RECOMMENDATION** Treat "styles, templates, skills, creative profiles" as four different objects with a strict resolution order (section 1). Most competitors blur them. Blurring is why a "template" cannot be re-skinned and a "style" cannot be reused on an image.
2. **VERIFIED** Volume is not scarce. OpenFilm ships 158 indexed library items plus 1,587 emoji-class stickers under CC0/MIT (BZ-01, BZ-02). HyperFrames ships 210 blocks, 239 components and 3 theme packs in its repo (BZ-07). Remotion lists about 23 starters (BZ-05). Competing on count is a race we lose, and the brief for this study says not to recommend merely more styles or templates.
3. **VERIFIED** The one thing the inspected libraries do not do is span stills and video from one token set with provenance. HyperFrames has an 18 token theme contract, but it is CSS for video compositions (BZ-07). OpenFilm templates carry `slots` but the 14 templates are video-only (BZ-01). That cross-media token layer is the part worth building (see PRODUCT_DIFFERENTIATION.md, D09 and D11).
4. **RECOMMENDATION** Ship about 8 hand-checked styles and 10 templates in v0.1 and v0.2 as test material for the token system, not as a product claim. The proposal below lists 24 styles, 24 templates and 12 skills so the token schema is stress tested against all 16 categories. It is a coverage matrix, not a build list.
5. **HYPOTHESIS** Customers pay for "my brand applied correctly everywhere" (creative profiles), not for the 200th template. Needs the interviews in CUSTOMER_VALIDATION_PLAN.md.

## 1. Definitions: style vs template vs skill vs creative profile

| Object | One line | Contains | Does NOT contain | Lifetime | Who edits it | Example |
|---|---|---|---|---|---|---|
| **Style** | A reusable look and motion language | Design tokens (colour, type, spacing, radius, shadow, easing, durations), motion presets, effect recipes, optional LUT or texture assets | Content, structure, copy, scene order | Versioned asset, applies to any project | Designer, brand owner | "Editorial Serif": serif display font, off-white paper, slow ease-out reveals |
| **Template** | A reusable scene graph with named slots | Nodes, timing, layout constraints, slot definitions (type, limits), default style reference, aspect variants | Final copy and media (placeholders only) | Versioned asset | Designer, template author | "Product Launch 9:16": 8 s, slots title, product image, price, CTA |
| **Skill** | A procedure an AI agent or a deterministic tool runs | Instructions, tool list, input schema, validators, example outputs, eval cases | Looks or layouts (it may select a style and template) | Versioned package, installed per workspace | Skill author, power user | "Poster to editable layers", "Podcast audiogram builder" |
| **Creative profile** | A persistent identity for a person, brand or series | Brand kit (logos, palette, fonts), characters, voices, preferred styles, preferred templates, installed skills, constraints (licence, safe words, aspect ratios), memory of past choices | Project content | Long lived, owned by user or workspace, synced locally | Brand owner, creator | "Acme Co": logo set, 2 characters, style Luxury Minimal, skill Social Ad Pack |

Resolution order at render and export time (RECOMMENDATION):

```
 creative profile  ->  style (tokens)  ->  template (slots)  ->  project node overrides
   defaults            look                 structure             per-element edits
 (lowest priority)                                              (highest priority)
```

Rules:
1. A node stores **token references** (for example `color.brand.primary`) and an explicit **override** only when the user breaks the link. The UI shows "linked to style" versus "overridden" per field.
2. A template never embeds literal brand colours. If it does, the validator flags it as non-portable.
3. A skill never writes literal looks; it chooses a style and fills slots, or it creates new nodes that reference tokens. This keeps agent output re-skinnable. (RECOMMENDATION, matches the structured generation contract in STRUCTURED_EDITABLE_GENERATION.md.)
4. A creative profile can pin a style and forbid others. Changing the profile style re-skins all linked projects on next open, with a diff preview.

Where competitors blur these (VERIFIED from the sources, not tested):
- OpenFilm library groups "templates", "text styles", "text motions", "effects", "transitions" in one flat index, 158 items (63 page, 41 textstyle, 31 textmotion, 20 sound, 3 fade) (BZ-01). A template has `slots` and a `music` field, a text style is an HTML page with a duration. There is no style token layer; a "style" is the HTML of one effect.
- HyperFrames separates themes (3 CSS token packs with an 18 token contract) from blocks (210) and components (239) (BZ-07). That is the closest published separation of style from structure, and it is for video only.
- HyperFrames `style-sampling` is a skill that reproduces a named series style (Collage Explainer, Finance Explainer, 3D True Crime and others) (BZ-09). That is a skill using a style, which supports keeping them separate.
- Canva templates and brand kits: UNVERIFIED today (canva.com returned 403, BZ-18).

## 2. What exists today: counts and licences

### 2.1 OpenFilm library (counted from the 0.3.1 package; BZ-01, BZ-02)

| Item | Count | How counted |
|---|---|---|
| `index.json` total items | 158 | 63 `page`, 41 `textstyle`, 31 `textmotion`, 20 `sound`, 3 `fade` |
| Index groups | 5 top-level (transition, effect, text, sticker, sound) with 9, 6, 10, 1, 4 sub-groups | `groups` object |
| Templates (catalog) | 14 | `catalogs/templates.json` |
| Text templates (catalog) | 58 | `catalogs/text-templates.json` |
| Transitions | 46 plus 26 "move" transitions in catalogs; 61 transition directories | catalogs and directory count |
| Effects | 48 in `effects-more`; 71 effect directories | catalogs and directory count |
| Filters | 66 in catalog (3 filter directories) | catalog |
| Motions | 38 in catalog; 64 motion directories | catalog |
| Moving stickers | 45 catalog entries; 57 sticker directories | catalog |
| Emoji-class stickers | 1,587 | `stickers.json` |
| Sounds | 20 indexed; 21 files in `sounds/` | index and directory |
| Local search | multilingual-e5-small ONNX model, 384 dimensions, about 118 MB quantised | `models.json` |

The numbers overlap (directories versus catalog entries versus index entries), so do not add them. The defensible statement is: **VERIFIED roughly 160 indexed items, 14 templates, 58 text templates, plus a large emoji sticker set**, and the library has local semantic search, so "search the library" is not a gap (this weakens SFX search as a differentiator, D12).

The 14 OpenFilm templates (names from the catalog, English): Travel diary, Weekend vlog, Film opening, Brand opener, Quick cuts, Comic beats, New product, Flash sale, Old days, Love story, Birthday, New Year, Step by step, News flash (BZ-01). All are short video templates (the Travel diary one is 11 s with 4 slots). Coverage of our 16 categories: weak. No kinetic typography pack, no podcast, no data visualisation, no luxury, no music visualiser, and nothing for stills.

### 2.2 Other shipped libraries

| Product | What ships (VERIFIED unless noted) | Style system? | Source |
|---|---|---|---|
| HyperFrames | 210 blocks, 239 components, 9 examples, 3 theme packs (bold, editorial, neutral) with an 18 token contract; 801 "remix inspirations" on the Pro page; skills include style-sampling, reverse-any-video, remotion-to-hyperframes, figma, slideshow | Yes for video: tokens for palette (8), type (3), shape and spacing (4), motion (3) | BZ-06, BZ-07, BZ-09 |
| Remotion | About 23 listed starter templates (Hello World, Recorder, Stills, Audiogram, Music Visualization, TikTok captions, Prompt to Video, Code Hike, 3D, Skia, Overlay, Stargazer, Watercolor Map, Timeline, paid Editor Starter) | No token system on the page; these are code starters | BZ-05 |
| Kokon | No style or template library found on its site; ships GPU presets, an Art direction concept was not verified | No | BZ-20 |
| Scumble | Film grain presets and a film pack ("looks"); recipes for model prompts | Look presets only | BZ-21 |
| Canva | Template and brand kit libraries exist as common knowledge, but size and licence terms **UNVERIFIED** (403, BZ-18) | UNVERIFIED | BZ-18 |
| Descript | Business plan lists "Brand Studio" with shared templates and company guardrails | Brand level guardrails | BZ-15 |
| Layer (layer.ai) | "Characters" and art direction features (CM-15), not inspected in depth | Art direction | CM-15 |

### 2.3 Licence of reusable assets (engineering reading, not legal advice)

| Asset source | Licence as stated | Can we bundle it in a paid product? | Label |
|---|---|---|---|
| OpenFilm library (transitions, effects, text, moving stickers, filters, templates) | CC0 1.0 by the contributors (BZ-02) | Yes in principle: CC0 requires no credit. Check commit history for third party contributions that may not be CC0 | VERIFIED text; contributor provenance UNVERIFIED |
| OpenFilm audio (`library/audio`, sounds, music) | Made with ElevenLabs models on a paid plan, said to give OpenFilm the rights, then dedicated CC0 (BZ-02). OpenFilm excludes audio, voices, models from the npm package per PL-21 | Risky: AI generated audio rights depend on a third party's terms, and copyright status of AI output varies by country | UNVERIFIED (legal) |
| OpenFilm Fluent Emoji stickers | MIT (Microsoft), notice must travel with them (BZ-02) | Yes with notice | VERIFIED |
| OpenFilm code | MIT, name and logo excluded (PS-04) | Yes with notice; no use of the name | VERIFIED |
| HyperFrames registry blocks and components | Repo is Apache-2.0 (PL-24, PS-07); scoped npm packages lack a licence field (PS-08); per-block licences and third party assets inside blocks were **not** checked | Probably, with NOTICE; verify each block that bundles fonts, footage or logos (for example `blue-sweater-intro-video`, `apple-money-count` names suggest third-party references) | UNVERIFIED per block |
| HyperFrames themes | Same repo licence; CONTRACT.md is documentation | Reading and implementing the token contract is fine; copying the CSS keeps Apache notice | VERIFIED repo licence |
| Remotion templates | Remotion's custom licence; company licence at 4+ people (PL-25, BZ-04) | Not as core content; optional | VERIFIED licence terms |
| Fonts | Per-font licence; Inter is SIL OFL 1.1 per OpenFilm and Kokon notices (PL-22, PL-29) | Yes if embedding allowed by the font licence | VERIFIED for Inter only |
| Stock footage, music, fonts from Canva or Adobe | Proprietary | No | UNVERIFIED today |
| Generated assets from Qwen Image 2.1 | `qwen-research` licence, non-commercial (BZ-20, PL-34) | **No** in a commercial pack | VERIFIED |

**RECOMMENDATION** Our own packs should be authored from scratch or from CC0/OFL/MIT sources with an `asset_license` field per file in the manifest, and a build step that fails on unknown licences (same rule as models, OPEN_SOURCE_AND_LICENSING.md section 5).

## 3. The token system (how a style stays editable)

### 3.1 Token groups

Our proposal is a superset of the HyperFrames 18 token contract (BZ-07) so a HyperFrames theme can be imported and exported:

| Group | Tokens | HyperFrames contract tokens it covers |
|---|---|---|
| Colour | `color.bg`, `color.fg`, `color.muted`, `color.surface`, `color.border`, `color.brand`, `color.accent`, `color.accent2`, plus semantic `color.positive`, `color.negative`, `color.highlight` | `--bg --fg --muted --surface --border --brand --accent --accent-2` |
| Type | `type.display`, `type.body`, `type.mono`, plus `type.scale` (sizes by role: hero, title, subtitle, body, caption), `type.weight.*`, `type.tracking.*`, `type.case` | `--font-display --font-body --font-mono` |
| Shape and space | `shape.radius`, `space.1..6`, `shape.stroke`, `shape.shadow.*`, `layout.grid`, `layout.safe_area` per aspect | `--radius --space-1 --space-2 --space-3` |
| Motion | `motion.dur.beat`, `motion.dur.in`, `motion.dur.out`, `motion.ease.standard`, `motion.ease.emphasis`, `motion.stagger`, `motion.preset.*` (named recipes) | `--dur-beat --ease-standard --ease-emphasis` |
| Image treatment | `fx.grain`, `fx.vignette`, `fx.blur.bg`, `fx.lut` (asset ref), `fx.duotone`, `fx.halftone` | not in contract |
| Audio | `audio.bed`, `audio.sting`, `audio.duck_db` | not in contract |
| Rules | `rule.max_words_title`, `rule.contrast_min`, `rule.forbidden_fonts`, `rule.logo_clearspace` | not in contract |

The Rules group is the part the inspected libraries lack and it is what the quality linter (PRODUCT_DIFFERENTIATION.md D13) checks.

### 3.2 Style file (RECOMMENDATION, draft)

```json
{
  "schema": "style/0.1",
  "id": "style.editorial-serif",
  "name": "Editorial Serif",
  "version": "0.1.0",
  "license": "CC0-1.0",
  "tokens": {
    "color": { "bg": "#f6f1e7", "fg": "#14110f", "brand": "#8a1c1c", "accent": "#c79a2b" },
    "type": { "display": { "family": "Playfair Display", "asset": "ast_font_playfair" },
              "body": { "family": "Inter", "asset": "ast_font_inter" },
              "scale": { "hero": 140, "title": 84, "body": 36, "caption": 26 } },
    "shape": { "radius": 0, "stroke": 2 },
    "motion": { "dur": { "in": 0.7, "out": 0.5 }, "ease": { "standard": "cubic(0.2,0.8,0.2,1)" },
                "preset": { "reveal.line": { "prop": "clip", "from": "0 0 100% 0", "to": "0 0 0 0" } } }
  },
  "applies_to": ["image", "video"],
  "recompute": "tokens resolve at render time; no literal values stored in nodes"
}
```

### 3.3 Cross-media reuse: what is shared and how

| Shared thing | Stored as | Used in image canvas | Used in video timeline | Notes |
|---|---|---|---|---|
| Typography | font asset + `type.*` tokens | Text node font and size by role | Same node font, plus per-character animation presets | Font embedding obeys font licence |
| Palette | `color.*` tokens | Fill, stroke, gradient stops | Same, plus transitions and overlays | A palette change is one edit |
| Logos | logo asset set (SVG master, PNG sizes, clearspace rule) | Placed with clearspace check | Intro, outro, watermark | Level 1 when SVG, Level 3 when raster only |
| Objects (props, product cut-outs) | image asset with alpha, anchor, shadow params | Layer | Layer with animation | Cut-outs produced by AI are Level 2 and carry provenance |
| Backgrounds | image/video/shader/gradient asset | Bottom layer | Bottom track, loop | Inpainted backgrounds flagged Level 2 |
| Animation styles | `motion.preset.*` | Ignored on stills or used for a static end-frame | Applied to nodes by role | The still export renders `t = end frame` of the preset |
| Characters | character asset (below) | Raster or vector layer from a pose set | Same pose set, or a clip, or a generation reference | Consistency is a model problem (P14) |

### 3.4 A character reusable across images and video

Character asset (RECOMMENDATION):

```json
{
  "id": "chr_mina",
  "kind": "character",
  "name": "Mina",
  "descriptor": "short text used in prompts",
  "reference_sheet": ["assets/chr/mina_front.png", "assets/chr/mina_side.png", "assets/chr/mina_expressions.png"],
  "poses": [
    { "id": "pose_wave", "layers": ["assets/chr/mina_wave_body.png", "assets/chr/mina_wave_head.png"], "anchor": [0.5, 0.95], "level": 2 }
  ],
  "voice": { "ref": "voice_mina", "license": "recorded by user" },
  "generation": { "lora": null, "seed_bank": [101, 202], "model_hints": ["any image model that accepts reference images"] },
  "license": "user owned",
  "provenance": "prov_44"
}
```

How it is reused:
1. **Still**: a `character` node references `pose_wave`; it renders as layers. The user can swap the pose, the expression or the outfit layer without regenerating the picture.
2. **Video**: the same node gets timing and animation. Poses are sprites (cut-out animation, Level 1 for timing, Level 2 for pixels) or the reference sheet is passed to an external video generator as a conditioning input (cloud, optional).
3. **Honest limit (VERIFIED problem, UNVERIFIED solution)**: keeping the same face across new generations is a model capability. Vidu, Seedream, Scenema and LongStories pitch it (REAL_CUSTOMER_PROBLEMS.md P14). A desktop workspace can store reference sheets, seed banks and cut-out poses, and can make a character reusable as layers. It cannot make a generator remember a face. Anything stronger is a **HYPOTHESIS**.
4. see-through (Apache-2.0 code, openrail++ weights, 5,581 stars) decomposes anime characters into parts (CM-01, TE-18). It is a candidate to produce the `poses[].layers`, with the licence caveat on weights (OPEN_SOURCE_AND_LICENSING.md section 5).

### 3.5 Scene-graph templates with slots

A template is a scene graph (UNIFIED_LAYER_ENGINE.md section 3) where some nodes are `slot` nodes:

```json
{
  "schema": "template/0.1",
  "id": "tpl.product-launch-9x16",
  "style": "style.editorial-serif",
  "stage": { "width": 1080, "height": 1920, "fps": 30, "duration": 8.0 },
  "variants": ["1x1", "16x9"],
  "slots": [
    { "id": "s_title", "type": "text", "role": "hero", "max_chars": 28, "required": true,
      "fit": "shrink_to_box", "node": "title" },
    { "id": "s_product", "type": "image", "accepts": ["alpha", "any"], "node": "product",
      "if_flat": "offer_cutout" },
    { "id": "s_price", "type": "text", "role": "title", "pattern": "^[0-9$.,]{1,10}$", "required": false, "node": "price" },
    { "id": "s_cta", "type": "text", "role": "body", "max_chars": 20, "node": "cta" }
  ],
  "nodes": [ "...scene graph nodes referencing tokens..." ],
  "lint": ["contrast_min", "safe_area", "text_overflow"]
}
```

Slot rules (RECOMMENDATION): typed (text, image, video, audio, colour, character), constrained (limits, patterns, aspect), with a fallback (placeholder or hide), and an `if_flat` hook: when the user drops a flat image, offer Level 2 cut-out (this is where image decomposition plugs into templates). Filling a slot never changes unrelated nodes (checked by node hash comparison, see D03).

Honest caveat: slot-based templates exist already. OpenFilm templates carry a `slots` count (BZ-01), HyperFrames blocks are parametric components (BZ-07), Remotion uses `defaultProps` with a schema (UNIFIED_LAYER_ENGINE.md section 4.3). Nothing here is novel as a mechanism. The new part is only one slot model spanning stills and video, plus linting rules.

## 4. Style catalogue: 16 categories, 24 styles (RECOMMENDATION)

Each style is a token set plus 2 to 4 motion presets. "Native" means the whole style can be expressed in Level 1 nodes and tokens without an AI model. "Needs assets" lists what must be sourced under a clean licence.

| ID | Category | Style | Token highlights | Motion language | Best for | Native? | Needs assets |
|---|---|---|---|---|---|---|---|
| S01 | Kinetic typography | Beat Slam | Heavy sans display, 2 colour high contrast, huge scale | Per word scale-in on beat, hard cuts, shake | Lyric videos, hooks | Yes | Fonts (OFL) |
| S02 | Kinetic typography | Typewriter Flow | Mono + serif pair, calm palette | Character reveal, caret, line wipe | Quotes, essays | Yes | Fonts |
| S03 | Cinematic typography | Title Card Noir | Condensed serif caps, wide tracking, black bg, gold accent | Slow fade, letterbox, light sweep | Trailers, film openers | Yes | Fonts, optional grain asset |
| S04 | Cinematic typography | Lower Third Film | Thin sans, subtle shadow, safe-area aware | Slide + mask reveal | Interviews, docs | Yes | Fonts |
| S05 | Documentary | Archive Grain | Warm desaturated palette, grain, vignette, serif captions | Slow push, cross dissolve | History, interviews | Mostly (grain asset) | Grain texture (CC0 source needed) |
| S06 | Documentary | Field Notes | Handwritten accent font, paper bg, map pins | Pin drop, line draw | Travel, reportage | Yes | Fonts, pin shapes |
| S07 | Educational explainer | Whiteboard Clear | White bg, 3 colour marker palette, rounded sans | Line draw, step highlight | Lessons, how-to | Yes | Shapes, font |
| S08 | Educational explainer | Step Cards | Card surface, numbered badges, high contrast | Stagger, check ticks | Tutorials, onboarding | Yes | none |
| S09 | Podcast | Audiogram Bars | Dark bg, brand bars, big caption | Waveform driven bars, word highlight | Clips for social | Yes (audio analysis needed) | none |
| S10 | Podcast | Guest Card | Portrait mask, name plate, quote card | Slide in, hold | Episode promos | Yes | Mask shapes |
| S11 | Motion graphics | Geometric Loop | Primitive shapes, 5 colour palette, thick strokes | Morph, orbit, bounce | Explainers, intros | Yes | none |
| S12 | Motion graphics | Gradient Glass | Blurred gradients, glass panels | Slow drift, parallax | SaaS, app promos | Yes | none |
| S13 | Editorial design | Swiss Grid | 12 column grid, grotesque type, red accent | Snap to grid, wipe | Posters, reports | Yes | Fonts |
| S14 | Editorial design | Magazine Serif | High contrast serif, off-white, caption rules | Line reveal | Features, quotes | Yes | Fonts |
| S15 | Social media | Hook Captions | Bold captions, emoji accent, 9:16 safe area | Word pop, emphasis colour | Reels, Shorts | Yes | Emoji (Fluent MIT) |
| S16 | Social media | Carousel Clean | Square cards, consistent margins | Slide-swipe sequence | Carousels | Yes | none |
| S17 | Product ads | Spec Spotlight | Dark stage, product spotlight, price tag | Camera push, callout lines | E-commerce | Yes (needs cut-out, Level 2 if from photo) | none |
| S18 | Product ads | Flash Sale | Saturated colours, sticker bursts, countdown | Pulse, shake, ticker | Promotions | Yes | Shapes |
| S19 | Character animation | Cut-out Puppet | Layered character poses, flat colour backgrounds | Pose swap, blink, bob | Explainers, stories | Needs character asset | Character pack (own authored) |
| S20 | 3D motion | Faux 3D Depth | Layered parallax planes, drop shadows | Camera dolly on stacked layers | Hero shots from cut-outs | Yes for 2.5D; true 3D no | Cut-outs |
| S21 | Luxury branding | Quiet Luxury | Thin serif, generous space, muted gold on black | Very slow fade, hairline draw | Fashion, jewellery | Yes | Fonts |
| S22 | Infographic | Data Story | Chart palette, annotation type, grid | Bar grow, count up, path draw | Reports, news | Yes | Chart nodes |
| S23 | Futuristic | HUD Scan | Mono type, cyan on black, thin frames | Scan lines, glitch, data ticks | Tech promos | Yes | none |
| S24 | Minimal + Music visualizer | Mono Minimal / Pulse Field | Two colours, one font; reactive shapes | Hold and cut / audio driven scale | Calm brand content, lyric pulses | Yes (audio analysis) | none |

Category coverage check (16 required): kinetic typography S01 S02; cinematic typography S03 S04; documentary S05 S06; educational explainer S07 S08; podcast S09 S10; motion graphics S11 S12; editorial design S13 S14; social media S15 S16; product ads S17 S18; character animation S19; 3D motion S20; luxury branding S21; infographic S22; futuristic S23; minimal and music visualizers S24 (shared slot, split into two styles at build time to give 25). All 16 covered, 24 listed rows, 25 styles once S24 is split.

Style review rules (RECOMMENDATION): each style ships with a one-page card, 3 sample renders at 3 aspect ratios, a contrast report, and a list of fonts with licences. A style without a licence manifest is not published.

## 5. Template catalogue: 24 templates (RECOMMENDATION)

Each uses a style from section 4 as default. "Comparable" cites what the inspected libraries already offer, to show where we would only duplicate.

| ID | Template | Aspect/Duration | Slots | Default style | Comparable shipped item | Distinct? |
|---|---|---|---|---|---|---|
| T01 | Lyric Hook | 9:16, 15 s | lines[], bg media, audio | S01 | HyperFrames caption components (caption-kinetic-slam, caption-pill-karaoke) | Low |
| T02 | Quote Reveal | 1:1, 8 s | quote, author | S02 | OpenFilm text style "quote" (BZ-01) | Low |
| T03 | Film Title Sequence | 16:9, 12 s | title, subtitle, credits[] | S03 | OpenFilm "Film opening" | Low |
| T04 | Interview Lower Third Kit | overlay, 6 s | name, role | S04 | OpenFilm lower-* text (lower-block, lower-news, etc.) | Low |
| T05 | History Short | 16:9, 30 s | 3 to 6 photos, captions | S05 | none inspected | Medium |
| T06 | Travel Map Story | 9:16, 20 s | route points, photos | S06 | OpenFilm "Travel diary", Remotion Watercolor Map | Low |
| T07 | Whiteboard Lesson | 16:9, 45 s | steps[] with text and sketch | S07 | none | Medium |
| T08 | Step by Step | 9:16, 25 s | steps[] | S08 | OpenFilm "Step by step" | Low |
| T09 | Podcast Audiogram | 1:1, 30 s | audio, cover, captions | S09 | Remotion Audiogram | Low |
| T10 | Guest Announcement | 1:1 + 9:16 | photo, name, episode title | S10 | none | Medium |
| T11 | Product Launch | 9:16, 8 s | title, product, price, CTA | S17 | OpenFilm "New product" | Low |
| T12 | Flash Sale | 9:16, 6 s | headline, discount, timer | S18 | OpenFilm "Flash sale" | Low |
| T13 | App Promo | 9:16, 15 s | 3 screenshots, benefit lines | S12 | HyperFrames app-showcase block | Low |
| T14 | Explainer Intro | 16:9, 10 s | title, logo | S11 | OpenFilm "Brand opener" | Low |
| T15 | Poster to Reel | 1:1 still + 9:16 video from the same layers | headline, hero image, logo | S13 | none (stills + video from one graph) | **Medium to High** |
| T16 | Carousel Set | 1:1 x 6 | slide[] title/body/image | S16 | none inspected | Medium |
| T17 | Magazine Feature Card | 4:5 still | headline, deck, image | S14 | none | Medium |
| T18 | Character Intro | 16:9, 8 s | character, name, tagline | S19 | none | Medium |
| T19 | Parallax Hero | 16:9, 6 s | cut-out layers, title | S20 | HyperFrames camera-rig-depth-stack component | Low |
| T20 | Luxury Reveal | 16:9, 10 s | product, brand, line | S21 | none | Medium |
| T21 | Data Story | 16:9, 20 s | dataset, 3 callouts | S22 | HyperFrames bar-chart-race, data-chart, animated-bar-chart | Low |
| T22 | Tech Teaser | 16:9, 12 s | title, 3 stats | S23 | HyperFrames camcorder-hud, code blocks | Low |
| T23 | Brand Sting + Social Cutdown | 16:9 + 9:16 + 1:1 | logo, line | S24 | OpenFilm "Brand opener" | Low |
| T24 | Character Series Episode Card | 1:1 still + 16:9 video | character, episode title, number | S19 | none | **Medium to High** |

Honest reading: 16 of 24 templates have a direct analogue in OpenFilm, HyperFrames or Remotion. Only the ones that span a still and a video from one graph (T15, T24, partly T10, T16, T17) are not obviously covered. Hence **a template catalogue is a coverage and test asset, not a moat**.

Template quality bar (RECOMMENDATION): every template passes the validator, renders at all declared aspect variants without overflow, survives a slot fill with the longest allowed string, keeps contrast above the style rule, and exports to OpenFilm and HyperFrames dialects with a round-trip diff report (UNIFIED_LAYER_ENGINE.md section 7 item 2).

## 6. AI skills (RECOMMENDATION)

A skill is a package: `SKILL.md` instructions, tool allow-list, input schema, validators, eval cases. Format compatible with the agent skills convention already used by OpenFilm (`manual/canvas`, `manual/edit`, `manual/media` skills and a `replicate` skill in the seed catalogue, BZ-01) and HyperFrames (`skills/` folder, BZ-07).

| ID | Skill | Input | Output | Needs AI model? | Level of output | Existing analogue |
|---|---|---|---|---|---|---|
| K01 | Compose from brief | Text brief, profile | Native project (scene graph) via dialect + validator | LLM agent | 1 | OpenFilm manual skills, HyperFrames hyperframes skill |
| K02 | Apply style / re-skin | Project, style id | Project with tokens swapped, diff report | No (deterministic) | 1 | HyperFrames themes (CSS) |
| K03 | Fill template | Template id, content | Project | LLM optional | 1 | Remotion props |
| K04 | Poster to layers | Flat image | Layers: text (OCR), cut-outs, background | SAM 2.1, BiRefNet, LaMa, PaddleOCR | 2 | Kokon, Aixio, Canva Magic Layers (UNVERIFIED) |
| K05 | Retype and font match | Level 2 text layers | Level 1 text nodes with chosen fonts | OCR + font suggestion | 1 after user confirms | Aixio claims (vendor) |
| K06 | Resize to formats | Project | Variants 9:16, 1:1, 16:9 with safe areas | No | 1 | Canva Magic Resize UNVERIFIED |
| K07 | Brand check | Project, profile | Lint report + auto fixes | No | n/a | none inspected |
| K08 | Character pose sheet | Reference images | Cut-out pose set | Image model, optional see-through | 2 | see-through (research) |
| K09 | Caption and highlight | Audio / video | Caption nodes styled per tokens | Whisper | 1 | HyperFrames captions, MakeMyClip |
| K10 | Reverse a video to a project | Video | Approximate native project | Vision LLM + agent | 2 to 3 | **HyperFrames reverse-any-video (Pro, BZ-08)** |
| K11 | Export bundle | Project | OpenFilm, HyperFrames, Remotion, PSD/ORA, MP4, PNG + loss report | No | n/a | OpenFilm xmeml/FCPXML, Scumble PSD/ORA |
| K12 | SFX / music pick | Scene description | Candidate audio from local library | Local embeddings | n/a | OpenFilm local search (BZ-01), HyperFrames "Music and sound effects: search" (BZ-06) |

K10 is already a shipped Pro feature at HyperFrames (VERIFIED text, quality UNVERIFIED), so it must not be sold as new. K12 is covered by two incumbents.

## 7. What "genuinely editable and reusable" means, as testable criteria

| Criterion | Test (RECOMMENDATION) | Pass |
|---|---|---|
| Edit without regenerating | Change a style token (brand colour), re-render | Only nodes bound to that token change; hashes of other layers identical |
| Same style on still and video | Apply S13 to T15 still and reel | Same palette, fonts, grid in both exports |
| Slot fill safety | Fill each slot with max length and min length strings | No overflow, linter passes |
| Character reuse | Place `chr_mina` pose in a still and a video | Same layers, same asset hashes |
| Round trip | Export to OpenFilm dialect and re-import | Structure equal, loss list matches actual diff |
| Honest levels | Import a flat PNG, run K04 | Layers labelled Level 2 with invented-area figure; none labelled Level 1 until user retypes |
| Licence clean | Build pack | Every asset has an SPDX or named licence; CI fails otherwise |

## 8. Recommendations

1. **RECOMMENDATION** Build the token schema and slot model first, with 6 styles and 8 templates as fixtures (S01, S07, S13, S15, S17, S21 and T02, T08, T11, T15, T16, T17, T18, T24). Reason: they exercise typography, data, social, product, luxury and cross-media.
2. **RECOMMENDATION** Do not market "N styles, M templates". Market "one brand applied to every still and every video, with an honest edit trail".
3. **RECOMMENDATION** Import HyperFrames themes and OpenFilm library items as sources through adapters rather than re-authoring them. OpenFilm CC0 items need no attribution; keep a manifest anyway.
4. **HYPOTHESIS** Creators will reuse a creative profile weekly. Test in CUSTOMER_VALIDATION_PLAN.md (tasks T5, T6).
5. **UNVERIFIED** Canva template volume, Adobe Express template volume and CapCut template volume (all blocked or unfetched). Do not cite market comparisons beyond the table above.

## 9. Sources

BZ-01 to BZ-09, BZ-15, BZ-18, BZ-20, BZ-21 (this feature); CM-01, CM-15 (COMPETITOR_MAP.md); PL-21, PL-22, PL-24, PL-25, PL-29, PL-34, PS-04, PS-07, PS-08, TE-18 (earlier features); UNIFIED_LAYER_ENGINE.md; REAL_CUSTOMER_PROBLEMS.md. All retrieved 2026-11-10.
