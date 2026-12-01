import { defineConfig } from "vitest/config";

// These integration tests encode/decode real media. Concurrent files each start
// FFmpeg worker pools, starving timing and frame-preservation checks on Windows.
export default defineConfig({
  test: { fileParallelism: false },
});
