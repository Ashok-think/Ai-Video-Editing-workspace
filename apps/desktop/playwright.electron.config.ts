import { defineConfig } from "@playwright/test";

// Drives the built Electron app (out/). Build first with `pnpm build`.
export default defineConfig({
  testDir: "e2e-electron",
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
});
