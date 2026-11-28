import { describe, expect, it } from "vitest";
import { requestedRatio, requestedSeconds, targetSeconds } from "../src/renderer/src/studio-target.ts";

describe("Studio brief target", () => {
  it("takes the requested length and ratio from the brief", () => {
    expect(requestedSeconds("Use the reference. Create a **40-second premium cinematic tech-documentary Instagram Reel**.")).toBe(40);
    expect(requestedRatio("16:9 ratio. Create a vertical-style documentary.")).toBe("16:9");
  });

  it("prefers the exact duration over scene notes and detects ordinary minute values", () => {
    expect(requestedSeconds("Open with a 2-second shot.\n\n**Duration:** Exactly 30 seconds.")).toBe(30);
    expect(requestedSeconds("Make a 1.5-minute film.")).toBe(90);
    expect(requestedSeconds("Use a beat at 0:03 and a reference.")).toBeUndefined();
    expect(targetSeconds("A short film with no specified length")).toBe(15);
  });
});
