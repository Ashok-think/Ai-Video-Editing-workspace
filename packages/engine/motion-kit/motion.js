/*
 * LayerStage motion kit v2 (window.LSM).
 * Original code written for LayerStage; no third-party code.
 *
 * A deterministic motion vocabulary for HTML creative scenes. LayerStage's
 * scene renderer awaits window.layerstage.ready, then calls
 * window.layerstage.seek(t) once per frame, in any order. Every frame is a pure
 * function of t: nothing here reads the clock, uses unseeded randomness or relies
 * on CSS transitions or animations. All motion is computed in seek and written
 * as inline styles and CSS variables.
 *
 * Usage (inside a scene folder that holds a copy of motion.js and motion.css):
 *   LSM.scene({ duration: 6, fonts: [{ family, url, weight }], images: [url],
 *     build(tl, stage) { LSM.kineticText(tl, stage, { text: "Hello", at: 0.2 }); } });
 */
(function (root) {
  "use strict";
  const LSM = {};
  root.LSM = LSM;
  LSM.version = 2;
  LSM.W = 1080;
  LSM.H = 1920;
  LSM.images = {};
  LSM.stage = null;

  // ---------------------------------------------------------------- parameters
  let hashCache = null;
  function hashParams() {
    if (hashCache) return hashCache;
    let out = {};
    try {
      const hash = (root.location && root.location.hash) || "";
      const m = hash.match(/#params=(.*)$/);
      if (m) out = JSON.parse(decodeURIComponent(m[1]) || "{}");
    } catch (e) {
      out = {};
    }
    hashCache = out && typeof out === "object" && !Array.isArray(out) ? out : {};
    return hashCache;
  }
  /** Parameters LayerStage passed in #params=, merged over window.LSM_DEFAULTS. */
  Object.defineProperty(LSM, "params", {
    enumerable: true,
    get: () => Object.assign({}, root.LSM_DEFAULTS || {}, hashParams()),
  });
  /** One parameter: the passed value, else window.LSM_DEFAULTS[key], else fallback. */
  LSM.p = function (key, fallback) {
    const passed = hashParams();
    if (passed[key] !== undefined) return passed[key];
    const d = root.LSM_DEFAULTS;
    if (d && d[key] !== undefined) return d[key];
    return fallback;
  };

  // ---------------------------------------------------------------- math
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
  const num = (v, fallback) => (typeof v === "number" && isFinite(v) ? v : fallback);
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const px = (v) => (typeof v === "number" ? `${v}px` : String(v));
  LSM.clamp = clamp;
  LSM.lerp = lerp;
  LSM.prog = prog;
  LSM.smoothstep = (a, b, x) => {
    const k = prog(x, a, b);
    return k * k * (3 - 2 * k);
  };
  /** Seeded generator (mulberry32): the same seed always gives the same sequence. */
  LSM.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  function hash01(i, seed) {
    let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((seed | 0) + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 13;
    h = Math.imul(h, 0x27d4eb2f);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  /** Smooth 1D value noise in [-1, 1]; octaves > 1 adds finer detail. */
  LSM.noise = function (x, seed = 0, octaves = 1) {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
      const xi = x * f;
      const i = Math.floor(xi);
      const k = xi - i;
      const s = k * k * (3 - 2 * k);
      sum += amp * (lerp(hash01(i, seed + o * 131), hash01(i + 1, seed + o * 131), s) * 2 - 1);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };

  // ---------------------------------------------------------------- colour
  const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0], red: [255, 0, 0, 1] };
  const colorCache = new Map();
  function parseColor(c) {
    if (Array.isArray(c)) return c;
    if (typeof c !== "string") return null;
    const s = c.trim().toLowerCase();
    if (colorCache.has(s)) return colorCache.get(s);
    let out = null;
    if (s[0] === "#") {
      let hx = s.slice(1);
      if (hx.length === 3 || hx.length === 4) hx = hx.split("").map((ch) => ch + ch).join("");
      if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(hx)) {
        out = [parseInt(hx.slice(0, 2), 16), parseInt(hx.slice(2, 4), 16), parseInt(hx.slice(4, 6), 16), hx.length === 8 ? parseInt(hx.slice(6, 8), 16) / 255 : 1];
      }
    } else if (NAMED[s]) {
      out = NAMED[s];
    } else {
      const m = s.match(/^rgba?\(([^)]+)\)$/);
      if (m) {
        const parts = m[1].split(/[\s,/]+/).filter(Boolean);
        if (parts.length >= 3) {
          const ch = (p, max) => (p.endsWith("%") ? (parseFloat(p) / 100) * max : parseFloat(p));
          out = [ch(parts[0], 255), ch(parts[1], 255), ch(parts[2], 255), parts.length > 3 ? ch(parts[3], 1) : 1];
          if (out.some((v) => !isFinite(v))) out = null;
        }
      }
    }
    colorCache.set(s, out);
    return out;
  }
  const fmtColor = (c) => `rgba(${Math.round(clamp(c[0], 0, 255))}, ${Math.round(clamp(c[1], 0, 255))}, ${Math.round(clamp(c[2], 0, 255))}, ${r3(clamp(c[3]))})`;
  const mixParsed = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
  /** Mixes two colours (hex, rgb() or rgba()) by k in [0, 1]; returns an rgba() string. */
  LSM.mix = function (a, b, k) {
    const A = parseColor(a);
    const B = parseColor(b);
    if (!A || !B) return k < 0.5 ? a : b;
    return fmtColor(mixParsed(A, B, k));
  };
  /** The colour with a new alpha. */
  LSM.alpha = function (c, alpha) {
    const A = parseColor(c);
    return A ? fmtColor([A[0], A[1], A[2], alpha]) : c;
  };
  LSM.parseColor = parseColor;

  // ---------------------------------------------------------------- easing
  const E = {};
  E.linear = (x) => x;
  const powIn = (p) => (x) => Math.pow(x, p);
  const powOut = (p) => (x) => 1 - Math.pow(1 - x, p);
  const powInOut = (p) => (x) => (x < 0.5 ? Math.pow(2 * x, p) / 2 : 1 - Math.pow(2 - 2 * x, p) / 2);
  [["quad", 2], ["cubic", 3], ["quart", 4], ["quint", 5]].forEach(([name, p]) => {
    E[name + "In"] = powIn(p);
    E[name + "Out"] = powOut(p);
    E[name + "InOut"] = powInOut(p);
  });
  // Exponential, rescaled so it starts at exactly 0 and ends at exactly 1.
  E.expoIn = (x) => (Math.pow(2, 10 * x) - 1) / 1023;
  E.expoOut = (x) => 1 - E.expoIn(1 - x);
  E.expoInOut = (x) => (x < 0.5 ? E.expoIn(2 * x) / 2 : 1 - E.expoIn(2 - 2 * x) / 2);
  E.circIn = (x) => 1 - Math.sqrt(1 - clamp(x) * clamp(x));
  E.circOut = (x) => Math.sqrt(1 - (clamp(x) - 1) * (clamp(x) - 1));
  E.circInOut = (x) => (x < 0.5 ? E.circIn(2 * x) / 2 : 0.5 + E.circOut(2 * x - 1) / 2);
  E.sineIn = (x) => 1 - Math.cos((x * Math.PI) / 2);
  E.sineOut = (x) => Math.sin((x * Math.PI) / 2);
  E.sineInOut = (x) => (1 - Math.cos(x * Math.PI)) / 2;
  E.in = E.cubicIn;
  E.out = E.cubicOut;
  E.inOut = E.cubicInOut;
  /** Ease-out that overshoots the target by an amount set by `overshoot`, then settles. */
  E.back = function (overshoot = 1.7) {
    const s = overshoot;
    return (x) => {
      const u = x - 1;
      return 1 + (s + 1) * u * u * u + s * u * u;
    };
  };
  E.backIn = function (overshoot = 1.7) {
    const s = overshoot;
    return (x) => (s + 1) * x * x * x - s * x * x;
  };
  E.backInOut = function (overshoot = 1.7) {
    const i = E.backIn(overshoot);
    return (x) => (x < 0.5 ? i(2 * x) / 2 : 1 - i(2 - 2 * x) / 2);
  };
  /** Decaying oscillation that ends exactly on the target. */
  E.elastic = function (bounces = 3, decay = 6) {
    const w = Math.PI * 2 * bounces;
    return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-decay * x) * (1 - x) * Math.cos(w * x));
  };
  /**
   * Closed-form damped spring (no stepped state). The tween's duration is the
   * spring's settle time: progress u in [0, 1] maps to physical time u * settle.
   */
  E.spring = function (o) {
    o = o || {};
    const k = num(o.stiffness, 170);
    const c = num(o.damping, 18);
    const m = num(o.mass, 1);
    const v0 = num(o.velocity, 0);
    const w0 = Math.sqrt(k / m);
    const zeta = c / (2 * Math.sqrt(k * m));
    let pos;
    let rate;
    if (Math.abs(zeta - 1) < 1e-6) {
      pos = (s) => 1 - Math.exp(-w0 * s) * (1 + (w0 - v0) * s);
      rate = w0;
    } else if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      const B = (zeta * w0 - v0) / wd;
      pos = (s) => 1 - Math.exp(-zeta * w0 * s) * (Math.cos(wd * s) + B * Math.sin(wd * s));
      rate = zeta * w0;
    } else {
      const root2 = Math.sqrt(zeta * zeta - 1);
      const a1 = -w0 * (zeta - root2);
      const a2 = -w0 * (zeta + root2);
      const C1 = (-v0 - a2) / (a1 - a2);
      const C2 = 1 - C1;
      pos = (s) => 1 - (C1 * Math.exp(a1 * s) + C2 * Math.exp(a2 * s));
      rate = -a1;
    }
    const settle = Math.log(1000) / rate;
    const end = pos(settle);
    const f = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : pos(x * settle) + (1 - end) * x);
    f.settle = settle;
    return f;
  };
  /** n equal jumps. */
  E.steps = function (n = 4) {
    const s = Math.max(1, Math.round(n));
    return (x) => (x >= 1 ? 1 : Math.floor(x * s) / s);
  };
  /** CSS-style cubic Bézier timing curve through (0,0), (x1,y1), (x2,y2), (1,1). */
  E.cubicBezier = function (x1, y1, x2, y2) {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;
    const sx = (s) => ((ax * s + bx) * s + cx) * s;
    const sy = (s) => ((ay * s + by) * s + cy) * s;
    const dx = (s) => (3 * ax * s + 2 * bx) * s + cx;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let s = x;
      for (let i = 0; i < 8; i++) {
        const err = sx(s) - x;
        if (Math.abs(err) < 1e-7) return sy(s);
        const d = dx(s);
        if (Math.abs(d) < 1e-6) break;
        s = clamp(s - err / d);
      }
      let lo = 0;
      let hi = 1;
      s = x;
      for (let i = 0; i < 50; i++) {
        const v = sx(s);
        if (Math.abs(v - x) < 1e-7) break;
        if (v < x) lo = s;
        else hi = s;
        s = (lo + hi) / 2;
      }
      return sy(s);
    };
  };
  const FACTORIES = new Set(["back", "backIn", "backInOut", "elastic", "spring", "steps", "cubicBezier"]);
  const easeCache = new Map();
  /** Resolves an ease: a function, a name ("expoOut"), or a call ("back(2)", "spring(170,18,1)", "cubicBezier(.2,.8,.2,1)"). */
  function easeFn(e) {
    if (typeof e === "function") return e;
    if (e == null || e === "") return E.cubicOut;
    if (typeof e === "object") return E.spring(e);
    const key = String(e).replace(/\s+/g, "");
    if (easeCache.has(key)) return easeCache.get(key);
    let f = null;
    if (E[key] && !FACTORIES.has(key)) f = E[key];
    else if (FACTORIES.has(key)) f = E[key]();
    else {
      const m = key.match(/^(\w+)\(([^)]*)\)$/);
      if (m && FACTORIES.has(m[1])) {
        const args = m[2] === "" ? [] : m[2].split(",").map(Number);
        f = m[1] === "spring" ? E.spring({ stiffness: args[0], damping: args[1], mass: args[2] }) : E[m[1]](...args);
      }
    }
    if (!f) throw new Error(`Unknown ease "${e}". Use one of: ${Object.keys(E).join(", ")}`);
    easeCache.set(key, f);
    return f;
  }
  LSM.ease = E;
  LSM.easeFn = easeFn;
  /** Eased progress of a span starting at `start` and lasting `dur`, at time t. */
  LSM.tween = (t, start, dur, ease) => easeFn(ease)(prog(t, start, start + dur));

  // ---------------------------------------------------------------- DOM helpers
  const UNITLESS = new Set(["opacity", "zIndex", "lineHeight", "flexGrow", "flexShrink", "order", "fontWeight", "strokeDashoffset", "strokeOpacity", "fillOpacity", "zoom"]);
  function setStyle(el, style) {
    if (!style) return el;
    for (const k of Object.keys(style)) {
      const v = style[k];
      if (v == null) continue;
      if (k.startsWith("--")) el.style.setProperty(k, String(v));
      else el.style[k] = typeof v === "number" && !UNITLESS.has(k) ? `${v}px` : String(v);
    }
    return el;
  }
  /** Creates an element: h("div", "lsm-x", { left: 10 }, parent, "text"). Numbers get px. */
  function h(tag, cls, style, parent, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    setStyle(el, style);
    if (text != null) el.textContent = String(text);
    if (parent) parent.appendChild(el);
    return el;
  }
  const SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVGNS, tag);
    for (const k of Object.keys(attrs || {})) el.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(el);
    return el;
  }
  function resolveEl(x) {
    if (typeof x === "string") {
      const el = document.querySelector(x);
      if (!el) throw new Error(`No element matches "${x}"`);
      return el;
    }
    return x;
  }
  const parentOf = (p) => (p ? resolveEl(p) : LSM.stage || document.body);
  /** Positions a component root: x/y (absolute px from the parent's top-left), anchor "center", zIndex, className, css (style object), id. */
  function place(el, o) {
    if (o.x != null || o.y != null) {
      el.style.position = "absolute";
      el.style.left = px(o.x ?? 0);
      el.style.top = px(o.y ?? 0);
    }
    if (o.anchor === "center") {
      el.__lsmBase = "translate(-50%, -50%)";
      el.style.transform = el.__lsmBase;
    }
    if (o.zIndex != null) el.style.zIndex = String(o.zIndex);
    if (o.className) el.classList.add(...String(o.className).split(/\s+/).filter(Boolean));
    if (o.id) el.setAttribute("data-layerstage-id", o.id);
    if (o.css && typeof o.css === "object") setStyle(el, o.css);
    return el;
  }
  LSM.h = h;
  LSM.svg = svgEl;
  LSM.setStyle = setStyle;
  LSM.place = place;
  LSM.$ = resolveEl;

  function toTargets(t) {
    if (t == null) return [];
    if (typeof t === "string") {
      const list = Array.from(document.querySelectorAll(t));
      if (!list.length) console.warn(`[LSM] no element matches "${t}"`);
      return list;
    }
    if (Array.isArray(t) || (typeof NodeList !== "undefined" && t instanceof NodeList) || (typeof HTMLCollection !== "undefined" && t instanceof HTMLCollection)) {
      const out = [];
      for (const x of Array.from(t)) out.push(...toTargets(x));
      return out;
    }
    return [t];
  }
  function resolveVar(target, v) {
    if (typeof v !== "string" || v.indexOf("var(") !== 0) return v;
    const m = v.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/);
    if (!m || typeof getComputedStyle === "undefined") return v;
    const el = target && target.nodeType === 1 ? target : document.documentElement;
    const got = getComputedStyle(el).getPropertyValue(m[1]).trim();
    return got || (m[2] ? m[2].trim() : v);
  }

  // ---------------------------------------------------------------- timeline
  const TRANSFORM = new Set(["x", "y", "z", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "skewX", "skewY"]);
  const THREE_D = new Set(["z", "rotateX", "rotateY"]);
  const FILTER = new Set(["blur", "brightness", "saturate", "contrast"]);
  const IDENTITY = { x: 0, y: 0, z: 0, scale: 1, scaleX: 1, scaleY: 1, rotate: 0, rotateX: 0, rotateY: 0, skewX: 0, skewY: 0, opacity: 1, blur: 0, brightness: 1, saturate: 1, contrast: 1, clipInset: [0, 0, 0, 0], clipCircle: [150, 50, 50], letterSpacing: 0 };

  function baseValue(target, prop) {
    if (prop in IDENTITY) {
      const v = IDENTITY[prop];
      return Array.isArray(v) ? v.slice() : v;
    }
    if (!target || target.nodeType !== 1 || typeof getComputedStyle === "undefined") return target ? target[prop] : undefined;
    const cs = getComputedStyle(target);
    switch (prop) {
      case "color":
        return cs.color;
      case "background":
        return cs.backgroundColor;
      case "width":
        return target.offsetWidth || parseFloat(cs.width) || 0;
      case "height":
        return target.offsetHeight || parseFloat(cs.height) || 0;
      case "borderRadius":
        return parseFloat(cs.borderTopLeftRadius) || 0;
      case "strokeDashoffset":
        return parseFloat(cs.strokeDashoffset) || 0;
      default: {
        const raw = prop.startsWith("--") ? cs.getPropertyValue(prop).trim() : cs[prop];
        if (raw == null || raw === "") return undefined;
        const n = Number(raw);
        return isFinite(n) && raw !== "" ? n : raw;
      }
    }
  }
  function unitOf(v) {
    if (typeof v === "number") return { n: v, u: "" };
    if (typeof v !== "string") return null;
    const m = v.trim().match(/^(-?\d*\.?\d+(?:e-?\d+)?)([a-z%]*)$/i);
    return m ? { n: parseFloat(m[1]), u: m[2] } : null;
  }
  function mixer(a, b) {
    if (typeof a === "number" && typeof b === "number") return (k) => a + (b - a) * k;
    if (Array.isArray(a) && Array.isArray(b)) {
      const n = Math.max(a.length, b.length);
      return (k) => {
        const out = new Array(n);
        for (let i = 0; i < n; i++) {
          const av = a[i] ?? b[i];
          const bv = b[i] ?? a[i];
          out[i] = av + (bv - av) * k;
        }
        return out;
      };
    }
    const ca = typeof a === "string" ? parseColor(a) : null;
    const cb = typeof b === "string" ? parseColor(b) : null;
    if (ca && cb) return (k) => fmtColor(mixParsed(ca, cb, k));
    const ua = unitOf(a);
    const ub = unitOf(b);
    if (ua && ub && (ua.u === ub.u || !ua.u || !ub.u)) {
      const u = ub.u || ua.u;
      if (u) return (k) => `${r3(ua.n + (ub.n - ua.n) * k)}${u}`;
      return (k) => ua.n + (ub.n - ua.n) * k;
    }
    return (k) => (k < 0.5 ? a : b);
  }
  function evalList(list, t) {
    let w = null;
    for (let i = 0; i < list.length; i++) {
      if (list[i].start <= t + 1e-6) w = list[i];
      else break;
    }
    if (!w) return list[0].f;
    const k = w.dur > 0 ? clamp((t - w.start) / w.dur) : 1;
    return w.mix(w.ease(k));
  }
  function composeTransform(v, is3d, base) {
    const g = (p) => (v[p] === undefined ? IDENTITY[p] : v[p]);
    let s = base ? `${base} ` : "";
    s += is3d ? `translate3d(${r3(g("x"))}px, ${r3(g("y"))}px, ${r3(g("z"))}px)` : `translate(${r3(g("x"))}px, ${r3(g("y"))}px)`;
    if (v.rotateX !== undefined) s += ` rotateX(${r3(v.rotateX)}deg)`;
    if (v.rotateY !== undefined) s += ` rotateY(${r3(v.rotateY)}deg)`;
    if (v.rotate !== undefined) s += ` rotate(${r3(v.rotate)}deg)`;
    if (v.skewX !== undefined || v.skewY !== undefined) s += ` skew(${r3(g("skewX"))}deg, ${r3(g("skewY"))}deg)`;
    const sc = g("scale");
    s += ` scale(${r3(sc * g("scaleX"))}, ${r3(sc * g("scaleY"))})`;
    return s;
  }
  function composeFilter(v) {
    const parts = [];
    if (v.blur !== undefined && v.blur > 0.05) parts.push(`blur(${r3(v.blur)}px)`);
    for (const f of ["brightness", "saturate", "contrast"]) if (v[f] !== undefined && Math.abs(v[f] - 1) > 1e-4) parts.push(`${f}(${r3(Math.max(0, v[f]))})`);
    return parts.length ? parts.join(" ") : "none";
  }
  const pct = (n) => `${r3(n)}%`;
  function clipString(prop, v) {
    if (v == null) return "none";
    if (prop === "clipInset") return v.every((n) => n <= 0) ? "none" : `inset(${v.map(pct).join(" ")})`;
    if (prop === "clipCircle") return v[0] >= 150 ? "none" : `circle(${pct(Math.max(0, v[0]))} at ${pct(v[1] ?? 50)} ${pct(v[2] ?? 50)})`;
    const pts = [];
    for (let i = 0; i + 1 < v.length; i += 2) pts.push(`${pct(v[i])} ${pct(v[i + 1])}`);
    return `polygon(${pts.join(", ")})`;
  }
  function put(rec, key, s) {
    if (rec.last[key] === s) return;
    rec.last[key] = s;
    if (key.startsWith("--")) rec.target.style.setProperty(key, s);
    else rec.target.style[key] = s;
  }
  function writeRec(rec, t) {
    const vals = rec.vals;
    for (const [prop, list] of rec.props) vals[prop] = evalList(list, t);
    const el = rec.target;
    if (!el.style) {
      for (const p of rec.props.keys()) el[p] = vals[p];
      return;
    }
    if (rec.hasT) put(rec, "transform", composeTransform(vals, rec.has3d, el.__lsmBase));
    if (rec.hasF) put(rec, "filter", composeFilter(vals));
    for (const prop of rec.props.keys()) {
      if (TRANSFORM.has(prop) || FILTER.has(prop)) continue;
      const v = vals[prop];
      switch (prop) {
        case "opacity":
          put(rec, "opacity", String(r3(clamp(v))));
          break;
        case "clipInset":
        case "clipCircle":
        case "clipPolygon":
          put(rec, "clipPath", clipString(prop, v));
          break;
        case "letterSpacing":
          put(rec, "letterSpacing", `${r3(v)}em`);
          break;
        case "strokeDashoffset":
          put(rec, "strokeDashoffset", String(r3(v)));
          break;
        default:
          if (v == null) put(rec, prop, "");
          else if (prop.startsWith("--")) put(rec, prop, typeof v === "number" ? String(r3(v)) : String(v));
          else put(rec, prop, typeof v === "number" ? `${r3(v)}${UNITLESS.has(prop) ? "" : "px"}` : String(v));
      }
    }
  }

  /**
   * A timeline of tweens on elements (or plain objects). For each target and
   * property the latest-starting tween that has begun decides the value; before
   * the first tween its `from` holds. A tween without `from` starts from the
   * value the property had when it began, so chained tweens stay continuous.
   */
  function Timeline(o) {
    this.duration = num(o && o.duration, 0);
    this.recs = new Map();
    this.fns = [];
    this.pending = [];
    this.dirty = true;
    this.count = 0;
    this.time = 0;
  }
  const TP = Timeline.prototype;
  TP._add = function (target, prop, tw) {
    let rec = this.recs.get(target);
    if (!rec) {
      rec = { target, props: new Map(), last: {}, vals: {} };
      this.recs.set(target, rec);
    }
    let list = rec.props.get(prop);
    if (!list) rec.props.set(prop, (list = []));
    tw.order = this.count++;
    list.push(tw);
    this.dirty = true;
  };
  /** tl.to(target, { start, dur, ease, from, to }): animate properties between from and to. */
  TP.to = function (targets, o) {
    o = o || {};
    const start = num(o.start ?? o.at, 0);
    const dur = Math.max(0, num(o.dur, 0.6));
    const ease = easeFn(o.ease);
    const from = o.from || {};
    const to = o.to || {};
    const keys = new Set([...Object.keys(from), ...Object.keys(to)]);
    for (const el of toTargets(targets)) {
      for (const k of keys) this._add(el, k, { start, dur, ease, from: from[k], to: to[k], hasFrom: k in from, hasTo: k in to });
    }
    return this;
  };
  /** tl.set(target, at, props): jump to values at time `at` (they hold the previous value before). */
  TP.set = function (targets, at, props) {
    for (const el of toTargets(targets)) {
      for (const k of Object.keys(props || {})) this._add(el, k, { start: num(at, 0), dur: 0, ease: E.linear, to: props[k], hasFrom: false, hasTo: true });
    }
    return this;
  };
  /** tl.stagger(targets, { start, each, dur, ease, from, to, order: "start"|"end"|"center"|"edges" }). */
  TP.stagger = function (targets, o) {
    o = o || {};
    const list = toTargets(targets);
    const n = list.length;
    const each = num(o.each, 0.06);
    const start = num(o.start ?? o.at, 0);
    const mid = (n - 1) / 2;
    list.forEach((el, i) => {
      let rank = i;
      if (o.order === "end") rank = n - 1 - i;
      else if (o.order === "center") rank = Math.abs(i - mid);
      else if (o.order === "edges") rank = mid - Math.abs(i - mid);
      this.to(el, Object.assign({}, o, { start: start + rank * each }));
    });
    return this;
  };
  /** tl.keys(target, prop, [[t, value, ease?], ...]): keyframes; the ease on a key shapes the segment arriving at it. */
  TP.keys = function (targets, prop, frames, o) {
    const list = (frames || []).slice().sort((a, b) => a[0] - b[0]);
    if (!list.length) return this;
    if (list.length === 1) return this.set(targets, list[0][0], { [prop]: list[0][1] });
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      this.to(targets, { start: a[0], dur: b[0] - a[0], ease: b[2] ?? (o && o.ease) ?? "cubicInOut", from: { [prop]: a[1] }, to: { [prop]: b[1] } });
    }
    return this;
  };
  /** tl.on(fn): fn(t, tl) runs on every seek, after the tweens are written. It must be a pure function of t. */
  TP.on = function (fn) {
    this.fns.push(fn);
    return this;
  };
  /** Registers preparation (for example decoding an image) that the scene awaits before frame 0. */
  TP.wait = function (promise) {
    this.pending.push(Promise.resolve(promise));
    return this;
  };
  TP.compile = function () {
    for (const rec of this.recs.values()) {
      rec.hasT = false;
      rec.has3d = false;
      rec.hasF = false;
      for (const [prop, list] of rec.props) {
        if (TRANSFORM.has(prop)) rec.hasT = true;
        if (THREE_D.has(prop)) rec.has3d = true;
        if (FILTER.has(prop)) rec.hasF = true;
        list.sort((a, b) => a.start - b.start || a.order - b.order);
        let prev = null;
        for (const tw of list) {
          let before = prev ? evalList([prev], tw.start) : baseValue(rec.target, prop);
          before = resolveVar(rec.target, before);
          const to = tw.hasTo ? resolveVar(rec.target, tw.to) : before;
          let from = tw.hasFrom ? resolveVar(rec.target, tw.from) : before;
          if (from === undefined) from = to;
          tw.f = Array.isArray(from) ? from.slice() : from;
          tw.t = Array.isArray(to) ? to.slice() : to;
          tw.mix = mixer(tw.f, tw.t === undefined ? tw.f : tw.t);
          prev = tw;
        }
      }
    }
    this.dirty = false;
  };
  /** Draws the frame at t. */
  TP.seek = function (t) {
    if (this.dirty) this.compile();
    t = Math.max(0, num(t, 0));
    if (this.duration > 0) t = Math.min(this.duration, t);
    this.time = t;
    for (const rec of this.recs.values()) writeRec(rec, t);
    for (const fn of this.fns) fn(t, this);
    return this;
  };
  /** The value a tracked property has at t (undefined if not tracked). */
  TP.value = function (target, prop, t) {
    if (this.dirty) this.compile();
    const rec = this.recs.get(resolveEl(target));
    const list = rec && rec.props.get(prop);
    return list ? evalList(list, t) : undefined;
  };
  LSM.Timeline = Timeline;
  LSM.timeline = (o) => new Timeline(o || {});

  /** Interpolates [[t, value, ease?], ...] keyframes at t (numbers or arrays). */
  function keyAt(frames, t, defEase) {
    if (!frames.length) return undefined;
    if (t <= frames[0][0]) return frames[0][1];
    for (let i = 1; i < frames.length; i++) {
      const b = frames[i];
      if (t <= b[0]) {
        const a = frames[i - 1];
        const k = easeFn(b[2] ?? defEase ?? "cubicInOut")(prog(t, a[0], b[0]));
        return mixer(a[1], b[1])(k);
      }
    }
    return frames[frames.length - 1][1];
  }
  LSM.keyAt = keyAt;

  // ---------------------------------------------------------------- scene
  function loadImage(src) {
    if (LSM.images[src]) return Promise.resolve(LSM.images[src]);
    const img = new Image();
    img.src = src;
    return img.decode().then(
      () => (LSM.images[src] = img),
      () => {
        throw new Error(`Image "${src}" did not load (only files inside the scene folder load)`);
      },
    );
  }
  LSM.loadImage = loadImage;
  function showError(err) {
    try {
      const box = h("pre", "lsm-error", null, document.body, `Scene error: ${err && err.message ? err.message : err}`);
      box.style.cssText = "position:fixed;left:24px;top:24px;right:24px;z-index:99999;margin:0;padding:24px;background:#300;color:#fff;font:28px/1.3 monospace;white-space:pre-wrap";
    } catch (e) {
      // Nothing more to do: the render reports the rejected ready promise.
    }
  }
  /**
   * Declares the scene: sets window.layerstage at once; ready resolves after
   * fonts, images, build and any component preparation, then frame 0 is drawn.
   */
  LSM.scene = function (o) {
    o = o || {};
    const duration = num(Number(o.duration), 0);
    const W = num(o.width, 1080);
    const H = num(o.height, 1920);
    LSM.W = W;
    LSM.H = H;
    const tl = new Timeline({ duration });
    LSM.tl = tl;
    let ok;
    let fail;
    const ready = new Promise((a, b) => {
      ok = a;
      fail = b;
    });
    ready.catch(() => {});
    let live = false;
    root.layerstage = {
      duration,
      ready,
      params: LSM.params,
      timeline: tl,
      seek(t) {
        if (live) {
          tl.seek(t);
          return undefined;
        }
        return ready.then(() => {
          tl.seek(t);
        });
      },
    };
    async function boot() {
      if (document.readyState === "loading") await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
      let stage = document.querySelector(o.stage || ".lsm-stage");
      if (!stage) stage = h("div", "lsm-stage", null, document.body);
      stage.style.width = `${W}px`;
      stage.style.height = `${H}px`;
      LSM.stage = stage;
      if (/[?&]fit\b/.test(root.location.search)) {
        const s = Math.min(root.innerWidth / W, root.innerHeight / H);
        stage.style.transformOrigin = "0 0";
        stage.style.transform = `scale(${s})`;
      }
      await Promise.all(
        (o.fonts || []).map(async (f) => {
          const face = new FontFace(f.family, `url("${f.url}")`, { weight: f.weight != null ? String(f.weight) : "100 900", style: f.style || "normal" });
          try {
            await face.load();
          } catch (e) {
            throw new Error(`Font "${f.family}" (${f.url}) did not load`);
          }
          document.fonts.add(face);
        }),
      );
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await Promise.all((o.images || []).map(loadImage));
      if (typeof o.build === "function") await o.build(tl, stage);
      while (tl.pending.length) await Promise.all(tl.pending.splice(0));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      tl.seek(0);
      live = true;
      ok(true);
    }
    boot().catch((err) => {
      console.error(err);
      showError(err);
      fail(err instanceof Error ? err : new Error(String(err)));
    });
    return root.layerstage;
  };

  // ================================================================= components
  const accent = "var(--lsm-accent)";

  // 1 ------------------------------------------------------------ kineticText
  const KT = {
    slot: { per: "word", each: 0.07, dur: 0.95 },
    "mask-up": { per: "word", each: 0.06, dur: 0.8 },
    "blur-in": { per: "word", each: 0.08, dur: 0.75 },
    "scale-pop": { per: "word", each: 0.09, dur: 0.6 },
    typewriter: { per: "char", each: 1 / 22, dur: 0 },
    "split-chars": { per: "char", each: 0.028, dur: 0.6 },
  };
  /** Headline that builds word by word (or char by char) in clipped line masks. */
  LSM.kineticText = function (tl, parent, o) {
    o = o || {};
    if (o.style && !KT[o.style]) throw new Error(`kineticText style "${o.style}" is not one of ${Object.keys(KT).join(", ")}`);
    const style = o.style || "slot";
    const cfg = KT[style];
    const at = num(o.at, 0);
    const size = num(o.size, 120);
    const each = o.stagger != null ? o.stagger : style === "typewriter" && o.cps ? 1 / o.cps : cfg.each;
    const dur = num(o.dur, cfg.dur);
    const el = h("div", `lsm-ktext lsm-kt-${style}`, null, parentOf(parent));
    setStyle(el, {
      fontFamily: o.font || "var(--lsm-font-display)",
      fontSize: `${size}px`,
      fontWeight: String(o.weight ?? 700),
      color: o.color || "var(--lsm-fg)",
      textAlign: o.align || "left",
      lineHeight: String(o.lineHeight ?? 1.04),
    });
    if (o.width != null) el.style.width = px(o.width);
    if (o.letterSpacing != null) el.style.letterSpacing = `${o.letterSpacing}em`;
    place(el, o);
    const emph = new Set(o.emphasis || []);
    const words = [];
    const chars = [];
    const charWord = [];
    String(o.text ?? "")
      .split("\n")
      .forEach((line, li) => {
        if (li) el.appendChild(document.createElement("br"));
        const parts = line.split(/\s+/).filter(Boolean);
        parts.forEach((w, j) => {
          const mask = h("span", "lsm-kt-mask", null, el);
          const word = h("span", "lsm-kt-word", null, mask);
          if (emph.has(words.length)) {
            word.classList.add("lsm-kt-em");
            word.style.color = o.emphasisColor || accent;
          }
          if (cfg.per === "char") {
            for (const c of Array.from(w)) {
              chars.push(h("span", "lsm-kt-char", null, word, c));
              charWord.push(words.length);
            }
          } else word.textContent = w;
          words.push(word);
          if (j < parts.length - 1) el.appendChild(document.createTextNode(" "));
        });
      });
    const ease = o.ease;
    if (style === "slot") {
      tl.stagger(words, { start: at, each, dur, ease: ease || E.spring({ stiffness: 210, damping: 21 }), from: { y: size * 1.2 }, to: { y: 0 } });
    } else if (style === "mask-up") {
      words.forEach((w) => (w.style.transformOrigin = "0% 100%"));
      tl.stagger(words, { start: at, each, dur, ease: ease || "quintOut", from: { y: size * 1.15, rotate: 7 }, to: { y: 0, rotate: 0 } });
    } else if (style === "blur-in") {
      tl.stagger(words, { start: at, each, dur, ease: ease || "cubicOut", from: { y: size * 0.22, blur: Math.max(8, size * 0.12), scale: 1.05 }, to: { y: 0, blur: 0, scale: 1 } });
      tl.stagger(words, { start: at, each, dur: dur * 0.55, ease: "quadOut", from: { opacity: 0 }, to: { opacity: 1 } });
    } else if (style === "scale-pop") {
      words.forEach((w) => (w.style.transformOrigin = "50% 75%"));
      tl.stagger(words, { start: at, each, dur, ease: ease || "back(2.2)", from: { scale: 0.3 }, to: { scale: 1 } });
      tl.stagger(words, { start: at, each, dur: 0.12, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    } else if (style === "split-chars") {
      chars.forEach((c) => (c.style.transformOrigin = "50% 100%"));
      tl.stagger(chars, { start: at, each, dur, ease: ease || "back(1.6)", from: { y: size * 0.6, rotate: 12 }, to: { y: 0, rotate: 0 } });
      tl.stagger(chars, { start: at, each, dur: dur * 0.4, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    } else {
      // typewriter: characters appear one by one (layout is reserved, so nothing shifts); a word gap costs one extra beat.
      const times = chars.map((c, i) => at + (i + charWord[i]) * each);
      chars.forEach((c, i) => tl.to(c, { start: times[i], dur: 0, from: { opacity: 0 }, to: { opacity: 1 } }));
      if (o.caret !== false) {
        const caret = h("span", "lsm-caret lsm-kt-caret", { background: o.caretColor || accent }, el);
        let spots = null;
        const end = times.length ? times[times.length - 1] : at;
        tl.on((t) => {
          if (!spots) spots = chars.map((c) => [c.offsetLeft + c.offsetWidth, c.offsetTop, c.offsetHeight]);
          let n = 0;
          while (n < times.length && times[n] <= t + 1e-6) n++;
          const s = n > 0 ? spots[n - 1] : chars.length ? [chars[0].offsetLeft, chars[0].offsetTop, chars[0].offsetHeight] : [0, 0, size];
          const typing = t >= at && t <= end + 0.35;
          const on = typing || Math.floor((t - end) * 2.4) % 2 === 0;
          caret.style.transform = `translate(${r3(s[0] + size * 0.04)}px, ${r3(s[1] + s[2] * 0.12)}px)`;
          caret.style.height = `${r3(s[2] * 0.76)}px`;
          caret.style.opacity = t < at - 0.4 ? "0" : on ? "1" : "0";
        });
      }
    }
    el.words = words;
    el.chars = chars;
    return el;
  };

  // 2 ------------------------------------------------------------ wordHit
  /** A punch on one word or element: quick scale-up, springy settle, optional colour change. */
  LSM.wordHit = function (tl, target, o) {
    o = o || {};
    const el = resolveEl(target);
    const at = num(o.at, 0);
    const scale = num(o.scale, 1.16);
    if (getComputedStyle(el).display === "inline") el.style.display = "inline-block";
    el.style.transformOrigin = o.origin || "50% 65%";
    tl.to(el, { start: at, dur: 0.08, ease: "quadOut", to: { scale } });
    tl.to(el, { start: at + 0.08, dur: num(o.dur, 0.55), ease: E.spring({ stiffness: 260, damping: 15 }), to: { scale: 1 } });
    if (o.lift) {
      tl.to(el, { start: at, dur: 0.08, ease: "quadOut", to: { y: -o.lift } });
      tl.to(el, { start: at + 0.08, dur: 0.5, ease: "cubicOut", to: { y: 0 } });
    }
    if (o.color) tl.to(el, { start: at, dur: 0.1, ease: "linear", to: { color: o.color } });
    return el;
  };

  // 3 ------------------------------------------------------------ card3d
  /** A glass card that flies in with 3D rotation, then sways; gloss and shadow follow. */
  LSM.card3d = function (tl, parent, o) {
    o = o || {};
    const at = num(o.at, 0);
    const width = num(o.width, 760);
    const height = num(o.height, 960);
    const radius = num(o.radius, 44);
    const tilt = num(o.tilt, 8);
    const dur = num(o.dur, 1.15);
    const shadow = num(o.shadow, 0.6);
    const el = h("div", "lsm-card3d", { width, height }, parentOf(parent));
    place(el, o);
    const body = h("div", "lsm-card3d-body", null, el);
    const sway = h("div", "lsm-card3d-sway", null, body);
    const face = h("div", "lsm-card3d-face", { borderRadius: radius }, sway);
    if (o.background) face.style.background = o.background;
    face.style.boxShadow = `0 ${Math.round(height * 0.06)}px ${Math.round(height * 0.12)}px -${Math.round(height * 0.03)}px rgba(0,0,0,${shadow}), inset 0 1px 0 rgba(255,255,255,0.14)`;
    const content = h("div", "lsm-card3d-content", null, face);
    if (typeof o.content === "function") o.content(content);
    if (o.gloss !== false) {
      const gloss = h("div", "lsm-card3d-gloss", null, face);
      tl.to(gloss, { start: at, dur: dur + 5, ease: "sineOut", from: { x: -width * 0.9 }, to: { x: width * 0.35 } });
    }
    const from = o.from || "bottom";
    const W = LSM.W;
    const START = {
      left: { x: -W * 0.95, rotateY: 55, rotate: -6 },
      right: { x: W * 0.95, rotateY: -55, rotate: 6 },
      bottom: { y: LSM.H * 0.6, rotateX: 50 },
      depth: { z: -2600, rotateX: 22, rotateY: -tilt * 2 },
    }[from];
    if (!START) throw new Error(`card3d from "${from}" is not left, right, bottom or depth`);
    const END = { x: 0, y: 0, z: 0, rotateX: 0, rotateY: 0, rotate: 0 };
    const to = {};
    for (const k of Object.keys(START)) to[k] = END[k];
    to.rotateY = from === "left" ? tilt : from === "right" ? -tilt : 0;
    if (START.rotateY === undefined) START.rotateY = 0;
    tl.to(body, { start: at, dur, ease: o.ease || E.spring({ stiffness: 120, damping: 19 }), from: START, to });
    tl.to(body, { start: at, dur: 0.3, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    const settled = at + dur * 0.55;
    tl.keys(sway, "rotateY", [[settled, 0], [settled + 3, -tilt * 0.9, "sineInOut"], [settled + 6, tilt * 0.4, "sineInOut"]]);
    tl.keys(sway, "rotateX", [[settled, 0], [settled + 4, tilt * 0.35, "sineInOut"]]);
    el.content = content;
    el.face = face;
    return el;
  };

  // 4 ------------------------------------------------------------ deviceFrame
  /** CSS-only phone, laptop or app window that rises in; content(el) fills its screen. */
  LSM.deviceFrame = function (tl, parent, o) {
    o = o || {};
    const kind = o.kind || "phone";
    const at = num(o.at, 0);
    const el = h("div", `lsm-device lsm-device-${kind}`, null, parentOf(parent));
    place(el, o);
    const body = h("div", "lsm-device-body", null, el);
    let screen;
    if (kind === "phone") {
      const w = num(o.width, 520);
      const hgt = num(o.height, Math.round(w * 2.05));
      const frame = h("div", "lsm-phone", { width: w, height: hgt, "--r": `${Math.round(w * 0.16)}px`, "--bezel": `${Math.round(w * 0.034)}px` }, body);
      screen = h("div", "lsm-device-screen", null, frame);
      h("div", "lsm-phone-island", null, frame);
      h("div", "lsm-phone-btn lsm-phone-btn-a", null, frame);
      h("div", "lsm-phone-btn lsm-phone-btn-b", null, frame);
    } else if (kind === "laptop") {
      const w = num(o.width, 940);
      const lid = h("div", "lsm-laptop-lid", { width: w }, body);
      screen = h("div", "lsm-device-screen", null, lid);
      h("div", "lsm-laptop-cam", null, lid);
      h("div", "lsm-laptop-base", null, body);
    } else if (kind === "window") {
      const w = num(o.width, 900);
      const win = h("div", "lsm-window", { width: w, height: num(o.height, Math.round(w * 0.72)) }, body);
      const bar = h("div", "lsm-window-bar", null, win);
      for (const c of ["#ff5f57", "#febc2e", "#28c840"]) h("span", "lsm-window-dot", { background: c }, bar);
      h("div", "lsm-window-title", null, bar, o.title || "");
      screen = h("div", "lsm-device-screen", null, win);
    } else throw new Error(`deviceFrame kind "${kind}" is not phone, laptop or window`);
    if (typeof o.content === "function") o.content(screen);
    const dur = num(o.dur, 0.95);
    tl.to(body, { start: at, dur, ease: o.ease || "expoOut", from: { y: 180, rotateX: kind === "window" ? 14 : 20, scale: 0.92 }, to: { y: 0, rotateX: 0, scale: 1 } });
    tl.to(body, { start: at, dur: 0.3, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    el.screen = screen;
    return el;
  };

  // 5 ------------------------------------------------------------ cursor
  /** Arrow cursor that glides along timed points and clicks with ripples. */
  LSM.cursor = function (tl, parent, o) {
    o = o || {};
    const P = parentOf(parent);
    const path = (o.path || [[0, 0, 0]]).slice().sort((a, b) => a[0] - b[0]);
    const size = num(o.size, 54);
    const color = o.color || "#ffffff";
    const ease = o.ease || "cubicInOut";
    const clicks = o.clicks || [];
    const xs = path.map((p) => [p[0], p[1], p[3] || ease]);
    const ys = path.map((p) => [p[0], p[2], p[3] || ease]);
    for (const c of clicks) {
      const ring = h("div", "lsm-ripple", { borderColor: o.rippleColor || "rgba(255,255,255,0.9)", left: keyAt(xs, c), top: keyAt(ys, c) }, P);
      tl.set(ring, 0, { opacity: 0 });
      tl.to(ring, { start: c, dur: 0.55, ease: "expoOut", from: { scale: 0.25, opacity: 0.95 }, to: { scale: 2.6, opacity: 0 } });
    }
    const el = h("div", "lsm-cursor", null, P);
    const s = size / 24;
    const art = svgEl("svg", { viewBox: "-2 -2 28 38", width: r3(28 * s), height: r3(38 * s) }, el);
    art.style.left = `${r3(-2 * s)}px`;
    art.style.top = `${r3(-2 * s)}px`;
    svgEl("path", { d: "M0 0 L0 26.5 L6.3 20.6 L10.4 30.2 L14.9 28.3 L10.9 18.8 L19.4 18.8 Z", fill: color, stroke: o.outline || "#0b0c10", "stroke-width": 1.8, "stroke-linejoin": "round" }, art);
    tl.keys(el, "x", xs.map((k) => [k[0], k[1], k[2]]));
    tl.keys(el, "y", ys.map((k) => [k[0], k[1], k[2]]));
    const t0 = path[0][0];
    tl.set(el, 0, { opacity: 0 });
    tl.to(el, { start: Math.max(0, t0 - 0.2), dur: 0.2, ease: "linear", to: { opacity: 1 } });
    if (o.hideAt != null) tl.to(el, { start: o.hideAt, dur: 0.2, ease: "linear", to: { opacity: 0 } });
    art.style.transformOrigin = "0 0";
    for (const c of clicks) {
      tl.to(art, { start: c - 0.05, dur: 0.06, ease: "quadOut", to: { scale: 0.8 } });
      tl.to(art, { start: c + 0.01, dur: 0.3, ease: "back(2)", to: { scale: 1 } });
    }
    return el;
  };

  // 6 ------------------------------------------------------------ typeOn
  /** Types text into an element with a humanised, seeded rhythm and a blinking caret. */
  LSM.typeOn = function (tl, target, o) {
    o = o || {};
    const el = resolveEl(target);
    const chars = Array.from(String(o.text ?? ""));
    const at = num(o.at, 0);
    const cps = num(o.cps, 18);
    const rnd = LSM.rng(num(o.seed, 11));
    const human = num(o.humanize, 0.35);
    const times = [];
    let t = at;
    for (const c of chars) {
      times.push(t);
      let dt = (1 / cps) * (1 + human * (rnd() * 2 - 1));
      if (c === " ") dt += (0.4 * human) / cps;
      if (/[.,!?;:]/.test(c)) dt += (3 * human) / cps;
      t += dt;
    }
    const end = times.length ? times[times.length - 1] : at;
    el.textContent = "";
    const node = document.createTextNode("");
    el.appendChild(node);
    const caret = o.caret === false ? null : h("span", "lsm-caret lsm-type-caret", { background: o.caretColor || "currentColor" }, el);
    let last = -1;
    tl.on((time) => {
      let n = 0;
      while (n < times.length && times[n] <= time + 1e-6) n++;
      if (n !== last) {
        node.data = chars.slice(0, n).join("");
        last = n;
      }
      if (caret) {
        const typing = time >= at && time <= end + 0.3;
        caret.style.opacity = typing || Math.floor((time + 10) * 2.2) % 2 === 0 ? "1" : "0";
      }
    });
    el.typedEnd = end;
    return el;
  };

  // 7 ------------------------------------------------------------ waveform
  /** Audio waveform bars that grow in from the centre; an optional playhead colours the played part. */
  LSM.waveform = function (tl, parent, o) {
    o = o || {};
    const at = num(o.at, 0);
    const bars = Math.max(2, Math.round(num(o.bars, 48)));
    const width = num(o.width, 760);
    const height = num(o.height, 160);
    const seed = num(o.seed, 7);
    const gap = num(o.gap, 0.42);
    const el = h("div", "lsm-wave", { width, height }, parentOf(parent));
    place(el, o);
    const slot = width / bars;
    const bw = Math.max(2, slot * (1 - gap));
    let amps;
    if (Array.isArray(o.amplitudes) && o.amplitudes.length) {
      const src = o.amplitudes;
      amps = Array.from({ length: bars }, (_, i) => clamp(src[Math.min(src.length - 1, Math.floor((i / bars) * src.length))], 0.04, 1));
    } else {
      amps = Array.from({ length: bars }, (_, i) => {
        const u = i / (bars - 1);
        const phrase = 0.55 + 0.45 * LSM.noise(u * 3.2, seed + 3);
        const syll = Math.abs(LSM.noise(i * 0.55, seed, 2));
        return clamp(0.1 + 0.9 * phrase * (0.25 + 0.75 * syll), 0.08, 1);
      });
    }
    const color = o.color || "rgba(255,255,255,0.32)";
    const played = o.playedColor || accent;
    const els = amps.map((a, i) => h("div", "lsm-wave-bar", { left: i * slot + (slot - bw) / 2, width: bw, height: Math.max(bw, a * height), top: (height - Math.max(bw, a * height)) / 2, background: color, borderRadius: bw / 2 }, el));
    const mid = (bars - 1) / 2;
    const entryEnd = [];
    els.forEach((b, i) => {
      const s = at + (Math.abs(i - mid) / mid) * 0.35;
      entryEnd.push(s + 0.55);
      tl.to(b, { start: s, dur: 0.55, ease: "back(1.5)", from: { scaleY: 0.06 }, to: { scaleY: 1 } });
      tl.to(b, { start: s, dur: 0.2, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    });
    if (Array.isArray(o.playhead)) {
      const [p0, p1] = o.playhead;
      const head = h("div", "lsm-wave-head", { height: height + 36, top: -18, background: o.headColor || "#ffffff" }, el);
      tl.set(head, 0, { opacity: 0 });
      tl.to(head, { start: p0 - 0.2, dur: 0.2, ease: "linear", to: { opacity: 1 } });
      tl.to(head, { start: p0, dur: p1 - p0, ease: "linear", from: { x: 0 }, to: { x: width } });
      els.forEach((b, i) => {
        const ti = p0 + ((i + 0.5) / bars) * (p1 - p0);
        tl.to(b, { start: ti, dur: 0.08, ease: "linear", to: { background: played } });
        if (ti > entryEnd[i]) {
          tl.to(b, { start: ti, dur: 0.07, ease: "quadOut", to: { scaleY: 1.22 } });
          tl.to(b, { start: ti + 0.07, dur: 0.35, ease: "cubicOut", to: { scaleY: 1 } });
        }
      });
    }
    el.bars = els;
    return el;
  };

  // 8 ------------------------------------------------------------ counter
  function makeFormat(format, from, to, o) {
    if (typeof format === "function") return format;
    let prefix = o.prefix || "";
    let suffix = o.suffix || "";
    let decimals = o.decimals != null ? o.decimals : Number.isInteger(from) && Number.isInteger(to) ? 0 : 1;
    let group = o.group !== false;
    if (typeof format === "string") {
      const m = format.match(/^([^0#]*)([0#][0#,]*)(?:\.([0#]+))?(.*)$/);
      if (m) {
        prefix = m[1];
        group = m[2].includes(",");
        decimals = m[3] ? m[3].length : 0;
        suffix = m[4];
      }
    }
    return (v) => {
      const neg = v < 0;
      const fixed = Math.abs(v).toFixed(decimals);
      let [int, frac] = fixed.split(".");
      if (group) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      return `${neg ? "-" : ""}${prefix}${int}${frac ? `.${frac}` : ""}${suffix}`;
    };
  }
  /** Counts a number from `from` to `to`; format is a pattern like "$0,0.0M" or "0%" or a function. */
  LSM.counter = function (tl, target, o) {
    o = o || {};
    const el = resolveEl(target);
    el.classList.add("lsm-counter");
    const from = num(o.from, 0);
    const to = num(o.to, 100);
    const at = num(o.at, 0);
    const dur = num(o.dur, 1.2);
    const ease = easeFn(o.ease || "expoOut");
    const fmt = makeFormat(o.format, from, to, o);
    let last = null;
    tl.on((t) => {
      const s = fmt(lerp(from, to, ease(prog(t, at, at + dur))));
      if (s !== last) {
        el.textContent = s;
        last = s;
      }
    });
    return el;
  };
  LSM.formatNumber = (v, format) => makeFormat(format, 0, 0, {})(v);

  // 9 ------------------------------------------------------------ progress
  /** A progress bar that fills over dur, with a glowing head. */
  LSM.progress = function (tl, parent, o) {
    o = o || {};
    const at = num(o.at, 0);
    const dur = num(o.dur, 1);
    const width = num(o.width, 600);
    const height = num(o.height, 8);
    const el = h("div", "lsm-progress", { width, height, borderRadius: height / 2, background: o.track || "rgba(255,255,255,0.14)" }, parentOf(parent));
    place(el, o);
    const fill = h("div", "lsm-progress-fill", { borderRadius: height / 2, background: o.color || `linear-gradient(90deg, var(--lsm-accent), var(--lsm-accent-2))` }, el);
    const ease = o.ease || "linear";
    tl.to(fill, { start: at, dur, ease, from: { clipInset: [0, 100, 0, 0] }, to: { clipInset: [0, 0, 0, 0.0001] } });
    if (o.head !== false) {
      const hs = height * 2.6;
      const head = h("div", "lsm-progress-head", { width: hs, height: hs, top: (height - hs) / 2, left: -hs / 2 }, el);
      tl.to(head, { start: at, dur, ease, from: { x: 0 }, to: { x: width } });
    }
    return el;
  };

  // 10 ----------------------------------------------------------- maskReveal
  const REVEAL = {
    "wipe-left": { prop: "clipInset", from: [0, 100, 0, 0], to: [0, 0, 0, 0], done: [0, 0, 0, 0] },
    "wipe-up": { prop: "clipInset", from: [100, 0, 0, 0], to: [0, 0, 0, 0], done: [0, 0, 0, 0] },
    split: { prop: "clipInset", from: [0, 50, 0, 50], to: [0, 0, 0, 0], done: [0, 0, 0, 0] },
    iris: { prop: "clipCircle", from: [0, 50, 50], to: [72, 50, 50], done: [150, 50, 50] },
    diagonal: { prop: "clipPolygon", from: [0, 0, 0, 0, -45, 100, 0, 100], to: [0, 0, 145, 0, 100, 100, 0, 100], done: null },
  };
  /** Reveals an element through an animated clip: wipe-left, wipe-up, iris, diagonal or split. */
  LSM.maskReveal = function (tl, target, o) {
    o = o || {};
    const shape = o.shape || "wipe-left";
    const R = REVEAL[shape];
    if (!R) throw new Error(`maskReveal shape "${shape}" is not one of ${Object.keys(REVEAL).join(", ")}`);
    const at = num(o.at, 0);
    const dur = num(o.dur, 0.8);
    for (const el of toTargets(target)) {
      tl.to(el, { start: at, dur, ease: o.ease || "quartInOut", from: { [R.prop]: R.from }, to: { [R.prop]: R.to } });
      tl.set(el, at + dur, { [R.prop]: R.done });
      if (o.settle) tl.to(el, { start: at, dur: dur * 1.4, ease: "expoOut", from: { scale: 1 + o.settle }, to: { scale: 1 } });
    }
    return resolveEl(toTargets(target)[0]);
  };

  // 11 ----------------------------------------------------------- transition
  const TRANSITION_DUR = { "whip-left": 0.5, "whip-up": 0.5, "zoom-through": 0.6, flash: 0.4, iris: 0.7, "slide-stack": 0.7 };
  /**
   * Cuts between two full-frame layers around `at` (the midpoint). `to` is hidden
   * until it enters and `from` is hidden once it has left.
   */
  LSM.transition = function (tl, o) {
    o = o || {};
    const A = resolveEl(o.from);
    const B = resolveEl(o.to);
    const at = num(o.at, 0);
    const kind = o.kind || "whip-left";
    if (!(kind in TRANSITION_DUR)) throw new Error(`transition kind "${kind}" is not one of ${Object.keys(TRANSITION_DUR).join(", ")}`);
    const d = num(o.dur, TRANSITION_DUR[kind]);
    const half = d / 2;
    const W = LSM.W;
    const H = LSM.H;
    let showAt = at;
    let hideAt = at;
    let ret = B;
    let fades = false;
    if (kind === "whip-left" || kind === "whip-up") {
      // A whip pan: both layers travel as one strip, with blur and stretch peaking at the cut where the
      // motion is fastest. The strip is shorter than a frame and the layers cross-fade around the cut,
      // so the incoming layer is on screen before the outgoing one leaves: no frame is empty.
      const horiz = kind === "whip-left";
      const dist = num(o.distance, (horiz ? W : H) * 0.4);
      const ax = horiz ? "x" : "y";
      const st = horiz ? "scaleX" : "scaleY";
      const blur = num(o.blur, 22);
      const ease = o.ease || "expoInOut";
      tl.to(A, { start: at - half, dur: d, ease, to: { [ax]: -dist } });
      tl.to(B, { start: at - half, dur: d, ease, from: { [ax]: dist }, to: { [ax]: 0 } });
      tl.to(A, { start: at - half, dur: half, ease: "quadIn", to: { blur, [st]: 1.2 } });
      tl.to(B, { start: at, dur: half, ease: "quadOut", from: { blur, [st]: 1.2 }, to: { blur: 0, [st]: 1 } });
      tl.to(B, { start: at - d * 0.3, dur: d * 0.35, ease: "quadOut", from: { opacity: 0 }, to: { opacity: 1 } });
      tl.to(A, { start: at - d * 0.15, dur: d * 0.4, ease: "quadIn", from: { opacity: 1 }, to: { opacity: 0 } });
      fades = true;
      hideAt = at + d * 0.25;
    } else if (kind === "zoom-through") {
      // A pushes past the camera while B arrives from behind it. B is fully opaque before A has faded,
      // so the frame always holds one of them (the earlier version had a nearly empty frame at the cut).
      tl.to(A, { start: at - half, dur: half + d * 0.1, ease: "expoIn", to: { scale: 1.7, blur: 14 } });
      tl.to(A, { start: at - d * 0.15, dur: d * 0.25, ease: "quadIn", from: { opacity: 1 }, to: { opacity: 0 } });
      tl.to(B, { start: at - d * 0.45, dur: d * 1.0, ease: "expoOut", from: { scale: 0.82, blur: 10 }, to: { scale: 1, blur: 0 } });
      tl.to(B, { start: at - d * 0.45, dur: d * 0.4, ease: "quadOut", from: { opacity: 0 }, to: { opacity: 1 } });
      fades = true;
      hideAt = at + d * 0.1;
    } else if (kind === "flash") {
      const P = LSM.stage || A.parentNode;
      const flash = h("div", "lsm-flash", { background: o.color || "#ffffff" }, P);
      tl.set(flash, 0, { opacity: 0 });
      tl.to(flash, { start: at - d * 0.35, dur: d * 0.35, ease: "quadIn", to: { opacity: 1 } });
      tl.to(flash, { start: at, dur: d * 0.65, ease: "cubicOut", to: { opacity: 0 } });
      tl.to(B, { start: at, dur: d, ease: "cubicOut", from: { brightness: 1.7, scale: 1.04 }, to: { brightness: 1, scale: 1 } });
      ret = flash;
    } else if (kind === "iris") {
      tl.to(B, { start: at - half, dur: d, ease: "quartInOut", from: { clipCircle: [0, 50, 50] }, to: { clipCircle: [72, 50, 50] } });
      tl.set(B, at + half, { clipCircle: [150, 50, 50] });
      tl.to(A, { start: at - half, dur: d, ease: "quartInOut", to: { scale: 1.08 } });
      showAt = at - half;
      hideAt = at + half;
    } else {
      tl.to(B, { start: at - half, dur: d, ease: "quartInOut", from: { y: H }, to: { y: 0 } });
      tl.to(A, { start: at - half, dur: d, ease: "quartInOut", to: { y: -H * 0.08, scale: 0.9, brightness: 0.45 } });
      showAt = at - half;
      hideAt = at + half;
    }
    tl.set(B, 0, { opacity: 0 });
    if (!fades) tl.set(B, showAt, { opacity: 1 });
    tl.set(A, hideAt, { opacity: 0 });
    return ret;
  };

  // 12 ----------------------------------------------------------- camera
  /**
   * Virtual camera on a full-frame layer: keyed x/y/scale/rotate, scale punches
   * and noise shake. It owns the layer's transform.
   */
  LSM.camera = function (tl, target, o) {
    o = o || {};
    const el = resolveEl(target);
    el.style.transformOrigin = o.origin || "50% 50%";
    const raw = (o.keys || [[0, {}]]).slice().sort((a, b) => a[0] - b[0]);
    const cur = { x: 0, y: 0, scale: 1, rotate: 0 };
    const keys = raw.map((k) => {
      Object.assign(cur, k[1] || {});
      return [k[0], [cur.x, cur.y, cur.scale, cur.rotate], k[2] || o.ease || "cubicInOut"];
    });
    const punches = o.punches || [];
    const shakes = o.shake || [];
    const punchEnv = (dt, dur) => {
      if (dt < 0 || dt > dur) return 0;
      const atk = Math.min(0.07, dur * 0.25);
      return dt < atk ? E.quadOut(dt / atk) : 1 - E.cubicOut((dt - atk) / (dur - atk));
    };
    tl.on((t) => {
      const k = keyAt(keys, t);
      let s = k[2];
      for (const p of punches) s *= 1 + (num(p.scale, 1.06) - 1) * punchEnv(t - p.at, num(p.dur, 0.4));
      let sx = 0;
      let sy = 0;
      let sr = 0;
      for (const sh of shakes) {
        const ramp = Math.min(0.08, (sh.end - sh.start) / 3);
        const env = Math.min(prog(t, sh.start, sh.start + ramp), 1 - prog(t, sh.end - ramp, sh.end));
        if (env <= 0) continue;
        const f = num(sh.freq, 9);
        const seed = num(sh.seed, 1);
        const amp = num(sh.amp, 10) * env;
        sx += amp * LSM.noise(t * f, seed);
        sy += amp * LSM.noise(t * f, seed + 17);
        sr += num(sh.rotate, num(sh.amp, 10) * 0.05) * env * LSM.noise(t * f, seed + 31);
      }
      el.style.transform = `translate(${r3(k[0] + sx)}px, ${r3(k[1] + sy)}px) rotate(${r3(k[3] + sr)}deg) scale(${r3(s)})`;
    });
    return el;
  };

  // 13 ----------------------------------------------------------- lightSweep
  /** A soft band of light that sweeps across an element (clipped to its box and radius). */
  LSM.lightSweep = function (tl, target, o) {
    o = o || {};
    const el = resolveEl(target);
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    const at = num(o.at, 0);
    const dur = num(o.dur, 0.9);
    const w = el.offsetWidth || LSM.W;
    const hh = el.offsetHeight || LSM.H;
    const band = Math.max(80, num(o.width, 0.32) * w);
    const color = o.color || "rgba(255,255,255,0.34)";
    const wrap = h("div", "lsm-sweep", null, el);
    const beam = h("div", "lsm-sweep-band", { width: band, height: Math.hypot(w, hh) * 1.6, top: hh / 2 - Math.hypot(w, hh) * 0.8, left: 0, background: `linear-gradient(90deg, transparent, ${color}, transparent)` }, wrap);
    const angle = num(o.angle, 20);
    tl.to(beam, { start: at, dur, ease: o.ease || "cubicInOut", from: { x: -band * 1.8, rotate: angle }, to: { x: w + band * 0.8, rotate: angle } });
    return wrap;
  };

  // 14 ----------------------------------------------------------- grain
  /** Film grain: seeded noise tiles (made once) tiled by CSS; the tile and offset change per frame. */
  LSM.grain = function (tl, parent, o) {
    o = o || {};
    const amount = num(o.amount, 0.06);
    const seed = num(o.seed, 1);
    const size = Math.round(num(o.size, 160));
    const tiles = Math.max(2, Math.round(num(o.tiles, 6)));
    const fps = num(o.fps, 24);
    const scale = num(o.scale, 2);
    const el = h("div", "lsm-grain", { opacity: clamp(amount * 2.5), backgroundSize: `${size * scale}px ${size * scale}px` }, parentOf(parent));
    const urls = [];
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    for (let n = 0; n < tiles; n++) {
      const rnd = LSM.rng(seed * 1013 + n * 7919);
      const img = g.createImageData(size, size);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = (rnd() + rnd() + rnd()) / 1.5 - 1;
        const lum = v > 0 ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = lum;
        d[i + 3] = Math.round(Math.min(1, Math.abs(v) * 1.6) * 255);
      }
      g.putImageData(img, 0, 0);
      urls.push(c.toDataURL("image/png"));
    }
    tl.wait(Promise.all(urls.map(loadImage)));
    let lastIdx = -1;
    tl.on((t) => {
      const f = Math.floor(t * fps + 1e-6);
      const rnd = LSM.rng((seed * 9973 + f * 7919) >>> 0);
      const idx = Math.floor(rnd() * tiles);
      if (idx !== lastIdx) {
        el.style.backgroundImage = `url("${urls[idx]}")`;
        lastIdx = idx;
      }
      el.style.backgroundPosition = `${Math.floor(rnd() * size) * scale}px ${Math.floor(rnd() * size) * scale}px`;
    });
    return el;
  };

  // 15 ----------------------------------------------------------- background
  /** Full-frame animated backdrop: gradient-drift, grid, dots or aurora. Inserted behind its siblings. */
  LSM.background = function (tl, parent, o) {
    o = o || {};
    const P = parentOf(parent);
    const kind = o.kind || "gradient-drift";
    const colors = o.colors || ["#07080c", "#3b1f8f", "#0e5a74", "#5a1d5e"];
    const speed = num(o.speed, 1);
    const W = LSM.W;
    const H = LSM.H;
    const el = h("div", `lsm-bg lsm-bg-${kind}`, { background: colors[0] });
    P.insertBefore(el, P.firstChild);
    const moves = [];
    if (kind === "gradient-drift" || kind === "aurora") {
      const aur = kind === "aurora";
      const spots = aur
        ? [[-0.3, 0.02, 1.7, 0.34, -16], [-0.2, 0.3, 1.6, 0.3, -24], [-0.35, 0.58, 1.8, 0.32, -12]]
        : [[-0.35, -0.12, 1.3, 1.3, 0], [0.25, 0.32, 1.25, 1.25, 0], [-0.3, 0.62, 1.35, 1.35, 0]];
      colors.slice(1, 4).forEach((c, i) => {
        const sp = spots[i % spots.length];
        const blob = h("div", "lsm-bg-blob", { left: sp[0] * W, top: sp[1] * H, width: sp[2] * W, height: (aur ? sp[3] * H : sp[3] * W), background: `radial-gradient(closest-side, ${c}, transparent)`, opacity: aur ? 0.75 : 0.9 }, el);
        moves.push((t) => {
          const ph = i * 2.1 + num(o.seed, 0);
          const s = 0.22 * speed;
          const x = Math.sin(t * s * (1 + i * 0.35) + ph) * W * (aur ? 0.16 : 0.2);
          const y = Math.cos(t * s * (0.8 + i * 0.3) + ph * 1.3) * H * (aur ? 0.04 : 0.09);
          const rot = aur ? sp[4] + Math.sin(t * s * 0.9 + ph) * 7 : 0;
          const sc = 1 + 0.08 * Math.sin(t * s * 1.3 + ph);
          blob.style.transform = `translate(${r3(x)}px, ${r3(y)}px) rotate(${r3(rot)}deg) scale(${r3(sc)}, ${r3(aur ? sc * (1 + 0.12 * Math.sin(t * s * 1.7 + ph)) : sc)})`;
        });
      });
    } else if (kind === "grid" || kind === "dots") {
      const cell = num(o.cell, kind === "grid" ? 96 : 48);
      const line = colors[1] || "rgba(255,255,255,0.08)";
      const pattern =
        kind === "grid"
          ? { backgroundImage: `linear-gradient(${line} 2px, transparent 2px), linear-gradient(90deg, ${line} 2px, transparent 2px)` }
          : { backgroundImage: `radial-gradient(circle, ${line} 2.4px, transparent 3px)` };
      if (colors[2]) {
        const glow = h("div", "lsm-bg-blob", { left: -0.2 * W, top: -0.15 * H, width: 1.4 * W, height: 1.4 * W, background: `radial-gradient(closest-side, ${colors[2]}, transparent)`, opacity: 0.6 }, el);
        moves.push((t) => (glow.style.transform = `translate(${r3(Math.sin(t * 0.25 * speed) * W * 0.12)}px, ${r3(Math.cos(t * 0.2 * speed) * H * 0.05)}px)`));
      }
      const layer = h("div", "lsm-bg-pattern", Object.assign({ left: -cell, top: -cell, width: W + 2 * cell, height: H + 2 * cell, backgroundSize: `${cell}px ${cell}px` }, pattern), el);
      h("div", "lsm-bg-vignette", { background: `radial-gradient(ellipse 75% 60% at 50% 42%, transparent 35%, ${colors[0]} 100%)` }, el);
      moves.push((t) => {
        const d = (t * speed * 22) % cell;
        layer.style.transform = `translate(${r3(-d)}px, ${r3(-((t * speed * 11) % cell))}px)`;
      });
    } else throw new Error(`background kind "${kind}" is not gradient-drift, grid, dots or aurora`);
    tl.on((t) => moves.forEach((m) => m(t)));
    return el;
  };

  // 16 ----------------------------------------------------------- callout
  function smoothPath(pts) {
    let d = `M${r3(pts[0][0])} ${r3(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${r3(pts[i][0])} ${r3(pts[i][1])} ${r3(mx)} ${r3(my)}`;
    }
    const e = pts[pts.length - 1];
    return `${d} L${r3(e[0])} ${r3(e[1])}`;
  }
  /** Hand-drawn annotation that draws on: circle, box, underline or arrow around rect [x, y, w, h]. */
  LSM.callout = function (tl, parent, o) {
    o = o || {};
    const P = parentOf(parent);
    const kind = o.kind || "circle";
    const [x, y, w, hh] = o.rect || [0, 0, 200, 100];
    const at = num(o.at, 0);
    const dur = num(o.dur, 0.6);
    const pad = num(o.pad, 18);
    const stroke = num(o.stroke, 6);
    const color = o.color || accent;
    const seed = num(o.seed, 5);
    const svg = svgEl("svg", { class: "lsm-callout", width: LSM.W, height: LSM.H, viewBox: `0 0 ${LSM.W} ${LSM.H}` }, P);
    const paths = [];
    if (kind === "circle") {
      const cx = x + w / 2;
      const cy = y + hh / 2;
      const rx = w / 2 + pad * 1.6;
      const ry = hh / 2 + pad * 1.3;
      const pts = [];
      const n = 96;
      const a0 = -Math.PI * 0.62;
      const tiltA = -0.05;
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const a = a0 + Math.PI * 2 * 1.07 * u;
        const wob = 1 + 0.025 * LSM.noise(u * 6, seed) + 0.05 * (u - 0.5);
        const px0 = Math.cos(a) * rx * wob;
        const py0 = Math.sin(a) * ry * wob;
        pts.push([cx + px0 * Math.cos(tiltA) - py0 * Math.sin(tiltA), cy + px0 * Math.sin(tiltA) + py0 * Math.cos(tiltA)]);
      }
      paths.push([smoothPath(pts), 1]);
    } else if (kind === "box") {
      const x0 = x - pad;
      const y0 = y - pad;
      const x1 = x + w + pad;
      const y1 = y + hh + pad;
      const rr = Math.min(22, (x1 - x0) / 4, (y1 - y0) / 4);
      const d = `M${x0 + rr} ${y0} L${x1 - rr} ${y0} Q${x1} ${y0} ${x1} ${y0 + rr} L${x1} ${y1 - rr} Q${x1} ${y1} ${x1 - rr} ${y1} L${x0 + rr} ${y1} Q${x0} ${y1} ${x0} ${y1 - rr} L${x0} ${y0 + rr} Q${x0} ${y0} ${x0 + rr} ${y0} L${x0 + rr + Math.min(60, w * 0.2)} ${y0 - 2}`;
      paths.push([d, 1]);
    } else if (kind === "underline") {
      const yb = y + hh + pad * 0.45;
      paths.push([`M${x - pad * 0.3} ${yb + 4} Q${x + w * 0.45} ${yb + stroke * 2.6} ${x + w + pad * 0.4} ${yb - stroke * 0.6}`, 1]);
    } else if (kind === "arrow") {
      const x2 = x + w;
      const y2 = y + hh;
      const len = Math.hypot(w, hh) || 1;
      const nx = -hh / len;
      const ny = w / len;
      const bend = num(o.bend, 0.22) * len;
      const qx = (x + x2) / 2 + nx * bend;
      const qy = (y + y2) / 2 + ny * bend;
      paths.push([`M${x} ${y} Q${r3(qx)} ${r3(qy)} ${x2} ${y2}`, 0.78]);
      const tx = x2 - qx;
      const ty = y2 - qy;
      const tl0 = Math.hypot(tx, ty) || 1;
      const ux = tx / tl0;
      const uy = ty / tl0;
      const L = num(o.head, 34);
      const rot = (a) => [x2 - L * (ux * Math.cos(a) - uy * Math.sin(a)), y2 - L * (uy * Math.cos(a) + ux * Math.sin(a))];
      const p1 = rot(0.5);
      const p2 = rot(-0.5);
      paths.push([`M${r3(p1[0])} ${r3(p1[1])} L${x2} ${y2} L${r3(p2[0])} ${r3(p2[1])}`, 0.22]);
    } else throw new Error(`callout kind "${kind}" is not circle, box, underline or arrow`);
    let start = at;
    for (const [d, share] of paths) {
      const p = svgEl("path", { d, pathLength: 1, fill: "none", stroke: color, "stroke-width": stroke, "stroke-linecap": "round", "stroke-linejoin": "round" }, svg);
      p.style.strokeDasharray = "1 1";
      tl.set(p, 0, { opacity: 0 });
      tl.set(p, start, { opacity: 1 });
      tl.to(p, { start, dur: dur * share, ease: o.ease || (share < 1 ? "cubicOut" : "cubicInOut"), from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 } });
      start += dur * share;
    }
    if (o.out != null) tl.to(svg, { start: o.out, dur: 0.25, ease: "linear", to: { opacity: 0 } });
    return svg;
  };

  // 17 ----------------------------------------------------------- chips
  /** A row of pill chips that pop in one after another. */
  LSM.chips = function (tl, parent, o) {
    o = o || {};
    const style = o.style || "glass";
    const el = h("div", `lsm-chips`, { gap: num(o.gap, 16), fontSize: num(o.size, 38) }, parentOf(parent));
    if (o.width != null) el.style.width = px(o.width);
    if (o.align === "center") el.style.justifyContent = "center";
    place(el, o);
    const items = (o.items || []).map((it) => (typeof it === "string" ? { text: it } : it));
    const els = items.map((it) => {
      const chip = h("div", `lsm-chip lsm-chip-${style}`, null, el);
      if (it.icon) h("span", "lsm-chip-icon", null, chip, it.icon);
      else if (o.dots !== false) h("span", "lsm-chip-dot", { background: it.color || accent }, chip);
      h("span", "lsm-chip-text", null, chip, it.text);
      return chip;
    });
    const at = num(o.at, 0);
    const each = num(o.each, 0.08);
    tl.stagger(els, { start: at, each, dur: 0.6, ease: "back(1.8)", from: { y: 40, scale: 0.7 }, to: { y: 0, scale: 1 } });
    tl.stagger(els, { start: at, each, dur: 0.2, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    el.chips = els;
    return el;
  };

  // 18 ----------------------------------------------------------- indexBadge
  /** Big section number ("01") that rolls in, a growing rule and a label. */
  LSM.indexBadge = function (tl, parent, o) {
    o = o || {};
    const at = num(o.at, 0);
    const size = num(o.size, 140);
    const el = h("div", "lsm-badge", null, parentOf(parent));
    place(el, o);
    const numEl = h("div", "lsm-badge-num", { fontSize: size }, el);
    if (o.outline === false) numEl.style.color = o.color || accent;
    else {
      numEl.style.color = "transparent";
      numEl.style.webkitTextStroke = `${Math.max(2, size / 50)}px ${o.color || "var(--lsm-accent)"}`;
    }
    const digits = Array.from(typeof o.n === "string" ? o.n : String(num(o.n, 1)).padStart(2, "0")).map((ch) => {
      const mask = h("span", "lsm-kt-mask", null, numEl);
      return h("span", "lsm-kt-word", null, mask, ch);
    });
    tl.stagger(digits, { start: at, each: 0.08, dur: 0.9, ease: E.spring({ stiffness: 200, damping: 20 }), from: { y: size * 1.1 }, to: { y: 0 } });
    const side = h("div", "lsm-badge-side", null, el);
    const rule = h("div", "lsm-badge-rule", { width: num(o.ruleWidth, 140) }, side);
    tl.to(rule, { start: at + 0.15, dur: 0.7, ease: "expoOut", from: { scaleX: 0 }, to: { scaleX: 1 } });
    if (o.label) {
      const mask = h("div", "lsm-badge-mask", null, side);
      const label = h("div", "lsm-badge-label", { fontSize: num(o.labelSize, 32) }, mask, o.label);
      tl.to(label, { start: at + 0.25, dur: 0.7, ease: "quintOut", from: { y: 60 }, to: { y: 0 } });
    }
    return el;
  };

  // 19 ----------------------------------------------------------- reframe
  /** Shows a landscape frame being cropped to vertical around a subject, with crop marks. */
  LSM.reframe = function (tl, parent, o) {
    o = o || {};
    const at = num(o.at, 0);
    const dur = num(o.dur, 1.2);
    const width = num(o.width, 940);
    const from = o.from || [16, 9];
    const to = o.to || [9, 16];
    const height = Math.round((width * from[1]) / from[0]);
    const subject = o.subject || [40, 14, 22, 80];
    const ease = o.ease || "quartInOut";
    const el = h("div", "lsm-reframe", { width, height }, parentOf(parent));
    place(el, o);
    const dim = h("div", "lsm-reframe-layer", null, el);
    dim.dataset.reframeLayer = "dim";
    const crop = h("div", "lsm-reframe-layer", null, el);
    crop.dataset.reframeLayer = "crop";
    if (typeof o.content === "function") {
      o.content(dim);
      o.content(crop);
    }
    const ar = to[0] / to[1];
    const cw = Math.min(width, height * ar);
    const ch = Math.min(height, width / ar);
    const sx = ((subject[0] + subject[2] / 2) / 100) * width;
    const sy = ((subject[1] + subject[3] / 2) / 100) * height;
    const cx = clamp(sx, cw / 2, width - cw / 2);
    const cy = clamp(sy, ch / 2, height - ch / 2);
    const L = cx - cw / 2;
    const T = cy - ch / 2;
    tl.to(dim, { start: at, dur, ease, from: { brightness: 1, saturate: 1 }, to: { brightness: 0.32, saturate: 0.35 } });
    tl.to(crop, { start: at, dur, ease, from: { clipInset: [0, 0, 0, 0.0001] }, to: { clipInset: [(T / height) * 100, ((width - L - cw) / width) * 100, ((height - T - ch) / height) * 100, (L / width) * 100] } });
    const frame = h("div", "lsm-reframe-frame", { width, height }, el);
    for (const c of ["tl", "tr", "bl", "br"]) h("span", `lsm-crop-mark lsm-crop-${c}`, null, frame);
    h("span", "lsm-crop-third lsm-crop-v1", null, frame);
    h("span", "lsm-crop-third lsm-crop-v2", null, frame);
    tl.to(frame, { start: at, dur, ease, from: { x: 0, y: 0, width, height }, to: { x: L, y: T, width: cw, height: ch } });
    const box = h("div", "lsm-reframe-subject", { left: (subject[0] / 100) * width, top: (subject[1] / 100) * height, width: (subject[2] / 100) * width, height: (subject[3] / 100) * height }, el);
    h("span", "lsm-reframe-tag", null, box, o.subjectLabel || "SUBJECT");
    tl.to(box, { start: at - 0.45, dur: 0.45, ease: "back(1.6)", from: { scale: 1.25, opacity: 0 }, to: { scale: 1, opacity: 1 } });
    if (o.label !== false) {
      const tag = h("div", "lsm-reframe-ratio", null, el);
      const a = h("span", null, null, tag, `${from[0]}:${from[1]}`);
      const b = h("span", null, null, tag, `${to[0]}:${to[1]}`);
      tl.to(a, { start: at + dur * 0.45, dur: 0.2, ease: "linear", to: { opacity: 0 } });
      tl.to(b, { start: at + dur * 0.45, dur: 0.2, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    }
    el.crop = { x: L, y: T, width: cw, height: ch };
    return el;
  };

  // 20 ----------------------------------------------------------- cutout
  /**
   * Background-removal demo: keys a black-background image (or applies an alpha
   * mask) once at ready, then a scan line sweeps down as the background vanishes.
   */
  LSM.cutout = function (tl, parent, o) {
    o = o || {};
    if (!o.src) throw new Error("cutout needs src");
    const at = num(o.at, 0);
    const dur = num(o.dur, 1.2);
    const width = num(o.width, 720);
    const height = num(o.height, width);
    const ease = o.ease || "cubicInOut";
    const el = h("div", "lsm-cutout", { width, height }, parentOf(parent));
    place(el, o);
    const checker = h("div", "lsm-cutout-checker", null, el);
    const keyed = h("canvas", "lsm-cutout-img", null, el);
    const orig = h("canvas", "lsm-cutout-img", null, el);
    const scan = h("div", "lsm-cutout-scan", { "--scan": o.scanColor || "var(--lsm-accent-2)" }, el);
    const key = Object.assign({ threshold: 0.08, softness: 0.06 }, o.lumaKey || {});
    tl.wait(
      (async () => {
        const img = await loadImage(o.src);
        const mask = o.maskSrc ? await loadImage(o.maskSrc) : null;
        const max = num(o.maxPixels, 1400);
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * s));
        const hh = Math.max(1, Math.round(img.naturalHeight * s));
        for (const c of [keyed, orig]) {
          c.width = w;
          c.height = hh;
        }
        orig.getContext("2d").drawImage(img, 0, 0, w, hh);
        const kc = keyed.getContext("2d");
        kc.drawImage(img, 0, 0, w, hh);
        try {
          const data = kc.getImageData(0, 0, w, hh);
          const d = data.data;
          let md = null;
          if (mask) {
            const mc = document.createElement("canvas");
            mc.width = w;
            mc.height = hh;
            const mg = mc.getContext("2d");
            mg.drawImage(mask, 0, 0, w, hh);
            md = mg.getImageData(0, 0, w, hh).data;
            let opaque = true;
            for (let i = 3; i < md.length; i += 4 * 97) if (md[i] < 250) opaque = false;
            if (opaque) for (let i = 0; i < md.length; i += 4) md[i + 3] = Math.round(0.2126 * md[i] + 0.7152 * md[i + 1] + 0.0722 * md[i + 2]);
          }
          const lo = key.threshold - key.softness;
          const hi = key.threshold + key.softness;
          for (let i = 0; i < d.length; i += 4) {
            let a;
            if (md) a = md[i + 3] / 255;
            else {
              const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
              const k = clamp((l - lo) / Math.max(1e-6, hi - lo));
              a = k * k * (3 - 2 * k);
              // Undo the black background mixed into soft edges so they do not go grey.
              const inv = 1 / Math.max(a, 0.12);
              d[i] = Math.min(255, d[i] * inv);
              d[i + 1] = Math.min(255, d[i + 1] * inv);
              d[i + 2] = Math.min(255, d[i + 2] * inv);
            }
            d[i + 3] = Math.round(a * d[i + 3]);
          }
          kc.putImageData(data, 0, 0);
        } catch (err) {
          // The image could not be read back (a tainted canvas): key it with an SVG luminance filter instead.
          const id = `lsm-luma-${Math.round(key.threshold * 1000)}-${Math.round(key.softness * 1000)}`;
          if (!document.getElementById(id)) {
            const defs = svgEl("svg", { width: 0, height: 0, style: "position:absolute" }, document.body);
            const f = svgEl("filter", { id, "color-interpolation-filters": "sRGB" }, defs);
            const g = 1 / (2 * key.softness);
            svgEl("feColorMatrix", { type: "matrix", values: `1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 ${0.2126 * g} ${0.7152 * g} ${0.0722 * g} 0 ${-(key.threshold - key.softness) * g}` }, f);
          }
          keyed.style.filter = `url(#${id})`;
        }
      })(),
    );
    tl.to(orig, { start: at, dur, ease, from: { clipInset: [0, 0, 0, 0.0001] }, to: { clipInset: [100, 0, 0, 0] } });
    tl.to(scan, { start: at, dur, ease, from: { y: 0 }, to: { y: height } });
    tl.set(scan, 0, { opacity: 0 });
    tl.to(scan, { start: at - 0.12, dur: 0.12, ease: "linear", to: { opacity: 1 } });
    tl.to(scan, { start: at + dur, dur: 0.2, ease: "linear", to: { opacity: 0 } });
    tl.set(checker, 0, { opacity: 0.0 });
    tl.to(checker, { start: at, dur: 0.25, ease: "linear", to: { opacity: 1 } });
    if (o.checkerOut !== false) tl.to(checker, { start: at + dur + 0.35, dur: 0.5, ease: "cubicOut", to: { opacity: 0 } });
    el.keyed = keyed;
    return el;
  };

  // 21 ----------------------------------------------------------- captionLine
  /** One caption line timed per word: karaoke fill, pop-in words, or a moving highlight box. */
  LSM.captionLine = function (tl, parent, o) {
    o = o || {};
    const style = o.style || "karaoke";
    if (!["karaoke", "pop", "box"].includes(style)) throw new Error(`captionLine style "${style}" is not karaoke, pop or box`);
    const words = o.words || [];
    if (!words.length) return null;
    const size = num(o.size, 64);
    const width = num(o.width, LSM.W - 140);
    const color = o.color || "#ffffff";
    const active = o.activeColor || "var(--lsm-accent-2)";
    const el = h("div", `lsm-caption lsm-caption-${style}`, { width, left: num(o.x, (LSM.W - width) / 2), top: num(o.y, LSM.H - 330), fontSize: size, color, fontFamily: o.font || "var(--lsm-font-display)" }, parentOf(parent));
    if (o.weight) el.style.fontWeight = String(o.weight);
    if (o.id) el.setAttribute("data-layerstage-id", o.id);
    const spans = words.map((w) => {
      const s = h("span", "lsm-cap-word", null, el, w.text);
      if (style === "karaoke") {
        const fill = h("span", "lsm-cap-fill", { color: active }, s, w.text);
        tl.to(fill, { start: w.start, dur: Math.max(0.05, w.end - w.start), ease: "linear", from: { clipInset: [0, 100, 0, 0] }, to: { clipInset: [0, 0, 0, 0] } });
      }
      return s;
    });
    const first = words[0].start;
    const lastEnd = words[words.length - 1].end;
    // Never before 0: a fade-in that starts earlier than a set at 0 would lose to it and stay invisible.
    const tIn = Math.max(0, num(o.in, first - 0.12));
    const tOut = num(o.out, lastEnd + 0.35);
    tl.to(el, { start: tIn, dur: 0.15, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    tl.to(el, { start: tOut, dur: 0.2, ease: "linear", to: { opacity: 0 } });
    if (style === "karaoke") {
      words.forEach((w, i) => {
        tl.to(spans[i], { start: w.start, dur: 0.1, ease: "quadOut", to: { scale: 1.07 } });
        tl.to(spans[i], { start: w.end, dur: 0.25, ease: "cubicOut", to: { scale: 1 } });
      });
      tl.to(el, { start: tIn, dur: 0.35, ease: "expoOut", from: { y: 24 }, to: { y: 0 } });
    } else if (style === "pop") {
      words.forEach((w, i) => {
        tl.to(spans[i], { start: w.start, dur: 0.32, ease: "back(2)", from: { scale: 0.5, y: 18 }, to: { scale: 1, y: 0 } });
        tl.to(spans[i], { start: w.start, dur: 0.08, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
        tl.to(spans[i], { start: w.start, dur: 0.06, ease: "linear", to: { color: active } });
        tl.to(spans[i], { start: w.end, dur: 0.18, ease: "linear", to: { color } });
      });
    } else {
      const box = h("div", "lsm-cap-box", { background: active }, el);
      el.insertBefore(box, el.firstChild);
      const rects = spans.map((s) => [s.offsetLeft, s.offsetTop, s.offsetWidth, s.offsetHeight]);
      const padX = size * 0.1;
      const padY = size * 0.02;
      words.forEach((w, i) => {
        const [lx, ly, lw, lh] = rects[i];
        const target = { x: lx - padX, y: ly - padY, width: lw + padX * 2, height: lh + padY * 2 };
        if (i === 0) tl.to(box, { start: w.start, dur: 0.2, ease: "back(1.8)", from: Object.assign({}, target, { scale: 0.6 }), to: Object.assign({}, target, { scale: 1 }) });
        else tl.to(box, { start: w.start, dur: 0.16, ease: "quartOut", to: target });
        tl.to(spans[i], { start: w.start, dur: 0.06, ease: "linear", to: { color: o.boxTextColor || "#0b0c10" } });
        tl.to(spans[i], { start: w.end, dur: 0.12, ease: "linear", to: { color } });
      });
      tl.set(box, 0, { opacity: 0 });
      tl.set(box, first, { opacity: 1 });
    }
    el.words = spans;
    return el;
  };

  // 22 ----------------------------------------------------------- beatPulse
  /** Pulses an element's scale (and optionally brightness) on each beat time. */
  LSM.beatPulse = function (tl, target, o) {
    o = o || {};
    const el = resolveEl(target);
    const beats = (o.beats || []).slice().sort((a, b) => a - b);
    const amount = num(o.amount, 0.06);
    const attack = num(o.attack, 0.05);
    const decay = num(o.decay, 0.3);
    const glow = num(o.glow, 0);
    beats.forEach((b, i) => {
      const next = i + 1 < beats.length ? beats[i + 1] : Infinity;
      const dd = Math.max(0.01, Math.min(decay, next - b - attack));
      tl.to(el, { start: b, dur: attack, ease: "quadOut", to: { scale: 1 + amount } });
      tl.to(el, { start: b + attack, dur: dd, ease: "cubicOut", to: { scale: 1 } });
      if (glow) {
        tl.to(el, { start: b, dur: attack, ease: "quadOut", to: { brightness: 1 + glow } });
        tl.to(el, { start: b + attack, dur: dd, ease: "cubicOut", to: { brightness: 1 } });
      }
    });
    return el;
  };
})(typeof window !== "undefined" ? window : globalThis);
