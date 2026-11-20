import type { SessionConfigOption } from "@agentclientprotocol/sdk";
import type { ModelCatalog, ModelOption, ModelSelection } from "./types.ts";

export function configSelect(options: SessionConfigOption[], category: "model" | "thought_level") {
  return options.find((option) => option.type === "select" && option.category === category);
}

export function choices(option: ReturnType<typeof configSelect>): ModelOption[] {
  if (!option || option.type !== "select") return [];
  const entries = option.options.flatMap((entry) => "options" in entry ? entry.options : [entry]);
  // Retain the provider ranking and group order.
  const seen = new Set<string>();
  const result: ModelOption[] = [];
  for (const { value, name, description } of entries) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push({ id: value, name: name || value, ...(description ? { description } : {}) });
  }
  return result;
}

export function currentSelection(options: SessionConfigOption[]): ModelSelection {
  const model = configSelect(options, "model");
  const effort = configSelect(options, "thought_level");
  return {
    ...(model?.type === "select" ? { model: model.currentValue } : {}),
    ...(effort?.type === "select" ? { effort: effort.currentValue } : {}),
  };
}

export function checkSelection(catalog: ModelCatalog, selection: ModelSelection) {
  if (!selection.model && !selection.effort) return;
  if (catalog.status !== "ready") throw new Error(catalog.message);
  const id = selection.model ?? catalog.defaults.model;
  const model = catalog.models.find((entry) => entry.id === id);
  if (!model) throw new Error(`Codex no longer lists model "${id ?? ""}". Refresh models or choose Provider default.`);
  if (selection.effort && !model.efforts.some((entry) => entry.id === selection.effort)) {
    throw new Error(`${model.name} does not offer reasoning effort "${selection.effort}". Choose an effort it lists or use Provider default.`);
  }
}

export function readSelection(value: unknown): ModelSelection {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid model selection");
  const result: ModelSelection = {};
  for (const key of ["model", "effort"] as const) {
    const field = (value as Record<string, unknown>)[key];
    if (field === undefined) continue;
    if (typeof field !== "string" || !field.trim() || field.length > 200 || /[\x00-\x1f]/.test(field)) throw new Error("Invalid model selection");
    result[key] = field;
  }
  return result;
}
