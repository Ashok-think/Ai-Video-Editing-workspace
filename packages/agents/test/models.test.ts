import { expect, it } from "vitest";
import { checkSelection, choices, configSelect, currentSelection, readSelection } from "../src/models.ts";
import type { SessionConfigOption } from "@agentclientprotocol/sdk";
import type { ModelCatalog } from "../src/types.ts";

it("keeps provider ranking, group choices and the confirmed value", () => {
  const options: SessionConfigOption[] = [{
    id: "provider-model", name: "Model", type: "select", category: "model", currentValue: "z",
    options: [{ group: "recommended", name: "Recommended", options: [{ value: "z", name: "Zeta" }, { value: "a", name: "Alpha" }] },
      { group: "more", name: "More", options: [{ value: "z", name: "Duplicate" }] }],
  }];
  expect(choices(configSelect(options, "model"))).toEqual([{ id: "z", name: "Zeta" }, { id: "a", name: "Alpha" }]);
  expect(currentSelection(options)).toEqual({ model: "z" });
});

it("validates each model's own efforts and keeps provider default usable if discovery fails", () => {
  const catalog: ModelCatalog = {
    status: "ready", defaults: { model: "fast", effort: "low" },
    models: [{ id: "fast", name: "Fast", efforts: [{ id: "low", name: "Low" }] }, { id: "deep", name: "Deep", efforts: [{ id: "high", name: "High" }] }],
  };
  expect(() => checkSelection(catalog, { model: "deep", effort: "high" })).not.toThrow();
  expect(() => checkSelection(catalog, { effort: "high" })).toThrow(/Fast does not offer/);
  expect(() => checkSelection(catalog, { model: "removed" })).toThrow(/no longer lists/);
  for (const status of ["unsupported", "disconnected", "authentication", "error"] as const) {
    expect(() => checkSelection({ status, message: "No catalog." }, {})).not.toThrow();
    expect(() => checkSelection({ status, message: "No catalog." }, { model: "fast" })).toThrow("No catalog.");
  }
  expect(() => readSelection({ model: ["fast"] })).toThrow(/Invalid model selection/);
});
