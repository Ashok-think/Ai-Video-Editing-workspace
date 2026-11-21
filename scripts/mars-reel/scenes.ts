// Scene sources for the Mars rovers reel. Each entry becomes scenes/<id>/index.html with kit.js,
// its fonts and only the images it uses. Draw code runs inside LayerStage's sandboxed renderer.
import type { SceneParam } from "@layerstage/core";
import { chooseSubshots } from "@layerstage/edits";

export interface SceneSpec {
  id: string;
  name: string;
  start: number;
  duration: number;
  sourceOffset?: number;
  sourceDuration?: number;
  /** Images the scene loads, key -> file name inside the scene folder. */
  files: Record<string, string>;
  /** What the scene uses, recorded in the manifest. */
  technique: string;
  /** Parameters the person can change in the editor; the scene rerenders. */
  params: SceneParam[];
  /** Body of an async setup(img) returning state; runs once after loading. */
  setup?: string;
  /** Body of draw(t, img, st): draws the frame at t seconds (D is the scene length). */
  draw: string;
}
export const FONTS: Record<string, string> = { Serif: "dm-serif-display.ttf", Grotesk: "space-grotesk-bold.ttf" };

export const SCENES: SceneSpec[] = [
  {
    id: "globe",
    name: "Mars globe with five lights",
    start: 0,
    duration: 2.3,
    files: { globe: "PIA00407.jpg" },
    technique: "html+canvas: starfield, globe push-in, orbit line drawn, five lights one per beat, grain",
    params: [
      { key: "accent", label: "Light colour", type: "color", default: "#ffcf8a" },
      { key: "push", label: "Push-in (%)", type: "number", default: 14, min: 0, max: 40, step: 1 },
    ],
    setup: `const r = K.rng(11); return { stars: Array.from({ length: 260 }, () => [r() * K.W, r() * K.H, r() * 1.6 + 0.3, r()]) };`,
    draw: `const c = K.ctx; c.fillStyle = "#020204"; c.fillRect(0, 0, K.W, K.H);
for (const [x, y, s, tw] of st.stars) { c.fillStyle = "rgba(255,255,255," + (0.25 + 0.5 * tw) + ")"; c.fillRect(x, y, s, s); }
const k = K.ease.inOut(t / D); const sc = 1 + (K.p("push", 14) / 100) * k;
const size = 980 * sc; const cx = 540; const cy = 900 - 30 * k;
c.save(); c.translate(cx, cy); c.rotate((-4 + 3 * k) * Math.PI / 180);
c.shadowColor = "rgba(255,140,60,0.35)"; c.shadowBlur = 90;
c.drawImage(img.globe, -size / 2, -size / 2, size, size); c.restore();
// Orbit ring: an ellipse drawn around the planet.
const ring = K.ease.out(K.prog(t, 0.2, 1.4)); const rx = size * 0.66; const ry = size * 0.17;
c.save(); c.translate(cx, cy + size * 0.05); c.rotate(-10 * Math.PI / 180);
c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = 2.5; c.setLineDash([2, 10]);
c.beginPath(); c.ellipse(0, 0, rx, ry, 0, Math.PI * 0.95, Math.PI * 0.95 + Math.PI * 2 * ring); c.stroke(); c.setLineDash([]);
const years = ["1997", "2004", "2004", "2012", "2021"];
for (let i = 0; i < 5; i++) { const a = Math.PI * (1.05 + i * 0.22); const p = K.prog(t, 0.55 + i * 0.22, 0.75 + i * 0.22);
  if (p <= 0) continue; const x = Math.cos(a) * rx; const y = Math.sin(a) * ry;
  K.pin(x, y, 7 + 5 * K.ease.back(p), K.p("accent", "#ffcf8a"), p);
  K.label(years[i], x + 18, y - 26, { size: 30, alpha: p, color: "rgba(255,255,255,0.85)", track: 2 }); }
c.restore();
K.vignette(0.6); K.grain(t, 0.08);`,
  },
  {
    id: "dunes",
    name: "Orbital view with a route",
    start: 2.3,
    duration: 1.16,
    files: { dunes: "PIA24461.jpg" },
    technique: "html+canvas: top-down orbital photo, push and drift, dashed route drawn to a pin, credit label",
    params: [
      { key: "accent", label: "Route colour", type: "color", default: "#ffcf8a" },
      { key: "credit", label: "Credit", type: "text", default: "HIRISE / MRO  ·  NASA/JPL-CALTECH/UARIZONA", max_length: 80 },
    ],
    draw: `const k = K.ease.out(t / D);
K.cover(img.dunes, { scale: 1.08 + 0.08 * k, rot: 90, w: K.H, h: K.W, fx: 0.42, fy: 0.5, dx: -30 * k });
const pts = [[140, 1640], [300, 1380], [520, 1300], [610, 1040], [820, 900], [880, 640]];
K.path(pts, K.ease.inOut(K.prog(t, 0.05, 0.95)), K.p("accent", "#ffcf8a"), 6, [18, 12]);
const p = K.prog(t, 0.75, 1.0); K.pin(880, 640, 10, K.p("accent", "#ffcf8a"), p);
K.label(K.p("credit", ""), 60, 1830, { size: 24, color: "rgba(255,255,255,0.7)", track: 2 });
K.vignette(0.5); K.grain(t, 0.07);`,
  },
  {
    id: "gale",
    name: "Gale crater with a pinned print",
    start: 3.46,
    duration: 1.23,
    files: { gale: "PIA18081.jpg", selfie: "PIA23240.jpg" },
    technique: "html+canvas: top-down orbital push-in, leader line from a pin to a photo print (map-and-card device)",
    params: [{ key: "place", label: "Place label", type: "text", default: "GALE CRATER · FROM ORBIT", max_length: 40 }],
    draw: `const k = K.ease.inOut(t / D);
K.cover(img.gale, { scale: 1.06 + 0.14 * k, fx: 0.5, fy: 0.5 });
const pin = [470, 1010]; const card = [740, 560];
const a = K.ease.out(K.prog(t, 0.1, 0.45)); K.pin(pin[0], pin[1], 9, "#ffffff", a);
K.line(pin[0], pin[1], card[0] - 80, card[1] + 170, K.ease.out(K.prog(t, 0.2, 0.55)), "rgba(255,255,255,0.9)", 3);
const pc = K.ease.back(K.prog(t, 0.35, 0.7));
if (pc > 0) K.print(img.selfie, { x: card[0], y: card[1], w: 300, h: 360, rot: 4, scale: 0.6 + 0.4 * pc, alpha: K.clamp(pc * 2), fy: 0.45 });
K.label(K.p("place", "GALE CRATER"), pin[0] - 10, pin[1] + 48, { size: 30, alpha: a, track: 4, align: "center" });
K.vignette(0.45); K.grain(t, 0.07);`,
  },
  {
    id: "sojourner",
    name: "Sojourner print on a dark desk",
    start: 4.69,
    duration: 0.94,
    files: { photo: "PIA01551.jpg" },
    technique: "html+canvas: photographic print drops onto a lit dark surface, slow push, grain",
    params: [{ key: "caption", label: "Print caption", type: "text", default: "SOJOURNER · ARES VALLIS · 1997", max_length: 60 }],
    setup: `const s = document.createElement("canvas"); s.width = K.W; s.height = K.H; const g = s.getContext("2d");
const r = K.rng(5); g.fillStyle = "#17120e"; g.fillRect(0, 0, K.W, K.H);
for (let i = 0; i < 14000; i++) { g.fillStyle = "rgba(" + (r() < 0.5 ? "0,0,0" : "255,230,200") + "," + r() * 0.06 + ")"; g.fillRect(r() * K.W, r() * K.H, 1 + r() * 2, 1 + r() * 2); }
const l = g.createRadialGradient(560, 820, 80, 560, 820, 1100); l.addColorStop(0, "rgba(255,200,140,0.32)"); l.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = l; g.fillRect(0, 0, K.W, K.H);
return { desk: s };`,
    draw: `const c = K.ctx; const k = K.ease.out(t / D);
c.save(); c.translate(540, 960); c.scale(1 + 0.05 * k, 1 + 0.05 * k); c.translate(-540, -960); c.drawImage(st.desk, 0, 0); c.restore();
const d = K.ease.out5(K.prog(t, 0, 0.35));
K.print(img.photo, { x: 540, y: 860, w: 860, h: 520, rot: -6 + 2 * d, scale: 1.18 - 0.18 * d, lift: 40 - 22 * d, blur: 60 - 25 * d, bottom: 130, label: K.p("caption", ""), labelSize: 30, labelColor: "#3b3128" });
K.vignette(0.55); K.grain(t, 0.09);`,
  },
  {
    id: "spirit",
    name: "Spirit cut-out on ochre paper",
    start: 5.63,
    duration: 0.95,
    files: { rover: "PIA07371.jpg" },
    technique: "html+canvas: cut-out (dark background keyed out at setup) on paper, stepped 12 fps collage motion, ink stamp",
    params: [
      { key: "paper", label: "Paper colour", type: "color", default: "#d9b98a" },
      { key: "stamp", label: "Stamp", type: "text", default: "SPIRIT · GUSEV · 2004", max_length: 40 },
    ],
    setup: `const c = document.createElement("canvas"); c.width = img.rover.width; c.height = img.rover.height; const g = c.getContext("2d");
g.drawImage(img.rover, 0, 0); const d = g.getImageData(0, 0, c.width, c.height); const a = d.data;
for (let i = 0; i < a.length; i += 4) { const y = 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]; if (y < 14) a[i + 3] = 0; else if (y < 26) a[i + 3] = (y - 14) / 12 * 255; }
g.putImageData(d, 0, 0); return { cut: c, paper: K.paperTexture(K.p("paper", "#d9b98a"), 9) };`,
    draw: `const c = K.ctx; c.drawImage(st.paper, 0, 0); const ts = K.step(t, 12); const k = K.ease.out(K.prog(ts, 0, 0.5));
c.save(); c.translate(560, 900); c.rotate((3 - 2 * k) * Math.PI / 180); const s = 0.5 + 0.05 * k + 0.02 * ts;
c.shadowColor = "rgba(40,20,0,0.45)"; c.shadowBlur = 40; c.shadowOffsetY = 26;
c.drawImage(st.cut, -st.cut.width * s / 2, -st.cut.height * s / 2, st.cut.width * s, st.cut.height * s); c.restore();
const sp = K.prog(ts, 0.3, 0.42); if (sp > 0) { c.save(); c.translate(760, 1500); c.rotate(-8 * Math.PI / 180); c.globalAlpha = 0.85 * sp;
  c.strokeStyle = "#a3322a"; c.lineWidth = 5; c.strokeRect(-260, -52, 520, 104);
  K.label(K.p("stamp", ""), 0, 2, { size: 40, color: "#a3322a", align: "center", track: 4 }); c.restore(); }
K.grain(t, 0.06);`,
  },
  {
    id: "opportunity",
    name: "Opportunity prints on light paper",
    start: 6.58,
    duration: 1.11,
    files: { rover: "PIA07372.jpg", plains: "PIA25351.jpg" },
    technique: "html+canvas: two prints land one after another on a light sheet, hand-set rotations, labels",
    params: [{ key: "label", label: "Place label", type: "text", default: "MERIDIANI PLANUM · 2004", max_length: 40 }],
    setup: `return { paper: K.paperTexture("#efebe3", 21) };`,
    draw: `const c = K.ctx; c.drawImage(st.paper, 0, 0); const k = K.ease.out(t / D);
c.save(); c.translate(540, 960); c.scale(1 + 0.04 * k, 1 + 0.04 * k); c.translate(-540, -960);
const a = K.ease.back(K.prog(t, 0, 0.3)); const b = K.ease.back(K.prog(t, 0.22, 0.52));
if (a > 0) K.print(img.rover, { x: 400, y: 640, w: 560, h: 520, rot: -5, scale: 0.7 + 0.3 * a, alpha: K.clamp(a * 2), shadow: 0.3, blur: 30, lift: 14 });
if (b > 0) K.print(img.plains, { x: 660, y: 1220, w: 620, h: 420, rot: 4, scale: 0.7 + 0.3 * b, alpha: K.clamp(b * 2), shadow: 0.3, blur: 30, lift: 14, bottom: 90, label: K.p("label", ""), labelSize: 28 });
c.restore(); K.grain(t, 0.05);`,
  },
  {
    id: "curiosity",
    name: "Curiosity self-portrait, flash in",
    start: 7.69,
    duration: 1.08,
    files: { selfie: "PIA23240.jpg" },
    technique: "html+canvas: full-bleed push-in, two-frame white flash on the cut, corner annotation",
    params: [{ key: "note", label: "Annotation", type: "text", default: "2012 · GALE CRATER", max_length: 40 }],
    draw: `const k = K.ease.out(t / D);
K.cover(img.selfie, { scale: 1.04 + 0.09 * k, fx: 0.55, fy: 0.5 });
K.vignette(0.5); K.label(K.p("note", ""), 70, 1780, { size: 32, track: 4, color: "rgba(255,255,255,0.9)" });
K.grain(t, 0.07); K.flash(t, 0, 0.08);`,
  },
  {
    id: "perseverance",
    name: "Perseverance at Jezero",
    start: 8.77,
    duration: 2.03,
    files: { selfie: "PIA24542.jpg" },
    technique: "html+canvas: full-bleed photo with a slow push that holds through the pause, warm grade, annotation",
    params: [
      { key: "note", label: "Annotation", type: "text", default: "2021 · JEZERO CRATER", max_length: 40 },
      { key: "warmth", label: "Warmth", type: "number", default: 8, min: -30, max: 30, step: 1 },
    ],
    draw: `const k = K.ease.inOut(t / D); const w = K.p("warmth", 8);
K.cover(img.selfie, { scale: 1.02 + 0.12 * k, fx: 0.71, fy: 0.45, filter: "saturate(1.05) sepia(" + Math.max(0, w) / 100 + ")" });
K.vignette(0.55); K.label(K.p("note", ""), 1010, 1780, { size: 32, track: 4, align: "right" });
K.grain(t, 0.07);`,
  },
  {
    id: "planned",
    name: "Tracks with a planning overlay",
    start: 10.8,
    duration: 2.76,
    files: { tracks: "PIA16112.jpg", back: "PIA25171.jpg" },
    technique: "html+canvas: black-and-white wheel tracks, then colour, with an animated HUD route of waypoints and coordinates; internal cut at 1.4 s",
    params: [{ key: "accent", label: "Route colour", type: "color", default: "#ffcf8a" }],
    draw: `const acc = K.p("accent", "#ffcf8a"); const c = K.ctx;
if (t < 1.4) { const k = K.ease.out(t / 1.4); K.cover(img.tracks, { scale: 1.06 + 0.06 * k, fx: 0.42, fy: 0.55, filter: "grayscale(1) contrast(1.1)" }); }
else { const k = K.ease.out((t - 1.4) / (D - 1.4)); K.cover(img.back, { scale: 1.03 + 0.07 * k, fx: 0.55, fy: 0.55 }); }
// HUD: fine grid, then a route of waypoints with coordinates.
c.save(); c.strokeStyle = "rgba(255,255,255,0.12)"; c.lineWidth = 1; for (let x = 0; x <= K.W; x += 90) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, K.H); c.stroke(); } for (let y = 0; y <= K.H; y += 90) { c.beginPath(); c.moveTo(0, y); c.lineTo(K.W, y); c.stroke(); } c.restore();
const pts = [[540, 1760], [500, 1500], [600, 1260], [560, 1020], [700, 800]];
const p = K.ease.inOut(K.prog(t, 0.15, 2.4)); K.path(pts, p, acc, 5, [16, 10]);
pts.forEach(([x, y], i) => { const q = K.prog(p, i / (pts.length - 1) - 0.02, i / (pts.length - 1) + 0.06); if (q <= 0) return;
  K.pin(x, y, 8, acc, q); K.label("WP " + String(i + 1).padStart(2, "0") + "   +" + (i * 3.8).toFixed(1) + " m", x + 34, y, { size: 26, alpha: q, track: 2 }); });
K.label("COMMAND SEQUENCE · SOL PLAN", 60, 120, { size: 26, track: 4, color: "rgba(255,255,255,0.75)" });
K.vignette(0.5); K.grain(t, 0.08);`,
  },
  {
    id: "sunset",
    name: "Blue sunset over Gale",
    start: 13.56,
    duration: 1.13,
    files: { sunset: "PIA19400.jpg" },
    technique: "html+canvas: slow push into the sun, soft bloom from a blurred copy, grain",
    params: [{ key: "bloom", label: "Bloom", type: "number", default: 0.35, min: 0, max: 1, step: 0.05 }],
    draw: `const k = K.ease.inOut(t / D); const o = { scale: 1.05 + 0.1 * k, fx: 0.35, fy: 0.58, filter: "brightness(1.12) contrast(1.06)" };
K.cover(img.sunset, o); const c = K.ctx; c.save(); c.globalCompositeOperation = "screen"; c.globalAlpha = K.p("bloom", 0.35);
K.cover(img.sunset, { ...o, filter: "blur(28px) brightness(1.3)" }); c.restore();
K.vignette(0.55); K.grain(t, 0.08);`,
  },
  {
    id: "home",
    name: "Earth as a point of light",
    start: 14.69,
    duration: 5.31,
    files: { sky: "PIA17936.jpg" },
    technique: "html+canvas: push toward Earth's point of light, hand-drawn circle around it, slow fade for the end card",
    params: [
      { key: "accent", label: "Circle colour", type: "color", default: "#ffcf8a" },
      { key: "push", label: "Push-in (%)", type: "number", default: 22, min: 0, max: 60, step: 1 },
    ],
    setup: `const r = K.rng(77); return { wob: Array.from({ length: 64 }, () => 0.9 + r() * 0.2) };`,
    draw: `const c = K.ctx; const k = K.ease.inOut(K.prog(t, 0, D - 0.6)); const s = 1 + (K.p("push", 22) / 100) * k;
// Earth is at (643, 423) of the 1920x1200 frame; cover() with fx 0.335 places it at x 540, y 677.
const ex = 540; const ey0 = 677;
c.save(); c.translate(ex, ey0); c.scale(s, s); c.translate(-ex, -ey0); K.cover(img.sky, { fx: 0.335, fy: 0.3525, filter: "brightness(1.35) contrast(1.1)" }); c.restore();
// Glow on the point itself so it reads at phone size.
const g = c.createRadialGradient(ex, ey0, 0, ex, ey0, 60); g.addColorStop(0, "rgba(220,235,255,0.55)"); g.addColorStop(1, "rgba(220,235,255,0)"); c.fillStyle = g; c.fillRect(ex - 60, ey0 - 60, 120, 120);
const cp = K.ease.inOut(K.prog(t, 0.45, 1.25)); if (cp > 0) { c.save(); c.strokeStyle = K.p("accent", "#ffcf8a"); c.lineWidth = 4; c.shadowColor = c.strokeStyle; c.shadowBlur = 12; c.beginPath();
  const n = Math.floor(64 * cp); for (let i = 0; i <= n; i++) { const a = -Math.PI * 0.6 + (i / 60) * Math.PI * 2; const rr = 92 * st.wob[i % 64]; const x = ex + Math.cos(a) * rr * 1.15; const y = ey0 + Math.sin(a) * rr; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); c.restore(); }
c.fillStyle = "rgba(0,0,0," + 0.55 * K.ease.inOut(K.prog(t, D - 2.0, D - 0.9)) + ")"; c.fillRect(0, 0, K.W, K.H);
K.vignette(0.6); K.grain(t, 0.08);`,
  },
];

