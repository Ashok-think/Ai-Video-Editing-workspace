/*
 * Studio template "voice-wave" (original code for LayerStage, motion kit v2).
 * The narration's real level drawn as waveform bars with a playhead that colours what has been
 * said, a headline that slots in on its spoken word and chips.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["voice-wave"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const kicker = S.slots.kicker || (S.slots.number != null ? D.text("title", S.slots.title) : "");
    D.badge(tl, world, { y: 290, label: kicker });
    const title = D.text("title", S.slots.title);
    const em = D.emphasisIn(title);
    const head = D.kt(tl, world, { text: title, style: "slot", at: D.cue("titleIn", 0.3), x: 72, y: 470, size: 120, min: 60, width: 936, maxLines: 2, emphasis: em.length ? [em[em.length - 1]] : [], emphasisColor: "var(--lsm-accent)" });
    const waveY = Math.max(690, 470 + head.h + 60);
    LSM.waveform(tl, world, {
      at: -0.35,
      bars: S.amps.length || 44,
      seed: S.seed + 20,
      amplitudes: S.amps.length ? S.amps : undefined,
      width: 936,
      height: 300,
      playhead: [0.02, S.duration - 0.02],
      color: "var(--studio-line-strong)",
      playedColor: "var(--lsm-accent)",
      x: 72,
      y: waveY,
    });
    const items = (S.slots.items || []).slice(0, 4);
    if (items.length) D.chips(tl, world, items, D.cues("items"), { x: 72, y: waveY + 360, size: 40 });
    return { world, backdrop: "gradient-drift" };
  };
})();
