/*
 * Studio template "chips-list" (original code for LayerStage, motion kit v2).
 * A headline and a stack of big pills that pop in one by one as each point is said; the newest one
 * is outlined in the accent colour.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["chips-list"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const items = (S.slots.items || []).slice(0, 5);
    const rowH = items.length > 4 ? 100 : 116;
    const gap = 24;
    const listH = items.length * (rowH + gap) - gap;
    let y = D.badge(tl, world, { y: 290 }) + 50;
    const title = D.text("title", S.slots.title);
    const head = D.kt(tl, world, { text: title, style: "slot", at: D.cue("titleIn", -0.12), x: 72, y, size: 120, min: 56, width: 936, maxLines: 3, maxHeight: Math.max(120, D.ZONE.bottom - 40 - listH - 60 - y), emphasis: D.emphasisIn(title), emphasisColor: "var(--lsm-accent)" });
    y += head.h + 60;
    const times = D.cues("items");
    const textSize = Math.min(...items.map((t) => D.fit(t, { size: rowH > 100 ? 54 : 48, min: 36, width: 936 - 68 - 54 - 26, maxLines: 1 }).size), 54);
    const rows = items.map((text, i) => {
      const row = LSM.h("div", "studio-row", { top: `${y + i * (rowH + gap)}px`, height: `${rowH}px`, fontSize: `${textSize}px` }, world);
      LSM.h("div", "studio-row-mark", null, row, String(i + 1));
      LSM.h("div", "studio-row-text", null, row, text);
      const at = times[i] != null ? times[i] : 0.5 + i * 0.35;
      tl.to(row, { start: at, dur: 0.5, ease: "back(1.6)", from: { x: -70, scale: 0.92 }, to: { x: 0, scale: 1 } });
      tl.to(row, { start: at, dur: 0.16, ease: "linear", from: { opacity: 0 }, to: { opacity: 1 } });
      return { row, at };
    });
    rows.forEach((r, i) => {
      const next = rows[i + 1];
      tl.to(r.row, { start: r.at, dur: 0.15, ease: "linear", from: { borderColor: S.look.palette.line }, to: { borderColor: D.accent() } });
      if (next) tl.to(r.row, { start: next.at, dur: 0.25, ease: "linear", to: { borderColor: S.look.palette.line } });
    });
    return { world, backdrop: "aurora" };
  };
})();
