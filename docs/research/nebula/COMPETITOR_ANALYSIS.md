# Project Nebula: Competitor Analysis (Part 2)

Retrieval date for every source: 2026-11-09 (sandbox clock). Report target date: 2026-11-10. Source ids (CP-xx) are defined in `SOURCE_REGISTER.md`. OpenFilm facts come from `OPENFILM_TECHNICAL_AUDIT.md` (OF-xx ids).

Labels: **VERIFIED** (read in a primary source on the retrieval date), **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED** (not found or not retrievable; this is not the same as "absent").

## 0. Bottom line (read this first)

1. **VERIFIED: the "remote MCP video editor for agents" idea is not empty ground.** At least five products already expose a hosted or local MCP server that edits video: ChatCut (remote, OAuth, returns an editable timeline; CP-13), Descript (hosted connector; edits land in a Descript project; CP-22), Tella (remote `api.tella.com/mcp`; CP-20), invideo (`mcp.invideo.io/mcp`, claims NLE timelines; CP-24) and HyperFrames (hosted beta MCP at `mcp.heygen.com/mcp/hyperframes/`, plus a free Studio app and local CLI; CP-09, CP-10). Kino AI (YC S23, launched 2026-11-04) targets exactly "Codex or Claude Code plus teammates on one timeline with review notes" (CP-35, CP-37). Velorn, Frontstage and several smaller open-source editors ship MCP servers too (CP-15, CP-17, CP-39).
2. **VERIFIED: Remotion shut down its own hosted MCP server on 2026-10-26**, citing token cost paid by Remotion, difficulty of installing MCP servers, agents not invoking them reliably, and duplication of its `/remotion-docs` skill (CP-04). This is direct evidence against assuming that a remote MCP alone is a moat or even the preferred agent interface. Skills plus CLI are winning in the code-video ecosystem (Remotion, HyperFrames, OpenFilm all lead with skills; CP-05, CP-07, OF-01).
3. **VERIFIED: the two code-video frameworks are huge and moving daily.** Weekly npm downloads on 2026-11-02 to 2026-11-08: `remotion` 3,425,895, `hyperframes` 1,397,675, `openfilm` 13,349 (CP-12). GitHub stars: Remotion 71,980, HyperFrames 81,574, OpenFilm 5,549 (CP-01, CP-07 on 2026-11-09; OF-02 re-fetched 2026-11-10, the single OpenFilm star snapshot used in every file). Both Remotion and HyperFrames are building visual editors on top of their own formats (CP-01 issues, CP-10). Our editor would compete with the framework owners' own editors.
4. **HYPOTHESIS (to test, not proven):** the remaining defensible gaps are (a) framework-neutral import of agent-made projects (Remotion, HyperFrames and OpenFilm formats), (b) team governance and repeatable brand/style systems across projects, (c) validation and QA gates. None of the competitors read in this report was found to do all three; "found nothing" here means not found in public docs and READMEs, not proven absent.

## 1. Method and limits

- Primary sources: official pricing pages, docs, GitHub APIs (stars, licence SPDX, push dates, releases), READMEs, npm download API, Hacker News Algolia API. Product behaviour was **not** exercised (no accounts, no agent runs), so "advertised" integrations are marked advertised unless source code or docs describe the mechanism.
- Unreachable (recorded in the register as UNRETRIEVED): Adobe pages (HTTP 403), Reddit, Trustpilot, G2, Capterra, Product Hunt (403), VEED pricing figures (JavaScript-rendered), frontstage.ai and frontstage.video and cutline.video (no connection), YouTube comments, Discord content.
- GitHub star counts in this environment are unusually high for young repositories (for example OpenMontage 79,049 stars, created 2026-03-29). They are reported as retrieved; I did not verify that they are organic, and **stars are not usage**.
- Pricing is quoted as displayed on 2026-11-09 and often promotional ("50% off" banners, annual-versus-monthly toggles). Treat it as a snapshot.

## 2. Categories

| Category | Products |
|---|---|
| Direct competitors (agent-operable editor with MCP or agent chat, aimed at agent-made or agent-assisted videos) | Kino AI, ChatCut, HyperFrames Studio (hosted MCP + browser editor), Tella (agent + MCP), Descript (MCP), invideo (MCP), OpenFilm (local, CLI/ACP, not MCP) |
| Open-source competitors | OpenFilm (MIT), HyperFrames (Apache-2.0), Velorn (GPL-3.0), Frontstage (GPL-3.0), OpenChatCut (AGPL-3.0), Pireel (AGPL-3.0), WeftCut (MIT), FableCut (MIT), Cartcut (MIT), Concat (AGPL-3.0), palmier-pro (GPL-3.0), Cutline candidates (MIT), Remotion (source-available, not OSI open source) |
| Indirect competitors (generation platforms or conventional NLEs) | CapCut, VEED, Runway, Higgsfield, Adobe Premiere Pro, DaVinci Resolve |
| Infrastructure providers | Remotion (Lambda, Player, Editor Starter), Shotstack (Edit API, Studio SDK), HyperFrames cloud render, Mux (credit offer on Remotion pricing page) |

The product-by-product detail for the 17 requested products follows in section 3. Newly discovered competitors are in section 4. The feature matrix is in section 5.

## 3. The 17 requested products

Field order for each: website; GitHub; purpose; audience; formats; editing; agent integrations; MCP; skills/templates; BYOK; cloud/local; assets; rendering; export; collaboration; pricing; licence; complaints; limitations; activity.

