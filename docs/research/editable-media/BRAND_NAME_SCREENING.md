# BRAND NAME SCREENING

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (BN-xx) are in SOURCE_REGISTER.md section 3.
Labels: VERIFIED (a lookup returned this today), ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.

**This is a name availability screen, NOT trademark clearance and NOT legal advice. No name in this file is cleared for use.** No official Indian, EU, UK or WIPO register could be searched from the sandbox (section 3). Only one unofficial US endpoint answered, and it only checks word marks. A professional trademark search is required before any name is adopted (section 8).

## 0. Bottom line

1. **VERIFIED** Four of the ten shortlisted names have a serious, directly relevant conflict today: **FrameWeave** (a live US software service mark "FRAME WEAVE", class 42), **SceneSmith** (a live US mark "SCENESMITH" in classes 9, 41 and 42, plus the 650 star AI scene generation project nepfaff/scenesmith), **SceneForge** (an existing npm package, two App Store apps including "SceneForge AI Director", a GitHub organisation, 151 GitHub repository hits) and **MotionCanvas** (the MIT animation library motion-canvas/motion-canvas, 19,752 stars at the 2026-11-10 probe, earlier figure 19,740; all six probed domains taken). Drop these four.
2. **ASSUMPTION** Several more carry a family risk. **Layerloom** and **EditLoom** sit next to the well known screen recording product Loom (recalled from general knowledge, not verified today; the "LOOM" word mark is crowded: 424 exact US entries across many classes, BN-10). **Layerloom**, **LayerPilot** and **LayerStage** begin with "Layer", next to the competitor layer.ai named in COMPETITOR_MAP.md. **FrameMint** and **MotionNest** have taken .com domains and small look-alike GitHub accounts but no live exact US mark.
3. **VERIFIED** The 20 candidate replacement names were screened with the same method. The cleanest by raw availability are **stratreel** (all six probed domains unregistered, no GitHub, npm, PyPI, crates, MCP or App Store hit, no live or close US mark), **plystage**, **layerknot**, **skeinframe** and **layerwick** (all six domains unregistered). Cleanest is not best: see section 6.
4. **RECOMMENDATION** Top three, in order: **StratReel**, **LayerStage**, **Layerwick**. Backups: **FrameWick**, then **Pentimo**. Pentimo has the best story but the highest look-alike risk. Reasons in section 7. All three must go through a professional search (India classes 9, 41, 42; US; EU; UK) before adoption.
5. **RECOMMENDATION** Do not buy domains, pay filing fees, or print anything until that search is done. Keep the working title neutral ("the workspace") in all documents until then.

## 1. Method (reused from the earlier study, extended)

