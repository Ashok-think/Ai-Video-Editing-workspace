# COMPETITOR MAP: Editable AI Media Workspace

Report date and retrieval date for every source: 2026-11-10. Source IDs (CM-xx) are listed in SOURCE_REGISTER.md section 3.
Labels: VERIFIED (read in a primary source today), ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Editability vocabulary: Native (the app owns real layers, text, clips), AI Reconstructed (AI guesses layers from a flat file), Flattened (output is pixels or a rendered video).
Scope limits: read-only inspection (README, vendor pages, package registries, GitHub REST API). No product was installed or run, so no feature claim below is a test result. Reddit, Product Hunt, Trustpilot, G2, Capterra are blocked (RP-18 to RP-22), so customer sentiment from them is UNVERIFIED for every row.

## 1. Headline findings (read this first)

1. **VERIFIED** The "split an image into layers on your own computer and export a PSD" idea is already shipped as open source. Kokon 0.12 has a "Layers lab (experimental)": click objects, it cuts each out, paints the background behind it, exports PSD. AGPL-3.0, Windows, Mac, Linux, MCP server included. Source: CM-02, CM-03.
2. **VERIFIED** Scumble (GPL-3.0 desktop editor) already returns every AI edit as its own layer and exposes every command as an MCP server. Source: CM-05.
3. **VERIFIED** Aixio Layer v2 claims editable text boxes with matched embedded fonts, native shapes and a clean background, delivered as a PowerPoint file. The benchmark is the vendor's own (150 designs), so treat the numbers as UNVERIFIED marketing. Source: CM-06.
4. **VERIFIED** Open-weight layer decomposition exists: QwenLM/Qwen-Image-Layered (Apache-2.0, 2,178 stars). Its issue tracker shows real limits (background not separated, halos, 8 hour inference on a 4090 in one report). Source: CM-13.
5. **VERIFIED** For video, at least eight open-source agent-operable editors exist (SynthCut, Kerf, WeftCut, FableCut, OpenChatCut, Velorn, Frontstage, MakeMyClip Editor). None inspected claims object level (layer) separation inside already-rendered video. Source: CM-07, CM-08, CM-11, CM-18.
6. **ASSUMPTION** The gap that nobody inspected fills is the bridge: one local desktop workspace that treats a still, a video and agent-made code as one editable project. This is a gap in what the READMEs say, not proof that users want it (see REAL_CUSTOMER_PROBLEMS.md).
7. **RECOMMENDATION** Do not pitch "first local AI layer splitter". Kokon, Scumble and Qwen-Image-Layered make that claim false. Differentiate, if at all, on the video side and on cross-asset project structure, and verify demand first.

## 2. Identity resolution for ambiguous names

Method: GitHub repository search API (sorted by stars), npm registry search API, vendor domains, Hugging Face. DuckDuckGo html returned a 202 challenge (RP list), so it added nothing. Trademark registers are unreachable, so no name is "cleared".

