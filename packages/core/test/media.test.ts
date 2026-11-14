import { describe, expect, it } from "vitest";
import { applyPatch, audioClips, clipGain, computeEditability, evaluateComposition, secondsToTicks, validateProject, type Project } from "../src/index.ts";
import { exampleProject } from "./fixture.ts";

const s = secondsToTicks;

function withMedia(): Project {
  const p = exampleProject();
  const r = applyPatch(p, {
    base_revision: p.revision,
    ops: [
      { op: "add_asset", asset_id: "clip", asset: { kind: "video", path: "assets/clip.webm", mime: "video/webm", sha256: "a".repeat(64), bytes: 1, width: 720, height: 1280, duration: s(4), has_audio: false } },
      { op: "add_asset", asset_id: "song", asset: { kind: "audio", path: "assets/song.ogg", mime: "audio/ogg", sha256: "b".repeat(64), bytes: 1, duration: s(10) } },
      {
        op: "add_node",
        composition_id: "reel",
        index: 0,
        node: { node_id: "bg-video", name: "Background", type: "video", transform: { x: 0, y: 0, width: 1080, height: 1920, rotation: 0, opacity: 1 }, timing: { start: s(1), duration: s(3) }, asset_id: "clip", fit: "cover", source_start: s(0.5), volume: 1, provenance: { source: "authored" } },
      },
      {
        op: "add_node",
        composition_id: "reel",
        node: { node_id: "music", name: "Music", type: "audio", timing: { start: 0, duration: s(8) }, asset_id: "song", source_start: s(1), volume: 0.8, role: "music", fade_in: s(1), fade_out: s(2), provenance: { source: "authored" } },
      },
    ],
  });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}

describe("video and audio layers", () => {
  it("validates and reports video as a native container with flattened footage (C2)", () => {
    const p = withMedia();
    const video = p.compositions[1]!.nodes[0]!;
    const e = computeEditability(video);
    expect([e.container, e.inner_content]).toEqual(["native", "flattened"]);
    const audio = p.compositions[1]!.nodes.find((n) => n.type === "audio")!;
    expect(computeEditability(audio).properties.transform).toBeUndefined();
  });

  it("maps composition time to source time and holds the last frame", () => {
    const p = withMedia();
    const at = (t: number) => evaluateComposition(p, "reel", t).items.find((i) => i.node_id === "bg-video");
    expect(at(s(0.5))).toBeUndefined();
    const v = at(s(2))!;
    expect(v.type).toBe("video");
    if (v.type === "video") expect(v.source_time).toBe(s(1.5));
    // Audio nodes are never drawn.
    expect(evaluateComposition(p, "reel", s(2)).items.some((i) => i.node_id === "music")).toBe(false);
  });

  it("lists audible clips, skipping silent video and trimming to the source", () => {
    const clips = audioClips(withMedia(), "reel");
    // The example's silent background loop (has_audio: false, volume 0) and this test's silent clip are skipped.
    expect(clips.map((c) => c.node_id)).toEqual(["reel-music", "reel-whoosh", "music"]);
    const music = clips.find((c) => c.node_id === "music")!;
    expect(music.duration).toBe(s(8));
    expect(clipGain(music, 0)).toBe(0);
    expect(clipGain(music, s(0.5))).toBeCloseTo(0.4);
    expect(clipGain(music, s(4))).toBeCloseTo(0.8);
    expect(clipGain(music, s(7))).toBeCloseTo(0.4);
  });

  it("rejects media in still images, wrong asset kinds, and transforms on audio", () => {
    const p = withMedia();
    const bad = applyPatch(p, { base_revision: p.revision, ops: [{ op: "update_node", node_id: "music", set: { transform: { x: 1 } } }] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues[0]!.code).toBe("property_not_applicable");
    const anim = applyPatch(p, { base_revision: p.revision, ops: [{ op: "set_animations", node_id: "music", animations: [] }] });
    expect(anim.ok).toBe(false);
    const q = structuredClone(p) as any;
    q.compositions[0].nodes.push({ ...q.compositions[1].nodes.find((n: any) => n.node_id === "music"), node_id: "poster-music", timing: undefined });
    const r = validateProject(q);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.code)).toContain("media_in_image");
    const k = structuredClone(p) as any;
    k.compositions[1].nodes[0].asset_id = "song";
    const rk = validateProject(k);
    expect(!rk.ok && rk.issues.map((i) => i.code)).toContain("asset_kind_mismatch");
  });

  it("undoes media edits exactly", () => {
    const p = withMedia();
    const fwd = applyPatch(p, { base_revision: p.revision, ops: [{ op: "update_node", node_id: "music", set: { volume: 0.3, fade_out: s(1), source_start: s(2) } }] });
    if (!fwd.ok) throw new Error("forward");
    const back = applyPatch(fwd.project, fwd.inverse);
    if (!back.ok) throw new Error("back");
    expect({ ...back.project, revision: 0 }).toEqual({ ...p, revision: 0 });
  });
});
