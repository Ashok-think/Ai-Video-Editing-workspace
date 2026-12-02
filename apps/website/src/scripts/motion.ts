/**
 * Scroll storytelling with GSAP and ScrollTrigger. Native scrolling throughout:
 * nothing is pinned and the page never scrolls by itself. Only transform and
 * opacity are animated. With reduced motion asked for, none of this runs and
 * every element is simply shown.
 *
 * Hooks in the markup:
 *   data-reveal              fades and rises into place once, when it enters
 *   data-reveal-stagger      its children reveal one after another
 *   data-parallax="0.1"      drifts against the scroll by that fraction (small)
 *   data-tilt                a screenshot that settles from a slight tilt as it scrolls in
 *   data-count               a number that counts up to its value once
 *   data-workflow            the How it works steps and their progress line
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);
document.documentElement.classList.add("gsap");

const mm = gsap.matchMedia();

mm.add("(prefers-reduced-motion: no-preference)", () => {
  // Section reveals: batched so a row of cards rises together, with a short stagger.
  gsap.set("[data-reveal]", { opacity: 0, y: 26 });
  ScrollTrigger.batch("[data-reveal]", {
    start: "top 88%",
    once: true,
    onEnter: (batch) => gsap.to(batch, { opacity: 1, y: 0, duration: 0.9, ease: "power3.out", stagger: 0.08, overwrite: true }),
  });
  document.querySelectorAll<HTMLElement>("[data-reveal-stagger]").forEach((group) => {
    const items = [...group.children];
    gsap.set(items, { opacity: 0, y: 22 });
    ScrollTrigger.create({
      trigger: group,
      start: "top 85%",
      once: true,
      onEnter: () => gsap.to(items, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.07 }),
    });
  });

  // Screenshots settle from a slight 3D tilt into place as they scroll in (scrubbed, so it follows the scroll).
  document.querySelectorAll<HTMLElement>("[data-tilt]").forEach((el) => {
    gsap.fromTo(el, { rotateX: 7, scale: 0.96, transformOrigin: "50% 0%" }, { rotateX: 0, scale: 1, ease: "none", scrollTrigger: { trigger: el, start: "top 95%", end: "top 35%", scrub: 0.6 } });
  });

  // Subtle parallax: a few percent of the element's height, never more.
  document.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
    const amount = Math.min(0.2, Number(el.dataset.parallax) || 0.08);
    gsap.fromTo(el, { yPercent: amount * 50 }, { yPercent: -amount * 50, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
  });

  // Numbers count up to their real value once.
  document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
    const target = Number(el.dataset.count);
    if (!Number.isFinite(target)) return;
    const state = { n: 0 };
    el.textContent = "0";
    ScrollTrigger.create({
      trigger: el,
      start: "top 90%",
      once: true,
      onEnter: () => gsap.to(state, { n: target, duration: 1.2, ease: "power2.out", onUpdate: () => (el.textContent = String(Math.round(state.n))) }),
    });
  });

  // How it works: the line fills as you read down the steps, and each step lights up as the line reaches it.
  document.querySelectorAll<HTMLElement>("[data-workflow]").forEach((flow) => {
    const line = flow.querySelector<HTMLElement>("[data-workflow-line]");
    const steps = [...flow.querySelectorAll<HTMLElement>("[data-step]")];
    if (!line || !steps.length) return;
    gsap.fromTo(
      line,
      { scaleX: 0 },
      {
        scaleX: 1,
        ease: "none",
        transformOrigin: "0% 50%",
        scrollTrigger: {
          trigger: flow,
          start: "top 75%",
          end: "bottom 55%",
          scrub: 0.5,
          onUpdate: (self) => steps.forEach((s, i) => s.classList.toggle("active", self.progress >= i / steps.length + 0.02)),
        },
      },
    );
  });

  // The architecture diagram's connectors draw in order.
  document.querySelectorAll<HTMLElement>("[data-arch]").forEach((arch) => {
    const parts = arch.querySelectorAll(".arch-box, .arch-arrow");
    gsap.set(parts, { opacity: 0, y: 14 });
    ScrollTrigger.create({ trigger: arch, start: "top 80%", once: true, onEnter: () => gsap.to(parts, { opacity: 1, y: 0, duration: 0.55, ease: "power2.out", stagger: 0.09 }) });
  });

  // A soft light follows the pointer across cards.
  const spot = (e: PointerEvent) => {
    const card = (e.target as Element | null)?.closest<HTMLElement>(".tool, .way, .req-grid article, .extras article");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--sx", `${e.clientX - r.left}px`);
    card.style.setProperty("--sy", `${e.clientY - r.top}px`);
  };
  document.addEventListener("pointermove", spot, { passive: true });

  return () => {
    // matchMedia reverts every tween above when reduced motion is turned on; the listener goes too.
    document.removeEventListener("pointermove", spot);
  };
});

// Images and fonts change heights after load: measure again so triggers stay where they belong.
window.addEventListener("load", () => ScrollTrigger.refresh());
