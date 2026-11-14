/**
 * The editor talks to a Backend. In the desktop app it is the main-process
 * bridge (real files, local FFmpeg export, agents over ACP, MCP changes picked
 * up from disk). In the browser build it is an in-memory copy of the example
 * project with an offline demo assistant, used for UI development and
 * end-to-end tests. Both apply edits with the same @layerstage/core patch engine.
 */
import { TICKS_PER_SECOND, applyPatch, parseProject, type Asset, type Patch, type PatchOp, type PatchResult, type Project } from "@layerstage/core";
import type { AgentId, AgentInfo, TurnRequest } from "@layerstage/agents/types";
import { assetUrl, type AgentEventEnvelope, type ExportOutcome, type ExportProgress, type ExportRequest, type ImportOutcome } from "../../shared/api.ts";
import { runDemoTurn } from "./demo-agent.ts";

export interface Backend {
  kind: "desktop" | "web";
  open(): Promise<{ project: Project; dir: string }>;
  openOther?(): Promise<{ project: Project; dir: string } | null>;
  apply(patch: Patch): Promise<PatchResult>;
  reload(): Promise<Project>;
  assetUrl(project: Project, assetId: string): string | undefined;
  exportComposition(request: ExportRequest, renderPng?: () => Promise<Blob>): Promise<ExportOutcome>;
  revealInFolder?(file: string): Promise<void>;
  importAssets(files?: File[]): Promise<ImportOutcome>;
  listAgents(): Promise<AgentInfo[]>;
  agentPrompt(request: TurnRequest | (Omit<TurnRequest, "agent"> & { agent: "demo" })): Promise<{ ok: true } | { ok: false; error: string }>;
  agentCancel(agent: AgentId | "demo"): Promise<void>;
  agentReset(agent: AgentId | "demo"): Promise<void>;
  onExternalChange(listener: (project: Project) => void): () => void;
  onExportProgress(listener: (progress: ExportProgress) => void): () => void;
  onAgentEvent(listener: (event: AgentEventEnvelope) => void): () => void;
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
    importAssets: () => bridge.importAssets(),
    listAgents: () => bridge.listAgents(),
    agentPrompt: (request) => (request.agent === "demo" ? Promise.resolve({ ok: false as const, error: "The demo assistant runs only in the browser preview" }) : bridge.agentPrompt(request as TurnRequest)),
    agentCancel: (agent) => (agent === "demo" ? Promise.resolve() : bridge.agentCancel(agent)),
    agentReset: (agent) => (agent === "demo" ? Promise.resolve() : bridge.agentReset(agent)),
    onExternalChange: (listener) => bridge.onExternalChange(listener),
    onExportProgress: (listener) => bridge.onExportProgress(listener),
    onAgentEvent: (listener) => bridge.onAgentEvent(listener),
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

async function imageSize(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

const WEB_IMAGE = ["png", "jpg", "jpeg", "webp"];
const WEB_FONT = ["ttf", "otf"];
const WEB_VIDEO = ["mp4", "webm", "mov", "m4v"];
const WEB_AUDIO = ["mp3", "wav", "m4a", "aac", "ogg", "opus", "flac"];
/** File types the browser preview can import (it reads media metadata with a media element instead of FFmpeg). */
export const WEB_IMPORT_ACCEPT = [...WEB_IMAGE, ...WEB_FONT, ...WEB_VIDEO, ...WEB_AUDIO].map((e) => `.${e}`).join(",");

/** Duration (and size, for video) of a media file, read by the browser's own decoder. */
function mediaInfo(url: string, kind: "video" | "audio"): Promise<{ duration: number; width?: number; height?: number; has_audio?: boolean }> {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind);
    el.preload = "metadata";
    el.muted = true;
    const timer = setTimeout(() => reject(new Error("timed out reading the file")), 15000);
    el.onloadedmetadata = () => {
      clearTimeout(timer);
      if (!Number.isFinite(el.duration) || el.duration <= 0) return reject(new Error("unknown length"));
      const duration = Math.max(1, Math.floor(el.duration * TICKS_PER_SECOND));
      if (el instanceof HTMLVideoElement) {
        if (!el.videoWidth) return reject(new Error("no video stream"));
        // Only Firefox exposes whether a file has sound before playing it. Unknown (undefined)
        // is valid: the editor then tries to decode the sound, and the exporter probes the file.
        const tracks = (el as HTMLVideoElement & { mozHasAudio?: boolean }).mozHasAudio;
        resolve({ duration, width: el.videoWidth, height: el.videoHeight, ...(tracks !== undefined ? { has_audio: tracks } : {}) });
      } else resolve({ duration });
    };
    el.onerror = () => {
      clearTimeout(timer);
      reject(new Error("this browser cannot play the file"));
    };
    el.src = url;
  });
}

