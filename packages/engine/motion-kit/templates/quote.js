/*
 * Studio template "quote" (original code for LayerStage, motion kit v2).
 * A large quote whose words light up as they are said (emphasised ones in the accent colour, with a
 * punch), a drawn quote mark and the attribution.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["quote"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const P = S.look.palette;
    // Quote mark: two drawn commas (original shape), accent.
    const mark = LSM.svg("svg", { width: 170, height: 130, viewBox: "0 0 170 130" }, world);
    LSM.setStyle(mark, { position: "absolute", left: "64px", top: "310px", overflow: "visible" });
    for (const x of [10, 92]) {
      LSM.svg("circle", { cx: x + 34, cy: 86, r: 34, fill: D.accent() }, mark);
      LSM.svg("path", { d: `M${x + 6} 80 C ${x + 4} 40, ${x + 24} 12, ${x + 62} 4 L ${x + 64} 22 C ${x + 40} 30, ${x + 30} 50, ${x + 34} 70 Z`, fill: D.accent() }, mark);
    }
    tl.to(mark, { start: -0.25, dur: 0.6, ease: "back(1.8)", from: { opacity: 0, scale: 0.6, y: 30 }, to: { opacity: 1, scale: 1, y: 0 } });
    const quote = String(S.slots.quote || D.text("title", S.slots.title));
    const em = D.emphasisIn(quote);
    const q = D.kt(tl, world, { text: quote, style: "mask-up", at: -0.4, stagger: 0.012, dur: 0.6, x: 72, y: 480, size: 96, min: 46, width: 936, maxLines: 8, maxHeight: 860, color: P.muted, emphasis: em, emphasisColor: P.muted, lineHeight: 1.1 });
    // Light each word on its spoken time (in order); unspoken words light in turn.
    const parts = quote.split(/\s+/).filter(Boolean);
    let k = 0;
    let last = 0;
    q.words.forEach((w, i) => {
      const want = D.norm(parts[i] || "");
      let t = null;
      for (let j = k; j < S.words.length; j++) {
        if (D.norm(S.words[j].text) === want) {
          t = S.words[j].start;
          k = j + 1;
          break;
        }
      }
      if (t == null) t = last + 0.12;
      last = t;
      const hot = em.includes(i);
      tl.to(w, { start: t, dur: 0.14, ease: "linear", from: { color: P.muted }, to: { color: hot ? D.accent() : P.fg } });
      if (hot) LSM.wordHit(tl, w, { at: t, scale: 1.1 });
    });
    if (S.slots.kicker) D.kt(tl, world, { text: `— ${S.slots.kicker}`, style: "mask-up", at: 0.2, x: 72, y: Math.min(D.ZONE.bottom - 70, 480 + q.h + 60), size: 46, min: 36, width: 936, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)" });
    return { world, backdrop: "gradient-drift" };
  };
})();
