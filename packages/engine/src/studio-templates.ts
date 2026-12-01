/**
 * Studio reel templates: the scene types the AI Creative Studio fills from a short reel spec
 * (see studio-reel.ts). Each template is an HTML scene on motion kit v2
 * (motion-kit/templates/<id>.js registers window.STUDIO_TEMPLATES[id]).
 *
 * The registry says what each template shows, which spec slots it reads, how long it may run,
 * its energy (which sets the longest hold of the subshot plan), whether it shows the spoken
 * words itself (native captions skip it), and the sound events it emits. Cue times are computed
 * here, in seconds from the scene start, and handed to the scene, so every sound effect lands
 * exactly where the picture changes. Pure: no I/O.
 */
import type { ShotEnergy, SoundEventKind } from "@layerstage/edits";
import type { BeatVisualPurpose } from "./beat-asset-plan.ts";

export const STUDIO_TEMPLATE_IDS = [
  "hook-title",
  "list-badge",
  "device-captions",
  "transcript-edit",
  "cutout-reveal",
  "voice-wave",
  "reframe",
  "search-grid",
  "beat-timeline",
  "photo-focus",
  "editorial-frame",
  "diagram-flow",
  "stat-counter",
  "quote",
  "chips-list",
  "split-compare",
  "cta-lockup",
] as const;
export type StudioTemplateId = (typeof STUDIO_TEMPLATE_IDS)[number];

export type StudioSlot = "title" | "kicker" | "body" | "items" | "number" | "stat" | "quote" | "images" | "emphasis";
export type SoundDensity = "low" | "mid" | "high";

export interface SlotUse {
  slot: StudioSlot;
  required?: boolean;
  use: string;
}

export interface TemplateSound {
  /** Cue name (one time or a list of times). */
  cue: string;
  kind: SoundEventKind;
  strength: number;
  /** Lowest sfx density that includes it. */
  density: SoundDensity;
  what: string;
}

/** [start, end] in seconds from the scene start. */
export type Span = [number, number];

export interface CueInput {
  duration: number;
  /** Spoken time of each emphasis word, in spec order (undefined when it is not said in the scene). */
  emphasis: (number | undefined)[];
  spans: { title?: Span; kicker?: Span; body?: Span; quote?: Span; number?: Span; stat?: Span; stat_label?: Span; items: (Span | undefined)[] };
  words: { text: string; start: number; end: number }[];
  beats: number[];
  downbeats: number[];
  /** The music's stinger, when it falls inside the scene. */
  stinger?: number;
  slots: { title?: string; body?: string; items?: string[]; number?: string; quote?: string; emphasis?: string[] };
}

export type Cues = Record<string, number | number[]>;

/** Original composition guidance. A drawn placeholder cannot substantiate a proof claim. */
export interface TemplateVisualContract {
  purposes: BeatVisualPurpose[];
  asset_roles: string[];
  requires_asset_for: BeatVisualPurpose[];
  crop_guidance: string;
  first_frame: string;
  handover: string;
}

export interface StudioTemplate {
  id: StudioTemplateId;
  name: string;
  /** What the viewer sees. */
  shows: string;
  slots: SlotUse[];
  good_for: string[];
  min_seconds: number;
  max_seconds: number;
  energy: ShotEnergy;
  /** The scene shows the words being said, so native captions skip it. */
  shows_spoken_words: boolean;
  images: { max: number; without: string };
  visual: TemplateVisualContract;
  sounds: TemplateSound[];
  cues(c: CueInput): Cues;
}

