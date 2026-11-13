# CUSTOMER VALIDATION PLAN

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (BZ-xx, CM-xx, PL-xx) are in SOURCE_REGISTER.md section 3.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
**This is a plan. No participant has been contacted, no interview has been run and no prototype test has been done.** Every threshold is a HYPOTHESIS chosen before data so the decision is not made after the fact. The plan exists because all earlier files in this study stop at the same point: the demand evidence is hit counts from Hacker News and GitHub (REAL_CUSTOMER_PROBLEMS.md section 0), willingness to pay was never measured, and every statement about Photoshop, Canva, CapCut and Runway customer sentiment is UNVERIFIED (reviews blocked).

## 0. Bottom line

1. **RECOMMENDATION** Run 18 interviews and a 12 session practical test over about 6 weeks, before committing to anything beyond the v0.1 build in MVP_REQUIREMENTS.md.
2. **The three questions the plan must answer** (they map to the verdict in EXECUTIVE_SUMMARY.md):
   - Q-A Do target users **edit AI-generated media at element level often enough** that a dedicated workspace is worth adopting? (P1, P3, P8; frequency, time lost)
   - Q-B Does the **unified still-and-video project with honest levels** (D01 + D02) beat their current workflow in a hands-on test, and does a free tool already do it well enough (Kokon, Scumble, OpenFilm, HyperFrames, CapCut, Photopea)?
   - Q-C Will any segment **pay**, how much, and in what form (perpetual, subscription, credits, seat)? (BUSINESS_MODEL.md)
3. **Decision gates** (section 9) map results to GO, NO-GO or VALIDATE FURTHER with numeric HYPOTHESIS thresholds.
4. **Known weaknesses of the study** (section 10): small n, self-selected recruits, prototype maturity, stated versus real willingness to pay.

## 1. Hypotheses under test

| ID | Hypothesis | Source of the hypothesis | Disconfirmed if |
|---|---|---|---|
| H1 | Creators who use AI-generated images or video need element-level edits (text, object, background, one scene) at least monthly | P1, P3, P4, P8 (REAL_CUSTOMER_PROBLEMS.md) | Fewer than 8 of 18 participants report such an edit in the last 30 days |
| H2 | The current workaround costs at least 15 minutes per asset or a regeneration cost they care about | P3, P8 | Median reported time is under 5 minutes and no participant calls it a pain |
| H3 | People work with stills and video from the same brand or character and re-do consistency by hand | P14, P12 | Fewer than 6 of 18 do both regularly |
| H4 | Agent-written code or structured projects are hard for them to edit afterwards | P11 | Developers report no editing friction; non-developers do not use agents |
| H5 | An honest per-element label (Native / AI Reconstructed / Flattened) plus invented-pixel report changes trust or decisions | UNIFIED_LAYER_ENGINE.md section 1 | Participants ignore it in the tasks and say it would not change what they do |
| H6 | The prototype beats the participant's baseline on time or error count for the standard tasks | SDA in MVP_REQUIREMENTS.md section 3 | Median time reduction under 15 % or success rate lower |
| H7 | At least one segment would pay a recurring or one-time price in the $8 to $25 per month or $79 to $399 one-time ranges (BUSINESS_MODEL.md section 3) | Price benchmarks (BZ-10 to BZ-15) | Van Westendorp "too cheap" and "too expensive" curves show no acceptable range above $0, or a majority say they would use a free tool instead |
| H8 | Creative profiles (brand kit, styles, characters) are reused across projects at least weekly | D09 | Fewer than 4 of 12 professionals reuse brand assets across projects weekly |
| H9 | Commercial-clean model and licence reporting matters to professionals | D08 | Fewer than 3 of 8 professional and agency participants mention licence safety unprompted or rate it important when prompted |

## 2. Target creators: 18 profiles across segments

These are **recruiting targets (profiles), not named individuals.** Quotas are minimums. Every participant must meet the screener in section 4.

