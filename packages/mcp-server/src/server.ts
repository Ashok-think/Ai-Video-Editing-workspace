/**
 * Entry point: layerstage-mcp --project <folder>
 *
 * Serves the tools over stdio. serveStdio negotiates the protocol era per
 * connection, so both 2026-07-28 clients and 2025-era clients (initialize
 * handshake) work against the same tools.
 */
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { ProjectStore } from "@layerstage/engine";
import { createServer } from "./tools.ts";

const log = (message: string) => process.stderr.write(`[layerstage-mcp] ${message}\n`);

async function main() {
  const { values } = parseArgs({ options: { project: { type: "string", short: "p" } }, allowPositionals: false });
  const dir = values.project ?? process.env.LAYERSTAGE_PROJECT;
  if (!dir) {
    log("Missing project folder. Start with --project <folder> or set LAYERSTAGE_PROJECT.");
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
