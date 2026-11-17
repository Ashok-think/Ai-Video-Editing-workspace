/**
 * How to direct a video in LayerStage: craft notes the MCP server sends every
 * agent with its instructions, so a small model makes the same kind of video a
 * strong one does. Written for LayerStage's tools (video_build, motion_set,
 * preview_sheet); the motion and pacing rules follow common motion-design
 * practice (build / breathe / resolve, ease-out entrances, varied rhythm).
 */
export const DIRECTOR_PLAYBOOK = `## Directing a video (read before making or animating one)

Work like a motion designer, not a slide maker. Plan first, then build with one video_build call, then check with preview_sheet and fix.

Plan (think it through before calling tools; you do not need to show the whole plan):
1. One idea per scene. 4 to 8 scenes for a 10 to 20 s video. Scene lengths vary: a hook of 1.5 to 2.5 s, quick beats of 1 to 1.5 s, a held moment of 2.5 to 3.5 s, an ending of 2 to 3 s.
2. Give every scene a concept and a verb: what slams in, slides, types on, drifts, counts up. If you cannot name the verb, the scene is not designed yet.
3. Copy is short. Titles of 2 to 5 words, at most 8 words on screen at once. Big numbers and single strong words read best.

Compose every scene with at least three layers:
- Background: a colour, or footage/picture (media with push-in, pull-out or drift; dim 30 to 50 when text sits on it).
- Content: the title, stat or quote, large (titles 60 to 85% of the frame width).
- Accents: a kicker line above the title, an accent bar or hairline rule, a corner label, a panel behind text.
Anchor content to edges or thirds, not always dead centre. Alternate left-aligned and centred scenes. Keep text inside 6 to 94% of the frame.

Motion rules:
- Do not start a scene's first move at 0; the builder staggers from 0.15 s. Most important layer first, total stagger under 0.6 s.
- Vary entrances between scenes: rise, slide-right, zoom-out, pop, drop, typewriter. Never the same entrance on every title.
- Entrances are slower than exits (0.4 to 0.7 s in, 0.2 to 0.3 s out). Fast (0.2 to 0.3 s) means energy, slow (0.8 to 1.5 s) means cinematic.
- One ambient move per scene at most (push-in on footage, breathe or float on a hero element, pulse on a call-to-action). Stillness after motion is strong.
- Transitions carry meaning: cut for rapid beats, fade for "this continues", whip or zoom for energy, flash on a drop or reveal, dip to black for a change of chapter. Use flash at most twice.

Sound: a music bed if the project has one; a sound effect only where the picture makes an event (an impact on the big reveal, a pop on the call-to-action), placed with scene sfx cues; never one on every transition (auto_sfx is off unless asked). Keep music at 0.6 to 0.8 under no voice, 0.3 to 0.5 under a voice-over.

Cinematic: dark backgrounds or graded footage, look "cinematic", "moody" or "dramatic", letterbox: true, slower entrances (0.8 to 1.2 s), push-in on every shot, elegant or condensed fonts (Playfair Display ExtraBold, DM Serif Display, Cinzel Bold, Bebas Neue, Oswald Bold), wide letter spacing on kickers, fewer words. For music-cut footage use cinematic_edit, then add titles.

Social / energetic: bold fonts (Montserrat ExtraBold, Poppins Black, Bebas Neue, Oswald Bold), bright brand colours, pop/bounce/zoom entrances, whip and zoom transitions, captions style "bold" or "highlight", 9:16.

"Animate all layers" on an existing video: do not give everything the same preset. Decide per layer: backdrops fade, titles rise or zoom-out, small text slides or fades, accents slide-right, buttons pop with a pulse loop, pictures zoom-out with a push-in loop. Use motion_set with in, out and loop per group of layers, and stagger by changing timing where it helps. On a still poster, composition_animate first, then refine with motion_set.

Check: call preview_sheet. Read its problems list and fix every one (text that does not fit, layers off the frame, empty moments). If you can see images, also judge hierarchy, contrast and spacing, and fix what looks weak. Then export only if the person asked.`;