export function sceneHtml(scene: SceneSpec): string {
  const files = JSON.stringify(scene.files);
  const fonts = JSON.stringify(FONTS);
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${scene.name}</title>
<style>html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:#000}canvas{display:block}</style></head>
<body><script>window.K_DEFAULTS = ${JSON.stringify(Object.fromEntries(scene.params.map((p) => [p.key, p.default])))};</script><script src="kit.js"></script><script>
// ${scene.technique}
K.run({
  duration: ${scene.duration},
  files: ${files},
  fonts: ${fonts},
  setup: async (img) => { ${scene.setup ?? "return {};"} },
  draw: (t, img, st) => { t += ${scene.sourceOffset ?? 0}; const D = ${scene.sourceDuration ?? scene.duration}; ${scene.draw} },
});
</script></body></html>
`;
}

const INSERTS: (SceneSpec & { composition: string; relevance: number })[] = [
  {
    id: "landing-map", name: "Mars landing sites from orbit", start: 1.47, duration: 0.83, composition: "annotated archive map", relevance: 0.88,
    files: { map: "PIA24320.jpg" }, technique: "html+canvas: annotated archival map with tracking crop and scan line", params: [],
    draw: `const c=K.ctx; const k=K.ease.out(t/D);
const light=c.createRadialGradient(540,940,120,540,940,1120);
light.addColorStop(0,"#463026"); light.addColorStop(1,"#140e13");
c.fillStyle=light; c.fillRect(0,0,K.W,K.H);
K.print(img.map,{x:540,y:1010,w:882,h:650,rot:-2+2*k,scale:.97+.06*k,lift:24,blur:45});
K.vignette(.38); K.grain(t,.08);`,
  },
  {
    id: "gale-ridge", name: "Mount Sharp ridgeline, Gale Crater", start: 4.03, duration: 0.67, composition: "topographic detail", relevance: 1,
    files: { ridge: "PIA15292.jpg" }, technique: "html+canvas: match the pinned print to a full-frame ridge detail", params: [],
    draw: `const k=K.ease.inOut(t/D);
K.cover(img.ridge,{scale:1.34+.045*k,fx:.52,fy:.46,dx:-12*k,filter:"contrast(1.08)"});
K.vignette(.28); K.grain(t,.045);`,
  },
  {
    id: "descent", name: "Perseverance descent photograph", start: 9.83, duration: 0.97, composition: "archival observation print", relevance: 1,
    files: { photo: "PIA24270.jpg" }, technique: "html+canvas: framed archival photograph with tracking reticle", params: [],
    draw: `const c=K.ctx; const k=K.ease.out(t/D);
K.cover(img.photo,{scale:1.02+.10*k,fx:.55,fy:.49,filter:"brightness(.75) contrast(1.12)"});
K.print(img.photo,{x:540,y:1030,w:830,h:660,rot:2-3*k,scale:.94+.06*k,lift:24,blur:42,fy:.45});
K.vignette(.55); K.grain(t,.08);`,
  },
  {
    id: "tracks-detail", name: "Wheel track detail", start: 11.57, duration: 0.63, composition: "detail crop", relevance: 1,
    files: { wheel: "PIA16112.jpg" }, technique: "html+canvas: hard cut into a monochrome wheel-track detail", params: [],
    draw: `const k=K.ease.inOut(t/D);
K.cover(img.wheel,{scale:1.55+.14*k,fx:.69,fy:.6,dx:-25*k,filter:"grayscale(1) contrast(1.24)"}); K.vignette(.4); K.grain(t,.08);`,
  },
  {
    id: "home-detail", name: "Earth light detail", start: 16.2, duration: 1.53, composition: "night-sky close-up", relevance: 0.92,
    files: { sky: "PIA17936.jpg" }, technique: "html+canvas: tighter crop on Earth with a continuing push", params: [],
    draw: `const c=K.ctx; const k=K.ease.inOut(t/D); const y=695+24*k;
K.cover(img.sky,{scale:1.45+.14*k,fx:.335,fy:.3525,dy:-265+24*k,filter:"brightness(1.42) contrast(1.1)"});
const g=c.createRadialGradient(540,y,0,540,y,64);
g.addColorStop(0,"#ecf6fb"); g.addColorStop(.13,"rgba(220,237,255,.50)"); g.addColorStop(1,"rgba(220,237,255,0)");
c.fillStyle=g; c.fillRect(476,y-64,128,128);
c.strokeStyle="rgba(255,207,138,.65)"; c.lineWidth=3; c.beginPath();
c.arc(540,y,72+8*k,-1,Math.PI*2*K.ease.out(K.prog(t,0,.66))); c.stroke();
K.vignette(.48); K.grain(t,.07);`,
  },
  {
    id: "closing-landscape", name: "Gale Crater closing landscape", start: 17.73, duration: 2.27, composition: "moving landscape end plate", relevance: 0.9,
    files: { mountain: "PIA15292.jpg" }, technique: "html+canvas: moving wide landscape with a warm dusk grade", params: [],
    draw: `const c=K.ctx; const k=K.ease.inOut(t/D);
K.cover(img.mountain,{scale:1.06+.12*k,fx:.52,fy:.60,dx:20-60*k,filter:"saturate(.75) brightness(.62) contrast(1.1)"});
const g=c.createLinearGradient(0,0,0,K.H); g.addColorStop(0,"rgba(20,10,14,.12)"); g.addColorStop(.58,"rgba(15,10,14,.22)"); g.addColorStop(1,"rgba(12,8,10,.82)");
c.fillStyle=g; c.fillRect(0,0,K.W,K.H); K.vignette(.48); K.grain(t,.07);`,
  },
];

export function paceMarsScenes(reference: { cuts_per_minute: number; shot_seconds: number[] }): SceneSpec[] {
  const frame = (seconds: number) => Math.round(seconds * 30);
  const inserts = chooseSubshots(
    INSERTS.map((scene) => ({ ...scene, startFrame: frame(scene.start), endFrame: frame(scene.start + scene.duration) })),
    SCENES.map((scene) => frame(scene.start)).concat(frame(12.2)),
    frame(20), 30, reference,
  );
  return SCENES.flatMap((scene) => {
    const start = frame(scene.start);
    const end = frame(scene.start + scene.duration);
    const within = inserts.filter((insert) => insert.startFrame >= start && insert.endFrame <= end);
    let cursor = start;
    const picture: SceneSpec[] = [];
    const addOriginal = (to: number) => {
      if (to <= cursor) return;
      picture.push({ ...scene, id: cursor === start ? scene.id : `${scene.id}-${cursor}`, start: cursor / 30, duration: (to - cursor) / 30, sourceOffset: (cursor - start) / 30, sourceDuration: scene.duration });
    };
    for (const insert of within) {
      addOriginal(insert.startFrame);
      picture.push({ ...insert, start: insert.startFrame / 30, duration: (insert.endFrame - insert.startFrame) / 30 });
      cursor = insert.endFrame;
    }
    addOriginal(end);
    return picture;
  });
}
