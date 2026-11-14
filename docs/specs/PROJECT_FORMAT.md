# Project format `layerstage.project`, schema version 1

Source of truth: `packages/core/src/schema.ts` (Zod) and `packages/core/src/validate.ts` (semantic rules). This document explains them. It corrects audit findings C1, C2, C5 and C6.

## Folder

```
<project>/
  project.json
  assets/<file>      flat folder; names are content-addressed on import (<id>-<sha12>.<ext>)
  history.jsonl      one line per accepted patch: {revision, actor, message?, at, nodes, compositions}
  exports/           generated; safe to delete
```

`history.jsonl` is written by the app, not part of the validated format, and safe to delete (exports then only know about AI-made layers from their provenance). `actor` is `desktop-editor`, `import`, `mcp:<client name>` or `demo-assistant`; `creditsFor()` in `@layerstage/core` turns it into the AI disclosure that exports carry.

## Top level

| Field | Type | Notes |
|---|---|---|
| `format` | `"layerstage.project"` | |
| `schema_version` | `1` | |
| `project_id` | id | lowercase, `[a-z][a-z0-9_-]{0,63}` |
| `name` | string | |
| `revision` | integer ≥ 0 | +1 on every accepted patch; used for optimistic concurrency |
| `assets` | map id → Asset | `kind` image, font, video or audio; `path` must be `assets/<file>`; `sha256`, `bytes`; images and videos need `width`/`height`; videos and audio need `duration` (ticks); videos may record `has_audio`; fonts need `family`; optional `license` |
| `tokens` | map dotted name → Token | `{type:"color", value:"#rrggbb[aa]"}`, `{type:"font", asset_id}`, `{type:"number", value}` |
| `variables` | map dotted name → Variable | `{type:"text", value, description?}`: shared copy |
| `compositions` | Composition[] (1 to 100) | |

Objects are **strict**: an unknown or misspelled key is a validation error.

## Compositions (C1)

```jsonc
{ "composition_id": "poster", "kind": "image", "name": "Poster 4:5",
  "stage": { "width": 1080, "height": 1350, "background": { "token": "brand.paper" } },
  "nodes": [ ... ] }

{ "composition_id": "reel", "kind": "video", "name": "Reel 9:16",
  "fps": { "num": 30, "den": 1 }, "duration": 5644800000,
  "stage": { "width": 1080, "height": 1920, "background": { "token": "brand.ink" } },
  "nodes": [ ... ] }
```

Each composition has its own size, and video compositions their own frame rate and duration. Node order is z-order (first is bottom).

**Sharing between compositions:** text nodes bind to a variable (`"text": {"variable": "headline"}`), paints and fonts reference tokens (`{"token": "brand.primary"}`), and image nodes reference shared assets. Layout stays per composition, so changing the poster's headline position does not move the reel's headline, while changing the headline copy changes both.

`node_id` is unique across the whole project, so patches address a node without naming its composition. `component_id` marks nodes that are instances of the same reusable component (for example the logo lockup in both compositions). In v1 it is a label for tooling and a planned hook for components with overrides; it does not propagate edits yet.

## Nodes

Fields of every node: `node_id`, `name`, `type`, `provenance {source: authored|agent|imported|ai_reconstructed, actor?, tool?, model?, confidence?}`, optional `hidden` (for audio: muted), `locked`, `component_id`. Video compositions only: optional `timing {start, duration}` (ticks; absent means the whole composition).

Nodes drawn on the stage (every type except `audio`) also have `transform {x, y, width, height, rotation (degrees), opacity 0..1}` and, in video compositions, optional `animations[]`.

| Type | Fields |
|---|---|
| `text` | `text` (`{literal}` or `{variable}`), `style {font, size, color, align, vertical_align, line_height, letter_spacing, outline?, shadow?, box?, text_case?}`; `font` is a font token or a font asset (never a system font). Effects: `outline {paint, width}`, `shadow {paint, blur, x, y}` (a glow is a shadow with no offset), `box {paint, padding, radius}` behind each line, `text_case` "upper" or "lower" for display only. Remove an effect with `unset: ["style.outline"]` and so on |
| `image` | `asset_id`, `fit` contain, cover or fill |
| `rect` | `fill`, `radius`, optional `stroke {paint, width}` |
| `video` | `asset_id` (a video asset), `source_start` (ticks into the file), `volume` 0..2 (linear gain), `fit` contain, cover or fill |
| `audio` | `asset_id` (an audio asset), `source_start`, `volume` 0..2, `role` music, sfx or voice, `fade_in` and `fade_out` (ticks). No transform and no animations |

Video and audio nodes belong in video compositions only. At composition time `t`, a clip plays its file at `source_start + (t - timing.start)`. Trimming the start of a clip moves `source_start` by the same amount, so the rest of the clip is unchanged. Splitting a clip gives the second part `source_start + first length`; for audio the fade in stays on the first part and the fade out moves to the second. A clip that runs past the end of its file holds the last video frame and is silent.

