import type { WorkspaceBridge } from "../../shared/api.ts";

declare global {
  interface Window {
    /** Present only inside the desktop app (exposed by the preload script). */
    layerstage?: WorkspaceBridge;
  }
}

export {};
