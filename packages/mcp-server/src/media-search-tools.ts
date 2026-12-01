/**
 * MCP tools for open-licence photos (posters, thumbnails, B-roll), from Openverse, Wikimedia Commons and NASA.
 *
 *   media_search  search; returns ids, licences, credits, sizes and preview links (nothing is downloaded)
 *   media_fetch   download one result into the project as an image asset, with its licence and provenance
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { OPEN_MEDIA_SOURCES, fetchOpenMedia, searchOpenMedia, type OpenMediaSource, type ProjectStore } from "@layerstage/engine";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

export const MEDIA_SEARCH_INSTRUCTIONS = `
Real photos instead of generated-looking art: media_search finds openly licensed photos (Openverse, Wikimedia Commons, NASA) that allow commercial use and changes; it returns ids, licences, ready-made credit lines and preview links. Search with concrete nouns from the brief ("rainy city street at night", not "mood"), look at the previews, pick the one whose subject serves the message, then media_fetch it (only ids from media_search) and show its credit line wherever the licence requires it. Openverse does not verify licences: say so if the person will publish commercially. Never present a found photo as AI-generated or as the person's own.`;

export interface MediaSearchToolContext {
  current: () => Promise<ProjectStore>;
}

const SOURCES = OPEN_MEDIA_SOURCES as [OpenMediaSource, ...OpenMediaSource[]];

export function registerMediaSearchTools(server: McpServer, ctx: MediaSearchToolContext): void {
  server.registerTool(
    "media_search",
    {
      description: "Search openly licensed photos (Openverse, Wikimedia Commons, NASA Image Library) that allow commercial use and changes. Returns ids for media_fetch, licence, credit line, size, orientation, preview (thumb_url) and the page to confirm the licence. Logos, insignia and clipart are skipped. Nothing is downloaded.",
      inputSchema: {
        query: z.string().min(2).max(120),
        sources: z.array(z.enum(SOURCES)).max(3).optional(),
        orientation: z.enum(["portrait", "landscape", "square"]).optional(),
        min_size: z.number().int().min(400).max(8000).optional().describe("Smallest long side in px (default 1000; use 1600+ for full-bleed posters)"),
        allow_share_alike: z.boolean().optional().describe("Also CC BY-SA (ShareAlike may bind the finished work); default false"),
        limit: z.number().int().min(1).max(30).optional().describe("Per source, default 12"),
      },
    },
    async (input) =>
      guard(async () => {
        const { results, errors } = await searchOpenMedia(input.query, { ...(input.sources ? { sources: input.sources } : {}), ...(input.orientation ? { orientation: input.orientation } : {}), ...(input.min_size ? { minSize: input.min_size } : {}), ...(input.allow_share_alike !== undefined ? { allowShareAlike: input.allow_share_alike } : {}), ...(input.limit ? { limit: input.limit } : {}) });
        return json({ ok: true, count: results.length, results, ...(errors.length ? { unavailable: errors } : {}) });
      }),
  );

  server.registerTool(
    "media_fetch",
    {
      description: "Download one media_search result into the project as an image asset (long side at most 2560 px), with its licence on the asset and full provenance (creator, licence, landing page, sha256) in creative/media-provenance.json. Returns the asset id and the credit line to show.",
      inputSchema: {
        id: z.string().min(5).max(300).describe('An id from media_search, e.g. "nasa:PIA24542"'),
        name: z.string().max(40).optional(),
        allow_share_alike: z.boolean().optional(),
      },
    },
    async (input) =>
      guard(async () => {
        const store = await ctx.current();
        const r = await fetchOpenMedia(store, input.id, { ...(input.name ? { name: input.name } : {}), actor: "agent", allowShareAlike: input.allow_share_alike ?? false });
        return json({ ok: true, ...r });
      }),
  );
}
