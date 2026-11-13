import type { Project } from "@layerstage/core";
import { useEditor } from "../store.ts";

/** URL the page can load a project asset from (asset protocol on desktop, static file or blob in the browser). */
export function useAssetUrl(project: Project, assetId: string): string | undefined {
  const backend = useEditor((s) => s.backend);
  return backend?.assetUrl(project, assetId);
}
