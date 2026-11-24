/*
 * Shared helpers for the "7 AI tools" scenes (original code, uses LayerStage motion kit v2).
 * window.SHOT is written by build.ts: { id, index, start, duration, total, cuts:[{t,kind}], beats:[t], words:[{text,start,end}], marks:{word:t}, amps:[] }
 * All times are seconds from the start of this scene.
 */
(function () {
  const S = window.SHOT;
  const D = (window.DEMO = { S });
  D.fonts = [
    { family: "Space Grotesk", url: "fonts/space-grotesk-bold.ttf", weight: 700 },
    { family: "DM Sans", url: "fonts/dm-sans-bold.ttf", weight: 700 },
  ];
  D.mark = (k, fallback) => (S.marks && S.marks[k] != null ? S.marks[k] : fallback);
  D.layer = (parent) => LSM.h("div", "lsm-layer", null, parent);
  D.theme = (stage) => {
    stage.style.setProperty("--lsm-accent", LSM.p("accent", "#c6ff3d"));
    stage.style.setProperty("--lsm-accent-2", "#7b61ff");
    stage.style.setProperty("--lsm-bg", "#07080c");
    stage.style.setProperty("--lsm-font-display", "'Space Grotesk', sans-serif");
    stage.style.setProperty("--lsm-font-body", "'DM Sans', sans-serif");
  };
  /** Brand, tool index and a progress bar for the whole video (outside the camera layer). */
  D.hud = (tl, stage) => {
    const brand = LSM.h("div", "hud-brand", null, stage);
    const dot = LSM.h("span", "hud-dot", null, brand);
    LSM.h("span", null, null, brand, "7 AI TOOLS");
    if (S.index) LSM.h("div", "hud-idx", null, stage, String(S.index).padStart(2, "0") + " / 07");
    const track = LSM.h("div", "hud-track", null, stage);
    const fill = LSM.h("div", "hud-fill", null, track);
    tl.keys(fill, "width", [[0, (936 * S.start) / S.total], [S.duration, (936 * (S.start + S.duration)) / S.total, "linear"]]);
    if (S.beats.length) LSM.beatPulse(tl, dot, { beats: S.beats, amount: 0.6, glow: 0.7, decay: 0.3 });
  };
  /** Credit line for public-domain images. */
  D.credit = (stage, text) => LSM.h("div", "credit", null, stage, text);
  /** Hard cuts on the planned subshots: each subshot is a new framing of the same scene, with a slow creep inside it. */
  D.camera = (tl, world, opts) => {
    opts = opts || {};
    const looks = Object.assign(
      { establish: { scale: 1 }, "cut-in": { scale: 1.1 }, insert: { scale: 1.12 }, "punch-in": { scale: 1.07 }, reframe: { scale: 1.05, x: 24 }, "text-hit": { scale: 1.04 }, hold: { scale: 1.02 } },
      opts.looks || {},
    );
    const cuts = S.cuts.length ? S.cuts : [{ t: 0, kind: "establish" }];
    const keys = [];
    cuts.forEach((c, i) => {
      const end = i + 1 < cuts.length ? cuts[i + 1].t : S.duration;
      const look = Object.assign({ scale: 1, x: 0, y: 0 }, looks[c.kind] || {});
      const creep = Object.assign({}, look, { scale: look.scale * 1.022 });
      keys.push([i === 0 ? 0 : c.t, look]);
      keys.push([Math.max(c.t + 0.02, end - 0.001), creep, "linear"]);
    });
    LSM.camera(tl, world, { keys, punches: opts.punches || [], shake: opts.shake || [] });
  };
  /** Position of el inside an ancestor, from layout (transforms ignored). */
  D.posIn = (el, ancestor) => {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== ancestor; n = n.offsetParent) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    return [x, y, el.offsetWidth, el.offsetHeight];
  };
})();
