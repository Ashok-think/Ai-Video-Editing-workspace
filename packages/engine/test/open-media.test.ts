import { describe, expect, it } from "vitest";
import { commonsLicence, openverseLicence, resolveOpenMedia, searchOpenMedia } from "../src/open-media.ts";

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const ovItem = (id: string, license: string, title: string, w = 2000, h = 1300) => ({ id, title, license, license_version: "2.0", license_url: `https://creativecommons.org/licenses/${license}/2.0/`, creator: "Ana", url: `https://live.staticflickr.com/${id}.jpg`, foreign_landing_url: `https://flickr.com/${id}`, width: w, height: h, tags: [{ name: "lake" }], source: "flickr" });

describe("open media licences", () => {
  it("keeps only licences that allow commercial use and changes", () => {
    expect(openverseLicence("cc0", "1.0", undefined, false)?.code).toBe("cc0");
    expect(openverseLicence("by", "4.0", undefined, false)?.attribution_required).toBe(true);
    expect(openverseLicence("by-sa", "4.0", undefined, false)).toBeUndefined();
    expect(openverseLicence("by-sa", "4.0", undefined, true)?.code).toBe("by-sa");
    expect(openverseLicence("by-nc", "4.0", undefined, true)).toBeUndefined();
    expect(openverseLicence("by-nd", "4.0", undefined, true)).toBeUndefined();
    expect(commonsLicence("CC BY 4.0", undefined, false)?.code).toBe("by");
    expect(commonsLicence("CC BY-SA 3.0", undefined, false)).toBeUndefined();
    expect(commonsLicence("CC BY-NC-SA 2.0", undefined, true)).toBeUndefined();
    expect(commonsLicence("Public domain", undefined, false)?.code).toBe("pdm");
    expect(commonsLicence("CC0", undefined, false)?.attribution_required).toBe(false);
    expect(commonsLicence("GFDL", undefined, true)).toBeUndefined();
  });

  it("filters small files, logos and non-commercial licences, and mixes sources", async () => {
    const fake: typeof fetch = async (input) => {
      const u = String(input);
      if (u.includes("openverse")) return ok({ results: [ovItem("a1111111-1111-1111-1111-111111111111", "by", "Dawn on a lake"), ovItem("b2222222-2222-2222-2222-222222222222", "by-nc", "Lake"), ovItem("c3333333-3333-3333-3333-333333333333", "cc0", "Company logo"), ovItem("d4444444-4444-4444-4444-444444444444", "cc0", "Tiny", 400, 300)] });
      if (u.includes("images-api.nasa.gov")) return ok({ collection: { items: [{ data: [{ nasa_id: "PIA1", title: "Crater rim", secondary_creator: "NASA/JPL", keywords: ["Mars"] }], links: [{ href: "https://images-assets.nasa.gov/image/PIA1/PIA1~orig.jpg", rel: "canonical", width: 3000, height: 2000 }] }, { data: [{ nasa_id: "LOGO", title: "NASA insignia" }], links: [{ href: "https://images-assets.nasa.gov/image/LOGO/LOGO~orig.jpg", rel: "canonical", width: 3000, height: 3000 }] }] } });
      if (u.includes("commons.wikimedia.org")) return ok({ query: { pages: { "1": { title: "File:Lake.jpg", imageinfo: [{ url: "https://upload.wikimedia.org/x/Lake.jpg", width: 2400, height: 1600, mime: "image/jpeg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Lake.jpg", extmetadata: { LicenseShortName: { value: "CC BY 4.0" }, Artist: { value: "<a href='x'>Vya</a>" } } }] }, "2": { title: "File:Lake2.jpg", imageinfo: [{ url: "https://upload.wikimedia.org/x/Lake2.jpg", width: 2400, height: 1600, mime: "image/jpeg", extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" } } }] } } } });
      return new Response("", { status: 404 });
    };
    const { results, errors } = await searchOpenMedia("lake", { fetch: fake });
    expect(errors).toEqual([]);
    expect(results.map((r) => r.id).sort()).toEqual(["commons:File:Lake.jpg", "nasa:PIA1", "openverse:a1111111-1111-1111-1111-111111111111"]);
    expect(results).toHaveLength(3);
    expect(new Set(results.slice(0, 3).map((r) => r.source)).size).toBe(3);
    const commons = results.find((r) => r.source === "commons")!;
    expect(commons.creator).toBe("Vya");
    expect(commons.credit).toBe("Photo: Vya, CC BY 4.0 (via Wikimedia Commons)");
    expect(results.find((r) => r.source === "nasa")!.credit).toBe("Image: NASA/JPL");
    for (const r of results) expect(r).not.toHaveProperty("download_url");
  });

  it("reports a failing source without failing the search", async () => {
    const fake: typeof fetch = async (input) => (String(input).includes("nasa") ? ok({ collection: { items: [] } }) : new Response("busy", { status: 429 }));
    const { results, errors } = await searchOpenMedia("lake", { fetch: fake });
    expect(results).toEqual([]);
    expect(errors.map((e) => e.source).sort()).toEqual(["commons", "openverse"]);
  });

  it("re-resolves ids through the source API and rejects anything else", async () => {
    const fake: typeof fetch = async (input) => (String(input).includes("api.openverse.org/v1/images/a1111111") ? ok(ovItem("a1111111-1111-1111-1111-111111111111", "by", "Dawn")) : new Response("", { status: 404 }));
    const r = await resolveOpenMedia("openverse:a1111111-1111-1111-1111-111111111111", { fetch: fake });
    expect(r.download_url).toBe("https://live.staticflickr.com/a1111111-1111-1111-1111-111111111111.jpg");
    await expect(resolveOpenMedia("https://evil.example/x.jpg", { fetch: fake })).rejects.toThrow(/Not an open media id/);
    await expect(resolveOpenMedia("commons:File:<script>", { fetch: fake })).rejects.toThrow(/Not an open media id/);
  });
});
