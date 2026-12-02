/**
 * Small behaviours every page needs, without a framework:
 * - the navigation bar (border once scrolled, the mobile menu),
 * - Copy buttons on commands,
 * - muted looping video previews that play only while on screen, one at a time,
 *   and never by themselves when the person prefers reduced motion.
 */

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

function initNavigation(): void {
  const nav = document.querySelector<HTMLElement>("[data-nav]");
  const toggle = document.querySelector<HTMLButtonElement>("[data-nav-toggle]");
  if (!nav) return;
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  toggle?.addEventListener("click", () => {
    const open = !nav.classList.contains("open");
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });
  nav.querySelectorAll<HTMLAnchorElement>(".nav-links a").forEach((a) =>
    a.addEventListener("click", () => {
      nav.classList.remove("open");
      toggle?.setAttribute("aria-expanded", "false");
    }),
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("open")) {
      nav.classList.remove("open");
      toggle?.setAttribute("aria-expanded", "false");
      toggle?.focus();
    }
  });
}

function copyButtons(): void {
  if (!navigator.clipboard) return;
  document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((button) => {
    button.hidden = false;
    const label = button.querySelector("span");
    button.addEventListener("click", async () => {
      await navigator.clipboard.writeText(button.dataset.copy ?? "").catch(() => undefined);
      if (label) label.textContent = "Copied";
      button.classList.add("copied");
      setTimeout(() => {
        if (label) label.textContent = "Copy";
        button.classList.remove("copied");
      }, 1600);
    });
  });
}

/** Previews are <video data-preview muted loop playsinline preload="none">: they load and play only on screen. */
function previews(): void {
  const videos = [...document.querySelectorAll<HTMLVideoElement>("video[data-preview]")];
  if (!videos.length) return;
  const visible = new Map<HTMLVideoElement, number>();
  const choose = () => {
    // The one most on screen plays; every other preview pauses.
    let best: HTMLVideoElement | undefined;
    let ratio = 0.45;
    for (const [video, r] of visible) if (r > ratio) (best = video), (ratio = r);
    for (const video of videos) {
      if (video === best && !reduceMotion.matches && !document.hidden) {
        if (video.preload === "none") video.preload = "auto";
        void video.play().catch(() => undefined);
      } else if (!video.paused) video.pause();
    }
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) visible.set(e.target as HTMLVideoElement, e.isIntersecting ? e.intersectionRatio : 0);
      choose();
    },
    { threshold: [0, 0.25, 0.5, 0.75, 1] },
  );
  videos.forEach((v) => observer.observe(v));
  document.addEventListener("visibilitychange", choose);
  reduceMotion.addEventListener("change", choose);
}

/**
 * One <dialog data-viewer> shows a full video, a poster or the demo. Its media is
 * created only when it opens and removed when it closes, so nothing heavy loads
 * until someone asks for it. Buttons: data-view-video="url" data-poster="url",
 * data-view-image="url", data-view-youtube="id", and data-caption.
 */
function viewer(): void {
  const dialog = document.querySelector<HTMLDialogElement>("dialog[data-viewer]");
  const stage = dialog?.querySelector<HTMLElement>("[data-viewer-stage]");
  const caption = dialog?.querySelector<HTMLElement>("[data-viewer-caption]");
  if (!dialog || !stage || !caption || typeof dialog.showModal !== "function") return;
  let opener: HTMLElement | null = null;
  const open = (button: HTMLElement) => {
    opener = button;
    stage.replaceChildren();
    const { viewVideo, viewImage, viewYoutube, poster, alt, muted } = button.dataset;
    if (viewYoutube) {
      const frame = document.createElement("iframe");
      frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(viewYoutube)}?autoplay=1&rel=0`;
      frame.title = "LayerStage demo video";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      stage.append(frame);
    } else if (viewVideo) {
      const video = document.createElement("video");
      video.src = viewVideo;
      if (poster) video.poster = poster;
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      if (muted !== undefined) video.muted = true;
      if (!reduceMotion.matches) video.autoplay = true;
      stage.append(video);
    } else if (viewImage) {
      const img = document.createElement("img");
      img.src = viewImage;
      img.alt = alt ?? "";
      stage.append(img);
    }
    caption.textContent = button.dataset.caption ?? "";
    // Previews on the page stop while the viewer is open.
    document.querySelectorAll<HTMLVideoElement>("video[data-preview]").forEach((v) => v.pause());
    dialog.showModal();
  };
  document.querySelectorAll<HTMLElement>("[data-view-video], [data-view-image], [data-view-youtube]").forEach((b) => b.addEventListener("click", () => open(b)));
  dialog.addEventListener("close", () => {
    stage.replaceChildren();
    opener?.focus();
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.querySelector<HTMLButtonElement>("[data-viewer-close]")?.addEventListener("click", () => dialog.close());
}

initNavigation();
copyButtons();
previews();
viewer();

export {};
