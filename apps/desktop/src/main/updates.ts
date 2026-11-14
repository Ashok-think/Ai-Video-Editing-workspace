/**
 * Update state, kept free of Electron so it can be unit-tested. The service in
 * update-service.ts feeds electron-updater events through `nextUpdateState`.
 */
import type { UpdateState } from "../shared/api.ts";

export type UpdateEvent =
  | { type: "checking" }
  | { type: "none" }
  | { type: "available"; version: string }
  | { type: "progress"; percent: number }
  | { type: "downloaded"; version: string }
  | { type: "error"; error: unknown };

export function nextUpdateState(state: UpdateState, event: UpdateEvent, now = Date.now()): UpdateState {
  // A downloaded update stays ready until the app restarts, whatever later checks say.
  if (state.status === "ready" && event.type !== "downloaded") return state;
  const base = { current: state.current, manual: state.manual, auto: state.auto };
  switch (event.type) {
    case "checking":
      return { ...base, status: "checking", checked_at: state.checked_at };
    case "none":
      return { ...base, status: "latest", checked_at: now };
    case "available":
      // Builds that cannot install by themselves only point to the download page.
      return { ...base, status: state.manual ? "available" : "downloading", version: event.version, percent: state.manual ? undefined : 0, checked_at: now };
    case "progress":
      return { ...state, status: "downloading", percent: Math.max(0, Math.min(100, Math.round(event.percent))) };
    case "downloaded":
      return { ...base, status: "ready", version: event.version, checked_at: state.checked_at ?? now };
    case "error":
      return { ...base, status: "error", version: state.version, message: friendlyUpdateError(event.error), checked_at: now };
  }
}

/** Turns updater errors (often long HTTP dumps) into one short sentence. */
export function friendlyUpdateError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/\b404\b|latest(-mac|-linux)?\.yml|No published versions|Cannot find channel/i.test(text)) return "No update has been published yet.";
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|net::ERR_|getaddrinfo|socket hang up/i.test(text)) return "Could not reach GitHub. Check your internet connection.";
  if (/sha512 checksum mismatch|signature/i.test(text)) return "The downloaded update failed its safety check, so it was not installed.";
  if (/\b(403|429)\b|rate limit/i.test(text)) return "GitHub is limiting requests right now. Try again later.";
  const first = text.split(/\r?\n/)[0]!.trim();
  return first.length > 160 ? `${first.slice(0, 157)}...` : first || "Update failed.";
}

/** Whether the running build can download and install updates by itself. */
export function canSelfUpdate(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): boolean {
  // macOS only installs updates for apps signed with a Developer ID. Preview builds are
  // unsigned, so they show a download link. Return true here once builds are signed.
  if (platform === "darwin") return false;
  // On Linux only the AppImage can replace itself; .deb installs update through the download page.
  if (platform === "linux") return Boolean(env.APPIMAGE);
  return platform === "win32";
}

export const FIRST_CHECK_DELAY_MS = 15_000;
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
