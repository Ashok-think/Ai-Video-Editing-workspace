import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, expect, it } from "vitest";
import { buildReel, type ReelSpec } from "../src/studio-reel.ts";
import { ProjectStore } from "../src/store.ts";
import { resolveFfmpeg } from "../src/ffmpeg.ts";
import { tempProject } from "./helpers.ts";

const dirs: string[] = [];
afterAll(async () => { for (const dir of dirs) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

it("refuses rejected or estimated speech timing before importing any reel", async () => {
  const dir = await tempProject();
  dirs.push(dir);
  const store = await ProjectStore.open(dir);
  const before = JSON.stringify(store.project);
  const ff = (await resolveFfmpeg()).path;
  const file = path.join(dir, "voice.wav");
  await promisify(execFile)(ff, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=2", file]);
  const spec: ReelSpec = { title: "Timing validation", narration: { file }, music: { none: true }, sfx: false, segments: [{ id: "voice", template: "voice-wave", title: "Hello" }] };
  const invalid = await buildReel(store, { ...spec, transcript: { words: [{ text: "Hello", start: 0, end: 0.1 }] } }, { target: null, reviews: false });
  expect(invalid.ok).toBe(false);
  expect(invalid.problems).toEqual([expect.objectContaining({ kind: "invalid_timing", severity: "error" })]);
  expect(invalid.issues.join(" ")).toMatch(/failed validation/);
  const estimated = await buildReel(store, { ...spec, transcript: { format: "layerstage.speech", version: 1, audio: { path: "voice.wav", duration: 2 }, provider: "energy-estimate", timing: "estimated", words: [{ i: 0, text: "Hello", start: 0.02, end: 1.98, timing: "interpolated" }], phrases: [] } }, { target: null, reviews: false });
  expect(estimated.ok).toBe(false);
  expect(estimated.issues.join(" ")).toMatch(/estimated/);
  expect(JSON.stringify(await store.reload())).toBe(before);
}, 30_000);
