# Project Nebula: Executive Summary and Final Decision (Part 15)

Research date: 2026-11-09 (sandbox clock; target date 2026-11-10). All numbers and claims trace to `SOURCE_REGISTER.md`. Labels: **VERIFIED**, **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED**. Nothing here is legal advice. This is research only; no product code was written and no audited project was modified.

## VERDICT: VALIDATE FURTHER

**Do not build the full platform. Do not abandon the idea either.** The concept as pitched (a remote MCP plus a cloud editor for agent-made videos) is **already offered by several companies and by a free open-source tool**, and I found **no evidence that anyone will pay for it**. A narrower product exists that could be defensible: a **neutral, hosted "finish and repeat" layer** (pinned and validated rendering, brand and recipe system, team review) for **small technical teams that ship recurring branded videos made with coding agents**. That slice is **plausible but unproven**. Spend a small, fixed budget on the validation programme (`CUSTOMER_VALIDATION_PLAN.md`) before committing to the MVP. The decision rules there turn this into GO or NO-GO using pre-set thresholds, including at least three paid pilots while OpenFilm and HyperFrames remain free.

Why not GO: no willingness-to-pay evidence; first-party free tools and funded competitors occupy most of the idea; the MCP is not a moat (Remotion shut down its hosted MCP on 2026-10-26).
Why not NO-GO: the problems are real and recurring in public evidence (render failures and silent wrong output, no hands-on fix surface, revision cascades), a gap candidate exists at the team-governance and reliability layer, and infrastructure cost is low enough that margins are not the obstacle.

## Documents in this research set

| File | Part | Contents |
|---|---|---|
| [OPENFILM_TECHNICAL_AUDIT.md](OPENFILM_TECHNICAL_AUDIT.md) | 3 | Source-level audit of OpenFilm, licence and reuse matrix, UI observations (section 12) |
| [COMPETITOR_ANALYSIS.md](COMPETITOR_ANALYSIS.md) | 2 | 17 requested products plus 21 newly found products (17 table rows; two rows bundle three products each, counted by product), feature matrix, strategic position |
| [CUSTOMER_PROBLEM_RESEARCH.md](CUSTOMER_PROBLEM_RESEARCH.md) | 4, 12 | Ten customer problems with evidence, segmentation, initial target |
| [VIDEO_FORMAT_COMPATIBILITY.md](VIDEO_FORMAT_COMPATIBILITY.md) | 5 | Project formats, capability tiers, adapter strategy |
| [MCP_INTEGRATION_RESEARCH.md](MCP_INTEGRATION_RESEARCH.md) | 6 | MCP spec 2026-07-28, seven agent clients, distribution routes |
| [CREATIVE_SYSTEM_RESEARCH.md](CREATIVE_SYSTEM_RESEARCH.md) | 7, 8 | Styles, templates, recipes, asset and sound system |
| [SECURITY_AND_INFRASTRUCTURE.md](SECURITY_AND_INFRASTRUCTURE.md) | 10 | Threats and controls for a service that executes customer HTML |
| [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) | 9 | Five options compared, reference architecture, phased plan |
| [BUSINESS_MODEL_AND_UNIT_ECONOMICS.md](BUSINESS_MODEL_AND_UNIT_ECONOMICS.md) | 11 | Prices, revenue streams, cost model, scenarios, BYOK, why pay vs free |
| [CUSTOMER_VALIDATION_PLAN.md](CUSTOMER_VALIDATION_PLAN.md) | 13 | 15 interviews, tests, metrics, paid pilots, kill criteria |
| [MVP_PRODUCT_REQUIREMENTS.md](MVP_PRODUCT_REQUIREMENTS.md) | 14 | Smallest MVP, stack, architecture, risks, MVP/V1/V2/long term |
| [SOURCE_REGISTER.md](SOURCE_REGISTER.md) | all | Every source with retrieval date, status legend, list of unretrieved items |
| EXECUTIVE_SUMMARY.md (this file) | 15 | Verdict, 14 answers, names, UI note |

