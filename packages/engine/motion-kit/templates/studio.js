/*
 * Studio reel templates: shared helpers (window.STUDIO_KIT) and the scene runner (STUDIO_RUN).
 * Original code written for LayerStage on motion kit v2 (window.LSM); no third-party code.
 *
 * window.STUDIO is written by studio-reel.ts: the scene's timing (cuts from the subshot plan, beats,
 * spoken words, cue times), its slots (title, kicker, body, items, number, stat, quote, emphasis),
 * pictures, look and HUD. All times are seconds from the start of this scene. A template is
 * window.STUDIO_TEMPLATES[id] = (tl, stage, data) => ({ world, backdrop, camera }).
 *
 * Design rules the helpers enforce: content stays between the HUD (top 220 px) and the caption
 * band (bottom 340 px); text is at least 34 px; two fonts (display and body) and one accent colour;
 * every entrance of the main subject starts before 0 s so it is on screen within 3 frames of the cut.
 */
(function () {
  "use strict";
  const S = window.STUDIO;
  const D = (window.STUDIO_KIT = { S });
  window.STUDIO_TEMPLATES = window.STUDIO_TEMPLATES || {};
  const h = (...a) => LSM.h(...a);
  D.ZONE = { top: 270, bottom: 1530, left: 72, right: 1008, width: 936 };
  D.MIN_TEXT = 34;

  /** A slot's text, or a parameter the person changed in LayerStage (title). */
  D.text = (key, fallback) => {
    const v = key === "title" ? LSM.p("title", fallback) : fallback;
    return v == null ? "" : String(v);
  };
  D.cue = (name, fallback) => {
    const v = S.cues ? S.cues[name] : undefined;
    return typeof v === "number" && isFinite(v) ? v : fallback;
  };
  D.cues = (name) => {
    const v = S.cues ? S.cues[name] : undefined;
    return Array.isArray(v) ? v : typeof v === "number" ? [v] : [];
  };
  D.layer = (parent) => h("div", "lsm-layer", null, parent);
  D.norm = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");

  D.theme = (stage) => {
    const L = S.look;
    const p = L.palette;
    const dark = L.theme !== "paper";
    const set = (k, v) => stage.style.setProperty(k, v);
    set("--lsm-accent", LSM.p("accent", L.accent));
    set("--lsm-accent-2", LSM.p("accent", L.accent));
    set("--lsm-bg", p.bg);
    set("--lsm-fg", p.fg);
    set("--lsm-muted", p.muted);
    set("--lsm-surface", dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)");
    set("--lsm-line", p.line);
    set("--studio-line", p.line);
    set("--studio-line-strong", dark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.2)");
    set("--studio-chip", dark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.7)");
    set("--studio-panel", dark ? p.surface : "#ffffff");
    set("--studio-tint", p.tint);
    set("--studio-on-accent", "#0b0c10");
    set("--studio-grade", L.grade_filter || "none");
    set("--lsm-font-display", `'${L.fonts.display.family}', sans-serif`);
    set("--lsm-font-body", `'${L.fonts.body.family}', sans-serif`);
    stage.style.background = p.bg;
    document.body.style.background = p.bg;
  };
  D.accent = () => LSM.p("accent", S.look.accent);

  /** The 1080x1920 design layer, scaled to fit other stage sizes (letterboxed on the theme colour). */
  D.design = (stage) => {
    const el = h("div", "studio-design", null, stage);
    const W = S.stage.width;
    const H = S.stage.height;
    const s = Math.min(W / 1080, H / 1920);
    if (Math.abs(s - 1) > 1e-6 || W !== 1080 || H !== 1920) el.style.transform = `translate(${(W - 1080 * s) / 2}px, ${(H - 1920 * s) / 2}px) scale(${s})`;
    return el;
  };

  // ------------------------------------------------------------ text

  let probe = null;
  /** The largest size (<= o.size, >= 34 px) at which text fits o.width, o.maxLines and o.maxHeight. Returns { size, lines, height }. */
  D.fit = (text, o) => {
    o = o || {};
    const min = Math.max(D.MIN_TEXT, o.min || D.MIN_TEXT);
    let size = Math.max(min, o.size || 120);
    const lh = o.lineHeight || 1.04;
    // Inside the stage, where the theme's font variables are defined.
    if (!probe) probe = h("div", null, { position: "absolute", left: "-20000px", top: "0", visibility: "hidden", whiteSpace: "normal" }, LSM.stage || document.body);
    LSM.setStyle(probe, { width: `${o.width || D.ZONE.width}px`, fontFamily: o.font || "var(--lsm-font-display)", fontWeight: String(o.weight || 700), lineHeight: String(lh), letterSpacing: `${o.letterSpacing || 0}em`, textAlign: o.align || "left" });
    probe.textContent = "";
    const spans = [];
    String(text || "").split("\n").forEach((line, li) => {
      if (li) probe.appendChild(document.createElement("br"));
      const parts = line.split(/\s+/).filter(Boolean);
      parts.forEach((w, j) => {
        spans.push(h("span", null, { display: "inline-block", whiteSpace: "nowrap" }, probe, w));
        if (j < parts.length - 1) probe.appendChild(document.createTextNode(" "));
      });
    });
    const width = o.width || D.ZONE.width;
    let lines = 1;
    for (let k = 0; k < 40; k++) {
      probe.style.fontSize = `${size}px`;
      const widest = spans.reduce((m, s) => Math.max(m, s.offsetWidth), 0);
      lines = new Set(spans.map((s) => s.offsetTop)).size || 1;
      const height = lines * size * lh;
      if (widest <= width * 0.99 && (!o.maxLines || lines <= o.maxLines) && (!o.maxHeight || height <= o.maxHeight)) break;
      if (size <= min) {
        size = min;
        break;
      }
      size = Math.max(min, Math.floor(size * 0.94));
    }
    return { size, lines, height: Math.round(lines * size * lh) };
  };
  /** Kinetic text fitted to its box. o: LSM.kineticText options plus size (largest), min, maxLines, maxHeight. Returns the element with .size and .h. */
  D.kt = (tl, parent, o) => {
    const f = D.fit(o.text, { size: o.size, min: o.min, width: o.width, maxLines: o.maxLines, maxHeight: o.maxHeight, font: o.font, letterSpacing: o.letterSpacing, lineHeight: o.lineHeight, align: o.align });
    const el = LSM.kineticText(tl, parent, Object.assign({}, o, { size: f.size }));
    el.size = f.size;
    el.h = f.height;
    return el;
  };
  /** Indices of the words of `text` that match the emphasis words. */
  D.emphasisIn = (text, words) => {
    const want = new Set((words || S.slots.emphasis || []).flatMap((e) => String(e).split(/\s+/)).map(D.norm).filter(Boolean));
    const out = [];
    String(text || "").split(/\s+/).filter(Boolean).forEach((w, i) => want.has(D.norm(w)) && out.push(i));
    return out;
  };
  /** Splits text into a lead and a punch word: the last emphasised word, else the last word. */
  D.punch = (text) => {
    const parts = String(text || "").split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return { lead: "", punch: parts[0] || "", tail: "" };
    const em = D.emphasisIn(text);
    const k = em.length ? em[em.length - 1] : parts.length - 1;
    return { lead: parts.slice(0, k).join(" "), punch: parts[k], tail: parts.slice(k + 1).join(" ") };
  };
  /** Spoken start of a word of this scene (normalised), or the fallback. */
  D.mark = (word, fallback) => {
    const k = D.norm(word);
    return S.marks && S.marks[k] != null ? S.marks[k] : fallback;
  };

  // ------------------------------------------------------------ pictures and art

  D.grade = (el) => {
    el.classList.add("studio-graded");
    return el;
  };
  D.img = (parent, src, style) => {
    const im = h("img", "studio-fill", style || null, parent);
    im.src = src;
    return D.grade(im);
  };
  D.image = (i) => S.images[i] || null;
  /** Average luma (0..1) of a picture's border, or null when its pixels cannot be read. */
  D.borderLuma = (src) => {
    try {
      const img = LSM.images[src];
      if (!img) return null;
      const c = document.createElement("canvas");
      c.width = 48;
      c.height = 48;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 48, 48);
      const d = g.getImageData(0, 0, 48, 48).data;
      let sum = 0;
      let n = 0;
      for (let y = 0; y < 48; y++)
        for (let x = 0; x < 48; x++) {
          if (x > 2 && x < 45 && y > 2 && y < 45) continue;
          const i = (y * 48 + x) * 4;
          sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          n++;
        }
      return sum / n;
    } catch (e) {
      return null;
    }
  };
  /** A drawn glossy sphere on black (data URL), the subject when a cut-out has no picture. */
  D.sphere = (size) => {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    g.fillStyle = "#000";
    g.fillRect(0, 0, size, size);
    const r = size * 0.36;
    const cx = size / 2;
    const cy = size / 2;
    const acc = LSM.parseColor(D.accent()) || [198, 255, 61, 1];
    const body = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    body.addColorStop(0, "rgb(255,255,255)");
    body.addColorStop(0.18, `rgb(${acc[0]},${acc[1]},${acc[2]})`);
    body.addColorStop(0.75, `rgb(${Math.round(acc[0] * 0.35)},${Math.round(acc[1] * 0.35)},${Math.round(acc[2] * 0.35)})`);
    body.addColorStop(1, "rgb(20,22,30)");
    g.fillStyle = body;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.5)";
    g.lineWidth = size * 0.012;
    g.beginPath();
    g.ellipse(cx, cy, r * 1.45, r * 0.38, -0.35, 0, Math.PI * 2);
    g.stroke();
    return c.toDataURL("image/png");
  };
  /** Text-only stand-in for a picture: a tinted card with a label and its number. */
  D.art = (parent, i, label) => {
    const el = h("div", "studio-art", { background: `linear-gradient(${150 + i * 37}deg, ${LSM.alpha(D.accent(), 0.16 + 0.1 * (i % 3))}, ${S.look.palette.surface} 70%)` }, parent);
    h("div", "studio-art-num", null, el, String(i + 1).padStart(2, "0"));
    if (label) {
      const t = h("div", null, null, el, label);
      t.style.fontSize = `${Math.max(D.MIN_TEXT, Math.min(48, D.fit(label, { size: 48, width: Math.max(120, (parent.offsetWidth || 300) - 64), maxLines: 3 }).size))}px`;
    }
    return el;
  };
  /** Text-only landscape: sky, hills and a subject block (for reframe without a picture). */
  D.landscape = (parent) => {
    const a = D.accent();
    const el = h("div", "studio-fill", { background: `linear-gradient(180deg, ${S.look.palette.tint}, ${S.look.palette.surface} 62%, ${S.look.palette.bg})` }, parent);
    h("div", null, { position: "absolute", left: "-10%", right: "-10%", bottom: "-20%", height: "62%", borderRadius: "50% 50% 0 0", background: LSM.alpha(a, 0.18) }, el);
    h("div", null, { position: "absolute", left: "30%", right: "-30%", bottom: "-28%", height: "60%", borderRadius: "50% 50% 0 0", background: LSM.alpha(a, 0.28) }, el);
    h("div", null, { position: "absolute", left: "45%", top: "22%", width: "10%", aspectRatio: "1", borderRadius: "50%", background: `radial-gradient(circle at 35% 35%, #fff, ${a})` }, el);
    h("div", null, { position: "absolute", left: "45.5%", top: "40%", width: "9%", height: "40%", borderRadius: "40% 40% 8% 8%", background: `linear-gradient(180deg, ${a}, ${LSM.alpha(a, 0.4)})` }, el);
    return el;
  };
  /** A drawn presenter silhouette (phone screens without a picture). */
  D.presenter = (parent) => {
    const a = D.accent();
    h("div", "studio-fill", { background: `linear-gradient(180deg, ${S.look.palette.tint}, ${S.look.palette.surface})` }, parent);
    const p = h("div", "studio-presenter", null, parent);
    h("i", null, { position: "absolute", left: "28%", top: "0", width: "44%", aspectRatio: "1", borderRadius: "50%", background: "linear-gradient(160deg,#e9c2a6,#b98468)" }, p);
    h("i", null, { position: "absolute", left: "0", top: "36%", width: "100%", height: "70%", borderRadius: "44% 44% 8% 8%", background: `linear-gradient(180deg, ${a}, ${LSM.alpha(a, 0.35)})` }, p);
  };

  // ------------------------------------------------------------ pieces

  /** Index badge ("01" + label) when the segment has a number, else a label line; returns its bottom y. */
  D.badge = (tl, parent, o) => {
    o = o || {};
    const y = o.y != null ? o.y : 290;
    const label = o.label != null ? o.label : S.slots.kicker || (S.slots.number != null ? D.text("title", S.slots.title) : "");
    if (S.slots.number != null && String(S.slots.number).trim()) {
      const n = String(S.slots.number).trim();
      const text = label ? String(label).toUpperCase() : "";
      const lsize = text ? Math.max(D.MIN_TEXT, D.fit(text, { size: 38, width: 640, maxLines: 1, letterSpacing: 0.18, font: "var(--lsm-font-body)" }).size) : 34;
      LSM.indexBadge(tl, parent, { n: /^\d$/.test(n) ? `0${n}` : n, label: text, x: 72, y, at: o.at != null ? o.at : -0.15, size: 116, labelSize: lsize, ruleWidth: 150 });
      return y + 120;
    }
    if (!label || o.label === false) return y;
    D.kt(tl, parent, { text: String(label).toUpperCase(), style: "mask-up", at: o.at != null ? o.at : -0.15, x: 72, y, size: 40, width: 936, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)", letterSpacing: 0.16 });
    return y + 60;
  };
  /** Pills, each popping in at its own time. */
  D.chips = (tl, parent, items, times, o) => {
    o = o || {};
    const row = h("div", "lsm-chips", { gap: "16px", fontSize: `${Math.max(D.MIN_TEXT, o.size || 40)}px`, width: `${o.width || 936}px`, justifyContent: o.align === "center" ? "center" : "flex-start" }, parent);
    LSM.place(row, { x: o.x != null ? o.x : 72, y: o.y || 1300 });
    (items || []).forEach((text, i) => {
      const chip = h("div", "lsm-chip lsm-chip-glass", null, row);
      h("span", "lsm-chip-dot", { background: D.accent() }, chip);
      h("span", "lsm-chip-text", null, chip, text);
      const at = times && times[i] != null ? times[i] : (o.at || 0) + i * 0.1;
      tl.to(chip, { start: at, dur: 0.55, ease: "back(1.8)", from: { y: 40, scale: 0.7 }, to: { y: 0, scale: 1 } });
      tl.to(chip, { start: at, dur: 0.18, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
    });
    return row;
  };

  /** Position of el inside an ancestor, from layout (transforms ignored): [x, y, w, h]. */
  D.posIn = (el, ancestor) => {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== ancestor; n = n.offsetParent) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    return [x, y, el.offsetWidth, el.offsetHeight];
  };

  /** Brand, list index and a progress bar for the whole video (outside the camera layer). */
  D.hud = (tl, root) => {
    const brand = h("div", "studio-hud-brand", null, root);
    brand.setAttribute("data-layerstage-id", "studio-brand");
    const dot = h("span", "studio-hud-dot", null, brand);
    h("span", null, null, brand, S.hud.brand);
    if (S.hud.index) h("div", "studio-hud-idx", null, root, S.hud.index).setAttribute("data-layerstage-id", "studio-index");
    const track = h("div", "studio-hud-track", null, root);
    const fill = h("div", "studio-hud-fill", null, track);
    tl.keys(fill, "width", [[0, (936 * S.start) / S.total], [S.duration, (936 * (S.start + S.duration)) / S.total, "linear"]]);
    if (S.beats.length) LSM.beatPulse(tl, dot, { beats: S.beats, amount: 0.6, glow: 0.7, decay: 0.3 });
  };
  D.credit = (root, text) => {
    const el = h("div", "studio-credit", null, root, text);
    el.setAttribute("data-layerstage-id", "studio-credit");
    return el;
  };

  /**
   * Hard cuts on the planned subshots: each subshot is a new framing of the same scene with a slow creep.
   * Scales stay small and are centred on the content zone, so content never enters the HUD or caption band.
   */
  D.camera = (tl, world, opts) => {
    opts = opts || {};
    const looks = Object.assign(
      { establish: { scale: 1 }, "cut-in": { scale: 1.07 }, insert: { scale: 1.075, y: -8 }, "punch-in": { scale: 1.055 }, reframe: { scale: 1.035, x: 26 }, "text-hit": { scale: 1.045 }, hold: { scale: 1.02 } },
      opts.looks || {},
    );
    const cuts = S.cuts && S.cuts.length ? S.cuts : [{ t: 0, kind: "establish" }];
    const keys = [];
    cuts.forEach((c, i) => {
      const end = i + 1 < cuts.length ? cuts[i + 1].t : S.duration;
      const look = Object.assign({ scale: 1, x: 0, y: 0 }, looks[c.kind] || {});
      if (c.kind === "reframe" && i % 2) look.x = -look.x;
      const creep = Object.assign({}, look, { scale: look.scale * 1.012 });
      keys.push([i === 0 ? 0 : c.t, look]);
      keys.push([Math.max((i === 0 ? 0 : c.t) + 0.02, end - 0.0005), creep, "linear"]);
    });
    LSM.camera(tl, world, { keys, punches: opts.punches || [], shake: opts.shake || [], origin: "50% 46.875%" });
  };

  D.backdrop = (tl, root, kind) => {
    const p = S.look.palette;
    const a = D.accent();
    const colors = kind === "grid" || kind === "dots" ? [p.bg, p.surface, p.tint] : [p.bg, LSM.alpha(a, 0.16), p.tint, p.surface];
    return LSM.background(tl, root, { kind: kind || "grid", colors, speed: kind === "aurora" ? 0.7 : 0.6, seed: S.seed });
  };

  window.STUDIO_RUN = function () {
    const seen = new Set();
    const fonts = [S.look.fonts.display, S.look.fonts.body].filter((f) => f && !seen.has(f.url) && seen.add(f.url));
    LSM.scene({
      duration: S.duration,
      width: S.stage.width,
      height: S.stage.height,
      fonts,
      images: S.images.map((i) => i.src),
      build(tl, stage) {
        D.theme(stage);
        const root = D.design(stage);
        LSM.W = 1080;
        LSM.H = 1920;
        const fn = window.STUDIO_TEMPLATES[S.template];
        if (typeof fn !== "function") throw new Error(`No studio template "${S.template}" (load ${S.template}.js after studio.js)`);
        const out = fn(tl, root, S) || {};
        D.backdrop(tl, root, out.backdrop || "grid");
        if (out.world) D.camera(tl, out.world, out.camera);
        D.hud(tl, root);
        if (S.credit) D.credit(root, S.credit);
        const texture = LSM.p("grain", S.look.palette.grain);
        const grain = typeof texture === "number" && Number.isFinite(texture) ? Math.max(0, Math.min(0.08, texture)) : S.look.palette.grain;
        if (grain > 0) LSM.grain(tl, root, { amount: grain, seed: S.seed + 1 });
      },
    });
    // Sample the actual visual and spoken handovers as well as uniform frames.
    const cueTimes = Object.values(S.cues || {}).flat().filter(Number.isFinite);
    window.layerstage.reviewTimes = [...new Set([0, ...(S.cuts || []).map((c) => c.t), ...cueTimes, S.duration])].filter((t) => t >= 0 && t <= S.duration).sort((a, b) => a - b);
  };
})();