| ID | Segment | Profile | Tools probably in use (UNVERIFIED until screened) | Why included | Quota |
|---|---|---|---|---|---|
| C01 | AI video creator | Makes short AI clips (Veo, Kling, Seedance, Runway style) for social | Runway, CapCut, generators (BZ-10, BZ-11) | P7, P8; credits make retries costly | Segment total 3 |
| C02 | AI video creator | Builds multi-scene stories with character consistency | Generators + CapCut or Premiere | P14, P8 | |
| C03 | AI video creator | Uses agents (Claude Code or similar) to produce videos | OpenFilm, HyperFrames, Remotion (BZ-03, BZ-04, BZ-06) | P11 | |
| C04 | Designer | Brand or poster designer who uses AI images in client work | Photoshop (price UNVERIFIED), Figma (BZ-13), Midjourney style tools | P1, P3 | Segment total 3 |
| C05 | Designer | Social/ads designer; makes variants and aspect ratios | Canva (UNVERIFIED), Photopea (BZ-16) | P1, P12 | |
| C06 | Designer | Illustrator or game/anime artist working with character art | Krita, Clip Studio (UNVERIFIED), see-through type tools | P5 | |
| C07 | Short-form video editor | Freelance editor of Reels/Shorts/TikTok | CapCut (BZ-11), Premiere/DaVinci | P9, P8, P13 | Segment total 2 |
| C08 | Short-form video editor | In-house social editor at a brand, template heavy | CapCut Teams (BZ-11) | P12 | |
| C09 | Agency | Creative lead or producer at a small agency (2 to 20 people) delivering campaign assets | Adobe, Figma, Frame-type review tools (UNVERIFIED) | WTP for studio features, D08, D09 | Segment total 2 |
| C10 | Agency | Production manager who buys tools for a team | Mixed | Procurement, licence concerns (BUSINESS_MODEL.md section 4) | |
| C11 | Indie developer | Uses Remotion for product videos | Remotion (BZ-04) | P10, P11; licence cost sensitivity | Segment total 3 |
| C12 | Indie developer | Uses HyperFrames | HyperFrames Studio, Pro (BZ-06) | Direct competitor user; tests D05 baseline | |
| C13 | Indie developer | Uses OpenFilm | OpenFilm (BZ-03) | Direct competitor user; P9, P11 | |
| C14 | Motion designer | After Effects or Cavalry style user making branded motion | After Effects (UNVERIFIED), Cavalry (mentioned on Affinity site, BZ-17) | D09 tokens/motion presets; expert critique of Native claims | Segment total 2 |
| C15 | Motion designer | Template-based motion for social or broadcast | Canva, Figma Motion (listed in Figma pricing, BZ-13) | Overlap with Figma Motion | |
| C16 | Podcaster / educator | Produces audiograms and explainer clips | Descript (BZ-15), Tella (BZ-14) | Different workflow, D09 reuse | 1 |
| C17 | E-commerce / product seller | Product photos and ads, backgrounds and text overlays | Pixelcut (BZ-12), Canva | P6, P4 | 1 |
| C18 | Open-source tool user | Already uses Kokon, Scumble or ComfyUI layered workflows | Kokon, Scumble (BZ-20, BZ-21) | Tests "free already solves it"; gives baseline performance | 1 |

Mix targets (ASSUMPTION): at least 6 professionals who are paid for creative work (C04, C07, C09, C10, C14, C15), at least 6 who use AI generation weekly (C01 to C03, C06, C17, C18), at least 4 with a GPU of 8 GB VRAM or more and at least 6 without (hardware tiers in PERFORMANCE_AND_HARDWARE.md section 1). At least 5 outside English-speaking markets if feasible (OpenFilm ships 5 languages in its library names, BZ-01, a hint but not proof of demand).

## 3. Recruiting channels

Access status below is what could be checked from the research sandbox; everything else is an ASSUMPTION about reach.

| Channel | Segments | Reachable from the sandbox? | Method | Risks |
|---|---|---|---|---|
| Hacker News (Ask HN or comment on relevant Show HN threads) | C03, C11 to C13, C18 | HN via Algolia is reachable for reading (REAL_CUSTOMER_PROBLEMS.md); posting is manual | Post a short research call with the screener link | Skews technical; self-selection; the very users REAL_CUSTOMER_PROBLEMS.md warns about |
| GitHub Discussions on OpenFilm, HyperFrames, Kokon, Scumble, Remotion repos (public) | C03, C11 to C13, C18 | GitHub reachable | Post in Discussions only where allowed; do not scrape or email contributors | Maintainer norms; avoid appearing as spam; users of free tools skew to non-payers |
| Designer and motion communities (Discord servers, forums, LinkedIn groups) | C04 to C06, C14, C15 | Discord and Reddit unreachable from the sandbox (RP-17 to RP-22); LinkedIn untested. UNVERIFIED | Ask moderators first; post the screener | Rules vary; low reply rates |
| Personal and professional network, referrals | C09, C10, C07, C08 | n/a | Warm intros, snowball referral, one intro each | Friends bias; exclude close friends and anyone who owes a favour |
| Agency directories and local creative meetups | C09, C10 | n/a | Email the studio's public contact with the research ask | Gatekeepers |
| Freelance platforms (post a paid 60 minute research gig) | C01, C02, C04, C05, C07, C17 | n/a | Pay at the study rate; screener first | Participants motivated by payment; vet quality |
| Paid research panels | any | n/a; vendor pricing UNVERIFIED (not fetched) | Use only for hard-to-reach segments | Cost; professional respondents |
| Tool user communities (Descript, Tella, Pixelcut, Runway user groups) | C16, C17, C01 | UNVERIFIED | Ask admins | Rules |

