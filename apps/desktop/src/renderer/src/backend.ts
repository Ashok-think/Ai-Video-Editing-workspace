/**
 * The editor talks to a Backend. In the desktop app it is the main-process
 * bridge (real files, local FFmpeg export, MCP changes picked up from disk).
 * In the browser build it is an in-memory copy of the example project, used
 * for UI development and end-to-end tests. Both apply edits with the same
 * @layerstage/core patch engine.
 */
import { applyPatch, parseProject, type Patch, type PatchResult, type Project } from "@layerstage/core";
import { assetUrl, type ExportOutcome, type ExportProgress, type ExportRequest } from "../../shared/api.ts";

export interface Backend {
  kind: "desktop" | "web";
  open(): Promise<{ project: Project; dir: string }>;
  openOther?(): Promise<{ project: Project; dir: string } | null>;
  apply(patch: Patch): Promise<PatchResult>;
  reload(): Promise<Project>;
  assetUrl(project: Project, assetId: string): string | undefined;
  exportComposition(request: ExportRequest, renderPng?: () => Promise<Blob>): Promise<ExportOutcome>;
  revealInFolder?(file: string): Promise<void>;
  onExternalChange(listener: (project: Project) => void): () => void;
  onExportProgress(listener: (progress: ExportProgress) => void): () => void;
}

export function desktopBackend(): Backend | undefined {
  const bridge = window.layerstage;
  if (!bridge) return undefined;
  return {
    kind: "desktop",
    open: () => bridge.openExample(),
    openOther: () => bridge.openProjectDialog(),
    apply: (patch) => bridge.applyPatch(patch),
    reload: () => bridge.reload(),
    assetUrl: (project, assetId) => {
      const asset = project.assets[assetId];
      return asset ? assetUrl(asset.path, asset.sha256) : undefined;
    },
    exportComposition: (request) => bridge.exportComposition(request),
    revealInFolder: (file) => bridge.revealInFolder(file),
    onExternalChange: (listener) => bridge.onExternalChange(listener),
    onExportProgress: (listener) => bridge.onExportProgress(listener),
  };
}

/** Test hook for the browser build: lets end-to-end tests act like an external agent. */
export interface WebTestHooks {
  externalPatch(patch: Patch): PatchResult;
  current(): Project | undefined;
}

declare global {
  interface Window {
    __layerstageWeb?: WebTestHooks;
  }
}

export function webBackend(): Backend {
  let project: Project | undefined;
  const listeners = new Set<(p: Project) => void>();

  const hooks: WebTestHooks = {
    externalPatch(patch) {
      if (!project) throw new Error("No project loaded");
      const result = applyPatch(project, patch);
      if (result.ok) {
        project = result.project;
        listeners.forEach((l) => l(result.project));
      }
      return result;
    },
    current: () => project,
  };
  window.__layerstageWeb = hooks;

  return {
    kind: "web",
    async open() {
      const response = await fetch("./project.json");
      project = parseProject(await response.json());
      return { project, dir: "examples/launch-kit (in memory)" };
    },
    async apply(patch) {
      if (!project) throw new Error("No project loaded");
      const result = applyPatch(project, patch);
      if (result.ok) project = result.project;
      return result;
    },
    async reload() {
      if (!project) throw new Error("No project loaded");
      return project;
    },
    assetUrl: (p, assetId) => {
      const asset = p.assets[assetId];
      return asset ? `./${asset.path}?v=${asset.sha256.slice(0, 12)}` : undefined;
    },
    async exportComposition(request, renderPng) {
      if (request.format !== "png" || !renderPng) return { ok: false, error: "Video export runs in the desktop app, which encodes locally with FFmpeg." };
      const blob = await renderPng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${request.composition_id}-r${project?.revision ?? 0}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { ok: true, output: a.download, frames: 1, seconds: 0 };
    },
    onExternalChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onExportProgress: () => () => undefined,
  };
}
