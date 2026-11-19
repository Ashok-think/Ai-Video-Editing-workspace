import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { evaluateComposition, secondsToTicks, type DisplayItem, type ReviewMark } from "@layerstage/core";
import { ProjectStore, ReviewStore, applyReviewPatch, extractPalette, resolveFfmpeg, verifyPreserved } from "../src/index.ts";
import { tempProject } from "./helpers.ts";

const run = promisify(execFile);

function circleAround(item: Pick<DisplayItem, "x" | "y" | "width" | "height">, pad = 30): ReviewMark {
  const points: [number, number][] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    points.push([item.x + item.width / 2 + Math.cos(a) * (item.width / 2 + pad), item.y + item.height / 2 + Math.sin(a) * (item.height / 2 + pad)]);
  }
  return { kind: "circle", points };
}

async function commentOnText(dir: string) {
  const store = await ProjectStore.open(dir);
  const tick = secondsToTicks(2);
  const text = evaluateComposition(store.project, "reel", tick).items.filter((i) => i.type === "text" && i.opacity > 0.5).at(-1)!;
  const reviews = new ReviewStore(dir);
  const { comment } = await reviews.add(store.project, { composition_id: "reel", tick, mark: circleAround(text), text: "Make this yellow", author: { kind: "person", name: "You" } });
  return { store, reviews, comment, text };
}

describe("frame comments on disk", () => {
  it("stores a comment next to project.json and resolves it to the circled layer", async () => {
    const dir = await tempProject();
    const before = await readFile(path.join(dir, "project.json"), "utf8");
    const { reviews, comment, text } = await commentOnText(dir);
    expect(comment.targets[0]).toBe(text.node_id);
    expect(comment.tick).toBe(secondsToTicks(2));
    expect((await reviews.list("open")).map((c) => c.comment_id)).toEqual([comment.comment_id]);
    const file = JSON.parse(await readFile(path.join(dir, "reviews", "comments.json"), "utf8"));
    expect(file.format).toBe("layerstage.reviews");
    // Commenting never changes the project.
    expect(await readFile(path.join(dir, "project.json"), "utf8")).toBe(before);
  });

  it("rejects out-of-scope operations and writes nothing", async () => {
    const dir = await tempProject();
    const { store, reviews, comment } = await commentOnText(dir);
    const other = store.project.compositions.find((c) => c.composition_id === "reel")!.nodes.find((n) => !comment.targets.includes(n.node_id))!;
    const before = await readFile(path.join(dir, "project.json"), "utf8");
    const r = await applyReviewPatch(store, reviews, {
      comment_id: comment.comment_id,
      base_revision: store.project.revision,
      ops: [
        { op: "update_node", node_id: comment.targets[0]!, set: { style: { color: "#ffd400" } } },
        { op: "update_node", node_id: other.node_id, set: { name: "Sneaky" } },
        { op: "set_token", name: "brand.primary", token: { type: "color", value: "#00ff00" } },
      ],
      actor: "mcp:test",
    });
    expect(r.ok).toBe(false);
    if (!r.ok && r.reason === "out_of_scope") expect(r.violations.map((v) => v.op_index)).toEqual([1, 2]);
    expect(await readFile(path.join(dir, "project.json"), "utf8")).toBe(before);
    expect((await reviews.get(comment.comment_id)).status).toBe("open");
  });

  it("refuses a patch that changes nothing and keeps the comment open", async () => {
    const dir = await tempProject();
    const { store, reviews, comment } = await commentOnText(dir);
    const target = store.project.compositions.flatMap((c) => c.nodes).find((n) => n.node_id === comment.targets[0])!;
    const r = await applyReviewPatch(store, reviews, { comment_id: comment.comment_id, base_revision: store.project.revision, ops: [{ op: "update_node", node_id: target.node_id, set: { name: target.name } }], actor: "mcp:test" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no_change");
    expect((await reviews.get(comment.comment_id)).status).toBe("open");
  });

  it("applies an in-scope change, resolves the comment and proves everything else is unchanged", async () => {
    const dir = await tempProject();
    const { store, reviews, comment } = await commentOnText(dir);
    const r = await applyReviewPatch(store, reviews, { comment_id: comment.comment_id, base_revision: store.project.revision, ops: [{ op: "update_node", node_id: comment.targets[0]!, set: { style: { color: "#ffd400" } } }], actor: "mcp:test", summary: "Yellow" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.diff.nodes.changed).toEqual(comment.targets);
    expect(r.comment.status).toBe("resolved");
    expect(r.comment.resolution?.revision).toBe(r.result.revision);
    const report = await verifyPreserved(dir, r.before, r.result.project, "reel", comment.targets, { step: 8 });
    expect(report.frames_checked).toBeGreaterThan(20);
    expect(report.frames_identical).toBe(report.frames_checked);
    expect(report.audio_identical).toBe(true);
    expect(report.other_layers_identical).toBe(true);
    // The same check sees a change outside the target.
    const leak = await verifyPreserved(dir, r.before, r.result.project, "reel", [], { step: 8 });
    expect(leak.frames_identical).toBeLessThan(leak.frames_checked);
    // A resolved comment cannot be applied twice.
    const again = await applyReviewPatch(store, reviews, { comment_id: comment.comment_id, base_revision: r.result.revision, ops: [{ op: "update_node", node_id: comment.targets[0]!, set: { style: { color: "#000000" } } }], actor: "mcp:test" });
    expect(again.ok).toBe(false);
  }, 60_000);
});

describe("reference palette", () => {
  it("finds the main colours of a video", async () => {
    const dir = await tempProject();
    const ffmpeg = await resolveFfmpeg();
    const file = path.join(dir, "ref.mp4");
    await run(ffmpeg.path, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x0f1b2d:s=160x284:d=2:r=10", "-f", "lavfi", "-i", "color=c=0xff6a2b:s=160x284:d=1:r=10", "-filter_complex", "[0][1]concat=n=2:v=1:a=0", "-pix_fmt", "yuv420p", file]);
    const palette = await extractPalette(file, { seconds: 3 });
    expect(palette.length).toBeGreaterThanOrEqual(2);
    const near = (hex: string, want: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) - parseInt(want.slice(i, i + 2), 16))) < 30;
    expect(near(palette[0]!.hex, "#0f1b2d")).toBe(true);
    expect(palette.some((p) => near(p.hex, "#ff6a2b"))).toBe(true);
    expect(palette[0]!.share).toBeGreaterThan(palette[1]!.share);
  }, 60_000);
});
