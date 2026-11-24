/**
 * MCP tools for motion kit v2 (window.LSM), the deterministic HTML motion vocabulary for creative scenes.
 *
 *   motion_kit          the catalog: components, parameters, easing names, transitions
 *   motion_kit_install  copy motion.js, motion.css and library fonts into a production scene folder
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { copyKitFonts, copyMotionKit, motionKitCatalog, resolveInside, type ProjectStore } from "@layerstage/engine";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const json = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
  }
}

export const MOTION_INSTRUCTIONS = `
Motion kit v2 for HTML scenes: call motion_kit for the components (kinetic text, 3D cards, device frames, cursor clicks, typing, waveforms, mask reveals, whip/zoom/iris transitions, a virtual camera with punch-ins, callouts, reframe, cutout, word-timed caption lines, beat pulses), then motion_kit_install to copy the kit and fonts into scenes/<id>/ of a production workspace. In index.html load motion.css and motion.js, then call LSM.scene({ duration, fonts, images, build(tl, stage) { ... } }); it sets window.layerstage for the renderer. Time every hit from the speech timeline and beat clock (speech_semantic, subshot_plan), not by eye. All motion is computed from t: no CSS animations, Date or unseeded random.`;

export interface MotionToolContext {
  current: () => Promise<ProjectStore>;
}

const Id = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);

export function registerMotionTools(server: McpServer, ctx: MotionToolContext): void {
  server.registerTool(
    "motion_kit",
    {
      description: "Motion kit v2 catalog: every component (function name, what it is good for, parameters with defaults), the easing names and the transition kinds. Use with motion_kit_install.",
      inputSchema: { component: z.string().max(60).optional().describe("Only this component id or function name, with full parameter notes") },
    },
    async ({ component }) =>
      guard(async () => {
        const catalog = motionKitCatalog();
        if (component) {
          const c = catalog.components.find((x) => x.id === component || x.fn === component);
          if (!c) return json({ ok: false, error: `No component "${component}". Components: ${catalog.components.map((x) => x.fn).join(", ")}` }, true);
          return json({ ok: true, component: c });
        }
        return json({
          ok: true,
          usage: "LSM.scene({ duration, fonts: [{ family, url, weight }], images: [urls], build(tl, stage) { LSM.kineticText(tl, stage, {...}); ... } })",
          components: catalog.components.map((c) => ({ fn: `LSM.${c.fn}`, description: c.description, good_for: c.good_for, params: c.params.map((p) => p.key) })),
          easing: catalog.easing,
          transitions: catalog.transitions,
        });
      }),
  );

  server.registerTool(
    "motion_kit_install",
    {
      description: "Copy the motion kit (motion.js, motion.css) and optional library fonts into scenes/<scene_id>/ of a production workspace (creative/workspace/<job_id>). Returns the tags to put in index.html and the font entries for LSM.scene.",
      inputSchema: {
        job_id: z.string().regex(/^(pro|job)-[a-z0-9-]{4,60}$/).describe("Production workspace folder name under creative/workspace"),
        scene_id: Id,
        fonts: z.array(z.string().max(80)).max(6).optional().describe('Library font files or ids, e.g. "space-grotesk-bold.ttf"'),
        force: z.boolean().optional().describe("Overwrite a changed motion.js or motion.css"),
      },
    },
    async ({ job_id, scene_id, fonts, force }) =>
      guard(async () => {
        const store = await ctx.current();
        const sceneDir = await resolveInside(store.dir, `creative/workspace/${job_id}/scenes/${scene_id}`);
        const kit = await copyMotionKit(sceneDir, { force });
        const fontEntries = fonts?.length ? await copyKitFonts(sceneDir, fonts) : [];
        return json({
          ok: true,
          scene_dir: sceneDir,
          written: kit.written,
          head: '<link rel="stylesheet" href="motion.css"><script src="motion.js"></script>',
          fonts: fontEntries,
        });
      }),
  );
}