### 3.1 OpenFilm (full audit in `OPENFILM_TECHNICAL_AUDIT.md`)
- **Website / GitHub:** https://openfilm.dev ; https://github.com/openfilm/openfilm (OF-01, OF-02).
- **Purpose / audience:** local-first "film.html" editor and renderer for videos that AI agents write as HTML pages; creators and developers using coding agents (OF-01, OF-06).
- **Formats / editing:** project is a folder with `film.html`, `pages/`, `assets/`; every page exposes `frame(t)`. Studio has a multi-track timeline (move, trim, roll, slip, slide, ripple, markers, waveforms), text inspector, captions, per-property keyframes written as CSS `@keyframes` (OF-31, audit section 7). VERIFIED.
- **Agents / MCP:** CLI (`npx openfilm ...`) and skills (`npx skills add openfilm/openfilm`); desktop chat speaks the Agent Client Protocol (ACP), not MCP. **VERIFIED: no OpenFilm MCP server** in source (audit section 6). Advertised agents: Claude Code, Codex, Copilot, Cursor, OpenCode and others; end-to-end behaviour per agent is UNVERIFIED.
- **BYOK / execution:** yes, Settings -> Services; optional OpenFilm account credits (prices UNVERIFIED, OF-41 was a 404). Local only (Studio on 127.0.0.1, Chromium + ffmpeg + Node 22.2+).
- **Assets / rendering / export:** project-folder assets, proxies, bundled library; Playwright Chromium frames piped to ffmpeg; export MP4/WebM/MOV (ProRes 4444 alpha), GIF, PNG sequence, audio stems, SRT/VTT, and **editable-project exports**: xmeml v4 (Premiere/Resolve), FCPXML, Jianying/CapCut draft folders. Note the difference: these are NLE interchange files, not a round-trip back into OpenFilm.
- **Collaboration:** none (single-user, localhost; local git per project with no remote).
- **Pricing / licence:** app free; MIT (OF-03); trademark policy forbids a hosted service using the name (OF-05).
- **Complaints / limits:** third-party issue #303 lists 46 defects against 0.2.6 on a 30-minute film (render resume, static clip properties, no loudness chain, MCP tools not reaching the model; OF audit notes some may be fixed on main). See CUSTOMER_PROBLEM_RESEARCH.md.
- **Activity:** created 2026-10-04, pushed 2026-11-09, releases 0.3.1 and 0.3.2, 35 open issues, 5,549 stars (OF-02, snapshot 2026-11-10 05:31 UTC), 13,349 weekly npm downloads (OF-02, CP-12).

