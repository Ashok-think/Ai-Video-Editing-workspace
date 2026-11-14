import { describe, expect, it } from "vitest";
import { agentName, creditsFor, isAgentActor, parseHistory, type HistoryEntry } from "../src/index.ts";
import { exampleProject } from "./fixture.ts";

const entry = (actor: string, nodes: string[], compositions: string[], revision = 1): HistoryEntry => ({ revision, actor, at: "2026-11-14T00:00:00Z", nodes, compositions });

describe("AI disclosure credits", () => {
  it("says only 'Created with LayerStage' when people made everything", () => {
    const c = creditsFor(exampleProject(), "reel", [entry("desktop-editor", ["reel-headline"], ["reel"]), entry("import", [], [])]);
    expect(c.ai_involved).toBe(false);
    expect(c.text).toBe("Created with LayerStage.");
  });

  it("names the agent and counts the layers it changed, per composition", () => {
    const history = [entry("mcp:claude-code", ["reel-headline", "reel-subhead"], ["reel"], 1), entry("mcp:codex-mcp-client", ["poster-headline"], ["poster"], 2)];
    const reel = creditsFor(exampleProject(), "reel", history);
    expect(reel.ai_involved).toBe(true);
    expect(reel.agents).toEqual(["Claude Code"]);
    expect(reel.ai_edited.sort()).toEqual(["reel-headline", "reel-subhead"]);
    expect(reel.text).toBe("Created with LayerStage. AI-assisted by Claude Code (2 edited).");
    expect(creditsFor(exampleProject(), "poster", history).agents).toEqual(["Codex"]);
  });

  it("counts layers an agent created from their provenance", () => {
    const p = exampleProject();
    const reel = p.compositions.find((c) => c.composition_id === "reel")!;
    reel.nodes[1]!.provenance = { source: "agent", actor: "mcp:claude-code", tool: "storyboard_create" };
    const c = creditsFor(p, "reel");
    expect([c.ai_created.length, c.agents]).toEqual([1, ["Claude Code"]]);
    expect(c.text).toContain("1 layer generated");
  });

  it("a shared copy or brand change by an agent counts for every composition it affects", () => {
    const c = creditsFor(exampleProject(), "poster", [entry("mcp:gemini-cli", [], ["poster", "reel"])]);
    expect([c.ai_involved, c.agents]).toEqual([true, ["Gemini"]]);
  });

  it("recognises agent actors and skips torn history lines", () => {
    expect(["mcp:claude-code", "mcp-agent", "agent", "demo-assistant"].map(isAgentActor)).toEqual([true, true, true, true]);
    expect(["desktop-editor", "import", "example", undefined].map(isAgentActor)).toEqual([false, false, false, false]);
    expect(agentName("mcp:some-new-tool")).toBe("some-new-tool");
    expect(agentName("mcp:gpt-4.1 via OpenAI")).toBe("gpt-4.1 via OpenAI");
    expect(agentName("mcp:llama3.1 via Ollama")).toBe("llama3.1 via Ollama");
    expect(agentName("mcp:agent")).toBe("an AI agent");
    const text = `${JSON.stringify(entry("mcp:claude-code", ["a"], ["reel"]))}\n{"revision": 2, "actor": "mcp:cl`;
    expect(parseHistory(text)).toHaveLength(1);
  });
});
