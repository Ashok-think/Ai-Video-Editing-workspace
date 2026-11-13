# Business Model, Pricing and Unit Economics (Part 11)

Project Nebula. Sources retrieved 2026-11-09 (sandbox clock; report target 2026-11-10). Source ids (CP-, OF-, FM-, AR-, CU-, BM-) are defined in `SOURCE_REGISTER.md`.

Labels: **VERIFIED** (read in a primary source on the stated date), **ASSUMPTION** (a number or behaviour I chose; every one is listed in section 5), **HYPOTHESIS** (needs customer evidence), **RECOMMENDATION** (our advice), **UNVERIFIED** (not retrieved or not checkable).

## 0. Bottom line

1. **VERIFIED, then arithmetic:** with sourced cloud prices, the *infrastructure* cost of rendering and storing agent-made videos is small relative to plausible subscription prices. At the base scenario, compute is about **$0.007 per rendered output minute** and storage about **$0.015 per GB-month** (section 4). Even in the conservative scenario (slow renders, retries, S3 storage and paid egress) the gross margin on a $39 plan is about 63 to 86 percent for the four profiles. **Infrastructure cost is not the risk.**
2. **The risk is demand and differentiation.** I found **no evidence of willingness to pay** (CUSTOMER_PROBLEM_RESEARCH.md section 0). Every price in this document is anchored on competitor price lists, not on customer statements. The revenue scenarios in section 6 are planning arithmetic, not forecasts.
3. **Why pay us instead of free OpenFilm** (the founder's key question, section 8, short form): nobody should pay for "an editor for agent videos"; OpenFilm gives that away under MIT and improves daily. A paying customer needs something a local folder cannot give: **a hosted, pinned, validated render with a pass/fail report; a shared brand and recipe system with approvals for more than one person; and remote access for agents and teammates without installing Node, ffmpeg and Chromium.** If the target customer is a solo hobbyist, the correct answer is "they should not pay us".
4. **Recommended model (RECOMMENDATION):** a seat subscription for the workspace (storage, history, brand system, review) with an included monthly pool of render minutes, plus **metered credits** only for things whose cost scales per use and is paid to third parties (generative media, large-scale renders beyond the pool, 4K). Agents (LLM tokens) stay **BYOK / the customer's own subscription**, which keeps us out of the token-cost trap that made Remotion close its hosted MCP (CP-04).
5. **Do not start with a marketplace, a creator-subscription race against CapCut or Descript, or enterprise.** Reasons are in section 2.

## 1. Competitor prices (VERIFIED snapshots, retrieved 2026-11-09)

Prices are as displayed (often an annual-billing toggle and promotional banners). They show what the market charges, **not what customers pay for a product like ours**. Detailed context per product is in `COMPETITOR_ANALYSIS.md` section 3.

| Product | Entry paid | Higher tiers | What the price buys | Source |
|---|---|---|---|---|
| OpenFilm | **$0** (MIT app) | Optional account credits, "500 credits per US dollar" (terms, last updated 2026-11-03); credit price list is behind login | Local editor, CLI, skills; BYOK for services | OF-39, OF-41 (pricing page 404, **UNVERIFIED**) |
| HyperFrames Studio (HeyGen) | Free (3 AI clips, 5 cloud exports per month) | Pro **$25/month**, 25,000 credits | Hosted MCP beta, cloud exports, credits; Studio free with your own agent | CP-08, CP-09 |
| Remotion | Free for individuals and companies up to 3 people | Creators **$25/seat/month**; Automators **$0.01 per render, $100/month minimum** (named uses: video editors, prompt-to-video apps, embedding the Player); Enterprise from **$500/month**; Editor Starter **$600** one-time. The Company License is "pay according to usage"; the **$250 figure on the page is Mux credits**, not a licence price | Framework licence, not hosting | CP-03 (corrected), FM-25, FM-12 |
| ChatCut | Free (60 minutes of web export) | **$21 annual / $25 monthly** (100 credits); $38 / $50 (200 credits); $141 / $200 (800 credits) | Agent editor with MCP; credits fund generation | CP-14 |
| Descript | Hobbyist $16 annual / $24 monthly | Creator $24 / $35; Business $50 / $65 per person per month (annual/monthly assignment inferred) | Transcript-based editor, media hours, AI credits | CP-21 |
| Tella | Pro **$13**/user/month | Premium $19 | Screen recording editor, agent credits | CP-19 |
| invideo | Starter **$10**/seat/month annual (struck $20) | Higher tiers not captured | Prompt-to-video with credits | CP-23 (PARTIAL) |
| Kino AI | Free (100 metered MCP calls per week) | Editor, Editor Plus with per-seat Seedance credit; **dollar prices UNVERIFIED** (page showed "Loading") | Multiplayer timeline, review links, templates | CP-35, CP-37 |
| CapCut | Free | Pro **$19.99**; Ultra $79 | Consumer editor, 1 TB storage on Pro | CP-25 |
| Runway | Free | $12 / $28 annual ($15 / $35 monthly) | Generation credits (2,250 credits about 187 s of Gen-4.5) | CP-28 (PARTIAL) |
| Shotstack | Pay as you go **$0.20 per minute** ($10 for 50 minutes) | $39 (250 min), $99 (750), $199 (2,000), $499 (10,000) per month, falling to $0.05 per minute; storage 5 to 75 GB | Hosted JSON-to-video rendering | CP-33 |
| Creatomate / JSON2Video | $45 / $49.95 per month | $108, $274 / $99.95 | Hosted template rendering; plan limits **not extracted** | AR-06 (PARTIAL) |
| DaVinci Resolve | Free | Studio $236 one-time (page text) | Full desktop NLE | COMPETITOR_ANALYSIS.md 3.16 |
| Adobe Premiere Pro, VEED | **UNRETRIEVED** (HTTP 403; JavaScript-rendered) | | | CP-31 and register |

**Reading of the table (HYPOTHESIS):** the market clusters at **$10 to $25 per month for a creator seat** (Tella, invideo, ChatCut, HyperFrames Pro, CapCut Pro, Descript Hobbyist) and **$35 to $65 per person for professional or business tiers** (Descript, ChatCut upper tiers). Hosted rendering as a pure utility is **$0.05 to $0.20 per minute** (Shotstack) or about $0.01 per render plus compute (Remotion Automators). A new product priced above the cluster needs a clear reason (section 8); priced below it, it signals a hobby tool.

## 2. Revenue streams evaluated (the nine requested)

Fit ratings are my judgement (**RECOMMENDATION**) using the evidence in the other reports. Cost model figures are from section 4.

| # | Stream | Who pays | Price anchor (sourced) | Cost to serve | Evidence of demand | Verdict |
|---|---|---|---|---|---|---|
| 1 | **Individual creator subscription** | AI-native social creators, YouTubers | $10 to $25 (CP-19, CP-23, CP-14, CP-25) | Low | None retrievable (Reddit and YouTube blocked); they already have CapCut, Descript | **Avoid as the lead.** Crowded and price-compressed, with the weakest fit to code-project import (CUSTOMER_PROBLEM_RESEARCH.md section 4) |
| 2 | **Professional creator subscription** | Motion designers, technical creators | $24 to $50 (Descript Creator, ChatCut) | Medium (4K) | Thin | **Offer as a tier, not the strategy.** Motion designers have high switching costs (After Effects, Resolve) |
| 3 | **Agency / small team workspace** | Agencies, dev-marketing teams | $50 to $65 per person (Descript Business); Kino per-seat | Medium | Needs interviews; no agency data was retrievable | **Primary candidate.** Seats, brand system, review. Best fit to problems 2, 3 and 5 |
| 4 | **Cloud rendering** | Developers, teams | $0.05 to $0.20 per minute (Shotstack); $0.01 per render (Remotion, plus compute) | About $0.007 to $0.05 per minute (section 4) | Render failures are the best-evidenced problem (CU-20 to 31) but evidence is from people using free local tools | **Include a pool, meter the overage.** Pure rendering resale competes with Shotstack and HeyGen; do not make it the whole product |
| 5 | **Cloud storage** | Everyone | R2 $0.015 per GB-month (AR-02); S3 $0.023 (BM-03); CapCut Pro bundles 1 TB (CP-25) | Very low | None (it is a utility) | **Bundle, never sell separately.** Storage is a retention lock-in, not a revenue line |
| 6 | **Team collaboration** | Teams | Seats (above) | Low to medium (engineering heavy) | Kino has launched exactly this (CP-35); HeyGen building review | **Bundle in the team tier.** Needed for 3, but not a differentiator alone |
| 7 | **Premium styles and templates** | Any | Templates bundled in CapCut Pro, Higgsfield Pro (CP-25); OpenFilm ships CC0 library (OF-27) | Content production cost | Free CC0 libraries exist; HyperFrames catalog has 93 scenes and demos (FM-22) | **Low standalone value.** Include a small curated set to prove the system; do not charge separately early |
| 8 | **Production recipe marketplace** | Creators and buyers | No sourced marketplace benchmark retrieved | Moderation, payments, trust | **None**; two-sided marketplaces need liquidity | **Defer to long-term platform.** Not before there are hundreds of paying teams |
| 9 | **Enterprise workspace** | Larger companies | Remotion Enterprise from $500/month (CP-03); others custom | High (SSO, audit, security reviews) | None | **Defer.** Revisit when inbound requests justify security work. OpenFilm's local-first privacy pitch (OF-40) is also what many enterprises prefer |

**RECOMMENDATION:** lead with streams 3 and 4 (team workspace with an included render pool), bundle 5 and 6, offer 2 as a heavier-usage tier, and leave 1, 7, 8, 9 for later.

## 3. Customer profiles (all usage figures are ASSUMPTIONS)

None of these usage numbers comes from a survey; they are placeholders to be replaced by the data from `CUSTOMER_VALIDATION_PLAN.md`. Server-side rendering counts *exports and validated renders*. Scrubbing and previews are assumed to run in the customer's browser and therefore cost us nothing, except where noted in the sensitivity analysis.

| Profile | Exports per month (output minutes) | Resolution factor (render time multiplier) | Stored GB | Egress GB | Plan assumed | Price |
|---|---|---|---|---|---|---|
| Casual creator | 10 | 1x (1080p) | 3 | 1 | Solo | $19 |
| Daily creator | 120 | 1x | 40 | 10 | Pro | $39 |
| Professional motion designer | 150 | 3x (4K) | 150 | 20 | Pro | $39 |
| Small content agency (5 seats) | 600 | 2x (mixed 1080p and 4K) | 500 | 100 | Team, 5 seats at $29 | $145 |

The plan prices are **RECOMMENDATIONS** set inside the competitor clusters in section 1 ($19 sits next to CapCut Pro $19.99 and Tella Premium $19; $39 sits between Descript Creator $35 and ChatCut $38/$50; $29 per seat is below Descript Business at $50 to $65). They are not derived from willingness to pay, which is unknown.

## 4. Infrastructure cost model (sourced prices, transparent arithmetic)

### 4.1 Sourced unit prices (all US East, retrieved 2026-11-09)

| Item | Price | Source |
|---|---|---|
| AWS Fargate x86 vCPU | **$0.04048 per vCPU-hour** | BM-01 (AWS Price List API, Amazon ECS offer, publication date 2026-10-19) |
| AWS Fargate x86 memory | **$0.004445 per GB-hour** | BM-01 |
| AWS Lambda duration | **$0.0000166667 per GB-second** (first 6 billion GB-s), requests **$0.20 per million** | BM-02 (AWS Price List API, Lambda offer, publication 2026-10-30) |
| Amazon S3 Standard storage | **$0.023 per GB-month** (first 50 TB) | BM-03 (AWS Price List API, S3 offer, publication 2026-11-09) |
| S3 PUT/COPY/POST/LIST | $0.005 per 1,000; GET $0.004 per 10,000 | BM-03 |
| AWS data transfer out to internet | **$0.09 per GB** (first 10 TB per month) | BM-04 (AWS Price List API, Data Transfer offer, publication 2026-11-03) |
| Cloudflare R2 Standard | **$0.015 per GB-month**, egress **free**, Class A $4.50 per million, Class B $0.36 per million | AR-02 |
| Google Cloud Run (tier 1, us-central1) | $0.000018 per vCPU-second, $0.000002 per GiB-second (instance-based pricing table) | BM-05 |
| Fly.io machine | performance-2x 4 GB RAM **$66.00 per month**; shared-cpu-2x 2 GB **$13.39 per month** | BM-06 |
| Modal CPU / memory | $0.0000131 per core-second; $0.00000222 per GiB-second | BM-07 |
| Hetzner Cloud | General purpose dedicated-vCPU line "starting from" EUR 43.49 per month excluding VAT (exact plan not captured) | BM-08 (PARTIAL) |
| Stripe card fees | 2.9 percent + 30 cents per successful domestic card transaction | BM-09 |
| Remotion Automators | $0.01 per render, $100/month minimum | FM-25 |

AWS Lambda and S3 marketing pages returned placeholders in FEAT-003 (AR-03, AR-04). I replaced them with the **official AWS Price List API JSON**, which is a primary source and was readable. Fargate has no 15-minute limit; Lambda (15-minute maximum) is a poor fit for long sequential Chromium frame capture, which is why I model Fargate, with Lambda only as a cross-check.

### 4.2 Render cost per output minute

Worker assumption (**ASSUMPTION**): 4 vCPU and 8 GB task on Fargate x86, headless Chromium frame capture plus FFmpeg encode, one job at a time.

- Task cost = 4 x $0.04048 + 8 x $0.004445 = **$0.19748 per hour = $0.0000549 per second**.
- Render speed factor *r* = wall-clock seconds per output second. **No measurement exists** (the architecture report lists render throughput as UNVERIFIED). I use *r* = 1.5 / 2 / 4. The value 2 is anchored on one third-party report of "about 1 hour machine time per 30 min film" for OpenFilm (CU-26, a single user report, not a benchmark).
- Compute per output minute = 60 x *r* x $0.0000549: **$0.0049 (r=1.5), $0.0066 (r=2), $0.0132 (r=4)**.
- Job start overhead (container pull, browser launch, asset fetch): 45 / 60 / 90 seconds per job, assumed.
- Cross-checks: a Lambda 10 GB function for 120 seconds is 120 x 10 x $0.0000166667 = **$0.020** (3x the Fargate figure for a 1 minute video at r=2, because of the larger memory block); Cloud Run 4 vCPU and 8 GiB is $0.317 per hour at the listed rate (60 percent more than Fargate x86); Modal 2 cores and 8 GiB is $0.158 per hour (**CPU-only; not tested with Chromium**).
- Compare to price lists: Shotstack **$0.05 to $0.20 per minute**, Remotion $0.01 per render plus the customer's compute. Our modelled marginal cost is **about one eighth to one thirtieth of Shotstack's list prices** ($0.0066 at r=2 against $0.05 to $0.20) which is why a buy-vs-build render plane is plausible at scale, and why a managed engine is cheaper only at low volume (TECHNICAL_ARCHITECTURE.md 1.3).

### 4.3 Storage and egress

- One minute of 1080p H.264 at 8 Mbps is about 60 MB (**ASSUMPTION**, bitrate chosen). Source media dominates storage, not exports.
- R2: $0.015 per GB-month, egress free (AR-02). S3: $0.023 plus $0.09 per GB egress (BM-03, BM-04). A customer downloading or embedding 100 GB of exports costs **$9.00 on S3 versus $0 on R2** in egress alone, which is why the base scenario uses R2.

### 4.4 Results per profile and scenario

Scenario parameters (**ASSUMPTIONS**; the three scenarios vary *cost* assumptions; user-count scenarios are in section 6):

| Parameter | Conservative | Base | Growth |
|---|---|---|---|
| Render speed factor r | 4 | 2 | 1.5 |
| Retries / failed render overhead | 25 percent | 10 percent | 5 percent |
| Job overhead per export (average export 2 minutes) | 90 s | 60 s | 45 s |
| Storage and egress | S3 + $0.09/GB egress | R2, free egress | R2, free egress |

Computed with the formulas above (a script in the working notes reproduces them; Stripe fee 2.9 percent + $0.30 per monthly charge). "Infra" = compute + storage + egress. Gross margin = price minus Stripe fee minus infra. Support, hosting of the control plane, monitoring and engineering salaries are **excluded** here and covered in section 6.

| Profile (price) | Scenario | Compute | Storage | Egress | Infra total | Gross margin $ | Gross margin % | Compute cost per output minute |
|---|---|---|---|---|---|---|---|---|
| Casual ($19) | Conservative | $0.19 | $0.07 | $0.09 | $0.35 | $17.80 | 93.7% | $0.019 |
| Casual ($19) | Base | $0.09 | $0.04 | $0.00 | $0.13 | $18.02 | 94.8% | $0.009 |
| Casual ($19) | Growth | $0.06 | $0.04 | $0.00 | $0.11 | $18.04 | 94.9% | $0.006 |
| Daily ($39) | Conservative | $2.27 | $0.92 | $0.90 | $4.09 | $33.48 | 85.8% | $0.019 |
| Daily ($39) | Base | $1.07 | $0.60 | $0.00 | $1.67 | $35.90 | 92.1% | $0.009 |
| Daily ($39) | Growth | $0.77 | $0.60 | $0.00 | $1.37 | $36.20 | 92.8% | $0.006 |
| Pro motion designer, 4K ($39) | Conservative | $7.78 | $3.45 | $1.80 | $13.03 | $24.54 | 62.9% | $0.052 |
| Pro motion designer, 4K ($39) | Base | $3.51 | $2.25 | $0.00 | $5.76 | $31.81 | 81.6% | $0.023 |
| Pro motion designer, 4K ($39) | Growth | $2.52 | $2.25 | $0.00 | $4.77 | $32.80 | 84.1% | $0.017 |
| Agency, 5 seats ($145) | Conservative | $21.23 | $11.50 | $9.00 | $41.73 | $98.77 | 68.1% | $0.035 |
| Agency, 5 seats ($145) | Base | $9.68 | $7.50 | $0.00 | $17.18 | $123.32 | 85.0% | $0.016 |
| Agency, 5 seats ($145) | Growth | $6.96 | $7.50 | $0.00 | $14.46 | $126.03 | 86.9% | $0.012 |

**Sensitivity: interactive preview sandbox (ASSUMPTION).** If untrusted agent-written pages must be previewed server-side in an isolated browser (SECURITY_AND_INFRASTRUCTURE.md), a 2 vCPU and 4 GB worker costs 2 x $0.04048 + 4 x $0.004445 = **$0.0988 per hour**. A Daily creator editing 40 hours a month server-side adds **$3.95**, an agency of 5 seats at 100 hours adds **$9.88**. Still modest, but it is the cost that scales with *engagement* rather than with *output*, so it must be measured early. **Idle-session timeouts and client-side preview where safe are RECOMMENDATIONS.**

**What the table does not include (and why the margins look better than reality):** Remotion licence fees if an adapter is offered ($0.01 per render, $100 minimum, FM-25), control-plane database and queue, observability, support, abuse handling and fraud (running arbitrary customer HTML is an abuse vector), refund and chargeback cost, free-tier users, idle reserved capacity, generative-media credits, taxes, and any engineer or founder salary.

## 5. Included versus metered (RECOMMENDATION)

| Cost | Include in the subscription | Meter | Rationale |
|---|---|---|---|
| Project storage up to a cap (for example 50 GB Solo/Pro, 500 GB Team pooled; **caps are proposals**) | Yes | Overage per GB-month at a visible rate | Cheap ($0.015 on R2), and storage creates retention. Meter only abusers |
| Exports and validation renders, 1080p, up to a monthly **minute pool** (for example 60 / 300 / 600 pooled) | Yes | Overage per output minute, proposed $0.08 (above our $0.007 to $0.05 cost; below Shotstack's effective $0.10 to $0.16 per minute on its $39 to $199 plans and its $0.20 pay-as-you-go rate: $39/250 = $0.156, $99/750 = $0.132, $199/2,000 = $0.0995) | Predictable bills for creators; metering prevents a few heavy users from losing money |
| 4K and long-form exports (30+ minutes) | Counted at 3x minutes | Yes | Render time is the cost driver (r multiplier) and long films are the failure mode in CU-26 |
| Interactive preview sandbox hours | Yes up to a fair-use cap | Meter beyond | Scales with engagement (4.4 sensitivity) |
| Version history, brand system, recipes, review links, comments, MCP and API calls | Yes | No | These *are* the product value. Metering them (Kino meters MCP calls, CP-37) teaches users to avoid the product |
| LLM tokens for the user's coding agent | **No, BYOK / own subscription** | n/a | We never hold a vendor subscription credential server-side and never pay token cost |
| In-product chat agent (if built) | No at MVP | Credits with a pass-through margin | Token cost is variable; Remotion closed its hosted MCP over exactly this (CP-04) |
| Generative media (video, image, voice, music) | No | Credits, or BYOK | Third-party costs vary by provider; **no provider price was retrieved**, so I model margin only as a percentage |
| Premium template packs | Small set included | Optional later | Free CC0 libraries exist (OF-27) |

### BYOK effect on gross margin (arithmetic)

- **Subscription revenue is unaffected** by BYOK of agent or generation keys, and our infrastructure cost is unaffected, so the margins in 4.4 stand. BYOK removes provider cost and provider risk from our books, and also removes revenue we would have earned on credits.
- **Credit resale example (ASSUMPTION: provider cost plus 30 percent):** a customer buying credits worth $20 gives us revenue $20, provider cost $15.38, margin **$4.62 (23.1 percent)** before the Stripe fee of 2.9 percent + $0.30. The same customer with BYOK gives $0 margin on generation but also $0 risk. So credits only matter if generation spend per user is large. At $20 per month it adds about 12 percent to a $39 plan's gross margin dollars; the subscription dominates.
- **Without BYOK** (we hold prepaid credits for generation): working-capital exposure, price changes by providers, abuse of free credits, and a gross margin that averages the 100 percent-margin software and the 23 percent-margin credit business downward. **RECOMMENDATION: BYOK first for generation and agents; credits as a convenience later.** Note that OpenFilm itself is BYOK-first with optional credits (OF-39), so a BYOK-only competitor offers nothing OpenFilm lacks; the value must come from section 8.
- **Do not confuse API keys with subscription authentication.** Users' Codex, Claude Code or Cursor *subscriptions* authenticate the local agent; our remote service cannot reuse them (MCP_INTEGRATION_RESEARCH.md). We receive requests from their agent, we do not run it.

## 6. Revenue scenarios and the honest arithmetic

These are **planning arithmetic with ASSUMED paying-account counts**, because no conversion or demand data exists. They show orders of magnitude, not forecasts.

| | Conservative | Base | Growth |
|---|---|---|---|
| Paying accounts at month 12 (ASSUMPTION) | 25 | 120 | 500 |
| Blended revenue per account per month (mix of Solo $19, Pro $39, Team $145; ASSUMPTION) | $30 | $50 | $60 |
| Monthly recurring revenue | $750 | $6,000 | $30,000 |
| Annualised | $9,000 | $72,000 | $360,000 |
| Blended gross margin after Stripe and infra (from 4.4) | about 75 percent | about 88 percent | about 90 percent |
| Gross profit per month | about $560 | about $5,300 | about $27,000 |

- Fixed non-salary running cost (database, queue, monitoring, domain, email, error tracking, small reserved capacity) is **assumed $500 to $1,500 per month** (ASSUMPTION; no vendor prices retrieved for those items).
- **Break-even depends mostly on people, not on cloud.** For an illustrative two-person team costing $20,000 per month all-in (ASSUMPTION), break-even needs about **$20,000 / ($50 x 0.88) = 455 paying accounts** at base blended economics. The base scenario (120 accounts) does not fund two salaries; the growth scenario (500) barely does. **VERDICT: this is not a venture-scale business on prosumer pricing alone; it needs the team tier to carry average revenue per account well above $50, or a founder-funded lean start.**
- Free-user cost (for a free tier with 5 cloud exports, as HyperFrames offers, CP-08): at base compute of $0.0066 per minute a user who exports 5 two-minute videos costs about $0.07 per month in compute, so a small free tier is affordable; the real cost is abuse and support.

**No market-size figure is given.** I did not retrieve a source for the number of AI-video-agent users or for the market size of AI video tools, and I decline to invent one. Adjacent facts that *are* sourced: weekly npm downloads 2026-11-02 to 2026-11-08 were `remotion` 3,425,895, `hyperframes` 1,397,675 and `openfilm` 13,349 (CP-12), and GitHub stars 71,980, 81,574 and 5,512 (CP-01, CP-07, OF-02). Downloads include CI and bots and are not users; stars are not buyers.

## 7. What must we provide to justify a recurring subscription

A subscription is recurring when value is **delivered every month without the customer re-buying it**. Candidates, ranked by how well they meet that bar (**RECOMMENDATION**, each a **HYPOTHESIS** until validated):

1. **A continuous guarantee, not a feature:** every export is rendered in a pinned environment, checked automatically (fonts present, media present, loudness and caption targets, safe areas, brand colours, file spec) and delivered with a pass/fail report. The evidence base is the top-ranked problem: render failures and silent wrong output (CUSTOMER_PROBLEM_RESEARCH.md problem 3). Payment is for the *outcome every month*.
2. **A living brand and recipe system:** versioned profiles (type, colours, logos, sound library, caption style, motion defaults) and recipes ("weekly changelog video") that make the 10th video faster than the first. This value *grows* with use and is lost if the customer leaves, which is the legitimate kind of lock-in (provided we export editable projects, see MVP document).
3. **Shared state for more than one person:** review links, comments, approvals, an audit trail and history. A local single-user folder cannot supply this (OF-13, OPENFILM_TECHNICAL_AUDIT.md section 10 Q5).
4. **Always-on agent access:** a remote endpoint that the customer's Codex, Claude Code or Cursor can call from any machine or CI, without installing Node 22, ffmpeg and Chromium (OF-01). Caveat: Remotion closed its hosted MCP (CP-04) and skills plus CLI are winning; the remote interface must be *tested against* a skill and CLI wrapper (CUSTOMER_VALIDATION_PLAN.md).
5. **Retention of assets and history** (storage as a side effect, never the pitch).

Not sufficient on their own: a template shop, a nicer editor, "more AI", or cheaper rendering than Shotstack. None of these survives a free first-party tool.

## 8. Why would someone pay us instead of free OpenFilm or another open-source tool?

**Direct answer.**

- **They should not, if they are one person making videos on their own laptop and are happy to run a local tool.** OpenFilm is MIT, runs locally, supports agents through a CLI and skills, has a full timeline editor and NLE exports, and its stated privacy position is local-first (OF-03, OF-40, OPENFILM_TECHNICAL_AUDIT.md). It is five weeks old and releasing daily (OF-02, OF-32), so any editor feature we sell today may be free next month. HyperFrames Studio and Remotion's editor work are also free or low-cost first-party tools (CP-08, CP-03).
- **They might, if they are a team (or a person delivering to a client) that needs what a local folder cannot provide:** (1) the same results from the same render image regardless of whose laptop produced it, with a validation report; (2) shared brands, recipes and approval trails; (3) remote and CI access for agents; (4) history and storage that outlive a laptop; (5) a neutral layer across Remotion, HyperFrames and OpenFilm projects so a client's choice of agent framework does not dictate the finishing tool. OpenFilm's own terms say it is single-user and local; the audit found no multi-user model, no hosted render and no organisation brand system (OPENFILM_TECHNICAL_AUDIT.md sections 10 and 11).
- **The honest counter-risk:** OpenFilm already runs an account and credit service (OF-39) and could add cloud features; HyperFrames already has hosted MCP, cloud exports and a review feature in progress (CP-09, CP-10); Kino already ships multiplayer and review (CP-35). Our window is the **neutral, governance-and-reliability layer**, and that window may be short. If interviews show that teams are content with HyperFrames Studio or Kino, this business does not exist.

**The condition under which this answer holds (a falsifiable test):** at least a handful of teams pay a real deposit or sign a paid pilot for the validation report plus brand system plus review workflow **while having free OpenFilm and HyperFrames available** (CUSTOMER_VALIDATION_PLAN.md, paid pilots).

## 9. Assumption register for this document

| # | Assumption | Where used | How to replace it |
|---|---|---|---|
| A1 | Render speed factor r = 1.5 / 2 / 4 | 4.2 | Benchmark HyperFrames engine on 20 real agent projects (Phase 0 spike) |
| A2 | 4 vCPU, 8 GB worker | 4.2 | Same benchmark; test 2 vCPU |
| A3 | Job overhead 45 to 90 s | 4.2 | Measure cold starts |
| A4 | 1080p at 8 Mbps is about 60 MB per minute | 4.3 | Use actual encoder settings |
| A5 | Profile usage (exports, storage, egress) | 3 | Interview and pilot telemetry |
| A6 | Plan prices ($19, $39, $29 per seat) | 3 | Paid-pilot price tests |
| A7 | Previews run client-side | 3, 4.4 | Security review may force server-side previews |
| A8 | Paying accounts 25 / 120 / 500 at month 12 | 6 | No data; treat as placeholders |
| A9 | Fixed non-salary cost $500 to $1,500 per month; team cost $20,000 per month | 6 | Actual quotes and founder budget |
| A10 | Credit resale margin: provider cost plus 30 percent | 5 | Provider terms (not retrieved) |
| A11 | Fargate x86 us-east-1 pricing is representative | 4 | Compare reserved or Spot capacity (not retrieved) |

## Sources

CP-03, CP-08, CP-09, CP-12, CP-14, CP-19, CP-21, CP-23, CP-25, CP-28, CP-33, CP-35, CP-37, FM-12, FM-22, FM-25, AR-02, AR-06, OF-01, OF-02, OF-03, OF-13, OF-27, OF-32, OF-39, OF-40, OF-41, CU-26, BM-01 to BM-09 (see `SOURCE_REGISTER.md`).
