// LayerStage website: static pages (no server), React only for the interactive islands,
// Tailwind for styling. Output goes to dist/ (see DEPLOYMENT.md).
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "static",
  // Set the public address once the site has one, for canonical links and the sitemap-free og:url.
  ...(process.env.SITE_URL ? { site: process.env.SITE_URL } : {}),
  trailingSlash: "ignore",
  build: { format: "directory", inlineStylesheets: "always" },
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
  server: { port: 5180 },
  preview: { port: 4180 },
  devToolbar: { enabled: false },
});