| Name in brief | Resolved to | Confidence | Other candidates found | Evidence | Label |
|---|---|---|---|---|---|
| Kokon | GabrieleLozupone/kokon, site kokon.app, npm `kokon-mcp` 0.12.0, AGPL-3.0, 326 stars, created 2026-10-08 | High | kokonutui (UI components, unrelated), npm `kokon` 0.0.2 from 2023 (a library, unrelated) | CM-01, CM-02, CM-04 | VERIFIED |
| Scumble | DenRakEiw/scumble, GPL-3.0, 174 stars, created 2026-09-07 | High | sanjiguan111/scumble (Lynx graphics library, unrelated), npm `@scumble/*` belong to that unrelated library | CM-01, CM-05 | VERIFIED |
| Layer | layer.ai ("Layer, Creative Harness for Teams", has a "Split into layers" tool, 134 image models listed) | Medium | No GitHub repo with that name found | CM-15 | VERIFIED (site), AMBIGUOUS (whether the brief means this) |
| Image Layered | No product with this exact name found. Closest: QwenLM/Qwen-Image-Layered (model, Apache-2.0) | Low | Aixio-AI/aixio-layer-v2 (model), shitagaki-lab/see-through (anime character layer decomposition, Apache-2.0, 5,581 stars) | CM-01, CM-06, CM-13 | AMBIGUOUS, candidates listed |
| LayerPSD | xuhongming251/ComfyUI-LayerPSD, 4 stars, no licence, last push 2025-12-23 | Low | HAIGC/Comfyui-HAIGC-PSD (49 stars, saves Qwen layered output as PSD) | CM-01 | AMBIGUOUS, candidates listed |
| Image to Layers | Not a product. It is a feature page on Kokon (kokon.app/image-to-layers) and a nav item at Aixio | Medium | weaiw/design-to-psd (MIT, 53 stars, Codex skill that rebuilds flat designs into PSD) | CM-03, CM-06 | VERIFIED (pages), AMBIGUOUS (product) |
| SynthCut | Relo-video/SynthCut, GPL-3.0, 47 stars, npm `@relo-video/synthcut` 0.1.2 | High | bluecore-dev/synthcut (0 stars, Telegram Mini App, unrelated) | CM-07 | VERIFIED |
| Kerf | OrellBuehler/kerf, Rust plus Tauri, MCP server, 12 stars, README badge PolyForm Noncommercial (GitHub API reports NOASSERTION) | Medium | TheSnapped/Kerf (0 stars, Windows cutter), elyesghazel/kerf (0 stars, GPL-3.0, CLI plus MCP) | CM-08 | VERIFIED, with caution that two other "kerf" video editors exist |
| OpenVids | Not found under that name | Low | AnayDhawan/openvidstudio (Apache-2.0, 34 stars, code-based video via Remotion, Playwright, MCP), NJU-PCALab/OpenVid-1M (a dataset, unrelated) | CM-01, CM-12 | AMBIGUOUS. openvidstudio is a guess. |
| CutPilot | Not resolvable. Five unrelated repos share the name, largest has 4 stars | Low | Roy-helper/CutPilot-Windows (4), kingoftech-v01/cutpilot (3, MIT), lablup/cutpilot (2), tayyab415/cutpilot (1), yogeswar142/CutPilot (1, MIT) | CM-01 | AMBIGUOUS, none matters commercially |
| MakeMyClip Editor | MakeMyClip/editor, npm `@makemyclip/editor` 0.4.1, MIT, 8 stars | High | ManojBuilds/makemyclip-remotion (0 stars) | CM-11 | VERIFIED |
| Rushilo | rushilohq/rushilo-releases (installers only, source private), release v1.4.2 published 2026-10-26, Mac and Windows, "local desktop video and image editor driven by your own AI" | Medium | none | CM-09 | VERIFIED (repo text). The domain rushilo.com that the README links currently serves an unrelated "16 ways to make money online" page, so the product website is UNVERIFIED (CM-10). |

## 3. Competitor matrix A: image and layer tools

Columns: Editability level of the main output; Layer handling; Object selection; Character separation; Background reconstruction; Text and font editing; Local or cloud; Export.

