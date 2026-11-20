/*
 * LayerStage scene kit (original, written for LayerStage; no third-party code).
 * Deterministic Canvas 2D helpers: every frame is a pure function of t.
 * A scene calls K.run({ duration, files, fonts, setup, draw }).
 * LayerStage's renderer calls window.layerstage.seek(t) for every frame.
 */
(function () {
  const W = 1080;
  const H = 1920;
  const K = (window.K = {});
  K.W = W;
  K.H = H;
  K.params = (() => {
    try {
      return JSON.parse(decodeURIComponent(location.hash.replace(/^#params=/, "")) || "{}");
    } catch (e) {
      return {};
    }
  })();
  /** A parameter: the value LayerStage passed, else the scene's declared default (window.K_DEFAULTS), else the fallback. */
  K.defaults = window.K_DEFAULTS || {};
  K.p = (key, fallback) => (K.params[key] !== undefined ? K.params[key] : K.defaults[key] !== undefined ? K.defaults[key] : fallback);

  // ---- math
  K.clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  K.lerp = (a, b, t) => a + (b - a) * t;
  K.prog = (t, a, b) => K.clamp((t - a) / (b - a));
  K.ease = {
    out: (x) => 1 - Math.pow(1 - x, 3),
    out5: (x) => 1 - Math.pow(1 - x, 5),
    inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    back: (x) => {
      const c1 = 1.4;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    },
  };
  /** Seeded generator (mulberry32): the same seed gives the same numbers on every render. */
  K.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  /** Quantise time to n updates per second (stepped, hand-made motion). */
  K.step = (t, n) => Math.floor(t * n) / n;

  // ---- canvas
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  K.ctx = ctx;

  K.load = async (files) => {
    const out = {};
    await Promise.all(
      Object.entries(files).map(async ([key, src]) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        out[key] = img;
      }),
    );
    return out;
  };
  K.fonts = async (fonts) => {
    for (const [family, src] of Object.entries(fonts)) {
      const f = new FontFace(family, `url(${src})`);
      await f.load();
      document.fonts.add(f);
    }
  };

  /** Draws an image covering a w*h box centred at (cx, cy), scaled and rotated, with an optional focus point (0..1) kept in view. */
  K.cover = (img, o = {}) => {
    const w = o.w ?? W;
    const h = o.h ?? H;
    const cx = o.cx ?? W / 2;
    const cy = o.cy ?? H / 2;
    const s = Math.max(w / img.width, h / img.height) * (o.scale ?? 1);
    const fx = o.fx ?? 0.5;
    const fy = o.fy ?? 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    if (o.rot) ctx.rotate((o.rot * Math.PI) / 180);
    if (o.clip !== false) {
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, h);
      ctx.clip();
    }
    if (o.filter) ctx.filter = o.filter;
    const dw = img.width * s;
    const dh = img.height * s;
    // Keep the focus point near the box centre without showing past the image edge.
    const ox = K.clamp(dw * (0.5 - fx), -(dw - w) / 2, (dw - w) / 2);
    const oy = K.clamp(dh * (0.5 - fy), -(dh - h) / 2, (dh - h) / 2);
    ctx.drawImage(img, -dw / 2 + ox + (o.dx ?? 0), -dh / 2 + oy + (o.dy ?? 0), dw, dh);
    ctx.restore();
  };

  /** A photographic print: white border, soft shadow, slight rotation. */
  K.print = (img, o) => {
    const { x, y, w, h } = o;
    const b = o.border ?? Math.round(w * 0.045);
    const bottom = o.bottom ?? b;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(((o.rot ?? 0) * Math.PI) / 180);
    const sc = o.scale ?? 1;
    ctx.scale(sc, sc);
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.shadowColor = `rgba(0,0,0,${o.shadow ?? 0.55})`;
    ctx.shadowBlur = o.blur ?? 38;
    ctx.shadowOffsetY = o.lift ?? 18;
    ctx.fillStyle = o.paper ?? "#f3efe6";
    ctx.fillRect(-w / 2 - b, -h / 2 - b, w + 2 * b, h + b + bottom);
    ctx.shadowColor = "transparent";
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.clip();
    const s = Math.max(w / img.width, h / img.height) * (o.zoom ?? 1);
    const fx = o.fx ?? 0.5;
    const fy = o.fy ?? 0.5;
    const dw = img.width * s;
    const dh = img.height * s;
    const ox = K.clamp(dw * (0.5 - fx), -(dw - w) / 2, (dw - w) / 2);
    const oy = K.clamp(dh * (0.5 - fy), -(dh - h) / 2, (dh - h) / 2);
    if (o.filter) ctx.filter = o.filter;
    ctx.drawImage(img, -dw / 2 + ox, -dh / 2 + oy, dw, dh);
    ctx.filter = "none";
    // A faint sheen across the print.
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, "rgba(255,255,255,0.10)");
    g.addColorStop(0.5, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    if (o.label) {
      ctx.fillStyle = o.labelColor ?? "#2a2a2a";
      ctx.font = `${o.labelSize ?? 30}px ${o.labelFont ?? "Grotesk"}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(o.label, -w / 2, h / 2 + bottom / 2 + b * 0.25);
    }
    ctx.restore();
  };

  /** A glowing pin with a ring. */
  K.pin = (x, y, r, color, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = color;
    ctx.shadowBlur = r * 3;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, r * 0.22);
    ctx.globalAlpha = alpha * 0.55;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  /** A leader line drawn to a share p of its length. */
  K.line = (x1, y1, x2, y2, p, color = "rgba(255,255,255,0.9)", width = 3) => {
    if (p <= 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(K.lerp(x1, x2, p), K.lerp(y1, y2, p));
    ctx.stroke();
    ctx.restore();
  };

  /** A path (list of points) drawn to a share p of its length. */
  K.path = (pts, p, color, width = 4, dash) => {
    if (p <= 0 || pts.length < 2) return;
    const seg = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      seg.push(d);
      total += d;
    }
    let left = total * K.clamp(p);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length && left > 0; i++) {
      const d = seg[i - 1];
      const k = Math.min(1, left / d);
      ctx.lineTo(K.lerp(pts[i - 1][0], pts[i][0], k), K.lerp(pts[i - 1][1], pts[i][1], k));
      left -= d;
    }
    ctx.stroke();
    ctx.restore();
  };

  /** Small mono-style annotation text. */
  K.label = (text, x, y, o = {}) => {
    ctx.save();
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.fillStyle = o.color ?? "rgba(255,255,255,0.92)";
    ctx.font = `${o.weight ?? ""} ${o.size ?? 30}px ${o.font ?? "Grotesk"}`;
    ctx.textAlign = o.align ?? "left";
    ctx.textBaseline = "middle";
    if (o.track) ctx.letterSpacing = `${o.track}px`;
    if (o.glow) {
      ctx.shadowColor = o.glow;
      ctx.shadowBlur = 14;
    }
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  // ---- texture
  const noise = document.createElement("canvas");
  noise.width = 270;
  noise.height = 480;
  const nctx = noise.getContext("2d");
  const nimg = nctx.createImageData(noise.width, noise.height);
  /** Film grain that changes on every frame (seeded by frame number). */
  K.grain = (t, amount = 0.07, fps = 30) => {
    const r = K.rng(Math.floor(t * fps) * 7919 + 17);
    const d = nimg.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (r() * 255) | 0;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    nctx.putImageData(nimg, 0, 0);
    ctx.save();
    ctx.globalAlpha = amount;
    ctx.globalCompositeOperation = "overlay";
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(noise, 0, 0, W, H);
    ctx.restore();
  };
  K.vignette = (strength = 0.55) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.22, W / 2, H / 2, H * 0.72);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  /** A stationary paper sheet (texture fixed to the sheet, not the frame). */
  K.paperTexture = (color = "#ece6da", seed = 3) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = color;
    g.fillRect(0, 0, W, H);
    const r = K.rng(seed);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${r() * 0.05})`;
      g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3);
    }
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(90,70,40,${0.02 + r() * 0.03})`;
      g.lineWidth = 1;
      g.beginPath();
      const y = r() * H;
      g.moveTo(0, y);
      g.bezierCurveTo(W * 0.3, y + (r() - 0.5) * 60, W * 0.7, y + (r() - 0.5) * 60, W, y + (r() - 0.5) * 40);
      g.stroke();
    }
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(60,40,20,0.22)");
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    return c;
  };
  /** A white flash that peaks at `at` (seconds) and lasts `len`. */
  K.flash = (t, at, len = 0.1, color = "255,255,255") => {
    const a = 1 - Math.abs(t - at) / len;
    if (a <= 0) return;
    ctx.fillStyle = `rgba(${color},${K.clamp(a)})`;
    ctx.fillRect(0, 0, W, H);
  };

  /** Starts a scene: loads files and fonts, then exposes window.layerstage.seek. */
  K.run = async ({ duration, files = {}, fonts = {}, setup, draw }) => {
    // Declared at once, before anything loads: the renderer awaits `ready` before the first seek,
    // so frame 0 is never captured from an empty page.
    let done;
    const ready = new Promise((r) => (done = r));
    let frame = () => {};
    window.layerstage = { duration, ready, seek: async (t) => { await ready; frame(Math.max(0, Math.min(duration, t))); } };
    await K.fonts(fonts);
    const img = await K.load(files);
    const state = setup ? await setup(img) : {};
    frame = (t) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.filter = "none";
      ctx.clearRect(0, 0, W, H);
      draw(t, img, state);
    };
    frame(0);
    done(true);
  };
})();
