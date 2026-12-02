import { create } from "zustand";
import { findComposition, type Composition, type Node, type PatchOp, type Project, type ValidationIssue } from "@layerstage/core";
import type { Backend } from "./backend.ts";
import type { ExportFormat } from "../../shared/api.ts";

interface HistoryEntry {
  label: string;
  ops: PatchOp[];
}

/** localStorage when it exists (browser, Electron); undefined in Node tests. */
const storage = (): Storage | undefined => (typeof localStorage !== "undefined" ? localStorage : undefined);

export interface Notice {
  kind: "info" | "error" | "external";
  text: string;
}

export interface ExportState {
  composition_id: string;
  format: ExportFormat;
  frame?: number;
  total?: number;
}

export type LeftTab = "media" | "audio" | "text" | "captions" | "effects" | "filters" | "adjust" | "autocut" | "templates" | "shapes" | "brand" | "scenes";

export interface Layout {
  left: number;
  inspector: number;
  agent: number;
  timeline: number;
  showLeft: boolean;
  showInspector: boolean;
  showAgent: boolean;
  timelineCollapsed?: boolean;
}

const LAYOUT_KEY = "layerstage.layout.v1";

function loadLayout(key = LAYOUT_KEY, studio = false): Layout {
  const fallback: Layout = studio
    ? { left: 245, inspector: 280, agent: 360, timeline: 238, showLeft: true, showInspector: false, showAgent: true }
    : { left: 245, inspector: 260, agent: 425, timeline: 260, showLeft: true, showInspector: true, showAgent: true };
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<Layout>) } : fallback;
  } catch {
    return fallback;
  }
}

interface EditorState {
  backend: Backend | undefined;
  project: Project | undefined;
  dir: string;
  compositionId: string;
  selectedNodeId: string | undefined;
  /** Every selected layer, with selectedNodeId (the one the inspector and handles show) among them. */
  selectedNodeIds: string[];
  /** A keyframe diamond picked on the timeline: Delete removes it. `at` is relative to the layer start. */
  selectedKeyframe?: { nodeId: string; at: number };
  setSelectedKeyframe(k: { nodeId: string; at: number } | undefined): void;
  /** Preview zoom: "fit" to the window, or a scale (1 = 100%). */
  previewZoom: "fit" | number;
  setPreviewZoom(zoom: "fit" | number): void;
  tick: number;
  playing: boolean;
  /** Playback speed and direction: 1, 2 or 4 forward; -1, -2 or -4 backwards (J, K, L). */
  rate: number;
  loop: boolean;
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  busy: boolean;
  notice: Notice | undefined;
  /** Set while an agent turn or a production works on this project: editing waits until it ends (or Stop). */
  agentLock: { label: string } | undefined;
  lastIssues: ValidationIssue[];
  exporting: ExportState | undefined;
  assetsVersion: number;
  leftTab: LeftTab;
  layout: Layout;
  /** Timeline zoom in pixels per second. */
  pxPerSecond: number;
  snapping: boolean;
  safeArea: boolean;
  /** Node whose text is being edited in place on the canvas. */
  editingTextId: string | undefined;
  /** Home screen (project list, new video, new poster) or the editor. */
  screen: "home" | "editor";
  workspace: "editor" | "studio";
  /** Timeline tool: select clips, or split them where clicked (CapCut's B). */
  tool: "select" | "blade";
  /** Layer copied with Ctrl+C, pasted with Ctrl+V. */
  copied: Node | undefined;

