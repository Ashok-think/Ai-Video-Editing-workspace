/*
 * Studio template "device-captions" (original code for LayerStage, motion kit v2).
 * A phone whose screen shows the spoken words as word-timed karaoke captions, chunk by chunk,
 * with a hand-drawn underline under an emphasised word on its spoken time.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["device-captions"] = function (tl, stage, S) {
    const world = D.layer(stage);
    D.badge(tl, world, { y: 290 });
    const pw = 460;
    const px = (1080 - pw) / 2;
    const py = 440;
    const ph = Math.round(pw * 2.05);
    const pic = D.image(0);
    LSM.deviceFrame(tl, world, {
      kind: "phone",
      at: -0.2,
      x: px,
      y: py,
      width: pw,
      content(screen) {
        if (pic) {
          const focus = pic.focus || [0, 0, 100, 100];
          D.img(screen, pic.src, { objectPosition: `${focus[0] + focus[2] / 2}% ${focus[1] + focus[3] / 2}%` });
        }
        else D.presenter(screen);
        LSM.h("div", null, { position: "absolute", left: "0", right: "0", bottom: "0", height: "42%", background: "linear-gradient(180deg, transparent, rgba(0,0,0,0.62))" }, screen);
      },
    });
    // Captions inside the screen: one chunk at a time, each word filled on its spoken time.
    const chunks = S.chunks.length ? S.chunks : [];
    const capY = py + Math.round(ph * 0.64);
    const lines = [];
    chunks.forEach((c, i) => {
      const next = chunks[i + 1];
      const tin = i === 0 ? 0 : Math.max(0, c.start - 0.1);
      const tout = next ? Math.max(tin + 0.2, next.start - 0.12) : S.duration + 1;
      const size = D.fit(c.words.map((w) => w.text).join(" "), { size: 50, min: 36, width: pw - 70, maxLines: 2 }).size;
      const el = LSM.captionLine(tl, world, { words: c.words, style: "karaoke", x: px + 35, width: pw - 70, y: capY, size, activeColor: "var(--lsm-accent)", in: tin, out: tout, zIndex: 25 });
      if (el) lines.push({ el, c });
    });
    const at = D.cue("underline", null);
    if (at != null) {
      const k = (S.emphasis || []).find((e) => e.t != null);
      const line = k && lines.find((l) => l.c.words.some((w) => Math.abs(w.start - k.t) < 0.02));
      if (line) {
        const wi = line.c.words.findIndex((w) => Math.abs(w.start - k.t) < 0.02);
        const span = line.el.words[wi];
        const [x0, y0, ww, hh] = D.posIn(span, world);
        LSM.callout(tl, world, { kind: "underline", rect: [x0, y0, ww, hh * 0.8], at, dur: 0.32, color: "var(--lsm-accent)", stroke: 7, out: Math.min(S.duration - 0.1, at + 1.2) });
      }
    }
    return { world, backdrop: "aurora" };
  };
})();
