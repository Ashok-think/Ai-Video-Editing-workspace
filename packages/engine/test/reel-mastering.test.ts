import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TICKS_PER_SECOND, type Project } from "@layerstage/core";
import { ProjectStore } from "../src/store.ts";
import { audioReview, type AudioReview } from "../src/pro.ts";
import { decodeAudioMono } from "../src/media.ts";
import { applyReelMastering, masterReelAudio, planReelMastering } from "../src/reel-mastering.ts";

const dirs: string[] = [];
const prefix = path.join(os.tmpdir(), "ls-mastering-");
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    if (path.dirname(dir) !== path.resolve(os.tmpdir()) || !dir.startsWith(prefix)) throw new Error("Unexpected fixture directory");
    await rm(dir, { recursive: true, force: true });
  }
});
async function fixture() {
  const dir = await mkdtemp(prefix); dirs.push(dir);
  const example = new URL("../../../examples/launch-kit/", import.meta.url);
  const project = JSON.parse(await readFile(new URL("project.json", example), "utf8")) as Project;
  const store = await ProjectStore.create(dir, project);
  await cp(new URL("assets/", example), path.join(dir, "assets"), { recursive: true });
  const comp = store.project.compositions.find((c) => c.kind === "video")!;
  const owned = comp.nodes.filter((n) => n.type === "audio").map((n) => n.node_id);
  return { store, comp, owned };
}
const measurement = (id: string, over: Partial<AudioReview> = {}): AudioReview => ({ composition_id: id, method: "unit fixture; not a real audio measurement", integrated_lufs: -17.5, true_peak_dbfs: -3, clipped_samples: 0, stems: [], silences: [], findings: [], ...over });

