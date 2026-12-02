/**
 * Studio styles learned from the person's training folder (C:/LayerStage/training): 9 reference videos and
 * 14 reference posters, each measured with LayerStage's reference measurer (cuts, shot lengths, camera,
 * colour) and looked at frame by frame. Each style is a recipe an agent follows to make original work in
 * that style: palette, type, devices, motion, rhythm and sound cues.
 *
 * The styles keep what was learned, never the media: the clips and pictures are other people's work, so
 * they stay in the training folder and are never placed in a video or poster. The training videos had no
 * sound track, so the sound cues are LayerStage's suggestions for each style.
 */
import type { PosterLayoutId } from "./poster-layouts.ts";

export type StyleKind = "video" | "poster";
export type StyleCategory = "motion-graphics" | "documentary" | "product-promo" | "poster-type" | "poster-ad" | "poster-art";

export interface StudioStyle {
  id: string;
  kind: StyleKind;
  category: StyleCategory;
  name: string;
  /** One line: what it looks like and what it is good for. */
  summary: string;
  /** Words in a request that pick this style (lower case). */
  use_when: string[];
  look: { palette: { name: string; hex: string }[]; background: string; type: string; fonts: string[] };
  /** Concrete techniques, each one a thing to build. */
  devices: string[];
  /** Video: how things move and how scenes change. */
  motion?: string[];
  /** Video: measured from the training clips. */
  rhythm?: { cuts_per_minute: number; median_shot_seconds: number; camera: string; hook: string };
  /** Video: suggested sound cues (the training clips had no sound). */
  sound?: string[];
  /** Poster: the Poster Studio layout to start from, and what to add to it. */
  layout?: { start_from: PosterLayoutId; add: string };
  /** The training files it was learned from (file names in the training folder). */
  learned_from: string[];
  /** Black and white or nearly: matched only when the person asks for that look. */
  monochrome?: boolean;
  do_not_copy: string[];
}

const NO_COPY = "Make original work in this style: never reuse the training clips or pictures, their brands, characters, logos, slogans or exact scenes.";

/**
 * The person's standing look for every style: clean, vibrant and real. It wins over muted, vintage, paper or grain
 * wording in a style or an older brief; only an explicit "black and white", "monochrome" or "vintage look" asks otherwise.
 */
/** How the camera moves in every video style: variety, purpose and depth, like a director, not one move repeated. */
export const CAMERA_RULE = "Camera: give every shot its own move and angle: push-in, pull-out, pan, tilt, a 3D tilt or orbit with real perspective, a zoom-through from one scene into the next, a whip-pan, a match cut on a shape. Build depth with 3 to 5 layers moving at different speeds (parallax). Change scale between shots (wide, medium, close-up detail). Ease every move (fast out, slow in) and land it on a word or a beat.";

export const LOOK_RULE = "Look: clean, vibrant and real. Full-strength saturated colour (LayerStage's check wants a median colourfulness of 45 or more), real photos for real people, places and objects (media_search: Wikimedia, NASA and SpaceX photos are openly licensed) or crisp, bright illustration, sharp edges and strong contrast. No blur or frosted glass over the picture, no paper or film grain, no faded, beige or muted base, no vignette that greys the frame. If the brief or a reference asks for a muted, vintage or paper look, keep its layout and motion ideas but render them clean and vibrant, unless the person explicitly asks for black and white, monochrome or a vintage look.";

