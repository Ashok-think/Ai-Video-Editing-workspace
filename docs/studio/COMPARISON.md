# Demo A and a HyperFrames clip, measured side by side

Date: 2026-11-25. **Demo A** is LayerStage's export `pro-7-ai-tools-r32.mp4` (project `C:\LayerStage\Studio-Proof\demo-a-v8`, revision 32). **HyperFrames** is the person's own render `Vertical Social Clips Trio 2026-11-19 21.15.mp4`: three 15 s clips in one 45 s file, used for analysis only and not copied into any project or this repository. Every line below is a measurement or something seen on the frames. There is no overall ranking.

## Method

- Picture: `measureReferenceProfile` (packages/engine/src/reference-profile.ts) on both files: FFmpeg decode at 12 fps, 128 px wide; cuts from histogram and pixel change; camera move per shot from block matching; flashes, black stretches, motion and cuts per quarter; colour per shot.
- Sound: FFmpeg 9.0.2 `ebur128=peak=true` (integrated loudness, loudness range, true peak). Onsets: spectral flux on a mono 22.05 kHz decode, a rough proxy for effect density (syllables and music hits count too), plus the share of onsets on the measured tempo's eighth-note grid.
- File: ffprobe. Rates are per minute, so the 25 s and 45 s files compare.
- Frames: `demo-a-vs-hyperframes.jpg` has 16 evenly spaced frames from each, at (i + 0.5) x length / 16. I also checked 30 fps strips around cuts and 100% crops. The audio was measured, not listened to.
- Run: `pnpm exec tsx scripts/studio-demo-a/compare.ts --a <demo-a.mp4> --b <clip.mp4> --out C:\LayerStage\Studio-Proof\compare --b-parts 3 --sheet demo-a-vs-hyperframes.jpg`. Numbers and method strings: `C:\LayerStage\Studio-Proof\compare\comparison.json`.

## Numbers

| Measure | Demo A (r32) | HyperFrames trio |
|---|---|---|
| Resolution, fps, length | 1080x1920, 30, 25 s | 1080x1920, 30, 45 s |
| Bitrate total / video / audio; file size | 25.5 / 25.3 / 0.19 Mb/s; 79.7 MB | 1.40 / 1.19 / 0.20 Mb/s; 7.8 MB |
| Shots; cuts per minute | 7; 14.4 | 16; 20.0 (4 / 5 / 4 cuts inside the three clips) |
| Median shot (p25-p75) | 2.58 s (2.25-4.42) | 3.50 s (2.67-3.67) |
| Shot spread: min-max; coefficient of variation | 2.0-7.1 s; 0.47 | 0.25-4.0 s; 0.42 |
| Camera-move mix (share of time) | static 100% | static 92%, subject motion 8% |
| Flashes; black stretches | 0; 0 | 0; 0 |
| Motion by quarter (0-1) | 0.39 / 0.39 / 0.44 / 0.46 | 0.55 / 0.60 / 0.48 / 0.61 |
| Cuts per minute by quarter | 0 / 19 / 19 / 19 | 16 / 21 / 21 / 21 |
| First cut | 7.08 s | 3.83 s |
| Brightness median (range over shots); saturation median | 0.11 (0.11); 0.46 | 0.83 (0.77); 0.24 |
| Integrated loudness; LRA; true peak | -16.4 LUFS; 4.3 LU; -3.4 dBTP | -15.4 LUFS; 6.9 LU; -1.1 dBTP |
| Onsets per minute (strong) | 350 (163) | 260 (216) |
| Onsets on an eighth-note grid (chance) | 25% at the measured 108 BPM (22%) | 55% at 110 BPM (22%) |

Reading the table:

- The profile finds 6 of Demo A's 8 scene cuts. At 4.50 s and 9.63 s the picture cuts to a frame with only the header on a dark ground, and the next scene fades in over about 3 frames, so the change stays under the cut threshold. Demo A's edit list has 8 cuts (19.2 per minute) and its first cut at 4.50 s. The build's subshot plan has 28 subshots, which are moves inside scenes, not cuts.
- Both videos read as "static" because the camera move is the per-shot median of block matching. Short moves inside a shot do not change it, for example HyperFrames zooming into the dish at about 9.0-9.3 s or Demo A's crop box.
- Demo A's music bed is 120 BPM by construction. The measurer reads 108 BPM from the mix, where the voice dominates. With the same method on a 120 BPM grid, 37% of Demo A's onsets land on it (chance 24%).

## What each video does better, from the frames

