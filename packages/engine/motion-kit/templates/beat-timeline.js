/*
 * Studio template "beat-timeline" (original code for LayerStage, motion kit v2).
 * A timeline whose clips snap onto music markers under a picture frame. Source changes follow
 * the director's selected subshots; the beat grid remains a guide rather than forcing every cut.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["beat-timeline"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const kicker = S.slots.kicker || (S.slots.number != null ? D.text("title", S.slots.title) : "");
    D.badge(tl, world, { y: 290, label: kicker });
    const title = D.text("title", S.slots.title);
    const em = D.emphasisIn(title);
    const head = D.kt(tl, world, { text: title, style: "slot", at: D.cue("titleIn", 0.4), x: 72, y: 450, size: 130, min: 60, width: 936, maxLines: 2, emphasis: em.length ? [em[em.length - 1]] : [], emphasisColor: "var(--lsm-accent)" });
    const frameY = Math.max(640, 450 + head.h + 50);
    const frameH = Math.min(480, 1330 - 60 - frameY);
    const frame = LSM.h("div", "studio-card", { left: "72px", top: `${frameY}px`, width: "936px", height: `${frameH}px` }, world);
    tl.to(frame, { start: -0.25, dur: 0.4, ease: "expoOut", from: { opacity: 0, y: 40 }, to: { opacity: 1, y: 0 } });
    const pics = S.images.slice(0, 4);
    const labels = (S.slots.items || []).slice(0, 4);
    const k = Math.max(2, pics.length || Math.min(4, Math.max(2, labels.length)));
    const faces = [];
    for (let i = 0; i < k; i++) {
      const face = LSM.h("div", "studio-fill", { opacity: i === 0 ? "1" : "0" }, frame);
      if (pics.length) {
        const pic = pics[i % pics.length];
        const focus = pic.focus || [0, 0, 100, 100];
        D.img(face, pic.src, { objectPosition: `${focus[0] + focus[2] / 2}% ${focus[1] + focus[3] / 2}%` });
      }
      else D.art(face, i, labels[i % Math.max(1, labels.length)] || "");
      faces.push(face);
    }
    const beats = S.beats.length ? S.beats : Array.from({ length: Math.floor(S.duration / 0.5) }, (_, i) => (i + 1) * 0.5);
    const changes = [...new Set((S.cuts || []).map((c) => c.t).filter((t) => Number.isFinite(t) && t > 0.2 && t < S.duration - 0.1))].sort((a, b) => a - b);
    changes.forEach((at, i) => faces.forEach((f, j) => tl.set(f, at, { opacity: j === (i + 1) % faces.length ? 1 : 0 })));
    LSM.beatPulse(tl, frame, { beats, amount: 0.035, glow: 0, decay: 0.2 });
    const track = LSM.h("div", "studio-tl-track", { left: "72px", top: `${frameY + frameH + 60}px`, width: "936px" }, world);
    tl.to(track, { start: -0.2, dur: 0.35, ease: "expoOut", from: { opacity: 0 }, to: { opacity: 1 } });
    const span = S.duration;
    const px = (t) => 20 + (t / span) * 896;
    beats.forEach((b, i) => {
      const m = LSM.h("div", "studio-tl-beat", { left: `${px(b)}px` }, track);
      tl.to(m, { start: Math.max(-0.1, b - 0.2), dur: 0.2, from: { opacity: 0 }, to: { opacity: 0.55 } });
      const next = i + 1 < beats.length ? beats[i + 1] : span;
      const tone = i % 2 ? LSM.alpha(D.accent(), 0.55) : D.accent();
      const c = LSM.h("div", "studio-tl-clip", { left: `${px(b) + 3}px`, width: `${Math.max(10, px(next) - px(b) - 6)}px`, background: tone }, track);
      tl.to(c, { start: b, dur: 0.18, ease: "back", from: { opacity: 0, y: -40 }, to: { opacity: 1, y: 0 } });
    });
    const headEl = LSM.h("div", "studio-tl-head", { left: "20px" }, track);
    tl.keys(headEl, "x", [[0, 0], [span, 896, "linear"]]);
    return { world, backdrop: "grid" };
  };
})();
