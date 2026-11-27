/**
 * Demo C: what was judged by eye from the reference's frames (contact sheet, 4 and 10 fps frame sheets and 14 full
 * frames at 480 px, made by scripts/studio-demo-c/measure.ts and FFmpeg). Kept apart from the measured profile;
 * every observation names the frame times it was judged from. Saved into the project with reference_interpret.
 */
import { Interpretation } from "@layerstage/core";

export const INTERPRETATION: Interpretation = Interpretation.parse({
  by: "Kiro (Demo C build agent), judged from extracted frames",
  at: "2026-11-25",
  summary:
    "A 20 s, silent, type-driven editorial reel on a 4:3 frame. Off-white paper and near-black ink alternate on almost every cut; small lowercase geometric sans carries one sentence at a time, typed on word by word. Giant cropped type with dashed baseline guides opens it. Pixel-art objects orbit in a ring, then appear one per word card with a block cursor. Heat-map coloured silhouettes are the only photographs. It closes on a letter-spaced word built over four very short shots, whose letters then drift apart on paper for 3 s.",
  observations: [
    { aspect: "typography", finding: "One geometric sans, bold, lowercase. Sentences are very small (about 2% of frame height) and set in one line with tight spacing; the opening words are huge (x-height about 25% of frame height) and run off the left edge.", frames: [0.15, 0.45, 1.45, 2.5, 4.6], confidence: 0.8, adapt: "Poppins Bold (OFL), lowercase; sentences at 46 px on 1080x1920 (2.4% of height), opening words at about 400 px, cropped by the frame." },
    { aspect: "typography", finding: "Dashed horizontal guide lines at the baseline and x-height sit behind the giant opening words like a type specimen; one frame uses a tall condensed cut on a saturated warm field, one a pixel font.", frames: [0.0, 0.05, 0.15, 0.45, 0.5], confidence: 0.75, adapt: "Our own dashed guides measured from the font in the page; one condensed frame (Barlow Condensed) on the red accent and one Press Start 2P frame." },
    { aspect: "hierarchy", finding: "Three sizes only: giant opener, tiny sentence, and a medium single word with a full stop and a white bar cursor. One idea is on screen at a time; nothing competes with the line being read.", frames: [0.45, 2.5, 8.7, 11.5, 14.6], confidence: 0.75, adapt: "Same three sizes; never two lines of different messages at once." },
    { aspect: "composition", finding: "Text sits on the horizontal centre line, usually left of centre; the image subject takes the other side (head right, object left of the word) or stands in the middle and splits the phrase. Most of the frame stays empty.", frames: [2.5, 4.6, 8.7, 11.5, 14.6, 17.1], confidence: 0.75, adapt: "On the vertical frame: text on one line at mid height, subject beside it or between the two halves of the phrase." },
    { aspect: "other", finding: "Phrase continuity: the answer is typed on word by word and continues across a cut and a change of background and image.", frames: [4.6, 5.25, 5.5, 5.75, 6.0], confidence: 0.8, adapt: "Our answer line types on over a dark shot and finishes on the next, grey shot." },
    { aspect: "colour", finding: "Near-monochrome: off-white paper and near-black ink fill most of the frame; accents are red-orange and amber, plus single saturated warm frames and one cyan-to-blue sparkle.", frames: [0.05, 2.5, 4.6, 8.7, 16.6, 18.5], confidence: 0.85, adapt: "Paper and ink backgrounds; every NASA photo is heat-mapped (ink, red, amber, cream) so it stays inside the measured palette; one cyan sparkle." },
    { aspect: "treatment", finding: "People appear only as cut-out silhouettes coloured like a heat map (black, red, orange, yellow) or as a flat posterised shape on grey; never as natural photographs.", frames: [4.6, 6.0, 14.6], confidence: 0.8, adapt: "The Mars globe and rovers as heat-mapped cut-outs on ink, one posterised rover on grey." },
    { aspect: "collage", finding: "Pixel-art objects with dark outlines form a rotating ring on paper, return in close-ups that slide past, and finally scatter with black ink splats.", frames: [7.0, 7.5, 9.5, 12.0, 12.75, 13.25], confidence: 0.8, adapt: "A ring of our own pixel objects: NASA photos reduced to a few dozen blocks with an ink outline, plus two icons drawn in code." },
    { aspect: "subject", finding: "Each word card pairs one concept with one object on black (camera, book, record) and a red sparkle or notes; the word types on with a block cursor.", frames: [8.7, 10.0, 11.5], confidence: 0.7, adapt: "wheels with a tyre-track image, patience with a rover icon, light with a sunset disc." },
    { aspect: "transition", finding: "Hard cuts dominate. Around them: one bright flash frame, a black bar wiping across the giant type, colour blooms and ink or brush smears covering a cut, red speed lines on a horizontal slide.", frames: [0.3, 2.0, 3.75, 6.25, 9.75, 13.75, 17.25], confidence: 0.7, adapt: "Hard cuts at the planned times, one flash, a bar wipe, a red bloom, brush strokes and speed lines drawn as our own shapes." },
    { aspect: "pacing", finding: "Bursts of 0.25 to 0.42 s shots at the start and just before the end; 1.7 to 3.1 s holds on readable lines; the last shot is the longest.", frames: [0.2, 0.6, 16.0, 16.4, 16.7, 18.5], confidence: 0.85, adapt: "Shot lengths from rhythmFor: the measured lengths in order, scaled to 20 s." },
    { aspect: "camera", finding: "No camera shake. Measured movement is mostly scale: slow pull-outs on held lines and quick push-ins on the word cards; the giant type slides sideways.", frames: [0.4, 2.5, 8.7, 11.5, 18.5], confidence: 0.6, adapt: "A virtual camera on each shot's layer with the measured direction and a similar rate (clamped)." },
    { aspect: "texture", finding: "Soft optics: a radial vignette on the paper, light blur on moving parts, pen scribbles, grey brush marks and black ink blots; no visible grain at this size.", frames: [0.85, 2.5, 6.0, 12.75, 20.25], confidence: 0.6, adapt: "Paper with a vignette, SVG pen strokes and ink blots drawn in code, no grain." },
    { aspect: "hook", finding: "Opens mid-word on saturated colour with giant type, three cuts in the first 3 s, then slows to a small typed question with a circled word.", frames: [0.0, 0.15, 0.45, 1.45], confidence: 0.8, adapt: "Our own question, opened by its first words in giant type." },
    { aspect: "ending", finding: "Ends on paper: the letters of the final word drift apart and rotate slowly for about 3 s, then a small ink mark.", frames: [17.5, 18.5, 20.0, 20.25], confidence: 0.75, adapt: "M A R S drifts apart on paper; a small pen mark at the end." },
    { aspect: "audio", finding: "The file has no audio track, so sound cannot be judged. The reel reads completely from its type and does not need a voice.", frames: [0.0, 10.0, 20.0], confidence: 0.9, adapt: "No narration: an original music bed and a few effects on cuts; every word is on screen." },
    { aspect: "depth", finding: "Flat layers; small objects float with slight rotation; the sparkle sits behind the text line.", frames: [2.5, 8.7, 11.5], confidence: 0.55 },
  ],
  devices: [
    { name: "type specimen guides", how: "Dashed baseline and x-height lines across the frame behind giant lowercase words cropped by the edge.", frames: [0.05, 0.15, 0.45], confidence: 0.75 },
    { name: "hand-circled word", how: "A pen ellipse draws around one word of the small sentence as it appears.", frames: [1.45], confidence: 0.7 },
    { name: "phrase across cuts", how: "Words are added one at a time while shots and backgrounds change underneath.", frames: [4.6, 5.5, 6.0], confidence: 0.8 },
    { name: "word card with block cursor", how: "One object left, one word with a full stop right, a white bar cursor that blinks after it.", frames: [8.7, 10.0, 11.5], confidence: 0.8 },
    { name: "object ring", how: "Outlined pixel objects in a rotating ring, close-ups sliding past, then a scatter with ink splats.", frames: [7.0, 9.5, 12.0, 13.0], confidence: 0.75 },
    { name: "phrase split by the subject", how: "Half the phrase left of the subject, half right.", frames: [14.6], confidence: 0.75 },
    { name: "letter-spaced word with objects", how: "A word spread across the frame width, built letter by letter over shots of 0.25 to 0.4 s with alternating backgrounds; an object takes the gap between letters.", frames: [16.0, 16.4, 16.7, 17.1], confidence: 0.8 },
    { name: "drifting letters", how: "The letters of the final word separate and rotate slowly on paper.", frames: [18.5, 20.0], confidence: 0.7 },
  ],
  do_not_copy: [
    "Any frame, drawing or pixel-art object of the reference",
    "Its people and their silhouettes",
    "Its wording: the question, the answer, the three words and the final word",
    "Its handwriting, ink marks and sparkle artwork",
    "The account, logo or any sound",
  ],
});
