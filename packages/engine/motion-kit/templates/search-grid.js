/*
 * Studio template "search-grid" (original code for LayerStage, motion kit v2).
 * A search bar types the query, a grid of results opens on the first emphasised word, one is boxed
 * on the second and grows to fill the frame. Results are pictures, else tinted cards with labels.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["search-grid"] = function (tl, stage, S) {
    const world = D.layer(stage);
    D.badge(tl, world, { y: 290 });
    const barY = 430;
    const bar = LSM.h("div", "studio-search", { top: `${barY}px` }, world);
    LSM.h("span", "studio-search-icon", null, bar);
    const q = LSM.h("span", null, null, bar);
    const query = String(S.slots.body || D.text("title", S.slots.title)).replace(/[.!?]+$/, "").toLowerCase();
    q.style.fontSize = `${D.fit(query, { size: 46, min: 36, width: 800, maxLines: 1, font: "var(--lsm-font-body)" }).size}px`;
    tl.to(bar, { start: -0.25, dur: 0.35, ease: "expoOut", from: { opacity: 0, y: 30 }, to: { opacity: 1, y: 0 } });
    LSM.typeOn(tl, q, { text: query, at: D.cue("type", 0.05), cps: Math.max(16, query.length / 0.9), seed: S.seed });
    const pics = S.images.slice(0, 6);
    const labels = (S.slots.items || []).slice(0, 6);
    const n = Math.max(pics.length, Math.min(6, Math.max(3, labels.length)), 3);
    const count = n <= 3 ? 3 : 6;
    const cols = 3;
    const tw = 300;
    const th = 310;
    const top = barY + 175;
    const reveal = D.cue("reveal", 0.65);
    const tiles = [];
    for (let i = 0; i < count; i++) {
      const left = 72 + (i % cols) * 318;
      const tp = top + Math.floor(i / cols) * 330;
      const t = LSM.h("div", "studio-card", { left: `${left}px`, top: `${tp}px`, width: `${tw}px`, height: `${th}px` }, world);
      const pic = pics.length ? pics[i % pics.length] : null;
      if (pic) D.img(t, pic.src);
      else D.art(t, i, labels[i] || "");
      t.home = [left, tp];
      tiles.push(t);
      LSM.maskReveal(tl, t, { at: reveal + i * 0.06, dur: 0.35, shape: "iris", ease: "expoOut" });
    }
    const pickI = Math.min(1, tiles.length - 1);
    const pick = tiles[pickI];
    const sel = D.cue("pick", reveal + 0.6);
    const grow = D.cue("grow", sel + 0.42);
    const [hx, hy] = pick.home;
    LSM.callout(tl, world, { kind: "box", rect: [hx, hy, tw, th], at: sel, dur: 0.3, color: "var(--lsm-accent)", stroke: 6, pad: 10, out: grow + 0.05 });
    tl.set(pick, grow - 0.02, { zIndex: 5 });
    const big = Math.min(760, 1500 - (top - 30));
    tl.to(pick, { start: grow, dur: 0.45, ease: "expoInOut", from: { left: hx, top: hy, width: tw, height: th }, to: { left: 72, top: top - 30, width: 936, height: big } });
    tl.to(tiles.filter((t) => t !== pick), { start: grow, dur: 0.3, from: { opacity: 1 }, to: { opacity: 0.12 } });
    if (!pics.length && labels[pickI]) {
      const tag = LSM.h("div", "studio-label is-accent", null, pick, labels[pickI]);
      tl.set(tag, 0, { opacity: 0 });
      tl.to(tag, { start: grow + 0.3, dur: 0.2, ease: "linear", to: { opacity: 1 } });
    }
    return { world, backdrop: "dots" };
  };
})();