Outreach rules (see section 8): consent before collecting any data; no scraping of emails or handles from GitHub or HN; one reminder maximum; offer to share a summary.

## 4. Screener

Online form, 3 minutes. Disqualify duplicates and anyone who works for a direct competitor (OpenFilm, HeyGen/HyperFrames, Remotion AG, Kokon, Scumble, Canva, Adobe, Runway, CapCut/ByteDance, Descript, Tella, Figma, Pixelcut), anyone under 18, and anyone who cannot use their own media for the study.

| # | Question | Qualify | Purpose |
|---|---|---|---|
| S1 | What do you make for pay or publishing? (multi-select: social video, ads/posters, brand design, motion graphics, explainer/educational, game/anime art, product photos, podcasts, product videos in code, other) | Any creative output | Segment |
| S2 | In the last 30 days, how many projects did you finish? (0, 1 to 3, 4 to 10, 11+) | 1+ | Frequency (H1, recurring use in BUSINESS_MODEL.md section 7) |
| S3 | Do you use AI to generate or edit images or video? Which tools? (open text) | Yes, at least monthly | Fit |
| S4 | In the last 30 days did you need to change something inside an AI-generated image or video after it was generated (text, an object, the background, one scene)? (Yes / No / Not sure) | Yes for at least 10 of 18; allow up to 4 "No" to learn why | H1 |
| S5 | How did you do it? (regenerate, Photoshop/Photopea/GIMP/Krita, Canva, CapCut, After Effects, code, agent, did not do it, other) | Any | Baseline |
| S6 | Which of these have you used? (OpenFilm, HyperFrames, Remotion, Kokon, Scumble, Qwen-Image-Layered/ComfyUI, CapCut, Canva, Photoshop, Figma, Descript, Runway, Pixelcut, Photopea) | Any | Familiarity and baseline selection |
| S7 | Computer and GPU? (OS, RAM, GPU model/VRAM) | Any | Hardware tier |
| S8 | Do you work alone, in a team, or for clients? | Any | Segment, licence relevance |
| S9 | Monthly spend on creative software and AI credits (ranges) | Any | Budget context; not used as WTP |
| S10 | Can you share two or three of your own AI-generated images or a short video for the session, and do you have the right to? | Yes | Real stimuli |
| S11 | Availability for 90 minutes within 3 weeks | Yes | Logistics |

Selection: stratified by segment quotas (section 2), then by diversity of tools and hardware. Log all screened-out counts; they indicate how common the problem is among respondents (self-selected, not a prevalence figure).

## 5. Interview guide (60 minutes, semi-structured)

Facilitator rules: ask about **past behaviour**, not opinions about the concept; do not mention the product until section G; do not pitch; do not suggest answers; silent probes; record with permission.

