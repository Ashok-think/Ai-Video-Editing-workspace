import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run the editor UI from the browser build (vite.web.config.ts),
// which uses the same React components and the same @layerstage/core patch engine as
// the desktop app, with an in-memory backend instead of the Electron bridge.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4174",
    viewport: { width: 1480, height: 920 },
    trace: "retain-on-failure",
  },
  // PLAYWRIGHT_CHANNEL=msedge (or chrome) runs on an installed browser when Playwright's own Chromium is not downloaded.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1480, height: 920 }, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) } }],
  webServer: {
    command: "vite preview --config vite.web.config.ts",
    url: "http://localhost:4174",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
