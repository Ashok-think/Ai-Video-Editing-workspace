import { describe, expect, it } from "vitest";
import { validateProject } from "../src/index.ts";
import { exampleProject } from "./fixture.ts";

function codes(input: unknown) {
  const result = validateProject(input);
  return result.ok ? [] : result.issues.map((i) => i.code);
}

describe("project validation", () => {
  it("accepts the example project with two compositions (C1)", () => {
    const project = exampleProject();
    expect(project.compositions.map((c) => [c.composition_id, c.kind, c.stage.width, c.stage.height])).toEqual([
      ["poster", "image", 1080, 1350],
      ["reel", "video", 1080, 1920],
    ]);
  });

  it("rejects misspelled or unknown keys instead of ignoring them", () => {
    const p = exampleProject() as any;
    p.compositions[0].nodes[0].colour = "#ff0000";
    expect(codes(p)).toContain("schema");
  });

  it("rejects code or scripts smuggled into a node (C5)", () => {
    const p = exampleProject() as any;
    p.compositions[1].nodes[0].script = "fetch('https://example.com')";
    expect(codes(p)).toContain("schema");
    const q = exampleProject() as any;
    q.compositions[1].nodes.push({ ...q.compositions[1].nodes[0], node_id: "x-code", type: "code_island" });
    expect(codes(q)).toContain("schema");
  });

  it("rejects asset paths that escape the project folder", () => {
    for (const bad of ["../secret.png", "/etc/passwd", "assets/../../x.png", "assets/sub/x.png", "C:\\x.png"]) {
      const p = exampleProject() as any;
      p.assets["logo-mark"].path = bad;
      expect(codes(p), bad).toContain("schema");
    }
  });

  it("reports dangling references with paths", () => {
    const p = exampleProject() as any;
    p.compositions[0].nodes[2].text = { variable: "missing.var" };
    p.compositions[0].nodes[0].fill = { token: "brand.nope" };
    p.compositions[0].nodes[1].asset_id = "font-anton";
    const result = validateProject(p);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((i) => i.code).sort()).toEqual(["asset_kind_mismatch", "unknown_token", "unknown_variable"]);
    expect(result.issues.find((i) => i.code === "unknown_variable")?.path).toEqual(["compositions", 0, "nodes", 2, "text", "variable"]);
  });

  it("requires node ids to be unique across the whole project", () => {
    const p = exampleProject() as any;
    p.compositions[1].nodes[0].node_id = "poster-band";
    expect(codes(p)).toContain("duplicate_node_id");
  });

  it("keeps still compositions still", () => {
    const p = exampleProject() as any;
    p.compositions[0].nodes[0].timing = { start: 0, duration: 1000 };
    expect(codes(p)).toContain("timing_in_image");
  });

  it("checks video time consistency", () => {
    const p = exampleProject() as any;
    const reel = p.compositions[1];
    reel.nodes[2].timing = { start: reel.duration - 10, duration: 100 };
    expect(codes(p)).toContain("timing_out_of_range");

    const q = exampleProject() as any;
    q.compositions[1].duration += 1;
    expect(codes(q)).toContain("duration_not_frame_aligned");

    const r = exampleProject() as any;
    r.compositions[1].nodes[1].animations[0].keys.reverse();
    expect(codes(r)).toContain("keyframes_not_increasing");
  });

  it("rejects fractional ticks", () => {
    const p = exampleProject() as any;
    p.compositions[1].duration = 8.5;
    expect(codes(p)).toContain("schema");
  });
});
