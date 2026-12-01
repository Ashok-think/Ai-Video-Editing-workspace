import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { applyPatch, evaluateComposition, type DisplayList, type PatchOp, type Project } from "@layerstage/core";
import { paintDisplayList, type Ctx2D } from "@layerstage/render";
import { circleFrameOps } from "@layerstage/edits";
import { exportPng, ProjectStore } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

/** A 512 × 512 picture: left half blue, right half green, so zoom and pan can be seen. */
function twoTone() {
  const c = new Canvas(512, 512);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0000ff";
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = "#00ff00";
  ctx.fillRect(256, 0, 256, 512);
  return c;
}

function paint(list: DisplayList, resources: { image?: unknown; video?: unknown }) {
  const canvas = new Canvas(list.width, list.height);
  const ctx = canvas.getContext("2d");
  paintDisplayList(ctx as unknown as Ctx2D, list, { image: () => resources.image, videoFrame: () => resources.video });
  return (x: number, y: number) => {
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`;
  };
}

function framedPoster(project: Project, frame: Record<string, unknown>): Project {
  const ops: PatchOp[] = [
    { op: "update_node", node_id: "poster-logo", set: { transform: { x: 0, y: 0, width: 400, height: 400, rotation: 0, opacity: 1 }, fit: "cover", frame: frame as never } },
  ];
  const r = applyPatch(project, { base_revision: project.revision, ops });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}

describe("circle frame on photos and clips", () => {
  it("masks a photo to a circle with an inside border and a shadow", async () => {
    const store = await ProjectStore.open(await tempProject());
    const project = framedPoster(store.project, { shape: "circle", border: { paint: "#ffffff", width: 10 }, shadow: { paint: "#000000", blur: 0, x: 0, y: 20 } });
    const px = paint(evaluateComposition(project, "poster", 0), { image: twoTone() });
    expect(px(8, 8)).toBe("#ff5a36"); // box corner, outside the circle: the band behind shows
    expect(px(100, 200)).toBe("#0000ff"); // inside the circle
    expect(px(300, 200)).toBe("#00ff00");
    expect(px(200, 4)).toBe("#ffffff"); // border sits inside the box, so it is never cut off
    expect(px(200, 412)).toBe("#000000"); // shadow below the circle
  });

  it("exports the circle frame exactly as the preview paints it", async () => {
    const dir = await tempProject();
    const store = await ProjectStore.open(dir);
    const r = await store.apply({ base_revision: store.project.revision, ops: [{ op: "update_node", node_id: "poster-logo", set: { transform: { x: 0, y: 0, width: 400, height: 400, rotation: 0, opacity: 1 }, fit: "cover", frame: { shape: "circle", border: { paint: "#ffffff", width: 10 } } } }] });
    expect(r.ok).toBe(true);
    const out = await store.exportPath("framed.png");
    await exportPng(dir, store.project, "poster", out);
    const img = await loadImage(await readFile(out));
    const c = new Canvas(img.width, img.height);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const hex = (x: number, y: number) => `#${[...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    expect(hex(8, 8)).toBe("#ff5a36");
    expect(hex(200, 4)).toBe("#ffffff");
  });

  it("zooms and pans the picture inside the frame", async () => {
    const store = await ProjectStore.open(await tempProject());
    const plain = paint(evaluateComposition(framedPoster(store.project, { shape: "circle" }), "poster", 0), { image: twoTone() });
    const zoomed = paint(evaluateComposition(framedPoster(store.project, { shape: "circle", zoom: 2, pan_x: 1 }), "poster", 0), { image: twoTone() });
    expect(plain(120, 200)).toBe("#0000ff");
    // Zoomed 2× and slid to the right edge: the left of the circle now shows the green half.
    expect(zoomed(120, 200)).toBe("#00ff00");
  });

  it("frames a video clip the same way", async () => {
    const store = await ProjectStore.open(await tempProject());
    const ops: PatchOp[] = [{ op: "update_node", node_id: "reel-background", set: { transform: { x: 0, y: 0, width: 600, height: 600, rotation: 0, opacity: 1 }, frame: { shape: "circle" } } }];
    const r = applyPatch(store.project, { base_revision: store.project.revision, ops });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    const list = evaluateComposition(r.project, "reel", 0);
    const video = list.items.find((i) => i.node_id === "reel-background");
    expect(video?.type).toBe("video");
    const frame = new Canvas(720, 1280);
    const fctx = frame.getContext("2d");
    fctx.fillStyle = "#00ff00";
    fctx.fillRect(0, 0, 720, 1280);
    // Paint only the clip, over black, to see the mask.
    const px = paint({ ...list, background: "#000000", items: [video!] }, { video: frame });
    expect(px(300, 300)).toBe("#00ff00");
    expect(px(10, 10)).toBe("#000000");
    expect(px(590, 590)).toBe("#000000");
  });

  it("validates frame values and removes the frame with unset", async () => {
    const store = await ProjectStore.open(await tempProject());
    const bad = applyPatch(store.project, { base_revision: store.project.revision, ops: [{ op: "update_node", node_id: "poster-logo", set: { frame: { shape: "circle", zoom: 9 } } }] });
    expect(bad.ok).toBe(false);
    const onText = applyPatch(store.project, { base_revision: store.project.revision, ops: [{ op: "update_node", node_id: "poster-headline", set: { frame: { shape: "circle" } } }] });
    expect(onText.ok).toBe(false);
    const framed = framedPoster(store.project, { shape: "rounded", radius: 40 });
    const removed = applyPatch(framed, { base_revision: framed.revision, ops: [{ op: "update_node", node_id: "poster-logo", unset: ["frame"] }] });
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(evaluateComposition(removed.project, "poster", 0).items.find((i) => i.node_id === "poster-logo")).not.toHaveProperty("frame");
  });

  it("Circle frame squares the box around its centre and fills it", async () => {
    const store = await ProjectStore.open(await tempProject());
    const comp = store.project.compositions.find((c) => c.composition_id === "reel")!;
    const [op] = circleFrameOps(store.project, comp, ["reel-background"]);
    expect(op).toMatchObject({ op: "update_node", node_id: "reel-background", set: { fit: "cover", transform: { x: 0, y: 420, width: 1080, height: 1080 }, frame: { shape: "circle" } } });
    const r = applyPatch(store.project, { base_revision: store.project.revision, ops: [op!] });
    expect(r.ok).toBe(true);
  });
});
