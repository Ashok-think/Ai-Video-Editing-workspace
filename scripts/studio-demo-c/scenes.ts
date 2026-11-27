/**
 * Scene sources for Demo C, "far from home" (20 s, 1080x1920): nine HTML scenes on motion kit v2 plus common.js /
 * common.css. build.ts writes window.SHOT (the shots of the scene: times from rhythmFor, the camera move measured
 * on the reference shot at the same position) into each page. Original code and words; images are NASA's, treated
 * by images.ts, plus two pixel icons drawn in code.
 */
export interface ShotSpec {
  /** Position in the whole reel (0..18), the same as the reference shot it takes its length and camera from. */
  i: number;
  t0: number;
  t1: number;
  cam: { kind: string; zoom: number; pan: number; drift: number };
}

export interface ShotData {
  id: string;
  start: number;
  duration: number;
  total: number;
  shots: ShotSpec[];
}

export interface SceneParamDef {
  key: string;
  label: string;
  default: string;
  max_length?: number;
}

export interface SceneDef {
  id: string;
  name: string;
  /** How many shots of the reel this scene holds. */
  shots: number;
  images: string[];
  params: SceneParamDef[];
  /** JS body of build(tl, stage); `D` is window.DEMO. */
  build: string;
}

const RING = `[
  { src: "img/globe-px.png", w: 230 }, { src: "img/rover-icon.png", w: 280, h: 200 }, { src: "img/crater-px.png", w: 210 }, { src: "img/star-icon.png", w: 170 },
  { src: "img/dunes-px.png", w: 190 }, { src: "img/sun-px.png", w: 200 }, { src: "img/spirit-px.png", w: 240, h: 219 }, { src: "img/dunes2-px.png", w: 200 },
]`;
const RING_IMAGES = ["img/globe-px.png", "img/rover-icon.png", "img/crater-px.png", "img/star-icon.png", "img/dunes-px.png", "img/sun-px.png", "img/spirit-px.png", "img/dunes2-px.png"];

