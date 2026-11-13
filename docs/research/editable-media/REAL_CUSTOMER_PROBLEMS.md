# REAL CUSTOMER PROBLEMS: Editable AI Media Workspace

Report date and retrieval date for all sources: 2026-11-10. Source IDs (CM-xx) are in SOURCE_REGISTER.md section 3.
Labels: VERIFIED (text read in a primary source), ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.

## 0. Evidence quality, stated up front

- **VERIFIED** Reachable evidence is: Hacker News via Algolia API (stories and comments), GitHub issues and README text, vendor pages, package registries.
- **VERIFIED** Not reachable: Reddit, Product Hunt, Trustpilot, G2, Capterra, YouTube comments (RP-17 to RP-22). Everything that normally carries consumer sentiment about Photoshop, Canva, CapCut and Runway is therefore **UNVERIFIED**.
- **VERIFIED** HN Algolia returned zero hits for long natural-language queries and noisy hits for short ones. Hit counts are not frequency measures. "Frequency" below is a qualitative judgement, always a HYPOTHESIS unless a count is quoted.
- **ASSUMPTION** HN and GitHub users skew technical. The population that edits AI media (marketers, short-video makers, designers) is under-represented. Do not read this file as market sizing.
- **VERIFIED** Strongest single signal class found: independent products launched to solve the problem (Mew Design, GreenOnion, Aixio, Kokon, Scumble, Qwen-Image-Layered). Builders voting with code is evidence of perceived pain, not of willingness to pay.
- **RECOMMENDATION** Before building, run 10 to 15 customer interviews. Nothing here replaces them.

Willingness to pay (WTP) in this file is **never measured**. It is a HYPOTHESIS grounded only in published prices of adjacent tools (Pixelcut Pro $10 per month, Runway Standard $12 per month, Figma full seat $16 per month, CM-16).

## 1. The 14 problems

For each: frequency (HYPOTHESIS), who has it, workaround, cost of the problem, tools that touch it, whether a desktop app can solve it, WTP (HYPOTHESIS), evidence.

### P1. AI-generated text in images is not editable

- **Who:** designers, marketers, anyone using Midjourney, DALL-E, Nano Banana style generators for posters and ads.
- **Frequency:** HYPOTHESIS high. Several independent launches target exactly this.
- **Workaround:** regenerate until text is right, retype over the image in Photoshop or Canva, or render text separately and composite.
- **Cost:** repeated regeneration; "If the text is misspelled or the layout is slightly off, the whole image is unusable" (Mew Design founder).
- **Tools:** Mew Design (editable layers, agents), GreenOnion.ai (layout from your images), Aixio Layer v2 (real text boxes with matched embedded fonts), Canva Magic Layers (per Aixio table). Kokon and Qwen-Image-Layered give image layers, no editable text (Aixio table for Qwen).
- **Desktop solvable:** partly. OCR plus font matching can run locally; quality of reconstruction is unproven. ASSUMPTION.
- **WTP:** HYPOTHESIS moderate. Crowd of freemium rivals caps price.
- **Evidence:** https://news.ycombinator.com/item?id=46029407 (VERIFIED quote); https://news.ycombinator.com/item?id=45500560 (GreenOnion Show HN, 36 points, 15 comments); https://news.ycombinator.com/item?id=46336429 ("Images, on the other hand, are much harder to modify and the times when you might want text or other layers is specifically where they fall apart"); Aixio README (CM-06). Sources CM-20, CM-06.

### P2. Fonts: AI text cannot be matched to or swapped for real fonts

- **Who:** designers and brand teams.
- **Frequency:** HYPOTHESIS medium, a sub-case of P1.
- **Workaround:** identify the font by eye or a font-finder site, recreate the text.
- **Cost:** minutes per asset; brand drift if wrong.
- **Tools:** Aixio claims "matched font embedded in the file" (vendor claim). Scumble can render words in the image via model. No other inspected tool states font matching.
- **Desktop solvable:** partly (local font DB match is feasible). ASSUMPTION.
- **WTP:** HYPOTHESIS low as a standalone feature, part of P1 value.
- **Evidence:** only the vendor feature claim (CM-06). **UNVERIFIED** as a user complaint: no HN or GitHub user complaint about fonts specifically was found.

### P3. Moving an object in a flat image or video needs manual cutting

