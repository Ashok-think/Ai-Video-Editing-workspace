/*
 * Shared helpers for the Demo C scenes ("far from home"). Original code on LayerStage motion kit v2 (window.LSM).
 * window.SHOT is written by build.ts:
 *   { id, start, duration, total, shots: [{ i, t0, t1, cam: { kind, zoom, pan, drift } }] }
 * Shot times are seconds from the start of this scene. Every frame is a pure function of t.
 */
(function () {
  const S = window.SHOT;
  const D = (window.DEMO = { S });
  const h = LSM.h;
  const C = (D.C = { paper: "#d8d5d8", ink: "#1a1619", grey: "#9c9799", greyDark: "#5a4e50", red: "#cd3318", deep: "#6e1a0c", amber: "#db8620", cream: "#f6dca0", cyan: "#46e3f2", blue: "#2346d8" });
  D.fonts = [
    { family: "Poppins", url: "fonts/poppins-bold.ttf", weight: 700 },
    { family: "Barlow Condensed", url: "fonts/barlow-condensed-extrabold.ttf", weight: 800 },
    { family: "Press Start 2P", url: "fonts/press-start-2p.ttf", weight: 400 },
    { family: "Caveat", url: "fonts/caveat-bold.ttf", weight: 700 },
  ];
  let uid = 0;
  D.id = (p) => `${p}-${S.id}-${++uid}`;

  D.theme = (stage) => {
    stage.style.setProperty("--lsm-font-display", "'Poppins', sans-serif");
    stage.style.setProperty("--lsm-font-body", "'Poppins', sans-serif");
    stage.style.setProperty("--lsm-fg", C.ink);
    stage.style.setProperty("--lsm-bg", C.ink);
    stage.style.background = C.ink;
  };
  D.layer = (parent, style) => h("div", "lsm-layer", style || null, parent);

  /** One group per shot of this scene: fixed background, camera layer, fixed top layer; visible only during its shot. */
  D.shots = (tl, stage) =>
    S.shots.map((s, k) => {
      const root = D.layer(stage);
      const bg = D.layer(root);
      const world = D.layer(root);
      const top = D.layer(root);
      if (k > 0) {
        tl.set(root, 0, { opacity: 0 });
        tl.set(root, s.t0, { opacity: 1 });
      }
      if (s.t1 < S.duration - 1e-6) tl.set(root, s.t1, { opacity: 0 });
      D.camera(tl, world, s);
      return { s, root, bg, world, top, t0: s.t0, t1: s.t1, d: s.t1 - s.t0 };
    });

  /** The shot's camera move, linear over the shot: push-in, pull-out (zoom per second), pans and a sideways drift (share of the width per second). */
  D.camera = (tl, el, s) => {
    const c = s.cam || { kind: "static" };
    const d = s.t1 - s.t0;
    const a = { x: 0, y: 0, scale: 1 };
    const b = { x: 0, y: 0, scale: 1 };
    if (c.kind === "push-in") b.scale = 1 + c.zoom * d;
    if (c.kind === "pull-out") a.scale = 1 + c.zoom * d;
    if (c.kind === "pan-left" || c.kind === "pan-right") {
      // pan-left: the content moves right.
      const v = (c.kind === "pan-left" ? 1 : -1) * c.pan * LSM.W * d;
      a.x = -v / 2;
      b.x = v / 2;
    }
    if (c.drift) {
      const v = c.drift * LSM.W * d;
      a.x -= v / 2;
      b.x += v / 2;
    }
    LSM.camera(tl, el, { keys: [[0, a], [s.t0, a], [s.t1, b, "linear"]] });
  };

  D.paper = (el, v = 1) => {
    el.style.background = `radial-gradient(ellipse 82% 62% at 50% 47%, #e4e1e4 0%, ${C.paper} 56%, ${v > 1 ? "#a8a4a7" : "#c6c2c5"} 100%)`;
    return el;
  };
  D.inkBg = (el) => {
    el.style.background = `radial-gradient(ellipse 80% 60% at 50% 48%, #231e22 0%, ${C.ink} 62%, #141114 100%)`;
    return el;
  };
  D.flat = (el, colour) => {
    el.style.background = colour;
    return el;
  };
  /** Darkens the frame edges (lens vignette), fixed to the frame. */
  D.vignette = (parent, a) => h("div", "lsm-layer", { background: `radial-gradient(ellipse 70% 56% at 50% 48%, rgba(26,22,25,0) 38%, rgba(26,22,25,${a}) 100%)` }, parent);

  /** A line of words; the top-left of its box at (x, y). Returns the element with .words. */
  D.line = (parent, o) => {
    const el = h("div", "dc-line", { left: o.x, top: o.y, fontSize: o.size, color: o.color || C.ink, lineHeight: String(o.lh ?? 1.15), letterSpacing: `${o.ls ?? -0.01}em` }, parent);
    if (o.font) el.style.fontFamily = o.font;
    if (o.weight) el.style.fontWeight = String(o.weight);
    if (o.width != null) el.style.width = `${o.width}px`;
    if (o.align) el.style.textAlign = o.align;
    const words = [];
    String(o.text)
      .split("\n")
      .forEach((line, li) => {
        if (li) h("br", null, null, el);
        const parts = line.split(/\s+/).filter(Boolean);
        parts.forEach((w, j) => {
          words.push(h("span", "dc-word", null, el, w));
          if (j < parts.length - 1) el.appendChild(document.createTextNode(" "));
        });
      });
    el.words = words;
    return el;
  };

  /** Shows a line's words one by one at `times`; an optional bar cursor follows the last word shown. */
  D.typeWords = (tl, line, o) => {
    const words = line.words;
    const times = o.times || words.map((_, i) => o.at + i * (o.each ?? 0.12));
    words.forEach((w, i) => {
      tl.set(w, 0, { opacity: 0 });
      tl.set(w, times[i], { opacity: 1 });
    });
    if (o.cursor) D.cursor(tl, line, words, times, o.cursor);
    return times;
  };

  /** Bar cursor after the last visible item (words or characters); blinks once typing stops. */
  D.cursor = (tl, line, items, times, c) => {
    const bar = h("i", "dc-cursor", { background: c.color || "#ffffff" }, line);
    const size = parseFloat(line.style.fontSize);
    const end = times[times.length - 1];
    const from = c.from ?? times[0] - 0.02;
    let spots = null;
    tl.on((t) => {
      if (!spots) spots = items.map((w) => [w.offsetLeft + w.offsetWidth, w.offsetTop, w.offsetHeight]);
      let n = 0;
      while (n < times.length && times[n] <= t + 1e-6) n++;
      const s = n > 0 ? spots[n - 1] : [items[0].offsetLeft, spots[0][1], spots[0][2]];
      const typing = t <= end + 0.04;
      const on = t <= end + 0.3 || Math.floor((t - end) * 2.4) % 2 === 0;
      // While typing a wide block, then a thin bar after a gap.
      const w = typing && c.block ? size * 0.62 : Math.max(5, size * (c.width ?? 0.1));
      const gap = typing && c.block ? size * 0.06 : size * (c.gap ?? 0.32);
      bar.style.transform = `translate(${LSM.clamp(s[0] + gap, -9999, 9999).toFixed(1)}px, ${(s[1] + s[2] * 0.16).toFixed(1)}px)`;
      bar.style.width = `${w.toFixed(1)}px`;
      bar.style.height = `${(s[2] * 0.7).toFixed(1)}px`;
      bar.style.opacity = t < from || (c.until != null && t >= c.until) ? "0" : on ? "1" : "0";
    });
    return bar;
  };

  /** A word typed character by character (cps), with a block cursor while typing and a bar after. */
  D.typeChars = (tl, parent, o) => {
    const el = h("div", "dc-line", { left: o.x, top: o.y, fontSize: o.size, color: o.color || C.paper, lineHeight: "1.15", letterSpacing: `${o.ls ?? -0.015}em` }, parent);
    const chars = Array.from(String(o.text)).map((ch) => h("span", "dc-char dc-word", null, el, ch));
    const times = chars.map((_, i) => o.at + i / (o.cps || 20));
    chars.forEach((c, i) => {
      tl.set(c, 0, { opacity: 0 });
      tl.set(c, times[i], { opacity: 1 });
    });
    if (o.cursor !== false) D.cursor(tl, el, chars, times, Object.assign({ block: true, color: "#ffffff" }, o.cursor || {}));
    el.chars = chars;
    return el;
  };

  /** Dashed baseline and x-height guides for a line, measured from the loaded font; placed in the line's parent. */
  D.guides = (parent, line, o) => {
    o = o || {};
    const size = parseFloat(line.style.fontSize);
    const probe = h("span", null, { display: "inline-block", width: "0px", height: "0px", verticalAlign: "baseline" }, line);
    const base = line.offsetTop + probe.offsetTop;
    probe.remove();
    const g = document.createElement("canvas").getContext("2d");
    g.font = `700 ${size}px Poppins`;
    const xh = g.measureText("x").actualBoundingBoxAscent;
    return [base + 6, base - xh - 6].map((y) => h("div", "dc-dash", { top: y, left: o.x0 ?? -60, width: o.w ?? 1200, borderTopColor: o.color || C.ink }, parent));
  };

  /** A bar that sweeps across: grows in from the right edge, then leaves to the left. */
  D.bar = (tl, parent, o) => {
    const el = h("div", "dc-bar", { top: o.y ?? 0, height: o.h ?? LSM.H, background: o.color || C.ink, zIndex: 40 }, parent);
    const a = o.at;
    const d = o.dur;
    const k = o.hold ?? 0.5;
    tl.keys(el, "clipInset", [[0, [0, 0, 0, 100]], [a, [0, 0, 0, 100]], [a + d * k, [0, 0, 0, 0], "quadOut"], [a + d, [0, o.leave === false ? 0 : 100, 0, 0], "quadIn"]]);
    return el;
  };

  /** A full-frame colour for a few frames (no fade). */
  D.flashFrame = (tl, parent, at, dur, colour) => {
    const el = h("div", "lsm-layer", { background: colour, zIndex: 50 }, parent);
    tl.set(el, 0, { opacity: 0 });
    tl.set(el, at, { opacity: 1 });
    tl.set(el, at + dur, { opacity: 0 });
    return el;
  };

  /** A full-frame SVG for drawn marks. */
  D.svg = (parent, z) => {
    const svg = LSM.svg("svg", { class: "dc-svg", width: LSM.W, height: LSM.H, viewBox: `0 0 ${LSM.W} ${LSM.H}` }, parent);
    if (z != null) svg.style.zIndex = String(z);
    return svg;
  };
  const smooth = (pts, closed) => {
    const n = pts.length;
    if (closed) {
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let d = `M${mid(pts[n - 1], pts[0]).map((v) => v.toFixed(1)).join(" ")}`;
      for (let i = 0; i < n; i++) {
        const m = mid(pts[i], pts[(i + 1) % n]);
        d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`;
      }
      return `${d} Z`;
    }
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < n - 1; i++) d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${((pts[i][0] + pts[i + 1][0]) / 2).toFixed(1)} ${((pts[i][1] + pts[i + 1][1]) / 2).toFixed(1)}`;
    return `${d} L${pts[n - 1][0].toFixed(1)} ${pts[n - 1][1].toFixed(1)}`;
  };
  D.smooth = smooth;

  /** A pen or brush stroke along points that draws on between at and at + dur; optional fade out. */
  D.stroke = (tl, parent, o) => {
    const svg = D.svg(parent, o.z ?? 30);
    const p = LSM.svg("path", { d: o.d || smooth(o.pts, false), pathLength: 1, fill: "none", stroke: o.color || C.ink, "stroke-width": o.width || 6, "stroke-linecap": "round", "stroke-linejoin": "round" }, svg);
    p.style.strokeDasharray = "1 1";
    if (o.opacity != null) p.style.opacity = String(o.opacity);
    tl.set(p, 0, { strokeDashoffset: 1 });
    tl.to(p, { start: o.at, dur: o.dur, ease: o.ease || "cubicOut", from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 } });
    if (o.out != null) tl.to(svg, { start: o.out, dur: o.outDur ?? 0.15, ease: "linear", from: { opacity: 1 }, to: { opacity: 0 } });
    return svg;
  };

  /** Seeded handwriting-like squiggle inside a box [x, y, w, h]. */
  D.squiggle = (box, seed, n) => {
    const rnd = LSM.rng(seed);
    const pts = [];
    for (let i = 0; i < (n || 9); i++) {
      const u = i / ((n || 9) - 1);
      pts.push([box[0] + u * box[2] + (rnd() - 0.5) * box[2] * 0.12, box[1] + box[3] * (0.5 + (i % 2 ? -0.5 : 0.5) * (0.4 + rnd() * 0.6))]);
    }
    return pts;
  };

  /** A four-point sparkle (SVG) centred at (x, y); fill is a colour or [from, to] for a gradient. Returns a wrapper div. */
  D.sparkle = (parent, o) => {
    const s = o.size;
    const wrap = h("div", null, { position: "absolute", left: o.x - s / 2, top: o.y - s / 2, width: s, height: s }, parent);
    const svg = LSM.svg("svg", { width: s, height: s, viewBox: "-1 -1 2 2" }, wrap);
    svg.style.overflow = "visible";
    let fill = o.fill || C.red;
    if (Array.isArray(fill)) {
      const id = D.id("spk");
      const defs = LSM.svg("defs", {}, svg);
      const gr = LSM.svg("radialGradient", { id, cx: "0", cy: "0", r: "1", gradientUnits: "userSpaceOnUse" }, defs);
      LSM.svg("stop", { offset: "0.15", "stop-color": fill[0] }, gr);
      LSM.svg("stop", { offset: "1", "stop-color": fill[1] }, gr);
      fill = `url(#${id})`;
    }
    const k = o.pinch ?? 0.16;
    LSM.svg("path", { d: `M0 -1 C${k} -${k} ${k} -${k} 1 0 C${k} ${k} ${k} ${k} 0 1 C-${k} ${k} -${k} ${k} -1 0 C-${k} -${k} -${k} -${k} 0 -1 Z`, fill }, svg);
    return wrap;
  };

  /** An ink splat: a seeded organic blob with droplets, centred at (x, y). */
  D.blob = (parent, o) => {
    const rnd = LSM.rng(o.seed || 1);
    const r = o.r;
    const svg = D.svg(parent, o.z ?? 20);
    const n = 13;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (0.72 + rnd() * 0.5);
      pts.push([o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr * (0.8 + rnd() * 0.3)]);
    }
    LSM.svg("path", { d: smooth(pts, true), fill: o.color || C.ink }, svg);
    for (let i = 0; i < 4; i++) {
      const a = rnd() * Math.PI * 2;
      const dd = r * (1.25 + rnd() * 0.7);
      LSM.svg("circle", { cx: (o.x + Math.cos(a) * dd).toFixed(1), cy: (o.y + Math.sin(a) * dd).toFixed(1), r: (r * (0.06 + rnd() * 0.1)).toFixed(1), fill: o.color || C.ink }, svg);
    }
    svg.style.transformOrigin = `${o.x}px ${o.y}px`;
    return svg;
  };

  /** An image placed at (x, y) with size w x h; pixel art keeps hard edges. */
  D.img = (parent, src, o) => {
    const el = h("img", o.pixel === false ? "dc-img" : "dc-img dc-px", { left: o.x, top: o.y, width: o.w, height: o.h ?? o.w }, parent);
    el.src = src;
    if (o.z != null) el.style.zIndex = String(o.z);
    return el;
  };

  /** Thin streaks crossing the frame right to left between at and at + dur. */
  D.speed = (tl, parent, o) => {
    const rnd = LSM.rng(o.seed || 3);
    for (let i = 0; i < o.n; i++) {
      const y = o.y0 + rnd() * (o.y1 - o.y0);
      const len = 180 + rnd() * 380;
      const el = h("div", "dc-speed", { top: y, width: len, height: 3 + Math.round(rnd() * 4), background: o.color || C.red, zIndex: 35 }, parent);
      const s = o.at + rnd() * o.dur * 0.55;
      tl.to(el, { start: s, dur: o.dur * 0.45, ease: "linear", from: { x: LSM.W + 40 }, to: { x: -len - 40 } });
    }
  };

  /** Stop-motion time: holds each pose for 1/fps s. */
  D.step = (t, fps) => Math.floor(t * (fps || 12) + 1e-6) / (fps || 12);

  /**
   * Objects on a ring around (cx, cy), rotating `speed` deg/s in stop-motion steps, each wobbling; an optional
   * scatter flings them outward from `scatter.at`. Items: [{ src, w, h }]. Returns the elements.
   */
  D.ring = (tl, parent, o) => {
    const els = o.items.map((it) => {
      const el = h("img", "dc-img dc-px", { width: it.w, height: it.h || it.w }, parent);
      el.src = it.src;
      return el;
    });
    const rnd = LSM.rng(o.seed || 5);
    const spin = o.items.map(() => (rnd() - 0.5) * 2);
    tl.on((t) => {
      const tt = o.step ? D.step(t, o.step) : t;
      els.forEach((el, i) => {
        const it = o.items[i];
        const ang = ((i / els.length) * 360 + (o.phase || 0) + tt * o.speed) * (Math.PI / 180);
        let r = o.r + Math.sin(tt * 5 + i * 2.1) * (o.bob ?? 10);
        let rot = Math.sin(tt * 4 + i * 1.7) * (o.wobble ?? 8);
        let sc = 1;
        if (o.scatter && tt > o.scatter.at) {
          const k = LSM.tween(tt, o.scatter.at, o.scatter.dur, "cubicIn");
          r += o.scatter.dist * k;
          rot += 220 * k * spin[i];
          sc = 1 + 0.25 * k;
        }
        const x = o.cx + Math.cos(ang) * r - it.w / 2;
        const y = o.cy + Math.sin(ang) * r - (it.h || it.w) / 2;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      });
    });
    return els;
  };

  /** Letters of a word spread across the frame width at centres xs, vertical centre y. Returns the letter elements. */
  D.spread = (parent, word, o) =>
    Array.from(word).map((ch, i) => {
      const el = h("div", "dc-line", { left: 0, top: 0, fontSize: o.size, color: o.color || C.ink, lineHeight: "1", letterSpacing: "0" }, parent, ch);
      el.style.transform = `translate(${(o.xs[i] - el.offsetWidth / 2).toFixed(1)}px, ${(o.y - el.offsetHeight / 2).toFixed(1)}px)`;
      el.base = [o.xs[i] - el.offsetWidth / 2, o.y - el.offsetHeight / 2];
      return el;
    });
})();