| Section | Minutes | Questions and probes |
|---|---|---|
| A. Warm-up and context | 5 | What do you make, for whom, how often? What did you finish most recently? Walk me through it. |
| B. Workflow (last project) | 10 | Show me or describe the last project end to end. Which tools, in which order? Where did AI come in? Where did you leave the AI tool and why? How long did each stage take (ask for minutes)? What did you hand over to a client or publish? |
| C. Frustrations | 5 | What annoyed you most? What did you redo? What would you pay to avoid doing again? Which step has the most waiting or manual cutting? |
| D. How they modify AI media | 8 | Tell me about the last time an AI image/video was almost right. What was wrong? What did you do (regenerate, edit in X, give up)? How many attempts? How long? What is the minimum you would accept to change without regenerating? Probe each of: text, object position, background, removing something, one scene of a video, character consistency. |
| E. Frequency of object-level editing | 5 | In the last 30 days, how many times did you change one element inside an AI-generated image or video? Per project? Scale each: never, once, 2 to 5, 6+. Show me an example if possible. Which element types? |
| F. Tools, local vs cloud, hardware | 7 | Which tools did you try for this problem? What did you stop using and why? Do you run anything locally (GPU)? Concerns about uploading client or unreleased work? Did you try any free open-source tool (Kokon, Scumble, OpenFilm, HyperFrames)? What stopped you? How do you feel about downloading about 0.5 GB of models, or a 12 GB model (Kokon, BZ-20)? |
| G. Concept reaction (after neutral description) | 5 | Show a 60 second neutral demo or storyboard of the SDA scenario (MVP_REQUIREMENTS.md section 3), no price. What would you use it for first? What would stop you? What would you compare it with? What is missing? Does the Native / AI Reconstructed / Flattened label mean anything to you? Would you trust it? |
| H. Spend and willingness to pay | 10 | (1) Current monthly spend on creative tools and AI credits (itemised). (2) Who pays (you, employer, client)? (3) Subscription fatigue: which subscriptions did you cancel and why? (4) Van Westendorp questions below. (5) Form preference: one-time, subscription, credits, seat. (6) Would you place a non-binding pre-order or join a paid pilot list? |
| I. Wrap | 5 | Anything we did not ask? Who else should we talk to? Consent to follow up. |

### 5.1 Van Westendorp price sensitivity (asked after the concept reaction)

Ask **per product form** the participant chose in interview section H, item 5: monthly subscription for individuals; one-time purchase with a year of updates. Wording (open numeric answers, currency of their choice, converted to USD later):

1. At what price would you consider it so cheap that you would doubt its quality? (too cheap)
2. At what price would you consider it a bargain? (cheap)
3. At what price would it start to feel expensive but you would still consider it? (getting expensive)
4. At what price would it be too expensive to consider? (too expensive)

Analysis: plot the four cumulative curves per segment; report the intersections (point of marginal cheapness, indifference price point, optimal price point, point of marginal expensiveness). With n of 3 or fewer per segment these are **descriptive only**; use pooled professional and pooled creator groups for the curves and say so. Anchor reference points are shown to the facilitator only, not the participant: Pixelcut $8 to $10 (BZ-12), Runway $12 to $15 (BZ-10), Figma $16 (BZ-13), Descript $16 to $24 (BZ-15), HyperFrames $25 (BZ-06), Remotion $25 per seat (BZ-04).

Optional second method (Gabor-Granger style, RECOMMENDATION): after Van Westendorp, offer 3 randomly ordered prices from the participant's own acceptable range and ask purchase likelihood on a 5 point scale. Treat as supporting evidence. Stated intent overstates purchase, so the **pre-order or pilot signup in interview section H, item 6** is the stronger signal (ASSUMPTION based on general survey practice; no source fetched).

### 5.2 Recurring-use probes (feeds BUSINESS_MODEL.md section 7)

Ask for: projects per month, share containing AI media needing element-level edits, reuse of brand assets, seasonal bursts, and whether they would use the tool weekly. Optional 2 week diary for 6 participants (a short daily log of any element-level edit: what, tool, minutes).

## 6. Practical task tests (12 sessions, 90 minutes each)

### 6.1 Purpose
Measure whether the prototype beats the participant's baseline on realistic tasks using **real AI-generated stimuli**, not demo files. Directly tests H5, H6 and the SDA.

### 6.2 Stimuli (specified)

Two sets, because own-media tasks are realistic and standard-set tasks are comparable.

**Standard set** (prepared by the study team, identical for all participants; generator name, version, date and terms of use recorded; terms must allow research use, which is UNVERIFIED per generator):
| ID | Type | Description | What the task will ask |
|---|---|---|---|
| I1 | Poster | Event poster with a headline of 3 to 6 words and a date line | Change the headline text and the date |
| I2 | Product shot | Single product on a coloured background with a printed label | Move the product to the left third, change background colour |
| I3 | Social ad | Person or character, headline, CTA button text | Change CTA text, swap background |
| I4 | Illustration | Character on a scene background | Move the character, remove a side object |
| I5 | Infographic | 3 numbers with labels | Change one number and its label |
| I6 | Photoreal scene | Person plus background clutter | Remove one background object and replace the background |
| V1 | AI video clip, 8 s | Product turning on a surface | Change the on-screen caption and replace the background colour (see 6.4) |
| V2 | AI video clip, 8 s | Character in a scene | Replace one scene or element without regenerating the whole clip |
| V3 | Code-made video (OpenFilm or HyperFrames project written by an agent), 10 s, 3 scenes | Native project | Change the second scene's headline and brand colour |

