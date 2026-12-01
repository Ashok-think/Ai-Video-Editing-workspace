/** Shared preview/export barrier for media introduced or replaced by seek(t).
 * A page load and two paint frames do not wait for a newly assigned image URL.
 * Keep this self-contained: it executes inside the scene's sandbox, without Node.
 */
export const SCENE_ASSETS_READY = String.raw`(async () => {
  const state = window.__layerstageAssetReadiness ??= { images: new WeakMap(), svg: new Map() };
  const decode = (image, label) => image.decode().catch(() => {
    throw new Error("Scene image could not be decoded: " + label.slice(0, 180));
  });
  const pending = Array.from(document.images).flatMap((image) => {
    if (!image.getAttribute("src") && !image.getAttribute("srcset")) return [];
    const src = JSON.stringify([image.getAttribute("src"), image.getAttribute("srcset"), image.getAttribute("sizes")]);
    const known = state.images.get(image);
    if (known?.src === src && (!image.currentSrc || known.selected === image.currentSrc)) return [known.ready];
    const record = { src, selected: image.currentSrc, ready: undefined };
    const ready = decode(image, image.getAttribute("src") || image.currentSrc).then(() => { record.selected = image.currentSrc; });
    record.ready = ready;
    state.images.set(image, record);
    return [ready];
  });
  for (const element of document.querySelectorAll("svg image")) {
    const href = element.getAttribute("href") || element.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    if (!href) continue;
    const src = new URL(href, element.baseURI).href;
    let ready = state.svg.get(src);
    if (!ready) {
      const image = new Image();
      image.src = src;
      ready = decode(image, href);
      state.svg.set(src, ready);
      if (state.svg.size > 64) state.svg.delete(state.svg.keys().next().value);
    }
    pending.push(ready);
  }
  for (const video of document.querySelectorAll("video")) {
    if (!video.getAttribute("src") && !video.querySelector("source[src]") && !video.srcObject) continue;
    // A scene owns currentTime through seek(t); a wall-clock video must not keep
    // moving between the readiness check and capture.
    video.pause();
    const label = (video.getAttribute("src") || video.currentSrc || "video").slice(0, 180);
    if (video.error) throw new Error("Scene video could not be decoded: " + label);
    if (video.readyState >= 2 && !video.seeking) continue;
    pending.push(new Promise((resolve, reject) => {
      const clear = () => {
        video.removeEventListener("loadeddata", check);
        video.removeEventListener("seeked", check);
        video.removeEventListener("error", fail);
      };
      const check = () => { if (video.readyState >= 2 && !video.seeking) { clear(); resolve(); } };
      const fail = () => { clear(); reject(new Error("Scene video could not be decoded: " + label)); };
      video.addEventListener("loadeddata", check);
      video.addEventListener("seeked", check);
      video.addEventListener("error", fail);
      if (video.error) fail(); else check();
    }));
  }
  await Promise.all(pending);
  await document.fonts.ready;
})()`;