- **Typography.** HyperFrames sets heavier, tighter headlines, stacked in three all-caps lines ("ONE DIRTY DISH", "MOLD BEATS BACTERIA"). It has three clear levels: the headline, a sentence ending in a yellow phrase ("the mold."), and tracked small caps ("MOLD. RING."), plus a tilted yellow label ("No penicillin."). Demo A keeps a steadier system across its 9 scenes: outline numerals 01-07 with tracked titles, two families (Space Grotesk and DM Sans), and lime on the key word. It often shows the same words two or three times at once, though. At 13.3 s the screen has "AI VOICE", "Any language." and the caption "In any language".
- **Motion.** HyperFrames overlaps the outgoing and incoming elements in every change I checked: a pill grows into a card (7.3-8.0 s), words reveal one by one, a card pushes out with motion blur (8.7 s), a chat line types (9.3-9.7 s), and the dish desaturates (10.0 s). Its motion per quarter is 0.48-0.61. Demo A animates inside its scenes (waveform, typing "mars rover", picking from a grid, timeline snaps), with motion 0.39-0.46. Each Demo A scene starts from an empty frame: 1-2 header-only frames after the cut, then a 3-frame fade-in. At 0.2 s into scenes 4 and 6 (11.72 s, 16.41 s), only one or two small elements are on screen. The end card has 3 near-empty frames at 22.03-22.10 s. None of the 46 HyperFrames frames I sampled is near-empty.
- **Layout variety.** Demo A gives every scene a different central device: block grid, giant numeral, phone mock, transcript, cut-out, waveform with chips, crop box, image search, timeline and end card. All of them sit in one frame: dark ground, top bar, number and title, centred caption. HyperFrames uses about 7 layouts per 15 s clip, for example a headline on grid paper with tags, a photo card on dark, a chat box over an illustration and a follow ring. It repeats the same sequence in all three clips with a palette swap (compare 1.41 / 15.47 / 32.34 s and 9.84 / 23.91 / 40.78 s).
- **Colour.** HyperFrames alternates light paper (shot brightness 0.82-0.87) with dark grounds (0.11-0.29), and changes palette per clip: cream and black, beige and dark red, mint and dark green, all with yellow and red accents. Demo A holds one dark palette: every shot is between 0.08 and 0.19 brightness, navy with purple and teal glows and a lime #C6FF3D accent. Its saturation is higher (0.46 against 0.24).
- **Captions.** Demo A has 18 native, word-timed caption layers that the review tools can edit (see the revision below). visual_review flags all 18 as on screen too briefly (0.23-1.0 s), and 5 of its 6 captioned phrases break inside the phrase. HyperFrames shows no caption strip in any sampled frame. Its copy is the headline itself, revealed word by word or typed.
- **Sound (measured).** HyperFrames is 1.0 LU louder (-15.4 LUFS), has a wider loudness range (6.9 against 4.3 LU) and more strong onsets (216 against 163 per minute). 55% of all its onsets sit on a steady 110 BPM eighth-note grid, so a music pulse makes most of them. Demo A carries narration plus 16 placed effects (build report), with most onsets off the grid, and has 2.3 dB more true-peak headroom (-3.4 against -1.1 dBTP).
- **File.** HyperFrames delivers the same 1080x1920 at 30 fps at 1/18 of the bitrate. A 100% crop at 21.09 s shows a slightly soft photo and no blocking. Demo A keeps its background grain at 25.5 Mb/s.

## Circle revision on Demo A (revision 32 to 33)

- **Comment.** `c-mwvvv1ta-c7f387`, added with review_comment_add at 10.300 s (frame 309). The mark is a circle around "Remove any" (x 257, y 1377, 565x137). The note reads: "This caption cuts the phrase in half: "Remove any" here, then "Background" pops in alone for half a second. Show "Remove any background" as one caption ... one line." The circle resolved to `pro-7-ai-tools-cap-4` (coverage 0.48, fill 0.99). The comment also targets `cap-5` ("Background", 10.567-11.033 s), passed in `targets` because the fix needs both halves.
- **Request.** review_comments returned the scope (cap-4 and cap-5; update_node, set_animations, add_asset, private set_variable) and example_ops with cap-4's text, colour and size. review_frame showed the marked frame.
- **Patch.** One review_apply on base revision 32. cap-4 gets the text "Remove any background", a matching name, and timing 9.967-11.033 s (32 frames instead of 18). cap-5 gets `hidden: true`. The joined line measures 857 px in the 907 px box, so it stays on one line at 72 px.
- **Checks.** The tool's diff changed only cap-4 and cap-5, with no tokens, variables, assets or composition settings. Its preservation check found 150 of 150 sampled frames identical with both layers hidden, identical audio and identical other layers. The script then checked independently: 750 of 750 frames identical, everything else in project.json identical, and the inverse patch restores revision 32's layers.
- **Result.** Before: "Remove any" 10.00-10.57 s, one blank frame, then "Background" 10.60-11.03 s. After: "Remove any background" 10.00-11.03 s. Image: `C:\LayerStage\Studio-Proof\demo-a-v8\revision-before-after.jpg`. Export: `exports\pro-7-ai-tools-r33.mp4`; r32 is kept as "before". Script: `scripts/studio-demo-a/revise.ts`, with proof files in `demo-a-v8\revision\`.
- **Left as is.** "Edit video by | Editing the text", "Auto reframe for | Vertical", "B-roll that finds | Itself" and "Cuts that land | On the beat" are still split. The joined caption is on screen for 1.07 s, still under visual_review's 1.4 s for three words.

## Gaps LayerStage should close next

1. **Captions that keep phrases whole.** In build.ts, `groupCaptions` (at most 3 words, 18 characters) split 5 of 6 phrases. Every chunk is capitalised, so "Background", "Vertical" and "Itself" read as new sentences. Break at phrase ends, size chunks by the measured box width (the joined phrase is 857 of 907 px), and hold each caption until the next one starts or its reading time has passed.
2. **No empty frames at scene changes.** Start each scene with its main element already on screen, or carry an element across the cut as HyperFrames does. Add a sparse-frame check: visual_review's blank check (mean luma under 0.03 and std under 0.02 for 3 or more samples at 6 per second) misses 1-3-frame gaps that still show the header and glow.
3. **Range of colour and type.** Let the scene kit switch grounds and palettes between scenes: Demo A's shot brightness spans 0.11, HyperFrames' spans 0.77. Offer heavier, stacked headline styles, and drop captions that repeat the on-screen title.
4. **Measurers.** The profile's cut detector missed 2 of Demo A's 8 cuts (a cut into a dark frame, then a fade). The tempo reads 108 BPM under the voice for a 120 BPM bed. Per-shot medians label both videos static. visual_review checks only native text layers, so text inside HTML scene renders goes unchecked, including small chips and "Any language." 15 px from the left edge at 13.3 s.
5. **Delivery size.** Demo A is 25.5 Mb/s, or 79.7 MB for 25 s of motion graphics. Add a capped-bitrate delivery export next to the master.