- **Who:** photographers, social designers, compositors.
- **Frequency:** HYPOTHESIS high.
- **Workaround:** lasso or Select Subject in Photoshop, manual masks in GIMP or Krita, then fix the hole behind the object.
- **Cost:** minutes to hours per image; background fill is the hard half.
- **Tools:** Kokon Layers lab (click object, cut, fill background, move, PSD), Scumble (boxes with "moved" intent), Layer "Split into layers", Qwen-Image-Layered, ComfyUI workflows, see-through for anime characters.
- **Desktop solvable:** yes for stills, on a GPU (Kokon needs 8 GB VRAM or more, about 12 GB download). Video: HYPOTHESIS, much harder.
- **WTP:** HYPOTHESIS moderate, but free open-source options already exist (Kokon AGPL, Scumble GPL).
- **Evidence:** ComfyUI issue 11427 "workflow wanted for qwen image layered", 46 comments (https://github.com/Comfy-Org/ComfyUI/issues/11427); HN thread on Qwen-Image-Layered, 130 points (https://news.ycombinator.com/item?id=46321972); Qwen-Image-Layered issue 31 asking for automatic layer count (https://github.com/QwenLM/Qwen-Image-Layered/issues/31); Kokon 0.12 release text (CM-02). VERIFIED that demand and supply both exist. Sources CM-02, CM-13, CM-14, CM-20.

### P4. Removing a person or object leaves a hole or visible artifacts

- **Who:** photo editors, real-estate, travel, e-commerce photographers.
- **Frequency:** HYPOTHESIS high; the category is mainstream (Photoshop Generative Fill, Pixelcut, phone editors).
- **Workaround:** repeated inpainting passes, clone stamp, accept imperfect result.
- **Cost:** retries. HN comment: "the typical drawback that you cannot tell the AI that it is wrong. You want to remove something from the photo by inpainting something else over it, and the only way to do it in RapidRaw is to..." (truncated in retrieval).
- **Tools:** Photoshop, Pixelcut (unlimited background removal on Pro $10 per month), Kokon (guide "Remove objects, step by step, offline"), Scumble, Krita AI Diffusion.
- **Desktop solvable:** yes for stills. Video object removal: UNVERIFIED, not researched.
- **WTP:** HYPOTHESIS moderate, mostly already served by cheap tools.
- **Evidence:** https://news.ycombinator.com/item?id=49099271 (VERIFIED, one commenter); https://news.ycombinator.com/item?id=36130330 (2023 comment: "After 4 attempts to repaint failed, I gave up and cropped the image out"); Kokon site guides (CM-03). Sources CM-20, CM-03.

### P5. Characters are not separately animatable

- **Who:** animators, anime and game artists, explainer-video makers.
- **Frequency:** HYPOTHESIS medium, narrow audience.
- **Workaround:** manual layer separation of body parts, rigging in Live2D-like tools (ASSUMPTION, not researched).
- **Cost:** hours per character.
- **Tools:** shitagaki-lab/see-through (SIGGRAPH 2026 paper, Apache-2.0, 5,581 stars, anime character layer decomposition). Kokon is object level, not part level.
- **Desktop solvable:** research code exists; a polished desktop wrapper is plausible. HYPOTHESIS.
- **WTP:** HYPOTHESIS moderate within a niche.
- **Evidence:** 5,581 GitHub stars on see-through is a strong interest signal (CM-01, repo search result). Scenema.ai builds on "character and voice consistency in cinematic AI videos" (https://news.ycombinator.com/item?id=50420718). Sources CM-01, CM-20.

### P6. Backgrounds are hard to replace

- **Who:** e-commerce sellers, portrait and product photographers, video presenters.
- **Frequency:** HYPOTHESIS high for stills, medium for video.
- **Workaround:** background remove tools, manual masking, green screens.
- **Cost:** low per image, high at catalogue scale.
- **Tools:** Pixelcut (unlimited background removal on Pro), Kokon, Qwen-Image-Layered, Blucast (video background replacement on Linux, HN 47124903).
- **Desktop solvable:** yes for stills; video real time is demonstrated by Blucast. 
- **WTP:** HYPOTHESIS low to moderate; commodity pricing ($8 to $10 per month at Pixelcut).
- **Evidence:** Qwen-Image-Layered issue 29 "Background not separated from product in layer decomposition" (https://github.com/QwenLM/Qwen-Image-Layered/issues/29, VERIFIED, 3 comments); Pixelcut pricing (CM-16). Sources CM-13, CM-16.

### P7. Flattened AI videos cannot be edited at element level

- **Who:** creators of AI-generated clips (Veo, Kling, Seedance, Sora style).
- **Frequency:** HYPOTHESIS medium; unmet because no product does it (ASSUMPTION).
- **Workaround:** regenerate, mask and rotoscope in After Effects, or avoid the need.
- **Cost:** high; this is the main reason the feature would be valuable if it worked.
- **Tools:** none found. Qwen-Image-Layered issue 20 asks "Extend to video? Will we have a Wan-Layered?" (0 comments, https://github.com/QwenLM/Qwen-Image-Layered/issues/20).
- **Desktop solvable:** HYPOTHESIS no for now: layered video decomposition is a research problem and local GPU cost would be severe.
- **WTP:** HYPOTHESIS unknown.
- **Evidence:** one zero-comment issue. **UNVERIFIED** as a real customer pain. Source CM-13.

### P8. Fixing one scene requires regenerating the whole video

- **Who:** AI video makers, ad producers.
- **Frequency:** HYPOTHESIS high among AI video users.
- **Workaround:** re-prompt until lucky; split into per-scene generations and stitch.
- **Cost:** generation credits plus time; Runway Standard gives 625 credits per month which is about 52 seconds of Gen-4.5 (CM-16), so a retry is a visible cost.
- **Tools:** Roanot ("instead of treating a video as one giant generation, it..."), Dola Seed multi-shot, Reelsy multi-agent, OpenFilm/Remotion/HyperFrames (scene or clip level editing of code-made videos).
- **Desktop solvable:** yes where video is built from clips or code (each scene is its own object). Not for pixels generated as one piece.
- **WTP:** HYPOTHESIS moderate.
- **Evidence:** https://news.ycombinator.com/item?id=46692266 (Roanot, VERIFIED text); https://news.ycombinator.com/item?id=46956546 (Seedance2 Show HN: "playing a slot machine", VERIFIED); Runway pricing (CM-16). Sources CM-20, CM-16.

### P9. No editable source project file is delivered

- **Who:** editors who receive agent or AI output and must polish in Premiere, Resolve, Final Cut.
- **Frequency:** HYPOTHESIS medium to high among professionals.
- **Workaround:** re-create the cut by hand from the exported MP4, or ask for XML.
- **Cost:** hours per project.
- **Tools:** OpenFilm (xmeml, FCPXML export; PRs 61, 90, 173, 178), MakeMyClip Editor (exports to FCP, Resolve, Premiere), Frontstage (FCPXML/XMEML, prior), OpenChatCut (issue 27 asks FCPXML to reference original media paths), CapCut (closed draft format).
- **Desktop solvable:** yes, and several open-source projects already do it.
- **WTP:** HYPOTHESIS moderate for professionals; free open-source baseline exists.
- **Evidence:** https://github.com/0xsline/OpenChatCut/issues/27 (VERIFIED title, 5 comments); OpenFilm export PRs (https://github.com/openfilm/openfilm/pull/61 and pull/178); Kino AI Launch HN advertises review links, storage, editor (https://news.ycombinator.com/item?id=50368804, 112 points); MakeMyClip npm description (CM-11). Sources CM-19, CM-18, CM-11, CM-20.

### P10. Frameworks are incompatible (HTML, React, JSON, XML)

- **Who:** developers and agent builders who move between Remotion, HyperFrames, OpenFilm, FableCut.
- **Frequency:** HYPOTHESIS medium, developer-only.
- **Workaround:** pick one stack; rewrite.
- **Cost:** rewrite effort; licence surprises (Remotion custom licence, hosted MCP shut down 2026-10-26, PS-09, PS-10).
- **Tools:** Remotion (React), HyperFrames (HTML, Apache-2.0), OpenFilm (HTML film document, MIT), FableCut (JSON timeline), WeftCut. There is no common interchange format (ASSUMPTION; no standard found in searches).
- **Desktop solvable:** an importer/exporter layer is feasible. RECOMMENDATION: do not lead with this.
- **WTP:** HYPOTHESIS low.
- **Evidence:** the framework fragmentation is VERIFIED (different repos, formats). User pain evidence is only indirect: HN comment using "Remotion and Claude Code for CLI video editing" (https://news.ycombinator.com/item?id=45983189). **UNVERIFIED** as complaint. Sources CM-18, CM-20.

### P11. Agent-written code is hard for creators to edit

- **Who:** non-developer creators using Claude Code or Codex to produce Remotion or HTML videos.
- **Frequency:** HYPOTHESIS medium.
- **Workaround:** keep prompting the agent for every tweak; paste code into an online editor.
- **Cost:** feedback loop time. FreeMotion: "You have to prompt, copy code, set up a local Node enviro[nment]" (truncated at retrieval).
- **Tools:** FreeMotion (browser Remotion editor), HyperFrames Studio (flat inspector, keyframe editing PRs 2416, 2787), Remotion Studio (Props panel to Inspector, PR 8470), OpenFilm Studio. OpenFilm issue 303 item 3 shows even the editor forbids CSS keyframes and static clip properties cannot animate.
- **Desktop solvable:** yes; the visual layer over code is the product.
- **WTP:** HYPOTHESIS moderate; HyperFrames Pro is $25 per month (prior, UNVERIFIED today).
- **Evidence:** https://news.ycombinator.com/item?id=46732672 (VERIFIED, 8 points); https://github.com/openfilm/openfilm/issues/303 (VERIFIED, 46 item report); HyperFrames and Remotion PR titles (CM-23). Sources CM-19, CM-20, CM-23.

### P12. Style repetition: AI output all looks the same

- **Who:** brands and creators.
- **Frequency:** HYPOTHESIS medium, but diffuse.
- **Workaround:** custom LoRAs, reference images, style guides.
- **Cost:** brand dilution.
- **Tools:** Kokon supports LoRAs (issue 33, product shots), Layer "Characters" and art direction, ChatCut prompt library (prior).
- **Desktop solvable:** partly (local LoRA training is possible). The problem is mostly model side.
- **WTP:** HYPOTHESIS low as a workspace feature.
- **Evidence:** generic HN comments only, such as "AI slop always looks or sounds the same" (https://news.ycombinator.com/item?id=45124144). **UNVERIFIED** as a buyer problem. Source CM-20.

### P13. Searching for sound effects takes too long

- **Who:** video editors, creators.
- **Frequency:** HYPOTHESIS medium.
- **Workaround:** stock libraries, YouTube audio library, free archives (BBC SFX library is on HN with 44 points: https://news.ycombinator.com/item?id=41646238).
- **Cost:** minutes per cue.
- **Tools:** OpenFilm issue 303 lists the audio side as weak (no loudness processing). No SFX search tool inspected.
- **Desktop solvable:** yes (local embedding index of a SFX folder is feasible). ASSUMPTION.
- **WTP:** HYPOTHESIS low.
- **Evidence:** interest in free libraries is VERIFIED (HN), the "time spent" pain is **UNVERIFIED**. Sources CM-19, CM-20.

### P14. Assets are inconsistent across images, video and audio

- **Who:** AI storytellers, comic and explainer makers, brand teams.
- **Frequency:** HYPOTHESIS high among AI video creators.
- **Workaround:** reference images, LoRAs, character sheets, repeated re-rolls.
- **Cost:** re-rolls and manual fixes.
- **Tools:** LongStories.ai (15 minute stories with characters), Scenema.ai, Vidu Q2 ("character consistency" pitch), Seedream 4.5 ("stable characters"), Layer Characters, Kokon LoRA tests.
- **Desktop solvable:** a project that stores reference sheets is feasible; model-level consistency is not a desktop UI problem. HYPOTHESIS.
- **WTP:** HYPOTHESIS moderate.
- **Evidence:** https://news.ycombinator.com/item?id=50420718 ("We initially started Scenema to deal with character and voice consistency in cinematic AI video", VERIFIED snippet); https://news.ycombinator.com/item?id=45370902 (Vidu Q2 title claims to solve "AI video's biggest problem: character..."); https://news.ycombinator.com/item?id=46683198 (LongStories). Sources CM-20.

## 2. Summary matrix

| # | Problem | Evidence strength (1 to 3) | Frequency (1 to 3) | Desktop solvable (1 to 3) | WTP (1 to 3) | Score | Strongest source |
|---|---|---|---|---|---|---|---|
| P1 | AI text not editable | 3 | 3 | 2 | 2 | 10 | HN 46029407, 45500560 |
| P2 | Fonts | 1 | 2 | 2 | 1 | 6 | Aixio README |
| P3 | Moving objects needs cutting | 3 | 3 | 3 | 2 | 11 | ComfyUI 11427, HN 46321972 |
| P4 | Removed person leaves hole | 2 | 3 | 3 | 2 | 10 | HN 49099271 |
| P5 | Characters not separately animatable | 2 | 1 | 2 | 2 | 7 | see-through repo |
| P6 | Backgrounds hard to replace | 2 | 2 | 3 | 2 | 9 | Qwen issue 29 |
| P7 | Flat video not element-editable | 1 | 1 | 1 | 1 | 4 | Qwen issue 20 |
| P8 | One scene fix needs full regeneration | 2 | 3 | 2 | 2 | 9 | HN 46692266, 46956546 |
| P9 | No source project file | 3 | 2 | 3 | 2 | 10 | OpenChatCut issue 27, OpenFilm PRs |
| P10 | Incompatible frameworks | 1 | 2 | 2 | 1 | 6 | fragmentation (VERIFIED), pain UNVERIFIED |
| P11 | Agent code hard for creators | 2 | 2 | 2 | 2 | 8 | HN 46732672, OpenFilm 303 |
| P12 | Style repetition | 1 | 2 | 1 | 1 | 5 | generic HN comments |
| P13 | SFX search time | 1 | 2 | 2 | 1 | 6 | none direct |
| P14 | Cross-asset consistency | 2 | 2 | 1 | 2 | 7 | HN 50420718, 45370902 |

Scoring rule (RECOMMENDATION, subjective): evidence 3 means at least two independent VERIFIED primary sources including one user report; 2 means one user report or independent builder launches; 1 means vendor claim or none. Ties broken by evidence strength, then frequency. The scores are a transparent opinion, not a measurement.

## 3. Top ten ranked (HYPOTHESIS)

| Rank | Problem | Score | Why it ranks here | Competitive caveat |
|---|---|---|---|---|
| 1 | P3 Moving objects needs cutting | 11 | Highest combined evidence: 46 comment ComfyUI request, 130 point HN thread, working open-source tools | Kokon and Scumble already ship this for stills (CM-02, CM-05). Video unsolved. |
| 2 | P1 AI text not editable | 10 | Several independent launches, clear user quote | Aixio, Mew Design, Canva already compete |
| 3 | P9 No source project file | 10 | Concrete issues and PRs asking for FCPXML and XML | Open-source exporters already exist (OpenFilm, MakeMyClip) |
| 4 | P4 Removed person leaves hole | 10 | Mainstream workflow | Commodity, cheap tools |
| 5 | P8 One scene fix needs full regeneration | 9 | Credits cost makes retries expensive | Only solvable where video is composed from parts |
| 6 | P6 Backgrounds hard to replace | 9 | Qwen issue 29 shows decomposition quality gap | Commodity pricing |
| 7 | P11 Agent code hard for creators | 8 | Multiple GUI-over-code efforts (FreeMotion, HyperFrames Studio, Remotion Inspector) | Crowded, well funded rivals (HeyGen's HyperFrames) |
| 8 | P5 Characters not separately animatable | 7 | 5,581 star research repo | Narrow audience; research quality |
| 9 | P14 Cross-asset consistency | 7 | Several startups on character and voice consistency | Mostly a model problem, not a desktop UI problem |
| 10 | P2 Fonts | 6 | Verified vendor feature, tied to P1 | Weak direct evidence; may belong inside P1 |

Not in the top ten: P7 (4), P12 (5), P10 (6), P13 (6, tied with P2 but no direct evidence).

## 4. Honest conclusions

- **VERIFIED** The two best-evidenced problems (P3, P1) are already being addressed by shipped open-source and commercial products. Demand is real; the gap is not obviously open.
- **VERIFIED** The best-evidenced video problem is P9 (project files) and it is also being addressed in open source.
- **HYPOTHESIS** Where a gap may remain: P8 and P7 (scene or element level changes for AI video) and a unified project that spans image and video. These have the weakest evidence, so they carry the most risk.
- **RECOMMENDATION** Validate with interviews on P8, P7, and P14 before any build decision. Do not claim market size from this file.
- **UNVERIFIED** Every statement about what consumers of Photoshop, Canva, CapCut or Runway complain about, because the review sites and Reddit are unreachable.
