/**
 * Scene sources for "7 AI tools that transform video editing" (Demo A). Each scene is an HTML page using
 * motion kit v2 (window.LSM) plus common.js/common.css; build.ts writes window.SHOT (timing from the speech
 * timeline, the subshot plan and the beat grid) into each page. Original code and drawings; photos are NASA's.
 */
export interface ShotData {
  id: string;
  index: number;
  start: number;
  duration: number;
  total: number;
  cuts: { t: number; kind: string }[];
  beats: number[];
  words: { text: string; start: number; end: number }[];
  marks: Record<string, number>;
  amps: number[];
}

export interface SceneDef {
  id: string;
  name: string;
  images: string[];
  credit?: string;
  /** JS body of build(tl, stage); `D` is window.DEMO, `S` the shot data. */
  build: string;
}

const head = `D.theme(stage);`;
const badge = (n: number, label: string) => `LSM.indexBadge(tl, stage, { n: ${n}, label: ${JSON.stringify(label)}, x: 72, y: 196, at: 0.02, size: 120 });`;

export const SCENES: SceneDef[] = [
  {
    id: "hook",
    name: "Hook: hours to minutes",
    images: [],
    build: `${head}
      LSM.background(tl, stage, { kind: "grid", colors: ["#07080c", "#10131b", "#1b2030"], speed: 1 });
      const world = D.layer(stage); const A = D.layer(world); const B = D.layer(world);
      D.hud(tl, stage);
      LSM.kineticText(tl, A, { text: "Editing used to take", style: "mask-up", at: 0.02, x: 72, y: 470, size: 84, width: 940 });
      const hrs = LSM.kineticText(tl, A, { text: "HOURS.", style: "scale-pop", at: D.mark("hours", 1.1) - 0.1, x: 72, y: 590, size: 245, width: 960 });
      LSM.wordHit(tl, hrs.words[0], { at: D.mark("hours", 1.1), scale: 1.08 });
      const strip = LSM.h("div", null, { position: "absolute", left: "72px", top: "1000px", width: "936px", height: "220px" }, A);
      for (let i = 0; i < 16; i++) {
        const c = LSM.h("div", "tl-clip", { left: (i % 8) * 117 + "px", top: (i < 8 ? 0 : 112) + "px", width: 58 + ((i * 37) % 52) + "px", background: i % 3 ? "rgba(255,255,255,.14)" : "rgba(255,107,91,.6)" }, strip);
        tl.to(c, { start: 0.08 + i * 0.045, dur: 0.3, ease: "back", from: { opacity: 0, y: 30 }, to: { opacity: 1, y: 0 } });
      }
      const cut = D.mark("these", 2.05) - 0.03;
      LSM.transition(tl, { from: A, to: B, at: cut, kind: "whip-up", dur: 0.36 });
      LSM.kineticText(tl, B, { text: "7", style: "scale-pop", at: D.mark("seven", 2.1) - 0.05, x: 60, y: 250, size: 560, width: 600, color: "var(--lsm-accent)" });
      LSM.kineticText(tl, B, { text: "AI TOOLS", style: "slot", at: D.mark("tools", 2.7) - 0.12, x: 72, y: 860, size: 150, width: 960 });
      LSM.kineticText(tl, B, { text: "make it", style: "mask-up", at: D.mark("make", 3.1) - 0.05, x: 76, y: 1050, size: 64, width: 900, color: "rgba(244,246,250,.7)" });
      const min = LSM.kineticText(tl, B, { text: "MINUTES.", style: "slot", at: D.mark("minutes", 3.56) - 0.08, x: 72, y: 1120, size: 170, width: 960, color: "var(--lsm-accent)" });
      LSM.wordHit(tl, min.words[0], { at: D.mark("minutes", 3.56) + 0.05, scale: 1.08 });
      D.camera(tl, world, { shake: [{ start: 0.2, end: cut - 0.05, amp: 4, freq: 9, seed: 5 }] });
      LSM.grain(tl, stage, { amount: 0.035, seed: 1 });`,
  },
  {
    id: "captions",
    name: "1 Auto captions",
    images: [],
    build: `${head}
      LSM.background(tl, stage, { kind: "aurora", colors: ["#07080c", "#1a1640", "#0c2a2a", "#07080c"], speed: 0.6 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(1, "Auto captions")}
      LSM.deviceFrame(tl, world, { kind: "phone", at: 0.0, x: 320, y: 400, width: 440, content(screen) {
        LSM.h("div", null, { position: "absolute", inset: "0", background: "linear-gradient(180deg,#2b2f45,#141726)" }, screen);
        const p = LSM.h("div", null, { position: "absolute", left: "27%", top: "18%", width: "46%", height: "62%" }, screen);
        LSM.h("i", null, { position: "absolute", left: "28%", top: "0", width: "44%", aspectRatio: "1", borderRadius: "50%", background: "linear-gradient(160deg,#e9c2a6,#b98468)" }, p);
        LSM.h("i", null, { position: "absolute", left: "0", top: "36%", width: "100%", height: "70%", borderRadius: "44% 44% 8% 8%", background: "linear-gradient(180deg,#7b61ff,#3d2fa0)" }, p);
      } });
      LSM.captionLine(tl, stage, { words: S.words, style: "karaoke", y: 1040, size: 50, activeColor: "#c6ff3d", zIndex: 25 });
      LSM.callout(tl, stage, { kind: "underline", rect: [250, 1095, 580, 90], at: D.mark("every", 1.6), dur: 0.35, color: "#c6ff3d", stroke: 7 });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 2 });`,
  },
  {
    id: "text-edit",
    name: "2 Edit by editing the text",
    images: [],
    build: `${head}
      LSM.background(tl, stage, { kind: "dots", colors: ["#07080c", "#151a26"], speed: 0.5 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(2, "Edit by text")}
      let cutLine, cutSpan, cutClip;
      LSM.deviceFrame(tl, world, { kind: "window", at: 0.0, x: 70, y: 400, width: 940, height: 900, title: "interview.mp4 \u2014 transcript", content(screen) {
        const wrap = LSM.h("div", "tx-wrap", null, screen);
        LSM.h("div", "tx", null, wrap, "So here is the idea.");
        cutLine = LSM.h("div", "tx", null, wrap);
        cutSpan = LSM.h("span", null, null, cutLine, "Um, you know, basically,");
        LSM.h("div", "tx", null, wrap, "you edit the words,");
        LSM.h("div", "tx", null, wrap, "and the cut follows.");
        LSM.h("div", "ui-label", { top: "430px" }, screen, "TIMELINE");
        const track = LSM.h("div", null, { position: "absolute", left: "48px", right: "48px", top: "480px", height: "110px", display: "flex", gap: "10px" }, screen);
        const tones = ["#7b61ff", "#ff6b5b", "#2bd4a4", "#c6ff3d"];
        [1.2, 1.0, 1.6, 1.1].forEach((g, i) => {
          const c = LSM.h("div", null, { flex: String(g), borderRadius: "14px", background: "linear-gradient(160deg," + LSM.alpha(tones[i], 0.8) + "," + LSM.alpha(tones[i], 0.3) + ")" }, track);
          if (i === 1) cutClip = c;
        });
      } });
      const sel = D.mark("editing", 1.1) - 0.35, del = D.mark("text", 1.6) - 0.05;
      const [lx, ly, lw, lh] = D.posIn(cutSpan, world);
      tl.to(cutSpan, { start: sel, dur: 0.4, ease: "cubicOut", from: { background: "rgba(255,107,91,0)", color: "#e9edf5" }, to: { background: "rgba(255,107,91,0.35)", color: "#ff8f82" } });
      tl.to(cutLine, { start: del, dur: 0.28, ease: "expoOut", from: { height: 66, opacity: 1 }, to: { height: 0, opacity: 0 } });
      tl.to(cutClip, { start: del, dur: 0.28, ease: "expoOut", from: { flexGrow: 1.0, opacity: 1 }, to: { flexGrow: 0.0001, opacity: 0 } });
      LSM.cursor(tl, world, { path: [[0.15, 930, 1460], [sel, lx - 10, ly + lh * 0.6, "expoOut"], [sel + 0.4, lx + lw, ly + lh * 0.6, "cubicInOut"], [S.duration, lx + lw + 40, ly + lh * 0.6 + 120, "cubicInOut"]], clicks: [sel, del] });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 3 });`,
  },
  {
    id: "cutout",
    name: "3 Remove any background",
    images: ["img/PIA00407.jpg"],
    credit: "Image: NASA/JPL/USGS",
    build: `${head}
      LSM.background(tl, stage, { kind: "aurora", colors: ["#07080c", "#3b1d6e", "#0a4a5a", "#07080c"], speed: 0.8 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(3, "Remove background")}
      const swap = D.mark("background", 0.9);
      LSM.card3d(tl, world, { at: 0.0, from: "depth", x: 140, y: 420, width: 800, height: 800, tilt: 5, content(el) {
        const bg = LSM.h("div", null, { position: "absolute", inset: "0", background: "radial-gradient(circle at 50% 42%, #c6ff3d 0%, #2bd4a4 34%, #1b1f4a 76%)" }, el);
        tl.to(bg, { start: swap - 0.1, dur: 0.45, ease: "cubicOut", from: { opacity: 0 }, to: { opacity: 1 } });
        LSM.cutout(tl, el, { src: "img/PIA00407.jpg", at: D.mark("remove", 0.35), dur: 0.85, x: 40, y: 40, width: 720, height: 720, lumaKey: { threshold: 0.07, softness: 0.05 } });
      } });
      LSM.chips(tl, world, { items: ["No green screen", "One click"], x: 140, y: 1250, at: swap + 0.2, each: 0.1, size: 36 });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 4 });`,
  },
  {
    id: "voice",
    name: "4 AI voice in any language",
    images: [],
    build: `${head}
      LSM.background(tl, stage, { kind: "gradient-drift", colors: ["#07080c", "#140f2e", "#07080c"], speed: 0.6 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(4, "AI voice")}
      LSM.kineticText(tl, world, { text: "Any language.", style: "slot", at: D.mark("language", 1.3) - 0.15, x: 72, y: 420, size: 120, width: 960, emphasis: [1], emphasisColor: "var(--lsm-accent)" });
      LSM.waveform(tl, world, { at: 0.0, bars: S.amps.length || 44, seed: 21, amplitudes: S.amps.length ? S.amps : undefined, width: 936, height: 300, playhead: [0.02, S.duration - 0.02], color: "rgba(255,255,255,.22)", playedColor: "#c6ff3d", x: 72, y: 640 });
      LSM.chips(tl, world, { items: ["English", "Espa\u00f1ol", "Fran\u00e7ais", "Deutsch"], x: 72, y: 1040, at: 0.3, each: 0.14, size: 40 });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 5 });`,
  },
  {
    id: "reframe",
    name: "5 Auto reframe for vertical",
    images: ["img/PIA24542.jpg"],
    credit: "Image: NASA/JPL-Caltech/MSSS",
    build: `${head}
      LSM.background(tl, stage, { kind: "grid", colors: ["#07080c", "#10131b", "#1b2030"], speed: 0.5 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(5, "Auto reframe")}
      const rf = LSM.reframe(tl, world, { at: D.mark("reframe", 0.62) - 0.12, dur: 0.9, x: 70, y: 470, width: 940, subject: [57, 16, 30, 80], content(el) {
        const im = LSM.h("img", null, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover" }, el);
        im.src = "img/PIA24542.jpg";
      } });
      LSM.maskReveal(tl, rf, { at: 0.0, dur: 0.45, shape: "split", ease: "expoOut" });
      LSM.chips(tl, world, { items: ["16:9", "9:16"], x: 72, y: 1250, at: D.mark("vertical", 1.22), each: 0.1, size: 40 });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 6 });`,
  },
  {
    id: "broll",
    name: "6 B-roll that finds itself",
    images: ["img/PIA24542.jpg", "img/PIA23240.jpg", "img/PIA07371.jpg", "img/PIA19400.jpg", "img/PIA25351.jpg", "img/PIA24461.jpg"],
    credit: "Images: NASA/JPL-Caltech/MSSS/Cornell/Univ. of Arizona",
    build: `${head}
      LSM.background(tl, stage, { kind: "dots", colors: ["#07080c", "#151a26"], speed: 0.5 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(6, "Smart B-roll")}
      const bar = LSM.h("div", "search", { top: "420px" }, world);
      LSM.h("span", null, { color: "#c6ff3d" }, bar, "\u2315");
      const q = LSM.h("span", null, null, bar);
      tl.to(bar, { start: 0, dur: 0.3, ease: "expoOut", from: { opacity: 0, y: 30 }, to: { opacity: 1, y: 0 } });
      LSM.typeOn(tl, q, { text: "mars rover", at: 0.12, cps: 16, seed: 3 });
      const ids = ["PIA24542", "PIA23240", "PIA07371", "PIA19400", "PIA25351", "PIA24461"];
      const tiles = ids.map((id, i) => {
        const t = LSM.h("div", "tile", { left: 72 + (i % 3) * 318 + "px", top: 590 + Math.floor(i / 3) * 330 + "px", width: "300px", height: "310px" }, world);
        LSM.h("img", null, null, t).src = "img/" + id + ".jpg";
        return t;
      });
      const at = D.mark("finds", 0.9) - 0.25;
      tiles.forEach((t, i) => LSM.maskReveal(tl, t, { at: at + i * 0.06, dur: 0.35, shape: "iris", ease: "expoOut" }));
      const pick = tiles[1], sel = D.mark("itself", 1.3);
      LSM.callout(tl, world, { kind: "box", rect: [390, 590, 300, 310], at: sel, dur: 0.3, color: "#c6ff3d", stroke: 6, pad: 10 });
      tl.set(pick, sel + 0.4, { zIndex: 5 });
      tl.to(pick, { start: sel + 0.42, dur: 0.45, ease: "expoInOut", from: { left: 390, top: 590, width: 300, height: 310 }, to: { left: 72, top: 560, width: 936, height: 760 } });
      tl.to(tiles.filter((t) => t !== pick), { start: sel + 0.42, dur: 0.3, from: { opacity: 1 }, to: { opacity: 0.12 } });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 7 });`,
  },
  {
    id: "beats",
    name: "7 Cuts that land on the beat",
    images: ["img/PIA25171.jpg", "img/PIA16112.jpg", "img/PIA24461.jpg", "img/PIA15292.jpg"],
    credit: "Images: NASA/JPL-Caltech/ASU/MSSS/Univ. of Arizona/ESA/DLR/FU Berlin",
    build: `${head}
      LSM.background(tl, stage, { kind: "grid", colors: ["#07080c", "#10131b", "#1b2030"], speed: 0.8 });
      const world = D.layer(stage);
      D.hud(tl, stage);
      ${badge(7, "Beat-synced cuts")}
      LSM.kineticText(tl, world, { text: "On the beat.", style: "slot", at: D.mark("land", 0.8) - 0.12, x: 72, y: 420, size: 130, width: 960, emphasis: [2], emphasisColor: "var(--lsm-accent)" });
      const track = LSM.h("div", "tl-track", { left: "72px", top: "1180px", width: "936px" }, world);
      const span = S.duration, px = (t) => 20 + (t / span) * 896;
      const colors = ["#c6ff3d", "#7b61ff", "#2bd4a4", "#ff6b5b", "#ffd166"];
      S.beats.forEach((b, i) => {
        const m = LSM.h("div", "tl-beat", { left: px(b) + "px" }, track);
        tl.to(m, { start: Math.max(0, b - 0.2), dur: 0.2, from: { opacity: 0 }, to: { opacity: 1 } });
        const next = i + 1 < S.beats.length ? S.beats[i + 1] : span;
        const c = LSM.h("div", "tl-clip", { left: px(b) + 3 + "px", width: Math.max(10, px(next) - px(b) - 6) + "px", background: colors[i % 5] }, track);
        tl.to(c, { start: b, dur: 0.18, ease: "back", from: { opacity: 0, y: -40 }, to: { opacity: 1, y: 0 } });
      });
      const headEl = LSM.h("div", "tl-head", { left: "20px" }, track);
      tl.keys(headEl, "x", [[0, 0], [span, 896, "linear"]]);
      const frame = LSM.h("div", "tile", { left: "72px", top: "640px", width: "936px", height: "480px" }, world);
      const imgs = ["PIA25171", "PIA16112", "PIA24461", "PIA15292"].map((id, i) => {
        const im = LSM.h("img", null, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover", opacity: i === 0 ? "1" : "0" }, frame);
        im.src = "img/" + id + ".jpg";
        return im;
      });
      S.beats.forEach((b, i) => imgs.forEach((im, k) => tl.set(im, b, { opacity: k === (i + 1) % imgs.length ? 1 : 0 })));
      LSM.beatPulse(tl, frame, { beats: S.beats, amount: 0.035, glow: 0, decay: 0.2 });
      D.camera(tl, world);
      LSM.grain(tl, stage, { amount: 0.035, seed: 8 });`,
  },
  {
    id: "cta",
    name: "CTA: now you just direct",
    images: [],
    build: `${head}
      LSM.background(tl, stage, { kind: "aurora", colors: ["#07080c", "#2a1a66", "#0b3b2e", "#07080c"], speed: 0.7 });
      const world = D.layer(stage); const A = D.layer(world); const B = D.layer(world);
      D.hud(tl, stage);
      LSM.kineticText(tl, A, { text: "Now you just", style: "mask-up", at: 0.0, x: 72, y: 640, size: 110, width: 960 });
      const dir = LSM.kineticText(tl, A, { text: "DIRECT.", style: "scale-pop", at: D.mark("direct", 0.4) - 0.08, x: 72, y: 780, size: 240, width: 960, color: "var(--lsm-accent)" });
      LSM.wordHit(tl, dir.words[0], { at: D.mark("direct", 0.4), scale: 1.1 });
      const st = D.mark("stinger", 1.22);
      LSM.transition(tl, { from: A, to: B, at: st, kind: "zoom-through", dur: 0.4 });
      const lock = LSM.kineticText(tl, B, { text: "LayerStage", style: "slot", at: st, x: 60, y: 700, size: 160, width: 960, align: "center" });
      LSM.kineticText(tl, B, { text: "AI Creative Studio", style: "blur-in", at: st + 0.25, x: 60, y: 890, size: 64, width: 960, align: "center", color: "rgba(244,246,250,.72)" });
      LSM.chips(tl, B, { items: ["Captions", "Voice", "Reframe", "B-roll", "Beat cuts"], x: 72, y: 1040, at: st + 0.5, each: 0.08, size: 32 });
      LSM.lightSweep(tl, lock, { at: st + 0.8, dur: 0.8, angle: 20, color: "rgba(255,255,255,.35)" });
      D.camera(tl, world, { punches: [{ at: D.mark("direct", 0.4), scale: 1.04, dur: 0.4 }, { at: st, scale: 1.05, dur: 0.5 }] });
      LSM.grain(tl, stage, { amount: 0.035, seed: 9 });`,
  },
];

export function sceneHtml(def: SceneDef, shot: ShotData): string {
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
    <script>window.SHOT = ${JSON.stringify(shot)}; window.LSM_DEFAULTS = { accent: "#c6ff3d" };</script>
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
          ${def.credit ? `D.credit(stage, ${JSON.stringify(def.credit)});` : ""}
        },
      });
    </script>
  </body>
</html>
`;
}