| Tool | Editability | Layer handling | Object selection | Character separation | Background reconstruction | Text and fonts | Local or cloud | Export | Label and source |
|---|---|---|---|---|---|---|---|---|---|
| Kokon 0.12 | AI Reconstructed (Layers lab) plus Flattened (normal edits) | Splits an image into layers, move, scale, hide, expand | Click an object; "Select picks an object with one click" | Per clicked object, no character specific logic stated | "paints the background behind it" | Not stated in README excerpt read | Local GPU, about 12 GB models, no upload | Image, PSD for Photoshop, GIMP, Photopea | VERIFIED CM-02, CM-03 |
| Scumble 0.1.x | Native layers, AI Reconstructed content | Every AI result lands as its own layer with mask, blend mode, Match slider | Draw boxes (new, kept, moved, removed, text) | No | Inpaint with colour match | Text boxes sent to model (words rendered); text layers unspecified | Own ComfyUI, Comfy Cloud, or API keys (FLUX, GPT Image, Nano Banana, Seedream) | Not read in detail | VERIFIED CM-05 |
| Aixio Layer v2 | AI Reconstructed | Image, text, vector, background layers | Automatic | Not stated | "A clean background" layer | Real text boxes with matched embedded font | Cloud (Aixio Studio, API); local weights not stated | One native PowerPoint file, about 47 s per image | VERIFIED README, benchmark UNVERIFIED (vendor run) CM-06 |
| Qwen-Image-Layered | AI Reconstructed | Decomposes into RGBA layers | Model decides layer count (issue #31 asks for automatic count) | No | Implicit via RGBA layers | None (Aixio table: no editable text) | Local weights or hosted (fal.ai) | RGBA PNG layers | VERIFIED CM-13 |
| see-through (shitagaki-lab) | AI Reconstructed | "Single-image Layer Decomposition for Anime Characters" (SIGGRAPH 2026 paper) | Automatic | Yes, anime characters | Not inspected | Not inspected | Research code | Not inspected | VERIFIED description only, CM-01 |
| Layer (layer.ai) | Flattened plus AI Reconstructed | "Split into layers" tool among 20+ image tools | Not inspected | "Characters" feature (cast and art direction) | Inpaint, swap object | Not inspected | Cloud | Not inspected | VERIFIED nav text CM-15 |
| Canva (Magic Layers) | AI Reconstructed | Aixio benchmark lists "Canva Magic Layers" with editable text, no shapes | Auto | No | Not inspected | Editable text per the Aixio table | Cloud | Pricing page returned 403 | UNVERIFIED first hand (only via competitor's table) CM-06 |
| Adobe Photoshop / Firefly | Native layers, Flattened gen-fill output | Full layers | Subject and object selection | No | Generative Fill | Native text layers | Desktop plus cloud credits | PSD and others | UNVERIFIED today: adobe.com plans page returned 403 (CM-16). Prior-study knowledge only. |
| Photopea | Native layers | Full layer stack in browser | Standard tools | No | Not inspected | Native text layers | "Fully Local: no uploads", runs in browser | PSD support ASSUMPTION (not read on page) | "Fully Local" claim VERIFIED, features ASSUMPTION CM-16 |
| Affinity | Native | Not read: affinity.studio fetch returned no useful text | Not inspected | No | Not inspected | Native | Desktop | Not inspected | UNVERIFIED |
| GIMP | Native | Layers | Standard | No | Plugin dependent | Native | Desktop | XCF, PSD export | VERIFIED repo only (GNOME/gimp, 6,574 stars, licence NOASSERTION on mirror), features ASSUMPTION CM-17 |
| Krita | Native | Layers, masks | Standard | No | Plugins (Acly/krita-ai-diffusion adds AI) | Native vector text | Desktop, GPL | KRA, PSD (ASSUMPTION) | VERIFIED GPL and site, KDE/krita 10,722 stars CM-17 |
| ComfyUI | Flattened or layered by workflow | Node graphs; PSD saving via third-party nodes | Via nodes | Via nodes | Via nodes | None native | Local or cloud | Whatever the graph writes | VERIFIED Comfy-Org/ComfyUI GPL-3.0, 146,032 stars, 5,483 open issues; issue 11427 "workflow wanted for qwen image layered" has 46 comments CM-14, CM-17 |
| Figma | Native vectors | Frames and layers | Standard | No | No | Native text | Cloud | Pricing page: Professional full seat $16 per month, 3,000 AI credits | VERIFIED pricing CM-16 |
| Pixelcut | Flattened | Background removal and upscale | Auto | No | Not inspected | Not inspected | Cloud | Pro $10 per month ($8 billed yearly), 600 AI credits | VERIFIED pricing CM-16 |
| Kapwing, Runway image tools | Flattened | Not inspected | Not inspected | No | Not inspected | Not inspected | Cloud | Runway: Standard $12 per month billed annually, 625 credits | Runway VERIFIED CM-16. Kapwing page fetched but no price extracted: UNVERIFIED |
| Design-to-PSD skills (weaiw/design-to-psd, MIT, 53 stars) | AI Reconstructed | Rebuilds flat designs into layered PSD via Codex skill | Agent driven | No | Not inspected | Not inspected | Local agent | PSD | VERIFIED description CM-01 |

## 4. Competitor matrix B: video and agent editors

Columns: Editability; Layer or element handling; Image or video editing; AI and MCP; Desktop and local; Cloud need; Export; Licence; Pricing; Activity.

| Product | Editability | Element handling | Image or video | AI and MCP | Local | Cloud need | Export | Licence | Pricing | Activity (2026-11-10) | Label and source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| OpenFilm | Native (HTML film document, timeline Studio) | Clips on a timeline, no pixel level object separation | Video | Agent via CLI and ACP; no own MCP server found on 2026-11-09 | Yes | Only for model APIs | xmeml, FCPXML, Jianying (prior audit) | MIT | Free; credits UNVERIFIED | 5,555 stars, 35 open issues, pushed 2026-11-09 | Licence and stars VERIFIED today (PS-01, PS-02). Rest carried from prior audit (UNVERIFIED for 0.3.2). |
| OpenChatCut | Native (multi-track timeline) | Timeline clips | Video | Agent skills, MCP topic; issue 225 asks for an export tool for external agents | Yes, local-first | Model APIs | FCPXML export requested (issue 27) | AGPL-3.0 | Free | 3,024 stars, 34 open issues, pushed 2026-11-06 | VERIFIED CM-18, CM-19 |
| SynthCut by Relo | Native (frame based multi-track) | Per-clip transforms and keyframes, subject-aware auto-reframe | Video | MCP server with 85 tools; Whisper captions | Yes, fully offline, FFmpeg bundled; Windows installer | None for editing; relo.video is a separate hosted product | Not read | GPL-3.0 | Free | 47 stars, last push 2026-07-21, 15 open issues, not code signed | VERIFIED CM-07 |
| Kerf | Native, non-destructive edit list | Timeline clips; agent "sees" frames | Video and audio | Embedded MCP server, agent edits staged for review | Yes, Rust plus Tauri, macOS, Windows, Linux | Model side only | Not read | PolyForm Noncommercial (per README), so NOT open source by OSI definition | Free for noncommercial use | 12 stars, pushed 2026-11-10 | VERIFIED CM-08 |
| WeftCut | Native timeline | Timeline clips | Video | Any MCP client drives the timeline | Yes, macOS, Windows, Linux | Not stated | Not read | MIT | Free | 325 stars, pushed 2026-11-10 | VERIFIED CM-18 |
| FableCut | Native JSON timeline | JSON clips | Video | MCP plus REST | Browser, zero dependency | None stated | Not read | MIT | Free | 786 stars, pushed 2026-10-30 | VERIFIED CM-18 |
| Velorn | Native | Real timelines, generative workflows | Video | Local agent control, 100+ tools (prior) | Yes | ComfyUI or keys (detail not read) | Not read | GPL-3.0 | Free | 527 stars, pushed 2026-10-12 | VERIFIED CM-18 |
| Frontstage | Native | Not read | Video | AI generation, 51 tools (prior) | Browser or Windows | Not read | FCPXML, XMEML (prior) | GPL-3.0 | Free | 15 stars, pushed 2026-09-12; identity of author not verified | VERIFIED licence, rest carried CM-18 |
| MakeMyClip Editor | Native FFmpeg edit | Transcript based cuts | Video | Claude Code and MCP; local whisper.cpp | Yes | None | Final Cut Pro, DaVinci Resolve, Premiere | MIT | Free | 8 stars, npm 0.4.1 published 2026-11-07 | VERIFIED CM-11 |
| Rushilo | Not stated | Not stated | Video and image | "driven by your own AI" | Yes (Mac, Windows installers) | Not stated | Not stated | Closed source (source private) | Unknown | v1.4.2 on 2026-10-26; 0 stars | VERIFIED repo text only; site UNVERIFIED CM-09, CM-10 |
| OpenVids (candidate openvidstudio) | Code-based | Remotion compositions | Video | MCP, Playwright capture of a real app | Yes | Not stated | MP4 | Apache-2.0 | Free | 34 stars, pushed 2026-11-08 | Identity AMBIGUOUS, text VERIFIED CM-12 |
| CutPilot | Unresolved | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | AMBIGUOUS, see section 2 |
| Cutline | Ambiguous: Aepzie/cutline (browser editor, MCP, MIT), zyuapp/cutline (macOS, Claude via MCP, MIT), ayoubahajji/cutline-studio (ecommerce, MIT) | n/a | Video | MCP in two of three | Varies | Varies | n/a | MIT (all three) | Free | 0 to 1 stars each | VERIFIED existence, AMBIGUOUS identity CM-18 |
| HyperFrames and HyperFrames Studio | Native (HTML composition, Studio browser editor) | Elements editable in a flat inspector, keyframe editing PRs | Video | Own agent, hosted MCP beta, WebMCP PR | Open source local plus hosted | Hosted Studio | Not read | Apache-2.0 | Pro $25 per month (prior) | 81,828 stars, 236 open issues, pushed 2026-11-10 | Licence, stars VERIFIED (PS-07). Price UNVERIFIED today. |
| Remotion | Native (React code) | React components | Video | Hosted MCP shut down 2026-10-26; skills | Yes plus Lambda | Optional | MP4 and others | Custom source-available (SPDX NOASSERTION) | Free to 3 people; $25 per seat (prior) | 72,067 stars, 218 open issues | VERIFIED licence (PS-09). Price UNVERIFIED today. |
| ChatCut | Native editable timeline (prior) | Not read | Video | Remote and desktop MCP, plugins Apache-2.0 | Desktop | Mixed | Not read | Proprietary core | $21 per month annual (prior) | plugin pushed 2026-11-06 | UNVERIFIED today, carried from prior |
| Tella | Native | Not read | Video and screen | Agent plus MCP | No | Yes | Not read | Proprietary | Pricing page lists credits (top-ups from 25,000 credits for $25); seat price not extracted | Agent launched 2026-10-29 | Partly VERIFIED CM-16 |
| Descript | Native text-based | Text based editing | Video and audio | MCP (prior) | Desktop plus cloud | Yes | Not read | Proprietary | Free tier exists; paid $16 to $24 (prior) | active | Free tier VERIFIED CM-16, paid UNVERIFIED |
| CapCut | Native but closed draft format | Layers on timeline | Video | Seedance generation credits | Desktop plus cloud | Yes | Not read | Proprietary | Pricing page shows monthly AI credits (1,200 and 8,645 tiers) | active | VERIFIED page CM-16 |
| Runway | Flattened generation plus editor | Not inspected | Video | Generation | No | Yes | Not read | Proprietary | Free 125 one-time credits; Standard $12 per month annual, 625 credits | active | VERIFIED CM-16 |

## 5. What this means (labelled)

- **VERIFIED** Layer-aware AI image tools are crowded within five weeks of launch: Kokon (created 2026-10-08), Scumble (2026-09-07), Aixio Layer v2, Qwen-Image-Layered (2025-12-18). The idea is not novel.
- **VERIFIED** The nearest overlap with an "image plus video, local, MCP" workspace is Scumble (image, MCP, any model backend) and Kokon (image, MCP, PSD). Neither reads as a video editor.
- **ASSUMPTION** Video side competitors treat the video as clips, not as layered scenes. No inspected README claims separating a rendered video into character, background and text layers. Absence in READMEs is not proof of absence in product.
- **HYPOTHESIS** The only defensible wedge is "one project file that holds stills, layered reconstructions and video clips, with provenance for what is native versus AI reconstructed". Needs customer interviews.
- **RECOMMENDATION** Treat Kokon and Scumble as the two tools to install and test first (GPU needed, so out of scope for this read-only study).
- **UNVERIFIED** All customer feedback on commercial tools (Canva, Adobe, CapCut, Descript, Runway) is unavailable because review sites are blocked.

## 6. Weaknesses actually evidenced

| Product | Evidenced weakness | Source | Label |
|---|---|---|---|
| Qwen-Image-Layered | Background not separated from product (issue 29); halos around RGBA layers after compositing (issue 18); 8 hour plus inference reported on RTX 4090 (issue 30); out-of-memory on a 49 GB GPU (issue 22) | CM-13 | VERIFIED (user reports, not reproduced) |
| Kokon | Marked "experimental" for Layers lab and Blend into scene; about 12 GB model download; 8 GB VRAM minimum, beta on AMD, Intel, Apple | CM-02 | VERIFIED |
| Scumble | Version 0.1.x, "expect rough edges", no macOS build, Linux builds "not run by the author yet" | CM-05 | VERIFIED |
| SynthCut | Not code signed, last push 2026-07-21 (about 4 months old), 15 open issues | CM-07 | VERIFIED |
| Kerf | Noncommercial licence blocks commercial use | CM-08 | VERIFIED |
| OpenFilm | 46 item defect list on a 30 minute 1080p render (render cannot resume, clip properties cannot be keyframed, no loudness processing); MCP tools missing | https://github.com/openfilm/openfilm/issues/303 (CM-19) | VERIFIED (one user report) |
| Rushilo | Closed source, unverifiable website | CM-09, CM-10 | VERIFIED |
| Aixio | Benchmark run by vendor against its own chosen competitors | CM-06 | VERIFIED as a fact about the source |
