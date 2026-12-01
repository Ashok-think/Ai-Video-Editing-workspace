import { describe, expect, it } from "vitest";
import { detectMediaType, productionStages, stageOf, taskState } from "../src/renderer/src/task-state.ts";

describe("media type routing", () => {
  it("keeps posters and images out of the video workflow", () => {
    expect(detectMediaType("Make a poster for our bakery stall").type).toBe("poster");
    expect(detectMediaType("Design a flyer and a story graphic for Saturday").type).toBe("poster");
    expect(detectMediaType("A YouTube thumbnail for my Mars episode").type).toBe("poster");
    expect(detectMediaType("Create an illustration of a quiet lake").type).toBe("image");
    expect(detectMediaType("Make it warmer", "image").type).toBe("poster");
  });

  it("chooses video when a video is asked for, including a poster turned into a reel", () => {
    expect(detectMediaType("25-second vertical reel about editing mistakes").type).toBe("video");
    expect(detectMediaType("Animate this poster into a short video").type).toBe("video");
    expect(detectMediaType("turn the poster into a reel for Instagram").type).toBe("video");
    expect(detectMediaType("Make it calmer", "video").type).toBe("video");
  });

  it("lets the open composition decide when the words point both ways", () => {
    expect(detectMediaType("Poster and video ideas for the launch", "image").type).toBe("poster");
    expect(detectMediaType("Poster and video ideas for the launch", "video").type).toBe("video");
  });
});

describe("task state", () => {
  it("never reports completion while the production still runs", () => {
    const s = taskState({ agentStatus: "idle", turnState: "done", job: { status: "running" }, running: true, lastTool: "production_import" });
    expect(s.phase).toBe("working");
    expect(s.active).toBe(true);
    expect(taskState({ agentStatus: "idle", turnState: "done", job: { status: "succeeded" }, running: true, lastTool: "studio_quality_review" }).phase).toBe("reviewing");
  });

  it("reports completed only when nothing related runs, and waiting for approval when the person must act", () => {
    expect(taskState({ agentStatus: "idle", turnState: "done", job: { status: "succeeded" }, running: false })).toMatchObject({ phase: "completed", active: false });
    expect(taskState({ agentStatus: "idle", turnState: "done", approvals: 1 }).phase).toBe("approval");
    expect(taskState({ agentStatus: "idle", job: { status: "paused" } }).phase).toBe("approval");
    expect(taskState({ agentStatus: "idle", turnState: "cancelled" }).phase).toBe("cancelled");
    expect(taskState({ agentStatus: "working", lastTool: "export_composition" }).phase).toBe("exporting");
  });
});

describe("production stages", () => {
  it("maps tools to stages and shows done, active and pending work", () => {
    expect(stageOf("music_bed")).toBe("music");
    expect(stageOf("studio_quality_review")).toBe("reviewing");
    expect(stageOf("export_composition")).toBe("exporting");
    const stages = productionStages([{ tool: "production_workspace", ok: true }, { tool: "production_write_file", ok: true }, { tool: "production_import", ok: true }, { tool: "visual_review", ok: true }], { status: "running" }, true);
    const by = Object.fromEntries(stages.map((s) => [s.id, s.state]));
    expect(by).toMatchObject({ planning: "done", visuals: "done", timeline: "done", reviewing: "active", exporting: "pending", completed: "pending" });
    expect(by.voice).toBe("skipped");
    const done = productionStages([{ tool: "production_import", ok: true }], { status: "succeeded" }, false);
    expect(done.find((s) => s.id === "completed")!.state).toBe("done");
    expect(done.find((s) => s.id === "exporting")!.state).toBe("skipped");
  });
});