const fin = (...v: (number | undefined)[]) => v.find((x): x is number => typeof x === "number" && Number.isFinite(x));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A cue inside the scene: never before `lo`, never later than 0.12 s before the end. */
const inside = (c: CueInput, t: number, lo = 0) => r3(Math.max(lo, Math.min(c.duration - 0.12, t)));
const lastSpoken = (c: CueInput) => c.words.at(-1)?.end;
/** The emphasis words spoken inside a span, else the span's last word. */
function punchIn(c: CueInput, span: Span | undefined): number | undefined {
  if (!span) return undefined;
  const hit = c.emphasis.filter((t): t is number => t !== undefined && t >= span[0] - 0.02 && t <= span[1] + 0.02);
  if (hit.length) return hit.at(-1);
  const w = [...c.words].reverse().find((x) => x.start >= span[0] - 0.02 && x.start <= span[1]);
  return w?.start;
}
/** Item times: spoken, else spread evenly from `from` to 85% of the scene. */
function itemTimes(c: CueInput, n: number, from: number): number[] {
  const out: number[] = [];
  const end = c.duration * 0.85;
  for (let i = 0; i < n; i++) {
    const spoken = c.spans.items[i]?.[0];
    out.push(inside(c, spoken !== undefined ? spoken - 0.05 : from + ((end - from) * i) / Math.max(1, n), 0));
  }
  return out;
}

