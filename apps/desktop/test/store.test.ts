import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { applyPatch, parseProject, type Patch, type PatchResult, type Project } from "@layerstage/core";
import type { Backend } from "../src/renderer/src/backend.ts";
import { useEditor } from "../src/renderer/src/store.ts";

const examplePath = path.resolve(import.meta.dirname, "../../../examples/launch-kit/project.json");

/** In-memory backend that can also simulate another process writing to the project. */
function fakeBackend() {
  let project = parseProject(JSON.parse(readFileSync(examplePath, "utf8")));
  const listeners = new Set<(p: Project) => void>();
  const backend: Backend = {
    kind: "web",
    open: async () => ({ project, dir: "mem" }),
    apply: async (patch: Patch): Promise<PatchResult> => {
      const r = applyPatch(project, patch);
      if (r.ok) project = r.project;
      return r;
    },
    reload: async () => project,
    assetUrl: () => undefined,
    exportComposition: async () => ({ ok: false, error: "n/a" }),
    importAssets: async () => ({ imported: [], errors: [] }),
    addLibraryFont: async () => {
      throw new Error("n/a");
    },
    addLibrarySound: async () => {
      throw new Error("n/a");
    },
    listAgents: async () => [],
    sceneFrame: async () => ({ ok: false, error: "Unavailable" }),
    proResume: async () => ({ ok: true }),
    proApprove: async () => ({ ok: false, error: "Unavailable" }),
    proDraftFrame: async () => ({ ok: false, error: "Unavailable" }),
    captionWords: async () => ({ ok: false as const, error: "Unavailable" }),
    agentModels: async () => ({ status: "unsupported", message: "Provider default" }),
    agentPrompt: async () => ({ ok: false, error: "n/a" }),
    agentCancel: async () => undefined,
    agentReset: async () => undefined,
    onAgentEvent: () => () => undefined,
    onExternalChange: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    onExportProgress: () => () => undefined,
    pickCreativeMedia: async () => [],
    createWithAi: async () => {
      throw new Error("n/a");
    },
    creativeState: async () => null,
    directorAction: async () => undefined,
    onDirectorProgress: () => () => undefined,
    sceneInfo: async () => null,
    sceneRerender: async () => ({ ok: false }),
  proStart: async () => ({ ok: false as const, error: "web" }),
  proCreate: async () => {
    throw new Error("web");
  },
  proState: async () => null,
  proCancel: async () => undefined,
  onProChanged: () => () => undefined,
  exportCancel: async () => undefined,
    setupCheck: async () => {
      throw new Error("n/a");
    },
    setupInstall: async () => ({ ok: false as const, error: "n/a" }),
    onSetupProgress: () => () => undefined,
    listRecent: async () => [],
    openRecent: async () => ({ project, dir: "mem" }),
    createProject: async () => ({ project, dir: "mem" }),
    removeRecent: async () => undefined,
    renameProject: async (_dir, name) => name,
    duplicateProject: async () => "copy",
    deleteProject: async () => undefined,
    saveThumbnail: async () => undefined,
    connectionInfo: async () => ({ agents: [], platform: "web" }),
    credits: async () => ({ ai_involved: false, agents: [], ai_created: 0, ai_edited: 0, text: "Created with LayerStage." }),
    addComment: async () => {
      throw new Error("not used");
    },
    listComments: async () => [],
    reviewDecision: async () => ({ ok: false, error: "Unavailable" }),
    onMenuCommand: () => () => undefined,
    testAgent: async () => ({ ok: false, message: "n/a", ms: 0 }),
    listProviders: async () => [],
    checkProvider: async () => ({ base_url: "", models: [] }),
    saveProvider: async () => {
      throw new Error("n/a");
    },
    removeProvider: async () => undefined,
    listSkills: async () => [],
    addSkill: async () => null,
    removeSkill: async () => undefined,
    setSkillEnabled: async () => undefined,
    listMcpServers: async () => ({ servers: [], allow_agent_mcp: true, run_programs: "never" }),
    saveMcpServer: async () => {
      throw new Error("n/a");
    },
    removeMcpServer: async () => undefined,
    testMcpServer: async () => ({ ok: false, message: "n/a", tools: [], ms: 0 }),
    setAllowAgentMcp: async () => ({ servers: [], allow_agent_mcp: true, run_programs: "never" }),
    setRunPrograms: async () => ({ servers: [], allow_agent_mcp: true, run_programs: "never" }),
    agentPermission: async () => undefined,
    updateState: async () => ({ status: "off", current: "test", manual: true, auto: false }),
    checkForUpdates: async () => ({ status: "off", current: "test", manual: true, auto: false }),
    installUpdate: async () => undefined,
    setAutoUpdate: async () => ({ status: "off", current: "test", manual: true, auto: false }),
    onUpdateChange: () => () => undefined,
  };
  /** Writes behind the editor's back, like the MCP server does. */
  const external = (patch: Omit<Patch, "base_revision">) => {
    const r = applyPatch(project, { ...patch, base_revision: project.revision });
    if (r.ok) project = r.project;
    return r;
  };
  return { backend, external, current: () => project };
}

