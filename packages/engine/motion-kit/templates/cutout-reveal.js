/*
 * Studio template "cutout-reveal" (original code for LayerStage, motion kit v2).
 * A 3D card where a scan line removes a picture's background, then a new backdrop glows in
 * behind the subject. Pictures on a dark background are luma-keyed; other pictures keep an oval
 * around their focus (a CSS mask, no pixel read-back); without a picture a drawn sphere is the subject.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["cutout-reveal"] = function (tl, stage, S) {
    const world = D.layer(stage);
    D.badge(tl, world, { y: 290 });
    const scanAt = D.cue("scan", 0.35);
    const swap = D.cue("swap", scanAt + 0.6);
    const pic = D.image(0);
    const size = 800;
    const cardY = 450;
    LSM.card3d(tl, world, {
      at: -0.45,
      from: "depth",
      x: (1080 - size) / 2,
      y: cardY,
      width: size,
      height: size,
      tilt: 5,
      content(el) {
        const glow = LSM.h("div", null, { position: "absolute", inset: "0", background: `radial-gradient(circle at 50% 42%, ${D.accent()} 0%, ${LSM.alpha(D.accent(), 0.45)} 34%, ${S.look.palette.surface} 78%)` }, el);
        tl.set(glow, 0, { opacity: 0 });
        tl.to(glow, { start: swap - 0.1, dur: 0.45, ease: "cubicOut", from: { opacity: 0 }, to: { opacity: 1 } });
        const luma = pic ? D.borderLuma(pic.src) : 0;
        if (!pic || (luma != null && luma < 0.12)) {
          const src = pic ? pic.src : D.sphere(720);
          const cut = LSM.cutout(tl, el, { src, at: scanAt, dur: 0.85, x: 40, y: 40, width: size - 80, height: size - 80, lumaKey: { threshold: 0.07, softness: 0.05 } });
          if (pic) cut.querySelectorAll("canvas").forEach(D.grade);
          return;
        }
        // Not on black (or unreadable): the subject is the oval around its focus.
        const f = pic.focus || [22, 12, 56, 76];
        const box = LSM.h("div", null, { position: "absolute", left: "40px", top: "40px", width: `${size - 80}px`, height: `${size - 80}px` }, el);
        const checker = LSM.h("div", "lsm-cutout-checker", null, box);
        tl.set(checker, 0, { opacity: 0 });
        tl.to(checker, { start: scanAt, dur: 0.25, ease: "linear", to: { opacity: 1 } });
        tl.to(checker, { start: swap, dur: 0.4, ease: "cubicOut", to: { opacity: 0 } });
        const subject = LSM.h("div", "studio-fill", { borderRadius: "16px", overflow: "hidden" }, box);
        D.img(subject, pic.src, { objectFit: "cover" });
        const cx = f[0] + f[2] / 2;
        const cy = f[1] + f[3] / 2;
        subject.style.webkitMaskImage = subject.style.maskImage = `radial-gradient(ellipse ${f[2] * 0.62}% ${f[3] * 0.62}% at ${cx}% ${cy}%, #000 70%, transparent 100%)`;
        const orig = LSM.h("div", "studio-fill", { borderRadius: "16px", overflow: "hidden" }, box);
        D.img(orig, pic.src, { objectFit: "cover" });
        tl.to(orig, { start: scanAt, dur: 0.85, ease: "cubicInOut", from: { clipInset: [0, 0, 0, 0.0001] }, to: { clipInset: [100, 0, 0, 0] } });
        const scan = LSM.h("div", "lsm-cutout-scan", { "--scan": "var(--lsm-accent)" }, box);
        tl.set(scan, 0, { opacity: 0 });
        tl.to(scan, { start: scanAt - 0.12, dur: 0.12, ease: "linear", to: { opacity: 1 } });
        tl.to(scan, { start: scanAt, dur: 0.85, ease: "cubicInOut", from: { y: 0 }, to: { y: size - 80 } });
        tl.to(scan, { start: scanAt + 0.85, dur: 0.2, ease: "linear", to: { opacity: 0 } });
      },
    });
    const items = (S.slots.items || []).slice(0, 3);
    if (items.length) D.chips(tl, world, items, items.map((_, i) => D.cue("chips", swap + 0.2) + i * 0.1), { x: 140, y: cardY + size + 50, size: 38 });
    return { world, backdrop: "aurora" };
  };
})();