  /** Stores the backend. Opens the example straight away when asked (tests and links), otherwise shows the home screen. */
  init(backend: Backend, options?: { openExample?: boolean }): Promise<void>;
  setProject(project: Project, dir?: string): void;
  /** Opens a project in the editor. */
  openProject(opened: { project: Project; dir: string }, workspace?: "studio"): void;
  goHome(): void;
  setTool(tool: "select" | "blade"): void;
  setCopied(node: Node | undefined): void;
  selectComposition(id: string): void;
  /** Selects one layer. With `additive` (Shift, Ctrl or Cmd held) adds it to the selection, or takes it out again. */
  select(nodeId: string | undefined, additive?: boolean): void;
  setTick(tick: number): void;
  setPlaying(playing: boolean, rate?: number): void;
  /** L (direction 1) and J (direction -1): start playing that way, or go faster (up to 4×). */
  shuttle(direction: 1 | -1): void;
  setLoop(loop: boolean): void;
  edit(label: string, ops: PatchOp[]): Promise<boolean>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  externalChange(project: Project): void;
  /** Takes a newer project that the editor itself caused (for example adding a library font), without a notice. */
  adopt(project: Project): void;
  setNotice(notice: Notice | undefined): void;
  setExporting(state: ExportState | undefined): void;
  bumpAssets(): void;
  setLeftTab(tab: LeftTab): void;
  setLayout(patch: Partial<Layout>): void;
  setZoom(pxPerSecond: number): void;
  setSnapping(on: boolean): void;
  setSafeArea(on: boolean): void;
  setEditingText(id: string | undefined): void;
}

function clampTick(project: Project, compositionId: string, tick: number): number {
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") return 0;
  return Math.max(0, Math.min(Math.round(tick), comp.duration - 1));
}

const MAX_HISTORY = 200;

/** While an agent in the chat is replying, its edits are reported in the chat, not as an "updated from outside" note. */
let agentTurn = false;
/** A production of this project is still running (import fixes, Quality Director passes). */
let proRunning = false;
function syncLock() {
  const lock = agentTurn || proRunning ? { label: proRunning ? "Agent working · making the video" : "Agent working" } : undefined;
  const current = useEditor.getState().agentLock;
  if (current?.label !== lock?.label) useEditor.setState({ agentLock: lock });
}
/** Edits from this editor are saved one after another, each on the revision the one before produced. */
let queue: Promise<unknown> = Promise.resolve();
export function setAgentTurn(active: boolean) {
  agentTurn = active;
  syncLock();
}
export function setProRunning(active: boolean) {
  proRunning = active;
  syncLock();
}

