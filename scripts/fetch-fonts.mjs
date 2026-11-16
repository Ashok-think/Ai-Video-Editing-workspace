// Downloads the font library into packages/fonts (run by hand; the files are committed).
// Every font is under the SIL Open Font License or the Apache License, so it can ship
// inside LayerStage and inside exported projects. Each entry is one static style,
// because a LayerStage font asset is one file.
//   node scripts/fetch-fonts.mjs
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../packages/fonts");
// [family, weight, category, license dir in github.com/google/fonts, scripts]
const FONTS = [
  // Bold: captions, hooks and titles
  ["Montserrat", 800, "bold", "ofl/montserrat"],
  ["Poppins", 700, "bold", "ofl/poppins", ["latin", "devanagari"]],
  ["Poppins", 900, "bold", "ofl/poppins", ["latin", "devanagari"]],
  ["Bebas Neue", 400, "bold", "ofl/bebasneue"],
  ["Oswald", 700, "bold", "ofl/oswald"],
  ["League Spartan", 800, "bold", "ofl/leaguespartan"],
  ["Kanit", 800, "bold", "ofl/kanit"],
  ["Barlow Condensed", 800, "bold", "ofl/barlowcondensed"],
  ["Rubik", 800, "bold", "ofl/rubik"],
  ["Teko", 600, "bold", "ofl/teko", ["latin", "devanagari"]],
  ["Russo One", 400, "bold", "ofl/russoone"],
  ["Archivo Black", 400, "bold", "ofl/archivoblack"],
  // Fun and comic
  ["Bangers", 400, "fun", "ofl/bangers"],
  ["Luckiest Guy", 400, "fun", "apache/luckiestguy"],
  ["Titan One", 400, "fun", "ofl/titanone"],
  ["Lilita One", 400, "fun", "ofl/lilitaone"],
  ["Fredoka", 700, "fun", "ofl/fredoka"],
  ["Bungee", 400, "fun", "ofl/bungee"],
  ["Chewy", 400, "fun", "apache/chewy"],
  // Clean
  ["DM Sans", 700, "clean", "ofl/dmsans"],
  ["Nunito", 800, "clean", "ofl/nunito"],
  ["Outfit", 600, "clean", "ofl/outfit"],
  ["Manrope", 800, "clean", "ofl/manrope"],
  ["Space Grotesk", 700, "clean", "ofl/spacegrotesk"],
  ["Roboto", 500, "clean", "ofl/roboto"],
  ["Work Sans", 600, "clean", "ofl/worksans"],
  // Elegant
  ["Playfair Display", 800, "elegant", "ofl/playfairdisplay"],
  ["DM Serif Display", 400, "elegant", "ofl/dmserifdisplay"],
  ["Abril Fatface", 400, "elegant", "ofl/abrilfatface"],
  ["Cinzel", 700, "elegant", "ofl/cinzel"],
  ["Lora", 700, "elegant", "ofl/lora"],
  // Handwritten
  ["Pacifico", 400, "handwritten", "ofl/pacifico"],
  ["Lobster", 400, "handwritten", "ofl/lobster"],
  ["Permanent Marker", 400, "handwritten", "apache/permanentmarker"],
  ["Caveat", 700, "handwritten", "ofl/caveat"],
  ["Dancing Script", 700, "handwritten", "ofl/dancingscript"],
  ["Satisfy", 400, "handwritten", "apache/satisfy"],
  // Retro and tech
  ["Press Start 2P", 400, "retro", "ofl/pressstart2p"],
  ["Monoton", 400, "retro", "ofl/monoton"],
  ["Righteous", 400, "retro", "ofl/righteous"],
  ["Orbitron", 800, "retro", "ofl/orbitron"],
  ["Audiowide", 400, "retro", "ofl/audiowide"],
  ["Syne", 800, "retro", "ofl/syne"],
  // Hindi and other Indian languages (Devanagari)
  ["Hind", 700, "indian", "ofl/hind", ["latin", "devanagari"]],
  ["Mukta", 800, "indian", "ofl/mukta", ["latin", "devanagari"]],
  ["Baloo 2", 800, "indian", "ofl/baloo2", ["latin", "devanagari"]],
  ["Kalam", 700, "indian", "ofl/kalam", ["latin", "devanagari"]],
];
const WEIGHT = { 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };

const get = async (url, opts) => {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
};

const catalog = [];
for (const [family, weight, category, licenseDir, scripts = ["latin"]] of FONTS) {
  const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const id = weight === 400 ? slug : `${slug}-${WEIGHT[weight].toLowerCase()}`;
  const subset = scripts.includes("devanagari") ? "&subset=devanagari" : "";
  // Without a browser user agent the Google Fonts API serves complete TrueType files.
  const css = await (await get(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}${subset}`, { headers: { "user-agent": "curl/8" } })).text();
  const url = /src: url\((https:[^)]+\.ttf)\)/.exec(css)?.[1];
  if (!url) throw new Error(`No TTF for ${family} ${weight}`);
  const bytes = Buffer.from(await (await get(url)).arrayBuffer());
  const licenseName = licenseDir.startsWith("apache/") ? "LICENSE.txt" : "OFL.txt";
  const license = await (await get(`https://raw.githubusercontent.com/google/fonts/main/${licenseDir}/${licenseName}`)).text();
  const file = `${id}.ttf`;
  await writeFile(path.join(root, "files", file), bytes);
  const licenseFile = `${slug}.txt`;
  await writeFile(path.join(root, "licenses", licenseFile), license);
  catalog.push({
    id,
    family,
    name: weight === 400 ? family : `${family} ${WEIGHT[weight]}`,
    weight,
    category,
    scripts,
    file: `files/${file}`,
    license: licenseDir.startsWith("apache/") ? "Apache-2.0" : "OFL-1.1",
    license_file: `licenses/${licenseFile}`,
    source: `https://fonts.google.com/specimen/${family.replace(/ /g, "+")}`,
    bytes: bytes.length,
  });
  console.log(id, bytes.length);
}
await mkdir(root, { recursive: true });
await writeFile(path.join(root, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
console.log(`${catalog.length} fonts, ${(catalog.reduce((n, f) => n + f.bytes, 0) / 1024 / 1024).toFixed(1)} MB`);
