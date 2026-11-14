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
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

createServer(async (req, res) => {
  let rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (rel === "/") rel = "/index.html";
  const file = path.join(root, path.normalize(rel));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    const headers = { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store", "accept-ranges": "bytes" };
    // Video and audio elements seek with byte ranges.
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
      if (start >= data.length || start > end) return res.writeHead(416, { "content-range": `bytes */${data.length}` }).end();
      res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${data.length}`, "content-length": end - start + 1 });
      return res.end(data.subarray(start, end + 1));
    }
    res.writeHead(200, headers);
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(port, process.env.HOST ?? "127.0.0.1", () => {
  process.stdout.write(`LayerStage preview at http://127.0.0.1:${port}\n`);
});
