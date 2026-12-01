/*
 * Studio template "hook-title" (original code for LayerStage, motion kit v2).
 * A statement built word by word with its punch word big on its spoken time; optionally a whip to a
 * second beat: a giant number and a second line whose punch word lands on its spoken time.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["hook-title"] = function (tl, stage, S) {
    const Z = D.ZONE;
    const world = D.layer(stage);
    const A = D.layer(world);
    const two = Boolean(S.slots.body || S.slots.number != null);
    const B = two ? D.layer(world) : null;
    const punchA = D.cue("punchA", 0.8);
    const p = D.punch(D.text("title", S.slots.title));

    // Part A: kicker, lead words, the punch word in capitals.
    if (S.slots.kicker) D.kt(tl, A, { text: S.slots.kicker.toUpperCase(), style: "mask-up", at: -0.15, x: 72, y: 330, size: 40, width: 936, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)", letterSpacing: 0.16 });
    const punchText = [p.punch, p.tail].filter(Boolean).join(" ").toUpperCase();
    const pf = D.fit(punchText, { size: 250, min: 96, width: 948, maxLines: 2 });
    let y = 430;
    if (p.lead) {
      const lead = D.kt(tl, A, { text: p.lead, style: "mask-up", at: -0.36, stagger: 0.018, x: 72, y, size: 96, min: 54, width: 936, maxLines: 3, maxHeight: Math.max(110, 1000 - pf.height - 430) });
      y += lead.h + 28;
    }
    const punch = D.kt(tl, A, { text: punchText, style: "scale-pop", at: p.lead ? punchA - 0.1 : -0.25, x: 66, y, size: pf.size, min: 96, width: 948, maxLines: 2 });
    LSM.wordHit(tl, punch.words[0], { at: punchA, scale: 1.08 });
    y += pf.height + 70;

    // A strip of blocks that piles up under the statement (work stacking up).
    const stripY = Math.max(y, 960);
    if (stripY + 220 <= Z.bottom) {
      const strip = LSM.h("div", null, { position: "absolute", left: "72px", top: `${stripY}px`, width: "936px", height: "220px" }, A);
      for (let i = 0; i < 16; i++) {
        const accentBlock = i % 3 === 0;
        const b = LSM.h("div", null, { position: "absolute", left: `${(i % 8) * 117}px`, top: `${i < 8 ? 0 : 112}px`, width: `${58 + ((i * 37) % 52)}px`, height: "92px", borderRadius: "12px", background: accentBlock ? LSM.alpha(D.accent(), 0.7) : "var(--studio-line-strong)" }, strip);
        tl.to(b, { start: -0.1 + i * 0.045, dur: 0.3, ease: "back", from: { opacity: 0, y: 30 }, to: { opacity: 1, y: 0 } });
      }
    }
    const camera = { shake: [], punches: [{ at: punchA, scale: 1.04, dur: 0.35 }] };

    // Part B: a whip up to the number and the second line.
    if (two) {
      const whip = D.cue("whip", S.duration * 0.5);
      LSM.transition(tl, { from: A, to: B, at: whip, kind: "whip-up", dur: 0.36 });
      camera.shake.push({ start: 0.2, end: whip - 0.05, amp: 4, freq: 9, seed: S.seed });
      let yb = 290;
      if (S.slots.number != null) {
        const num = String(S.slots.number);
        const nf = D.fit(num, { size: 500, min: 160, width: 940, maxLines: 1, lineHeight: 0.92 });
        D.kt(tl, B, { text: num, style: "scale-pop", at: D.cue("numberIn", whip), x: 60, y: yb - Math.round(nf.size * 0.06), size: nf.size, width: 940, maxLines: 1, color: "var(--lsm-accent)", lineHeight: 0.92 });
        yb += Math.round(nf.size * 0.86) + 40;
      }
      const bp = D.punch(S.slots.body || "");
      const bodyIn = D.cue("bodyIn", whip + 0.1);
      const punchB = D.cue("punchB", whip + 0.8);
      const room = Z.bottom - 30 - yb;
      const bpText = [bp.punch, bp.tail].filter(Boolean).join(" ").toUpperCase();
      const bf = bpText ? D.fit(bpText, { size: 180, min: 72, width: 948, maxLines: 2, maxHeight: Math.max(90, room * 0.5) }) : { size: 0, height: 0 };
      if (bp.lead) {
        const short = bp.lead.split(/\s+/).length <= 4;
        const lead = D.kt(tl, B, { text: short ? bp.lead.toUpperCase() : bp.lead, style: "slot", at: bodyIn, x: 72, y: yb, size: short ? 140 : 100, min: 54, width: 936, maxLines: 3, maxHeight: Math.max(80, room - bf.height - 30) });
        yb += lead.h + 24;
      }
      if (bpText) {
        const pb = D.kt(tl, B, { text: bpText, style: "slot", at: bp.lead || S.slots.number != null ? punchB - 0.08 : Math.min(bodyIn, punchB - 0.08), x: 66, y: yb, size: bf.size, min: 72, width: 948, maxLines: 2, color: "var(--lsm-accent)" });
        LSM.wordHit(tl, pb.words[0], { at: punchB + 0.05, scale: 1.08 });
        camera.punches.push({ at: punchB, scale: 1.04, dur: 0.35 });
      }
    } else camera.shake.push({ start: 0.2, end: S.duration - 0.1, amp: 3, freq: 7, seed: S.seed });
    return { world, backdrop: "grid", camera };
  };
})();