Each of I1 to I6 is generated with at least two different generators (12 images) so results do not depend on one model's artefacts. Text must contain at least one deliberate typical AI text artefact where available (ASSUMPTION).

**Own-media set**: 2 images and 1 clip supplied by the participant (S10). The task is "make the change you last wanted to make". Own-media tasks are scored on the same rubric by the participant and the facilitator.

### 6.3 Task list

| ID | Task | Applies to | Time cap |
|---|---|---|---|
| T1 | Retype and fix the headline text in a flat AI poster, keep the look | I1, I3, I5 | 10 min |
| T2 | Move one object and fill what is behind it | I2, I4 | 12 min |
| T3 | Replace the background with a new one (given file) | I3, I6 | 10 min |
| T4 | Remove one object cleanly | I6, I4 | 10 min |
| T5 | Apply the brand kit (given logo, 2 colours, 1 font) to the still | I1 or I3 | 10 min |
| T6 | Make the same two changes (brand colour and headline) in a still and a short video from one project | Still + V3 (native) | 12 min |
| V1 | Change an on-screen caption in an AI clip | V1 | 10 min |
| V2 | Replace or fix one scene or element without regenerating the full clip | V2 | 15 min |
| V3 | Edit a code-made video: change one scene headline and brand colour; also measure what HyperFrames `reverse-any-video` produces for V1 or V2 if the facilitator has Pro access (BZ-06, BZ-08; UNVERIFIED quality) | V3, V1/V2 | 10 min (edit), reverse run not timed against the participant |

Each participant does 6 tasks: 3 chosen by segment relevance from T1 to T6, plus V1 or V2 or V3. Every task is done twice, once with baseline and once with prototype, in counterbalanced order (Latin square over baseline-first or prototype-first, and over task order), with a different stimulus of the same type in each condition.

### 6.4 Baselines
- **Participant's own tool(s)** from S5 (primary baseline).
- **Standard baselines** for comparability: Photopea or GIMP for stills (BZ-16, BZ-19); Kokon where the participant has a suitable GPU (BZ-20); CapCut for video captions (BZ-11); OpenFilm for V3 (BZ-03); HyperFrames Studio free for V3 (BZ-06).
- For V1/V2 (flattened AI video), the honest baseline is regeneration or a masked overlay in a normal editor, since no pixel-layer tool exists (COMPETITOR_MAP.md section 5). If the prototype cannot do V1/V2, record that as a result; do not omit.
- **Prototype**: the v0.1 build for T5, T6, V3; the v0.2 build for T1 to T4. If a build is not ready, use a **Wizard-of-Oz** run with a hidden operator and **disclose it** to the participant in the debrief (and in the consent form, section 8). Mark every Wizard-of-Oz result in the data.

### 6.5 Metrics

| Metric | Definition | How captured | Notes |
|---|---|---|---|
| Time to completion | Seconds from "start" to participant says "done" or cap reached | Screen recording timestamps | Cap counts as failure for success but time = cap |
| Success rate | Rubric score per task: 1 = meets all criteria; 0.5 = minor flaw an evaluator would fix in under 1 minute; 0 = fails | Two raters score blind to condition from final exports | Criteria per task fixed beforehand (e.g. T1: text correct, same font look, no ghost of old text, alignment within 3 % of box). Report Cohen's kappa |
| Edit count | Number of discrete user actions (clicks that change the document, prompts sent, regenerations) | Screen recording coding or app log | Lower is better but not at the cost of success |
| Regeneration count | Times the participant asked a generator to re-render | Observation | Cost proxy (credits in BZ-10, BZ-11) |
| Collateral change | Pixels outside the target region that changed above a tolerance (stills) or unintended nodes changed (prototype) | Image diff | Tests D03 |
| Errors and recoveries | Wrong tool, wrong selection, undo events | Observation | |
| Single Ease Question (SEQ) | 1 to 7 per task | Post-task | |
| System Usability Scale (SUS) | 10 items, 0 to 100, after each condition set | Post-condition | Used for prototype and baseline tool set |
| Trust in labels | 1 to 7: "I understood which parts were original and which were reconstructed" and "this would change what I deliver" | Post-test | H5 |
| Intention to use | Would use weekly, monthly, never; and for which task | Post-test | H8 |
| Reported effort | NASA-TLX raw (optional) | Post-test | Optional, adds 3 minutes |