describe("native Studio mastering", () => {
  it("preserves balance and source/other compositions in one undoable revision-checked patch", async () => {
    const { store, comp, owned } = await fixture();
    const before = structuredClone(store.project);
    const plan = planReelMastering(before, comp.composition_id, measurement(comp.composition_id), owned);
    expect(plan.gain_db).toBeCloseTo(1.6, 4);
    expect(plan.predicted_lufs).toBeCloseTo(-15.9, 4);
    expect(plan.predicted_true_peak_dbfs).toBeLessThanOrEqual(-1.4);
    expect(plan.tracks.every((t) => t.after / t.before === plan.gain)).toBe(true);
    const applied = await applyReelMastering(store, plan);
    expect(applied?.ok).toBe(true);
    if (!applied?.ok) throw new Error("Expected native audio patch");
    expect(store.project.assets).toEqual(before.assets);
    expect(store.project.compositions.filter((c) => c.composition_id !== comp.composition_id)).toEqual(before.compositions.filter((c) => c.composition_id !== comp.composition_id));
    expect(store.project.compositions.find((c) => c.composition_id === comp.composition_id)!.nodes.filter((n) => n.type !== "audio")).toEqual(comp.nodes.filter((n) => n.type !== "audio"));
    expect((await store.history()).at(-1)?.message).toContain("Measured common audio gain");
    expect((await store.apply(applied.inverse)).ok).toBe(true);
    expect(store.project.compositions).toEqual(before.compositions);
    expect((await ProjectStore.open(store.dir)).project.compositions).toEqual(before.compositions);
  });
  it("respects native volume limits and refuses absent, clipped, silent or hot evidence", async () => {
    const { store, comp, owned } = await fixture();
    const project = structuredClone(store.project);
    const c = project.compositions.find((c) => c.composition_id === comp.composition_id)!;
    const audio = c.nodes.find((n) => n.type === "audio")!;
    if (audio.type !== "audio") throw new Error("Expected audio");
    audio.volume = 1.99;
    const capped = planReelMastering(project, c.composition_id, measurement(c.composition_id), owned);
    expect(capped.tracks.every((t) => t.after <= 2)).toBe(true);
    expect(capped.limitations.join(" ")).toContain("native-volume ceiling");
    for (const over of [{ integrated_lufs: undefined }, { true_peak_dbfs: NaN }, { clipped_samples: 1 }, { integrated_lufs: -90 }, { integrated_lufs: -12 }, { true_peak_dbfs: -1 }]) {
      expect(planReelMastering(store.project, comp.composition_id, measurement(comp.composition_id, over), owned).ops).toEqual([]);
    }
    expect(() => planReelMastering(project, c.composition_id, measurement(c.composition_id), owned, { target_lufs: NaN })).toThrow("Invalid mastering");
  });
  it("requires ownership of every native clip and refuses partial mastering of audible video", async () => {
    const { store, comp, owned } = await fixture();
    expect(planReelMastering(store.project, comp.composition_id, measurement(comp.composition_id), owned.slice(1)).ops).toEqual([]);
    const project = structuredClone(store.project);
    const video = project.compositions.find((c) => c.composition_id === comp.composition_id)!.nodes.find((n) => n.type === "video")!;
    if (video.type !== "video") throw new Error("Expected video");
    video.volume = 0.3;
    expect(planReelMastering(project, comp.composition_id, measurement(comp.composition_id), owned).limitations.join(" ")).toContain("audible video");
  });
  it("preserves a concurrent edit rather than applying gain from stale evidence", async () => {
    const { store, comp, owned } = await fixture();
    const plan = planReelMastering(store.project, comp.composition_id, measurement(comp.composition_id), owned);
    const other = await ProjectStore.open(store.dir);
    await other.apply({ base_revision: other.project.revision, ops: [{ op: "set_project_name", name: "Concurrent edit" }] });
    const result = await applyReelMastering(store, plan);
    expect(result).toMatchObject({ ok: false, reason: "conflict" });
    expect(store.project.name).toBe("Concurrent edit");
    expect(store.project.compositions.find((c) => c.composition_id === comp.composition_id)).toEqual(comp);
  });
  it("proves production ownership and stores exactly one post-patch review plus the inverse", async () => {
    const { store, comp, owned } = await fixture();
    const dir = path.join(store.dir, "creative/productions/owned"); await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "bindings.json"), JSON.stringify({ production_id: "owned", composition_id: comp.composition_id, nodes: Object.fromEntries(owned.map((id) => [id, id])) }));
    const measure = vi.fn<typeof audioReview>().mockResolvedValueOnce(measurement(comp.composition_id)).mockResolvedValueOnce(measurement(comp.composition_id, { integrated_lufs: -15.9, true_peak_dbfs: -1.4 }));
    const record = await masterReelAudio(store, comp.composition_id, { production_id: "owned", measure });
    expect(measure).toHaveBeenCalledTimes(2);
    expect(record).toMatchObject({ applied: true, verified: true, patch: { revision: 1 }, after_revision: 1 });
    expect(JSON.parse(await readFile(record.evidence_file, "utf8"))).toEqual(record);
    expect(record.patch?.inverse.ops.every((op) => op.op === "update_node" && owned.includes(op.node_id))).toBe(true);
    expect((await store.apply(record.patch!.inverse)).ok).toBe(true);
  });
  it("cannot verify a no-op measurement after a concurrent edit, and retains post-measurement failure evidence", async () => {
    const { store, comp, owned } = await fixture();
    const dir = path.join(store.dir, "creative/productions/owned"); await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "bindings.json"), JSON.stringify({ production_id: "owned", composition_id: comp.composition_id, nodes: Object.fromEntries(owned.map((id) => [id, id])) }));
    const stale = vi.fn<typeof audioReview>().mockImplementationOnce(async () => {
      await store.apply({ base_revision: store.project.revision, ops: [{ op: "set_project_name", name: "Changed during measurement" }] });
      return measurement(comp.composition_id, { integrated_lufs: -14 });
    });
    const untouched = await masterReelAudio(store, comp.composition_id, { production_id: "owned", measure: stale });
    expect(untouched).toMatchObject({ applied: false, verified: false });
    expect(untouched.verification_error).toContain("changed during audio measurement");
    expect(stale).toHaveBeenCalledTimes(1);
    const failed = vi.fn<typeof audioReview>().mockResolvedValueOnce(measurement(comp.composition_id)).mockRejectedValueOnce(new Error("meter unavailable"));
    const record = await masterReelAudio(store, comp.composition_id, { production_id: "owned", measure: failed });
    expect(record).toMatchObject({ applied: true, verified: false });
    expect(record.verification_error).toContain("meter unavailable");
    expect(record.patch?.inverse).toBeDefined();
    expect(JSON.parse(await readFile(record.evidence_file, "utf8")).verified).toBe(false);
  });
  it("never verifies a no-op review for the wrong composition even when its audio metrics pass", async () => {
    const { store, comp, owned } = await fixture();
    const dir = path.join(store.dir, "creative/productions/owned"); await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "bindings.json"), JSON.stringify({ production_id: "owned", composition_id: comp.composition_id, nodes: Object.fromEntries(owned.map((id) => [id, id])) }));
    const measure = vi.fn<typeof audioReview>().mockResolvedValue(measurement("another-composition", { integrated_lufs: -14, true_peak_dbfs: -2 }));
    const before = structuredClone(store.project);
    const record = await masterReelAudio(store, comp.composition_id, { production_id: "owned", measure });
    expect(record).toMatchObject({ applied: false, verified: false, before: { composition_id: "another-composition" } });
    expect(record.plan.ops).toEqual([]);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(store.project).toEqual(before);
    expect(JSON.parse(await readFile(record.evidence_file, "utf8")).verified).toBe(false);
  });
});

