// Serves the browser build of the LayerStage editor (apps/desktop/out/web) on
// http://127.0.0.1:4180 for a quick look without installing the desktop app.
// Build first: pnpm --filter @layerstage/desktop exec vite build --config vite.web.config.ts
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../apps/desktop/out/web");
const port = Number(process.env.PORT ?? 4180);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".txt": "text/plain",
};

createServer(async (req, res) => {
  let rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (rel === "/") rel = "/index.html";
  const file = path.join(root, path.normalize(rel));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(port, process.env.HOST ?? "127.0.0.1", () => {
  process.stdout.write(`LayerStage preview at http://127.0.0.1:${port}\n`);
});
