/*
 * Studio template "list-badge" (original code for LayerStage, motion kit v2).
 * A list item: outlined index number with its label, the headline built word by word (emphasised
 * words in the accent colour, the first one punched and underlined on its spoken time), a
 * supporting line and chips that pop in as they are said.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["list-badge"] = function (tl, stage, S) {
    const Z = D.ZONE;
    const world = D.layer(stage);
    const title = D.text("title", S.slots.title);
    // A giant outlined number behind the headline gives the frame its mass.
    if (S.slots.number != null) {
      const ghost = LSM.h("div", null, { position: "absolute", right: "40px", top: "300px", font: "700 620px/0.9 var(--lsm-font-display)", color: "transparent", webkitTextStroke: "4px var(--studio-line-strong)", letterSpacing: "-0.04em" }, world, String(S.slots.number).padStart(2, "0"));
      // The oversized index is a decorative underlay behind the readable headline.
      ghost.setAttribute("data-layerstage-allow-overlap", "*");
      ghost.setAttribute("aria-hidden", "true");
      tl.to(ghost, { start: -0.3, dur: 1.4, ease: "expoOut", from: { x: 120, opacity: 0 }, to: { x: 0, opacity: 1 } });
      tl.to(ghost, { start: 1.1, dur: Math.max(1, S.duration), ease: "linear", to: { x: -40 } });
    }
    let y = D.badge(tl, world, { y: 290 }) + 70;
    const em = D.emphasisIn(title);
    const items = (S.slots.items || []).slice(0, 4);
    const bottom = Z.bottom - (items.length ? 190 : 20) - (S.slots.body ? 170 : 0);
    // Establish the subject at the cut; the spoken cue still drives its word hit below.
    const head = D.kt(tl, world, { text: title, style: "slot", at: -0.36, stagger: 0.018, x: 72, y, size: 150, min: 64, width: 936, maxLines: 4, maxHeight: Math.max(140, bottom - y), emphasis: em, emphasisColor: "var(--lsm-accent)" });
    const hitAt = D.cue("hit", null);
    if (hitAt != null && em.length) {
      const w = head.words[em[0]];
      LSM.wordHit(tl, w, { at: hitAt, scale: 1.1 });
      const [x0, y0, ww, hh] = D.posIn(w, world);
      LSM.callout(tl, world, { kind: "underline", rect: [x0, y0, ww, hh * 0.9], at: hitAt + 0.05, dur: 0.32, color: "var(--lsm-accent)", stroke: 8 });
    }
    y += head.h + 50;
    if (S.slots.body) {
      const body = D.kt(tl, world, { text: S.slots.body, style: "blur-in", at: D.cue("bodyIn", 0.5), x: 72, y, size: 60, min: 38, width: 900, maxLines: 3, font: "var(--lsm-font-body)", color: "var(--lsm-muted)", lineHeight: 1.18 });
      y += body.h + 50;
    }
    if (items.length) D.chips(tl, world, items, D.cues("items"), { x: 72, y: Math.min(Z.bottom - 110, Math.max(y, 1180)), size: 40 });
    return { world, backdrop: "aurora" };
  };
})();
