/**
 * The AI Creative Studio poster brief: what the connected agent is asked to do when the Studio's output is an
 * image. In the Studio the person does not edit layers; they review the finished poster and revise it by
 * circling and prompting, so the agent has to deliver a complete, measured design and correct it itself.
 */
export interface StudioPosterInput {
  brief: string;
  compositionId: string;
  /** "4:5", "9:16", "1:1" or "16:9". */
  aspect: string;
  /** Media the person offered (asset ids). */
  assets: string[];
  /** Reference images or videos (asset ids): style only, never placed. */
  referenceAssets: string[];
}

const FORMATS = new Set(["4:5", "9:16", "1:1", "16:9"]);

export function studioPosterPrompt(input: StudioPosterInput): string {
  const format = FORMATS.has(input.aspect) ? input.aspect : "4:5";
  return [
    `AI Creative Studio poster for composition "${input.compositionId}" (format ${format}).`,
    "The person reviews the finished poster and revises it by circling and prompting; they do not edit layers here. Deliver a complete, professional design that does not look generated.",
    "",
    "Brief:",
    input.brief,
    "",
    input.assets.length ? `Media the person offered: ${input.assets.join(", ")}. Look at each with media_frames before you decide; use what serves the message.` : "No media was offered.",
    input.referenceAssets.length ? `Reference for style only (never place it in the poster): ${input.referenceAssets.join(", ")}. Describe its layout, type and colour, then adapt them.` : "",
    "",
    "Steps:",
    "1. Read studio_skills with id poster, and poster_layouts.",
    "2. Work out the one message: a 2-7 word headline in the person's language, at most one supporting line, an optional kicker and one call to action only if the brief has a goal. If something important is missing and cannot be inferred (a name, date, price, place or offer the poster must state), ask the person one short question and wait for the answer. Otherwise go on and state your assumptions at the end. Never invent facts such as prices, dates or addresses.",
    "3. Pictures: use the person's media when it fits. Otherwise media_search with concrete nouns from the brief, look at the previews (thumb_url), choose the photo whose subject carries the message, and media_fetch it. Keep its credit line. Decide its focus box from the picture itself. A text-only layout is better than an unrelated photo.",
    `4. poster_build with format "${format}", composition_id "${input.compositionId}", replace true, and a layout, theme and type_pair chosen for this brief and audience (not the defaults by habit).`,
    "5. Check it twice: render_preview and look at the poster yourself (is there one focal point, is the headline readable at thumbnail size, does the photo fit the words, is anything important cropped?), and read the measured poster_review findings. Fix every finding, and anything that looks generic or off-brief, with poster_revise (a better photo, focus, layout, theme or wording). At most three revision rounds.",
    "6. Finish with: what the poster says and why this layout, the photo and its credit, the measured contrast of the smallest text, and any assumptions or open questions.",
    "",
    "Later comments circled on this poster are revisions: read them with review_comments, then change only what was asked with poster_revise (pass the comment_id), look at the result with render_preview, and say what changed.",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");
}
