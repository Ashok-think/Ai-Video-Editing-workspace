# Proof: a reference-informed 20 s reel, reviewed and revised by circling

Project (editable, open it in LayerStage): `Documents/LayerStage/Mars by Rover`. Proof files are in its `proof/` folder: `comparison.jpg`, `contact-v1.jpg`, `revision-before-after.png`, `visual-review.json`, `revision-report.json`, `agent-codex.json`, `v1.mp4` and `v2.mp4`.

## How it was made

1. **Reference.** `DeL0qoEvYmD.mp4` from the editorial-film-edit pack: a 56.7 s documentary-style explainer, silent, marked "reference only".
   - **Measured** with `measureReferenceProfile` (engine `reference-profile.ts`):
     - 63 shots, 65.6 cuts/min, median shot 0.58 s;
     - energy per quarter 47 / 80 / 89 / 47 cuts/min;
     - camera mix: static 26%, pull-out 28%, push-in 12%, subject motion 15%, pans and tilts 12%;
     - 6 one-frame flashes; opens on picture, ends on a push-in.
   - **Interpreted** by Codex `gpt-6-sol` from its frames: 19 observations and 7 devices, each with frame times and a confidence. Devices include an aerial index with connected cards, a white print gallery, and words placed within the scene.
   - Both halves are saved in `creative/references/DeL0qoEvYmD/profile.json`, kept separate. No frame or sound of the reference is in the video.
2. **New subject.** NASA's Mars rovers, not the reference's topic.
   - 13 NASA images from images.nasa.gov, each with its credit and page recorded (`scripts/mars-reel/nasa-provenance.json`, `CREDITS.json` in every scene folder, manifest sources).
   - Narration (ElevenLabs `eleven_v3`, voice "Ryan - American Documentary Narrator") and music (`eleven_music_v2_5`), generated through the person's ElevenLabs MCP connection by Codex. They cost 211 + 330 credits of 8,085, and the narration was loudness-normalised.
   - Two bundled CC0 sound effects, each with a stated cue.
3. **Production.** It ran through LayerStage's own MCP tools (`production_workspace`, `production_import`, `project_apply_patch`, `audio_review`, `export_composition`).
   - There are 11 source-backed HTML/Canvas scenes (`scripts/mars-reel/scenes.ts`, `kit.js`), each rendered by LayerStage's sandboxed renderer. Their parameters (colours, push, captions) stay editable.
   - All 18 words on screen are native text layers timed to narration onsets measured with FFmpeg.
4. **Review.** `visual_review` (engine `visual-review.ts`) found 0 errors, 9 warnings, 0 repeated compositions and 1 editorial note. The warnings were:
   - 5 lines a little short to read;
   - 2 long names near the side edge;
   - the credit line at 22 px is small;
   - the end card has many words.
5. **Revision.** The person circles "Curiosity" at 8.23 s and asks for "Curiosity · 2012", in the accent colour, at about 140 px.
   - Codex `gpt-6-sol`, with only the review tools, called `review_comments`, then `review_frame`, then `review_apply` once.
   - Independent checks: only that layer changed, 600 of 600 frames were identical with it hidden, the sound was identical, and undo restores v1. v2 was then exported.

## Against the reference and our earlier videos (`proof/comparison.jpg`)

The rows of the sheet, top to bottom: the reference, the earlier generic `storyboard_create` video, the Frameline circle proof, and this reel.

- **Earlier generic video.** One layout repeated: logo, number, line of text, orange bar on black. It has no pictures and no depth.
- **Frameline proof.** Varied layouts, but they are flat colour fields with shapes. It has no real subject matter.
- **This reel.** Every scene shows its subject, with a different composition in each:
  - a globe with an orbit and year markers;
  - an orbital map with a drawn route;
  - a map pin with a leader line to a print (the reference's map-and-card device, rebuilt);
  - prints on a desk and on paper, and a cut-out with a stamp;
  - full-bleed self-portraits;
  - a tracks shot with a planning HUD;
  - a sunset;
  - words placed around Earth's point of light (the reference's closing device, rebuilt).
- **Typography.** The type follows the reference's soft serif with glow. Sizes and placements are new.
- **Measured pacing gaps.**
  - The reel cuts slower than the reference: 36 vs 66 cuts/min, median shot 1.17 vs 0.58 s, first cut at 2.3 vs 1.0 s.
  - Energy per quarter is 36 / 60 / 48 / 0 against the reference's 47 / 80 / 89 / 47.

  This was a deliberate choice for a 20 s narrated piece, where every cut lands on a word. A closer match would need more inserts per sentence.
- **Not claimed.** Nothing here shows the reel matches or beats HyperFrames output. No side-by-side with a HyperFrames-made video on the same brief was done.

## Fixed along the way (in this commit)

- **Scene renderer's first frame.** It could be captured before images loaded. Scenes can now declare `window.layerstage.ready` (README updated), and `kit.js` uses it.
- **Scene clip length.** Clips came out one frame short of their render, which showed one black frame at every cut. `production.ts` now only shortens a clip when the render is really shorter.
- **Stalled scripts.** Scripts that pipe the MCP server's stderr without reading it could stall long exports. The scripts now inherit stderr.
