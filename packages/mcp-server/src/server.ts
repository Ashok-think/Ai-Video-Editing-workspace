/**
 * Entry point.
 *
 *   layerstage-mcp --project <folder>   serves one project folder
 *   layerstage-mcp --follow <file>      serves the project open in the LayerStage app
 *
 * With --follow, <file> is a small JSON file ({"dir": "<project folder>"})
 * that the desktop app rewrites whenever a project is opened. Each tool call
 * reads it, so an agent connected once (Claude Desktop, Claude Code, Codex)
 * always works on the project in front of the person.
 *
 * Serves the tools over stdio. serveStdio negotiates the protocol era per
 * connection, so both 2026-07-28 clients and 2025-era clients (initialize
 * handshake) work against the same tools.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { ProjectStore } from "@layerstage/engine";
import { createServer } from "./tools.ts";

const log = (message: string) => process.stderr.write(`[layerstage-mcp] ${message}\n`);

/** Returns the store for the project the app has open, reopening when it changes. */
function followOpenProject(pointerFile: string): () => Promise<ProjectStore> {
  let cached: ProjectStore | undefined;
  return async () => {
    let dir: string | undefined;
    try {
      const parsed = JSON.parse(await readFile(pointerFile, "utf8")) as { dir?: unknown };
      dir = typeof parsed.dir === "string" ? parsed.dir : undefined;
    } catch {
      dir = undefined;
    }
    if (!dir) throw new Error("No project is open in LayerStage. Open or create a project in the LayerStage app, then try again.");
    if (!cached || path.resolve(cached.dir) !== path.resolve(dir)) {
      cached = await ProjectStore.open(dir);
      log(`Now serving "${cached.project.name}" (${cached.dir})`);
    }
    return cached;
  };
}

async function main() {
  const { values } = parseArgs({ options: { project: { type: "string", short: "p" }, follow: { type: "string" } }, allowPositionals: false });
  const follow = values.follow ?? process.env.LAYERSTAGE_FOLLOW;
  if (follow) {
    log(`Following the project open in LayerStage (${follow})`);
    serveStdio(() => createServer(followOpenProject(follow)), { onerror: (error) => log(`error: ${error.message}`) });
    return;
  }
  const dir = values.project ?? process.env.LAYERSTAGE_PROJECT;
  if (!dir) {
    log("Missing project folder. Start with --project <folder>, --follow <file>, or set LAYERSTAGE_PROJECT.");
    process.exit(2);
  }
  const store = await ProjectStore.open(dir);
  log(`Serving project "${store.project.name}" (${store.dir}) at revision ${store.project.revision}`);
  // The factory may be called once per connection era; every instance shares the same store.
  serveStdio(() => createServer(store), { onerror: (error) => log(`error: ${error.message}`) });
}

main().catch((error) => {
  log(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
