import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MOTION_KIT_DIR, copyKitFonts, copyMotionKit, motionKitCatalog } from "../src/motion-kit.ts";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
async function tmp() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ls-motion-kit-"));
  dirs.push(dir);
  return dir;
}

/** Evaluates motion.js without a DOM (the kit touches the document only when a scene or component runs). */
async function loadKit() {
  const src = await readFile(path.join(MOTION_KIT_DIR, "motion.js"), "utf8");
  const win: Record<string, any> = { location: { hash: `#params=${encodeURIComponent(JSON.stringify({ accent: "#ff0000" }))}`, search: "" }, LSM_DEFAULTS: { accent: "#00ff00", title: "Hi" } };
  new Function("window", src)(win);
  return win.LSM;
}

describe("motion kit v2", () => {
  it("copies motion.js and motion.css, and refuses to overwrite a different file unless forced", async () => {
    const dir = await tmp();
    const first = await copyMotionKit(dir);
    expect(first.written.map((f) => path.basename(f)).sort()).toEqual(["motion.css", "motion.js"]);
    expect(await readFile(first.js, "utf8")).toBe(await readFile(path.join(MOTION_KIT_DIR, "motion.js"), "utf8"));
    expect((await copyMotionKit(dir)).written).toEqual([]);
    await writeFile(first.css, "/* edited */");
    await expect(copyMotionKit(dir)).rejects.toThrow(/differs/);
    expect(await readFile(first.css, "utf8")).toBe("/* edited */");
    expect((await copyMotionKit(dir, { force: true })).written).toEqual([first.css]);
  });

  it("has a catalog whose every component function exists as LSM.<fn> in motion.js", async () => {
    const catalog = motionKitCatalog();
    expect(catalog.format).toBe("layerstage.motion-kit");
    expect(catalog.version).toBe(2);
    expect(catalog.components.length).toBeGreaterThanOrEqual(22);
    const src = await readFile(path.join(MOTION_KIT_DIR, "motion.js"), "utf8");
    const LSM = await loadKit();
    for (const c of catalog.components) {
      expect(c.id && c.description && c.good_for.length && Array.isArray(c.params)).toBeTruthy();
      expect(src).toContain(`LSM.${c.fn} =`);
      expect(typeof LSM[c.fn]).toBe("function");
    }
    for (const kind of catalog.transitions) expect(src).toContain(`"${kind}"`);
    for (const e of catalog.easing) expect(LSM.easeFn(e.split("(")[0])).toBeTypeOf("function");
    expect(new Set(catalog.components.map((c) => c.fn)).size).toBe(catalog.components.length);
  });

  it("uses no clock, unseeded randomness or CSS animation", async () => {
    const js = await readFile(path.join(MOTION_KIT_DIR, "motion.js"), "utf8");
    const css = await readFile(path.join(MOTION_KIT_DIR, "motion.css"), "utf8");
    expect(js).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|requestAnimationFrame|setTimeout|setInterval/);
    expect(css).not.toMatch(/@keyframes/);
    expect(css.replace(/transition: none !important|animation: none !important/g, "")).not.toMatch(/\b(transition|animation)\s*:/);
  });

  it("merges parameters and evaluates easing and the timeline as pure functions of t", async () => {
    const LSM = await loadKit();
    expect(LSM.p("accent", "x")).toBe("#ff0000");
    expect(LSM.p("title", "x")).toBe("Hi");
    expect(LSM.p("missing", 3)).toBe(3);
    const a = LSM.rng(42);
    const b = LSM.rng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(LSM.mix("#000000", "#ffffff", 0.5)).toBe("rgba(128, 128, 128, 1)");
    for (const name of ["linear", "cubicOut", "expoInOut", "back(2)", "elastic", "spring(170,12)", "steps(4)", "cubicBezier(.2,.8,.2,1)", "circInOut"]) {
      const f = LSM.easeFn(name);
      expect(f(0)).toBeCloseTo(0, 6);
      expect(f(1)).toBeCloseTo(1, 6);
    }
    expect(LSM.easeFn("cubicBezier(0.42,0,0.58,1)")(0.5)).toBeCloseTo(0.5, 4);
    const bouncy = LSM.easeFn("spring(170,8)");
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => bouncy(i / 50)))).toBeGreaterThan(1.05);
    expect(LSM.noise(1.37, 3)).toBe(LSM.noise(1.37, 3));

    const obj = { x: 0, opacity: 1 };
    const tl = LSM.timeline({ duration: 4 });
    tl.to(obj, { start: 1, dur: 1, ease: "linear", from: { x: 0 }, to: { x: 100 } });
    tl.to(obj, { start: 1.5, dur: 1, ease: "linear", to: { x: 0 } });
    tl.set(obj, 3, { opacity: 0 });
    tl.keys(obj, "y", [[0, 10], [2, 30, "linear"]]);
    const at = (t: number) => (tl.seek(t), { ...obj });
    expect(at(0.5)).toMatchObject({ x: 0, opacity: 1, y: 15 });
    expect(at(1.25).x).toBeCloseTo(25);
    expect(at(2).x).toBeCloseTo(25);
    expect(at(3.5)).toMatchObject({ x: 0, opacity: 0, y: 30 });
    const forward = [0.3, 1.2, 1.9, 2.7].map((t) => at(t));
    const backward = [2.7, 1.9, 1.2, 0.3].map((t) => at(t)).reverse();
    expect(backward).toEqual(forward);
    expect(LSM.formatNumber(1234567.891, "$0,0.0M")).toBe("$1,234,567.9M");
    expect(LSM.formatNumber(42.4, "0%")).toBe("42%");
  });

  it("copies library fonts with their licences", async () => {
    const dir = await tmp();
    const fonts = await copyKitFonts(dir, ["space-grotesk-bold.ttf", "dm-sans-bold"]);
    expect(fonts).toEqual([
      { family: "Space Grotesk", url: "fonts/space-grotesk-bold.ttf", weight: 700 },
      { family: "DM Sans", url: "fonts/dm-sans-bold.ttf", weight: 700 },
    ]);
    expect(existsSync(path.join(dir, "fonts", "space-grotesk-bold.ttf"))).toBe(true);
    expect(await readFile(path.join(dir, "fonts", "space-grotesk-OFL.txt"), "utf8")).toMatch(/OPEN FONT LICENSE/i);
    await expect(copyKitFonts(dir, ["../../etc/passwd"])).rejects.toThrow(/not in the font library/);
  });

  it("keeps the demo's copy of the kit in step with the kit", async () => {
    const demo = path.join(MOTION_KIT_DIR, "demo");
    for (const name of ["motion.js", "motion.css"]) {
      if (!existsSync(path.join(demo, name))) continue;
      expect(await readFile(path.join(demo, name), "utf8")).toBe(await readFile(path.join(MOTION_KIT_DIR, name), "utf8"));
    }
  });
});