export const useEditor = create<EditorState>((set, get) => {
  /** Applies ops at the current revision. On a revision conflict, reloads and reports it instead of overwriting. */
  function run(label: string, ops: PatchOp[], push: "undo" | "redo" | "fresh"): Promise<boolean> {
    // The agent is changing this project: the person's edits would conflict with it, so they wait.
    if (get().agentLock) {
      set({ notice: { kind: "info", text: "The agent is working on this project, so editing is paused until it finishes. Press Stop to end it now." } });
      return Promise.resolve(false);
    }
    const next = queue.then(() => runNow(label, ops, push));
    queue = next.catch(() => undefined);
    return next;
  }

  async function runNow(label: string, ops: PatchOp[], push: "undo" | "redo" | "fresh"): Promise<boolean> {
    const { backend, project } = get();
    if (!backend || !project || ops.length === 0) return false;
    set({ busy: true });
    let result = await backend.apply({ base_revision: project.revision, ops, message: label });
    // Someone else (usually an agent) saved a moment earlier. Edits address layers by id, so
    // the same edit is applied again on top of the newer revision; only if that fails too is
    // the person asked to try again.
    if (!result.ok && result.reason === "conflict") {
      const latest = await backend.reload();
      set({ project: latest });
      result = await backend.apply({ base_revision: latest.revision, ops, message: label });
    }
    if (!result.ok) {
      if (result.reason === "conflict") {
        const latest = await backend.reload();
        set({ project: latest, busy: false, lastIssues: result.issues, notice: { kind: "external", text: `The project changed outside the editor (revision ${latest.revision}). Your edit was not applied; try it again.` } });
      } else {
        set({ busy: false, lastIssues: result.issues, notice: { kind: "error", text: `${label} was rejected: ${result.issues[0]?.message ?? result.reason}` } });
      }
      return false;
    }
    const entry: HistoryEntry = { label, ops: result.inverse.ops };
    set((s) => {
      const exists = (id: string | undefined) => Boolean(id && result.project.compositions.some((c) => c.nodes.some((n) => n.node_id === id)));
      const compStill = result.project.compositions.some((c) => c.composition_id === s.compositionId);
      return {
        project: result.project,
        busy: false,
        lastIssues: [],
        notice: s.notice?.kind === "error" ? undefined : s.notice,
        compositionId: compStill ? s.compositionId : (result.project.compositions[0]?.composition_id ?? ""),
        selectedNodeId: exists(s.selectedNodeId) ? s.selectedNodeId : undefined,
        selectedNodeIds: s.selectedNodeIds.filter(exists),
        editingTextId: exists(s.editingTextId) ? s.editingTextId : undefined,
        // A fresh edit or a redo can be undone; an undo can be redone. A fresh edit clears redo.
        undoStack: push === "undo" ? s.undoStack : [...s.undoStack, entry].slice(-MAX_HISTORY),
        redoStack: push === "fresh" ? [] : push === "undo" ? [...s.redoStack, entry] : s.redoStack,
      };
    });
    return true;
  }

  return {
    backend: undefined,
    project: undefined,
    dir: "",
    compositionId: "",
    selectedNodeId: undefined,
    selectedNodeIds: [],
    selectedKeyframe: undefined,
    setSelectedKeyframe: (selectedKeyframe) => set({ selectedKeyframe }),
    previewZoom: "fit",
    setPreviewZoom: (previewZoom) => set({ previewZoom: previewZoom === "fit" ? "fit" : Math.max(0.05, Math.min(4, previewZoom)) }),
    tick: 0,
    playing: false,
    rate: 1,
    loop: true,
    undoStack: [],
    redoStack: [],
    busy: false,
    notice: undefined,
    agentLock: undefined,
    lastIssues: [],
    exporting: undefined,
    assetsVersion: 0,
    leftTab: "media",
    layout: loadLayout(),
    pxPerSecond: 120,
    snapping: true,
    safeArea: false,
    editingTextId: undefined,
    screen: "home",
    workspace: "editor",
    tool: "select",
    copied: undefined,

    async init(backend, options = {}) {
      set({ backend, screen: "home" });
      if (!options.openExample) return;
      try {
        get().openProject(await backend.open());
      } catch (error) {
        set({ notice: { kind: "error", text: `Could not open the project: ${(error as Error).message}` } });
      }
    },

    openProject(opened, workspace) {
      get().setProject(opened.project, opened.dir);
      const key = "layerstage.studio.layout." + opened.dir;
      const studio = workspace === "studio" || (storage()?.getItem(key) ?? null) !== null;
      const layout = studio ? loadLayout(key, true) : loadLayout();
      if (workspace === "studio") storage()?.setItem(key, JSON.stringify(layout));
      let previous: Pick<EditorState, "compositionId" | "tick"> | undefined;
      if (studio) {
        try {
          const saved = JSON.parse(storage()?.getItem("layerstage.studio.playhead." + opened.dir) ?? "null");
          if (saved && typeof saved.id === "string" && Number.isFinite(saved.tick) && findComposition(opened.project, saved.id)) {
            previous = { compositionId: saved.id, tick: clampTick(opened.project, saved.id, saved.tick) };
          }
        } catch { /* A corrupt preference can be replaced by the next seek. */ }
      }
      set({ screen: "editor", workspace: studio ? "studio" : "editor", layout, playing: false, ...previous });
    },

    goHome() {
      set({ screen: "home", playing: false, selectedNodeId: undefined, selectedNodeIds: [], editingTextId: undefined, notice: undefined });
    },

    setTool: (tool) => set({ tool }),
    setCopied: (copied) => set({ copied }),

    setProject(project, dir) {
      const first = project.compositions[0];
      set({
        project,
        dir: dir ?? get().dir,
        compositionId: first?.composition_id ?? "",
        selectedNodeId: undefined, selectedNodeIds: [],
        editingTextId: undefined,
        tick: 0,
        undoStack: [],
        redoStack: [],
        notice: undefined,
      });
    },

    selectComposition(id) {
      set({ compositionId: id, selectedNodeId: undefined, selectedNodeIds: [], selectedKeyframe: undefined, previewZoom: "fit", editingTextId: undefined, tick: 0, playing: false });
    },

    select(nodeId, additive = false) {
      const current = get();
      if (nodeId && current.workspace === "studio" && current.selectedNodeId !== nodeId && !current.layout.showInspector) get().setLayout({ showInspector: true });
      set((s) => {
        if (!additive || !nodeId) return { selectedNodeId: nodeId, selectedNodeIds: nodeId ? [nodeId] : [], selectedKeyframe: s.selectedKeyframe?.nodeId === nodeId ? s.selectedKeyframe : undefined, editingTextId: s.editingTextId === nodeId ? s.editingTextId : undefined };
        const ids = s.selectedNodeIds.includes(nodeId) ? s.selectedNodeIds.filter((id) => id !== nodeId) : [...s.selectedNodeIds, nodeId];
        return { selectedNodeIds: ids, selectedNodeId: ids.includes(nodeId) ? nodeId : ids.at(-1), editingTextId: undefined };
      });
    },

    setTick(tick) {
      const { project, compositionId } = get();
      if (project) set({ tick: clampTick(project, compositionId, tick) });
    },

    setPlaying: (playing, rate = 1) => set({ playing, rate }),
    shuttle: (direction) => {
      const { playing, rate } = get();
      const same = playing && Math.sign(rate) === direction;
      set({ playing: true, rate: same ? direction * Math.min(4, Math.abs(rate) * 2) : direction });
    },
    setLoop: (loop) => set({ loop }),

    edit: (label, ops) => run(label, ops, "fresh"),

    async undo() {
      const entry = get().undoStack.at(-1);
      if (!entry) return;
      set((s) => ({ undoStack: s.undoStack.slice(0, -1) }));
      const ok = await run(`Undo ${entry.label}`, entry.ops, "undo");
      if (!ok) set((s) => ({ undoStack: [...s.undoStack, entry] }));
    },

    async redo() {
      const entry = get().redoStack.at(-1);
      if (!entry) return;
      set((s) => ({ redoStack: s.redoStack.slice(0, -1) }));
      const ok = await run(entry.label.replace(/^Undo /, ""), entry.ops, "redo");
      if (!ok) set((s) => ({ redoStack: [...s.redoStack, entry] }));
    },

    adopt(project) {
      const current = get().project;
      if (current && project.revision <= current.revision) return;
      set({ project });
    },

    externalChange(project) {
      const current = get().project;
      if (current && project.revision <= current.revision) return;
      const stillHasComp = project.compositions.some((c) => c.composition_id === get().compositionId);
      // When someone else (an agent) creates a composition, open it so the result is visible at once.
      const known = new Set(current?.compositions.map((c) => c.composition_id) ?? []);
      const created = current ? project.compositions.find((c) => !known.has(c.composition_id)) : undefined;
      set((s) => ({
        project,
        ...(created ? { selectedNodeId: undefined, selectedNodeIds: [], tick: 0, playing: false } : {}),
        compositionId: created ? created.composition_id : stillHasComp ? s.compositionId : (project.compositions[0]?.composition_id ?? ""),
        ...(agentTurn ? {} : { notice: { kind: "external" as const, text: `Updated from outside the editor (revision ${project.revision}), for example by an agent through MCP.` } }),
      }));
    },

    setNotice: (notice) => set({ notice }),
    setExporting: (exporting) => set({ exporting }),
    bumpAssets: () => set((s) => ({ assetsVersion: s.assetsVersion + 1 })),
    setLeftTab: (leftTab) => set((s) => ({ leftTab, layout: { ...s.layout, showLeft: true } })),
    setLayout(patch) {
      const { dir, workspace, layout: current } = get();
      const layout = { ...current, ...patch };
      set({ layout });
      try {
        storage()?.setItem(workspace === "studio" ? "layerstage.studio.layout." + dir : LAYOUT_KEY, JSON.stringify(layout));
      } catch {
        // Storage may be unavailable; layout then lasts for the session only.
      }
    },
    setZoom: (pxPerSecond) => set({ pxPerSecond: Math.max(20, Math.min(800, pxPerSecond)) }),
    setSnapping: (snapping) => set({ snapping }),
    setSafeArea: (safeArea) => set({ safeArea }),
    setEditingText: (editingTextId) => set({ editingTextId, ...(editingTextId ? { selectedNodeId: editingTextId, selectedNodeIds: [editingTextId], playing: false } : {}) }),
  };
});

export function useComposition(): Composition | undefined {
  return useEditor((s) => (s.project ? findComposition(s.project, s.compositionId) : undefined));
}
