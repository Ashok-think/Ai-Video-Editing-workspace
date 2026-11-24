# LayerStage motion kit v2

`window.LSM`: the motion vocabulary the AI Creative Studio uses for HTML creative scenes (vertical tech explainers:
kinetic type, 3D cards, UI mockups, mask wipes, camera punches). Original code, no dependencies, no build step.

- `motion.js`: the kit (one IIFE).
- `motion.css`: stage reset, theme variables, component styles. It has no transitions and no keyframes.
- `catalog.json`: every component with its parameters, plus the easing names and transition kinds (read it with
  `motionKitCatalog()` from `@layerstage/engine`'s `src/motion-kit.ts`).
- `demo/index.html`: an 8 s, 1080x1920 scene that uses all 22 components.

A scene folder may only load its own files, so copy the kit in: `copyMotionKit(sceneDir)` copies `motion.js` and
`motion.css` (it refuses to overwrite a different file unless `{ force: true }`), and
`copyKitFonts(sceneDir, ["space-grotesk-bold.ttf"])` copies library fonts with their licences into `fonts/` and returns
`[{ family, url, weight }]` for `LSM.scene({ fonts })`.

## Scene

```html
<link rel="stylesheet" href="motion.css" />
<div class="lsm-stage"></div>
<script>window.LSM_DEFAULTS = { headline: "Ship faster" };</script>
<script src="motion.js"></script>
<script>
  LSM.scene({
    duration: 6,
    fonts: [{ family: "Space Grotesk", url: "fonts/space-grotesk-bold.ttf", weight: 700 }],
    images: ["media/shot.png"],
    build(tl, stage) {
      LSM.background(tl, stage, { kind: "aurora" });
      const t = LSM.kineticText(tl, stage, { text: LSM.p("headline", "Hello"), at: 0.2, x: 72, y: 400, emphasis: [1] });
      LSM.wordHit(tl, t.words[1], { at: 1.1 });
      LSM.grain(tl, stage, { amount: 0.04 });
    },
  });
</script>
```

`LSM.scene` sets `window.layerstage = { duration, ready, seek(t) }` at once. `ready` resolves after the fonts load,
`document.fonts.ready`, every listed image decodes, `build(tl, stage)` runs once and any preparation components
registered with `tl.wait` (the cutout key, grain tiles) finishes; then frame 0 is drawn. A failure rejects `ready`, so
the render reports it instead of capturing blank frames. Open `index.html?fit` in a browser to preview it scaled.

`LSM.params` is the `#params=` JSON merged over `window.LSM_DEFAULTS`; `LSM.p(key, fallback)` reads one value.

## Timeline

`LSM.timeline({ duration })` (the scene makes one for you):

- `tl.to(target, { start, dur, ease, from, to })`
- `tl.set(target, at, props)`: jump at `at`; the previous value holds before.
- `tl.stagger(targets, { start, each, dur, ease, from, to, order })`, `order`: start, end, center or edges.
- `tl.keys(target, prop, [[t, value, ease?], ...])`: the ease on a key shapes the segment arriving at it.
- `tl.on(fn)`: `fn(t, tl)` runs on every seek after the tweens are written.
- `tl.wait(promise)`, `tl.seek(t)`, `tl.value(target, prop, t)`.

Targets are elements, selectors, arrays, or plain objects (their fields are assigned). For each target and property,
the latest-starting tween that has begun wins. Before the first tween its `from` holds. A tween without `from` starts
from the value the property had when it began, so chains stay continuous.

Properties: `x y z` (px), `scale scaleX scaleY`, `rotate rotateX rotateY skewX skewY` (deg) form one transform
(`translate3d` only when `z`, `rotateX` or `rotateY` is used, so flat text stays crisp); `blur` (px), `brightness`,
`saturate` and `contrast` form one filter; `opacity`; `clipInset [t, r, b, l]`, `clipCircle [r, cx, cy]` and
`clipPolygon [x1, y1, ...]` (%, one clip property per element); `letterSpacing` (em); `color`, `background`;
`width`, `height`, `borderRadius`, `strokeDashoffset`; `--custom` variables. Other camelCase CSS properties pass through
(numbers get px). Colours mix as rgba; `var(--x)` values are resolved when the timeline compiles.

Easing (names or calls in strings): `linear`; `quad|cubic|quart|quint|expo|circ|sine` + `In|Out|InOut`;
`back(overshoot)`, `backIn`, `backInOut`; `elastic(bounces, decay)`; `spring(stiffness, damping, mass)` or a
`{ stiffness, damping, mass }` object, an analytic damped spring whose tween `dur` is its settle time;
`steps(n)`; `cubicBezier(x1, y1, x2, y2)`. Unknown names throw.

Helpers: `LSM.clamp`, `lerp`, `prog`, `smoothstep`, `mix(a, b, k)`, `alpha(c, a)`, `rng(seed)` (mulberry32),
`noise(x, seed, octaves)`, `keyAt(frames, t)`, `tween(t, start, dur, ease)`, `h(tag, cls, style, parent, text)`,
`formatNumber(v, pattern)`.

## Components

Each takes the timeline first, creates its DOM, registers tweens and returns its root. Roots accept `x`, `y`
(absolute px in the parent), `anchor: "center"`, `zIndex`, `className`, `css` and `id` (`data-layerstage-id`).
Full parameters are in `catalog.json`.

| fn | what it does |
| --- | --- |
| `kineticText` | Headline per word or char in clipped masks: slot, mask-up, blur-in, scale-pop, typewriter, split-chars |
| `wordHit` | Scale punch with springy settle and optional colour (also a button press with scale < 1) |
| `card3d` | Glass card flying in from left, right, bottom or depth, then swaying; gloss and shadow |
| `deviceFrame` | CSS-only phone, laptop or app window; `content(screen)` |
| `cursor` | SVG arrow along timed points, click press and ripple |
| `typeOn` | Seeded human typing into an element, blinking caret |
| `waveform` | Bars grow from the centre; playhead colours and bounces played bars |
| `counter` | Locale-independent counting (`"$0,0.0M"`, `"0%"`) |
| `progress` | Filling bar with glowing head |
| `maskReveal` | wipe-left, wipe-up, iris, diagonal, split; clip removed at the end |
| `transition` | whip-left, whip-up, zoom-through, flash, iris, slide-stack between full-frame layers, centred on `at` |
| `camera` | Keyed x/y/scale/rotate, punches, noise shake on a world layer |
| `lightSweep` | Light band across an element, clipped to its radius |
| `grain` | Seeded noise tiles chosen per frame index |
| `background` | gradient-drift, grid, dots, aurora |
| `callout` | Hand-drawn circle, box, underline or arrow that draws on |
| `chips` | Pills popping in (glass, solid, outline) |
| `indexBadge` | Outlined "01" rolling in, rule, label |
| `reframe` | 16:9 frame cropping to 9:16 around a subject, crop marks, ratio tag |
| `cutout` | Luma key (or alpha mask) computed once at ready, scan line reveals the cutout |
| `captionLine` | Word-timed caption: karaoke, pop, box |
| `beatPulse` | Scale (and glow) pulses on beat times |

Layering rules: `camera` owns its layer's transform and `beatPulse` owns its element's scale, so wrap elements that
need both. Keep captions, grain and the HUD outside the camera layer. For `iris` and `slide-stack` transitions the
incoming layer must come later in the DOM.

## Determinism and speed

- Every frame is a pure function of `t`; seeking backwards or repeating a time gives the same pixels. There is no clock,
  no unseeded randomness and no CSS transition or animation (`motion.css` also switches them off inside the stage).
- Layout is measured once, after fonts load, so text metrics are stable.
- The renderer uses software compositing: motion uses transforms, opacity and clip-path; blur is kept moderate and is
  dropped from the filter when it reaches 0.

## Rendering the demo

```powershell
# from the repository root; the demo folder needs its own copies of the kit (copyMotionKit(demoDir, { force: true }))
apps\desktop\node_modules\electron\dist\electron.exe apps\desktop --render-scene request.json
```

with `request.json` = `{ "root": "<abs path>/packages/engine/motion-kit/demo", "entry": "index.html", "params": {},
"width": 1080, "height": 1920, "fps": 30, "duration": 8, "out": "<abs path>/demo.mp4" }` (it needs the built desktop
app, `apps/desktop/out`, and FFmpeg, found through `LAYERSTAGE_FFMPEG` or the ffmpeg-static dev dependency).

Demo assets: `fonts/` (Space Grotesk and DM Sans from the bundled library, SIL OFL 1.1, licences alongside) and
`assets/product.png`, an original image drawn for this demo.
