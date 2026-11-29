import { describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import { sceneRecipes, recipeDetails, recipeSource, type RecipeId } from "../src/scene-recipes.ts";

function runRecipe(id: RecipeId, params: Record<string, unknown>) {
  const html = recipeSource(id, 1080, 1920);
  const source = html.match(/<script>([\s\S]*)<\/script>/)![1]!;
  const nodes = new Map<string, { tagName: string; textContent: string; style: Record<string, string>; attributes: Record<string, string>; setAttribute(key: string, value: string): void }>();
  const node = (id: string) => {
    let found = nodes.get(id);
    if (!found) {
      found = { tagName: "path", textContent: "", style: {}, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } };
      nodes.set(id, found);
    }
    return found;
  };
  const window = {} as { layerstage: { seek(t: number): void } };
  runInNewContext(source, {
    window, URLSearchParams, location: { hash: "#params=" + encodeURIComponent(JSON.stringify(params)) },
    document: { fonts: { ready: Promise.resolve() }, querySelector: node, getElementById: node },
  });
  return { html, window, node, picture: () => JSON.stringify([...nodes]) };
}

describe("original source recipes", () => {
  for (const id of Object.keys(sceneRecipes) as RecipeId[]) {
    it("seeks " + id + " deterministically with editable copy", () => {
      const scene = runRecipe(id, { headline: "Test title" });
      expect(scene.node("h1").textContent).toBe("Test title");
      scene.window.layerstage.seek(0.9); const first = scene.picture();
      scene.window.layerstage.seek(0.1); scene.window.layerstage.seek(0.9);
      expect(scene.picture()).toBe(first);
    });
  }

  it("exposes editable data without inventing default measurements", () => {
    const details = recipeDetails("data");
    for (const key of ["data_labels", "data_values", "unit"]) {
      expect(details.editable).toContain(key);
      expect(details.parameters.find((parameter) => parameter.key === key)?.default).toBe("");
    }
    const scene = runRecipe("data", {});
    scene.window.layerstage.seek(1);
    expect(scene.node("chart-message").textContent).toBe("Add chart labels and values");
    expect(scene.node("bar-0").attributes.visibility).toBe("hidden");
    expect(scene.node("chart-baseline").attributes.visibility).toBe("hidden");
    expect(scene.html).toContain('data-layerstage-id="bar-value-0" data-layerstage-param="data_values"');
    expect(scene.html).toContain('data-layerstage-id="headline"');
  });

  it("draws real proportional values, labels and units in any seek order", () => {
    const scene = runRecipe("data", { data_labels: "First | Second | Third", data_values: "25, 50, 100", unit: "%" });
    scene.window.layerstage.seek(1);
    expect([0, 1, 2].map((index) => Number(scene.node(`bar-shape-${index}`).attributes.height))).toEqual([85, 170, 340]);
    expect(scene.node("bar-label-1-0").textContent).toBe("Second");
    expect(scene.node("bar-value-1").textContent).toBe("50");
    expect(scene.node("chart-unit").textContent).toBe("%");
    expect(scene.node("bar-3").attributes.visibility).toBe("hidden");
    const final = scene.picture();
    scene.window.layerstage.seek(0);
    expect(scene.node("bar-shape-2").attributes.height).toBe("0");
    scene.window.layerstage.seek(1);
    expect(scene.picture()).toBe(final);
  });

  it("uses one zero baseline for positive, negative and zero values", () => {
    const scene = runRecipe("data", { data_labels: "Loss|Flat|Gain", data_values: "-25,0,75" });
    scene.window.layerstage.seek(1);
    const loss = scene.node("bar-shape-0").attributes;
    const gain = scene.node("bar-shape-2").attributes;
    expect(Number(loss.height)).toBeCloseTo(85);
    expect(Number(gain.height)).toBeCloseTo(255);
    expect(Number(loss.y)).toBeCloseTo(Number(gain.y) + Number(gain.height));
    expect(scene.node("bar-shape-1").attributes.height).toBe("0");
    expect(scene.node("bar-value-0").textContent).toBe("-25");
  });

  it("keeps extreme finite data and all-zero data drawable", () => {
    for (const data_values of ["-1e308,1e308", "0,0"]) {
      const scene = runRecipe("data", { data_labels: "One|Two", data_values });
      scene.window.layerstage.seek(1);
      for (const index of [0, 1]) {
        const shape = scene.node(`bar-shape-${index}`).attributes;
        for (const attribute of ["x", "y", "width", "height"]) expect(Number.isFinite(Number(shape[attribute]))).toBe(true);
      }
      expect(scene.node("chart-message").textContent).toBe("");
    }
  });

  it("retains every long label within four lines at the maximum bar count", () => {
    const label = "abcdefghi abcdefghi abcdefgh";
    const scene = runRecipe("data", { data_labels: Array(8).fill(label).join("|"), data_values: "1,2,3,4,5,6,7,8" });
    const drawn = Array.from({ length: 4 }, (_, line) => scene.node(`bar-label-7-${line}`).textContent).join("").replace(/\s/g, "");
    expect(drawn).toBe(label.replace(/\s/g, ""));
  });

  it("shows invalid data clearly and keeps labels as text", () => {
    for (const params of [
      { data_labels: "One|Two", data_values: "10" },
      { data_labels: "One", data_values: "NaN" },
      { data_labels: "One", data_values: "Infinity" },
      { data_labels: "One", data_values: "" },
      { data_labels: "One", data_values: "0x20" },
      { data_labels: Array(9).fill("Label").join("|"), data_values: Array(9).fill(1).join(",") },
    ]) {
      const scene = runRecipe("data", params);
      scene.window.layerstage.seek(1);
      expect(scene.node("chart-message").textContent).toBe("Check chart labels and numeric values");
      expect(scene.node("bar-0").attributes.visibility).toBe("hidden");
    }
    const scene = runRecipe("data", { data_labels: "<img onerror=bad>", data_values: "12.5" });
    expect(scene.node("bar-label-0-0").textContent).toBe("<img onerror=bad>");
    expect(scene.node("bar-value-0").textContent).toBe("12.5");
  });
});