function stereoWav(amplitude: number): Buffer {
  const frames = 48000, bytes = Buffer.alloc(44 + frames * 8);
  bytes.write("RIFF", 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(3, 20); bytes.writeUInt16LE(2, 22); bytes.writeUInt32LE(48000, 24); bytes.writeUInt32LE(48000 * 8, 28); bytes.writeUInt16LE(8, 32); bytes.writeUInt16LE(32, 34); bytes.write("data", 36); bytes.writeUInt32LE(frames * 8, 40);
  for (let i = 0; i < frames; i++) for (let channel = 0; channel < 2; channel++) bytes.writeFloatLE(amplitude * Math.sin(2 * Math.PI * 1000 * i / 48000), 44 + i * 8 + channel * 4);
  return bytes;
}
describe("physical stereo clipping evidence", () => {
  it("keeps correlated stereo safe while detecting real float overload before integer clamping", async () => {
    const { store, comp } = await fixture();
    const bytes = stereoWav(0.8), file = path.join(store.dir, "assets/stereo-fixture.wav"); await writeFile(file, bytes);
    const source = comp.nodes.find((n) => n.type === "audio")!;
    if (source.type !== "audio") throw new Error("Expected audio");
    const node = { ...source, node_id: "stereo-test", name: "Voice", asset_id: "stereo-test", volume: 1, role: "voice" as const, source_start: 0, fade_in: 0, fade_out: 0, timing: { start: 0, duration: TICKS_PER_SECOND } };
    const removed = comp.nodes.map((n) => ({ op: "remove_node" as const, node_id: n.node_id }));
    const hash = createHash("sha256").update(bytes).digest("hex");
    const result = await store.apply({ base_revision: store.project.revision, ops: [{ op: "add_asset", asset_id: "stereo-test", asset: { kind: "audio", path: "assets/stereo-fixture.wav", mime: "audio/wav", sha256: hash, bytes: bytes.length, duration: TICKS_PER_SECOND } }, ...removed, { op: "update_composition", composition_id: comp.composition_id, set: { duration: TICKS_PER_SECOND } }, { op: "add_node", composition_id: comp.composition_id, node }] });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    const mono = await decodeAudioMono(file, 24000, 1);
    expect(Math.max(...mono)).toBeGreaterThan(1.1); // The old review incorrectly called this channel downmix clipping.
    const safe = await audioReview(store, comp.composition_id);
    expect(safe.clipped_samples).toBe(0);
    expect(safe.sample_peak_dbfs).toBeCloseTo(-1.94, 1);
    expect(safe.true_peak_dbfs).toBeLessThan(-1);
    await store.apply({ base_revision: store.project.revision, ops: [{ op: "add_node", composition_id: comp.composition_id, node: { ...node, node_id: "stereo-overload" } }] });
    const overloaded = await audioReview(store, comp.composition_id);
    expect(overloaded.clipped_samples).toBeGreaterThan(0);
    expect(overloaded.sample_peak_dbfs).toBeGreaterThan(4);
    expect(overloaded.true_peak_dbfs).toBeGreaterThan(0);
    expect(createHash("sha256").update(await readFile(file)).digest("hex")).toBe(hash);
  }, 30_000);
});
