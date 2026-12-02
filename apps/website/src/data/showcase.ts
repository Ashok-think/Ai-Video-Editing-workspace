/**
 * Work made in LayerStage and exported by LayerStage. Each entry says how it was
 * made, from the project's own history (who changed what), and credits every
 * outside image. Files are in public/media/showcase (made by FFmpeg from the
 * real exports; see docs/hackathon/WEBSITE_AND_RELEASE_REPORT.md).
 */
export interface ShowcaseItem {
  id: string;
  kind: "video" | "poster";
  /** Shown large, across the grid. */
  featured?: boolean;
  title: string;
  mode: "AI Studio" | "Edit mode";
  /** How it was made, from the project's history. */
  made: string;
  aspect: string;
  seconds?: number;
  credits: string;
  note?: string;
}

export const SHOWCASE: ShowcaseItem[] = [
  {
    id: "elon",
    kind: "video",
    featured: true,
    title: "Elon Musk: from $500 to space",
    mode: "AI Studio",
    made: "An AI Studio production with Codex, in the Retro pixel collage style. The script became an ElevenLabs narration, Whisper timed its words on this computer, and the agent wrote, rendered and cut every scene to the voice, with captions and sound effects on their moments.",
    aspect: "16:9",
    seconds: 30,
    credits: "Illustrations and type: original, rendered by LayerStage. Narration: ElevenLabs. Sound effects: the creator's own library.",
    note: "An unofficial explainer made to test LayerStage. It is not affiliated with or endorsed by Elon Musk, SpaceX, Tesla or PayPal.",
  },
  {
    id: "earth",
    kind: "video",
    title: "How was Earth born?",
    mode: "Edit mode",
    made: "Codex built it in the chat panel as editable layers (titles, images, shapes, music and effects), and it was refined by hand.",
    aspect: "16:9",
    seconds: 30,
    credits: "Images: NASA (Apollo 17, Blue Marble, OSIRIS-REx, LRO, artist's concept of early Earth) and NASA/ESA Hubble (CC BY 4.0). Music bed and sounds: CC0, made by LayerStage.",
  },
  {
    id: "solar",
    kind: "video",
    title: "How sunlight becomes electricity",
    mode: "AI Studio",
    made: "An AI Studio production with Codex: the agent wrote and rendered five diagram scenes, and LayerStage imported them with titles, music and narration on the timeline.",
    aspect: "16:9",
    seconds: 30,
    credits: "Diagrams: original, rendered by LayerStage. Music bed: CC0, made by LayerStage.",
    note: "An early production: its narration is a Windows system voice. Current versions narrate with ElevenLabs or your own recording.",
  },
  {
    id: "design-week",
    kind: "poster",
    title: "Form follows feeling",
    mode: "Edit mode",
    made: "Opened from the Swiss grid poster template, as editable layers.",
    aspect: "4:5",
    credits: "Photo: Wilfredor, CC0, via Wikimedia Commons.",
  },
  {
    id: "mars",
    kind: "poster",
    title: "Two robots, one red planet",
    mode: "Edit mode",
    made: "Opened from the Photo on top poster template, as editable layers.",
    aspect: "4:5",
    credits: "Image: NASA/JPL-Caltech/MSSS.",
  },
  {
    id: "bakery",
    kind: "poster",
    title: "Saturday, freshly baked",
    mode: "AI Studio",
    made: "Made in AI Studio from a short brief: the agent chose the layout, the fonts and the photo.",
    aspect: "4:5",
    credits: "Photo: Missvain, CC0, via Wikimedia Commons.",
  },
  {
    id: "yoga",
    kind: "poster",
    title: "Sunday yoga",
    mode: "Edit mode",
    made: "Laid out by an agent, then the photo was placed and sized by hand.",
    aspect: "4:5",
    credits: "Photo: Bali Real Estate, CC0, via Wikimedia Commons.",
  },
];
