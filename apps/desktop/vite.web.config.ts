// Browser build of the same editor UI, backed by an in-memory project instead
// of the desktop bridge. Used for fast UI development and the Playwright tests.
// It serves the committed example project as static files.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: resolve(import.meta.dirname, "src/renderer"),
  // LAYERSTAGE_WEB_PROJECT serves another project folder, for previewing an agent's work in a browser.
  publicDir: process.env.LAYERSTAGE_WEB_PROJECT ? resolve(process.env.LAYERSTAGE_WEB_PROJECT) : resolve(import.meta.dirname, "../../examples/launch-kit"),
  base: "./",
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, "out/web"),
    emptyOutDir: true,
  },
  server: { port: 5174, strictPort: true },
  preview: { port: 4174, strictPort: true },
});
