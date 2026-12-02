/**
 * Product facts shown on the website, each counted from the LayerStage source
 * at 4.5.10. The comment names where it comes from, so a later release can be
 * checked the same way. Nothing here is estimated.
 */

export const RESOURCES: { value: number; label: string; detail: string }[] = [
  // packages/fonts/catalog.json: 47 entries, licences OFL-1.1 and Apache-2.0, scripts Latin and Devanagari.
  { value: 47, label: "Fonts", detail: "Open-licence fonts (SIL OFL and Apache 2.0), including Devanagari for Hindi and other Indian languages." },
  // packages/edits/src/style-library.ts STUDIO_STYLES: 13 styles, 8 for video.
  { value: 8, label: "Video styles", detail: "Studied looks AI Studio can follow, from retro pixel collage to kinetic launch type." },
  // packages/edits POSTER_TEMPLATES.
  { value: 10, label: "Poster templates", detail: "Layouts that open as editable layers, with sample photos that are CC0, public domain or NASA." },
  // STUDIO_STYLES with kind "poster".
  { value: 5, label: "Poster styles", detail: "Looks for AI-made posters, such as text behind the subject or retro print." },
  // packages/edits/src/studio-skills.ts STUDIO_SKILLS.
  { value: 12, label: "Studio skills", detail: "Specialist playbooks the agent reads: director, story, cut, look, motion, captions, sound, quality and more." },
  // packages/edits/src/pipelines.ts PIPELINES.
  { value: 5, label: "Production pipelines", detail: "Own audio, script to voice, edit from a reference, cut to music, and picture only." },
];

/** packages/mcp-server: tool names registered (and listed in packages/mcp-server/test/mcp.test.ts). */
export const MCP_TOOLS = 82;

/** packages/edits MOTION_PRESETS; packages/engine/motion-kit/catalog.json components and transitions. */
export const MOTION = { presets: 14, components: 22, transitions: 6 };

export const PIPELINES: { id: string; name: string; text: string }[] = [
  { id: "own-audio", name: "Your own audio", text: "Your recording is the spine. Whisper times every word, and the picture, captions and effects are cut to it." },
  { id: "script-voice", name: "Script to voice", text: "Your script becomes an ElevenLabs voice, word for word. Whisper times the words, then music, cuts and scenes follow them." },
  { id: "reference-edit", name: "Edit from a reference", text: "Measures a reference you are allowed to use and follows its rhythm and pace, never its footage or sound." },
  { id: "music-cut", name: "Cut to music", text: "No narration: the music's beats and sections drive the cuts, and words inside the scenes carry the story." },
  { id: "picture-only", name: "Picture only", text: "You asked for no audio: motion and pacing carry the video." },
];
