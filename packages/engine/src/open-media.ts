/**
 * Open-licence photos for posters, thumbnails and B-roll, from three sources that need no key:
 * Openverse (openly licensed works indexed from many hosts), Wikimedia Commons and the NASA Image and
 * Video Library.
 *
 * - Only licences that allow commercial use and changes are returned: CC0, the public domain mark,
 *   NASA's public-domain imagery and CC BY (CC BY-SA only when asked, because ShareAlike can bind the
 *   finished work). NC and ND licences are dropped.
 * - Logos, insignia, seals, icons and clipart are skipped (NASA's insignia is protected).
 * - Openverse does not verify licences, so every result says where to confirm it (landing_url).
 * - fetchOpenMedia never downloads a URL an agent supplies: it re-resolves the result id through the
 *   source's own API, then downloads that file (https only, public hosts, size-capped, JPEG/PNG), imports it
 *   with its licence and records full provenance in creative/media-provenance.json.
 */
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Canvas, loadImage } from "@napi-rs/canvas";
import { importMediaFile } from "./import.ts";
import { resolveInside } from "./paths.ts";
import type { ProjectStore } from "./store.ts";

export type OpenMediaSource = "openverse" | "commons" | "nasa";
export const OPEN_MEDIA_SOURCES: OpenMediaSource[] = ["openverse", "commons", "nasa"];
const USER_AGENT = "LayerStage/4.5 (local desktop video and poster editor; https://github.com/Ashok-think/Ai-Video-Editing-workspace)";
const MAX_BYTES = 30 * 1024 * 1024;

export interface OpenLicence {
  /** cc0, pdm, nasa-pd, by, by-sa */
  code: "cc0" | "pdm" | "nasa-pd" | "by" | "by-sa";
  name: string;
  url?: string;
  /** Whether the credit line must be shown with the work. */
  attribution_required: boolean;
}

export interface OpenMediaResult {
  /** "openverse:<uuid>", "commons:<File:title>" or "nasa:<nasa_id>"; pass it to fetchOpenMedia. */
  id: string;
  source: OpenMediaSource;
  title: string;
  creator: string;
  licence: OpenLicence;
  /** Ready-made credit line, e.g. 'Photo: Gael Varoquaux, CC BY 2.0 (via Openverse)'. */
  credit: string;
  landing_url: string;
  thumb_url?: string;
  width: number;
  height: number;
  orientation: "portrait" | "landscape" | "square";
  tags: string[];
  notes: string[];
}

export interface OpenMediaSearchOptions {
  sources?: OpenMediaSource[];
  orientation?: "portrait" | "landscape" | "square";
  /** Smallest acceptable long side in pixels (default 1000). */
  minSize?: number;
  /** Also return CC BY-SA works (ShareAlike may apply to what you make with them). Default false. */
  allowShareAlike?: boolean;
  /** Per source (default 12, at most 30). */
  limit?: number;
  fetch?: typeof fetch;
}

const NOT_PHOTOS = /\b(logo|logotype|insignia|emblem|seal|icon|wordmark|meatball|clip ?art|vector|diagram|map of|coat of arms|flag of|screenshot|chart|infographic|signature)\b/i;
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
const orient = (w: number, h: number): OpenMediaResult["orientation"] => (w / h > 1.15 ? "landscape" : h / w > 1.15 ? "portrait" : "square");

