import { create } from "zustand";
import { findComposition, type Composition, type PatchOp, type Project, type ValidationIssue } from "@layerstage/core";
import type { Backend } from "./backend.ts";
import type { ExportFormat } from "../../shared/api.ts";

interface HistoryEntry {
  label: string;
  ops: PatchOp[];
}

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

interface EditorState {
  backend: Backend | undefined;
  project: Project | undefined;
  dir: string;
  compositionId: string;
  selectedNodeId: string | undefined;
  tick: number;
  playing: boolean;
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  busy: boolean;
  notice: Notice | undefined;
  lastIssues: ValidationIssue[];
  exporting: ExportState | undefined;
  assetsVersion: number;

  init(backend: Backend): Promise<void>;
  setProject(project: Project, dir?: string): void;
  selectComposition(id: string): void;
  select(nodeId: string | undefined): void;
  setTick(tick: number): void;
  setPlaying(playing: boolean): void;
  edit(label: string, ops: PatchOp[]): Promise<boolean>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  externalChange(project: Project): void;
  setNotice(notice: Notice | undefined): void;
  setExporting(state: ExportState | undefined): void;
  bumpAssets(): void;
}

function clampTick(project: Project, compositionId: string, tick: number): number {
  const comp = findComposition(project, compositionId);
  if (!comp || comp.kind !== "video") return 0;
  return Math.max(0, Math.min(tick, comp.duration - 1));
}

const MAX_HISTORY = 200;

export const useEditor = create<EditorState>((set, get) => {
  /** Applies ops at the current revision. On a revision conflict, reloads and reports it instead of overwriting. */
  async function run(label: string, ops: PatchOp[], push: "undo" | "redo" | "fresh"): Promise<boolean> {
    const { backend, project } = get();
    if (!backend || !project || ops.length === 0) return false;
    set({ busy: true });
    const result = await backend.apply({ base_revision: project.revision, ops, message: label });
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
      const selectionGone = s.selectedNodeId && !result.project.compositions.some((c) => c.nodes.some((n) => n.node_id === s.selectedNodeId));
      return {
        project: result.project,
        busy: false,
        lastIssues: [],
        notice: s.notice?.kind === "error" ? undefined : s.notice,
        selectedNodeId: selectionGone ? undefined : s.selectedNodeId,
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
    tick: 0,
    playing: false,
    undoStack: [],
    redoStack: [],
    busy: false,
    notice: undefined,
    lastIssues: [],
    exporting: undefined,
    assetsVersion: 0,

    async init(backend) {
      set({ backend });
      try {
        const opened = await backend.open();
        get().setProject(opened.project, opened.dir);
      } catch (error) {
        set({ notice: { kind: "error", text: `Could not open the project: ${(error as Error).message}` } });
      }
    },

    setProject(project, dir) {
      const first = project.compositions[0];
      set({
        project,
        dir: dir ?? get().dir,
        compositionId: first?.composition_id ?? "",
        selectedNodeId: undefined,
        tick: 0,
        undoStack: [],
        redoStack: [],
        notice: undefined,
      });
    },

    selectComposition(id) {
      set({ compositionId: id, selectedNodeId: undefined, tick: 0, playing: false });
    },

    select(nodeId) {
      set({ selectedNodeId: nodeId });
    },

    setTick(tick) {
      const { project, compositionId } = get();
      if (project) set({ tick: clampTick(project, compositionId, tick) });
    },

    setPlaying(playing) {
      set({ playing });
    },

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

    externalChange(project) {
      const current = get().project;
      if (current && project.revision <= current.revision) return;
      const stillHasComp = project.compositions.some((c) => c.composition_id === get().compositionId);
      set((s) => ({
        project,
        compositionId: stillHasComp ? s.compositionId : (project.compositions[0]?.composition_id ?? ""),
        notice: { kind: "external", text: `Updated from outside the editor (revision ${project.revision}), for example by an agent through MCP.` },
      }));
    },

    setNotice: (notice) => set({ notice }),
    setExporting: (exporting) => set({ exporting }),
    bumpAssets: () => set((s) => ({ assetsVersion: s.assetsVersion + 1 })),
  };
});

export function useComposition(): Composition | undefined {
  return useEditor((s) => (s.project ? findComposition(s.project, s.compositionId) : undefined));
}
