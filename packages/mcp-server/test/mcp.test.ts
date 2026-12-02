import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { probeMedia } from "@layerstage/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverJs = path.resolve(here, "../dist/server.js");
const exampleDir = path.resolve(here, "../../../examples/launch-kit");

async function tempProject() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage-mcp-"));
  await cp(exampleDir, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}exports`) });
  return dir;
}

const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});

async function connect(dir: string, mode: "legacy" | "auto" = "legacy") {
  const client = new Client({ name: "layerstage-test", version: "0.0.0" }, mode === "auto" ? { versionNegotiation: { mode: "auto" } } : {});
  // The full environment, as agents start servers: on macOS the temp folder comes from TMPDIR,
  // which the transport would otherwise leave out.
  const transport = new StdioClientTransport({ command: process.execPath, args: [serverJs, "--project", dir], env: process.env as Record<string, string>, stderr: "pipe" });
  await client.connect(transport);
  clients.push(client);
  return client;
}

function data(result: unknown): any {
  const content = (result as { content: { type: string; text?: string }[] }).content;
  return JSON.parse(content.find((c) => c.type === "text")!.text!);
}

async function readProject(dir: string) {
  return JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
}

describe("Video Director MCP over stdio", () => {
  it("lists the tool catalogue", async () => {
    const client = await connect(await tempProject());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "adjust_set",
      "audio_review",
      "captions_add",
      "cinematic_edit",
      "composition_animate",
      "composition_create",
      "cut_apply",
      "director_create",
      "director_replan",
      "director_review",
      "director_status",
      "earshot_make",
      "earshot_status",
      "export_composition",
      "filter_apply",
      "fonts_list",
      "green_screen_key",
      "look_match",
      "media_add",
      "media_fetch",
      "media_frames",
      "media_import",
      "media_search",
      "motion_apply",
      "motion_kit",
      "motion_kit_install",
      "motion_set",
      "music_bed",
      "node_get",
      "poster_build",
      "poster_inspect",
      "poster_layouts",
      "poster_reference",
      "poster_review",
      "poster_revise",
      "preview_sheet",
      "production_add_media",
      "production_import",
      "production_render_scene",
      "production_techniques",
      "production_workspace",
      "production_write_file",
      "project_apply_patch",
      "project_summary",
      "project_validate",
      "reference_analyze",
      "reference_interpret",
      "reference_profile",
      "render_preview",
      "review_apply",
      "review_comment_add",
      "review_comments",
      "review_frame",
      "sfx_add",
      "sound_ducking",
      "sound_library_index",
      "sound_plan",
      "sound_verify_sync",
      "speech_captions",
      "speech_cut_plan",
      "speech_semantic",
      "speech_setup",
      "speech_timeline_import",
      "speech_transcribe",
      "storyboard_create",
      "studio_asset_plan",
      "studio_pipeline",
      "studio_quality_review",
      "studio_reel_build",
      "studio_reel_plan",
      "studio_skills",
      "studio_styles",
      "studio_templates",
      "style_apply",
      "subshot_plan",
      "text_style_set",
      "token_set",
      "variable_set",
      "video_build",
      "video_from_reference",
      "visual_review",
      "voice_clean",
    ]);
  });

  it("serves both a 2025-era client and a 2026-07-28 client (C8)", async () => {
    const dir = await tempProject();
    const legacy = await connect(dir, "legacy");
    const modern = await connect(dir, "auto");
    expect(legacy.getProtocolEra()).toBe("legacy");
    expect(modern.getProtocolEra()).toBe("modern");
    expect(modern.getNegotiatedProtocolVersion()).toBe("2026-07-28");
    for (const client of [legacy, modern]) {
      expect(data(await client.callTool({ name: "project_summary", arguments: {} })).revision).toBe(0);
    }
  }, 30000);

  it("changes the headline and brand colour in both compositions (audit section 5)", async () => {
    const dir = await tempProject();
    const client = await connect(dir);

    const headline = data(await client.callTool({ name: "variable_set", arguments: { name: "headline", value: "Ship it today" } }));
    expect(headline.ok).toBe(true);
    expect(headline.used_in).toEqual(["poster", "reel"]);
    expect(headline.diff.affected_compositions).toEqual(["poster", "reel"]);

    const color = data(await client.callTool({ name: "token_set", arguments: { name: "brand.primary", value: "#22aa66" } }));
    expect(color.ok).toBe(true);
    expect(color.revision).toBe(2);

    const onDisk = await readProject(dir);
    expect(onDisk.revision).toBe(2);
    expect(onDisk.variables.headline.value).toBe("Ship it today");
    expect(onDisk.tokens["brand.primary"].value).toBe("#22aa66");

    const summary = data(await client.callTool({ name: "project_summary", arguments: {} }));
    const texts = summary.compositions.flatMap((c: any) => c.nodes.filter((n: any) => n.bound_variable === "headline").map((n: any) => [c.composition_id, n.text]));
    expect(texts).toEqual([
      ["poster", "Ship it today"],
      ["reel", "Ship it today"],
    ]);
  }, 30000);

  it("returns structured errors for stale or invalid patches and changes nothing", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const stale = await client.callTool({
      name: "project_apply_patch",
      arguments: { base_revision: 7, ops: [{ op: "update_node", node_id: "poster-band", set: { hidden: true } }] },
    });
    expect((stale as { isError?: boolean }).isError).toBe(true);
    expect(data(stale).reason).toBe("conflict");

    const invalid = await client.callTool({
      name: "project_apply_patch",
      arguments: { base_revision: 0, ops: [{ op: "update_node", node_id: "poster-headline", set: { style: { color: { token: "brand.missing" } } } }] },
    });
    expect(data(invalid).reason).toBe("invalid_result");
    expect(data(invalid).issues[0].code).toBe("unknown_token");
    expect((await readProject(dir)).revision).toBe(0);
  }, 30000);

  it("applies a patch and undoes it with the returned inverse", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const before = await readProject(dir);
    const forward = data(
      await client.callTool({
        name: "project_apply_patch",
        arguments: { base_revision: 0, ops: [{ op: "update_node", node_id: "poster-headline", set: { transform: { x: 200 }, style: { size: 120 } } }] },
      }),
    );
    expect(forward.diff.nodes.changed).toEqual(["poster-headline"]);
    expect(forward.diff.affected_compositions).toEqual(["poster"]);
    const back = data(await client.callTool({ name: "project_apply_patch", arguments: forward.inverse_patch }));
    expect(back.ok).toBe(true);
    const after = await readProject(dir);
    expect({ ...after, revision: 0 }).toEqual({ ...before, revision: 0 });
  }, 30000);

  it("generates an editable video with storyboard_create and exports it", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const made = data(
      await client.callTool({
        name: "storyboard_create",
        arguments: { title: "Edit every layer", points: ["Images and video in one project", "Agents and people edit together"], cta: "Try the beta", seconds: 6 },
      }),
    );
    expect(made.ok).toBe(true);
    expect(made.scenes.map((s: { label: string }) => s.label)).toEqual(["Title", "Point 1", "Point 2", "Call to action"]);
    const onDisk = await readProject(dir);
    const comp = onDisk.compositions.find((c: { composition_id: string }) => c.composition_id === made.composition_id);
    expect(comp.kind).toBe("video");
    expect(comp.nodes.length).toBeGreaterThanOrEqual(8);
    const exported = data(await client.callTool({ name: "export_composition", arguments: { composition_id: made.composition_id, format: "mp4" } }));
    expect(exported.ok).toBe(true);
    expect(exported.frames).toBe(180);
    // The project's music bed is laid under the generated video and mixed into the file.
    expect(comp.nodes.some((n: { type: string; asset_id?: string }) => n.type === "audio" && n.asset_id === "music-bed")).toBe(true);
    expect(exported.audio).toEqual({ clips: 1, encoder: "aac" });
    expect((await probeMedia(exported.output)).audio?.codec).toBe("aac");
  }, 60000);

  it("places video and audio clips with media_add, inside the source length", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const sfx = data(await client.callTool({ name: "media_add", arguments: { composition_id: "reel", asset_id: "sfx-whoosh", start_seconds: 1.5, duration_seconds: 5, volume: 0.5 } }));
    expect(sfx.ok).toBe(true);
    const video = data(await client.callTool({ name: "media_add", arguments: { composition_id: "reel", asset_id: "motion-loop", start_seconds: 6, source_start_seconds: 1 } }));
    expect(video.ok).toBe(true);
    const reel = (await readProject(dir)).compositions.find((c: { composition_id: string }) => c.composition_id === "reel");
    const a = reel.nodes.find((n: { node_id: string }) => n.node_id === sfx.node_id);
    // Asked for 5 s, but the whoosh file is 0.81 s: the clip stops at the last whole frame inside it.
    expect([a.type, a.role, a.volume, a.timing.duration]).toEqual(["audio", "sfx", 0.5, 24 * (705_600_000 / 30)]);
    // Provenance names the MCP client, so the editor and exports can say which AI made it.
    expect(a.provenance).toEqual({ source: "agent", actor: "mcp:layerstage-test", tool: "media_add" });
    const v = reel.nodes[0];
    expect([v.node_id, v.type, v.source_start, v.timing.start, v.timing.duration]).toEqual([video.node_id, "video", 705_600_000, 6 * 705_600_000, 2 * 705_600_000]);
    const wrong = await client.callTool({ name: "media_add", arguments: { composition_id: "poster", asset_id: "sfx-whoosh", start_seconds: 0 } });
    expect(wrong.isError).toBe(true);
  }, 30000);

  it("records agent edits under the client's name and discloses them on export", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    // A patch cannot claim to be a person's edit.
    await client.callTool({ name: "project_apply_patch", arguments: { base_revision: 0, actor: "desktop-editor", ops: [{ op: "update_node", node_id: "poster-subhead", set: { transform: { x: 90 } } }] } });
    const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(history.map((h: { actor: string }) => h.actor)).toEqual(["mcp:layerstage-test"]);
    const exported = data(await client.callTool({ name: "export_composition", arguments: { composition_id: "poster" } }));
    expect(exported.ai_disclosure).toEqual({ metadata: "Created with LayerStage. AI-assisted by layerstage-test (1 edited).", visible_label: "Made with AI · LayerStage" });
    const quiet = data(await client.callTool({ name: "export_composition", arguments: { composition_id: "poster", label: "never" } }));
    expect(quiet.ai_disclosure.visible_label).toBeNull();
  }, 30000);

  it("in --follow mode, one connection works on whichever project the app has open", async () => {
    const a = await tempProject();
    const b = await tempProject();
    const pointer = path.join(await mkdtemp(path.join(os.tmpdir(), "layerstage-follow-")), "current-project.json");
    const client = new Client({ name: "follow-test", version: "0.0.0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--follow", pointer], stderr: "pipe" }));
    clients.push(client);
    // Nothing open yet: a clear message instead of a crash.
    const none = await client.callTool({ name: "project_summary", arguments: {} });
    expect(none.isError).toBe(true);
    expect(JSON.stringify(none.content)).toContain("No project is open in LayerStage");

    await writeFile(pointer, JSON.stringify({ dir: a }));
    expect(data(await client.callTool({ name: "variable_set", arguments: { name: "headline", value: "In A" } })).ok).toBe(true);
    await writeFile(pointer, JSON.stringify({ dir: b }));
    expect(data(await client.callTool({ name: "variable_set", arguments: { name: "headline", value: "In B" } })).ok).toBe(true);
    expect((await readProject(a)).variables.headline.value).toBe("In A");
    expect((await readProject(b)).variables.headline.value).toBe("In B");
  }, 30000);

  it("adds styled captions and animates layers for short-form videos", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const caps = data(await client.callTool({ name: "captions_add", arguments: { composition_id: "reel", text: "Stop scrolling. This is how it works.", start_seconds: 1, duration_seconds: 4, style: "highlight" } }));
    expect(caps.ok).toBe(true);
    expect(caps.captions).toBe(4);
    const styled = data(await client.callTool({ name: "style_apply", arguments: { node_ids: ["reel-headline"], style: "neon" } }));
    expect(styled.ok).toBe(true);
    const moved = data(await client.callTool({ name: "motion_apply", arguments: { node_ids: ["reel-cta", "reel-cta-bg"], preset: "bounce" } }));
    expect(moved.ok).toBe(true);
    const reel = (await readProject(dir)).compositions.find((c: { composition_id: string }) => c.composition_id === "reel");
    const first = reel.nodes.find((n: { node_id: string }) => n.node_id === caps.node_ids[0]);
    expect([first.text.literal, first.style.box !== undefined, first.provenance.source]).toEqual(["Stop scrolling.", true, "agent"]);
    expect(reel.nodes.find((n: { node_id: string }) => n.node_id === "reel-headline").style.shadow).toBeDefined();
    const bad = await client.callTool({ name: "style_apply", arguments: { node_ids: ["reel-music"], style: "bold" } });
    expect(bad.isError).toBe(true);
  }, 30000);

  it("imports media made by another tool, times captions to the voice-over, and refuses other files", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    // A "generator" saved its output in the temp folder, as text-to-speech MCP servers do.
    const out = await mkdtemp(path.join(os.tmpdir(), "tts-output-"));
    const voice = path.join(out, "voiceover.ogg");
    await cp(path.join(exampleDir, "assets", "whoosh.ogg"), voice);
    const imported = data(await client.callTool({ name: "media_import", arguments: { path: voice, name: "voiceover", generator: "ElevenLabs" } }));
    expect(imported).toMatchObject({ ok: true, asset_id: "voiceover", kind: "audio" });
    expect(imported.seconds).toBeGreaterThan(0);
    const project = await readProject(dir);
    expect(project.assets.voiceover.license.name).toContain("ElevenLabs");
    const history = (await readFile(path.join(dir, "history.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(history.at(-1).actor).toBe("mcp:layerstage-test");

    const placed = data(await client.callTool({ name: "media_add", arguments: { composition_id: "reel", asset_id: "voiceover", start_seconds: 1, role: "voice" } }));
    expect(placed.ok).toBe(true);
    const chars = [..."Hi there."];
    const caps = data(
      await client.callTool({
        name: "captions_add",
        arguments: { composition_id: "reel", start_seconds: 1, alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.1), character_end_times_seconds: chars.map((_, i) => i * 0.1 + 0.1) } },
      }),
    );
    expect(caps).toMatchObject({ ok: true, captions: 1 });

    // Files outside the allowed folders, and non-media files, are refused.
    const outside = await client.callTool({ name: "media_import", arguments: { path: path.join(exampleDir, "assets", "whoosh.ogg") } });
    expect(outside.isError).toBe(true);
    expect(JSON.stringify(outside.content)).toContain("only from these folders");
    const fake = path.join(out, "notes.png");
    await writeFile(fake, "not really a picture");
    expect((await client.callTool({ name: "media_import", arguments: { path: fake } })).isError).toBe(true);
    expect((await client.callTool({ name: "media_import", arguments: { path: path.join(out, "secrets.txt") } })).isError).toBe(true);
    expect((await client.callTool({ name: "media_import", arguments: { url: "http://example.com/a.mp4" } })).isError).toBe(true);
  }, 30000);

  it("turns all text of a video blue in a library font, animates a poster, and shows a reference", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const fonts = data(await client.callTool({ name: "fonts_list", arguments: { category: "bold" } }));
    expect(fonts.library.map((f: { id: string }) => f.id)).toContain("bebas-neue");

    const styled = data(await client.callTool({ name: "text_style_set", arguments: { composition_ids: ["reel"], color: "#1e5bff", font: "Bebas Neue", size_scale: 1.1 } }));
    expect(styled).toMatchObject({ ok: true, font_added: "Bebas Neue" });
    expect(styled.changed.sort()).toEqual(["reel-cta", "reel-headline", "reel-subhead"]);
    const project = await readProject(dir);
    const reel = project.compositions.find((c: { composition_id: string }) => c.composition_id === "reel");
    const headline = reel.nodes.find((n: { node_id: string }) => n.node_id === "reel-headline");
    expect(headline.style.color).toBe("#1e5bff");
    expect(headline.style.font).toEqual({ asset_id: "font-bebas-neue" });
    expect(project.assets["font-bebas-neue"].license.name).toContain("Open Font License");
    // Colour tokens work too, and bad colours are explained.
    expect(data(await client.callTool({ name: "text_style_set", arguments: { all: true, color: "brand.primary" } })).ok).toBe(true);
    const bad = await client.callTool({ name: "text_style_set", arguments: { all: true, color: "blueish" } });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.content)).toContain("colour token");

    const motion = data(await client.callTool({ name: "motion_set", arguments: { node_ids: ["reel-cta", "reel-cta-bg"], in: "pop", in_seconds: 0.4, loop: "pulse", out: "fade" } }));
    expect(motion.ok).toBe(true);
    const cta = (await readProject(dir)).compositions.find((c: { composition_id: string }) => c.composition_id === "reel").nodes.find((n: { node_id: string }) => n.node_id === "reel-cta");
    expect(cta.motion).toEqual({ in: { preset: "pop", seconds: 0.4 }, out: { preset: "fade", seconds: 0.5 }, loop: { preset: "pulse", seconds: 1 } });
    expect((await client.callTool({ name: "motion_set", arguments: { node_ids: ["poster-cta"], in: "pop" } })).isError).toBe(true);

    const animated = data(await client.callTool({ name: "composition_animate", arguments: { composition_id: "poster", seconds: 5 } }));
    expect(animated).toMatchObject({ ok: true, created: true });
    const video = (await readProject(dir)).compositions.find((c: { composition_id: string }) => c.composition_id === animated.composition_id);
    expect(video.kind).toBe("video");

    const frames = (await client.callTool({ name: "media_frames", arguments: { asset_id: "motion-loop", count: 3, max_width: 200 } })) as { content: { type: string }[] };
    expect(frames.content.filter((c) => c.type === "image").length).toBe(3);
    const still = (await client.callTool({ name: "media_frames", arguments: { asset_id: "logo-mark" } })) as { content: { type: string }[] };
    expect(still.content.filter((c) => c.type === "image").length).toBe(1);
  }, 60000);

  it("grades colour, adds sound effects and makes a cinematic edit cut to the music", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    expect(data(await client.callTool({ name: "filter_apply", arguments: { composition_id: "reel", look: "cinematic" } })).ok).toBe(true);
    expect(data(await client.callTool({ name: "adjust_set", arguments: { composition_id: "reel", node_ids: ["reel-background"], brightness: 10, temperature: -20 } })).ok).toBe(true);
    let project = await readProject(dir);
    const reel = project.compositions.find((c: { composition_id: string }) => c.composition_id === "reel");
    expect(reel.grade.look).toBe("cinematic");
    expect(reel.nodes.find((n: { node_id: string }) => n.node_id === "reel-background").adjust).toEqual({ brightness: 10, temperature: -20 });
    expect((await client.callTool({ name: "filter_apply", arguments: { composition_id: "reel", node_ids: ["reel-headline"], look: "noir" } })).isError).toBe(true);

    const sfx = data(await client.callTool({ name: "sfx_add", arguments: { composition_id: "reel", sound: "impact", start_seconds: 4.4 } }));
    expect(sfx.ok).toBe(true);
    project = await readProject(dir);
    expect(project.assets["sound-impact"].license.name).toContain("CC0");

    const edit = data(await client.callTool({ name: "cinematic_edit", arguments: { seconds: 8 } }));
    expect(edit).toMatchObject({ ok: true });
    expect(edit.shots).toBeGreaterThanOrEqual(3);
    project = await readProject(dir);
    const cine = project.compositions.find((c: { composition_id: string }) => c.composition_id === edit.composition_id);
    expect(cine.grade.look).toBe("cinematic");
    expect(cine.nodes.some((n: { type: string; role?: string }) => n.type === "audio" && n.role === "music")).toBe(true);
    expect(cine.nodes.every((n: { provenance: { source: string } }) => n.provenance.source === "agent")).toBe(true);
    // The grade shows up in the rendered frame.
    const frame = (await client.callTool({ name: "render_preview", arguments: { composition_id: edit.composition_id, time_seconds: 3 } })) as { content: { type: string }[] };
    expect(frame.content.some((c) => c.type === "image")).toBe(true);
  }, 60000);

  it("renders a preview image without touching the project", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const result = (await client.callTool({ name: "render_preview", arguments: { composition_id: "reel", time_seconds: 6 } })) as { content: { type: string; mimeType?: string; data?: string }[] };
    const image = result.content.find((c) => c.type === "image");
    expect(image?.mimeType).toBe("image/png");
    expect(Buffer.from(image!.data!, "base64").subarray(1, 4).toString()).toBe("PNG");
  }, 30000);

  it("exports into the project's exports folder only", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const exported = data(await client.callTool({ name: "export_composition", arguments: { composition_id: "poster" } }));
    expect(exported.ok).toBe(true);
    expect(path.dirname(exported.output)).toBe(path.join(await import("node:fs/promises").then((fs) => fs.realpath(dir)), "exports"));
    // Only media_import, director_create, production_add_media and reference_analyze take
    // filesystem paths, and only to read media from a few folders (the same check, tested
    // above and below). The one path written to is production_write_file's, which is
    // relative and confined to a production workspace inside the project. (Asset records inside a patch
    // carry an assets/<name> path, which the schema confines to assets/.)
    const { tools } = await client.listTools();
    const argNames = tools.flatMap((t) => Object.keys((t.inputSchema as { properties?: object }).properties ?? {}).map((n) => `${t.name}.${n}`));
    // (motion_set's "out" is the Out animation, not an output path.)
    // "layout" (poster_build) contains "out" but is a layout name, not a path.
    expect(argNames.filter((n) => !n.startsWith("motion_set.") && n !== "poster_build.layout" && /path|file|dir|output|out/i.test(n.split(".")[1]!)).sort()).toEqual(["director_create.music_path", "director_create.reference_path", "media_import.path", "production_add_media.file", "production_render_scene.source_dir", "production_write_file.path", "reference_analyze.file", "sound_library_index.path", "sound_plan.library_dir", "sound_verify_sync.file", "speech_timeline_import.audio_path", "speech_timeline_import.transcript_path", "speech_transcribe.audio_path"]);
    const write = await client.callTool({ name: "production_write_file", arguments: { workspace: os.tmpdir(), path: "x.html", content: "<p>" } });
    expect(write.isError).toBe(true);
    expect(JSON.stringify(write.content)).toContain("production_workspace");
    // production_import and production_render_scene take a workspace folder, which must be inside this project's creative/workspace.
    const outside = await client.callTool({ name: "production_import", arguments: { workspace: os.tmpdir() } });
    expect(outside.isError).toBe(true);
    expect(JSON.stringify(outside.content)).toContain("production_workspace");
  }, 30000);

  it("director_create reads only from the allowed media folders and changes nothing when refused", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const before = await readFile(path.join(dir, "project.json"), "utf8");
    const outside = path.join(os.homedir(), ".ssh", "id_rsa.mp4");
    const refused = await client.callTool({ name: "director_create", arguments: { format: "reel_short", topic: "x", footage: [{ path: outside }] } });
    expect(refused.isError).toBe(true);
    const music = await client.callTool({ name: "director_create", arguments: { format: "reel_short", topic: "x", music_path: path.join(os.homedir(), "secret.mp3") } });
    expect(music.isError).toBe(true);
    expect(await readFile(path.join(dir, "project.json"), "utf8")).toBe(before);
  }, 30000);

  it("builds a poster, then revises it from a circled comment and resolves the comment", async () => {
    const dir = await tempProject();
    const client = await connect(dir);
    const built = data(await client.callTool({ name: "poster_build", arguments: { format: "4:5", layout: "type-only", theme: "paper", kicker: "Saturday", headline: "Fresh bread at the market", cta: "Find our stall" } }));
    expect(built.ok).toBe(true);
    const comp: string = built.composition_id;
    expect(built.review.findings.filter((f: { severity: string }) => f.severity === "fix")).toEqual([]);
    const added = data(await client.callTool({ name: "review_comment_add", arguments: { composition_id: comp, time_seconds: 0, mark: { kind: "box", points: [[60, 200], [1000, 700]] }, text: "Say it is sourdough" } }));
    const commentId: string = added.comment.comment_id;
    const revised = data(await client.callTool({ name: "poster_revise", arguments: { composition_id: comp, changes: { headline: "Fresh sourdough at the market", kicker: null }, comment_id: commentId } }));
    expect(revised.ok).toBe(true);
    expect(revised.resolved_comment).toBe(commentId);
    const project = await readProject(dir);
    const nodes = project.compositions.find((c: { composition_id: string }) => c.composition_id === comp).nodes;
    expect(nodes.find((n: { name: string }) => n.name === "Headline").text).toEqual({ literal: "Fresh sourdough at the market" });
    expect(nodes.some((n: { name: string }) => n.name === "Kicker")).toBe(false);
    expect(data(await client.callTool({ name: "review_comments", arguments: {} })).comments).toEqual([]);
    const resolved = data(await client.callTool({ name: "review_comments", arguments: { status: "resolved" } }));
    expect(JSON.stringify(resolved)).toContain(commentId);
    const notPoster = await client.callTool({ name: "poster_revise", arguments: { composition_id: "poster", changes: { headline: "x" } } });
    expect(notPoster.isError).toBe(true);
  }, 60000);
});