async function getJson(url: string, f: typeof fetch): Promise<unknown> {
  const r = await f(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

/** Licence from Openverse's codes, or undefined when it does not allow commercial use and changes. */
export function openverseLicence(code: string, version: string | undefined, url: string | undefined, allowSA: boolean): OpenLicence | undefined {
  const c = code.toLowerCase();
  const v = version ? ` ${version}` : "";
  if (c === "cc0") return { code: "cc0", name: `CC0${v}`, ...(url ? { url } : {}), attribution_required: false };
  if (c === "pdm") return { code: "pdm", name: `Public Domain Mark${v}`, ...(url ? { url } : {}), attribution_required: false };
  if (c === "by") return { code: "by", name: `CC BY${v}`, ...(url ? { url } : {}), attribution_required: true };
  if (c === "by-sa" && allowSA) return { code: "by-sa", name: `CC BY-SA${v}`, ...(url ? { url } : {}), attribution_required: true };
  return undefined;
}

/** Licence from a Commons LicenseShortName ("CC BY 4.0", "CC BY-SA 3.0", "CC0", "Public domain"). */
export function commonsLicence(short: string, url: string | undefined, allowSA: boolean): OpenLicence | undefined {
  const s = short.trim();
  if (/\b(nc|nd)\b|non-?commercial|no ?deriv/i.test(s)) return undefined;
  if (/^cc0/i.test(s)) return { code: "cc0", name: s, ...(url ? { url } : {}), attribution_required: false };
  if (/^public domain|^pd\b|^pdm/i.test(s)) return { code: "pdm", name: s, ...(url ? { url } : {}), attribution_required: false };
  if (/^cc[ -]by[ -]sa/i.test(s)) return allowSA ? { code: "by-sa", name: s, ...(url ? { url } : {}), attribution_required: true } : undefined;
  if (/^cc[ -]by\b/i.test(s)) return { code: "by", name: s, ...(url ? { url } : {}), attribution_required: true };
  return undefined;
}

interface Internal extends OpenMediaResult {
  /** The file to download (resolved from the API, never from the agent). */
  download_url: string;
}

const credit = (creator: string, licence: OpenLicence, via: string) => `Photo: ${creator || "unknown"}${licence.code === "nasa-pd" ? "" : `, ${licence.name}`} (via ${via})`;

async function openverse(query: string, o: Required<Pick<OpenMediaSearchOptions, "limit" | "allowShareAlike">> & OpenMediaSearchOptions, f: typeof fetch): Promise<Internal[]> {
  const params = new URLSearchParams({ q: query, license_type: "commercial,modification", page_size: String(o.limit), mature: "false" });
  if (o.orientation === "landscape") params.set("aspect_ratio", "wide");
  if (o.orientation === "portrait") params.set("aspect_ratio", "tall");
  if (o.orientation === "square") params.set("aspect_ratio", "square");
  const body = (await getJson(`https://api.openverse.org/v1/images/?${params}`, f)) as { results?: Record<string, unknown>[] };
  return (body.results ?? []).flatMap((r) => openverseItem(r, o.allowShareAlike));
}

function openverseItem(r: Record<string, unknown>, allowSA: boolean): Internal[] {
  const lic = openverseLicence(String(r.license ?? ""), r.license_version as string | undefined, r.license_url as string | undefined, allowSA);
  const w = Number(r.width ?? 0);
  const h = Number(r.height ?? 0);
  const url = String(r.url ?? "");
  if (!lic || !url.startsWith("https://") || !w || !h) return [];
  const creator = stripHtml(String(r.creator ?? ""));
  const tags = ((r.tags as { name: string }[] | undefined) ?? []).map((t) => t.name).slice(0, 8);
  return [{
    id: `openverse:${r.id}`, source: "openverse", title: stripHtml(String(r.title ?? "")), creator, licence: lic,
    credit: credit(creator, lic, `Openverse/${r.source ?? r.provider ?? "web"}`),
    landing_url: String(r.foreign_landing_url ?? ""), thumb_url: String(r.thumbnail ?? ""), download_url: url,
    width: w, height: h, orientation: orient(w, h), tags,
    notes: ["Openverse does not verify licences: confirm it on the landing page before publishing."],
  }];
}

async function commons(query: string, o: Required<Pick<OpenMediaSearchOptions, "limit" | "allowShareAlike">> & OpenMediaSearchOptions, f: typeof fetch, titles?: string): Promise<Internal[]> {
  const params = new URLSearchParams({
    action: "query", format: "json", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "2400",
    iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist|Credit|ObjectName|AttributionRequired|Restrictions",
  });
  if (titles) params.set("titles", titles);
  else Object.entries({ generator: "search", gsrsearch: `filetype:bitmap ${query}`, gsrnamespace: "6", gsrlimit: String(o.limit) }).forEach(([k, v]) => params.set(k, v));
  const body = (await getJson(`https://commons.wikimedia.org/w/api.php?${params}`, f)) as { query?: { pages?: Record<string, { title: string; imageinfo?: Record<string, unknown>[] }> } };
  return Object.values(body.query?.pages ?? {}).flatMap((p) => {
    const ii = p.imageinfo?.[0] as { url?: string; thumburl?: string; thumbwidth?: number; thumbheight?: number; width?: number; height?: number; mime?: string; descriptionurl?: string; extmetadata?: Record<string, { value: string }> } | undefined;
    if (!ii || !/^image\/(jpeg|png)$/.test(ii.mime ?? "")) return [];
    const meta = ii.extmetadata ?? {};
    const lic = commonsLicence(stripHtml(meta.LicenseShortName?.value ?? ""), meta.LicenseUrl?.value, o.allowShareAlike);
    if (!lic || stripHtml(meta.Restrictions?.value ?? "")) return [];
    const useThumb = Boolean(ii.thumburl && ii.thumbwidth && ii.width && ii.width > 2400);
    const w = useThumb ? ii.thumbwidth! : ii.width ?? 0;
    const h = useThumb ? ii.thumbheight! : ii.height ?? 0;
    const creator = stripHtml(meta.Artist?.value ?? "") || "unknown";
    const title = stripHtml(meta.ObjectName?.value ?? "") || p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "");
    return [{
      id: `commons:${p.title}`, source: "commons" as const, title, creator, licence: lic, credit: credit(creator, lic, "Wikimedia Commons"),
      landing_url: ii.descriptionurl ?? "", thumb_url: ii.thumburl ?? "", download_url: (useThumb ? ii.thumburl! : ii.url ?? "").replace(/\?.*$/, ""),
      width: w, height: h, orientation: orient(w, h), tags: [],
      notes: lic.code === "by-sa" ? ["ShareAlike: works you make from it may have to use the same licence."] : [],
    }];
  });
}

async function nasa(query: string, o: Required<Pick<OpenMediaSearchOptions, "limit">> & OpenMediaSearchOptions, f: typeof fetch, nasaId?: string): Promise<Internal[]> {
  const params = new URLSearchParams(nasaId ? { nasa_id: nasaId, media_type: "image" } : { q: query, media_type: "image", page_size: String(Math.max(o.limit, 10)) });
  const body = (await getJson(`https://images-api.nasa.gov/search?${params}`, f)) as { collection?: { items?: { data: Record<string, unknown>[]; links?: { href: string; rel: string; width?: number; height?: number }[] }[] } };
  const lic: OpenLicence = { code: "nasa-pd", name: "NASA imagery: not copyrighted in the US (NASA media usage guidelines)", url: "https://www.nasa.gov/nasa-brand-center/images-and-media/", attribution_required: true };
  return (body.collection?.items ?? []).slice(0, nasaId ? 1 : o.limit).flatMap((it) => {
    const d = it.data[0] ?? {};
    const canonical = it.links?.find((l) => l.rel === "canonical") ?? it.links?.find((l) => l.rel === "alternate");
    const preview = it.links?.find((l) => l.rel === "preview");
    const w = canonical?.width ?? 0;
    const h = canonical?.height ?? 0;
    const id = String(d.nasa_id ?? "");
    const keywords = ((d.keywords as string[] | undefined) ?? []).slice(0, 8);
    if (!canonical || !id || !w || !h || !/\.(jpe?g|png)$/i.test(canonical.href)) return [];
    const creator = String(d.secondary_creator ?? d.photographer ?? d.center ?? "NASA");
    return [{
      id: `nasa:${id}`, source: "nasa" as const, title: String(d.title ?? id), creator, licence: lic,
      credit: `Image: ${/nasa/i.test(creator) ? creator : `NASA/${creator}`}`,
      landing_url: `https://images.nasa.gov/details/${encodeURIComponent(id)}`, thumb_url: preview?.href ?? "", download_url: canonical.href.replace(/^http:/, "https:"),
      width: w, height: h, orientation: orient(w, h), tags: keywords,
      notes: ["Credit NASA; do not imply NASA endorses the work; NASA insignia may not be used. People shown need consent for commercial use."],
    }];
  });
}

/** Searches the open sources in parallel; a failing source is reported, not fatal. */
export async function searchOpenMedia(query: string, options: OpenMediaSearchOptions = {}): Promise<{ results: OpenMediaResult[]; errors: { source: OpenMediaSource; error: string }[] }> {
  const f = options.fetch ?? fetch;
  const o = { ...options, limit: Math.min(30, Math.max(1, options.limit ?? 12)), allowShareAlike: options.allowShareAlike ?? false };
  const min = options.minSize ?? 1000;
  const sources = options.sources?.length ? options.sources : OPEN_MEDIA_SOURCES;
  const errors: { source: OpenMediaSource; error: string }[] = [];
  const lists = await Promise.all(sources.map((s) => (s === "openverse" ? openverse(query, o, f) : s === "commons" ? commons(query, o, f) : nasa(query, o, f)).catch((e: Error) => (errors.push({ source: s, error: e.message }), [] as Internal[]))));
  const results = lists
    .flat()
    .filter((r) => Math.max(r.width, r.height) >= min && !NOT_PHOTOS.test(`${r.title} ${r.tags.join(" ")}`))
    .filter((r) => !options.orientation || r.orientation === options.orientation);
  // Each source returns its results by relevance; keep that order and interleave the sources so one does not
  // crowd out the others (sorting by file size picked big but off-topic photos).
  const bySource = new Map<string, Internal[]>();
  for (const r of results) bySource.set(r.source, [...(bySource.get(r.source) ?? []), r]);
  const mixed: Internal[] = [];
  for (let i = 0; mixed.length < results.length; i++) for (const list of bySource.values()) if (list[i]) mixed.push(list[i]!);
  return { results: mixed.map(({ download_url: _d, ...r }) => r), errors };
}

/** The result for an id, looked up again through its own API. */
export async function resolveOpenMedia(id: string, options: { allowShareAlike?: boolean; fetch?: typeof fetch } = {}): Promise<OpenMediaResult & { download_url: string }> {
  const f = options.fetch ?? fetch;
  const allowSA = options.allowShareAlike ?? true;
  const [source, ...rest] = id.split(":");
  const key = rest.join(":");
  let found: Internal[] = [];
  if (source === "openverse" && /^[0-9a-f-]{36}$/i.test(key)) found = openverseItem((await getJson(`https://api.openverse.org/v1/images/${key}/`, f)) as Record<string, unknown>, allowSA);
  else if (source === "commons" && /^File:[^|#<>[\]{}]{1,240}$/.test(key)) found = await commons("", { limit: 1, allowShareAlike: allowSA }, f, key);
  else if (source === "nasa" && /^[A-Za-z0-9_.-]{1,80}$/.test(key)) found = await nasa("", { limit: 1 }, f, key);
  else throw new Error(`Not an open media id: ${id}`);
  const r = found[0];
  if (!r) throw new Error(`${id} was not found, or its licence does not allow commercial use and changes`);
  return r;
}

function publicHttps(url: string): URL {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new Error("Only https downloads are allowed");
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?|0\.)/i.test(u.hostname)) throw new Error("Refusing a private address");
  return u;
}

export interface FetchedOpenMedia {
  asset_id: string;
  credit: string;
  licence: OpenLicence;
  width: number;
  height: number;
  sha256: string;
  provenance_file: string;
}

/** Downloads an open-licence result into the project as an image asset, with its licence and provenance. */
export async function fetchOpenMedia(store: ProjectStore, id: string, options: { name?: string; actor?: string; allowShareAlike?: boolean; fetch?: typeof fetch } = {}): Promise<FetchedOpenMedia> {
  const f = options.fetch ?? fetch;
  const r = await resolveOpenMedia(id, options);
  let url = publicHttps(r.download_url);
  let res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) {
    res = await f(url, { headers: { "User-Agent": USER_AGENT }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) url = publicHttps(new URL(res.headers.get("location")!, url).href);
    else break;
  }
  if (!res || !res.ok) throw new Error(`Download failed (${res?.status ?? "no answer"}) for ${url.host}`);
  const type = res.headers.get("content-type") ?? "";
  const webp = /webp/i.test(type);
  // WebP is re-encoded as JPEG below, so every stored image is a JPEG or PNG the whole pipeline reads.
  const ext = /png/i.test(type) ? ".png" : /jpe?g/i.test(type) || webp ? ".jpg" : undefined;
  if (!ext) throw new Error(`Not a JPEG, PNG or WebP image (${type || "unknown type"})`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error(`File too large (${Math.round(length / 1e6)} MB)`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`File too large (${Math.round(bytes.length / 1e6)} MB)`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // Posters and 1080p video never need more than 2560 px on the long side; smaller files keep projects light.
  let stored: Buffer = bytes;
  let resized: string | undefined;
  {
    const img = await loadImage(bytes);
    const long = Math.max(img.width, img.height);
    if (long > 2560 || webp) {
      const k = Math.min(1, 2560 / long);
      const canvas = new Canvas(Math.round(img.width * k), Math.round(img.height * k));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      stored = ext === ".png" ? await canvas.encode("png") : await canvas.encode("jpeg", 90);
      resized = `${img.width}x${img.height}${webp ? " webp" : ""} -> ${canvas.width}x${canvas.height}${webp ? " jpeg" : ""}`;
    }
  }
  const tmp = await mkdtemp(path.join(os.tmpdir(), "layerstage-open-media-"));
  try {
    const base = (options.name ?? r.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || r.source;
    const file = path.join(tmp, `${base}${ext}`);
    await writeFile(file, stored);
    const imported = await importMediaFile(store, file, { name: base, actor: options.actor ?? "open-media", kinds: ["image"], license: { name: `${r.licence.name}; ${r.credit}`.slice(0, 200), ...(r.landing_url.startsWith("https://") ? { source_url: r.landing_url } : {}) } });
    if (!imported.result.ok) throw new Error(`Import failed: ${imported.result.reason}`);
    await store.reload();
    const asset = store.project.assets[imported.asset_id]!;
    const provFile = await resolveInside(store.dir, "creative/media-provenance.json");
    await mkdir(path.dirname(provFile), { recursive: true });
    const list = await readFile(provFile, "utf8").then((s) => JSON.parse(s) as unknown[], () => [] as unknown[]);
    list.push({ asset_id: imported.asset_id, id: r.id, source: r.source, title: r.title, creator: r.creator, licence: r.licence, credit: r.credit, landing_url: r.landing_url, download_url: url.href, sha256, bytes: bytes.length, ...(resized ? { resized } : {}), fetched_at: new Date().toISOString(), notes: r.notes });
    await writeFile(provFile, JSON.stringify(list, null, 2));
    return { asset_id: imported.asset_id, credit: r.credit, licence: r.licence, width: asset.width ?? r.width, height: asset.height ?? r.height, sha256, provenance_file: provFile };
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}
