import { create } from "zustand";
import type { UpdateState } from "../../shared/api.ts";
import type { Backend } from "./backend.ts";

interface UpdateStore {
  state?: UpdateState;
  set(state: UpdateState): void;
}

export const useUpdates = create<UpdateStore>((set) => ({
  state: undefined,
  set: (state) => set({ state }),
}));

/** Keeps the update state in sync with the main process. Returns an unsubscribe function. */
export function watchUpdates(backend: Backend): () => void {
  const off = backend.onUpdateChange((state) => useUpdates.getState().set(state));
  void backend.updateState().then((state) => useUpdates.getState().set(state), () => undefined);
  return off;
}

/** One plain sentence for the About page. */
export function updateText(state: UpdateState): string {
  switch (state.status) {
    case "off":
      return state.message ?? "Updates are off.";
    case "idle":
      return state.auto ? "LayerStage looks for updates by itself." : "Automatic checks are off.";
    case "checking":
      return "Looking for updates…";
    case "latest":
      return `You have the newest version (${state.current}).`;
    case "available":
      return `Version ${state.version} is out. Download it and install it over this one; your projects stay.`;
    case "downloading":
      return `Downloading version ${state.version}… ${state.percent ?? 0}%`;
    case "ready":
      return `Version ${state.version} is ready. Restart LayerStage to finish updating.`;
    case "error":
      return state.message ?? "Update failed.";
  }
}
