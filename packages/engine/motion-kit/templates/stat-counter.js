/*
 * Studio template "stat-counter" (original code for LayerStage, motion kit v2).
 * A giant number counts up and lands on its spoken time with a punch, a glow and a filling bar;
 * its label and an optional headline below.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["stat-counter"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const st = S.slots.stat || { value: Number(S.slots.number) || 0, label: S.slots.title || "" };
    const value = Number(st.value) || 0;
    const dec = Number.isInteger(value) ? 0 : Math.min(2, (String(value).split(".")[1] || "").length);
    const pattern = dec ? `0,0.${"0".repeat(dec)}` : "0,0";
    const fmt = (v) => `${st.prefix || ""}${LSM.formatNumber(v, pattern)}${st.suffix || ""}`;
    const land = D.cue("land", S.duration * 0.55);
    const from = D.cue("countFrom", Math.max(0, land - 1));
    let y = 360;
    if (S.slots.kicker) {
      D.kt(tl, world, { text: S.slots.kicker.toUpperCase(), style: "mask-up", at: -0.15, x: 72, y: 330, size: 44, width: 936, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)", letterSpacing: 0.14 });
      y = 420;
    }
    const f = D.fit(fmt(value), { size: 330, min: 120, width: 936, maxLines: 1, lineHeight: 1 });
    const glow = LSM.h("div", null, { position: "absolute", left: "40px", top: `${y - 60}px`, width: "1000px", height: `${f.size + 120}px`, borderRadius: "50%", background: `radial-gradient(closest-side, ${LSM.alpha(D.accent(), 0.5)}, transparent)` }, world);
    tl.to(glow, { start: -0.2, dur: 0.5, ease: "cubicOut", from: { opacity: 0 }, to: { opacity: 0.35 } });
    tl.to(glow, { start: land, dur: 0.08, ease: "quadOut", to: { opacity: 0.85, scale: 1.08 } });
    tl.to(glow, { start: land + 0.08, dur: 0.7, ease: "cubicOut", to: { opacity: 0.4, scale: 1 } });
    const num = LSM.h("div", "lsm-counter", { position: "absolute", left: "72px", top: `${y}px`, width: "936px", font: `700 ${f.size}px/1 var(--lsm-font-display)`, color: "var(--lsm-accent)", whiteSpace: "nowrap" }, world, fmt(0));
    tl.to(num, { start: -0.25, dur: 0.45, ease: "expoOut", from: { opacity: 0, y: 40 }, to: { opacity: 1, y: 0 } });
    LSM.counter(tl, num, { from: 0, to: value, at: from, dur: Math.max(0.2, land - from), ease: "expoOut", format: fmt });
    LSM.wordHit(tl, num, { at: land, scale: 1.08, origin: "0% 60%" });
    y += f.size + 40;
    LSM.progress(tl, world, { at: from, dur: Math.max(0.2, land - from), width: 936, height: 14, x: 72, y, color: "var(--lsm-accent)", ease: "expoOut" });
    y += 70;
    if (st.label) {
      const label = D.kt(tl, world, { text: st.label, style: "mask-up", at: D.cue("labelIn", land + 0.1), x: 72, y, size: 76, min: 44, width: 936, maxLines: 3 });
      y += label.h + 40;
    }
    const title = D.text("title", S.slots.title);
    if (title && title !== st.label && y + 120 < D.ZONE.bottom) D.kt(tl, world, { text: title, style: "blur-in", at: Math.min(S.duration - 0.5, land + 0.35), x: 72, y, size: 54, min: 36, width: 936, maxLines: 2, font: "var(--lsm-font-body)", color: "var(--lsm-muted)" });
    return { world, backdrop: "aurora" };
  };
})();