### 6.6 Pass/fail thresholds (all HYPOTHESIS, set before data)

| Metric | Pass for a task | Strong pass | Fail |
|---|---|---|---|
| Median time reduction vs participant baseline | 30 % or more | 50 % or more | under 15 % |
| Success rate | Not lower than baseline | Higher by at least 0.15 | Lower by 0.15 or more |
| Collateral changes | Zero unintended nodes in prototype | n/a | Any |
| SUS (prototype) | 68 or more (common convention, not derived here) | 80 or more | under 51 |
| SEQ median | 5 or more | 6 or more | under 4 |
| Trust in labels | Median 5 or more | 6 or more | under 4 |

A task counts as **won** if time and success both pass. The prototype is judged per segment by the share of tasks won (section 9).

## 7. Analysis plan

1. **Qualitative**: transcribe, code with a codebook derived from P1 to P14 plus open codes; two coders on 6 transcripts, discuss disagreements; affinity map; report top 5 pains with counts of participants (not percentages of any population).
2. **Quantitative, interviews**: counts per question by segment; frequency of element-level editing (E); time per asset (B, D); local vs cloud (F); spend (H).
3. **Task data**: per task medians and interquartile ranges for time, edit count; success rate mean; paired differences per participant; Wilcoxon signed-rank test on paired times when n of pairs is 8 or more, with exact p-values; bootstrap 95 % CI for the median difference. With n of 12 these are exploratory; do not claim statistical significance as proof (ASSUMPTION about suitable methods; no source fetched).
4. **Price**: Van Westendorp curves, pooled by professional versus creator; descriptive; compare the optimal range with benchmarks in BUSINESS_MODEL.md section 1. Report separately the pre-order or pilot signups, which carry more weight than stated prices.
5. **Segmentation of conclusions**: do not pool segments to reach a threshold if one segment drives the result; report segment by segment.
6. **Competitor evidence**: for every participant who has used Kokon, Scumble, OpenFilm or HyperFrames, record why they did or did not stay, to test the "free tools already solve it" risk (COMPETITOR_MAP.md section 5).
7. **Bias log**: record recruitment channel, relationship to the team, hardware, and whether Wizard-of-Oz was used for each datum.
8. **Pre-registration**: freeze hypotheses, thresholds, and rubric in a dated file before the first session (RECOMMENDATION).

## 8. Ethics, consent and data handling

This is not legal advice; local ethics rules and privacy law (for example EU/UK GDPR) may apply and have not been reviewed (UNVERIFIED).

1. **Informed consent** in plain language before the screener data is used: purpose, what is recorded (screen, audio, optional video), how long data is kept, who sees it, the right to stop at any time and to have data deleted, no obligation to buy, and that a non-binding pre-order is optional.
2. **Minimise data**: collect work email only if needed to schedule; use participant IDs (P01 to P18) in files; store consent forms separately from recordings.
3. **Participant media**: their own images and clips stay on the study machine or their own device; not uploaded to third-party AI services without explicit per-session consent; not used to train or fine-tune any model; deleted within 30 days unless the participant opts in to keep them (retention period is an ASSUMPTION).
4. **Client and confidential work**: do not use assets under NDA unless the participant confirms in writing they are allowed to; the standard set exists to avoid this.
5. **Stimuli**: generated images and videos must not depict real identifiable people without consent or imitate real brands in a misleading way; do not use a living artist's name in prompts; check generator terms for research use (UNVERIFIED).
6. **Deception**: if Wizard-of-Oz is used, say so in the consent form ("some prototype behaviour may be operated by a person") and debrief immediately after the session.
7. **Recruitment conduct**: no scraping of personal data from GitHub or HN; contact only people who have responded or who post in channels that allow research posts; honour opt-outs; identify who we are.
8. **Compensation**: pay for the time regardless of outcome. Rate is an ASSUMPTION; set it before recruiting and apply the same rate to all (do not pay by segment unless the market rate for experts demands it).
9. **No minors**; no participants who cannot give consent.
10. **Conflict of interest**: disclose to participants who is running the study and that we are evaluating a product idea; do not ask participants to rate their own employer's product publicly.
11. **Competitor employees** are excluded (section 4) to avoid confidential information exchange.
12. **Storage**: encrypted disk, access limited to the study team, backups encrypted; delete recordings after transcription unless consented.
13. **Reporting**: anonymise; no direct quotes that identify the person or client; share a summary with participants who ask.

