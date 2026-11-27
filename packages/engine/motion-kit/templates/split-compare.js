/*
 * Studio template "split-compare" (original code for LayerStage, motion kit v2).
 * Before and after: two stacked panels; the second wipes in with an accent frame while the first
 * dims. Pictures, else tinted panels with the two labels.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["split-compare"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const title = D.text("title", S.slots.title);
    const head = D.kt(tl, world, { text: title, style: "slot", at: -0.12, x: 72, y: 290, size: 96, min: 50, width: 936, maxLines: 2, emphasis: D.emphasisIn(title), emphasisColor: "var(--lsm-accent)" });
    const labels = [(S.slots.items || [])[0] || "Before", (S.slots.items || [])[1] || "After"];
    const top = 290 + head.h + 40;
    const bodyH = S.slots.body ? 90 : 0;
    const ph = Math.floor((D.ZONE.bottom - 20 - bodyH - top - 30) / 2);
    const wipe = D.cue("wipe", S.duration * 0.5);
    const panels = labels.map((label, i) => {
      const p = LSM.h("div", "studio-card", { left: "72px", top: `${top + i * (ph + 30)}px`, width: "936px", height: `${ph}px` }, world);
      const pic = S.images[i];
      if (pic) D.img(p, pic.src);
      else {
        const art = LSM.h("div", "studio-fill", { background: i ? `linear-gradient(150deg, ${LSM.alpha(D.accent(), 0.42)}, ${S.look.palette.surface} 75%)` : `linear-gradient(150deg, var(--studio-line-strong), ${S.look.palette.surface} 75%)` }, p);
        const big = LSM.h("div", null, { position: "absolute", left: "40px", right: "40px", bottom: "34px", font: `700 ${D.fit(label, { size: 110, min: 48, width: 856, maxLines: 2 }).size}px/1.02 var(--lsm-font-display)`, color: i ? "var(--lsm-fg)" : "var(--lsm-muted)" }, art, label);
        void big;
      }
      LSM.h("div", `studio-label${i ? " is-accent" : ""}`, null, p, label.toUpperCase());
      return p;
    });
    const [A, B] = panels;
    tl.to(A, { start: -0.25, dur: 0.45, ease: "expoOut", from: { opacity: 0, y: 40 }, to: { opacity: 1, y: 0 } });
    LSM.maskReveal(tl, B, { at: wipe, dur: 0.5, shape: "wipe-left", ease: "expoInOut" });
    tl.to(A, { start: wipe + 0.1, dur: 0.4, ease: "cubicOut", to: { brightness: 0.5, saturate: 0.4, scale: 0.97 } });
    tl.set(B, wipe + 0.45, { boxShadow: `0 0 0 5px ${D.accent()}, 0 34px 70px -26px rgba(0,0,0,0.7)` });
    if (S.slots.body) D.kt(tl, world, { text: S.slots.body, style: "blur-in", at: wipe + 0.35, x: 72, y: top + 2 * ph + 30 + 24, size: 52, min: 36, width: 936, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)" });
    return { world, backdrop: "grid" };
  };
})();