### 3.2 Frontstage
- **Identity: UNVERIFIED.** No official site could be reached (`frontstage.ai`, `frontstage.video` failed to connect). The only match found by GitHub search is `x777/frontstage` ("The AI-native video editor. Free, open source", https://frontstage.studio per its README). I could not confirm this is the product the founder means (CP-17).
- **GitHub:** https://github.com/x777/frontstage ; GPL-3.0; 14 stars; created 2026-07-05; last push 2026-09-12; release v0.2.0 (2026-09-12); 0 open issues. Low activity relative to peers.
- **Purpose / audience:** AI-native timeline editor, "in your browser or on Windows" (README, advertised).
- **Editing (advertised in README):** multi-track, ripple/razor, keyframes on opacity/position/scale/crop/volume, 21 GPU effects, LUTs, chroma key, captions with on-device Whisper, visual search.
- **Agents / MCP:** advertised in-app agent (40+ tools, any model via OpenRouter) and an **MCP server with 51 tools** (README claim; source not inspected, so "working integration" is UNVERIFIED).
- **BYOK:** yes by README (fal.ai for generation, OpenRouter for the agent).
- **Execution / export:** browser or Windows app; export MP4, FCPXML (Resolve/Final Cut), XMEML (Premiere), SRT/VTT.
- **Pricing / licence:** free; GPL-3.0 (copyleft, relevant if we ever wanted to reuse code).
- **Collaboration, rendering infra, complaints:** not found / UNVERIFIED.

### 3.3 HyperFrames Studio (HeyGen)
- **Website / GitHub:** https://hyperframes.heygen.com , https://hyperframes.studio ; https://github.com/heygen-com/hyperframes (CP-07).
- **Purpose / audience:** "Write HTML. Render video. Built for agents." Open-source framework turning HTML/CSS/media and seekable animations (GSAP etc.) into deterministic MP4, plus a free Studio desktop app (macOS, Windows, Linux .deb) and a HeyGen-hosted authoring path (CP-07, CP-10).
- **Editing:** Studio exposes a browser editor; the docs nav lists "Edit timing on the timeline", "Captions, assets and variables", canvas/motion/code editing (docs nav, CP-09). Third-party feature requests show it lacks ripple/roll/slip trims (issue #3285, closed). Depth of editing UNVERIFIED (not exercised).
- **Agents:** README lists Claude Code, Codex, Cursor, Gemini CLI, IBM Bob; the pricing page lists Claude Code, Codex, Grok, Antigravity, OpenCode, GitHub Copilot, Hermes Agent, OpenClaw, Qoder (CP-07, CP-08). Installed as skills or a Claude Code plugin (9 published skills).
- **MCP: VERIFIED (docs).** "HyperFrames MCP is a hosted connector" at `https://mcp.heygen.com/mcp/hyperframes/`, beta, requires a HeyGen account, rendering on HeyGen infrastructure; the docs themselves state hosted output "does not give you the same local project folder, browser editor surface, or debugging access as the local path" (CP-09). This is the closest existing analogue to the "remote Video Director MCP" and it carries its own stated limits.
- **Skills / templates:** skills, a registry/catalog of blocks, "801 inspirations", 200+ scenes shared in discussions (CP-08, CP-07).
- **BYOK:** the Studio is "free with your own Claude Code" and supports OpenCode free models (CP-08, CP-11). This is agent BYOK (your agent subscription or model), distinct from API-key BYOK for media models. Whether Studio accepts arbitrary provider API keys: UNVERIFIED.
- **Execution / rendering:** local CLI renders (Chrome BeginFrame, FFmpeg) and HeyGen cloud exports. Producer code references a Lambda render plan cap (PR #7036, open), suggesting an AWS Lambda path; not verified.
- **Export:** MP4 default; `--format mov` listed (segmented capture with mov fails, issue #6481). Editable-project export to Premiere/Resolve: not found / UNVERIFIED.
- **Collaboration:** "unified reviews" and sharing rendered videos appear in open PR #7135; team collaboration UNVERIFIED.
- **Pricing (CP-08):** Free $0 (3 AI clips/month, 5 cloud exports/month, 15 remix inspirations); Pro $25/month (25,000 credits, unlimited cloud exports and background removal, 801 inspirations, HeyGen video/voice and partner models). "HyperFrames Pro is separate from HeyGen plans."
- **Licence:** repo Apache-2.0 (CP-07). Licence of the Studio app binary and hosted service: UNVERIFIED.
- **Complaints / limits:** see customer file (macOS XProtect blocks render #6530; silent drops of failed remote media #6606; render exits 0 with missing text on font-less Linux #7406; doctor/render disagree #7407; HN comment calling it "vibe-coded", CP-35).
- **Activity:** created 2026-03-10; v0.9.26 on 2026-11-09; 234 open issues; 81,574 stars; 1.40M weekly npm downloads.

### 3.4 Remotion
- **Website / GitHub:** https://www.remotion.dev ; https://github.com/remotion-dev/remotion (CP-01).
- **Purpose / audience:** React framework to create videos programmatically; developers, SaaS builders, and now coding-agent users. Products: Studio, Player, Lambda, Editor Starter, Timeline, Captions, Convert (docs nav, CP-03).
- **Editing:** Remotion Studio with an emerging "Visual Mode" (direct canvas manipulation, drag/resize handles in progress; issues #10736, #11630, PR #12236 "Rewrite timeline in canvas"). Editor Starter is a paid template for building editors (included in the Enterprise licence; CP-03). Depth UNVERIFIED.
- **Agents:** Agent Skills and a Claude Code plugin; `/remotion-docs` skill (CP-05). **MCP: the hosted Remotion MCP was shut down 2026-10-26** (CP-04). A "WebMCP" docs entry exists in the AI section nav; not read.
- **Skills/templates:** official skills, templates, Elements, prompts (CP-03).
- **BYOK:** not applicable (framework); agent is the user's own.
- **Execution / rendering:** local, server-side, client-side rendering, and **Remotion Lambda** (AWS) for distributed rendering (docs nav; HN user: "Lambda fanout is amazing for speed up", CP-35 opinion).
- **Export:** video (MP4 etc.). Editable-project export to NLEs: not found / UNVERIFIED.
- **Collaboration:** none in the framework.
- **Pricing (CP-03):** Free licence for individuals and companies of up to 3 people; Company License priced "according to usage" (the $250 figure on the page is Mux credits for new Mux customers, not a licence price; corrected 2026-11-09, see FM-25), Remotion for Creators $25/month per seat (manual low-volume, local, AI agents allowed), Remotion for Automators $0.01 per render with $100/month minimum (for products such as video editors and prompt-to-video apps, and embedding the Player), Enterprise from $500/month. **This matters to us:** a commercial product built on Remotion that renders for customers falls under the Automators tier, so cost per render is a unit-economics input.
- **Licence:** custom Remotion License (GitHub SPDX "NOASSERTION"); source-available, not OSI open source (CP-02, CP-06).
- **Complaints / limits:** `renderMedia` hanging on stalled audio (#12817, closed), skill drift (stale `@remotion/sfx` import in generated skills #12439, global skills shadowing project skills #11809), long render times on shared cloud in discussion #5204 (2025). See customer file.
- **Activity:** v4.0.542 published 2026-11-09; 209 open issues; 71,980 stars; 3.43M weekly npm downloads.

### 3.5 Tella
- **Website:** https://www.tella.com (CP-19, CP-20). **GitHub:** none found for the product (proprietary).
- **Purpose / audience:** screen recording and video creation for product demos, teams; now with a chat-based "Tella Agent", "Tella Motion" and "Auto Capture" (Show HN, 2026-10-29, CP-46).
- **Editing:** browser editor; agent edits "from a chat in the editor". Formats: video, audio, separate clips, raw recordings, thumbnails, subtitles export (CP-19).
- **MCP: VERIFIED advertised, remote.** `claude mcp add --transport http ... https://api.tella.com/mcp`; one-click apps for ChatGPT and Claude; Codex, Cursor, OpenCode supported. The founders state the in-app agent "uses the same tools as our MCP" (Show HN). Tools cover editing, transcripts, export, publishing, library organisation.
- **Skills:** "Video Skills" directory (Audiogram, Blog post to explainer, Brand clone...), CP-20.
- **BYOK:** not found / UNVERIFIED. Execution: cloud. Rendering infra: undisclosed.
- **Pricing (CP-19):** Pro $13 per user/month (annual), Premium $19; 4,500 and 9,000 credits/month; credits power the agent; Enterprise custom.
- **Collaboration:** team collaboration and sharing on Pro; Enterprise SSO.
- **Licence:** proprietary. **Complaints:** not retrieved (review sites blocked). **Limits:** it edits recordings and videos made inside or imported to Tella; importing agent-made HTML/Remotion projects as editable: not found / UNVERIFIED.

### 3.6 Descript
- **Website:** https://www.descript.com ; MCP page https://www.descript.com/mcp ; API docs https://help.descript.com/developers (CP-21, CP-22).
- **Purpose / audience:** text-based audio/video editing; podcasters, marketers, teams; "more than 6 million creators and teams use Descript" (vendor claim).
- **Editing:** mature editor (transcript editing, Studio Sound, filler word removal, multicam, captions, templates, AI "Underlord" co-editor).
- **MCP: VERIFIED advertised, hosted.** "No app to install or server to configure. You just sign in with your Descript account"; "Every edit lands in a project in your drive". Example asks include b-roll, reframing to 9:16, music bed, matching caption style. Plus an API (CP-22).
- **BYOK:** not found. **Execution:** cloud app plus desktop. **Rendering:** vendor-managed.
- **Pricing (CP-21):** Hobbyist $16 (annual display) / $24 monthly, 10 media hours, 400 AI credits; Creator $24 / $35, 30 media hours, 800 credits, 4K; Business $50 / $65, 1,500 credits; Enterprise custom (per person per month; I read the first number as the annual-billing price because the page toggles Monthly/Annual; confirm before quoting).
- **Collaboration:** yes (teams, shared projects). **Licence:** proprietary. **Export:** MP4 1080p/4K, transcripts, SRT; NLE interchange: not verified.
- **Limits:** it edits recorded or generated media; it does not read a Remotion or HTML composition as editable layers (not found / UNVERIFIED).

### 3.7 ChatCut
- **Website:** https://chatcut.io ; **GitHub (plugins only):** https://github.com/ChatCut-Inc/agent-plugin (Apache-2.0, 1,023 stars, created 2026-06-25, pushed 2026-11-06, 11 open issues; CP-13). The editor itself appears to be closed source (ASSUMPTION; the repo contains plugins and docs).
- **Purpose / audience:** "AI video editor for agents": MCP server and plugin letting Codex, ChatGPT, Claude Code, Cursor, Gemini CLI, Antigravity, Grok Bot and Chinese agent hosts edit your footage and get an **editable timeline** back.
- **MCP: VERIFIED advertised, both shapes.** Remote: `https://api.chatcut.io/api/external-mcp/mcp` with OAuth sign-in (hosted Web plugin). Local: ChatCut Desktop exposes a local `chatcut_desktop` MCP server (README). Whether the remote and desktop tool sets are identical: UNVERIFIED.
- **Editing / features:** silence and filler removal, text-based editing, multicam sync, captions (incl. Chinese), motion graphics, voice clone, music, SFX, AI video generation (Seedance, Kling), kinetic typography (Desktop), editable timeline export.
- **BYOK:** generation uses ChatCut credits; BYOK for media models not found / UNVERIFIED. **Execution:** web, macOS, Windows desktop. **Rendering:** hosted for web; local for desktop (README says "Desktop" items), details UNVERIFIED.
- **Pricing (CP-14):** Free ($0, web export limit 60 minutes total); $21/month annual ($25 monthly) with 100 credits; $38 ($50) with 200 credits; $141 ($200) up to 800 credits and higher tiers; "No export limit" on paid. Credits fund generation; the free tier states some features are free inside Codex, Claude and WorkBuddy.
- **Collaboration:** multiple timeline versions; team features UNVERIFIED. **Licence:** plugins Apache-2.0; product proprietary.
- **Complaints:** none retrieved (review sites blocked). **Note:** `0xsline/OpenChatCut` is a separate AGPL project with a similar name; relationship to ChatCut is UNVERIFIED, do not conflate.

### 3.8 Cutline
- **Identity: UNVERIFIED / ambiguous.** The name is used by several unrelated, tiny projects; none is confirmed as the product meant (CP-18; `cutline.video` unreachable). Candidates found by GitHub search:
  - `Aepzie/cutline`: "Open-source browser video editor with a first-class MCP server: AI agents edit the timeline while you...", MIT, 1 star, created 2026-10-13, pushed 2026-10-27, 12 open issues.
  - `aviralj02/cutline`: "A video editor in your browser: version control, AI on your own key, and no sign-up", MIT, 0 stars, created 2026-09-08, pushed 2026-11-07. README (advertised): every change (human or agent) is a version you can restore or branch; AI via BYOK; footage stays in browser-private storage.
  - `Mehal45/Cutline` (MIT, 9 stars, Windows/Mac desktop CapCut-style editor, on-device Whisper/Kokoro) and `jt2qrtp29t-netizen/Cutline` (GPL-3.0, 10 stars, native macOS Swift editor).
- None has meaningful adoption evidence (0 to 10 stars). I did not find a commercial company named Cutline with agent features. Pricing, collaboration, rendering infrastructure: not found / UNVERIFIED. The `aviralj02` design (versioned timeline, agent edits as versions, BYOK) is a useful pattern reference only.

### 3.9 Velorn
- **Website:** https://velorn.ai ; **GitHub:** https://github.com/VelornLabs/velorn (GPL-3.0; 527 stars; created 2026-03-08; last push 2026-10-12; v0.3.37 on 2026-10-12; 25 open issues; CP-15, CP-16).
- **Purpose / audience:** open-source desktop AI video workstation (Windows, macOS, Linux): planning, generation, asset management, timeline, captions, effects, export. Audience: AI video makers (music videos, UGC-style ads) using ComfyUI.
- **MCP: advertised, local, "100+ MCP tools"** for Claude Code, Codex and other MCP clients (README). Not independently tested.
- **Generation:** all current generation features require a locally running ComfyUI instance (README). Editing/captions/export/MCP editorial tools work without ComfyUI.
- **BYOK:** ComfyUI API workflows and cloud nodes (partner nodes with keys); detail UNVERIFIED. **Execution:** local desktop. **Collaboration:** none found. **Pricing:** free. **Templates:** ComfyUI template catalog (500+ templates browser).
- **Activity:** last push is 4 weeks before retrieval, slower than most peers. Customer complaints: not retrieved.

### 3.10 invideo
- **Website:** https://invideo.io ; MCP: https://invideo.io/mcp/ ; CLI: https://github.com/invideoio/cli (named on the MCP page; repo not audited) (CP-23, CP-24).
- **Purpose:** AI video generation and editor; the MCP page claims "Edit professional NLE timelines, color correct footage, mix audio, and generate images, video and audio" from Claude, ChatGPT, Cursor or any MCP client at `https://mcp.invideo.io/mcp`.
- **Status:** MCP existence VERIFIED (page); depth of timeline editing VERIFIED only as marketing, UNVERIFIED as behaviour.
- **Pricing (CP-23):** Starter shown at $10 per seat/month billed annually (struck-through $20), 400 credits/month, no guest seats on Starter; higher tiers (Max etc.) not captured. Plans have seats and multiplayer editing on higher tiers (page text).
- **BYOK:** not found. **Execution:** cloud. **Licence:** proprietary. **Collaboration:** multiplayer editing and seats on higher plans.
- **Complaints / limits:** not retrieved.

### 3.11 CapCut
- **Website:** https://www.capcut.com (CP-25). Owned by ByteDance (general knowledge; not re-verified here).
- **Purpose:** consumer and prosumer editor (web, desktop, mobile) with templates and AI generation.
- **Pricing (CP-25):** Free; Pro $19.99/month (1,200 AI credits, 1 TB storage, premium templates); Ultra $79/month; Seedance generation priced per second.
- **MCP: no official MCP found on the pricing page (UNVERIFIED).** Third-party: `mrbuslov/capcut-ai-editor` (MCP, 123 stars, MIT) and `xuliang2024/cutcli-cookbook` (CapCut/Jianying draft files, 201 stars, CP-39). Jianying/CapCut drafts are the **editable-project format** OpenFilm exports (OF audit).
- **BYOK:** no. **Execution:** local plus cloud. **Collaboration:** team spaces on paid (not verified). **Licence:** proprietary. **Limits:** closed project format with no documented public API (ASSUMPTION; not verified here).

### 3.12 Higgsfield
- **Website:** https://higgsfield.ai ; MCP: https://higgsfield.ai/mcp (CP-26, CP-27).
- **Purpose:** AI image and video **generation** platform with studios (Ads, Shorts, Cinema, AI Influencer, "Edit" and "Canvas" in nav). Not primarily an editor.
- **MCP: VERIFIED advertised, remote:** `https://mcp.higgsfield.ai/mcp` for ChatGPT, Claude, Claude Code, Telegram, CLI; tools: generate video/image, edit photo, video edit, reference-video remake ("Genjutsu"). It is a generation interface via MCP, not a timeline editor.
- **Pricing:** page retrieved but prices were not extractable from the text (UNVERIFIED). **BYOK:** not found. **Licence:** proprietary. Complaints: not retrieved.

### 3.13 Runway
- **Website:** https://runwayml.com ; MCP: https://runway.com/mcp (CP-28, CP-29).
- **Purpose:** AI generation (Gen-4.5 etc.), editing tools, brand kits, apps/App Studio; creative and enterprise users.
- **MCP: VERIFIED advertised, hosted:** connect via ChatGPT plugins, Claude, Grok Bot, Cursor, Replit; "Generate high-quality images and videos right from where you're already working". Generation, not timeline editing.
- **Pricing (CP-28):** Free; first two paid tiers shown at $12 and $28 per month on annual billing ($15 and $35 monthly); a tier lists 2,250 monthly credits (about 187 s of Gen-4.5); "Runway MCP" listed as a paid-tier feature. Plan names not captured.
- **API:** developer API at https://docs.dev.runwayml.com/ (page reachable; contents not audited). **Licence:** proprietary.

### 3.14 VEED
- **Website:** https://www.veed.io (CP-30). **Purpose:** browser video editor with AI (subtitles, avatars, AI video, ads templates, voice).
- **Pricing:** UNRETRIEVED (page is JavaScript-rendered; only a note that enterprise trials need at least 3 users was readable). **MCP:** `https://www.veed.io/mcp` returned only an app shell; MCP support UNVERIFIED. **BYOK, collaboration, rendering infra:** not found. **Licence:** proprietary.

### 3.15 Adobe Premiere Pro
- **Website:** https://www.adobe.com/products/premiere.html returned HTTP 403 (UNRETRIEVED, CP-31). Pricing UNVERIFIED.
- **Role:** the reference professional NLE; accepts xmeml/FCPXML-style interchange (OpenFilm exports xmeml v4 specifically for Premiere and Resolve; OF audit).
- **Agent integration:** no official Adobe MCP retrieved. Third-party MCPs exist: `hetpatel-11/Adobe_Premiere_Pro_MCP` (MIT, 839 stars, pushed 2026-11-02) and `leancoderkavy/premiere-pro-mcp` (MIT, 503 stars, "independent, local-first") (CP-40). Their reliability: UNVERIFIED. Execution: local desktop with cloud collaboration (Adobe features not verified here). Licence: proprietary, subscription.

### 3.16 DaVinci Resolve
- **Website:** https://www.blackmagicdesign.com/products/davinciresolve (CP-32). **Purpose:** editing, colour, VFX (Fusion), audio (Fairlight) in one app, used by professionals.
- **Pricing (page):** free version; Resolve Studio "Buy Online Now $236" displayed on the page at retrieval.
- **Collaboration:** multi-user project library exists in Resolve (general knowledge, ASSUMPTION; not verified from the retrieved page). **Scripting API:** ASSUMPTION that Resolve has a Python/Lua API; not verified here. **MCP:** none found in my GitHub search; UNVERIFIED. Execution: local desktop. Licence: proprietary.
- A founder-style "AI video developer" in the HN thread says they "do some editing with resolve but it takes FOREVER" (CP-35); that is one user, not a trend.

### 3.17 Shotstack
- **Website:** https://shotstack.io ; pricing https://shotstack.io/pricing/ ; SDK repo https://github.com/shotstack/shotstack-studio-sdk (61 stars, NOASSERTION licence, pushed 2026-11-03) (CP-33, CP-43).
- **Purpose:** video editing **infrastructure**: Edit API (JSON timeline to rendered video), Studio SDK / white-label editor, AI image/video/audio generation during render, Make/Zapier/n8n integrations; the nav shows "Agentic video editing" (page not found at the URL I tried, so detail UNVERIFIED).
- **Pricing (CP-33):** pay as you go $10 for 50 minutes (20 cents/minute); Starter $39/month (250 min), Pro $99 (750 min), Scale $199 (2,000 min), Volume $499 (10,000 min), down to 5 cents/minute; storage 5 to 75 GB; 4K on higher tiers; team seats on higher tiers.
- **BYOK:** not found. **Collaboration:** team seats. **MCP:** not found in the docs I retrieved (UNVERIFIED). **Licence:** proprietary service.
- **Relevance:** the cost benchmark for cloud rendering (5 to 20 cents per minute of output) and a direct example of "editor SDK plus render API" that a customer could embed instead of buying our product.

## 4. Newly discovered relevant products (at least five required; 17 table rows covering 21 products)

**Counting rule:** the table has rows N1 to N17. Fifteen rows (N1 to N14 and N16) name one product each. N15 bundles three companion tools (Lampo, 1human, Veyrul) and N17 bundles three NLE wrappers (two for Premiere, one for After Effects), so counted by product the total is 15 + 3 + 3 = 21. The earlier figure "15 newly found" counted only the single-product rows N1 to N14 and N16 and is superseded. Product-level counts use 21; row references (N1 to N17) use 17. N16 (Artcraft) is only a commenter's description and N15 items are founder-affiliated self-posts, so a stricter count of audited, independent products would be lower.

Found via GitHub topic and keyword searches (`topic:remotion`, `topic:hyperframes`, `mcp video editor`, `agent video editing mcp`), Hacker News, and Remotion/HyperFrames discussion boards (CP-38, CP-39, CP-35, CP-45). Stats are from the GitHub API on 2026-11-09.

| # | Product | Type | Licence | Stars | Created / last push | MCP | Notes (labels) |
|---|---|---|---|---|---|---|---|
| N1 | **Kino AI** (https://kino.ai) | Direct, proprietary desktop + cloud | proprietary | n/a | Launch HN 2026-11-04 (112 points, 36 comments) | Local MCP at 127.0.0.1:45680 via desktop app; free tier 100 metered MCP calls/week (CP-37) | YC S23. Built on Remotion. Pitch: multiplayer timeline, review links, local media, templates, agent "turns a project into a template". Pricing has Free / Editor / Editor Plus with per-seat Seedance credit; exact dollar prices UNVERIFIED (page rendered "Loading"). Most direct competitor found. |
| N2 | **OpenMontage** (OpenMontageInc/OpenMontage) | OSS agentic production system | AGPL-3.0 | 79,049 | 2026-03-29 / 2026-11-09 | not verified | "12 production pipelines", Remotion topic; 325 open issues. Pipeline generator, not an editor (description-based). |
| N3 | **OpenChatCut** (0xsline/OpenChatCut) | OSS local-first conversational editor | AGPL-3.0 | 3,020 | 2026-07-15 / 2026-11-06 | MCP topic; issue #225 asks for an export tool for external agents | Multi-track timeline; export bugs on Windows (#223, #175). Relationship to ChatCut UNVERIFIED. |
| N4 | **palmier-pro** (palmier-io) | OSS macOS editor "built for AI" | GPL-3.0 | 14,711 | 2026-04-07 / 2026-11-02 | tagged MCP | 105 open issues. |
| N5 | **Concat** (jub0t/Concat) | OSS local-first scriptable editor | AGPL-3.0 | 16,134 | 2026-08-25 / 2026-11-08 | tagged MCP | 256 open issues; beta. |
| N6 | **Pireel** (pireel/pireel) | OSS "alternative to CapCut, ChatCut", drivable by any agent over MCP | AGPL-3.0 | 1,363 | 2026-07-20 / 2026-11-09 | yes (description) | Hyperframes topic. |
| N7 | **WeftCut** | OSS AI editor, drive the timeline from agents | MIT | 325 | 2026-05-22 / 2026-11-09 | yes (description) | macOS, Windows, Linux. |
| N8 | **FableCut** (ronak-create) | OSS zero-dependency browser editor, JSON timeline | MIT | 786 | 2026-07-06 / 2026-10-30 | "MCP + REST" | JSON timeline is a clean agent interface. |
| N9 | **Cartcut** (cartesiancs/cartcut) | OSS "video editor for AI agents" | MIT | 828 | 2022-08-26 / 2026-11-09 | agent-oriented | Older project repositioned. |
| N10 | **KinoCut** (KyaniteLabs/kinocut) | OSS guardrailed MCP server (FFmpeg, Hyperframes) | Apache-2.0 | 260 | 2026-03-21 / 2026-11-09 | yes | Closest to "validated edits via MCP". |
| N11 | **ffmpeg-skill** (kajisho5) | OSS skill, 42 FFmpeg tools with machine-readable contract | MIT | 4,879 | 2026-09-03 / 2026-11-07 | skill, not MCP | Shows demand for deterministic edit tools. |
| N12 | **claude-code-video-toolkit** (digitalsamba) | OSS toolkit: script, voiceover, music, clips, Remotion render | MIT | 2,491 | 2025-12-09 / 2026-11-09 | no | Full pipeline for Claude Code. |
| N13 | **html-video** (nexu-io) | OSS HTML to video for coding agents | Apache-2.0 | 4,823 | 2026-05-27 / 2026-06-21 | no | Stale since 2026-06-21 (4.5 months). |
| N14 | **FreeMotion** (https://freemotion.dev) | Free browser Remotion editor with Claude Code workflow | unknown | n/a | Show HN 2026-01-23 | no | Closes the "prompt, copy code, set up Node, render" loop in browser (CP-41). |
| N15 | **Lampo / 1human / Veyrul** | Tiny companions: frame-exact review notes for agents (Lampo), shared motion references (1human), caption retiming adapter (Veyrul) | varies | n/a | Posted in Remotion/HyperFrames discussions, Oct to Nov 2026 | n/a | Signals unmet demand for review notes and recut tooling; each is a founder-affiliated self-post, not independent proof of demand (CP-45). |
| N16 | **Artcraft** (storytold/artcraft) | OSS AI media tooling "controlled over MCP" | unknown | n/a | mentioned in Kino HN thread | yes (commenter's description) | Only a commenter's description; not audited. |
| N17 | Third-party MCP wrappers for Premiere (839 and 503 stars) and After Effects (876 stars) | OSS | MIT | see left | 2026 | yes | Bridge existing NLE/VFX apps to agents (CP-40). |

## 5. Competitive feature matrix

Legend: Y = verified in a primary source this session; Y(adv) = advertised in README/marketing, not tested; N = verified absent (source or docs read); "-" = not found / UNVERIFIED (does not mean absent). Cloud/local: C = cloud, L = local, B = both.

| Product | Remote MCP | Local MCP | CLI/skills | BYOK | C/L | Real editor (timeline) | Editable-project export | Templates/skills | Collab | Pricing (entry paid) | Licence | Activity (2026-11-09) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| OpenFilm | N (OF audit) | N | Y (CLI+skills, ACP chat) | Y | L | Y (Studio) | Y (xmeml, FCPXML, Jianying) | Y | N (single-user) | free; credits UNVERIFIED | MIT | created 2026-10-04, pushed today |
| Frontstage (x777) | - | Y(adv) 51 tools | - | Y(adv) | B | Y(adv) | Y(adv) FCPXML/XMEML | - | - | free | GPL-3.0 | 14 stars, last push 2026-09-12 |
| HyperFrames Studio | Y (hosted beta) | - | Y (CLI+9 skills+plugin) | Y (own agent; media keys -) | B | Y (browser editor, depth -) | - | Y (catalog, 801 inspirations) | - (reviews PR open) | Pro $25/mo | Apache-2.0 (repo) | v0.9.26 today, 81.6k stars |
| Remotion | N (shut down 2026-10-26) | N | Y (skills, plugin) | n/a | B (Lambda) | Y (Studio, Visual Mode emerging) | - | Y | N | free to 3 people; $25/seat, $100/mo min Automators | custom source-available | v4.0.542 today, 72k stars |
| Tella | Y | - | Y (Skills directory) | - | C | Y | - | Y | Y | $13/user/mo | proprietary | Agent launched 2026-10-29 |
| Descript | Y (hosted) | - | - | - | C+desktop | Y | - (project in Descript) | Y | Y | $16 to $24/mo | proprietary | active |
| ChatCut | Y (OAuth) | Y (Desktop) | Y (plugins) | - | B | Y | Y(adv) "editable timeline" | Y (prompt library) | - | $21/mo annual | plugins Apache-2.0 | plugin pushed 2026-11-06 |
| Cutline (ambiguous) | Aepzie: Y(adv) | - | - | aviralj02: Y(adv) | browser | Y(adv) | - | - | - | free | MIT | 0 to 10 stars |
| Velorn | - | Y(adv) 100+ tools | - | Y (ComfyUI/keys, detail -) | L | Y | - | Y (workflow catalog) | N found | free | GPL-3.0 | last push 2026-10-12 |
| invideo | Y(adv) | - | Y (CLI) | - | C | Y | - | Y | Y (seats) | $10/seat/mo annual | proprietary | active |
| CapCut | N official found (-) | third-party | third-party | N | B | Y | closed draft format (Jianying) | Y | - | $19.99/mo | proprietary | active |
| Higgsfield | Y(adv) generation only | - | CLI | - | C | partial ("Edit"/"Canvas") | - | Y | - | UNVERIFIED | proprietary | active |
| Runway | Y(adv) generation only | - | - | - | C | partial | - | Y (workflows) | Y (Team) | $12/mo annual | proprietary | active |
| VEED | - | - | - | - | C | Y | - | Y | Y | UNRETRIEVED | proprietary | - |
| Premiere Pro | N official found; third-party | third-party | - | - | L (+cloud) | Y (professional) | native | Y | Y | UNRETRIEVED | proprietary | - |
| DaVinci Resolve | - | - | - | - | L | Y (professional) | native | Y | Y (multi-user, ASSUMPTION) | free / Studio $236 | proprietary | - |
| Shotstack | - | - | - | - | C | Y (white-label SDK) | JSON template | Y | seats | from $0.05 to $0.20/min | proprietary | SDK pushed 2026-11-03 |
| Kino AI | - | Y (desktop-local) | - | Y (connect own Claude/Codex account for chat) | B (cloud proxies, local export) | Y | imports from other editors (docs nav) | Y (templates, brand match) | Y (multiplayer, review) | UNVERIFIED | proprietary | launched 2026-11-04 |

## 6. Where Nebula would land versus these products

- **A "remote MCP + cloud editor" pitch alone is a copy of ChatCut, Tella, Descript, invideo, Kino and HyperFrames hosted.** (VERIFIED existence; quality unknown.)
- **Not found in any competitor entry above (HYPOTHESIS, gap candidates):** (1) importing already-made agent projects from several frameworks (Remotion React, HyperFrames HTML, OpenFilm `film.html`) into one editable model; (2) cross-project brand/recipe system with versioned styles and automated validation; (3) a framework-neutral cloud workspace not tied to HeyGen, Remotion or a single editor. Each gap needs customer validation and a feasibility check on whether a generic importer is technically sound (the three formats have different time models: React `useCurrentFrame`, GSAP seekable timelines, `frame(t)` pages).
- **Strategic risk (VERIFIED trend):** both framework owners ship visual editors for their own formats (Remotion Visual Mode; HyperFrames Studio and browser editor) and OpenFilm exports NLE interchange. We would compete with free first-party tooling for the same users. Remotion's licensing also adds per-render cost for any hosted product (CP-03).
- **Challenge to the "Video Director MCP" premise (VERIFIED):** Remotion retired its hosted MCP because agents invoked it unreliably, installation was hard and the token cost was theirs (CP-04). A competitor's retreat is not proof that ours would fail (a tool-operating MCP differs from a docs MCP), but the question "do agents prefer skills + CLI over remote MCP for editing?" must be tested before building.

## 7. What I did not verify (honest limits)

No competitor product was operated. Statements about editing depth, MCP tool counts, export fidelity, and reliability are from READMEs and marketing unless stated. Review sites and Reddit were blocked, so "customer complaints" per competitor rely on GitHub issues and HN only; products without public issue trackers show no complaints here, which is a retrieval gap rather than evidence of satisfaction.

## 8. Primary source URLs (retrieved 2026-11-09)

- Remotion: https://www.remotion.dev/pricing , https://www.remotion.dev/docs/ai/mcp , https://www.remotion.dev/docs/license , https://github.com/remotion-dev/remotion
- HyperFrames: https://github.com/heygen-com/hyperframes , https://hyperframes.studio/pricing , https://hyperframes.heygen.com/guides/mcp , https://hyperframes.heygen.com/studio-app , https://hyperframes.heygen.com/guides/free-agents
- OpenFilm: https://github.com/openfilm/openfilm , https://openfilm.dev
- ChatCut: https://github.com/ChatCut-Inc/agent-plugin , https://chatcut.io/pricing
- Tella: https://www.tella.com/pricing , https://www.tella.com/mcp , https://news.ycombinator.com/item?id=50291424
- Descript: https://www.descript.com/pricing , https://www.descript.com/mcp
- invideo: https://invideo.io/pricing , https://invideo.io/mcp/
- CapCut: https://www.capcut.com/pricing ; Higgsfield: https://higgsfield.ai/mcp ; Runway: https://runwayml.com/pricing , https://runway.com/mcp ; VEED: https://www.veed.io/pricing (unreadable)
- DaVinci Resolve: https://www.blackmagicdesign.com/products/davinciresolve ; Premiere Pro: https://www.adobe.com/products/premiere.html (HTTP 403)
- Shotstack: https://shotstack.io/pricing/ , https://github.com/shotstack/shotstack-studio-sdk
- Velorn: https://github.com/VelornLabs/velorn , https://velorn.ai ; Frontstage candidate: https://github.com/x777/frontstage ; Cutline candidates: https://github.com/aviralj02/cutline , https://github.com/Aepzie/cutline
- Kino AI: https://kino.ai/pricing , https://kino.ai/docs/mcp , https://news.ycombinator.com/item?id=50368804
- Other: https://github.com/0xsline/OpenChatCut , https://github.com/OpenMontageInc/OpenMontage , https://github.com/palmier-io/palmier-pro , https://github.com/jub0t/Concat , https://github.com/pireel/pireel , https://github.com/WeftCut/WeftCut , https://github.com/ronak-create/FableCut , https://github.com/KyaniteLabs/kinocut , https://github.com/kajisho5/ffmpeg-skill , https://github.com/hetpatel-11/Adobe_Premiere_Pro_MCP , https://freemotion.dev