Every name was run through the same script (kept at .agents/scratch-f006/screen.py, outputs in cache/*.json). Each lookup is a public API call from the sandbox.

| Check | Endpoint (BN row) | What a positive means | Limits |
|---|---|---|---|
| npm exact | registry.npmjs.org/NAME (BN-01) | Package of that exact name exists (HTTP 200) | Scoped packages and look-alikes found only by search count |
| npm search and scope | registry.npmjs.org/-/v1/search (BN-01) | Related packages | Search relevance is fuzzy |
| GitHub users and repos | api.github.com/users, /search/users, /search/repositories (BN-02) | Account or repository with that name | Code search needs a token, so not done |
| Domains | RDAP: Verisign (.com), Google Registry (.dev, .app), Identity Digital (.io, .ai), NIXI (.in) (BN-03) | HTTP 200 = a registration record exists; 404 = no record | 404 is NOT proof you can buy it (reserved, premium, or recently expired names exist) |
| PyPI, crates.io | pypi.org/pypi/NAME/json, crates.io/api/v1/crates/NAME (BN-04) | Package exists | Exact names only |
| MCP registry | registry.modelcontextprotocol.io/v0/servers?search= (BN-05) | A server whose name matches | Search only, registry coverage unknown |
| App Store | itunes.apple.com/search (BN-06) | Apps with the term in the title | Apple only; Google Play not probed |
| Bluesky | public.api.bsky.app resolveHandle for NAME.bsky.social (BN-07) | Handle taken | Low value as a signal |
| Wikipedia, Wikidata | MediaWiki API, wbsearchentities (BN-08) | Notable entity or surname | Not a trademark source |
| Hugging Face, Docker Hub | huggingface.co/api, hub.docker.com/v2/search (BN-09) | Models, Spaces, images with the term | Search only |
| US marks | tmsearch.uspto.gov JSON endpoint used by the public USPTO search page (BN-10) | Word mark records (live or dead), owner, class | Unofficial endpoint, word marks only, no phonetic or design analysis, may lag pending filings |
| Web search | Brave html, DuckDuckGo html (BN-11) | n/a | Blocked: 429 and anomaly challenge |
| X (Twitter) | x.com/NAME (BN-12) | n/a | Returns HTTP 200 for any handle (JavaScript shell), so unusable |

Labelling rule used below: **T** = domain has an RDAP record (taken), **F** = no record (appears unregistered, purchasability UNVERIFIED).

## 2. Shortlist of 10 (results)

| # | Name | npm (exact) | GitHub exact account / related | .com | .io | .dev | .ai | .app | .in | US word mark (BN-10) | Other hits |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Layerloom | free | Org "layerloom" exists (created 2023-11-16, bio "Print with ease, create freely with speed", 0 repos); user LayerLoomStudio (2025-06-22); 6 repo hits, top 3 stars | T | F | F | F | T | T | No exact; fuzzy AYERLOOM (class 20, live, unrelated) | App Store: none by name. "Loom" family risk |
| 2 | FrameWeave | free | User "frameweave" exists; FrameWeaver, FrameWeaverAI; 37 repo hits, phucnguyentvp1/frameweaver 113 stars | T | T | F | T | T | F | **FRAME WEAVE live, class 42, Frame Weave, LLC (Colorado)** (spaced form, phrase search) | App Store app named "Frameweave" |
| 3 | SceneSmith | free | Users scenesmith, SceneSmith-anon, Scenesmithvideo; 19 repo hits, **nepfaff/scenesmith 650 stars, MIT, ICML 2026 Spotlight** | T | T | T | T | T | F | **SCENESMITH live, classes 9, 41, 42, individual owner (Christopher Folkerts)** | Hugging Face models and a Space; Docker 2 |
| 4 | LayerPilot | free | No exact account; LayerPilotRegard (2026-06-19, 0 repos); 2 repo hits, 3 stars max | T | F | F | F | F | F | No exact, no fuzzy | App Store: none by name |
| 5 | MotionNest | free | Users motionnest (2026-02-24, 0 repos) and MotionNestStudio (2026-10-26, 0 repos); 3 repo hits, 0 stars | T | F | F | F | F | F | No exact; fuzzy MOTIONNET (class 9, live) | App Store none by name |
| 6 | FrameMint | free | No exact; framemintofficial-dev (2026-05-28, 1 repo); naru-jpn/FrameMint 2 stars | T | T | F | T | F | T | No exact; fuzzy FRAMEMIND (class 20) | App Store none by name |
| 7 | SceneForge | **taken (200)** | Org "sceneforge" (Scene Forge, 5 repos, "Workspace for the Scene Forge Application Development"); 151 repo hits | T | F | T | T | T | F | No exact in the single-token query | **App Store: "SceneForge" and "SceneForge AI Director"**; Docker 2; Hugging Face Space SceneForgeAI/sceneforge-ai |
| 8 | EditLoom | free | No account; roshanrao21/editloom (0 stars) | T | F | F | F | F | F | No exact, no fuzzy | "Loom" family risk |
| 9 | LayerStage | free | No account, 0 repo hits | T | F | F | F | F | F | No exact, no fuzzy | App Store none by name |
| 10 | MotionCanvas | free (5 search hits) | User motionCanvas exists; 60 repo hits; **motion-canvas/motion-canvas 19,752 stars, MIT, "Visualize Your Ideas With Code"** (BN-13) | T | T | T | T | T | T | No exact (the project is not a US mark as far as this endpoint shows) | Hugging Face Space gradio_motioncanvas_mcp_server; Docker 1 |

PyPI and crates.io: 404 for all ten (no package). MCP registry: 0 matches for all ten. Bluesky handle NAME.bsky.social: not resolvable for any of the ten.

Spaced forms ("Frame Weave", "Scene Smith", "Layer Loom" and so on) were also queried on the US endpoint as phrases (BN-10): only FRAME WEAVE returned an exact live record. SCENESMITH is found by the single-token query.

### 2.1 Per-name assessment

| Name | Pronunciation and spelling (ASSUMPTION) | Memorability | International use (ASSUMPTION) | Assessment (RECOMMENDATION) |
|---|---|---|---|---|
| Layerloom | LAY-er-loom; easy; "loomer" slip possible | High, but "loom" is the loom of weaving | Fine in English; "loom" clashes with the Loom product family | **CAUTION**: .com and .app and .in taken, GitHub organisation with the exact name exists (different field, 3D printing) |
| FrameWeave | Easy | High | Fine | **BLOCKED**: live US mark in software services (class 42) with an almost identical name, plus App Store app |
| SceneSmith | Easy | High | Fine | **BLOCKED**: live US mark in classes 9, 41, 42, and a 650 star AI scene project of the same name |
| LayerPilot | Easy | Medium; "pilot" is generic | Fine | **CAUTION**: .com taken; many "Pilot" products (Copilot, Autopilot) cause confusion; layer.ai adjacency |
| MotionNest | Easy | Medium | Fine | **CAUTION**: .com taken; two look-alike GitHub accounts created in 2026, one 15 days before the probe |
| FrameMint | Easy | Medium; "mint" suggests currency or freshness | Fine | **CAUTION**: four of six domains taken; "FrameMind" fuzzy mark (class 20) |
| SceneForge | Easy | High | Fine | **BLOCKED**: npm package, two App Store apps, organisation, 151 repository hits |
| EditLoom | Easy | Medium | Fine | **CAUTION**: Loom family; edit-focused, so narrower than the product (stills + video + agent) |
| LayerStage | Easy | Medium; descriptive | Fine | **CLEARER** on lookups; descriptive for "layers", so a weaker mark (ASSUMPTION; counsel to judge) |
| MotionCanvas | Easy | High | Fine | **BLOCKED**: a 19,752 star open source project of the same name, in the same field (programmatic video) |

## 3. Trademark register attempts (retried 2026-11-10)

| Register | URL tried | Result | Status |
|---|---|---|---|
| USPTO unofficial JSON search (backend of the public search page) | tmsearch.uspto.gov/prod-stage-v1-0-0/tmsearch (BN-10) | Answered with JSON for all 30 names (a few rate limited then retried) | **Partial**: word marks only, US only; VERIFIED as a lookup, not a clearance |
| USPTO TSDR / TESS HTML | tsdr.uspto.gov, tmsearch (BN-14) | Returned the application shell, no search result retrievable | UNVERIFIED |
| WIPO Global Brand Database | branddb.wipo.int/en/quicksearch (BN-15) | HTTP 200 JavaScript app or proof of work (altcha) challenge page, no results | **UNVERIFIED** |
| EUIPO TMview | www.tmdn.org/tmview (BN-16) | Connection failed (000) twice | **UNVERIFIED** |
| EUIPO eSearch plus | euipo.europa.eu/eSearch (BN-16) | Connection failed (000) | **UNVERIFIED** |
| UK IPO | trade mark search service (BN-17) | Captcha page ("Service Captcha") | **UNVERIFIED** |
| IP India Public Search | tmrsearch.ipindia.gov.in/eregister (BN-18) | HTTP 200, short stub page with no searchable result (needs a session and captcha) | **UNVERIFIED** |
| Web search for use in commerce | Brave html, DuckDuckGo html (BN-11) | 429 and anomaly challenge | UNVERIFIED |

**Consequences (RECOMMENDATION):**
- India, EU, UK and WIPO status of every name is **UNVERIFIED**. Do not infer "free" from the US result.
- A US word mark search misses phonetic and meaning-based conflicts, pending applications not yet indexed, common law use, design marks, and marks in other classes that a court would still treat as related.
- Relevant Nice classes to search (ASSUMPTION, counsel to confirm): **9** (downloadable software), **42** (software as a service, design and development of software), **41** (entertainment, education, video production services), possibly **35** (marketing) and **38** (if any hosted relay is offered).

## 4. The 20 additional original names

Triggered because 4 of 10 are blocked and 5 more carry a family risk. The candidate list was pre-generated (screen.py). Naming logic: ply, strata, skein, wick, pentimento (the visible layer under a paint layer), reel, frame, stage. All lookups are from section 1.

| # | Name | npm | GitHub exact | .com | .io | .dev | .ai | .app | .in | US word mark | Other signals | Result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | plyhaus | free | none | T | F | F | F | F | F | no exact; fuzzy PLAYHAUS live (classes 9, 36, 41; 43, 28, 41), PLAHAUS (36) | Sounds like "play house" | CAUTION (sound-alike) |
| 2 | stratwell | free | user Stratwell exists (2020) | T | F | F | T | F | F | **STRATWELL live, class 36, Stratwell, LLC** | | BLOCKED |
| 3 | tiermint | free | none | T | F | F | F | F | F | no exact; fuzzy THERMINT live (9, 42) | | CAUTION |
| 4 | veilwork | free | user VeilWork exists | T | T | F | F | F | F | none | Several VeilWork GitHub accounts and repos | CAUTION |
| 5 | foliolab | free | user foliolab exists (2017) | T | T | F | T | T | F | none | App Store "FolioLab: AI Stock Research" | BLOCKED |
| 6 | cellstage | free | none | T | F | F | F | F | F | none | 6 repo hits, max 4 stars | CAUTION: "cell" reads as biology |
| 7 | plyroom | free | none | T | F | F | F | F | F | no exact; fuzzy FLYROOM live (35, 41, 42), PROJECT PLAYROOM (42) | | CAUTION |
| 8 | layerwick | free | no exact; LayerWickStudio (created 2026-10-25, 0 repos) | F | F | F | F | F | F | none | | **CLEARER** (one new look-alike account) |
| 9 | framewick | free | none | T | F | F | F | F | F | none | | **CLEARER** |
| 10 | sceneply | free | none | T | F | F | F | T | F | none; fuzzy SCENELY live (9, 14) | | CAUTION |
| 11 | stackreel | free | none | T | T | F | F | F | F | none; fuzzy SNACKREEL live (41, 42) | Close to a live mark in the video class | CAUTION |
| 12 | plystage | free | none | F | F | F | F | F | F | none | App Store results are Indian plywood businesses | CLEARER by lookups, **India meaning risk** |
| 13 | lumaply | free | none | T | F | F | F | F | F | none; fuzzy LUMAPAY live (42) | | CAUTION |
| 14 | reelply | free | none | T | F | F | F | F | F | none; fuzzy REELPLAY live (9, 41) | Close to a live mark in classes 9 and 41 | CAUTION |
| 15 | skeinframe | free | none | F | F | F | F | F | F | none | Rare word "skein" | CLEARER |
| 16 | layerknot | free | none | F | F | F | F | F | F | none | "Knot" connotes tangle | CLEARER by lookups, weak meaning |
| 17 | pentimo | free | no exact; pentimonika411-web | T | F | T | T | F | F | none exact; fuzzy ENTIMO live (9, 42), SENTIMO live (9) | Wikipedia: no entity | CAUTION (look-alikes) |
| 18 | tessely | free | org Tessely (2025-12-16, 1 repo), tessely-ai | T | F | F | T | F | F | none exact; fuzzy TESSELL live (42, database company) | Wikidata: a surname | CAUTION |
| 19 | stratreel | free | none | F | F | F | F | F | F | none; fuzzy hits only dead marks (STRATREAL, STRAPREEL) | App Store unrelated | **CLEARER** (cleanest) |
| 20 | unplyd | free | none | T | F | F | F | F | F | none; fuzzy UNPLOD live (42, games) | | CAUTION (spelling) |

PyPI, crates.io, MCP registry, Bluesky, Docker and Hugging Face: no hit for any of the 20, except the Hugging Face and Docker counts noted above.

## 5. Scoring

Five criteria, 1 to 5 each, my judgement (ASSUMPTION), weights 25 / 20 / 20 / 20 / 15 = 100. Conflict risk is scored from the lookups in sections 2 and 4 (5 = nothing found). Fit is how well the name covers **stills and video, editable layers, agents**. Only names with no BLOCKED flag are scored.

| Name | Conflict risk (25) | Domain / handle availability (20) | Pronunciation, spelling (20) | Memorability and story (20) | Fit, international (15) | Weighted total (of 100) |
|---|---|---|---|---|---|---|
| StratReel | 5 | 5 | 4 | 4 | 3 | 86 |
| LayerStage | 4 | 3 | 5 | 3 | 4 | 76 |
| Layerknot | 5 | 5 | 4 | 2 | 2 | 75 |
| Layerloom | 2 | 3 | 5 | 4 | 4 | 70 |
| Skeinframe | 5 | 5 | 2 | 3 | 3 | 74 |
| Layerwick | 4 | 4 | 4 | 3 | 3 | 73 |
| FrameWick | 4 | 3 | 4 | 3 | 4 | 72 |
| MotionNest | 3 | 3 | 5 | 3 | 3 | 68 |
| Plystage | 4 | 5 | 4 | 2 | 1 | 67 |
| Pentimo | 2 | 3 | 3 | 5 | 4 | 66 |
| EditLoom | 2 | 3 | 5 | 3 | 3 | 63 |

Weighted total = sum(score x weight) / 5. The raw ordering is **StratReel first** (86), then LayerStage (76), Layerknot (75), Skeinframe (74) and Layerwick (73). Layerknot and Skeinframe are vetoed by judgement: Layerknot means "tangle", Skeinframe is hard to spell and pronounce (skein). That leaves Layerwick as third. FrameWick (72) is within noise of Layerwick and is the first backup: it is a coined word with no lookup hits at all, but the .com is taken and its story is weak. Differences of a few points are not meaningful because every score is a subjective judgement.

## 6. Why the cleanest availability is not the whole answer

- **Descriptive names are weak marks (ASSUMPTION).** "LayerStage" and "EditLoom" describe the product. Counsel may judge them hard to protect. A coined word (StratReel, FrameWick, Pentimo) is usually stronger.
- **"Reel" skews to short video.** The product is stills plus video (EXECUTIVE_SUMMARY.md). Reel is also associated with Instagram Reels (ASSUMPTION, general knowledge). Mitigation: "Strat" carries the layer meaning; the tagline can say images and video.
- **"Ply" means plywood in India and the UK (ASSUMPTION).** Plystage, Plyhaus and Plyroom would be read as furniture or building names by many Indian users. Avoid for an India-first launch.
- **Newly created look-alike accounts.** LayerWickStudio (2026-10-25), MotionNestStudio (2026-10-26) and LayerPilotRegard (2026-06-19) were created in 2026 with no content. They may be squatters, early startups or unrelated (UNVERIFIED).
- **RDAP 404 is not "available to buy"** (section 1).

## 7. Recommendation: top three

**1. StratReel (RECOMMENDATION)**
- Why: highest weighted score (86). Zero hits on npm, PyPI, crates, MCP registry, App Store, GitHub users and repositories; all six probed domains (.com .io .dev .ai .app .in) have no RDAP record; the US word mark endpoint shows no exact mark and the near hits (STRATREAL, STRAPREEL) are dead filings in unrelated classes.
- Meaning: strata (layers) plus reel (video, and a reel of stills). Pronounced STRAT-reel; spelled as heard. Works in English; no negative meaning known in Hindi, Spanish, German or Japanese (ASSUMPTION, no native speaker check).
- Risks: "reel" video bias; "Strat" short for Stratocaster/strategy (low); the all-free status may be an artefact of RDAP (verify purchasability); a phonetic search by counsel is still needed (the one-edit fuzzy check only finds dead filings).

**2. LayerStage (RECOMMENDATION)**
- Why: best fit to the product promise (layers on a stage: an editable composition of stills and video), easy to say and spell, no hit on npm, GitHub, App Store or US word marks; only the .com is taken.
- Risks: descriptive and therefore a weaker mark; the "Layer" prefix sits next to layer.ai (a competitor, COMPETITOR_MAP.md) and several App Store "Layer" apps; .com owner unknown.

**3. Layerwick (RECOMMENDATION)**
- Why: coined word with a clear "layer" signal; all six probed domains show no RDAP record (including .com); no hit on npm, PyPI, crates, MCP, App Store or the US word mark endpoint.
- Risks: a GitHub user LayerWickStudio was created on 2026-10-25 with no content (a possible early user of the same name, UNVERIFIED); "wick" has a candle meaning and a weak story that branding must build.

**Backup: FrameWick.** Coined, no hits anywhere, only the .com taken. "Frame" is a very common component in marks (Frame.io, Framebridge and others appear in App Store results), so a "Frame" prefix may attract objections (UNVERIFIED).

**Not recommended despite clean lookups:** Skeinframe (hard to pronounce and spell), Layerknot (connotes tangle), Plystage (plywood in India). **Pentimo** is the most evocative name (a pentimento is an earlier layer showing through the paint, a good metaphor for "hidden layers under the image") but has live look-alikes ENTIMO (classes 9 and 42) and SENTIMO (class 9) and taken .com, .dev and .ai domains, so it is a second-round candidate only if counsel finds the look-alikes acceptable.

**Order and confidence:** the ranking is a judgement on availability evidence from public lookups on one day. It may change after the professional search.

## 8. What to do before adopting any name (RECOMMENDATION)

1. Instruct a trademark attorney in **India** (Classes 9, 41, 42, with an Indian-language and phonetic search) and for the **US, EU, UK** (and WIPO Madrid designations if you plan to file abroad). Request a full availability and risk opinion for the top three plus FrameWick and Pentimo as backups.
2. Check **common law use** (web, app stores, Google Play, Product Hunt, LinkedIn, Instagram, X, YouTube, TikTok): all UNVERIFIED here, because X returns 200 for any handle and the others were not probed.
3. Check **domain purchasability** with a registrar (RDAP 404 is not purchase proof) and secure the .com or a close alternative plus .app or .io.
4. Reserve the GitHub organisation and npm scope only after the legal step; reserving costs nothing but signals the name.
5. Do not use "OpenFilm", "Kokon", "Scumble" or "HyperFrames" in the name or the subtitle. OpenFilm's name and logo are excluded from its MIT licence (OPEN_SOURCE_AND_LICENSING.md section 2.1, PS-04).
6. If the first three fail, FrameWick, Pentimo and Skeinframe are the next queue; regenerate a new list if all fail.

## 9. Sources and status

All lookups were made on 2026-11-10 from the sandbox. Raw data: .agents/scratch-f006/cache/*.json (per name), uspto.json and uspto2.json (US endpoint), tm/ (register probes). Source rows BN-01 to BN-20 are in SOURCE_REGISTER.md section 3.

**Not done / UNVERIFIED:** trademark status in India, EU, UK and WIPO; Google Play; social handles other than GitHub and Bluesky; phonetic similarity beyond one-edit fuzzy matching; domain purchasability; native speaker checks of meaning; the identity of the owners of the taken .com domains.
