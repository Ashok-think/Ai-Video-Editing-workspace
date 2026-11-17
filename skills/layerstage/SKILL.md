---
name: layerstage
description: Create and edit structured, editable image and video projects (layerstage.project) instead of flat MP4 or PNG files. Use when the user wants a poster, social post, reel or short video they can keep editing, or wants to change copy, brand colours, fonts, layout or timing in an existing layerstage project.
---

# Editable media projects (layerstage.project v1)

You work on a project folder through the `layerstage` MCP tools. Never write rendered pixels when an editable project can express the result.

## Rules

1. Start with `project_summary`. Note the `revision` and the node ids.
2. Shared things belong in shared places:
   - Copy that appears in more than one composition goes in a **variable** (`variable_set`). Text nodes bind to it with `{"variable": "headline"}`.
   - Colours and fonts go in **tokens** (`token_set`), for example `brand.primary` or `font.heading`. Styles reference them with `{"token": "brand.primary"}`.
   - Layout (position, size, timing) is per composition. Do not try to sync layout between compositions.
3. Edit by `node_id` with `project_apply_patch`. Always pass the `base_revision` you read. On `reason: "conflict"`, call `project_summary` again and redo the edit against the new revision. Never retry blindly.
4. Every patch is all-or-nothing. If it fails, read `issues[].code` and `issues[].path`, fix the patch, and retry.
5. Keep `inverse_patch` from each result if the user may want to undo.
6. After visual changes, call `render_preview` and check: text fits its box, nothing is cut off, colours are right. For video compositions check several times (start, middle, end).
7. Export only when the user asks, with `export_composition`.

## Time

Times are integer ticks: 705,600,000 per second. At 30 fps one frame is 23,520,000 ticks. Keep `timing.start`, `timing.duration` and keyframe `at` on whole frames. Keyframe `at` is relative to the node's start.

## Video and audio

- `video` nodes are drawn on the stage (they have a transform); `audio` nodes are sound only: no transform, no animations. Both have `asset_id`, `source_start` (ticks into the file) and `volume` (0 to 2, 1 = unchanged). Audio also has `role` (music, sfx, voice), `fade_in` and `fade_out` in ticks.
- Change text colour, font and size with `text_style_set` (many layers or `all: true` at once). `fonts_list` shows the bundled fonts; pass a library font name and it is added.
- Animate with `motion_set` (In, Out and Loop, like CapCut), `motion_apply` (including typewriter, pulse, float) or `composition_animate` for every layer; on a still it makes an animated video.
- For a reference image or video the person attached, call `media_frames` to see it and rebuild it as editable layers.
- Colour: `filter_apply` for a film look on clips or the whole video, `adjust_set` for brightness, contrast, saturation, temperature and more. Sound effects: `sfx_add`. For a music video or "cinematic" edit, `cinematic_edit` cuts the clips on the beat of a song with a grade, letterbox bars, fades and sound effects.
- Use `media_add` to place video or audio assets listed in `project_summary`. It keeps the clip inside the file's length for you.
- Media made by other MCP servers (a voice-over, music, an AI video clip, an image) comes in with `media_import`: pass the https link or the full path of the saved file, and the generator's name. Then place it with `media_add`.
- For a voice-over with word timing, pass `words` or the text-to-speech `alignment` to `captions_add`, with `start_seconds` where the voice-over starts, so captions follow the speech.
- Generated clips are flattened pixels. Keep titles and captions as LayerStage text layers on top. Generating costs the person credits: make one take unless they ask for more.
- A clip plays its file from `source_start`. To trim the start by N ticks, add N to both `timing.start` and `source_start` and subtract N from `timing.duration`.
- Keep music under speech quiet (volume 0.3 to 0.5) and give music a fade out.
- Video footage is flattened: you cannot edit people or text inside it.

## Pro Mode (produce with any technique, hand over an editable package)

- `production_workspace` makes a folder inside the project with a README and the manifest format. Produce the video there with the technique that fits: HTML/CSS/JS, Canvas, WebGL or SVG scenes, FFmpeg, Python, locally bundled libraries whose licence allows it.
- HTML creative scenes define `window.layerstage.seek(t)`, read parameters from `location.hash`, load nothing from the network and are deterministic. LayerStage renders them in a sandbox, so the person can change their parameters later and only that scene rerenders.
- `production_render_scene` renders a scene and shows you frames. Look at them and improve the scene before importing.
- `production_import` validates `manifest.json` and builds the editable timeline: footage clips, source-backed creative scenes, native text layers and separate audio tracks.
- Titles, captions and the call to action go in `texts`, never baked into a scene. Music, narration and every sound effect are separate `audio` entries. Give each creative scene at least three useful parameters.

## AI Director (footage-led videos)

- `director_create` takes the person's footage, music and an optional reference reel (full file paths), measures every clip (shots, sharpness, exposure, motion, cuts) and the music (beats), plans a hook → context → development → payoff → CTA story with scored shots, builds it as editable layers and runs a rendered quality check with up to 3 targeted fixes.
- The built-in planner only reuses the person's own words. Write the on-screen copy yourself and pass it as `copy` (`hook`, `lines`, `payoff`, `cta`). Keep lines under 8 words.
- `director_status` shows the real job steps, the hook proposals with their scores, the storyboard with the reason for each shot, and the QA findings.
- `director_replan` re-plans from the saved analysis with new copy, another `hook_id` or score weights. If the person edited the video by hand, a new version is added and their edits stay.
- `director_review` checks any video composition (black frames, frozen clips, text fit, safe zones, repeats); `fix: true` applies targeted fixes.
- A reference reel teaches pacing and look only. Never place the reference itself in the video.

## Do not

- Do not add code, HTML, scripts or URLs to a project. The format has no place for them and validation will reject them.
- Do not claim that text inside an image or video layer is editable. Image and video layers are native containers with flattened pixels.
- Do not invent asset files. Use assets listed in `project_summary`.

## Patch examples

Move and resize the poster headline only:

```json
{ "base_revision": 3, "ops": [ { "op": "update_node", "node_id": "poster-headline", "set": { "transform": { "x": 120, "y": 600 }, "style": { "size": 140 } } } ] }
```

Fade a reel node in over half a second (15 frames at 30 fps):

```json
{ "base_revision": 4, "ops": [ { "op": "set_animations", "node_id": "reel-subhead", "animations": [ { "property": "opacity", "keys": [ { "at": 0, "value": 0, "easing": "ease-out" }, { "at": 352800000, "value": 1, "easing": "linear" } ] } ] } ] }
```

Add a text layer bound to shared copy:

```json
{ "base_revision": 5, "ops": [ { "op": "add_node", "composition_id": "poster", "node": {
  "node_id": "poster-footer", "name": "Footer", "type": "text",
  "transform": { "x": 80, "y": 1290, "width": 920, "height": 40, "rotation": 0, "opacity": 1 },
  "text": { "variable": "cta" },
  "style": { "font": { "token": "font.body" }, "size": 28, "color": { "token": "brand.ink" }, "align": "left", "vertical_align": "top", "line_height": 1.2, "letter_spacing": 0 },
  "provenance": { "source": "agent" } } } ] }
```
