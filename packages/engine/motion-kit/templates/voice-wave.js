/*
 * Studio template "voice-wave" (original code for LayerStage, motion kit v2).
 * The narration's real level drawn as waveform bars with a playhead that colours what has been
 * said, an established headline whose accent follows speech, and supporting chips.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["voice-wave"] = function (tl, stage, S) {
    const world = D.layer(stage);
    const kicker = S.slots.kicker || (S.slots.number != null ? D.text("title", S.slots.title) : "");
    const badge = D.layer(world);
    badge.setAttribute("data-layerstage-id", "voice-badge");
    // Finish the complete badge before the cut; its masked entrance must not leave clipped text.
    D.badge(tl, badge, { y: 290, label: kicker, at: -3 });
    // This badge is already settled throughout the scene. Its one-line mask would otherwise cut
    // the bundled body font's ascenders/descenders even after the entrance has finished.
    badge.querySelectorAll(".lsm-badge-mask").forEach((mask) => { mask.style.overflow = "visible"; });
    const title = D.text("title", S.slots.title);
    const em = D.emphasisIn(title);
    const head = D.kt(tl, world, { text: title, style: "mask-up", at: -0.5, dur: 0.4, stagger: 0, x: 72, y: 470, size: 120, min: 34, width: 936, maxLines: 3, maxHeight: 370 });
    head.setAttribute("data-layerstage-id", "voice-title");
    const hit = head.words[em.length ? em[em.length - 1] : head.words.length - 1];
    if (hit) tl.to(hit, { start: Math.max(0, D.cue("titleIn", 0.3)), dur: 0.12, ease: "linear", to: { color: D.accent() } });
    const waveY = Math.max(690, 470 + head.h + 60);
    const waveform = LSM.waveform(tl, world, {
      at: -1,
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
    waveform.setAttribute("data-layerstage-id", "voice-waveform");
    const items = (S.slots.items || []).slice(0, 4);
    if (items.length) D.chips(tl, world, items, D.cues("items"), { x: 72, y: waveY + 360, size: 40 });
    return { world, backdrop: "gradient-drift" };
  };
})();
