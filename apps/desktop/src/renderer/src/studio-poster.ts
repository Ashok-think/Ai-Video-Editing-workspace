/**
 * The poster brief the connected agent gets for a poster or image request: from AI Creative Studio, or from
 * the chat's Pro production when the request is a poster. The agent must look at the real canvas before and
 * after each change, follow a reference when there is one, ask the essential missing questions first, and
 * (in the Studio) deliver a finished, flattened poster that the person revises by circling and prompting.
 */
export interface StudioPosterInput {
  brief: string;
  compositionId: string;
  /** "4:5", "9:16", "1:1" or "16:9". */
  aspect: string;
  /** Media the person offered (asset ids). */
  assets: string[];
  /** Reference posters or images (asset ids): their design direction is followed, their content never copied. */
  referenceAssets: string[];
  /** "image": a picture with no copy unless the person gave words. Default "poster". */
  mediaType?: "poster" | "image";
  /** "flat" (AI Creative Studio: one finished image, revised by circle + prompt) or "layers" (editable). Default "flat". */
  finish?: "flat" | "layers";
  /** Brand tokens the project already has (brand.*, font.*), so the agent does not ask for them again. */
  knownBrand?: string[];
}

const FORMATS = new Set(["4:5", "9:16", "1:1", "16:9"]);
const PLATFORM: Record<string, string> = { "4:5": "feed post", "9:16": "story or reel cover", "1:1": "square post", "16:9": "thumbnail or banner" };

export function studioPosterPrompt(input: StudioPosterInput): string {
  const format = FORMATS.has(input.aspect) ? input.aspect : "4:5";
  const finish = input.finish ?? "flat";
  const type = input.mediaType ?? "poster";
  const brand = (input.knownBrand ?? []).filter((t) => t !== "brand.primary");
  const known = [
    `size: ${format} (${PLATFORM[format]}), already chosen`,
    input.referenceAssets.length ? `reference: ${input.referenceAssets.join(", ")}` : "",
    input.assets.length ? `media offered: ${input.assets.join(", ")}` : "",
    brand.length > 2 ? "brand colours and fonts: already set in this project (brand tokens)" : "",
  ].filter(Boolean);
  return [
    `${type === "image" ? "Image" : "Poster"} production for composition "${input.compositionId}" (format ${format}). This is a ${type}, not a video: do not start a video production.`,
    finish === "flat"
      ? "AI Creative Studio: deliver one finished, professional design that does not look generated. The person reviews it and revises it by circling and prompting; they do not edit layers here."
      : "Editable poster: every element stays a native layer the person can change.",
    "",
    "Brief:",
    input.brief,
    "",
    `Already known (do not ask again): ${known.join("; ")}.`,
    "",
    "1. Questions first. Check the brief for each essential: purpose, platform and size, audience, exact text (names, dates, prices, places), style, brand colours/fonts/logo, reference, deadline or date. Ask only those that are missing and cannot be inferred, all in one short message (at most five questions, each with a suggested default so the person can answer \"go\"), then stop and wait for the answer. If nothing essential is missing, do not ask; state your assumptions at the end. Never invent facts such as prices, dates or addresses.",
    "2. Read studio_skills with id poster, and poster_layouts.",
    input.referenceAssets.length
      ? `3. Reference: call poster_reference for ${input.referenceAssets.join(", ")}. Look at the image it returns and describe its layout, type (weight, case, scale, position), palette, spacing, image placement, graphic treatment and density. Choose the layout, theme colours and type pairing that follow that direction (the tool suggests some) and build an original poster with the person's own content; never copy the reference's words, photo or logo.`
      : "3. No reference: call studio_styles with the request and kind poster. When a trained style fits, follow its playbook (it names the layout to start from, the palette, fonts and devices) and say which style you used; otherwise choose a layout, theme and type pairing for this purpose and audience, not the defaults by habit.",
    "4. Pictures: use the person's media when it fits. Otherwise media_search with concrete nouns from the brief, look at the previews (thumb_url), choose the photo whose subject carries the message, and media_fetch it; keep its credit line. Decide its focus box from the picture itself. A text-only layout is better than an unrelated photo.",
    `5. Build it: poster_build with format "${format}", composition_id "${input.compositionId}", replace true, finish "${finish}". The tool returns the rendered poster as an image: look at it.`,
    "6. See and judge the actual canvas, never only the layer data: call poster_inspect, describe what you see (hierarchy, typography, spacing, alignment, contrast, colour balance, composition, anything cropped, overlapping or unreadable) and read the measured findings. Fix every problem with poster_revise, then inspect again. At most three revision rounds; then report what is left instead of continuing.",
    "7. Do not export: the person exports after reviewing. Finish with what the poster says and why this layout, how it follows the reference (if any), the photo and its credit, the measured contrast of the smallest text, and assumptions or open questions.",
    "",
    "Later comments circled on this poster are revisions: read them with review_comments, poster_inspect the poster, change only what was asked with poster_revise (pass the comment_id), inspect the result and say what changed.",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");
}
