import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";

// Workspace packages (@layerstage/*) are TypeScript sources listed as devDependencies,
// so they are bundled. Runtime dependencies (the native canvas binding) stay external.
export default defineConfig({
  main: {
    build: { externalizeDeps: true },
  },
  preload: {
    build: {
      externalizeDeps: true,
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    root: resolve(import.meta.dirname, "src/renderer"),
    build: { rollupOptions: { input: resolve(import.meta.dirname, "src/renderer/index.html") } },
    plugins: [react()],
  },
});
