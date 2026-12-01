/*
 * Original LayerStage composition: a source photograph, an editorial headline and a detail insert.
 * The overview stays in place while the insert reveals the supplied focus region. No image or
 * subject is fabricated when media is absent. Every state is reconstructed by the seek timeline.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["editorial-frame"] = function (tl, stage, S) {
    const world = D.layer(stage);
    world.style.background = S.look.palette.bg;
    const tag = (el, id) => { el.setAttribute("data-layerstage-id", id); return el; };
    const text = (id, value, x, y, width, size, lines, extra) => tag(D.kt(tl, world, Object.assign({ text: value, style: "mask-up", at: -0.5, dur: 0.4, x, y, width, size, min: 38, maxLines: lines, font: "var(--lsm-font-body)" }, extra || {})), id);
    const title = D.text("title", S.slots.title);
    if (S.slots.kicker) text("editorial-kicker", S.slots.kicker, 72, 290, 936, 38, 1, { color: "var(--lsm-muted)" });
    const head = text("editorial-title", title, 72, 360, 936, 108, 3, { min: 56, maxHeight: 340, font: "var(--lsm-font-display)", emphasis: D.emphasisIn(title), emphasisColor: "var(--lsm-accent)" });
    const imageY = Math.max(650, 360 + head.h + 44);
    const imageH = Math.max(300, 1280 - imageY);
    const source = S.images[0];
    if (source) {
      const card = tag(LSM.h("div", "studio-card", { left: "72px", top: `${imageY}px`, width: "936px", height: `${imageH}px`, borderRadius: "6px" }, world), "editorial-source");
      const f = source.focus || [20, 20, 60, 60];
      const cx = f[0] + f[2] / 2, cy = f[1] + f[3] / 2;
      const at = D.cue("detail", S.duration * 0.5);
      const natural = LSM.images[source.src];
      const detail = LSM.p("framing", S.framing || "overview") === "detail";
      if (detail && natural && natural.naturalWidth && natural.naturalHeight) {
        // Fit the WHOLE supplied focus box inside the dominant panel; never trim the evidence.
        const base = Math.min(936 / natural.naturalWidth, imageH / natural.naturalHeight);
        const target = Math.min(936 / (natural.naturalWidth * Math.max(0.01, f[2] / 100)), imageH / (natural.naturalHeight * Math.max(0.01, f[3] / 100)));
        const w = natural.naturalWidth * base, h = natural.naturalHeight * base;
        const x = (936 - w) / 2, y = (imageH - h) / 2;
        const primary = tag(D.img(card, source.src, { inset: "auto", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, maxWidth: "none", transformOrigin: "0 0" }), "editorial-primary-image");
        primary.setAttribute("data-layerstage-focus", f.join(","));
        tl.to(primary, { start: at, dur: 0.65, ease: "cubicInOut", from: { x: 0, y: 0, scale: 1 }, to: { x: 468 - natural.naturalWidth * target * cx / 100 - x, y: imageH / 2 - natural.naturalHeight * target * cy / 100 - y, scale: target / base } });
      } else {
      const overview = LSM.h("div", "studio-fill", { transformOrigin: `${cx}% ${cy}%` }, card);
      tag(D.img(overview, source.src, { objectPosition: `${cx}% ${cy}%` }), "editorial-overview-image");
      tl.to(overview, { start: 0, dur: S.duration, ease: "linear", from: { scale: 1 }, to: { scale: 1.035 } });
      // A second view of the SAME licensed source. The focus box determines its actual source crop.
      const insertSize = Math.min(330, imageH - 48);
      const insert = tag(LSM.h("div", "studio-card", { left: `${1008 - insertSize - 24}px`, top: `${imageY + imageH - insertSize - 24}px`, width: `${insertSize}px`, height: `${insertSize}px`, border: "4px solid var(--lsm-accent)", borderRadius: "4px", boxShadow: "0 12px 34px rgba(0,0,0,.4)" }, world), "editorial-detail");
      if (natural && natural.naturalWidth && natural.naturalHeight) {
        const cover = Math.max(936 / natural.naturalWidth, imageH / natural.naturalHeight);
        const cw = natural.naturalWidth * cover, ch = natural.naturalHeight * cover;
        const focusBox = tag(LSM.h("div", null, { position: "absolute", left: `${(936 - cw) * cx / 100 + cw * f[0] / 100}px`, top: `${(imageH - ch) * cy / 100 + ch * f[1] / 100}px`, width: `${cw * f[2] / 100}px`, height: `${ch * f[3] / 100}px`, border: "3px solid var(--lsm-accent)", boxSizing: "border-box" }, overview), "editorial-source-focus");
        tl.set(focusBox, 0, { opacity: 0 });
        tl.to(focusBox, { start: at, dur: 0.25, ease: "cubicOut", to: { opacity: 1 } });
        const fw = Math.max(0.01, f[2] / 100), fh = Math.max(0.01, f[3] / 100);
        const scale = Math.max(insertSize / (natural.naturalWidth * fw), insertSize / (natural.naturalHeight * fh));
        const w = natural.naturalWidth * scale, h = natural.naturalHeight * scale;
        tag(D.img(insert, source.src, { inset: "auto", width: `${w}px`, height: `${h}px`, left: `${insertSize / 2 - w * cx / 100}px`, top: `${insertSize / 2 - h * cy / 100}px`, maxWidth: "none" }), "editorial-detail-image");
      }
      tl.set(insert, 0, { opacity: 0 });
      tl.to(insert, { start: at, dur: 0.42, ease: "cubicOut", from: { opacity: 0, y: 24, scale: 0.96 }, to: { opacity: 1, y: 0, scale: 1 } });
      }
      if (S.slots.items && S.slots.items[0]) {
        const value = S.slots.items[0];
        const fit = D.fit(value, { size: 46, min: 34, width: 936, maxLines: 2, maxHeight: 104, font: "var(--lsm-font-body)", lineHeight: 1.1 });
        const label = tag(LSM.h("div", null, { position: "absolute", left: "72px", top: "1320px", width: "936px", fontFamily: "var(--lsm-font-body)", fontSize: `${fit.size}px`, lineHeight: "1.1", fontWeight: "700", color: "var(--lsm-accent)" }, world, value), "editorial-detail-label");
        // Below the source and revealed by opacity, so no readable text is clipped during entrance.
        tl.set(label, 0, { opacity: 0 });
        tl.to(label, { start: at, dur: 0.25, ease: "cubicOut", to: { opacity: 1 } });
      }
    } else {
      // A real asset is required for proof beats by the registry. This is only a type-led statement.
      LSM.h("div", null, { position: "absolute", left: "72px", top: `${imageY}px`, width: "160px", height: "6px", background: "var(--lsm-accent)" }, world);
      if (S.slots.body) text("editorial-body", S.slots.body, 72, imageY + 60, 936, 72, 5, { maxHeight: 430, color: "var(--lsm-muted)" });
    }
    return { world, backdrop: "grid" };
  };
})();