## The 14 final answers (Part 15)

**1. Is this product worth building?**
**Not yet as specified; maybe in a narrower form.** Evidence for worth: recurring public complaints about render failures, fix-by-hand friction and revision cascades (CUSTOMER_PROBLEM_RESEARCH.md section 2); cheap infrastructure (about $0.007 per rendered minute at base assumptions, BUSINESS_MODEL section 4); an uncontested neutral position across Remotion, HyperFrames and OpenFilm formats (**HYPOTHESIS**). Evidence against: zero willingness-to-pay evidence, direct competitors with funding and shipped products, free first-party editors, and a business model that at plausible prosumer prices does not fund a team (about 455 paying accounts needed for a $20,000 per month illustrative burn; see the caveat below, BUSINESS_MODEL section 6). Treat it as worth a validation budget, not a build budget. Caveat on the 455 figure (**ASSUMPTION**): it is $20,000 / ($50 x 0.88), so it rests on an assumed $50 blended revenue per account per month, an assumed $20,000 monthly team cost and an assumed 88 percent gross margin, none from customer data. Using the business model's own sensitivities, a $30 blended account needs about 758 accounts and a $60 blended account needs about 379, so the honest range is **about 380 to 760 paying accounts**. Reconciling with the price anchors in answer 12: the $19 Solo, $39 Pro and $29-per-seat Team prices are plan prices, while the $145 figure is one Team account of about 5 seats (5 x $29). A $50 blend is only reached if roughly 45 percent of accounts are Solo, 35 percent Pro and 20 percent five-seat Team (illustrative mix: 0.45 x $19 + 0.35 x $39 + 0.20 x $145 = $51). If every account were Solo the figure would be about 1,200 accounts, all Pro about 580, all five-seat Team about 160, so the result depends on whether the validation work finds Team buyers.

**2. Is the market already saturated?**
**The generic idea is crowded; the specific gap is not clearly filled (HYPOTHESIS).** VERIFIED: ChatCut, Descript, Tella, invideo, HyperFrames (hosted MCP beta), Kino AI (launched 2026-11-04 with a multiplayer timeline and review) and several open-source editors already ship MCP-capable editing (COMPETITOR_ANALYSIS.md section 0). Weekly npm downloads on 2026-11-02 to 2026-11-08 were 3,425,895 (`remotion`), 1,397,675 (`hyperframes`) and 13,349 (`openfilm`) (CP-12). I did **not** find a source for total market size, so none is given.

**3. What existing products are closest?**
(a) **Kino AI** (YC S23, Remotion-based, multiplayer, review links, templates, local MCP); (b) **HyperFrames Studio / hosted MCP** (HeyGen; Apache-2.0 engine, cloud exports, Pro $25 per month); (c) **ChatCut** (remote OAuth MCP, returns an editable timeline); (d) **OpenFilm** (MIT, local editor with CLI and skills, no MCP); (e) **Descript** (hosted MCP connector, team plans). Remotion is infrastructure and a framework rather than a rival editor, but its Visual Mode and Editor Starter ($600) compete at the edges. Details: COMPETITOR_ANALYSIS.md.

**4. What can we build that they do not sufficiently solve?**
Candidate gaps, none yet validated: (1) a **framework-neutral importer and finisher** so agent output from Remotion, HyperFrames and OpenFilm lands in one governed workspace; (2) a **pinned, sandboxed render with an automated validation report** (fonts, media, loudness, captions, safe areas, brand colours, determinism) that turns "silent wrong output" into a pass/fail gate; (3) a **versioned brand and recipe system** so video 10 is faster than video 1; (4) **revision-cascade linking** of narration, captions and timing (the one problem where I found a precise request that no product read claims to solve); (5) team **review and approval** attached to those checks. "Found nothing" means not found in public docs, not proven absent, and no competitor was operated hands-on.