export const SCENES: SceneDef[] = [
  {
    id: "hook",
    name: "Hook: giant opening words",
    shots: 2,
    images: [],
    params: [{ key: "opener", label: "Opening words", default: "far from home," }],
    build: `
      D.theme(stage);
      const [A, B] = D.shots(tl, stage);
      const w = LSM.p("opener", "far from home,").split(/\\s+/);
      // Shot 1: three frames of red with the first word in a tall condensed cut, then paper and giant words on dashed guides.
      D.paper(A.bg);
      const red = D.flashFrame(tl, A.top, A.t0, 0.1, D.C.red);
      const cond = D.line(red, { text: w[0], x: 0, y: 0, size: 1250, font: "'Barlow Condensed', sans-serif", weight: 800, lh: 1, ls: -0.02 });
      cond.style.left = (540 - cond.offsetWidth / 2) + "px";
      cond.style.top = (960 - cond.offsetHeight / 2 - 30) + "px";
      const stripA = D.layer(A.world);
      const g1 = D.line(stripA, { text: w[0], x: 70, y: 700, size: 400, lh: 1, ls: -0.045 });
      D.guides(stripA, g1);
      const g2 = D.line(stripA, { text: w[1] || "", x: 70 + g1.offsetWidth + 110, y: 700, size: 400, lh: 1, ls: -0.045 });
      tl.set(g2, 0, { opacity: 0 });
      tl.set(g2, A.t0 + 0.25, { opacity: 1 });
      // Shot 2: a black bar wipes across the type; the words slide, turn to a pixel font, then shrink away.
      D.paper(B.bg);
      const sB = D.layer(B.world);
      const rest = w.slice(1).join(" ");
      const big = D.line(sB, { text: rest, x: 60, y: 700, size: 400, lh: 1, ls: -0.045 });
      D.guides(sB, big, { x0: -60, w: 4200 });
      const pix = D.line(sB, { text: rest, x: 60, y: 800, size: 180, font: "'Press Start 2P', monospace", weight: 400, lh: 1, ls: 0 });
      const tp = B.t0 + 0.22;
      tl.set(pix, 0, { opacity: 0 });
      tl.set(pix, tp, { opacity: 1 });
      tl.set(big, tp, { opacity: 0 });
      tl.to(sB, { start: B.t0, dur: B.d, ease: "cubicIn", from: { x: 0 }, to: { x: -Math.max(400, big.offsetWidth - 900) } });
      tl.to(sB, { start: tp + 0.05, dur: Math.max(0.05, B.t1 - tp - 0.05), ease: "expoIn", from: { scale: 1 }, to: { scale: 0.45 } });
      D.bar(tl, B.top, { at: B.t0, dur: 0.2, y: 620, h: 600 });`,
  },
  {
    id: "question",
    name: "The question types on",
    shots: 2,
    images: ["img/globe-px.png", "img/star-icon.png", "img/sun-px.png", "img/rover-icon.png"],
    params: [
      { key: "question", label: "Question", default: "far from home, how do you\nget to know a planet?" },
      { key: "note", label: "Pen note", default: "mars?" },
    ],
    build: `
      D.theme(stage);
      const [A, B] = D.shots(tl, stage);
      const q = LSM.p("question", "far from home, how do you\\nget to know a planet?");
      // Shot 1: the small sentence types on word by word; a selection box, a circled word and a pen note.
      D.paper(A.bg);
      const la = D.line(A.world, { text: q, x: 96, y: 880, size: 46, lh: 1.3 });
      const n = la.words.length;
      const times = la.words.map((_, i) => A.t0 + (i < 3 ? i * 0.03 : 0.22 + (i - 3) * 0.085));
      D.typeWords(tl, la, { times });
      const w0 = la.words[0], w2 = la.words[Math.min(2, n - 1)];
      const sel = LSM.h("div", "dc-sel", { left: la.offsetLeft + w0.offsetLeft - 16, top: la.offsetTop + w0.offsetTop - 10, width: w2.offsetLeft + w2.offsetWidth - w0.offsetLeft + 32, height: w0.offsetHeight + 20 }, A.world);
      for (const [x, y] of [[0, 0], [50, 0], [100, 0], [0, 100], [50, 100], [100, 100], [0, 50], [100, 50]]) LSM.h("i", null, { left: x + "%", top: y + "%" }, sel);
      tl.set(sel, 0, { opacity: 0 });
      tl.set(sel, A.t0, { opacity: 1 });
      tl.set(sel, A.t0 + 0.24, { opacity: 0 });
      const last = la.words[n - 1];
      const lx = la.offsetLeft + last.offsetLeft, ly = la.offsetTop + last.offsetTop;
      LSM.callout(tl, A.world, { kind: "circle", rect: [lx, ly + 6, last.offsetWidth, last.offsetHeight - 12], at: times[n - 1] + 0.06, dur: 0.3, color: D.C.red, stroke: 4, pad: 10, seed: 4 });
      const note = LSM.h("div", "dc-note", { left: lx + last.offsetWidth + 46, top: ly - 84, fontSize: 70, color: D.C.red, transform: "rotate(-8deg)" }, A.world, LSM.p("note", "mars?"));
      tl.set(note, 0, { opacity: 0 });
      tl.set(note, times[n - 1] + 0.36, { opacity: 1 });
      const brush = D.stroke(tl, A.world, { pts: [[560, 560], [700, 500], [860, 540], [1040, 470]], width: 40, color: "rgba(40,36,38,0.32)", at: A.t0 + 0.04, dur: 0.18, out: A.t0 + 0.42 });
      brush.style.filter = "blur(7px)";
      // The last frames: a black bar closes the frame before the flash.
      D.bar(tl, A.top, { at: A.t1 - 0.14, dur: 0.28, leave: false });
      // Shot 2: a cream flash with an amber sparkle for three frames, then the whole question held in a vignette,
      // a cyan-to-blue sparkle at the edge and small pixel objects drifting.
      D.paper(B.bg, 2);
      D.vignette(B.bg, 0.86);
      const s1 = D.sparkle(B.world, { x: 30, y: 960, size: 1250, fill: [D.C.cyan, "#1aa4d8"], pinch: 0.12 });
      const s2 = D.sparkle(B.world, { x: 30, y: 960, size: 1250, fill: ["#3a8cf0", D.C.blue], pinch: 0.12 });
      tl.to([s1, s2], { start: B.t0, dur: B.d, ease: "linear", from: { rotate: -5, scale: 1 }, to: { rotate: 7, scale: 1.07 } });
      tl.to(s2, { start: B.t0, dur: B.d, ease: "sineInOut", from: { opacity: 0 }, to: { opacity: 1 } });
      D.line(B.world, { text: q, x: 96, y: 880, size: 46, lh: 1.3 });
      const objs = [["img/globe-px.png", 760, 600, 92, 92], ["img/star-icon.png", 900, 1290, 66, 66], ["img/sun-px.png", 640, 1170, 72, 72], ["img/rover-icon.png", 800, 760, 126, 90]];
      objs.forEach((o, i) => {
        const el = D.img(B.world, o[0], { x: o[1], y: o[2], w: o[3], h: o[4] });
        tl.to(el, { start: B.t0, dur: B.d, ease: "sineInOut", from: { y: 0, rotate: i % 2 ? 6 : -6 }, to: { y: (i % 2 ? -1 : 1) * 46, rotate: i % 2 ? -9 : 9 } });
      });
      D.stroke(tl, B.world, { pts: [[690, 660], [722, 626], [756, 664]], width: 6, color: D.C.red, at: B.t0 + 0.14, dur: 0.12, out: B.t0 + 0.6 });
      D.stroke(tl, B.world, { pts: [[600, 1236], [640, 1214], [702, 1230]], width: 6, color: D.C.red, at: B.t0 + 0.22, dur: 0.12, out: B.t0 + 0.7 });
      const fl = D.flashFrame(tl, B.top, B.t0, 0.1, D.C.cream);
      D.sparkle(fl, { x: 320, y: 930, size: 620, fill: D.C.amber, pinch: 0.1 });`,
  },
  {
    id: "answer",
    name: "The answer across two shots",
    shots: 2,
    images: ["img/globe-heat.png", "img/rover-poster.png"],
    params: [
      { key: "reply", label: "Reply", default: "you can't go." },
      { key: "answer", label: "Answer", default: "you send a rover." },
    ],
    build: `
      D.theme(stage);
      const [A, B] = D.shots(tl, stage);
      // Shot 1 (held still): the planet as a heat-map cut-out on ink, an orbit drawing round it, the reply typed on,
      // then the answer starts.
      D.inkBg(A.bg);
      D.img(A.world, "img/globe-heat.png", { x: 470, y: 470, w: 1000, pixel: false });
      const orbit = D.svg(A.world, 5);
      const e = LSM.svg("ellipse", { cx: 970, cy: 970, rx: 640, ry: 150, fill: "none", stroke: D.C.cream, "stroke-width": 4, pathLength: 1, transform: "rotate(-16 970 970)" }, orbit);
      e.style.strokeDasharray = "1 1";
      tl.set(e, 0, { strokeDashoffset: 1 });
      tl.to(e, { start: A.t0 + 0.9, dur: 0.7, ease: "cubicInOut", from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 } });
      const bloom = LSM.h("div", "lsm-layer", { background: "radial-gradient(circle at 18% 50%, rgba(205,51,24,0.95) 0%, rgba(205,51,24,0.55) 30%, rgba(205,51,24,0) 62%)", zIndex: 30 }, A.top);
      tl.to(bloom, { start: A.t0, dur: 0.22, ease: "quadOut", from: { opacity: 1 }, to: { opacity: 0 } });
      const l1 = D.line(A.world, { text: LSM.p("reply", "you can't go."), x: 96, y: 930, size: 46, color: D.C.paper });
      D.typeWords(tl, l1, { at: A.t0 + 0.2, each: 0.18 });
      tl.set(l1, A.t0 + 1.35, { opacity: 0 });
      const answer = LSM.p("answer", "you send a rover.");
      const aw = answer.split(/\\s+/);
      const l2 = D.line(A.world, { text: aw.slice(0, Math.max(1, aw.length - 1)).join(" "), x: 96, y: 930, size: 46, color: D.C.paper });
      D.typeWords(tl, l2, { at: A.t0 + 1.5, each: 0.27 });
      // Shot 2: grey, the rover as a flat three-colour print, the answer completes.
      D.flat(B.bg, D.C.grey);
      D.vignette(B.bg, 0.35);
      D.img(B.world, "img/rover-poster.png", { x: 470, y: 560, w: 900, h: 816, pixel: false });
      const l3 = D.line(B.world, { text: answer, x: 96, y: 930, size: 46, color: D.C.ink });
      D.typeWords(tl, l3, { times: l3.words.map((_, i) => (i < l3.words.length - 1 ? B.t0 : B.t0 + 0.1)) });`,
  },
  {
    id: "ring",
    name: "Object ring",
    shots: 1,
    images: RING_IMAGES,
    params: [],
    build: `
      D.theme(stage);
      const [A] = D.shots(tl, stage);
      D.paper(A.bg);
      D.vignette(A.bg, 0.22);
      D.ring(tl, A.world, { items: ${RING}, cx: 540, cy: 960, r: 330, speed: -70, step: 12, wobble: 10, bob: 14, phase: 10 });
      D.stroke(tl, A.world, { pts: [[160, 700], [420, 760], [700, 690], [900, 760]], width: 34, color: D.C.ink, at: A.t0 + 0.35, dur: 0.12, out: A.t0 + 0.6, outDur: 0.1 });
      D.stroke(tl, A.world, { pts: [[860, 1250], [640, 1180], [420, 1270], [240, 1200]], width: 28, color: D.C.ink, at: A.t0 + 1.15, dur: 0.12, out: A.t0 + 1.4, outDur: 0.1 });
      const burst = D.sparkle(A.world, { x: 300, y: 1230, size: 320, fill: [D.C.cream, D.C.amber], pinch: 0.2 });
      tl.set(burst, 0, { opacity: 0 });
      tl.set(burst, A.t0 + 0.85, { opacity: 1 });
      tl.to(burst, { start: A.t0 + 0.85, dur: 0.25, ease: "expoOut", from: { scale: 0.3 }, to: { scale: 1.2 } });
      tl.set(burst, A.t0 + 1.1, { opacity: 0 });`,
  },
  {
    id: "cards",
    name: "Three word cards",
    shots: 5,
    images: ["img/tracks-heat.png", "img/rover-icon.png", "img/sun-px.png", "img/star-icon.png", "img/crater-px.png", "img/globe-px.png", "img/dunes2-px.png", "img/spirit-px.png"],
    params: [
      { key: "w1", label: "First word", default: "wheels." },
      { key: "w2", label: "Second word", default: "patience." },
      { key: "w3", label: "Third word", default: "light." },
    ],
    build: `
      D.theme(stage);
      const [A, B, C, E, F] = D.shots(tl, stage);
      // A word card: one object left, the word typed with a block cursor on the right.
      const card = (sh, key, fallback, x) => {
        D.inkBg(sh.bg);
        D.typeChars(tl, sh.world, { text: LSM.p(key, fallback), x, y: 905, size: 86, color: D.C.paper, at: sh.t0 + 0.05, cps: 24 });
      };
      card(A, "w1", "wheels.", 600);
      const spA = D.sparkle(A.world, { x: 470, y: 760, size: 330, fill: D.C.red, pinch: 0.14 });
      tl.to(spA, { start: A.t0, dur: A.d, ease: "linear", from: { rotate: 0 }, to: { rotate: 20 } });
      const tr = D.img(A.world, "img/tracks-heat.png", { x: 70, y: 770, w: 470, h: 348, pixel: false });
      tl.to(tr, { start: A.t0, dur: A.d, ease: "linear", from: { rotate: -9 }, to: { rotate: -6 } });
      card(C, "w2", "patience.", 540);
      const rv = D.img(C.world, "img/rover-icon.png", { x: 60, y: 820, w: 420, h: 300 });
      tl.to(rv, { start: C.t0, dur: C.d, ease: "linear", from: { rotate: -4, x: -10 }, to: { rotate: 3, x: 14 } });
      [[120, 700, 56], [420, 690, 40], [300, 1180, 48]].forEach((p, i) => {
        const st = D.img(C.world, "img/star-icon.png", { x: p[0], y: p[1], w: p[2] });
        tl.to(st, { start: C.t0, dur: C.d, ease: "sineInOut", from: { y: 0 }, to: { y: i % 2 ? 26 : -26 } });
      });
      card(F, "w3", "light.", 620);
      const sun = D.img(F.world, "img/sun-px.png", { x: 80, y: 760, w: 400 });
      tl.to(sun, { start: F.t0, dur: F.d, ease: "linear", from: { rotate: 0 }, to: { rotate: -8 } });
      const arc = D.stroke(tl, F.world, { d: "M 120 690 C 260 560, 470 570, 560 700", width: 4, color: D.C.cream, at: F.t0 + 0.1, dur: 0.45 });
      [[470, 1150, 44], [140, 1210, 36]].forEach((p) => D.img(F.world, "img/star-icon.png", { x: p[0], y: p[1], w: p[2] }));
      // Close-ups between the cards: big objects slide past on paper with red speed lines.
      const slide = (sh, list, seed) => {
        D.paper(sh.bg);
        const row = D.layer(sh.world);
        list.forEach((it, i) => D.img(row, it[0], { x: 110 + i * 500, y: 960 - it[2] / 2, w: it[1], h: it[2] }));
        tl.to(row, { start: sh.t0, dur: sh.d, ease: "linear", from: { x: 240 }, to: { x: -440 } });
        D.speed(tl, sh.top, { at: sh.t0, dur: sh.d, n: 7, y0: 520, y1: 1400, color: D.C.red, seed });
      };
      slide(B, [["img/sun-px.png", 430, 430], ["img/crater-px.png", 430, 430], ["img/globe-px.png", 430, 430]], 3);
      slide(E, [["img/dunes2-px.png", 430, 430], ["img/spirit-px.png", 450, 410], ["img/rover-icon.png", 470, 336]], 8);`,
  },
  {
    id: "scatter",
    name: "Ring scatters",
    shots: 1,
    images: RING_IMAGES,
    params: [],
    build: `
      D.theme(stage);
      const [A] = D.shots(tl, stage);
      D.paper(A.bg);
      D.vignette(A.bg, 0.22);
      D.ring(tl, A.world, { items: ${RING}, cx: 540, cy: 960, r: 300, speed: -50, step: 12, wobble: 8, bob: 10, phase: 40, scatter: { at: A.t0 + 1.15, dur: 0.6, dist: 950 } });
      [[540, 960, 120, 3], [260, 640, 70, 4], [820, 1330, 85, 5], [880, 620, 55, 6], [230, 1300, 60, 7], [600, 1520, 45, 8]].forEach((b, i) => {
        const el = D.blob(A.world, { x: b[0], y: b[1], r: b[2], seed: b[3] });
        const at = A.t0 + 1.25 + i * 0.07;
        tl.set(el, 0, { opacity: 0 });
        tl.set(el, at, { opacity: 1 });
        tl.to(el, { start: at, dur: 0.1, ease: "expoOut", from: { scale: 0.3 }, to: { scale: 1 } });
      });`,
  },
  {
    id: "split",
    name: "Phrase split by the rover",
    shots: 1,
    images: ["img/perseverance-heat.png"],
    params: [
      { key: "left", label: "Left words", default: "one sol" },
      { key: "right", label: "Right words", default: "at a time" },
    ],
    build: `
      D.theme(stage);
      const [A] = D.shots(tl, stage);
      D.inkBg(A.bg);
      const im = D.img(A.world, "img/perseverance-heat.png", { x: 330, y: 545, w: 420, h: 750, pixel: false });
      tl.to(im, { start: A.t0, dur: 0.2, ease: "cubicOut", from: { blur: 26, y: 170, opacity: 0.4 }, to: { blur: 0, y: 0, opacity: 1 } });
      const left = D.line(A.world, { text: LSM.p("left", "one sol"), x: 30, y: 930, size: 44, color: D.C.paper, width: 270, align: "right" });
      const right = D.line(A.world, { text: LSM.p("right", "at a time"), x: 780, y: 930, size: 44, color: D.C.paper });
      D.typeWords(tl, left, { at: A.t0 + 0.2, each: 0.16 });
      D.typeWords(tl, right, { at: A.t0 + 0.7, each: 0.13, cursor: { color: "#ffffff", width: 0.09, gap: 0.25 } });
      [[300, 700], [770, 820], [560, 470], [250, 1250]].forEach((p, i) => {
        const d = LSM.h("i", null, { position: "absolute", left: p[0] + "px", top: p[1] + "px", width: "6px", height: "6px", borderRadius: "50%", background: D.C.cream }, A.world);
        tl.to(d, { start: A.t0, dur: A.d, ease: "linear", from: { y: 0 }, to: { y: i % 2 ? -60 : -110 } });
      });`,
  },
  {
    id: "spell",
    name: "The word, letter by letter",
    shots: 4,
    images: ["img/globe-px.png", "img/spirit-px.png", "img/star-icon.png", "img/sun-px.png"],
    params: [{ key: "word", label: "Word", default: "MARS", max_length: 8 }],
    build: `
      D.theme(stage);
      const shots = D.shots(tl, stage);
      const word = LSM.p("word", "MARS");
      const xs = [118, 382, 698, 962];
      const looks = [["paper", D.C.ink, "img/globe-px.png", 250, 250], ["ink", D.C.paper, "img/spirit-px.png", 250, 228], ["red", D.C.ink, "img/star-icon.png", 200, 200], ["ink", D.C.paper, "img/sun-px.png", 230, 230]];
      shots.forEach((sh, k) => {
        const L = looks[Math.min(k, looks.length - 1)];
        if (L[0] === "paper") D.paper(sh.bg);
        else if (L[0] === "ink") D.inkBg(sh.bg);
        else D.flat(sh.bg, D.C.red);
        D.spread(sh.world, word.slice(0, k + 1), { xs, y: 960, size: 72, color: L[1] });
        D.img(sh.world, L[2], { x: 540 - L[3] / 2, y: 960 - L[4] / 2, w: L[3], h: L[4] });
      });`,
  },
  {
    id: "end",
    name: "Letters drift apart",
    shots: 1,
    images: [],
    params: [{ key: "word", label: "Word", default: "MARS", max_length: 8 }],
    build: `
      D.theme(stage);
      const [A] = D.shots(tl, stage);
      D.paper(A.bg);
      const letters = D.spread(A.world, LSM.p("word", "MARS"), { xs: [118, 382, 698, 962], y: 960, size: 72, color: D.C.ink });
      const rnd = LSM.rng(17);
      const vel = letters.map((_, i) => [(i < 2 ? -1 : 1) * (20 + rnd() * 50), (rnd() - 0.5) * 170, (rnd() - 0.5) * 60]);
      const dots = [];
      for (let i = 0; i < 8; i++) {
        const el = LSM.h("i", null, { position: "absolute", left: "0px", top: "0px", width: "12px", height: "12px", borderRadius: "50%", background: D.C.ink }, A.world);
        dots.push([el, 200 + rnd() * 680, 600 + rnd() * 760, (rnd() - 0.5) * 70, (rnd() - 0.5) * 70]);
      }
      tl.on((t) => {
        const u = Math.max(0, t - A.t0 - 0.2);
        letters.forEach((el, i) => {
          const v = vel[i];
          el.style.transform = "translate(" + (el.base[0] + v[0] * u).toFixed(1) + "px, " + (el.base[1] + v[1] * u).toFixed(1) + "px) rotate(" + (v[2] * u).toFixed(2) + "deg)";
        });
        dots.forEach((d) => (d[0].style.transform = "translate(" + (d[1] + d[3] * u).toFixed(1) + "px, " + (d[2] + d[4] * u).toFixed(1) + "px)"));
      });
      // Brush strokes cover the cut, then clear; a small pen mark at the very end.
      [[[120, 780], [330, 650], [470, 860], [660, 700]], [[420, 1180], [610, 1060], [760, 1240], [980, 1120]], [[700, 560], [860, 470], [1000, 590]]].forEach((pts, i) =>
        D.stroke(tl, A.world, { pts, width: 30 - i * 4, color: D.C.ink, at: A.t0, dur: 0.07, out: A.t0 + 0.16 + i * 0.04, outDur: 0.12 }),
      );
      D.stroke(tl, A.world, { pts: D.squiggle([440, 1390, 220, 64], 9, 10), width: 7, color: D.C.ink, at: A.t1 - 0.62, dur: 0.42 });`,
  },
];

export function sceneHtml(def: SceneDef, shot: ShotData): string {
  const defaults = Object.fromEntries(def.params.map((p) => [p.key, p.default]));
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${def.name}</title>
    <link rel="stylesheet" href="motion.css" />
    <link rel="stylesheet" href="common.css" />
  </head>
  <body>
    <div class="lsm-stage" id="stage"></div>
    <script>window.SHOT = ${JSON.stringify(shot)}; window.LSM_DEFAULTS = ${JSON.stringify(defaults)};</script>
    <script src="motion.js"></script>
    <script src="common.js"></script>
    <script>
      const D = window.DEMO, S = window.SHOT;
      LSM.scene({
        duration: S.duration,
        fonts: D.fonts,
        images: ${JSON.stringify(def.images)},
        build(tl, stage) {
          ${def.build}
        },
      });
    </script>
  </body>
</html>
`;
}