const headline = (value: string) => [{ op: "set_variable" as const, name: "headline", variable: { type: "text" as const, value } }];

describe("home screen", () => {
  it("starts on the home screen unless asked to open the example, and returns to it", async () => {
    const env = fakeBackend();
    await useEditor.getState().init(env.backend);
    expect(useEditor.getState().screen).toBe("home");
    useEditor.getState().openProject(await env.backend.open());
    expect(useEditor.getState().screen).toBe("editor");
    useEditor.getState().setPlaying(true);
    useEditor.getState().goHome();
    expect([useEditor.getState().screen, useEditor.getState().playing]).toEqual(["home", false]);
  });
});

describe("editor store", () => {
  let env: ReturnType<typeof fakeBackend>;
  beforeEach(async () => {
    env = fakeBackend();
    await useEditor.getState().init(env.backend, { openExample: true });
  });

  it("opens the first composition in the editor", () => {
    expect(useEditor.getState().screen).toBe("editor");
    expect(useEditor.getState().compositionId).toBe("poster");
    expect(useEditor.getState().project?.revision).toBe(0);
  });

  it("undo and redo go through inverse patches and new revisions", async () => {
    const s = useEditor.getState();
    expect(await s.edit("Edit headline", headline("A"))).toBe(true);
    expect(await useEditor.getState().edit("Edit headline", headline("B"))).toBe(true);
    await useEditor.getState().undo();
    expect(useEditor.getState().project?.variables.headline?.value).toBe("A");
    await useEditor.getState().undo();
    expect(useEditor.getState().project?.variables.headline?.value).toBe("Edit every layer");
    expect(useEditor.getState().undoStack).toHaveLength(0);
    await useEditor.getState().redo();
    await useEditor.getState().redo();
    expect(useEditor.getState().project?.variables.headline?.value).toBe("B");
    // Every step is a saved revision: 2 edits, 2 undos, 2 redos.
    expect(useEditor.getState().project?.revision).toBe(6);
    expect(useEditor.getState().redoStack).toHaveLength(0);
  });

  it("a new edit clears the redo stack", async () => {
    await useEditor.getState().edit("Edit headline", headline("A"));
    await useEditor.getState().undo();
    expect(useEditor.getState().redoStack).toHaveLength(1);
    await useEditor.getState().edit("Edit headline", headline("C"));
    expect(useEditor.getState().redoStack).toHaveLength(0);
  });

  it("an edit made while an agent saved is applied on top of the agent's change; neither is lost", async () => {
    env.external({ ops: headline("Agent wrote this") });
    // The editor has not heard about the agent's write yet and still believes it is at revision 0.
    const ok = await useEditor.getState().edit("Round corners", [{ op: "update_node", node_id: "poster-band", set: { radius: 20 } }]);
    expect(ok).toBe(true);
    const s = useEditor.getState();
    expect(s.notice).toBeUndefined();
    expect(s.project?.revision).toBe(2);
    expect(env.current().variables.headline?.value).toBe("Agent wrote this");
    expect(env.current().compositions[0]!.nodes[0]!.type === "rect" && env.current().compositions[0]!.nodes[0]).toMatchObject({ radius: 20 });
  });

  it("an edit that no longer fits the agent's change is not applied, and the editor reloads", async () => {
    env.external({ ops: [{ op: "remove_node", node_id: "poster-band" }] });
    const ok = await useEditor.getState().edit("Round corners", [{ op: "update_node", node_id: "poster-band", set: { radius: 20 } }]);
    expect(ok).toBe(false);
    expect(useEditor.getState().project?.revision).toBe(1);
    expect(useEditor.getState().notice?.kind).toBe("error");
  });

  it("rejected edits keep the project and explain the reason", async () => {
    const ok = await useEditor.getState().edit("Bad colour", [{ op: "update_node", node_id: "poster-band", set: { fill: { token: "brand.nope" } } }]);
    expect(ok).toBe(false);
    expect(useEditor.getState().notice?.kind).toBe("error");
    expect(useEditor.getState().lastIssues[0]?.code).toBe("unknown_token");
    expect(useEditor.getState().project?.revision).toBe(0);
  });

  it("external changes replace the project but keep the current composition", () => {
    useEditor.getState().selectComposition("reel");
    const r = env.external({ ops: headline("Live") });
    if (!r.ok) throw new Error("external patch failed");
    useEditor.getState().externalChange(r.project);
    expect(useEditor.getState().compositionId).toBe("reel");
    expect(useEditor.getState().project?.variables.headline?.value).toBe("Live");
    // An older revision arriving late is ignored.
    useEditor.getState().externalChange({ ...r.project, revision: 0 });
    expect(useEditor.getState().project?.revision).toBe(1);
  });
});
