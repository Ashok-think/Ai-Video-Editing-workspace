/**
 * MCP tools for Poster Studio: designed posters as native, editable layers.
 *
 *   poster_layouts  layouts, formats and themes, with what each is good for
 *   poster_build    a short spec -> a new poster composition (text, photo, shapes on brand tokens), PNG export, review
 *   poster_review   measure an existing poster: contrast against the real pixels, sizes, margins, overlaps
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { LAYOUT_TYPE_PAIR, POSTER_FORMATS, POSTER_LAYOUTS, POSTER_THEMES, POSTER_TYPE_PAIRS, type PosterFormat, type PosterImage, type PosterLayoutId, type PosterTheme, type PosterTypePair } from "@layerstage/edits";
import { ReviewStore, buildPoster, posterReview, savedPosterSpec, type ProjectStore } from "@layerstage/engine";
import { nowIso } from "@layerstage/core";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

export const POSTER_INSTRUCTIONS = `
Posters: call poster_layouts, then poster_build with the words (headline, kicker, subhead, cta, optional stat) and, when a photo serves the message, an image asset already in the project (media_import it with its licence) with the focus box that must stay visible. LayerStage fits the text with the real fonts, lays out native layers on brand tokens (the person can retype and restyle everything), exports a PNG and measures it. Fix every "fix" finding of poster_review (contrast, size, overlap, outside the canvas) before you present the poster; keep headlines short (2-7 words) and one call to action. For changes the person asks for later (a circled comment or a prompt), use poster_revise with only the fields that change.`;

export interface PosterToolContext {
  current: () => Promise<ProjectStore>;
}

const FORMATS = Object.keys(POSTER_FORMATS) as [PosterFormat, ...PosterFormat[]];
const LAYOUTS = ["auto", ...POSTER_LAYOUTS.map((l) => l.id)] as ["auto", ...PosterLayoutId[]];
const THEMES = Object.keys(POSTER_THEMES) as [PosterTheme, ...PosterTheme[]];
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const Words = (max: number) => z.string().min(1).max(max);
const PAIRS = Object.keys(POSTER_TYPE_PAIRS) as [PosterTypePair, ...PosterTypePair[]];
const ImageInput = z.object({
  asset_id: z.string().min(1).max(48),
  focus: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100), z.number().min(1).max(100), z.number().min(1).max(100)]).optional().describe("[x, y, w, h] % of the image that must stay visible"),
  credit: Words(120).optional(),
});

export function registerPosterTools(server: McpServer, ctx: PosterToolContext): void {
  server.registerTool(
    "poster_layouts",
    { description: "Poster Studio layouts, formats and colour themes, with what each layout is good for. Use with poster_build.", inputSchema: {} },
    async () =>
      json({
        ok: true,
        layouts: POSTER_LAYOUTS.map((l) => ({ ...l, type_pair: LAYOUT_TYPE_PAIR[l.id] })),
        type_pairs: POSTER_TYPE_PAIRS,
        formats: Object.entries(POSTER_FORMATS).map(([id, f]) => ({ id, ...f })),
        themes: POSTER_THEMES,
        fonts_hint: "Library font files or ids for fonts.heading / fonts.body, e.g. archivo-black, playfair-display-extrabold, bebas-neue, dm-sans-bold, manrope-extrabold (see fonts_list)",
      }),
  );

  server.registerTool(
    "poster_build",
    {
      description:
        "Designs a poster as a new image composition of native layers (text, photo, shapes, all on brand tokens so the person can edit them), with text fitted to the real fonts, then exports a PNG and reviews it. Returns the composition id, the layout, each text layer's size and measured contrast, and findings.",
      inputSchema: {
        format: z.enum(FORMATS),
        layout: z.enum(LAYOUTS).optional().describe("Default auto: chosen from the format, the photo's shape and whether there is a stat"),
        theme: z.enum(THEMES).optional(),
        colors: z.object({ ink: Hex.optional(), paper: Hex.optional(), accent: Hex.optional() }).optional().describe("Override theme colours (text, background, accent)"),
        headline: Words(120),
        kicker: Words(48).optional(),
        subhead: Words(200).optional(),
        body: Words(400).optional(),
        cta: Words(40).optional(),
        stat: z.object({ value: Words(12), label: Words(80) }).optional(),
        image: ImageInput.optional(),
        gallery: z.array(ImageInput).max(3).optional().describe("More photos for the collage layout (with image: two to four in all)"),
        type_pair: z.enum(PAIRS).optional().describe("Font pairing; default the layout's own"),
        fonts: z.object({ heading: z.string().max(60).optional(), body: z.string().max(60).optional() }).optional(),
        composition_id: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/).optional(),
        name: z.string().min(1).max(80).optional(),
        replace: z.boolean().optional().describe("Rebuild an existing poster composition (its layers are replaced); use poster_revise for small changes"),
      },
    },
    async (input) =>
      guard(async () => {
        const store = await ctx.current();
        await store.reload();
        const toImage = (i: z.infer<typeof ImageInput>): PosterImage => {
          const a = store.project.assets[i.asset_id];
          if (!a || a.kind !== "image" || !a.width || !a.height) throw new Error(`"${i.asset_id}" is not an image asset in the project; media_import or media_fetch it first`);
          return { asset_id: i.asset_id, width: a.width, height: a.height, ...(i.focus ? { focus: i.focus } : {}), ...(i.credit ? { credit: i.credit } : {}) };
        };
        const image = input.image ? toImage(input.image) : undefined;
        const gallery = input.gallery?.map(toImage);
        const { image: _i, gallery: _g, fonts, composition_id, name, replace, ...words } = input;
        const r = await buildPoster(store, { ...words, ...(image ? { image } : {}), ...(gallery?.length ? { gallery } : {}) }, { ...(fonts ? { fonts } : {}), ...(composition_id ? { composition_id } : {}), ...(name ? { name } : {}), ...(replace ? { replace } : {}), actor: "agent" });
        return json({ ok: true, ...r });
      }),
  );

  server.registerTool(
    "poster_review",
    {
      description: "Measures a poster composition against its real rendered pixels: each text layer's WCAG contrast with what is behind it, text sizes, margins, overlaps, text outside the canvas and how much of the poster the words cover. Measured numbers only.",
      inputSchema: { composition_id: z.string().min(1).max(48) },
    },
    async ({ composition_id }) =>
      guard(async () => {
        const store = await ctx.current();
        await store.reload();
        return json({ ok: true, ...(await posterReview(store.dir, store.project, composition_id)) });
      }),
  );

  server.registerTool(
    "poster_revise",
    {
      description:
        "Revises a poster that Poster Studio built (it keeps its spec in creative/posters/<composition>.json): change only what the person asked (a circled comment or a prompt), for example the headline, the photo or its focus, the layout, theme, colours or font pairing, and LayerStage rebuilds it, measures it and corrects legibility. Set a field to null to remove it. Returns the new review.",
      inputSchema: {
        composition_id: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/),
        changes: z.object({
          layout: z.enum(LAYOUTS).optional(),
          theme: z.enum(THEMES).optional(),
          colors: z.object({ ink: Hex.optional(), paper: Hex.optional(), accent: Hex.optional() }).optional(),
          type_pair: z.enum(PAIRS).optional(),
          headline: Words(120).optional(),
          kicker: Words(48).nullable().optional(),
          subhead: Words(200).nullable().optional(),
          body: Words(400).nullable().optional(),
          cta: Words(40).nullable().optional(),
          stat: z.object({ value: Words(12), label: Words(80) }).nullable().optional(),
          image: ImageInput.nullable().optional(),
          gallery: z.array(ImageInput).max(3).nullable().optional(),
        }),
        reason: z.string().max(300).optional().describe("The comment or request this revision answers, for the history"),
        comment_id: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/).optional().describe("The circled comment this answers; it is marked resolved with the new revision"),
      },
    },
    async ({ composition_id, changes, reason, comment_id }) =>
      guard(async () => {
        const store = await ctx.current();
        await store.reload();
        const saved = await savedPosterSpec(store.dir, composition_id);
        if (!saved) return json({ ok: false, error: `"${composition_id}" was not built by Poster Studio (no saved spec). Edit its layers with project_apply_patch, or rebuild it with poster_build and replace.` }, true);
        const toImage = (i: z.infer<typeof ImageInput>): PosterImage => {
          const a = store.project.assets[i.asset_id];
          if (!a || a.kind !== "image" || !a.width || !a.height) throw new Error(`"${i.asset_id}" is not an image asset in the project; media_fetch or media_import it first`);
          return { asset_id: i.asset_id, width: a.width, height: a.height, ...(i.focus ? { focus: i.focus } : {}), ...(i.credit ? { credit: i.credit } : {}) };
        };
        const next: Record<string, unknown> = { ...saved };
        for (const [k, v] of Object.entries(changes)) {
          if (v === undefined) continue;
          if (v === null) delete next[k];
          else if (k === "image") next.image = toImage(v as z.infer<typeof ImageInput>);
          else if (k === "gallery") next.gallery = (v as z.infer<typeof ImageInput>[]).map(toImage);
          else if (k === "colors") next.colors = { ...(saved.colors ?? {}), ...(v as object) };
          else next[k] = v;
        }
        const before = await posterReview(store.dir, store.project, composition_id).catch(() => undefined);
        const reviews = new ReviewStore(store.dir);
        if (comment_id) {
          const c = await reviews.get(comment_id);
          if (c.composition_id !== composition_id) return json({ ok: false, error: `Comment ${comment_id} is on "${c.composition_id}", not "${composition_id}"` }, true);
          if (c.status !== "open") return json({ ok: false, error: `Comment ${comment_id} is already ${c.status}` }, true);
        }
        const r = await buildPoster(store, next as unknown as Parameters<typeof buildPoster>[1], { composition_id, replace: true, actor: "agent" });
        const changed = Object.keys(changes).filter((k) => (changes as Record<string, unknown>)[k] !== undefined);
        if (comment_id) {
          await store.reload();
          const nodes = store.project.compositions.find((c) => c.composition_id === composition_id)?.nodes.map((n) => n.node_id) ?? [];
          await reviews.setStatus(comment_id, "resolved", { revision: r.revision, actor: "agent", at: nowIso(), summary: (reason ?? `Poster revised: ${changed.join(", ")}`).slice(0, 1000), changed_nodes: nodes.slice(0, 500) });
        }
        return json({ ok: true, changed, ...(comment_id ? { resolved_comment: comment_id } : {}), before: before ? { findings: before.findings.length } : undefined, ...r });
      }),
  );
}