import type { NewProjectFormat } from "../../shared/api.ts";

export function preferredRatio(kind: "video" | "image"): NewProjectFormat {
  const value = localStorage.getItem("layerstage.ratio." + kind);
  return value === "9:16" || value === "4:5" || value === "1:1" || value === "16:9" ? value : kind === "video" ? "16:9" : "4:5";
}

export function requestedSeconds(prompt: string): number | undefined {
  const duration = /(?:\b(?:target\s+)?duration\s*\**\s*:\s*\**|\b(?:exactly|make it|run(?:time)? of|length of)\s+)\s*(\d+(?:\.\d+)?)\s*[-\u2013\u2014]?\s*(minutes?|mins?|seconds?|secs?|s)\b/i;
  const size = /\b(\d+(?:\.\d+)?)\s*[-\u2013\u2014]\s*(minutes?|mins?|seconds?|secs?)\b(?:\s+(?:[\p{L}-]+\s+){0,5}(?:video|film|reel|trailer|spot|promo|short|teaser|edit|clip|cut)\b|(?=\s+(?:with|in|on|about)\b))/iu;
  const loose = /\b(\d+(?:\.\d+)?)\s*[-\u2013\u2014]?\s*(minutes?|mins?|seconds?|secs?)\b/i;
  const match = duration.exec(prompt) ?? size.exec(prompt) ?? loose.exec(prompt.split(/\r?\n\s*\r?\n/, 1)[0] ?? "");
  if (!match) return undefined;
  return Math.min(600, Math.max(1, Math.round(Number(match[1]) * (/^m/i.test(match[2]!) ? 60 : 1))));
}

export function requestedRatio(prompt: string): NewProjectFormat | undefined {
  const ratio = /(?<![:\d])(16:9|9:16|1:1|4:5)(?![:\d])/.exec(prompt)?.[1] as NewProjectFormat | undefined;
  return ratio ?? (/\b(?:landscape|widescreen)\b/i.test(prompt) ? "16:9"
    : /\b(?:square)\s+(?:video|poster|image|format|frame)|\bsquare\s*$/i.test(prompt) ? "1:1"
    : /\b(?:vertical|portrait)\b/i.test(prompt) ? "9:16" : undefined);
}

export function targetSeconds(prompt: string) {
  return requestedSeconds(prompt) ?? Math.min(180, Math.max(15, Math.ceil(prompt.trim().split(/\s+/).length / 2.4 / 5) * 5));
}