const T: StudioTemplate[] = [
  {
    id: "hook-title",
    name: "Hook title",
    shows: "A statement built word by word with its key word punched in big; optionally a whip to a second beat with a giant number and a second line whose last emphasised word lands on its spoken time.",
    slots: [
      { slot: "title", required: true, use: "first statement; its emphasised (else last) word is the punch" },
      { slot: "number", use: "giant accent number after the whip" },
      { slot: "body", use: "second statement after the whip" },
      { slot: "kicker", use: "small line above the statement" },
      { slot: "emphasis", use: "words that punch on their spoken time" },
    ],
    good_for: ["opening hook", "bold claim", "before/after promise", "list intro"],
    min_seconds: 2,
    max_seconds: 7,
    energy: "high",
    shows_spoken_words: true,
    images: { max: 0, without: "typography only" },
    visual: { purposes: ["claim", "context"], asset_roles: [], requires_asset_for: [], crop_guidance: "Keep the statement within the type safe area; no image crop.", first_frame: "The opening statement is already entering, including a single-word hook.", handover: "Prepare the incoming number or body before the whip; word emphasis stays speech timed." },
    sounds: [
      { cue: "punchA", kind: "hit", strength: 0.7, density: "low", what: "first punch word lands" },
      { cue: "whip", kind: "whoosh", strength: 0.55, density: "mid", what: "whip to the second beat" },
      { cue: "punchB", kind: "hit", strength: 0.75, density: "low", what: "second punch word lands" },
    ],
    cues(c): Cues {
      const punchA = inside(c, fin(punchIn(c, c.spans.title), 0.35 * c.duration)!, 0.05);
      const two = Boolean(c.slots.body || c.slots.number);
      if (!two) return { punchA };
      const titleEnd = c.spans.title?.[1] ?? punchA;
      const next = c.words.find((w) => w.start > titleEnd + 0.01)?.start;
      const whip = inside(c, fin(next !== undefined ? next - 0.03 : undefined, Math.max(punchA + 0.5, 0.5 * c.duration))!, punchA + 0.3);
      // The number starts popping just before the whip shows it, so the incoming frame is never empty.
      const numberIn = Math.min(whip - 0.18, inside(c, fin(c.spans.number?.[0], whip + 0.03)! - 0.08, whip - 0.12));
      const bodyIn = c.slots.number !== undefined ? inside(c, fin(c.spans.body?.[0], whip + 0.15)! - 0.12, whip) : Math.min(whip - 0.2, inside(c, fin(c.spans.body?.[0], whip)! - 0.12, 0));
      const punchB = inside(c, fin(punchIn(c, c.spans.body), c.spans.body?.[1], whip + 0.8)!, whip + 0.2);
      return { punchA, whip, numberIn, bodyIn, punchB };
    },
  },
  {
    id: "list-badge",
    name: "List item badge",
    shows: "A big outlined index number with its label, the item's headline built word by word, an optional supporting line and chips that pop in as they are said.",
    slots: [
      { slot: "title", required: true, use: "item headline" },
      { slot: "number", use: "index number (01, 02 ...)" },
      { slot: "kicker", use: "label next to the number" },
      { slot: "body", use: "supporting line" },
      { slot: "items", use: "up to 4 chips" },
      { slot: "emphasis", use: "headline words that land in the accent colour" },
    ],
    good_for: ["list item", "tip", "step", "habit", "rule"],
    min_seconds: 1.2,
    max_seconds: 6,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 0, without: "typography only" },
    visual: { purposes: ["claim", "context"], asset_roles: [], requires_asset_for: [], crop_guidance: "Reserve room for the index, headline and supporting line; no image crop.", first_frame: "The headline is visible with the index instead of waiting for its spoken cue.", handover: "Keep the headline established while the supporting line and chips arrive." },
    sounds: [
      { cue: "hit", kind: "hit", strength: 0.6, density: "mid", what: "emphasised word lands" },
      { cue: "items", kind: "pop", strength: 0.4, density: "high", what: "chip pops in" },
    ],
    cues(c): Cues {
      const titleIn = inside(c, fin(c.spans.title?.[0], 0.15)! - 0.12, -0.12);
      const hit = fin(c.emphasis.find((t) => t !== undefined));
      const bodyIn = inside(c, fin(c.spans.body?.[0], titleIn + 0.55)! - 0.08, 0);
      const items = itemTimes(c, Math.min(4, c.slots.items?.length ?? 0), Math.max(bodyIn, titleIn + 0.6));
      return { titleIn, bodyIn, items, ...(hit !== undefined ? { hit: inside(c, hit, 0.05) } : {}) };
    },
  },
  {
    id: "device-captions",
    name: "Phone with live captions",
    shows: "A phone whose screen shows the spoken words as word-timed karaoke captions, with a drawn underline on an emphasised word.",
    slots: [
      { slot: "title", required: true, use: "badge label" },
      { slot: "number", use: "badge number" },
      { slot: "images", use: "what the phone screen shows (else a drawn presenter)" },
      { slot: "emphasis", use: "word that gets the underline" },
    ],
    good_for: ["captions", "subtitles", "app feature", "social post demo"],
    min_seconds: 1.5,
    max_seconds: 6,
    energy: "high",
    shows_spoken_words: true,
    images: { max: 1, without: "a drawn presenter silhouette on the screen" },
    visual: { purposes: ["proof", "context"], asset_roles: ["screen", "presenter"], requires_asset_for: ["proof"], crop_guidance: "Keep the supplied screen or presenter focus inside the phone; preserve readable interface details.", first_frame: "The phone and its content are visible before live captions begin.", handover: "The device persists while word-timed captions replace each other." },
    sounds: [{ cue: "underline", kind: "pop", strength: 0.45, density: "high", what: "underline draws under the word" }],
    cues(c): Cues {
      const underline = inside(c, fin(c.emphasis.find((t) => t !== undefined), 0.6 * c.duration)!, 0.2);
      return { underline };
    },
  },
  {
    id: "transcript-edit",
    name: "Edit by text",
    shows: "An app window with transcript lines and a clip timeline: a cursor selects one line and deleting it removes its clip.",
    slots: [
      { slot: "title", required: true, use: "badge label" },
      { slot: "number", use: "badge number" },
      { slot: "items", use: "transcript lines; prefix the line to cut with ~ (else the second line)" },
      { slot: "kicker", use: "window title" },
      { slot: "emphasis", use: "first word: selection starts; second word: the cut" },
    ],
    good_for: ["text-based editing", "removing filler", "document edit", "before/after of a cut"],
    min_seconds: 1.8,
    max_seconds: 6,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 0, without: "drawn UI only" },
    visual: { purposes: ["context", "reveal"], asset_roles: [], requires_asset_for: [], crop_guidance: "Keep transcript lines and linked clips together; no image crop.", first_frame: "The editable transcript and its timeline are established before selection.", handover: "Hold the surrounding transcript during the selected-line deletion to explain the change." },
    sounds: [
      { cue: "select", kind: "click", strength: 0.5, density: "mid", what: "cursor selects the line" },
      { cue: "cut", kind: "glitch", strength: 0.55, density: "low", what: "the line and its clip are deleted" },
    ],
    cues(c): Cues {
      const select = inside(c, fin(c.emphasis[0], 0.35 * c.duration)! - 0.35, 0.3);
      const cut = inside(c, fin(c.emphasis[1], select + 0.85)! - 0.05, select + 0.4);
      return { select, cut };
    },
  },
  {
    id: "cutout-reveal",
    name: "Cut-out reveal",
    shows: "A 3D card where a scan line removes the background of a picture, then a new backdrop glows in behind the subject; chips below.",
    slots: [
      { slot: "title", required: true, use: "badge label" },
      { slot: "number", use: "badge number" },
      { slot: "images", use: "the subject picture (best on a dark background)" },
      { slot: "items", use: "up to 3 chips" },
      { slot: "emphasis", use: "first word: the scan starts; second: the new backdrop" },
    ],
    good_for: ["background removal", "product isolation", "subject focus"],
    min_seconds: 1.5,
    max_seconds: 5,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 1, without: "a drawn glossy sphere as the subject" },
    visual: { purposes: ["reveal", "proof"], asset_roles: ["subject", "product"], requires_asset_for: ["proof"], crop_guidance: "Use a focus box with subject breathing room; luma key needs a compatible dark border, otherwise retain the source.", first_frame: "The original subject is visible before the removal scan.", handover: "Retain the subject while the scan removes its old background and the new backdrop arrives." },
    sounds: [{ cue: "swap", kind: "pop", strength: 0.5, density: "low", what: "the new backdrop appears" }],
    cues(c): Cues {
      const scan = inside(c, fin(c.emphasis[0], 0.35)!, 0.15);
      const swap = inside(c, fin(c.emphasis[1], scan + 0.6)!, scan + 0.25);
      return { scan, swap, chips: inside(c, swap + 0.2) };
    },
  },
  {
    id: "voice-wave",
    name: "Voice waveform",
    shows: "The narration's real waveform drawn as bars with a playhead, an established headline whose accent follows its spoken cue, and supporting chips.",
    slots: [
      { slot: "title", required: true, use: "headline (its last emphasised word in the accent colour)" },
      { slot: "number", use: "badge number" },
      { slot: "kicker", use: "badge label (else the headline)" },
      { slot: "items", use: "up to 4 chips (languages, voices ...)" },
      { slot: "emphasis", use: "the headline lands on the last of these" },
    ],
    good_for: ["voice", "audio", "podcast", "narration", "languages"],
    min_seconds: 1.5,
    max_seconds: 5,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 0, without: "waveform only" },
    visual: { purposes: ["context", "claim"], asset_roles: [], requires_asset_for: [], crop_guidance: "Keep headline and measured waveform separate; no image crop.", first_frame: "The complete headline, badge and measured waveform establish the subject at the cut.", handover: "The waveform persists through the headline colour emphasis and language chips." },
    sounds: [{ cue: "items", kind: "tick", strength: 0.3, density: "high", what: "chip pops in" }],
    cues(c): Cues {
      const spoken = c.emphasis.filter((t): t is number => t !== undefined);
      const titleIn = inside(c, fin(spoken.at(-1), c.spans.title?.[0], 0.6)! - 0.15, 0);
      return { titleIn, items: itemTimes(c, Math.min(4, c.slots.items?.length ?? 0), 0.3) };
    },
  },
  {
    id: "reframe",
    name: "Auto reframe",
    shows: "A landscape picture cropped to vertical around its subject, with crop marks and a ratio tag; chips below.",
    slots: [
      { slot: "title", required: true, use: "badge label" },
      { slot: "number", use: "badge number" },
      { slot: "images", use: "a landscape picture; image.focus [x,y,w,h] in % marks the subject" },
      { slot: "items", use: "up to 3 chips" },
      { slot: "emphasis", use: "first word: the crop moves; second: the chips" },
    ],
    good_for: ["reframing", "aspect ratio", "cropping", "focus on a subject"],
    min_seconds: 1.5,
    max_seconds: 5,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 1, without: "a drawn landscape with a subject" },
    visual: { purposes: ["proof", "reveal"], asset_roles: ["subject", "landscape"], requires_asset_for: ["proof"], crop_guidance: "Supply the real subject focus box; keep its full bounds inside the destination crop.", first_frame: "The landscape and its subject are visible before the crop moves.", handover: "Keep the same subject continuous while the crop changes aspect ratio." },
    sounds: [{ cue: "crop", kind: "whoosh", strength: 0.4, density: "high", what: "the crop frame moves" }],
    cues(c): Cues {
      const crop = inside(c, fin(c.emphasis[0], 0.6)! - 0.12, 0.2);
      return { crop, chips: inside(c, fin(c.emphasis[1], crop + 0.6)!, crop + 0.2) };
    },
  },
  {
    id: "search-grid",
    name: "Search and pick",
    shows: "A populated result grid establishes the subject while a query types; matching results brighten, one is boxed and grows continuously to fill the frame.",
    slots: [
      { slot: "title", required: true, use: "badge label" },
      { slot: "number", use: "badge number" },
      { slot: "body", use: "the query typed into the search bar (else the title)" },
      { slot: "images", use: "up to 6 results; the second is picked" },
      { slot: "items", use: "result labels when there are no images" },
      { slot: "emphasis", use: "first word: the results open; second: the pick" },
    ],
    good_for: ["search", "b-roll", "finding", "recommendations", "choosing"],
    min_seconds: 1.8,
    max_seconds: 5,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 6, without: "tinted result cards with the item labels" },
    visual: { purposes: ["context", "reveal", "proof"], asset_roles: ["result", "detail"], requires_asset_for: ["proof"], crop_guidance: "Use recognizable thumbnails and preserve the selected asset focus as its result expands.", first_frame: "A populated result grid establishes the subject before query and selection emphasis.", handover: "Keep the selected result continuous as it grows over the other results." },
    sounds: [{ cue: "pick", kind: "shutter", strength: 0.55, density: "low", what: "a result is picked" }],
    cues(c): Cues {
      const reveal = inside(c, fin(c.emphasis[0], 0.9)! - 0.25, 0.3);
      const pick = inside(c, fin(c.emphasis[1], reveal + 0.65)!, reveal + 0.3);
      return { reveal, pick, grow: inside(c, pick + 0.42) };
    },
  },
  {
    id: "beat-timeline",
    name: "Beat timeline",
    shows: "A timeline whose clips snap onto music markers under a picture frame whose sources change on selected subshots; beats guide the edit without forcing every image change.",
    slots: [
      { slot: "title", required: true, use: "headline (its last emphasised word in the accent colour)" },
      { slot: "number", use: "badge number" },
      { slot: "kicker", use: "badge label (else the headline)" },
      { slot: "images", use: "up to 4 pictures that change on selected subshots" },
      { slot: "items", use: "card labels when there are no images" },
      { slot: "emphasis", use: "the headline lands on the first of these" },
    ],
    good_for: ["rhythm", "music", "beat sync", "montage", "pacing"],
    min_seconds: 1.5,
    max_seconds: 5,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 4, without: "tinted cards with the item labels" },
    visual: { purposes: ["context", "reveal"], asset_roles: ["montage", "detail"], requires_asset_for: [], crop_guidance: "Give each source its own focus box; avoid alternating crops that lose the subject.", first_frame: "The first source is visible above the clip timeline before a music beat.", handover: "Use music as an edit suggestion; retain a clear subject and readable hold between selected changes." },
    sounds: [{ cue: "downbeats", kind: "hit", strength: 0.45, density: "mid", what: "a clip snaps onto the downbeat" }],
    cues(c): Cues {
      const titleIn = inside(c, fin(c.emphasis[0], c.spans.title?.[0], 0.8)! - 0.12, 0);
      const downbeats = c.downbeats.filter((b) => b > 0.2 && b < c.duration - 0.1).map(r3);
      return { titleIn, downbeats };
    },
  },
  {
    id: "photo-focus",
    name: "Photo focus",
    shows: "A large picture with a slow camera move, a hand-drawn circle around its subject on the spoken word and a label.",
    slots: [
      { slot: "images", use: "the picture; image.focus [x,y,w,h] in % marks the subject" },
      { slot: "title", required: true, use: "label" },
      { slot: "kicker", use: "small line above the label" },
      { slot: "number", use: "badge number" },
      { slot: "emphasis", use: "the circle draws on the first of these" },
    ],
    good_for: ["showing a place or product", "evidence", "detail", "b-roll"],
    min_seconds: 1.2,
    max_seconds: 6,
    energy: "mid",
    shows_spoken_words: false,
    images: { max: 2, without: "a giant typographic card of the title" },
    visual: { purposes: ["proof", "context", "reveal"], asset_roles: ["subject", "detail", "location"], requires_asset_for: ["proof"], crop_guidance: "Preserve the supplied focus box and enough surrounding context to explain the circled detail.", first_frame: "The source picture is established before the circle or label.", handover: "Overlap the second source over the first; maintain the subject relationship through the dissolve." },
    sounds: [{ cue: "focus", kind: "pop", strength: 0.45, density: "mid", what: "the circle draws around the subject" }],
    cues(c): Cues {
      return { labelIn: inside(c, fin(c.spans.title?.[0], 0.2)! - 0.1, 0), focus: inside(c, fin(c.emphasis[0], 0.45 * c.duration)!, 0.25), swap: inside(c, fin(c.emphasis[1], 0.62 * c.duration)!, 0.4) };
    },
  },
  {
    id: "editorial-frame",
    name: "Editorial source and detail",
    shows: "A readable editorial headline above a real source picture. Overview framing preserves a contextual detail inset; detail framing fits the whole supplied focus region in the dominant panel on its spoken cue. An optional supplied detail label sits below the image.",
    slots: [
      { slot: "title", required: true, use: "editorial headline; keep it concise" },
      { slot: "kicker", use: "section or source context" },
      { slot: "images", use: "one real source image; focus [x,y,w,h] is the actual detail crop in percent" },
      { slot: "items", use: "first item labels the detail; do not invent a factual claim" },
      { slot: "body", use: "supporting statement for a type-only version without an image" },
      { slot: "emphasis", use: "first word reveals the detail insert" },
    ],
    good_for: ["editorial film", "documentary evidence", "product detail", "visual explanation"],
    min_seconds: 2.5,
    max_seconds: 8,
    energy: "mid",
    shows_spoken_words: false,
    images: { max: 1, without: "an honest type-only statement; never a fabricated evidence image" },
    visual: { purposes: ["proof", "context", "reveal"], asset_roles: ["subject", "detail", "evidence"], requires_asset_for: ["proof", "reveal"], crop_guidance: "Use a focus box around the meaningful detail. The overview and magnified insert come from the same licensed source; retain enough context to explain the relationship.", first_frame: "The source image and headline are established at the cut.", handover: "Keep the overview continuous while a focus crop enters; do not obscure either with captions." },
    sounds: [{ cue: "detail", kind: "pop", strength: 0.35, density: "mid", what: "the source detail insert reveals" }],
    cues(c): Cues {
      return { detail: inside(c, fin(c.emphasis[0], c.spans.items[0]?.[0], 0.5 * c.duration)!, 0.4) };
    },
  },
  {
    id: "diagram-flow",
    name: "Explain a process",
    shows: "Two to five supplied labels connected in a clear sequence. All steps are visible at the cut; connectors draw and the current step highlights on its spoken cue without replacing earlier text.",
    slots: [
      { slot: "title", required: true, use: "the actual process being explained" },
      { slot: "items", required: true, use: "2 to 5 supplied steps or causal labels, up to 80 characters each; no invented facts" },
      { slot: "kicker", use: "optional context for the sequence" },
      { slot: "emphasis", use: "headline words in the accent colour" },
    ],
    good_for: ["process", "cause and effect", "educational explainer", "workflow", "sequence"],
    min_seconds: 3,
    max_seconds: 10,
    energy: "low",
    shows_spoken_words: false,
    images: { max: 0, without: "an original diagram of only the supplied labels" },
    visual: { purposes: ["context", "claim"], asset_roles: [], requires_asset_for: [], crop_guidance: "Keep every supplied label readable in its own node. Connections establish only the sequence specified by the author; this drawing does not substantiate factual claims.", first_frame: "The full process is visible before highlights begin.", handover: "Keep all steps in place while speech-timed accents travel down the diagram." },
    sounds: [{ cue: "items", kind: "tick", strength: 0.25, density: "high", what: "a spoken step highlights" }],
    cues(c): Cues {
      return { items: itemTimes(c, Math.min(5, c.slots.items?.length ?? 0), 0.3) };
    },
  },
  {
    id: "stat-counter",
    name: "Stat counter",
    shows: "A giant number counts up and lands on its spoken time, with a filling bar and its label.",
    slots: [
      { slot: "stat", required: true, use: "{ value, prefix?, suffix?, label }" },
      { slot: "kicker", use: "small line above" },
      { slot: "title", use: "headline under the label" },
      { slot: "emphasis", use: "the word where the number lands, when the number itself is not matched" },
    ],
    good_for: ["statistic", "result", "price", "time saved", "growth"],
    min_seconds: 1.5,
    max_seconds: 5,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 0, without: "typography only" },
    visual: { purposes: ["claim", "context"], asset_roles: [], requires_asset_for: [], crop_guidance: "Fit number, units and source label together; no image crop.", first_frame: "The counter is visible before it reaches the stated value.", handover: "Retain the landed value while its descriptive label enters; substantiate figures with separate sourced evidence." },
    sounds: [{ cue: "land", kind: "hit", strength: 0.8, density: "low", what: "the number lands" }],
    cues(c): Cues {
      const land = inside(c, fin(c.spans.stat?.[0], c.emphasis.find((t) => t !== undefined), 0.55 * c.duration)!, 0.45);
      return { countFrom: inside(c, land - Math.min(1.1, land - 0.05), 0), land, labelIn: inside(c, fin(c.spans.stat_label?.[0], land + 0.1)! - 0.1, 0) };
    },
  },
  {
    id: "quote",
    name: "Quote",
    shows: "A large quote whose words light up as they are said, a drawn quote mark and the attribution.",
    slots: [
      { slot: "quote", required: true, use: "the words (best when they are the narration)" },
      { slot: "kicker", use: "attribution" },
      { slot: "emphasis", use: "words that punch in the accent colour" },
    ],
    good_for: ["quote", "testimonial", "principle", "key sentence"],
    min_seconds: 2,
    max_seconds: 7,
    energy: "mid",
    shows_spoken_words: true,
    images: { max: 0, without: "typography only" },
    visual: { purposes: ["claim", "context"], asset_roles: [], requires_asset_for: [], crop_guidance: "Keep the full quote and attribution readable; no image crop.", first_frame: "The first quote words are visible before spoken-word highlighting.", handover: "Keep previously read words visible as the spoken highlight advances." },
    sounds: [{ cue: "hit", kind: "pop", strength: 0.4, density: "high", what: "emphasised word lands" }],
    cues(c): Cues {
      const hit = fin(c.emphasis.find((t) => t !== undefined));
      return hit !== undefined ? { hit: inside(c, hit, 0.05) } : {};
    },
  },
  {
    id: "chips-list",
    name: "Checklist",
    shows: "An established headline and a readable checklist preview; each point moves forward and highlights as it is said.",
    slots: [
      { slot: "title", required: true, use: "headline" },
      { slot: "items", required: true, use: "2 to 5 points" },
      { slot: "number", use: "badge number" },
      { slot: "kicker", use: "badge label" },
    ],
    good_for: ["checklist", "summary", "features", "steps"],
    min_seconds: 1.8,
    max_seconds: 7,
    energy: "high",
    shows_spoken_words: false,
    images: { max: 0, without: "typography only" },
    visual: { purposes: ["context", "claim"], asset_roles: [], requires_asset_for: [], crop_guidance: "Reserve room for every checklist row before fitting the headline; no image crop.", first_frame: "The headline and a muted preview of all points establish the complete checklist.", handover: "Retain previous and upcoming points while the current row moves forward and highlights." },
    sounds: [{ cue: "items", kind: "pop", strength: 0.4, density: "mid", what: "a point pops in" }],
    cues(c): Cues {
      const titleIn = inside(c, fin(c.spans.title?.[0], 0.1)! - 0.12, -0.12);
      return { titleIn, items: itemTimes(c, Math.min(5, c.slots.items?.length ?? 0), titleIn + 0.45) };
    },
  },
  {
    id: "split-compare",
    name: "Before and after",
    shows: "Two stacked panels: the first state, then the second wipes in with an accent frame while the first dims.",
    slots: [
      { slot: "title", required: true, use: "headline" },
      { slot: "items", use: "[first label, second label] (else Before / After)" },
      { slot: "images", use: "[first picture, second picture]" },
      { slot: "body", use: "line under the second panel" },
      { slot: "emphasis", use: "the wipe happens on the first of these (else when the second label is said)" },
    ],
    good_for: ["before/after", "old vs new", "comparison", "problem/solution"],
    min_seconds: 1.8,
    max_seconds: 6,
    energy: "mid",
    shows_spoken_words: false,
    images: { max: 2, without: "tinted panels with the labels" },
    visual: { purposes: ["proof", "reveal", "context"], asset_roles: ["before", "after"], requires_asset_for: ["proof"], crop_guidance: "Use comparable views with matching subject scale; preserve both focus boxes and honest state labels.", first_frame: "The first state is established before the second-state wipe.", handover: "Keep the first state visible as the second wipes in, so the difference remains inspectable." },
    sounds: [{ cue: "wipe", kind: "whoosh", strength: 0.5, density: "low", what: "the second panel wipes in" }],
    cues(c): Cues {
      return { wipe: inside(c, fin(c.emphasis[0], c.spans.items[1]?.[0], 0.5 * c.duration)! - 0.08, 0.35) };
    },
  },
  {
    id: "cta-lockup",
    name: "Call to action lockup",
    shows: "A closing statement whose last word punches on its spoken time, then a zoom-through to the lockup: name, line and chips with a light sweep (on the music's stinger when there is one).",
    slots: [
      { slot: "body", use: "closing statement (its emphasised, else last, word punches)" },
      { slot: "title", required: true, use: "lockup name" },
      { slot: "kicker", use: "line under the name" },
      { slot: "items", use: "up to 5 chips" },
      { slot: "emphasis", use: "the punch word" },
    ],
    good_for: ["call to action", "brand lockup", "ending", "follow prompt"],
    min_seconds: 2,
    max_seconds: 6,
    energy: "mid",
    shows_spoken_words: true,
    images: { max: 0, without: "typography only" },
    visual: { purposes: ["claim", "reveal"], asset_roles: [], requires_asset_for: [], crop_guidance: "Keep the closing statement and lockup inside the same safe region; no image crop.", first_frame: "The closing statement is already visible, including a single-word statement.", handover: "Start the incoming lockup before the zoom-through uncovers it, then hold the final action." },
    sounds: [
      { cue: "punch", kind: "hit", strength: 0.9, density: "low", what: "the closing word lands" },
      { cue: "lockupFx", kind: "whoosh", strength: 0.5, density: "mid", what: "zoom-through to the lockup" },
    ],
    cues(c): Cues {
      if (!c.slots.body) {
        const lockup = inside(c, fin(c.stinger, 0.1)!, 0);
        return { punch: inside(c, fin(c.emphasis[0], 0.4)!, 0.05), lockup };
      }
      const punch = inside(c, fin(punchIn(c, c.spans.body), c.emphasis[0], 0.4)!, 0.05);
      const spokenEnd = fin(lastSpoken(c), punch + 0.3)!;
      const st = c.stinger !== undefined && c.stinger > punch + 0.3 && c.stinger < c.duration - 0.8 ? c.stinger : undefined;
      const lockup = inside(c, fin(st, Math.max(punch + 0.8, spokenEnd + 0.3))!, punch + 0.3);
      return { punch, lockup, ...(st === undefined ? { lockupFx: lockup } : {}) };
    },
  },
];

export const STUDIO_TEMPLATES: Readonly<Record<StudioTemplateId, StudioTemplate>> = Object.fromEntries(T.map((t) => [t.id, t])) as Record<StudioTemplateId, StudioTemplate>;

export function studioTemplate(id: string): StudioTemplate | undefined {
  return (STUDIO_TEMPLATES as Record<string, StudioTemplate>)[id];
}

/** The registry without the cue functions, for agents. */
export function studioTemplateCatalog() {
  return T.map(({ cues: _cues, ...t }) => ({ ...t, sounds: t.sounds.map((s) => ({ kind: s.kind, density: s.density, when: s.what })) }));
}

export const SOUND_DENSITY_ORDER: Readonly<Record<SoundDensity, number>> = { low: 0, mid: 1, high: 2 };
