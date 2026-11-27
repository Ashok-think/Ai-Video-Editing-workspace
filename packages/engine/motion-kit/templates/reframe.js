/*
 * Studio template "reframe" (original code for LayerStage, motion kit v2).
 * A landscape picture cropped to vertical around its subject (image.focus), with crop marks and a
 * ratio tag; chips below. Without a picture, a drawn landscape with a subject.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["reframe"] = function (tl, stage, S) {
    const world = D.layer(stage);
    D.badge(tl, world, { y: 290 });
    const pic = D.image(0);
    const focus = (pic && pic.focus) || [38, 14, 24, 72];
    const crop = D.cue("crop", 0.5);
    const rf = LSM.reframe(tl, world, {
      at: crop,
      dur: 0.9,
      x: 70,
      y: 500,
      width: 940,
      subject: focus,
      subjectLabel: S.slots.kicker ? S.slots.kicker.toUpperCase() : "",
      content(el) {
        if (pic) D.img(el, pic.src);
        else D.landscape(el);
      },
    });
    LSM.maskReveal(tl, rf, { at: -0.2, dur: 0.45, shape: "split", ease: "expoOut" });
    const items = (S.slots.items || []).slice(0, 3);
    if (items.length) D.chips(tl, world, items, items.map((_, i) => D.cue("chips", crop + 0.6) + i * 0.1), { x: 72, y: 500 + Math.round((940 * 9) / 16) + 90, size: 40 });
    return { world, backdrop: "grid" };
  };
})();