async function sha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function webBackend(): Backend {
  let project: Project | undefined;
  const listeners = new Set<(p: Project) => void>();
  const agentListeners = new Set<(e: AgentEventEnvelope) => void>();
  /** Files imported in this browser session, served from blob URLs. */
  const blobs = new Map<string, string>();

  const notify = (p: Project) => listeners.forEach((l) => l(p));

  const hooks: WebTestHooks = {
    externalPatch(patch) {
      if (!project) throw new Error("No project loaded");
      const result = applyPatch(project, patch);
      if (result.ok) {
        project = result.project;
        notify(result.project);
      }
      return result;
    },
    current: () => project,
  };
  window.__layerstageWeb = hooks;

  const applyOps = async (ops: PatchOp[], message: string): Promise<PatchResult> => {
    if (!project) throw new Error("No project loaded");
    const result = applyPatch(project, { base_revision: project.revision, ops, message, actor: "demo-assistant" });
    if (result.ok) {
      project = result.project;
      notify(result.project);
    }
    return result;
  };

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
      if (!asset) return undefined;
      return blobs.get(asset.sha256) ?? `./${asset.path}?v=${asset.sha256.slice(0, 12)}`;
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
    async importAssets(files = []) {
      const imported: string[] = [];
      const errors: string[] = [];
      for (const file of files) {
        if (!project) break;
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
        const base = file.name.replace(/\.[^.]+$/, "");
        let id = base.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 40) || "asset";
        for (let i = 2; project.assets[id]; i++) id = `${id.replace(/-\d+$/, "")}-${i}`;
        try {
          const kind = WEB_IMAGE.includes(ext) ? "image" : WEB_FONT.includes(ext) ? "font" : WEB_VIDEO.includes(ext) ? "video" : WEB_AUDIO.includes(ext) ? "audio" : undefined;
          if (!kind) {
            errors.push(`${file.name}: unsupported file type`);
            continue;
          }
          const buffer = await file.arrayBuffer();
          const hash = await sha256(buffer);
          const url = blobs.get(hash) ?? URL.createObjectURL(file);
          blobs.set(hash, url);
          const common = { path: `assets/${id}-${hash.slice(0, 12)}.${ext}`, sha256: hash, bytes: buffer.byteLength };
          const asset: Asset =
            kind === "image"
              ? { kind, ...common, mime: file.type || "image/png", ...(await imageSize(file)) }
              : kind === "font"
                ? { kind, ...common, mime: ext === "otf" ? "font/otf" : "font/ttf", family: base.replace(/[-_]+/g, " ") }
                : { kind, ...common, mime: file.type || (kind === "video" ? "video/mp4" : "audio/mpeg"), ...(await mediaInfo(url, kind)) };
          const r = await applyOps([{ op: "add_asset", asset_id: id, asset }], `Import ${file.name}`);
          if (r.ok) imported.push(id);
          else errors.push(`${file.name}: ${r.issues[0]?.message ?? r.reason}`);
        } catch (error) {
          errors.push(`${file.name}: ${(error as Error).message}`);
        }
      }
      return { imported, errors, ...(project ? { project } : {}) };
    },
    async listAgents() {
      return [
        { id: "demo", name: "Demo assistant", available: true, detail: "Offline rules, not AI. Real agents run in the desktop app." },
        { id: "claude", name: "Claude Code", available: false, detail: "Runs in the desktop app with your own Claude account", install_url: "https://claude.com/download" },
        { id: "codex", name: "Codex", available: false, detail: "Runs in the desktop app with your own ChatGPT account", install_url: "https://developers.openai.com/codex/cli" },
        { id: "gemini", name: "Gemini CLI", available: false, detail: "Runs in the desktop app", install_url: "https://github.com/google-gemini/gemini-cli" },
        { id: "copilot", name: "GitHub Copilot CLI", available: false, detail: "Runs in the desktop app", install_url: "https://github.com/features/copilot/cli" },
      ];
    },
    async agentPrompt(request) {
      if (request.agent !== "demo") return { ok: false, error: "Real agents run in the desktop app. Use the demo assistant here." };
      void runDemoTurn(request.prompt, {
        project: () => project!,
        apply: applyOps,
        emit: (e) => agentListeners.forEach((l) => l(e)),
      });
      return { ok: true };
    },
    agentCancel: async () => undefined,
    agentReset: async () => undefined,
    onExternalChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onExportProgress: () => () => undefined,
    onAgentEvent(listener) {
      agentListeners.add(listener);
      return () => agentListeners.delete(listener);
    },
  };
}
