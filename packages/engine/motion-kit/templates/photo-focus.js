/*
 * Studio template "photo-focus" (original code for LayerStage, motion kit v2).
 * A large picture with a slow push toward its subject (image.focus), a hand-drawn circle around the
 * subject on the first emphasised word and a label. A second picture cross-fades in on the second.
 * Without a picture: a giant typographic card with the circle around the emphasised word.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["photo-focus"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const title = D.text("title", S.slots.title);
    let y = 300;
    if (S.slots.number != null) y = D.badge(tl, world, { y: 290, label: S.slots.kicker || "" }) + 30;
    else if (S.slots.kicker) {
      D.kt(tl, world, { text: S.slots.kicker.toUpperCase(), style: "mask-up", at: -0.15, x: 72, y: 300, size: 40, width: 936, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)", letterSpacing: 0.16 });
      y = 370;
    }
    const cardY = Math.max(380, y);
    const cardH = 1240 - cardY;
    const card = LSM.h("div", "studio-card", { left: "72px", top: `${cardY}px`, width: "936px", height: `${cardH}px` }, world);
    LSM.maskReveal(tl, card, { at: -0.25, dur: 0.5, shape: "wipe-up", ease: "expoOut" });
    const focusAt = D.cue("focus", S.duration * 0.45);
    const pics = S.images.slice(0, 2);
    const zoomAt = (t) => 1.04 + 0.1 * Math.min(1, Math.max(0, t / Math.max(0.5, S.duration)));
    if (pics.length) {
      const f = pics[0].focus || [30, 25, 40, 50];
      const cx = f[0] + f[2] / 2;
      const cy = f[1] + f[3] / 2;
      pics.forEach((p, i) => {
        const layer = LSM.h("div", "studio-fill", null, card);
        // Each source owns its focus; a second subject must not inherit the first picture's crop.
        const own = p.focus || [30, 25, 40, 50];
        const px = own[0] + own[2] / 2;
        const py = own[1] + own[3] / 2;
        const im = D.img(layer, p.src, { objectPosition: `${px}% ${py}%`, transformOrigin: `${px}% ${py}%` });
        tl.to(im, { start: 0, dur: S.duration, ease: "linear", from: { scale: 1.04 }, to: { scale: 1.14 } });
        if (i === 1) {
          tl.set(layer, 0, { opacity: 0 });
          tl.to(layer, { start: D.cue("swap", S.duration * 0.62), dur: 0.35, ease: "cubicOut", to: { opacity: 1 } });
        }
      });
      // Where the subject sits in the card at the circle's time (object-fit cover, zoom about the focus).
      const img = LSM.images[pics[0].src];
      if (img && img.naturalWidth) {
        const s = Math.max(936 / img.naturalWidth, cardH / img.naturalHeight);
        const dw = img.naturalWidth * s;
        const dh = img.naturalHeight * s;
        const ox = ((936 - dw) * cx) / 100;
        const oy = ((cardH - dh) * cy) / 100;
        const k = zoomAt(focusAt);
        const o = [(936 * cx) / 100, (cardH * cy) / 100];
        const rx = o[0] + (ox + (f[0] / 100) * dw - o[0]) * k;
        const ry = o[1] + (oy + (f[1] / 100) * dh - o[1]) * k;
        const rw = (f[2] / 100) * dw * k;
        const rh = (f[3] / 100) * dh * k;
        const x0 = Math.max(10, rx);
        const y0 = Math.max(10, ry);
        LSM.callout(tl, world, { kind: "circle", rect: [72 + x0, cardY + y0, Math.min(916 - x0, rw), Math.min(cardH - 20 - y0, rh)], at: focusAt, dur: 0.5, color: "var(--lsm-accent)", stroke: 7, seed: S.seed });
      }
    } else {
      const art = LSM.h("div", "studio-fill", { background: `radial-gradient(circle at 70% 20%, ${LSM.alpha(D.accent(), 0.28)}, transparent 55%), linear-gradient(160deg, ${S.look.palette.tint}, ${S.look.palette.surface})` }, card);
      const big = D.kt(tl, art, { text: title.toUpperCase(), style: "split-chars", at: -0.1, x: 50, y: 70, size: 200, min: 80, width: 836, maxLines: 4, maxHeight: cardH - 140, emphasis: D.emphasisIn(title), emphasisColor: "var(--lsm-accent)" });
      const em = D.emphasisIn(title);
      if (em.length) {
        const w = big.words[em[0]];
        const [x0, y0, ww, hh] = D.posIn(w, world);
        LSM.callout(tl, world, { kind: "circle", rect: [x0, y0, ww, hh], at: focusAt, dur: 0.5, color: "var(--lsm-accent)", stroke: 7, seed: S.seed });
      }
    }
    if (pics.length || S.slots.kicker) {
      const label = pics.length ? title : S.slots.kicker;
      D.kt(tl, world, { text: label, style: "slot", at: D.cue("labelIn", 0.1), x: 72, y: 1280, size: 84, min: 44, width: 936, maxLines: 2, emphasis: D.emphasisIn(label), emphasisColor: "var(--lsm-accent)" });
    }
    return { world, backdrop: "gradient-drift" };
  };
})();