## 9. Decision gates mapped to GO / NO-GO / VALIDATE FURTHER

All thresholds are HYPOTHESES fixed before data. "Pro" means paid creative professionals (C04, C07 to C10, C14, C15).

| Gate | When | Test | GO signal | VALIDATE FURTHER signal | NO-GO signal |
|---|---|---|---|---|---|
| G1 Problem | After the first 12 interviews | H1, H2 | At least 10 of 18 report an element-level edit of AI media in the last 30 days AND median reported time at least 15 min per asset or at least 3 regenerations | 6 to 9 of 18, or the pain exists only in one segment | Fewer than 6 of 18, or median time under 5 min with no stated pain |
| G2 Competition | During interviews | H1, risks in COMPETITOR_MAP.md | At least 6 of the 18 have tried a free tool (Kokon, Scumble, OpenFilm, HyperFrames, Photopea) and cite a concrete unmet need | Mixed: users say a free tool is good enough for some tasks | More than half say a free tool already solves their need and name no unmet need |
| G3 Advantage (hands-on) | After 12 task sessions | H5, H6, SDA | Prototype wins (section 6.6) at least 60 % of tasks overall AND wins at least 50 % of tasks in at least 2 segments AND zero collateral changes AND median SUS at or above 68 | Prototype wins 30 to 59 % of tasks, or wins in only one segment | Prototype wins under 30 % of tasks or loses on success rate |
| G4 Willingness to pay | Interviews + sessions | H7, H8, H9 | At least 5 of 12 Pro participants give a price inside an acceptable Van Westendorp range at or above $8 per month (or $79 one-time) AND at least 3 sign a non-binding pilot or pre-order list | 2 to 4 of 12 Pro participants, or only hobbyists would pay | Fewer than 2 of 12 Pro participants, or all prefer free alternatives |
| G5 Recurring use | Interviews + diary | Section 5.2, BUSINESS_MODEL.md section 7 | Median at least 4 projects per month with element-level edits among Pro AND at least 4 of 12 reuse brand assets weekly (H8) | 2 to 3 projects per month | Under 2 per month |

### 9.1 Overall verdict mapping (RECOMMENDATION)

| Verdict | Condition |
|---|---|
| **GO** (build v0.1 then v0.2 as planned) | G1 and G3 are GO, G2 is not NO-GO, and at least one of G4 or G5 is GO. |
| **VALIDATE FURTHER** (specific follow-up experiments, section 9.2) | G1 is GO or VALIDATE FURTHER and G3 is VALIDATE FURTHER, or G1 is GO but G4 and G5 are both VALIDATE FURTHER, or the result differs by segment. |
| **NO-GO** (do not build the product as specified; reconsider scope) | G1 is NO-GO, or G3 is NO-GO with G2 NO-GO, or G4 is NO-GO with G5 NO-GO. |

Current standing before any data (HYPOTHESIS): **VALIDATE FURTHER**. The study to date supports demand for the problem class but not for the specific combination (REAL_CUSTOMER_PROBLEMS.md section 4; PRODUCT_DIFFERENTIATION.md section 3.4).

### 9.2 Follow-up experiments if VALIDATE FURTHER
1. Narrow to the winning segment and repeat G3/G4 with 8 more participants.
2. Test a landing page with price options (D01/D02 wording, no feature claims we cannot demonstrate) and measure signups (conversion rates are ASSUMPTION; none fetched).
3. Run a 2 week diary study with 6 participants using the v0.1 build to measure recurring use.
4. Run a head-to-head quality benchmark against Kokon and Scumble on the same 30 images (GPU needed).
5. Interview 4 agencies specifically on D08 and D09.

### 9.3 Kill criteria for individual differentiators
- D05 (video to pixel layers): drop from the roadmap if fewer than 3 of 18 report a need to separate elements inside a rendered AI video (P7 evidence is one issue, REAL_CUSTOMER_PROBLEMS.md).
- D08 (clean pipeline + report): demote to a feature if H9 is not met.
- D09 (profiles): demote if H8 is not met.
- D10 (cross-format): keep only OpenFilm export if no participant uses more than one framework.

## 10. Study risks and mitigations

