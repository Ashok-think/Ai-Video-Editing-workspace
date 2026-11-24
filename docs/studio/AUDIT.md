# AI Creative Studio audit (Milestone 1)

Date: 2026-11-24. Evidence: contact sheets of three exported productions (one frame per second), their export reports, and the earlier `visual_review` runs on the Mars reel. Sheets are in `C:\LayerStage\research\audit\` (outside the repo).

| Production | Length | Audio clips | What the frames show |
|---|---|---|---|
| What Mars Keeps (4.3) | 20 s, 1080x1920 | 3 | Same photo card with an inset repeated for 4-5 s at a time; a near-empty "A record of the sky" frame for about 3 s; small static labels |
| Mars Leaves a Record (4.4) | 20 s | 2 | "On the ground" holds one mosaic for 5 s; the sunset frame holds for 8 s with only a label change |
| EditVaultz Launch Reel (4.4) | 25 s | 12 | Best of the three: UI mocks, arrows, a light sweep. Still repeats "headline on top, card below"; one fully black frame around 17.5 s |

## Top root causes

1. **Captions are not tied to speech.** `add_captions` (packages/edits/src/creator.ts) times captions from words only when the agent passes them; otherwise it spreads them in proportion to text length. Nothing in the engine reads the narration audio, so headlines sit on screen as labels instead of following the voice. There is no speech timeline, no word-level validation against audio, and no link from spoken words to on-screen events.
2. **One visual clock.** Scenes are one Canvas 2D template each (`scripts/mars-reel/kit.js`): a photo card, a slow push, a label. A scene lasts as long as its narration sentence, so a 5-8 s sentence becomes a 5-8 s static hold. Measured against the reference: 36 vs 66 cuts per minute, median shot 1.17 s vs 0.58 s, energy by quarter 36/60/48/0 vs 47/80/89/47. There are no subshots or cut-ins inside a sentence and no motion vocabulary beyond push, slide and fade.
3. **Sound is placed by scene, not by event.** Mars reels carry narration + music (+1 SFX). EditVaultz has 12 clips but they start at scene boundaries, not at the frame where a word lands or a card hits. No beat clock is shared with the visuals, and no check confirms that an impact peak lines up with its visual event.

## Consequence for this sprint

Milestone 2 builds the speech timeline from audio, Milestone 3 adds a motion component kit and a subshot planner driven by speech, visual and music clocks, and Milestone 4 anchors each sound to an event time with a measured offset.
