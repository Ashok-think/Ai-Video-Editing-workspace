/*
 * Original LayerStage process diagram. Only supplied labels become nodes: no generated claims,
 * fake measurements or default steps. Connections clarify sequence; speech cues highlight nodes.
 */
(function () {
  "use strict";
  const D = window.STUDIO_KIT;
  window.STUDIO_TEMPLATES["diagram-flow"] = function (tl, stage, S) {
    const labels = S.slots.items || [];
    if (labels.length < 2 || labels.length > 5) throw new Error("diagram-flow needs 2 to 5 supplied labels");
    const world = D.layer(stage);
    world.style.background = S.look.palette.bg;
    const tag = (el, id) => { el.setAttribute("data-layerstage-id", id); return el; };
    const title = D.text("title", S.slots.title);
    if (S.slots.kicker) tag(D.kt(tl, world, { text: S.slots.kicker, style: "mask-up", at: -0.5, dur: 0.4, x: 72, y: 290, width: 936, size: 38, min: 34, maxLines: 1, font: "var(--lsm-font-body)", color: "var(--lsm-muted)" }), "flow-kicker");
    const head = tag(D.kt(tl, world, { text: title, style: "mask-up", at: -0.5, dur: 0.4, x: 72, y: 360, width: 936, size: 102, min: 52, maxLines: 3, maxHeight: 300, emphasis: D.emphasisIn(title), emphasisColor: "var(--lsm-accent)" }), "flow-title");
    const top = Math.max(665, 360 + head.h + 64);
    const gap = 30;
    const height = Math.min(220, (1490 - top - gap * (labels.length - 1)) / labels.length);
    const itemCues = D.cues("items");
    labels.forEach((label, i) => {
      const y = top + i * (height + gap);
      const at = itemCues[i] == null ? 0.3 + i * S.duration * 0.7 / labels.length : itemCues[i];
      if (i) {
        const join = tag(LSM.h("div", null, { position: "absolute", left: "120px", top: `${y - gap}px`, width: "3px", height: `${gap}px`, background: "var(--lsm-line)" }, world), `flow-connector-${i}`);
        const active = LSM.h("div", null, { position: "absolute", inset: "0", background: "var(--lsm-accent)", transformOrigin: "top" }, join);
        LSM.h("div", null, { position: "absolute", left: "-6px", bottom: "0", width: "0", height: "0", borderLeft: "7px solid transparent", borderRight: "7px solid transparent", borderTop: "9px solid var(--lsm-muted)" }, join);
        tl.set(active, 0, { scaleY: 0 });
        tl.to(active, { start: Math.max(0, at - 0.25), dur: 0.25, ease: "cubicOut", to: { scaleY: 1 } });
      }
      const card = tag(LSM.h("div", null, { position: "absolute", left: "72px", top: `${y}px`, width: "936px", height: `${height}px`, borderRadius: "12px", border: "2px solid var(--lsm-line)", background: "var(--studio-panel)", boxSizing: "border-box" }, world), `flow-node-${i + 1}`);
      // All labels are readable at frame zero; active accents follow speech without replacing them.
      const accent = LSM.h("div", null, { position: "absolute", left: "0", top: "12px", bottom: "12px", width: "6px", background: "var(--lsm-accent)", transformOrigin: "center" }, card);
      tl.set(accent, 0, { scaleY: 0 });
      tl.to(accent, { start: at, dur: 0.25, ease: "expoOut", to: { scaleY: 1 } });
      const index = tag(LSM.h("div", null, { position: "absolute", left: "22px", top: `${height / 2 - 20}px`, width: "52px", font: "700 38px/1 var(--lsm-font-body)", color: "var(--lsm-muted)", textAlign: "center" }, card, String(i + 1).padStart(2, "0")), `flow-index-${i + 1}`);
      tl.to(index, { start: at, dur: 0.18, to: { color: D.accent() } });
      const f = D.fit(label, { size: Math.min(68, height * 0.39), min: 34, width: 792, maxLines: 2, maxHeight: height - 32, font: "var(--lsm-font-body)", lineHeight: 1.08 });
      tag(LSM.h("div", null, { position: "absolute", left: "112px", top: "16px", bottom: "16px", width: "792px", display: "flex", alignItems: "center", fontFamily: "var(--lsm-font-body)", fontWeight: "700", fontSize: `${f.size}px`, lineHeight: "1.08", color: "var(--lsm-fg)", overflowWrap: "anywhere" }, card, label), `flow-label-${i + 1}`);
    });
    return { world, backdrop: "grid" };
  };
})();
