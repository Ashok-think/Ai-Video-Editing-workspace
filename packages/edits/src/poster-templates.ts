/**
 * Poster templates for the editable editor's "New poster": each is a Poster Studio spec with sample words and,
 * for photo layouts, a bundled sample photo (CC0, public domain or NASA, see packages/engine/poster-templates).
 * The result is ordinary native layers on brand tokens, so the person retypes, swaps the photo and restyles it.
 */
import type { PosterFormat, PosterLayoutId, PosterSpec, PosterTheme, PosterTypePair } from "./poster-layouts.ts";

export type PosterSamplePhoto = "fog-valley" | "theatre" | "big-wave" | "rover";

export interface PosterTemplate {
  id: string;
  name: string;
  /** What it is for, in a few words. */
  hint: string;
  layout: PosterLayoutId;
  theme: PosterTheme;
  type_pair: PosterTypePair;
  /** Sample photos, in order (the collage uses several). */
  photos: PosterSamplePhoto[];
  /** Focus box per photo, [x, y, w, h] % of the image. */
  focus?: Partial<Record<PosterSamplePhoto, [number, number, number, number]>>;
  words: Pick<PosterSpec, "headline" | "kicker" | "subhead" | "body" | "cta" | "stat">;
}

export const POSTER_TEMPLATES: PosterTemplate[] = [
  { id: "magazine-cover", name: "Magazine cover", hint: "Masthead, big photo, headline", layout: "magazine", theme: "midnight", type_pair: "editorial", photos: ["fog-valley"], words: { kicker: "Wild", headline: "The last quiet places on Earth", subhead: "Six valleys where you can still hear nothing at all.", cta: "Read the issue" } },
  { id: "event-duotone", name: "Event night", hint: "Duotone photo, capital headline", layout: "duotone", theme: "neon", type_pair: "condensed", photos: ["big-wave"], words: { kicker: "Saturday 14 June · North Beach", headline: "Swell season", subhead: "Surf films, music and fires until late.", cta: "Get tickets" } },
  { id: "swiss-announcement", name: "Swiss grid", hint: "Design-led announcement", layout: "swiss", theme: "paper", type_pair: "grotesk", photos: ["theatre"], words: { kicker: "Design week", headline: "Form follows feeling", subhead: "Talks, studios and open workshops on how good design makes a city feel like home.", cta: "See the programme" } },
  { id: "photo-story", name: "Photo story", hint: "Full photo, words on a soft shade", layout: "full-bleed", theme: "ocean", type_pair: "bold", photos: ["big-wave"], focus: { "big-wave": [40, 30, 40, 50] }, words: { kicker: "Ocean week", headline: "Ride the cold water", subhead: "A season with the surfers of the north Atlantic.", cta: "Watch the film" } },
  { id: "landscape-hero", name: "Photo on top", hint: "Landscape photo, clean text below", layout: "hero-top", theme: "paper", type_pair: "editorial", photos: ["rover"], focus: { rover: [52, 5, 40, 80] }, words: { kicker: "Mission log", headline: "Two robots, one red planet", subhead: "Perseverance and Ingenuity, photographed together in Jezero Crater.", cta: "Read the story" } },
  { id: "editorial-frame", name: "Editorial frame", hint: "Framed photo, magazine column", layout: "editorial", theme: "warm", type_pair: "classic", photos: ["theatre"], words: { kicker: "City guide", headline: "A night at the old theatre", body: "Gilded balconies, a restored stage and opera next to new music.", cta: "Book a seat" } },
  { id: "trip-collage", name: "Photo collage", hint: "Three photos and a headline", layout: "collage", theme: "warm", type_pair: "bold", photos: ["fog-valley", "theatre", "big-wave"], words: { kicker: "Weekend guide", headline: "Three places worth the trip", cta: "Plan your weekend" } },
  { id: "bold-launch", name: "Bold launch", hint: "Type only, stacked headline", layout: "type-only", theme: "neon", type_pair: "bold", photos: [], words: { kicker: "New", headline: "Edit by talking. Keep every layer.", subhead: "Captions, voice, music and motion, all editable.", cta: "Try it free" } },
  { id: "big-number", name: "Big number", hint: "One number that matters", layout: "big-stat", theme: "warm", type_pair: "bold", photos: [], words: { kicker: "This year", stat: { value: "48", label: "towns joined the clean-river project" }, headline: "Every one of them swims again", cta: "Join us" } },
  { id: "thumbnail-split", name: "Video thumbnail", hint: "Photo and headline side by side (best at 16:9)", layout: "split", theme: "midnight", type_pair: "bold", photos: ["rover"], words: { kicker: "Episode 4", headline: "Inside the rover's toolkit", cta: "Watch now" } },
];

export function posterTemplate(id: string): PosterTemplate | undefined {
  return POSTER_TEMPLATES.find((t) => t.id === id);
}

/** The template's spec in a format, with the photos the engine resolved (asset ids and sizes). */
export function templateSpec(t: PosterTemplate, format: PosterFormat, photos: { id: PosterSamplePhoto; asset_id: string; width: number; height: number; credit?: string }[]): PosterSpec {
  const img = (id: PosterSamplePhoto) => {
    const p = photos.find((x) => x.id === id);
    if (!p) throw new Error(`Sample photo "${id}" was not provided`);
    const focus = t.focus?.[id];
    return { asset_id: p.asset_id, width: p.width, height: p.height, ...(focus ? { focus } : {}), ...(p.credit ? { credit: p.credit } : {}) };
  };
  const [first, ...rest] = t.photos;
  return {
    format,
    layout: t.layout,
    theme: t.theme,
    type_pair: t.type_pair,
    ...t.words,
    ...(first ? { image: img(first) } : {}),
    ...(rest.length ? { gallery: rest.map(img) } : {}),
  };
}