```jsonc
{ "node_id": "reel-music", "name": "Music bed", "type": "audio",
  "timing": { "start": 0, "duration": 5644800000 },
  "asset_id": "music-bed", "source_start": 0, "volume": 0.7,
  "role": "music", "fade_in": 352800000, "fade_out": 1058400000,
  "provenance": { "source": "authored" } }
```

**Sound.** `audioClips(project, compositionId)` in `@layerstage/core` lists every audible clip (audio nodes, plus video nodes whose file has sound) with placement, trim, gain and linear fades. The exporter mixes from this list with FFmpeg (AAC in MP4, Opus in WebM, 48 kHz stereo, summed without normalisation) and the editor plays from the same list with WebAudio, so both apply the same gain rules. Hidden or zero-volume clips are skipped; a composition with no audible clip exports without an audio track.

There is **no code node** in v1 (C5). HTML, JavaScript, React or Remotion code cannot be stored in a project. When importers arrive, unsupported code will be kept as an opaque, flattened asset with a loss report, never executed by the editor.

## Animation

`animations: [{ property: opacity|x|y|rotation|scale, keys: [{at, value, easing}] }]`. `at` is in ticks **relative to the node start**, so moving a clip moves its animation. Easing applies from a key to the next: linear, ease-in, ease-out, ease-in-out (cubic) or hold. Values hold before the first and after the last key. Scale scales around the box centre and scales type size with it.

## Time (C6)

All times are integers in ticks: 705,600,000 per second. This divides every common frame duration exactly, including 24000/1001, 30000/1001 and 60000/1001, and the 44.1 and 48 kHz sample rates. Rules:

- Frame rates must give an integer tick count per frame, or validation fails (no rounding).
- Video durations must be whole frames.
- Frame `n` is rendered at exactly `n × ticksPerFrame`.
- The UI shows seconds and timecode but snaps edits to frames.
- Determinism is checked on decoded frame hashes (`ffmpeg -f framemd5`), not MP4 bytes.

Media times (`duration`, `source_start`, fades) are ticks too. Imported video is resampled to the composition frame rate when decoded, so variable frame rate files play, but their original frame timing is not kept.

## Editability (C2)

Editability is computed (`computeEditability`), never stored, and reported on separate axes:

| Node | container | inner_content | Example property levels |
|---|---|---|---|
| authored text | native | native | text, font, size, colour all native |
| text recognised by OCR (`provenance.source = ai_reconstructed`) | ai_reconstructed | ai_reconstructed | text native; font, size, colour ai_reconstructed |
| raster image | native | **flattened** | asset_id, fit native; pixels flattened |
| AI-extracted layer | ai_reconstructed | ai_reconstructed | pixels ai_reconstructed |
| video clip | native | **flattened** | timing, trim, transform, volume native; footage flattened |
| audio clip | native | **flattened** | timing, trim, volume, fades native; the recorded sound flattened |

A video clip is `container: native` (trim, move, resize) and `inner_content: flattened`: burned-in title text in the footage cannot be selected. The UI shows both badges on every layer, so a single badge never implies that baked-in content is editable.

## Patches

`{ base_revision, ops[1..500], actor?, message? }`. Operations:

`set_variable`, `remove_variable`, `set_token`, `remove_token`, `add_asset`, `remove_asset`, `add_node`, `remove_node`, `reorder_node`, `update_node {set?, unset?}`, `set_animations`, `update_composition {set: {name?, stage?, duration?}}`.

Guarantees:

1. A stale `base_revision` returns `reason: "conflict"` and changes nothing.
2. Every op applies to a copy; if any op fails or the result is invalid, nothing changes (`op_failed`, `invalid_result`, `invalid_patch`), with machine-readable issue codes and JSON paths.
3. Success returns `revision`, `inverse` (a patch that restores the previous content exactly) and `diff {nodes {added, removed, changed}, variables, tokens, assets, compositions, affected_compositions}`.
4. Properties that do not apply to the node type are rejected (`property_not_applicable`), for example a `transform` or `set_animations` on an audio node.

## Validation rules beyond the schema

Unique composition ids; project-unique node ids; references to tokens, variables and assets exist and have the right type; font assets have a family; image assets have dimensions; still compositions have no timing or animation; timing within the composition; keyframes strictly increasing and within the node; opacity keys 0..1; scale keys > 0; supported frame rate; frame-aligned duration; one `component_id` per node type. Media: video assets need width, height and duration and audio assets a duration (`video_size_missing`, `media_duration_missing`); video and audio nodes only in video compositions (`media_in_image`); the asset kind matches the node type (`asset_kind_mismatch`); `source_start` is inside the file (`source_out_of_range`); audio fade in plus fade out fit the clip (`fades_too_long`).
