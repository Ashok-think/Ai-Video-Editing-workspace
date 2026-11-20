import { create } from "zustand";
import type { ModelSelection } from "@layerstage/agents/types";

const KEY = "layerstage.codex-models.v1";
type ModelPreferences = { connection: ModelSelection; projects: Record<string, ModelSelection> };

function readPreferences(): ModelPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<ModelPreferences> | null;
    return { connection: saved?.connection ?? {}, projects: saved?.projects ?? {} };
  } catch {
    return { connection: {}, projects: {} };
  }
}

export const useModelPreferences = create<ModelPreferences>(readPreferences);

export function modelPreference(dir?: string): ModelSelection {
  const { connection, projects } = useModelPreferences.getState();
  return (dir && projects[dir]) || connection;
}

export function saveModelPreference(selection: ModelSelection, dir?: string) {
  useModelPreferences.setState((state) => dir ? { projects: { ...state.projects, [dir]: selection } } : { connection: selection });
  try {
    localStorage.setItem(KEY, JSON.stringify(useModelPreferences.getState()));
  } catch {
    // The current selection still works if the browser profile cannot save it.
  }
}

export function rememberProjectModelPreference(dir: string) {
  const { connection, projects } = useModelPreferences.getState();
  if (!Object.hasOwn(projects, dir)) saveModelPreference(connection, dir);
}