| Risk | Effect | Mitigation |
|---|---|---|
| Self-selected, technically skewed sample (HN and GitHub) | Overstates comfort with agents and local tools | Quotas outside developers (C04 to C10, C14 to C17); report segment by segment |
| Small n (18 interviews, 12 sessions) | Cannot estimate prevalence or significance | Treat as qualitative plus directional; no market sizing |
| Prototype immaturity | Understates the idea | Wizard-of-Oz with disclosure; separate "concept" from "implementation" findings |
| Demand characteristics (participants please the facilitator) | Inflated WTP and satisfaction | Neutral wording, pre-order signal, ask for past behaviour first |
| Stated versus actual willingness to pay | Overstated | Use non-binding pre-order list as a stronger signal (still not a purchase) |
| Baseline unfairness (participant's expert tool vs new tool) | Understates the prototype | Report both own-tool and standard-tool baselines |
| Stimulus bias (AI generator artefacts differ) | Results not transferable | At least two generators per stimulus, own-media tasks |
| Hardware variance | Local timing varies | Record tier; run prototype on a lab machine of tier T1 (PERFORMANCE_AND_HARDWARE.md section 1) for timing tasks, plus participant hardware for realism |
| Facilitator bias | Leading | Scripts, second observer, pre-registered rubric |
| Competitor changes during the study (HyperFrames Pro reverse, Kokon updates) | Moves the baseline | Re-check COMPETITOR_MAP.md rows at week 1 and week 6 |
| Reviews and communities unreachable from the sandbox | Cannot triangulate with public sentiment | Treat as UNVERIFIED; use interviews |

## 11. Schedule and roles (ASSUMPTION)

| Week | Activity |
|---|---|
| 0 | Freeze hypotheses, thresholds, rubric, consent; build the standard stimulus set; pilot the guide with 2 colleagues |
| 1 | Recruit; screen; re-check competitor facts |
| 2 to 3 | 18 interviews (60 min) |
| 3 to 5 | 12 practical sessions (90 min); diary study starts for 6 participants |
| 5 | Analysis; Van Westendorp; gate evaluation |
| 6 | Report; verdict per section 9 |

Roles: facilitator, observer/note taker, second rater for the rubric, prototype operator (for Wizard-of-Oz, hidden), data steward.

## 12. Appendices

### A. Success rubric examples (fixed before testing)
- T1 headline retype: 1 = new text correct and legible, font look within the same style family, no remnant of the old text, alignment within 3 % of the original box; 0.5 = one minor flaw (slightly different weight, small remnant visible only at 200 % zoom); 0 = text wrong, old text visible, or look clearly changed.
- T2 move object: 1 = object moved to the target zone, no visible hole or seam at 100 % zoom, shadow plausible; 0.5 = small seam or halo visible at 200 %; 0 = visible hole or duplication at 100 %.
- T6 cross-media: 1 = both outputs show the new colour and headline, nothing else changed (checked by diff), fonts identical in both; 0.5 = one output needs a minor fix; 0 = one output unchanged or other content changed.

### B. Data capture sheet columns
Participant ID, segment, hardware tier, channel, task ID, stimulus ID and generator, condition (baseline tool or prototype or Wizard-of-Oz), order, start/end time, success score rater 1/rater 2, edit count, regeneration count, collateral change flag, SEQ, notes, quote IDs.

### C. Consent form checklist
Purpose; what is recorded; media handling; Wizard-of-Oz; compensation; right to withdraw; no purchase obligation; contact; retention and deletion; whom data is shared with; privacy law notice (to be reviewed by counsel, UNVERIFIED).

### D. Questions the interviews must be able to answer for other deliverables
BUSINESS_MODEL.md section 7 (recurring use), PRODUCT_DIFFERENTIATION.md section 7 (three claims), MVP_REQUIREMENTS.md section 3 (SDA thresholds), CREATIVE_STYLES_AND_TEMPLATES.md section 8 (profile reuse).

## 13. Sources

BZ-01, BZ-03, BZ-04, BZ-06, BZ-08, BZ-10 to BZ-17, BZ-19 to BZ-21 (this feature); CM-xx rows via COMPETITOR_MAP.md; REAL_CUSTOMER_PROBLEMS.md; PERFORMANCE_AND_HARDWARE.md; PRODUCT_DIFFERENTIATION.md; BUSINESS_MODEL.md; MVP_REQUIREMENTS.md. All retrieved 2026-11-10. Statistical and survey method statements (Van Westendorp, Gabor-Granger, SUS 68 convention, Wilcoxon, kappa) are general practice, not fetched in this study (ASSUMPTION).
