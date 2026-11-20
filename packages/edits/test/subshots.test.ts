import { expect, it } from "vitest";
import { chooseSubshots } from "../src/subshots.ts";

it("uses source length and reference pacing without moving the base picture boundaries", () => {
  const reference = { cuts_per_minute: 36, shot_seconds: [0.8, 1.4, 1.7] };
  const choices = [
    { id: "detail", startFrame: 30, endFrame: 54, composition: "detail", relevance: 0.95 },
    { id: "map", startFrame: 120, endFrame: 151, composition: "map", relevance: 0.9 },
    { id: "too-short-source", startFrame: 214, endFrame: 245, composition: "archive", relevance: 1, availableFrames: 10 },
    { id: "crosses-pinned-cut", startFrame: 75, endFrame: 96, composition: "archive", relevance: 1 },
  ];
  const result = chooseSubshots(choices, [0, 90, 180], 300, 30, reference);
  expect(result.map(({ id }) => id)).toEqual(["detail", "map"]);
  expect(chooseSubshots(choices, [0, 90, 180], 300, 30, { ...reference, cuts_per_minute: 12 })).toEqual([]);
});
