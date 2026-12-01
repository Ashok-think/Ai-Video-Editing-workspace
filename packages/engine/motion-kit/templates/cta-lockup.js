/*
 * Studio template "cta-lockup" (original code for LayerStage, motion kit v2).
 * A closing statement whose punch word lands on its spoken time, then a zoom-through (on the music's
 * stinger when there is one) to the lockup: name, line, chips and a light sweep.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["cta-lockup"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const hasBody = Boolean(S.slots.body);
    const A = hasBody ? D.layer(world) : null;
    const B = D.layer(world);
    const punchAt = D.cue("punch", 0.4);
    const lockup = hasBody ? D.cue("lockup", punchAt + 0.8) : -0.1;
    const camera = { punches: [] };
    if (hasBody) {
      const p = D.punch(S.slots.body);
      const punchText = [p.punch, p.tail].filter(Boolean).join(" ").toUpperCase();
      const pf = D.fit(punchText, { size: 240, min: 90, width: 948, maxLines: 2 });
      let y = 620;
      if (p.lead) {
        const lead = D.kt(tl, A, { text: p.lead, style: "mask-up", at: -0.36, stagger: 0.018, x: 72, y, size: 110, min: 54, width: 936, maxLines: 3, maxHeight: 360 });
        y += lead.h + 20;
      }
      const pe = D.kt(tl, A, { text: punchText, style: "scale-pop", at: p.lead ? punchAt - 0.08 : -0.25, x: 66, y, size: pf.size, width: 948, maxLines: 2, color: "var(--lsm-accent)" });
      LSM.wordHit(tl, pe.words[0], { at: punchAt, scale: 1.1 });
      camera.punches.push({ at: punchAt, scale: 1.04, dur: 0.4 });
      LSM.transition(tl, { from: A, to: B, at: lockup, kind: "zoom-through", dur: 0.45 });
      camera.punches.push({ at: lockup, scale: 1.05, dur: 0.5 });
    }
    const name = D.text("title", S.slots.title);
    const nf = D.fit(name, { size: 170, min: 64, width: 936, maxLines: 2, align: "center" });
    const y0 = 760 - Math.round(nf.height / 2);
    // The lockup starts moving before the zoom-through shows it, so the incoming frame is never empty.
    const lock = D.kt(tl, B, { text: name, style: "slot", at: lockup - 0.24, x: 72, y: y0, size: nf.size, width: 936, maxLines: 2, align: "center" });
    let y = y0 + lock.h + 30;
    if (S.slots.kicker) {
      const k = D.kt(tl, B, { text: S.slots.kicker, style: "blur-in", at: lockup + 0.08, x: 72, y, size: 64, min: 38, width: 936, maxLines: 2, align: "center", color: "var(--lsm-muted)", font: "var(--lsm-font-body)" });
      y += k.h + 50;
    }
    const items = (S.slots.items || []).slice(0, 5);
    if (items.length) D.chips(tl, B, items, items.map((_, i) => lockup + 0.32 + i * 0.08), { x: 72, y, width: 936, align: "center", size: 36 });
    LSM.lightSweep(tl, lock, { at: lockup + 0.8, dur: 0.8, angle: 20, color: "rgba(255,255,255,0.35)" });
    return { world, backdrop: "aurora", camera };
  };
})();
