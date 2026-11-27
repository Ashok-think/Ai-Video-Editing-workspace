/*
 * Studio template "transcript-edit" (original code for LayerStage, motion kit v2).
 * An app window with transcript lines over a clip timeline: a cursor selects one line on the first
 * emphasised word and deleting it removes the line and its clip on the second.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  /** Transcript lines: the person's items (the one to cut starts with ~), else the spoken words with a filler line. */
  function lines(S) {
    const items = (S.slots.items || []).filter(Boolean);
    if (items.length >= 2) {
      let cut = items.findIndex((x) => /^~/.test(x));
      if (cut < 0) cut = 1;
      return { lines: items.map((x) => x.replace(/^~\s*/, "")).slice(0, 6), cut: Math.min(cut, 5) };
    }
    const words = S.words.map((w) => w.text);
    const per = Math.max(3, Math.ceil(words.length / 3));
    const out = [];
    for (let i = 0; i < words.length && out.length < 3; i += per) out.push(words.slice(i, i + per).join(" "));
    while (out.length < 2) out.push("…");
    out.splice(1, 0, "um, you know, basically,");
    return { lines: out, cut: 1 };
  }
  window.STUDIO_TEMPLATES["transcript-edit"] = function (tl, stage, S) {
    const world = D.layer(stage);
    D.badge(tl, world, { y: 290 });
    const { lines: rows, cut } = lines(S);
    const winX = 70;
    const winY = 440;
    const winW = 940;
    const lineH = 70;
    const size = Math.min(...rows.map((r) => D.fit(r, { size: 46, min: 36, width: winW - 110, maxLines: 1, font: "var(--lsm-font-body)" }).size));
    const winH = Math.min(1060, 78 + 40 + rows.length * lineH + 70 + 120 + 60);
    let cutLine;
    let cutSpan;
    let cutClip;
    LSM.deviceFrame(tl, world, {
      kind: "window",
      at: -0.2,
      x: winX,
      y: winY,
      width: winW,
      height: winH,
      title: (S.slots.kicker || "transcript").toLowerCase(),
      content(screen) {
        const wrap = LSM.h("div", "studio-tx-wrap", null, screen);
        rows.forEach((r, i) => {
          const line = LSM.h("div", "studio-tx", { height: `${lineH}px`, font: `700 ${size}px/${lineH}px var(--lsm-font-body)` }, wrap);
          const span = LSM.h("span", null, null, line, r);
          if (i === cut) ((cutLine = line), (cutSpan = span));
        });
        const track = LSM.h("div", "studio-track", { left: "48px", right: "48px", top: `${40 + rows.length * lineH + 60}px`, height: "110px" }, screen);
        rows.forEach((r, i) => {
          const c = LSM.h("div", "studio-clip", { flex: String(0.6 + Math.min(2, r.length / 18)), background: i === cut ? `linear-gradient(160deg, ${LSM.alpha(D.accent(), 0.9)}, ${LSM.alpha(D.accent(), 0.45)})` : `linear-gradient(160deg, var(--studio-line-strong), var(--studio-line))` }, track);
          if (i === cut) cutClip = c;
        });
      },
    });
    const sel = D.cue("select", 0.6);
    const del = D.cue("cut", sel + 0.6);
    const [lx, ly, lw, lh] = D.posIn(cutSpan, world);
    tl.to(cutSpan, { start: sel, dur: 0.4, ease: "cubicOut", from: { background: LSM.alpha(D.accent(), 0), color: S.look.palette.fg }, to: { background: LSM.alpha(D.accent(), 0.32), color: D.accent() } });
    tl.to(cutLine, { start: del, dur: 0.28, ease: "expoOut", from: { height: lineH, opacity: 1 }, to: { height: 0, opacity: 0 } });
    tl.to(cutClip, { start: del, dur: 0.28, ease: "expoOut", from: { flexGrow: Number(cutClip.style.flexGrow) || 1, opacity: 1 }, to: { flexGrow: 0.0001, opacity: 0 } });
    LSM.cursor(tl, world, {
      path: [[Math.max(0, sel - 0.6), 930, winY + winH + 60], [sel, lx - 10, ly + lh * 0.6, "expoOut"], [sel + 0.4, lx + lw, ly + lh * 0.6, "cubicInOut"], [S.duration, lx + lw + 40, ly + lh * 0.6 + 120, "cubicInOut"]],
      clicks: [sel, del],
    });
    return { world, backdrop: "dots" };
  };
})();
