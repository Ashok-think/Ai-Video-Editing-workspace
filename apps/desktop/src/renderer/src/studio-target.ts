import type { NewProjectFormat } from "../../shared/api.ts";

export function preferredRatio(kind: "video" | "image"): NewProjectFormat {
  const value = localStorage.getItem("layerstage.ratio." + kind);
  return value === "9:16" || value === "4:5" || value === "1:1" || value === "16:9" ? value : kind === "video" ? "16:9" : "4:5";
}

export function targetSeconds(prompt: string) {
  const match = /\b(\d+(?:\.\d+)?)\s*[-?]?\s*(minutes?|mins?|seconds?|secs?|s)\b/i.exec(prompt);
  if (match) return Math.min(600, Math.max(1, Math.round(Number(match[1]) * (/^m/i.test(match[2]!) ? 60 : 1))));
  return Math.min(180, Math.max(15, Math.ceil(prompt.trim().split(/\s+/).length / 2.4 / 5) * 5));
}