**5. What is the strongest initial customer segment?**
**Small technical teams (1 to 10 people) that must ship recurring branded videos made with coding agents:** developer-marketing and product teams at software companies, and the small agencies serving them (CUSTOMER_PROBLEM_RESEARCH.md section 4). It combines the highest problem intensity (AI video developers) with budget and a need for consistency (marketing teams and agencies). **HYPOTHESIS**: the buyer was not represented in the sampled evidence. Segments to avoid first: AI-native social creators, YouTubers, motion-graphics specialists and freelancers (cheaper or entrenched tools, high switching costs).

**6. What is the single strongest recurring customer problem?**
**Render failures, environment drift and silent wrong output** (missing text, dropped media, non-reproducible re-renders), reported in the public issue trackers of four projects (HyperFrames, OpenFilm, OpenChatCut, Remotion) on at least two OS families. Read depth differs by item (CUSTOMER_PROBLEM_RESEARCH.md problem 3 and the read-depth table in section 1.0, evidence CU-20 to CU-31): four HyperFrames reports (CU-20 to CU-23) had their bodies read, the HyperFrames fix PR (CU-25) has no recorded read depth, OpenFilm #303 was read only to item 5 (CU-26), OpenChatCut #175 was read in part (CU-28), and six items (CU-24, CU-27, CU-29, CU-30, CU-31 and the other OpenChatCut issue in CU-28) were read by **title only**. The pattern is therefore **VERIFIED only for the four fully read HyperFrames reports; a title-level or partial-read signal for the rest**; I did not verify the frequency of these failures, and most reporters are users of free tools. Runner-ups: no hands-on fine-edit surface (framework owners are closing this), and revision cascades (most precisely specified and least served). Caveat: evidence comes from people using free tools, so the willingness to pay for relief is **HYPOTHESIS**.

**7. What should our unique selling proposition be?**
**"Every video your agents make, finished the same way, every time, and provably right."** In concrete terms: a pinned render with a validation report, a shared brand and recipe system, and team review, across whichever agent framework the customer already uses. Avoid claiming "an MCP editor", "AI video" or "better editing": all are taken or free. The USP only exists if the validation report catches real defects teams do not otherwise catch, which the concierge pilot tests.