export const STUDIO_STYLES: readonly StudioStyle[] = [
  {
    id: "retro-pixel-collage",
    kind: "video",
    category: "motion-graphics",
    name: "Retro pixel collage (2.5D)",
    summary: "Clean olive green with bold red and yellow accents, pixel-art characters, retro computers and paper-cutout hands: a playful promo or explainer told with props.",
    use_when: ["motion graphics", "motion graphic", "retro", "pixel", "8-bit", "8 bit", "gaming", "game", "community", "discord", "creator", "collage", "playful", "promo"],
    look: {
      palette: [{ name: "olive black", hex: "#23291a" }, { name: "olive", hex: "#3d4a22" }, { name: "signal red", hex: "#d0202a" }, { name: "yellow", hex: "#f2c12e" }, { name: "cream paper", hex: "#ece3cf" }],
      background: "Clean flat olive green with crisp shapes and strong red and yellow accents; a bright cream for the 'problem' scenes. No grain, no blur.",
      type: "Pixel or blocky display caps set as white words in red label boxes, under a short lowercase lead line ('stuck on an' + 'ANIMATION?').",
      fonts: ["russo-one", "teko-semibold", "bebas-neue", "rubik-extrabold"],
    },
    devices: [
      "Paper-cutout hands and props (keyboard, phone, laptop) slide in from the frame edges with a small overshoot.",
      "8-bit pixel characters for people; one hero character in red returns through the story.",
      "Retro CRT monitors and keyboards as the main props: the screen shows error windows, then a yellow 'SOLVED' screen.",
      "Props hang on strings and swing into frame (glass bell jars over tiny desk scenes).",
      "A spotlight cone on a dark stage for the big reveal (a trophy, two competitors).",
      "Chat or comment cards stack in one by one as social proof.",
      "Pixel dissolve: words break into scattered pixels and re-form as the next line.",
      "A loading bar ('and soon...') builds anticipation before the payoff.",
    ],
    motion: ["Slow push-ins on each tableau, props entering on the beat.", "Text pops in with a quick squash and settle.", "Hard cuts on the beat; pixel dissolves between ideas."],
    rhythm: { cuts_per_minute: 23, median_shot_seconds: 1.75, camera: "static 39%, subject motion 19%, pan right 15%", hook: "first cut within about 1 s; a prop moves in the first frame" },
    sound: ["8-bit blips on every pixel pop", "keyboard clatter under typing hands", "paper slides for cutouts", "a soft creak as props swing", "a deep thump when the spotlight turns on", "a short crowd cheer on the trophy"],
    learned_from: ["0a9b4589195f5d273c8481268fd3cda5_720w.mp4"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "cinematic-history",
    kind: "video",
    category: "documentary",
    name: "Dark cinematic history explainer",
    summary: "Moody photo-real stills with fire, fog and night light, bold titles, an evidence board and circle-window reveals: a story or biography told as facts with drama.",
    use_when: ["history", "historical", "documentary", "story", "biography", "journey", "origin", "facts", "explainer", "cinematic", "dark", "horror", "halloween", "mystery", "timeline"],
    look: {
      palette: [{ name: "blood red", hex: "#b3121b" }, { name: "ember orange", hex: "#e8641c" }, { name: "gold", hex: "#f3c623" }, { name: "charcoal", hex: "#121212" }, { name: "cold blue", hex: "#6fa8dc" }],
      background: "Sharp, saturated photo-real stills (fire, night light, blue sky) with strong contrast; a clean black board for facts. No haze or blur over the subject.",
      type: "A big display title (warm yellow) with a small italic subtitle; one key word swapped to red; facts as big red numerals over an outlined label ('2,000' / 'YEARS AGO'); short caption pills of 1 to 3 words at the lower third.",
      fonts: ["bebas-neue", "oswald-bold", "archivo-black", "kanit-extrabold"],
    },
    devices: [
      "Circle window: a round mask opens on a new place, and the picture inside changes (summer to winter) to show a cycle.",
      "Split circle: one circle cut by a glowing line, a warm world on one side and a cold one on the other, for 'before and after' or 'two sides'.",
      "Evidence board: photos pinned with red string slide across a black board, with typewriter labels.",
      "A hex-grid mask briefly over a crowd, to suggest disguise or a hidden layer.",
      "Swarm transition: a flock of small shapes fills the frame and clears to the next scene.",
      "2.5D parallax on cut-out layers of each still, with embers and fog in front.",
      "A quote as single italic serif words that drift apart across the frame.",
      "Outro: a white circle wipe to the end card.",
    ],
    motion: ["Slow push-ins and tilts on stills; never a frozen frame.", "Titles hit on a beat and settle; numbers count up.", "Circle and swarm transitions mark new chapters."],
    rhythm: { cuts_per_minute: 17, median_shot_seconds: 2.08, camera: "push-in 33%, tilt down 25%, pull-out 15%", hook: "two cuts in the first 3 s, a title on the first frame" },
    sound: ["a low drone bed with a deep boom on each title", "fire crackle and wind under the stills", "pin taps and paper slides on the evidence board", "wing flutter or a rushing gust for the swarm", "a heartbeat or a held silence before the payoff"],
    learned_from: ["957d83e8217557225d7ba867785fa1b1_720w.mp4"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "editorial-red-circle",
    kind: "video",
    category: "motion-graphics",
    name: "Editorial collage with kinetic type",
    summary: "Clean grey and black space, a big red circle behind black-and-white cutouts, tech marks and two-size kinetic type: a quote, lesson or story told word by word.",
    use_when: ["motion graphics", "motion graphic", "editorial", "collage", "kinetic typography", "kinetic type", "typography", "quote", "motivation", "lesson", "black and white", "swiss", "story", "biography"],
    look: {
      palette: [{ name: "paper grey", hex: "#d9d6d0" }, { name: "black", hex: "#0b0b0b" }, { name: "signal red", hex: "#d71920" }, { name: "white", hex: "#ffffff" }],
      background: "Clean light grey, alternating with pure black scenes; the red circle at full strength. Use only when the person asks for black and white or editorial.",
      type: "Two sizes: a small lead phrase over one big key word ('getting good' / 'at editing'), tight leading; giant grey words behind the subject, cropped by the frame; tiny meta labels in the corners.",
      fonts: ["poppins-bold", "montserrat-extrabold", "league-spartan-extrabold"],
    },
    devices: [
      "A big red circle behind a black-and-white cutout subject, echoed by a small red dot.",
      "Tech marks around the subject: barcodes, QR-like squares, dotted orbit circles, thin frame lines and small labels.",
      "Cutout photos with a soft cast shadow on paper; one visual metaphor per line (a weight on the back, a brain for 'skills').",
      "Words appear one by one with the voice; the big word lands on the stressed syllable.",
      "Black space scenes with a planet edge for the big idea, then back to paper.",
    ],
    motion: ["Slow pans across the collage; the camera drifts right.", "Words slide up into place; the giant background word scrolls slowly.", "Match cuts from one circle to the next circle."],
    rhythm: { cuts_per_minute: 28, median_shot_seconds: 1.58, camera: "pan right 49%, tilt down 19%, static 14%", hook: "a cut within 1 s, the first words on screen at once" },
    sound: ["soft paper rustles as cutouts land", "a click on each big word", "a sub-bass hit when the scene turns black", "a riser into the final line"],
    learned_from: ["7bb3dcac8ae07cab792e087c52b0e251_720w.mp4"],
    monochrome: true,
    do_not_copy: [NO_COPY],
  },
  {
    id: "monochrome-concept",
    kind: "video",
    category: "motion-graphics",
    name: "Monochrome concept one-shot",
    summary: "Black-and-white, one continuous camera move where shapes morph into each other (photo, eye, brain, pitch): one idea shown as a visual metaphor.",
    use_when: ["minimal", "concept", "metaphor", "one shot", "morph", "monochrome", "black and white", "sport", "football", "athlete", "mind", "motion graphics"],
    look: {
      palette: [{ name: "off-white paper", hex: "#e9e7e2" }, { name: "black", hex: "#0a0a0a" }, { name: "mid grey", hex: "#8a8a8a" }],
      background: "Clean off-white that turns into a black field with thin white lines. Use only when the person asks for black and white or minimal.",
      type: "A small lowercase lead with one heavy bold word ('mind', 'space') placed where the camera lands; a tiny handle tag.",
      fonts: ["poppins-black", "archivo-black", "montserrat-extrabold"],
    },
    devices: [
      "One continuous move instead of cuts: push in through a framed photo that splits open like doors to reveal the idea.",
      "Shapes morph into the next: a frame becomes an eye, the eye becomes a circle, the circle becomes the centre of a pitch.",
      "A light beam carries a word in from the side.",
      "The final pull-back reveals where the idea lives (the whole pitch).",
    ],
    motion: ["Continuous push-in, then a long pull-back; no hard cuts.", "Morphs timed to the voice's key words."],
    rhythm: { cuts_per_minute: 4, median_shot_seconds: 7.3, camera: "static 52%, push-in 48%", hook: "the first push-in starts on frame 1" },
    sound: ["a low sustained tone that rises with the push-in", "a soft swell on each morph", "silence on the reveal, then one deep hit"],
    learned_from: ["918a48cc3e208c4a112b21bcdfb7a90e_720w.mp4"],
    monochrome: true,
    do_not_copy: [NO_COPY],
  },
  {
    id: "dreamy-glass-app",
    kind: "video",
    category: "product-promo",
    name: "Dreamy glass app promo",
    summary: "Bright dreamy nature with floating glass UI cards, typing and highlights: a short, calm promo for an app or AI assistant.",
    use_when: ["app", "saas", "ai tool", "assistant", "startup", "product", "promo", "launch", "ad", "productivity", "notes"],
    look: {
      palette: [{ name: "sky blue", hex: "#8fd3ff" }, { name: "blossom white", hex: "#fbf7f2" }, { name: "sunset pink", hex: "#f6b6c8" }, { name: "fresh green", hex: "#7cc242" }, { name: "neon green", hex: "#5cff8a" }],
      background: "Bright dreamy nature (blossoms against the sky, pink clouds, green hills, a mountain lake) with no people.",
      type: "A clean lowercase grotesk, centred; the product name alone, then one word added at a time.",
      fonts: ["poppins-bold", "montserrat-extrabold"],
    },
    devices: [
      "Crisp white cards (solid fill, sharp edges, soft shadow) float over the landscape: a search bar with typing, a calendar, chat bubbles, a phone. No frosted blur.",
      "A typing cursor and animated dots show the AI working.",
      "A transcript panel highlights the key line in green.",
      "A pixel-glitch transition between scenes.",
      "The call to action: a glowing word inside a glass circle, then a dark aurora end card.",
    ],
    motion: ["Slow pull-outs and pans across the landscape.", "Cards drift in depth (parallax), text types on."],
    rhythm: { cuts_per_minute: 24, median_shot_seconds: 1.25, camera: "pull-out 39%, static 32%, pan right 21%", hook: "typing starts on frame 1" },
    sound: ["soft keyboard ticks on typing", "airy chimes as cards appear", "a gentle swell into the call to action"],
    learned_from: ["11c4c0f58fa565b97d83097b0a091fcf_720w.mp4"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "clean-ui-launch",
    kind: "video",
    category: "product-promo",
    name: "Clean white-and-blue UI launch",
    summary: "White with soft blue light, real UI fragments, big numbers, typed headlines with one blue keyword and floating laptops: a product or feature launch.",
    use_when: ["saas", "software", "b2b", "product launch", "launch", "feature", "dashboard", "app", "startup", "promo", "explainer", "company"],
    look: {
      palette: [{ name: "white", hex: "#ffffff" }, { name: "royal blue", hex: "#2f6bff" }, { name: "sky blue", hex: "#4fa3ff" }, { name: "navy", hex: "#0b1b3f" }],
      background: "Clean white with a solid royal blue accent band; one dark navy scene for the logo reveal.",
      type: "Bold grotesk headlines typed on with a cursor, one keyword in blue; big numbers as heroes ('8:02 am', '46 replies').",
      fonts: ["poppins-bold", "montserrat-extrabold", "league-spartan-extrabold"],
    },
    devices: [
      "Real UI fragments as heroes (chat threads, booking cards, dashboards) with a cursor clicking through them.",
      "Floating 3D laptop mockups that tilt and turn.",
      "Avatars and reaction bubbles fly in around a number.",
      "Fast push-through transitions: the camera moves through a card into the next scene (sharp, never blurred).",
      "A repeated-word background behind the key line.",
      "Logo reveal with a light streak on dark, a row of customer logos with a rating, numbers that count up.",
    ],
    motion: ["Camera holds still; everything moves inside the frame.", "Cards scale up from the centre; numbers count."],
    rhythm: { cuts_per_minute: 14, median_shot_seconds: 2.5, camera: "static 100% (motion inside the frame)", hook: "a big number on the first frame" },
    sound: ["UI clicks and pops on each card", "a soft tonal rise into the logo", "a bright stinger on the logo"],
    learned_from: ["2a77be05ca84f2029dfa2c1f65f329cc_720w.mp4"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "kinetic-launch",
    kind: "video",
    category: "motion-graphics",
    name: "Kinetic launch (clean white, colour UI, word by word)",
    summary: "A bright product launch told word by word: big black words on a clean white grid, one word swapped for a coloured icon, the product in a real screen, colour timeline bars and named cursors that work together, a red gradient wipe and a logo end card.",
    use_when: ["launch", "product launch", "launch video", "announcement", "introducing", "new feature", "app", "ai", "agent", "tool", "software", "editor", "saas", "startup", "product", "promo", "kinetic", "kinetic typography", "motion graphics", "motion graphic"],
    look: {
      palette: [{ name: "white", hex: "#ffffff" }, { name: "ink", hex: "#111111" }, { name: "launch red", hex: "#e8322b" }, { name: "pink", hex: "#e88af0" }, { name: "blue", hex: "#3f86e8" }, { name: "green", hex: "#2fb36b" }, { name: "mint", hex: "#26c281" }],
      background: "Clean white with a very light grey grid (60 to 80 px squares); one full-frame red to pink gradient beat; a real desk or nature photo behind a screen for product shots. Sharp everywhere.",
      type: "Large black grotesk words, one to three on screen, built word by word on the voice; one word becomes an icon or emoji inside the line (a light bulb for the 'i' in 'think'); short lines of 2 to 5 words; the key word in red or in a coloured pill.",
      fonts: ["poppins-bold", "montserrat-extrabold", "league-spartan-extrabold"],
    },
    devices: [
      "Word-by-word kinetic lines: each word pops in on its spoken syllable with a 4-frame overshoot; the line slides up as the next one arrives.",
      "An icon replaces a letter or a word inside the line (a light bulb, a play button, a cursor), drawn in colour.",
      "A prompt typed into a white chat bar with a colour send button; the result appears on a real screen (a monitor on a desk or a laptop on a hill).",
      "Colour timeline bars (pink, blue, green tracks) that grow, split and slide like an edit happening by itself; a playhead line runs across them.",
      "Named cursors with coloured tags (You, Claude, Codex) fly in from the edges and move clips together: collaboration you can see.",
      "App icons in a row on a glossy dock over a landscape, one of them bounces.",
      "A full-frame red to pink gradient wipe with one bold word ('invideo' style brand beat).",
      "End card: the logo over a soft grid of product thumbnails, with one line of call to action ('Comment X for the link').",
    ],
    motion: [
      "Camera: a slow push-in on every word build; a fast 3D tilt as the screen swings into view; a pull-out from the timeline to reveal the whole editor; a whip-pan between ideas.",
      "Every 1.5 to 2.5 s something new happens: a word, a cursor, a bar, a cut. Nothing holds still.",
      "Easing: fast out, slow in (expo or back), overshoot on pops; cursors move on curved paths, never straight lines.",
    ],
    rhythm: { cuts_per_minute: 26, median_shot_seconds: 2, camera: "pull-out 61%, static 26%, pan 5% (measured), with push-ins on word builds", hook: "a bold 2 to 3 word claim built word by word in the first second" },
    sound: ["a soft key click per word as it pops", "UI clicks as cursors grab clips", "a short pop when a pill or icon appears", "one deep hit on the gradient brand beat", "the music drops out for half a second before the end card"],
    learned_from: ["ee83ff59e1bba447b4a1d46c112e8b73_720w.mp4"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "ai-tool-demo",
    kind: "video",
    category: "product-promo",
    name: "AI tool demo on a desktop",
    summary: "A desktop wallpaper and dock, app windows that zoom to the part that matters, typed prompts, word-by-word captions and pixel transitions: a software or AI demo.",
    use_when: ["ai", "agent", "tool", "demo", "tutorial", "how it works", "software", "screen", "editor", "workflow", "product"],
    look: {
      palette: [{ name: "sunset orange", hex: "#f08a3c" }, { name: "sky blue", hex: "#8cc8ff" }, { name: "app dark", hex: "#151515" }, { name: "studio white", hex: "#fafafa" }],
      background: "A desktop wallpaper (sunset field, clouds or mountains) with a dock; white or light-grey cards between demos.",
      type: "Word-by-word captions in a clean grotesk, centred on white or black; a feature line in one white card.",
      fonts: ["poppins-bold", "montserrat-extrabold"],
    },
    devices: [
      "A screen-recording demo inside an app window that zooms and pans to the part that matters.",
      "A prompt typed into a chat box, then the result appears.",
      "Pixel-dissolve and pixel-burst transitions between the desktop and the app.",
      "A timeline shown as colour bars, with labelled cursors (You, Claude, Codex) moving clips.",
      "The brand logo over a sharp grid of bright thumbnails, with a call to action ('Comment X for the link').",
    ],
    motion: ["Zoom into the active part of the window, then pull out.", "Captions appear word by word in time with the voice."],
    rhythm: { cuts_per_minute: 26, median_shot_seconds: 2, camera: "pull-out 61% in one clip, static elsewhere", hook: "four cuts in the first 3 s in the fastest clip" },
    sound: ["keyboard and mouse clicks on actions", "a pixel crunch on the pixel transitions", "a light riser into the result"],
    learned_from: ["8b1d75d2aa22fe1fc026a6c654ffd90e_720w.mp4", "a1bb6de3fdf04475151067a39dddd4e0_720w.mp4"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "text-behind-subject",
    kind: "poster",
    category: "poster-type",
    name: "Huge headline behind the subject",
    summary: "One huge word fills the width, and the subject (a flower, a product, a house) stands in front of it: depth and impact.",
    use_when: ["poster", "text behind", "depth", "bold", "headline", "flower", "product", "nature", "minimal"],
    look: {
      palette: [{ name: "field blue", hex: "#3f74b6" }, { name: "cream", hex: "#efe7d6" }, { name: "leaf green", hex: "#3f7d3a" }, { name: "white", hex: "#ffffff" }],
      background: "A flat colour field or a calm photo with empty sky.",
      type: "One condensed or heavy word in capitals across 70 to 95% of the width; small supporting copy blocks in the corners on a margin.",
      fonts: ["bebas-neue", "oswald-bold", "archivo-black", "kanit-extrabold"],
    },
    devices: [
      "The subject is cut out and placed above the headline so it covers part of the letters; keep every letter readable (cover at most a third of a letter, never the first one).",
      "A footer of three words joined by thin rules (GROWTH — JOY — POSITIVITY).",
      "Small body columns aligned to the same margin as the headline.",
    ],
    layout: { start_from: "big-type", add: "a cutout of the subject as a layer above the headline; without a cutout, keep the photo below the headline" },
    learned_from: ["73120a3762f449bd0416d3b578070020.jpg", "3f2b4bea1d9ece033c3782f1783ad7b0.jpg", "f07b2153e0e803ee33eff9a951dff68d.jpg", "d217a26fcc27c73f74c40765eea9a2d5.jpg"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "bold-product-ad",
    kind: "poster",
    category: "poster-ad",
    name: "Bold product ad",
    summary: "A saturated brand colour, a stacked heavy headline, the product as the hero with props around it, an offer badge and a call to action.",
    use_when: ["poster", "ad", "advert", "offer", "sale", "discount", "product", "food", "snack", "restaurant", "menu", "launch", "brand", "car", "promo"],
    look: {
      palette: [{ name: "brand green", hex: "#0a7a3d" }, { name: "brand red", hex: "#c8102e" }, { name: "cream", hex: "#f6efe1" }, { name: "yellow", hex: "#ffd23f" }, { name: "white", hex: "#ffffff" }],
      background: "One saturated brand colour, sometimes split diagonally with cream.",
      type: "A stacked headline of 2 or 3 heavy lines; one line repeated as fading outlines behind the product; a script tagline at the bottom.",
      fonts: ["archivo-black", "kanit-extrabold", "poppins-black", "bebas-neue"],
    },
    devices: [
      "A brand badge or logo at the top centre.",
      "The product as a cutout hero in the centre with a soft contact shadow.",
      "Props scattered at different sizes for depth (leaves, nuts, crumbs, smoke).",
      "An offer badge (a circle or a tag: '20% OFF') and a call-to-action pill with the web address.",
      "Two or three stat callouts with big numbers ('10g protein').",
    ],
    layout: { start_from: "hero-top", add: "the product cutout over the headline, an offer badge and a call-to-action pill" },
    learned_from: ["29f49b7e98da90a984ab2d88816131f0.jpg", "7b37802eadabc2c6dee1d3bfdb84dba2.jpg", "f07b2153e0e803ee33eff9a951dff68d.jpg", "1fc2fd0fa6745b741f4740de23f59479.jpg"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "type-social-post",
    kind: "poster",
    category: "poster-type",
    name: "Type poster for social",
    summary: "A design-account post: a meta row on top, one dramatic photo, a headline that shows off a font, and 'save for later' at the bottom.",
    use_when: ["poster", "instagram", "social", "post", "font", "typography", "type", "design", "carousel", "tip"],
    look: {
      palette: [{ name: "sky", hex: "#9cc9f0" }, { name: "ink", hex: "#111111" }, { name: "poppy red", hex: "#d7262d" }, { name: "lime", hex: "#9bc53d" }],
      background: "One dramatic photo (sky with clouds, a rock, a field of flowers, green hills) with an empty area for the headline.",
      type: "The headline is the hero: heavy, large and centred over the photo's empty area; the font names as a small subtitle.",
      fonts: ["bebas-neue", "oswald-bold", "poppins-black", "barlow-condensed-extrabold"],
    },
    devices: [
      "A header row in tiny caps across the top: date, @handle, category.",
      "A footer with 'SAVE FOR LATER' and small icons.",
      "Optional thin 3 by 3 grid lines over the picture.",
    ],
    layout: { start_from: "big-type", add: "a header meta row and a 'save for later' footer" },
    learned_from: ["32b069b301a9d9369b4e616cf65811a4.jpg", "877bc9bc5ad4387e6402eccee4f299aa.jpg", "b10e3cd17a62a089bdf4a6ded7e26dc3.jpg", "856d7767e7741837d46caf3e237d861a.jpg"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "quiet-surreal",
    kind: "poster",
    category: "poster-art",
    name: "Quiet surreal landscape",
    summary: "A calm wide landscape with a tiny figure or object for scale and a huge headline in the sky: thoughtful, quotable, airy.",
    use_when: ["poster", "quote", "calm", "surreal", "minimal", "landscape", "nature", "art", "mood", "inspiration", "quiet"],
    look: {
      palette: [{ name: "meadow green", hex: "#6f8f3a" }, { name: "cream", hex: "#efe3c8" }, { name: "fog white", hex: "#f2f2ee" }, { name: "sky blue", hex: "#a9cbe6" }],
      background: "A wide calm landscape (field, hill, fog) with a lot of sky.",
      type: "A huge serif or rounded headline in the sky area; tiny copy blocks; generous empty space.",
      fonts: ["archivo-black", "poppins-black", "league-spartan-extrabold"],
    },
    devices: [
      "A tiny person or object (a desk, a chair) in the landscape for scale.",
      "Long soft shadows or fog layers for depth.",
      "Film-frame or paper border details in the corners.",
    ],
    layout: { start_from: "full-bleed", add: "the headline in the sky area and a small figure for scale" },
    learned_from: ["6b2285130d9502553642f7f6d9dc5e10.jpg", "3f2b4bea1d9ece033c3782f1783ad7b0.jpg", "d217a26fcc27c73f74c40765eea9a2d5.jpg", "b10e3cd17a62a089bdf4a6ded7e26dc3.jpg"],
    do_not_copy: [NO_COPY],
  },
  {
    id: "retro-print",
    kind: "poster",
    category: "poster-art",
    name: "Retro print and pixel collage",
    summary: "A clean paper-white border, form-like header fields, barcodes and stars, a halftone or pixel-mosaic mask and one script accent word.",
    use_when: ["poster", "retro", "vintage", "fashion", "print", "collage", "street", "travel", "editorial", "magazine", "pixel"],
    look: {
      palette: [{ name: "paper", hex: "#ece4d3" }, { name: "vivid blue", hex: "#1f6fe5" }, { name: "ink", hex: "#1b1b1b" }, { name: "rust", hex: "#b5532a" }],
      background: "A sharp, saturated photo framed by a clean paper-white border.",
      type: "A big bold slab or rounded headline across the top, a script accent word ('Vibe check'), and small typewriter labels.",
      fonts: ["archivo-black", "rubik-extrabold", "bebas-neue"],
    },
    devices: [
      "Form-like header fields (Title, Date, Time, Designed by) with thin rules.",
      "Barcodes, stars and small serial text as print details.",
      "A halftone or pixel-mosaic mask over part of the photo.",
      "Distressed cut-paper letters for the headline.",
    ],
    layout: { start_from: "magazine", add: "a paper border, header fields, a barcode and one script accent word" },
    learned_from: ["9224af6af42f2e6c4e31e33db0c852e2.jpg", "ed4bfe05fa14cc985e40736ce4caaf56.jpg", "1fc2fd0fa6745b741f4740de23f59479.jpg"],
    do_not_copy: [NO_COPY],
  },
];

export function studioStyle(id: string): StudioStyle | undefined {
  return STUDIO_STYLES.find((s) => s.id === id);
}

/**
 * The styles that fit a request, best first: each phrase from use_when found in the request scores one
 * (a phrase of several words scores two). Only styles of the given kind when it is set.
 */
export function matchStyles(request: string, kind?: StyleKind): { style: StudioStyle; score: number; matched: string[] }[] {
  const text = ` ${request.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const wantsMono = /\b(black and white|black-and-white|b&w|monochrome|grayscale|greyscale|noir|minimal)\b/i.test(request);
  return STUDIO_STYLES.filter((s) => (!kind || s.kind === kind) && (!s.monochrome || wantsMono))
    .map((style) => {
      const matched = style.use_when.filter((w) => text.includes(` ${w.replace(/[^a-z0-9]+/g, " ").trim()} `));
      return { style, matched, score: matched.reduce((t, w) => t + (w.includes(" ") ? 2 : 1), 0) };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** One style as a playbook an agent can follow. */
export function stylePlaybook(id: string): string {
  const s = studioStyle(id);
  if (!s) return `No style "${id}". Styles: ${STUDIO_STYLES.map((x) => x.id).join(", ")}.`;
  return [
    `# ${s.name} (${s.kind}, ${s.category})`,
    s.summary,
    `Use when: ${s.use_when.join(", ")}.`,
    "## Look",
    `Palette: ${s.look.palette.map((c) => `${c.name} ${c.hex}`).join(", ")}.`,
    `Background: ${s.look.background}`,
    `Type: ${s.look.type} Library fonts that fit: ${s.look.fonts.join(", ")}.`,
    "## Devices to build",
    ...s.devices.map((d) => `- ${d}`),
    ...(s.motion ? ["## Motion and transitions", ...s.motion.map((m) => `- ${m}`), `- ${CAMERA_RULE}`] : []),
    ...(s.rhythm ? ["## Rhythm (measured from the training clips)", `- ${s.rhythm.cuts_per_minute} cuts a minute, median shot ${s.rhythm.median_shot_seconds} s; camera: ${s.rhythm.camera}; hook: ${s.rhythm.hook}.`, "- Fit the cuts to the voice and the music beats first; use these numbers as the target pace."] : []),
    ...(s.sound ? ["## Sound cues (suggested; the training clips had no sound)", ...s.sound.map((c) => `- ${c}`), "- Pick the effects from the person's sound library or Earshot, and place each so its measured hit lands on its visual event."] : []),
    ...(s.layout ? ["## Poster Studio", `Start from the "${s.layout.start_from}" layout and add ${s.layout.add}.`] : []),
    "## Rules",
    `- ${LOOK_RULE}`,
    ...s.do_not_copy.map((d) => `- ${d}`),
    `- Learned from ${s.learned_from.length} training file${s.learned_from.length === 1 ? "" : "s"}.`,
  ].join("\n");
}

/** One line per style. */
export function stylesSummary(kind?: StyleKind): string {
  return STUDIO_STYLES.filter((s) => !kind || s.kind === kind)
    .map((s) => `- ${s.id} (${s.kind}, ${s.category}): ${s.name}. ${s.summary}`)
    .join("\n");
}