**8. What should we NOT build?**
A general AI video generator; a full multi-track timeline editor in the first release; a hosted chat agent that pays token costs (Remotion's stated reason for closing its MCP); real-time CRDT co-editing; a recipe or template marketplace; enterprise SSO and retention features; a Remotion adapter before demand; a mobile or desktop app; a free self-serve tier that lets strangers run arbitrary HTML on our servers; a pixel copy of OpenFilm's UI or brand; anything that stores users' vendor subscription credentials (MVP_PRODUCT_REQUIREMENTS.md section 3).

**9. Which open-source technologies should we reuse?**
- **HyperFrames engine (Apache-2.0)** as the first implementation of the render plane behind our own `RenderEngine` interface; pin versions (0.9.26 on 2026-11-09), confirm package-level licence status with counsel.
- **OpenFilm (MIT)** as a **format and reference**: `film.html` dialect, strict parser, pure edit-op layer, render pipeline concepts. Keep notices; do not use its name or look; do not adopt its single-user server as a foundation.
- **FFmpeg, headless Chromium (chrome-headless-shell), PostgreSQL**, an S3-compatible store (Cloudflare R2 base case), gVisor or Firecracker for isolation (SE-06, SE-07), Lucide icons (ISC), SIL OFL fonts, the official MCP SDK and OAuth 2.1 libraries.
- **Do not make Remotion a core dependency** (per-render commercial licence for products like ours: $0.01 per render, $100 per month minimum, FM-25).
Sources: TECHNICAL_ARCHITECTURE.md section 1, OPENFILM_TECHNICAL_AUDIT.md section 9.

**10. What should our first working prototype demonstrate?**
Not an editor. It should demonstrate, on **20 real agent-made projects from at least two agents and two frameworks**: (a) upload, classification and a pinned sandboxed render; (b) a **validation report that catches real defects** the agent and the human missed; (c) the same brand profile applied to a second video with a measured time saving; (d) a review link with timecoded comments; (e) the agent reading the report and fixing the project, through a skill + CLI and a thin MCP. Success is measured with the numbers in MVP_PRODUCT_REQUIREMENTS.md section 9 and the paid-pilot ladder in the validation plan.

**11. Why would customers return every week?**
Because the underlying job recurs: weekly changelog or release videos, launch cuts, explainer series and client deliverables. Each return is a new submission, a new review and a new validation run on a growing brand and recipe library, and the product gets faster with use (second-video speedup is the metric). **HYPOTHESIS** until the weekly active projects and cadence measures in CUSTOMER_VALIDATION_PLAN.md section 7 show it. If a team's cadence is monthly or lower, a subscription weakens and metering dominates.

**12. Why would customers pay every month?**
Only if the service delivers a **continuing, hard-to-replace outcome**: a render guarantee and defect-catching report every month, brand and recipe state that grows in value, shared history and approvals for more than one person, and always-on agent access that a local folder cannot give (BUSINESS_MODEL section 7). Not sufficient: templates, more AI, or cheap rendering. Direct answer to "why not free OpenFilm?": **a solo user on one laptop should not pay; a team that needs consistent, validated, reviewable output should** (BUSINESS_MODEL section 8). Recommended pricing anchors (competitor-based, not demand-based): $19 Solo, $39 Pro, $29 per seat Team (a typical five-seat Team account is about $145 per month, which is the figure behind the blended revenue assumption in answer 1), with a render-minute pool and metered overage; agents and generation stay BYOK.

**13. What could cause the business to fail?**
1. **No paying demand** because free first-party tools (OpenFilm Studio, HyperFrames Studio) are judged sufficient. 2. **Framework owners close the gap:** HeyGen already has hosted MCP, cloud exports and a review feature in progress; OpenFilm already runs an account and credit service. 3. **MCP is not what users want** (Remotion's retreat; skills plus CLI winning). 4. **Technical:** non-deterministic or slow rendering, upstream engine churn, importer fragility across formats with different time models. 5. **Security:** executing customer HTML is remote code execution by design (SECURITY_AND_INFRASTRUCTURE.md); one breach or abuse wave can end a small company. 6. **Economics:** prosumer prices do not fund a team (about 380 to 760 accounts for a $20,000 per month burn, about 455 at an assumed $50 blended account value); the team tier must carry the revenue. 7. **Legal:** licence ambiguities (HyperFrames per-package licence fields, FFmpeg builds), OpenFilm trademark limits, user-content terms. 8. **Evidence base is thin:** young projects (OpenFilm created 2026-10-04), star counts that are not usage, blocked review sites, no operated competitor.

**14. What should the founder validate before investing heavily?**
In this order (CUSTOMER_VALIDATION_PLAN.md): (1) that **15 interviews** including budget owners show recurring agent-made video, concrete failure incidents and existing spend; (2) that interviewees still want a paid service **after** a hands-on test of the free first-party editors; (3) **hands-on competitor exercises** (Kino, ChatCut, Descript, HyperFrames hosted MCP, OpenFilm, Remotion) to replace UNVERIFIED claims; (4) the **render-reliability spike** on 20 projects (measure seconds per output second, determinism, failure rate); (5) the **MCP versus skill+CLI A/B test**; (6) **at least three paid pilots**, ideally two renewing, at two price points; (7) a legal review of licences and names. Do not treat survey enthusiasm, sign-up counts or GitHub stars as demand.

## Key facts at a glance (all VERIFIED unless stated)

| Fact | Value | Source |
|---|---|---|
| OpenFilm licence and age | MIT; repository created 2026-10-04; 5,549 GitHub stars (single snapshot, GitHub API 2026-11-10 05:31 UTC; 5,511 to 5,512 on 2026-11-09 are superseded); releases 0.3.1 (2026-11-08) and 0.3.2 (2026-11-09) | OF-02, OF-03, OF-32 |
| OpenFilm MCP | None in source; agents use CLI and skills; desktop chat uses ACP, not MCP | OPENFILM_TECHNICAL_AUDIT.md section 6 |
| OpenFilm multi-user | Not designed for it; local single-user server | Audit section 10 Q5 |
| Remotion hosted MCP | Shut down 2026-10-26 | CP-04 |
| Remotion price points | Automators $0.01 per render, $100 per month minimum; Creators $25 per seat; Enterprise from $500; Editor Starter $600 ($250 on the page is Mux credits, corrected from an earlier erroneous note) | CP-03, FM-25 |
| Competitor entry prices | $10 to $25 per month creator seats; $35 to $65 per person business tiers; Shotstack $0.05 to $0.20 per minute | BUSINESS_MODEL section 1 |
| Cloud unit prices | Fargate $0.04048 per vCPU-hour; Lambda $0.0000166667 per GB-second; S3 $0.023 per GB-month, $0.09 per GB egress; R2 $0.015 per GB-month, free egress | BM-01 to BM-04, AR-02 |
| Modelled gross margin (base) | 82 to 95 percent across four profiles; conservative 63 to 94 percent | BUSINESS_MODEL section 4.4 (ASSUMPTION-based) |
| Willingness to pay | **No evidence found** | CUSTOMER_PROBLEM_RESEARCH.md section 0 |
| Market size | **Not given: no source** | Register |

## Appendix A: Product name shortlist

Founder's request (verbatim): "also see us best names so uniqe and related to our conecept and what we are doing no existing ok". Brief: unique, concept-related, nothing existing.

**Method (2026-11-09 and re-run 2026-11-10, sandbox):** for each name I ran an exact-match npm registry lookup (NM-01), a GitHub user/organisation lookup and a repository-name search (NM-02), RDAP domain lookups for .com, .io, .dev, .ai and .app (NM-03), and, in the 2026-11-10 re-run, PyPI and crates.io for **all 11** names (NM-04). The 2026-11-10 re-run added web-wide checks where reachable (NM-08 to NM-14): the official MCP registry search, Apple App Store search, a Bluesky handle lookup, npm full-text search, GitHub issue, commit and repository text search, a Wikipedia full-text search and an X profile probe. Results are in the second table below. **Still not done:** GitHub code search (needs authentication, HTTP 401), a general web search (DuckDuckGo returned no parseable results; Bing unusable, NM-05), Google Play, Instagram and TikTok (login walls), and USPTO, EUIPO and WIPO trademark registers (NM-06). **Therefore product-level uniqueness and trademark uniqueness remain UNVERIFIED for every name, and no legal clearance is claimed.** "Free" below means *no registration record found by that method*, not "available to buy" and not "safe to use". Names that failed an earlier screen (for example `reelwright`, `takeloom`, `cutwright`, `finishcut`, `framewright`, `lastframe`, `postdraft`, `cuebench`, `rerolled`, `mattecraft`: GitHub accounts, npm packages or .com domains already exist) were dropped; `kerfreel` was dropped because the GitHub repository `hbtabi/kerfreel` describes "a local-first clip studio ... with ffmpeg" (same space).

**Compound or coined names tied to what Nebula does** (finishing, standardising, validating, reproducing agent-made video):

| # | Name | Idea behind it | npm | GitHub account | GitHub repos with name | .com | .io | .dev | .ai | .app | PyPI and crates.io |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Cadencecut** | Cut + cadence: the weekly, repeatable rhythm of recurring videos (recipes) | free | free | 0 | free | free | free | free | free | free (both), re-checked 2026-11-10 |
| 2 | **Dailiesmith** | "Dailies" are the daily review of footage in film; smith = craftsperson. Review + finishing | free | free | 0 | free | free | free | free | free | free (both) |
| 3 | **Temperframe** | Tempering hardens metal: frames hardened and validated | free | free | 1 (unrelated .NET RPG framework "TemperFramework") | free | free | free | free | free | free (both) |
| 4 | **Frametemper** | Same idea, reversed order | free | free | 0 | free | free | free | free | free | free (both), re-checked 2026-11-10 |
| 5 | **Burnishcut** | Burnishing = final polish of a surface: finishing step | free | free | 0 | free | free | free | free | free | free (both) |
| 6 | **Reelburnish** | Same, reel-based | free | free | 0 | free | free | free | free | free | free (both), re-checked 2026-11-10 |
| 7 | **Reelweft** | Weft = threads woven across the warp: brand and recipe threads woven through every video | free | free | 0 | free | free | free | free | free | free (both) |
| 8 | **Reelcurate** | Curated, consistent output across a brand | free | free | 0 | free | free | free | free | free | free (both), re-checked 2026-11-10 |
| 9 | **Reelfinish** | Plain-spoken: the finishing step. **Possible prior use found 2026-11-10 (see second table); not recommended** | free | free | 0 | free | free | free | free | free | free (both), re-checked 2026-11-10 |
| 10 | **Anvilcut** | Where the rough forged output is finished | free | free | 0 | free | free | free | free | free | free (both) |
| 11 | **Cuttemper** | Short form of the temper idea; also "temper" as in tone | free | free | 1 (unrelated "MCPFP-CutTemperature") | free | free | free | free | free | free (both), re-checked 2026-11-10 |

**Additional web-wide checks, run 2026-11-10 (NM-08 to NM-14).** Columns: MCP = official MCP registry search (`registry.modelcontextprotocol.io/v0/servers?search=`, servers returned); App Store = Apple iTunes software search, whether any returned app name contains the string; Bluesky = `<name>.bsky.social` handle resolution; npm text = npm full-text search total; GH text = GitHub issue, commit and repository text search hits; Wiki = Wikipedia full-text hits for the quoted name; X = profile page probe (the probe returns 404 for unregistered handles; treat as weak).

| Name | MCP registry | App Store | Bluesky | npm text | GH text (issues / commits / repos) | Wiki | X | Result |
|---|---|---|---|---|---|---|---|---|
| Cadencecut | 0 | none (fuzzy matches only) | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Dailiesmith | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Temperframe | 0 | none | unresolved | 0 | 0 / 0 / 1 (`romancewastaken/TemperFramework`, unrelated) | 0 | 404 | no conflict found |
| Frametemper | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Burnishcut | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Reelburnish | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Reelweft | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Reelcurate | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Reelfinish | 0 | none | unresolved | 0 | 1 (unrelated PR text) / 2 (one commit titled "ReelFinish Update") / 0 | 0 | **200 (an X profile appears to exist)** | **possible conflict; drop or investigate** |
| Anvilcut | 0 | none | unresolved | 0 | 0 / 0 / 0 | 0 | 404 | no conflict found |
| Cuttemper | 0 | none | unresolved | 0 | 0 / 0 / 1 (`Andy-177/MCPFP-CutTemperature`, unrelated) | 0 | 404 | no conflict found |

What this adds: none of the five ranked names (Cadencecut, Dailiesmith, Temperframe, Reelweft, Burnishcut) has a registry, MCP registry, App Store, Bluesky, GitHub text or Wikipedia hit, and `reelfinish` shows two weak signals of prior use. What it does not add: a general web search, trademark registers, GitHub code search, Google Play and most social networks were not reachable, so "no conflict found" means only "nothing found in the sources listed".

**My ranking (RECOMMENDATION):** 1. **Cadencecut** (ties to the repeatability USP and weekly return), 2. **Dailiesmith** (distinctive, ties to review and craft; film-industry term, meaning known to editors), 3. **Temperframe** (ties to the validation USP; slightly harder to say), 4. **Reelweft**, 5. **Burnishcut**. Shorter CLI aliases can be reserved separately.

**Caveats (important):**
- **Not a trademark search.** Descriptive or near-descriptive words (reel, cut, frame) in video software are common in registrations; the compound names above may still conflict with marks I could not search. Hire a trademark attorney before investing in a brand; use the register searches (USPTO, EUIPO, WIPO) in at least the US, EU and UK.
- The RDAP "404 no record" result does not guarantee that a domain can be bought (premium or reserved names). Social handles on Instagram and TikTok, Google Play and a general web search could not be checked from the sandbox; do them by hand before choosing a name.
- Names avoid "openfilm", "hyperframes", "remotion" and the "Nebula" codename as required. OpenFilm's trademark policy forbids a confusable name, domain or package name for a hosted service (OF-05).
- **About the codename "Nebula":** it is heavily used. nebula.tv serves a site titled "Nebula"; nebula.com is a registered domain and nebula.io serves a site; GitHub has 19,768 repositories with "nebula" in the name, the most-starred being `slackhq/nebula` (18,514 stars, overlay networking) and `vesoft-inc/nebula` (12,465 stars, the Nebula Graph database); npm search for "nebula" returns 992 packages (NM-07). The streaming-service identity is general knowledge, not re-verified. **Do not use plain "Nebula" as the commercial name;** keep it as an internal codename only.

## Appendix B: UI note on mirroring OpenFilm's interface

Founder request (verbatim): "i want like openfilms interface you can check i mean". Based on the **actually inspected** OpenFilm Studio UI: the official screenshot `docs/openfilm.webp` (OF-30), design tokens and components in the source (OF-31); a live interactive session was **not** possible (OF-45), so behaviour under use is UNVERIFIED. Full analysis: OPENFILM_TECHNICAL_AUDIT.md section 12; summary also in TECHNICAL_ARCHITECTURE.md section 6. **Not legal advice.**

**What OpenFilm's UI is (VERIFIED):** a desktop-style window with a media pane on the left, a viewer in the centre (black stage, time display, 16:9 chip, fullscreen), an inspector, a chat panel on the right ("Describe your film. Type @ to use a file from this project"), and a timeline at the bottom with tool dropdown, undo, redo, split, snap, zoom and a captions toggle. Panels are dockable and resizable (double-click a seam for 50 percent). It has light and dark themes on cool grey neutrals with a single teal accent, per-kind clip colours, Inter font, a version-history panel, an export dialog and a node canvas. Its brand mark is a playhead over two clips forming an "F".

**Suitable to emulate as inspiration (interaction model and standard NLE conventions):**
- Agent chat beside a real timeline; **@-mentions of project assets** in the chat.
- **Click an element in the picture to select it** and edit it in an inspector.
- Media pool left, viewer centre, inspector, timeline bottom (the common NLE arrangement, functional rather than expressive).
- Dockable, resizable panes with sensible empty states that tell the user what to do next.
- **Versions as a first-class panel** and "what changed while the agent worked" notes.
- Light and dark themes, snap and split tools, a contact-sheet style visual check.
Add what OpenFilm lacks and our product needs: validation report panel, brand/profile panel, review/comment panel, job status panel, multi-user presence.

**Raises copyright or trade-dress concern (avoid):**
- The OpenFilm **name, logo and "F" playhead mark** or lookalikes (explicitly excluded from MIT, OF-05).
- Copying the **exact visual identity as a set**: the token values and teal accent, the icon sequence, illustration and cover art, the empty-state copy and microcopy verbatim, translations that carry its brand voice.
- A **pixel-for-pixel reproduction** (same panes, same proportions, same colours, same strings) so that users might believe the product is OpenFilm's.
- Using OpenFilm's screenshots, marketing video or library preview art in our marketing without permission (image licence status of `docs/openfilm.webp` is UNVERIFIED).
- **If we fork MIT UI code:** the licence permits it with notices, but the visual result inherits the look. Rebrand fully and redesign the distinctive composition.

**Recommendation:** build an **original design system** (own palette, icon set such as Lucide under ISC, typography, copy, motion), keep OpenFilm's *interaction ideas*, and run a design review against OpenFilm screenshots before launch. Treat the UI as a prototype aid, not a foundation: the first MVP in MVP_PRODUCT_REQUIREMENTS.md deliberately has a **review-first UI, not a full editor**, so mirroring OpenFilm's editor is a V1 concern. Take counsel on trade dress where the product is sold.
