# BUSINESS MODEL

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. Source IDs (BZ-xx, CM-xx, PL-xx, PS-xx) are in SOURCE_REGISTER.md section 3.
Labels: VERIFIED (read in a primary source today), ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
**Every revenue, conversion, retention or price-point number that is not quoted from a fetched vendor page is an ASSUMPTION or HYPOTHESIS and says so. No market size is claimed anywhere in this file.** Customers have not been interviewed (see CUSTOMER_VALIDATION_PLAN.md). This is engineering and product research, not legal or tax advice.

## 0. Bottom line

1. **VERIFIED** The editor itself cannot be the paid thing. The closest products are free: OpenFilm (MIT, "making, editing and rendering films is free", BZ-03), Kokon (AGPL, "no account, no credits, no subscription", BZ-20), Scumble (GPL, free, BZ-21), Affinity ("free for individuals", BZ-17), Photopea (free, local, PSD, BZ-16), GIMP (BZ-19), Krita (CM-17). HyperFrames Studio is free with your own Claude Code (BZ-06). Remotion is free up to 3 people (BZ-04).
2. **VERIFIED** What the market does charge for is **metered cloud work and seats**: Runway credits (BZ-10), CapCut AI credits (BZ-11), Pixelcut credits (BZ-12), Figma seats with AI credits (BZ-13), Tella credits (BZ-14), Descript media hours and credits (BZ-15), HyperFrames Pro credits (BZ-06), Remotion per render and per seat (BZ-04).
3. **RECOMMENDATION** Charge for (a) a **commercially clean local model and asset pack with provenance reports**, (b) **studio features** (shared creative profiles, compliance reports, support), (c) **optional metered cloud** (AI reconstruction, cloud render) at cost plus margin, and (d) **premium packs**. Keep a free tier with the full local Case A workflow because every comparable is free there.
4. **HYPOTHESIS** A perpetual licence with a 12 month update window plus optional credits suits creators who edit in bursts; a subscription is only justified where there is a recurring cost to serve. The recurring-use evidence needed to choose is not available yet (section 7). Collect it in the interviews.
5. **Why customers would not pay (stated up front):** OpenFilm, Kokon, Scumble and CapCut cover a lot of the headline use cases for free or cheaply. The honest case for paying is narrower than the product vision (section 6).

## 1. Pricing benchmarks (re-fetched 2026-11-10)

All prices USD as displayed on the vendor page on the retrieval date. "Annual" = per month billed yearly.

| Vendor | Free tier | Individual / creator | Professional / higher | Team / business | Credits or metering | Source | Label |
|---|---|---|---|---|---|---|---|
| Runway | 125 one-time credits | Standard $12 annual ($15 monthly), 625 credits = 52 s of Gen-4.5 | Pro $28 annual ($35 monthly), 2,250 credits = 187 s Gen-4.5; top tier $76 annual ($95 monthly), 9,500 credits | Team and Enterprise tab exists, prices not extracted | Credits roll over 1 month on higher tiers | BZ-10 | VERIFIED |
| CapCut | Free basic editing | Pro $19.99 per month, 1,200 monthly AI credits | Ultra $79 per month, 8,645 credits | Teams $12.49 per seat per month | Seedance 2.5 "from $0.12/sec" (Pro) and "$0.18/sec" (Ultra) in the first month; Seedance 2.0 Mini 480p "from $0.007/sec" | BZ-11 | VERIFIED; "first month" wording means list price after month one is not shown |
| Pixelcut | Free (limited background removal) | Pro $10 monthly / $8 yearly, 600 credits, commercial license, 3 person team | Business $30 / $24 yearly, 3,600 credits | included | 1,000 batch exports per month on Pro | BZ-12 | VERIFIED |
| Figma | Starter free (150 AI credits per day, up to 500 per month) | Professional full seat $16, 3,000 credits; dev seat $12; collab seat $3 | Organization full seat $55; Enterprise full seat $90 | per seat | Credits per seat | BZ-13 | VERIFIED (annual versus monthly toggle not disambiguated) |
| Tella | 7 day trial | Pro $13 per user per month annual, 4,500 credits | Premium $19, 9,000 credits | Enterprise custom | Top-ups from 25,000 credits for $25; credits expire monthly | BZ-14 | VERIFIED |
| Descript | Free tier | Hobbyist $16 annual / $24 monthly | Creator $24 / $35 | Business $50 / $65 | 400, 800, 1,500 AI credits per month; media hours 10, 30, 40 | BZ-15 | VERIFIED (annual versus monthly inferred from the "up to 35%" saving text) |
| Photopea | Free, runs locally, full PSD | Paid plan not shown on the homepage | n/a | n/a | n/a | BZ-16 | VERIFIED (claims); paid price UNVERIFIED |
| Affinity | **Free for individuals** | n/a | Canva premium unlocks Canva AI tools inside Affinity | SSO version via Canva Enterprise or Education | Via Canva | BZ-17 | VERIFIED. No one-time price shown, so earlier "perpetual licence" benchmarks are **UNVERIFIED**. |
| Adobe (Photoshop, Creative Cloud) | n/a | **403 on four URLs** (plans page, Photoshop pricing, help page) | n/a | n/a | n/a | BZ-18 | UNVERIFIED. No Adobe price is used in this study. |
| Canva | n/a | **403 / challenge page** | n/a | n/a | n/a | BZ-18 | UNVERIFIED. No Canva price is used. |
| Krita, GIMP | Free and open source | n/a | n/a | n/a | n/a | BZ-19, CM-17 | VERIFIED (GIMP site); Krita pricing page returned 404 on the URL tried, free status from CM-17 |
| Kokon | Free, AGPL, images non-commercial by default model | n/a | Commercial licences from the maintainer for uses AGPL disallows (PL-29) | n/a | None, runs on your GPU | BZ-20 | VERIFIED |
| Scumble | Free, GPL-3.0 | n/a | n/a | n/a | You pay model providers or run ComfyUI | BZ-21 | VERIFIED |
| HyperFrames | Free: 3 AI clips, 5 cloud exports, 15 remix inspirations per month | Pro $25 per month, 25,000 credits, unlimited cloud exports, unlimited background removal, "Reverse any video" | n/a | n/a | 25,000 credits | BZ-06 | VERIFIED |
| Remotion | Free for individuals and companies of up to 3 | Creators: $25 per month per seat | Automators: $0.01 per render, $100 per month minimum; Enterprise from $500 per month | Company licence for 4+ | Per render | BZ-04 | VERIFIED. The earlier "$250" figure is Mux credits, not a licence price (PS-11, BZ-04); not used. |
| OpenFilm | Free, MIT | n/a | OpenFilm account uses credits at prices shown beside each model's official price (prices not read) | n/a | Own keys or account credits | BZ-03 | VERIFIED text; credit price UNVERIFIED |

### 1.1 What the benchmark says

- **VERIFIED** Individual price points cluster at **$8 to $25 per month** (Pixelcut $8 to $10, Tella $13, Runway $12 to $15, Figma $16, Descript $16 to $24, CapCut $19.99, HyperFrames $25, Remotion Creators $25 per seat).
- **VERIFIED** Seat prices for teams/business: Figma $55, Descript $50, CapCut Teams $12.49, Remotion $25 per seat. Wide spread, so the agency price cannot be inferred from one comparator.
- **VERIFIED** Every paid tier above includes **credits for AI work**, which signals that the AI cost is a recurring cost for the vendor.
- **VERIFIED** Free alternatives exist at every layer (editor, layers, local AI, agent control), so any price above zero must buy something specific.
- **ASSUMPTION** Prices in the table are list prices; discounts, regional pricing and promotional pricing (CapCut "first month", Runway "-20%", Kling "25% off until November 30") change what customers actually pay.

## 2. Cost to serve (optional remote AI calls and cloud render)

Only published API prices that were fetched are treated as VERIFIED. Everything else is an ASSUMPTION with its parameters shown so it can be replaced by measurement.

### 2.1 Published prices fetched

| Item | Price | Source | Label |
|---|---|---|---|
| Qwen-Image-Layered image decomposition via fal.ai | $0.05 per image | BZ-22 | VERIFIED |
| GPU hour, L40S 48 GB | $1.09 per hour (as extracted) | BZ-23 | VERIFIED with extraction caveat |
| GPU hour, A100 80 GB | $1.79 per hour (as extracted) | BZ-23 | VERIFIED with extraction caveat |
| Remotion render | $0.01 per render (Automators, $100 per month minimum) | BZ-04 | VERIFIED (a software licence price, not infrastructure cost) |
| Retail video generation, Runway Gen-4.5 | $15 / 52 s = about $0.29 per second monthly plan; $12 / 52 s = about $0.23 per second annual (derived by us from BZ-10) | BZ-10 | VERIFIED inputs, derived output |
| Retail video generation, CapCut Seedance 2.5 | "from $0.12/sec" (first month) | BZ-11 | VERIFIED |
| GPT Image, Gemini image, other image APIs | Not obtained: OpenAI page 403, Google page rendered without prices | BZ-24 | **UNVERIFIED**; no number is used |

### 2.2 Estimates (all ASSUMPTION, inputs shown)

| Scenario | Inputs | Result | Label |
|---|---|---|---|
| Layer decomposition through a third-party API | $0.05 per image (BZ-22) x 20 / 100 / 500 images per month | $1.00 / $5.00 / $25.00 per month | Arithmetic on VERIFIED price; usage counts ASSUMPTION |
| Decomposition on our own rented GPU | L40S $1.09 per hour (BZ-23); job time 30 / 60 / 120 s (ASSUMPTION; no timing for layered models on this card was measured, see PERFORMANCE_AND_HARDWARE.md section 9); utilisation 100 % or 50 % (ASSUMPTION) | $0.009 to $0.073 per job; at 60 s and 50 % utilisation $0.036 | ASSUMPTION |
| Cloud render of a 1 minute 1080p video | 8 vCPU machine at $0.40 per hour (ASSUMPTION, not fetched), render at 0.5x real time, so 2 machine minutes | about $0.013 per output minute, plus storage and egress (not modelled) | ASSUMPTION |
| Storage and egress for delivered renders | Not researched | not estimated | UNVERIFIED |
| Support, payment fees, refunds, taxes | Not researched | not estimated | UNVERIFIED |
| Model hosting duty (queue, retries, failures, abuse) | Not researched | engineering cost, not per-unit | UNVERIFIED |

**Reading (HYPOTHESIS):** per-call infrastructure cost is small (cents) compared with the price points above, so credits can carry a healthy gross margin if usage is metered. The risk is not the unit cost, it is (a) unlimited plans with heavy users (500 decompositions = $25 at the fal price, more than a $12 plan), (b) retries and failed jobs, (c) a free tier abused for cloud work, and (d) the fact that users can run the same model locally for free where hardware allows. So: **meter cloud work, never include "unlimited" cloud AI in a flat plan.**

Credit price benchmarks (VERIFIED): HyperFrames Pro $25 for 25,000 credits ($0.001 per credit, BZ-06); Tella top-ups $25 for 25,000 credits ($0.001, BZ-14); Runway about $0.024 per credit at the monthly Standard price (derived from BZ-10). Credits are not comparable across vendors because each defines its own usage per credit.

### 2.3 Pass-through option

OpenFilm and Scumble let the user bring their own provider keys (BZ-03, BZ-21). **RECOMMENDATION:** support user keys as the default for remote AI (no margin, no cost to us, no data custody), and offer our own metered credits as a convenience, priced against the third-party price shown beside it. This mirrors OpenFilm's statement that its credit prices appear next to the official price (BZ-03; the actual margin there is UNVERIFIED).

## 3. Candidate revenue streams

Price numbers in this table are **HYPOTHESES to test with Van Westendorp in the validation plan**. They are anchored on the benchmarks in section 1, not derived from willingness to pay data.

| # | Stream | What is sold | Anchor (VERIFIED) | Candidate price (HYPOTHESIS) | Recurring cost to serve | Fit |
|---|---|---|---|---|---|---|
| R1 | **Free Community** | Local editor, Case A generation, import/export, Apache/MIT model pack | OpenFilm, Kokon, Affinity, Photopea all free | $0 | none | Required for adoption |
| R2 | **Individual creator, perpetual** | One-time licence for the current major version with 12 months of updates; commercial-clean model pack; unlimited local creative profiles | No perpetual price verified (Affinity is free, Adobe 403) | $79 to $149 one-time (ASSUMPTION) | Low (updates) | Good if the creator edits in bursts |
| R3 | **Individual creator, subscription** | Same plus credits, cloud render, sync of profiles | Pixelcut $8 to $10, Tella $13, Runway $12 to $15, Figma $16, Descript $16 to $24 | $10 to $16 per month, or $96 to $150 per year (HYPOTHESIS) | Credits and render | Good only if credits are used monthly |
| R4 | **Professional** | Studio features: export to FCPXML/xmeml, PSD/ORA, OpenFilm/HyperFrames/Remotion; provenance and licence report; priority support | HyperFrames Pro $25, Remotion Creators $25 per seat, Descript Creator $24 to $35 | $20 to $30 per month or $199 to $299 per year (HYPOTHESIS) | Support | Moderate |
| R5 | **Lifetime licence** | One payment, all future updates for the life of the product | none found (UNVERIFIED) | $249 to $399 (ASSUMPTION); see risk below | Unbounded for a cost-bearing product | Cap to local features only |
| R6 | **Paid upgrade** | Major version upgrade pricing for perpetual owners | none verified | 40 to 50 % of the new licence price (ASSUMPTION) | Low | Pairs with R2 |
| R7 | **Premium packs** | Style packs, template packs, character packs, SFX packs, with licence manifests | Remotion lists a paid "Editor Starter" template, price not extracted (BZ-05) | $19 to $49 per pack (ASSUMPTION); no verified benchmark | Low | Only if packs are unique and commercial clean |
| R8 | **AI reconstruction credits** | Cloud image-to-layers, text/font reconstruction, optional generative fill | fal $0.05 per image (BZ-22) | Credit price so that a decomposition retails at $0.10 to $0.25 (ASSUMPTION, 2x to 5x of fal cost) | Per job | Metered |
| R9 | **Optional cloud rendering** | Cloud MP4 render queue | HyperFrames Pro "unlimited cloud exports", Free 5 per month (BZ-06); Remotion $0.01 per render (BZ-04) | Free N per month; beyond that credits (ASSUMPTION) | Per minute | Metered |
| R10 | **Agency / studio licence** | Per-seat or per-studio licence: shared profiles and style governance, audit export, volume invoicing | Figma Organization $55 per seat, Descript Business $50 / $65, Remotion Enterprise from $500 per month | $30 to $60 per seat per month or flat studio tier (HYPOTHESIS) | Support, admin features | Needs agencies to validate |
| R11 | **Commercial licence for dependent code** | Dual licence for a dialect/validator library under an open licence, if we open it | Kokon sells commercial licences for AGPL uses (PL-29) | custom | none | Only if we choose a copyleft licence |

### 3.1 Subscription vs lifetime vs pay-per-use (decision rule)

| Option | Pros | Cons | When it fits |
|---|---|---|---|
| Subscription | Predictable revenue; funds cloud costs; matches how Runway, CapCut, Figma, Descript, HyperFrames charge | Churn when usage is bursty; "subscription fatigue" is a stated complaint pattern but **UNVERIFIED** here (review sites blocked) | Users with weekly, recurring, cost-bearing usage |
| Perpetual + 12 month updates | Fits creators who dislike subscriptions (HYPOTHESIS); lets free local features stay free | Revenue concentrated at purchase; upgrade friction | Bursty creators, local-first positioning |
| Lifetime | Strong marketing for local-first tools; cash up front | Open-ended support and compatibility duty (OpenFilm, HyperFrames, Remotion all change formats: OpenFilm 0.3.2 vs 0.3.1, HyperFrames 0.9.28, Remotion 5.0 licence change per PL-25); can bankrupt a small team | Only for local features; exclude cloud credits |
| Credits only (pay per use) | Aligns cost and revenue; no commitment | Hard to forecast; low willingness to buy credits for tasks users can run locally | Remote AI and render |
| Per-seat studio | Standard for agencies (Figma, Descript, Remotion) | Needs admin features and security reviews | Agencies, schools |

**RECOMMENDATION:** R1 free + R2 perpetual + R8/R9 credits + R10 seats. Offer R3 only after interviews show monthly cloud use. Avoid R5 lifetime at launch, or cap it to "lifetime of v1.x".

## 4. Commercial licence implications (engineering reading, not legal advice)

| Topic | Fact (label) | Implication (RECOMMENDATION) |
|---|---|---|
| Output rights of AI models | Kokon's default model gives non-commercial images (Qwen Research License, BZ-20, PL-34). Scumble lists a model whose licence "does not cover the EU, the UK, South Korea or the US without a separate licence" and a keying model with a $20M revenue condition (BZ-21). VERIFIED text. | The **commercial-clean model pack** is a real product feature: a manifest with `commercial_ok` per model (OPEN_SOURCE_AND_LICENSING.md section 5), blocked for gated or research-only models in commercial mode. This is one of the few things paying professionals and agencies might value (HYPOTHESIS). |
| Our own app licence | GPL/AGPL competitors cannot be forked into a proprietary product (OPEN_SOURCE_AND_LICENSING.md). | Original code only. Choose: open dialect, validator and CLI under MIT/Apache (adoption by agents), closed or source-available desktop app. HYPOTHESIS; needs a decision before launch. |
| Remotion | Company with 4+ people needs a licence; $25 per seat (Creators) or $0.01 per render (Automators) (BZ-04). | Remotion export must be optional; the user's licence status is theirs. We cannot bundle Remotion as core without taking on its terms (PL-25). |
| OpenFilm | MIT code, CC0 library, name and logo excluded (BZ-02, PS-04) | May bundle CC0 library items (provenance caveat); must not use the OpenFilm name. |
| HyperFrames | Apache-2.0 repo; Pro is separate cloud service (BZ-06) | May implement the format; Pro features (reverse, cloud) are theirs. |
| Fonts and stock | Per-asset licences (CREATIVE_STYLES_AND_TEMPLATES.md section 2.3) | Premium packs carry per-file licences; EULA must say what customers may do with packs inside client work. |
| Agency use | Clients want to know if outputs are safe for paid campaigns. | Provide an export-time licence and provenance report (D08 in PRODUCT_DIFFERENTIATION.md). No warranty or IP indemnity is promised in this study; any indemnity needs counsel and insurance. UNVERIFIED. |
| User content | Local-first means files stay on device; Photopea makes the same claim (BZ-16). | Remote calls are opt-in with a visible data notice; no training on user content. EU/UK privacy law handling UNVERIFIED. |
| Trademarks | No name clearance has been done (PS-13). | Choose a product name through a separate check; never imply endorsement by OpenFilm, HeyGen, Remotion. |
| Payments, tax, refunds | Not researched | Use a merchant of record (UNVERIFIED which). |

## 5. Break-even and scenario arithmetic (formulas, not forecasts)

No market size is claimed. These are sensitivity tables so the founder can see what must be true.

Let `P` = average revenue per paying user per month, `C` = cost to serve per paying user per month, `N` = paying users, `F` = fixed monthly cost (people, tools, legal). Break-even: `N = F / (P - C)`.

Illustrative inputs (all ASSUMPTION): P = $12 blended, C = $2 (credits and support), so `P - C = $10`.

| Monthly fixed cost F (ASSUMPTION) | Paying users needed |
|---|---|
| $5,000 | 500 |
| $15,000 | 1,500 |
| $40,000 | 4,000 |

Funnel sensitivity (ASSUMPTION, no data): of every 10,000 free installs, paying share of 1 %, 3 %, 5 % gives 100, 300, 500 payers. No benchmark conversion rate was fetched, so none is cited. The validation plan should measure intent, not guess conversion.

Perpetual licence variant: with price L and a 12 month update window, a user contributes `L / 12` per month for 12 months, then only upgrades or credits. Comparing to subscription requires the churn distribution, which is unknown.

## 6. Why would anyone pay instead of using OpenFilm, CapCut, Photoshop, Kokon or free layer editors

This is the hard question. Evidence-based answers first, hopeful ones labelled.

| Alternative | What it already gives for free or cheap | Honest reasons a user may still pay (HYPOTHESIS unless noted) | Reasons they will not |
|---|---|---|---|
| **OpenFilm** | Free MIT editor, CC0 library of about 160 items, agent skills, local render, FCPXML/xmeml export (BZ-01, BZ-03; export from CM-19/prior audit) | One project model across stills and video; edit existing flat images; commercial-clean models; supported installer; HyperFrames and Remotion import-export | If they only make code-based videos, OpenFilm already does it. OpenFilm issue 303 lists weaknesses (46 items) which a better product could fix, but fixes in OSS are possible (CM-19). |
| **CapCut** | Free editing, templates, AI credits from $19.99 (BZ-11) | Local-first, no account, open formats, agent control, no watermark/format lock-in (CapCut draft format is closed per COMPETITOR_MAP.md) | Mass-market creators like templates, trends and distribution; CapCut's price is low and its template flow is mature. UNVERIFIED sentiment (reviews blocked). |
| **Photoshop** | Industry layers, generative fill; price UNVERIFIED (Adobe 403) | Cheaper, one-time purchase; AI reconstruction of flat AI images into Level 1/2 layers with provenance; agent control | Designers who already pay Adobe and need PSD fidelity, plugins and clients' asset formats. Switching cost is high. |
| **Kokon** | Free image-to-layers, click select, remove objects, PSD export, MCP, local (BZ-20) | Commercial-safe models; video and project model; support; polish (Kokon is "experimental" for layers, one maintainer) | For stills only, Kokon is free and sufficient. Its non-commercial default model is a licence problem, not a quality problem. |
| **Scumble** | Free layered AI editing with MCP, 118 tools (PL-30) | macOS/Linux builds; video; commercial-clean | Windows only today (PL-30), but free. |
| **Photopea / GIMP / Krita / Affinity** | Free layer editors, PSD (BZ-16, BZ-17, BZ-19, CM-17) | AI reconstruction and agent loop on top of layers; but those editors can import our layered PSD output | Any user whose problem is "edit layers" is already served. |
| **HyperFrames Pro** | $25: 25,000 credits, cloud exports, background removal, "Reverse any video" (BZ-06, BZ-08) | Local, no credits, still-image support, cross-tool neutrality | Strong competitor for AI-video-to-editable-project and backed by a large company (HeyGen, per COMPETITOR_MAP.md). |

Where payment is most plausible (HYPOTHESIS, to validate):

1. **Professionals and agencies handling AI-generated assets for clients** who need: (a) editable text/layers from a flat AI image on a deadline, (b) a record of what is original and what a model invented, (c) a licence-clean toolchain. Time saved per asset is the value driver; the interview guide measures current time.
2. **Teams producing many variants** (aspect ratios, languages, brand re-skins): a linked style/template system saves hours. Needs creative profiles (D09).
3. **Developers and agent builders** who want a validator and a stable dialect: low willingness to pay for tools, but they adopt and recommend; revenue via support or hosted services is UNVERIFIED.
4. **Users without a GPU** buying cloud credits for decomposition: price must beat the cost of doing it by hand and the free alternatives. Small ticket.

Who will likely not pay: hobbyists, students, and anyone whose use is "remove a background" (Pixelcut at $8 to $10 per month with unlimited background removal, BZ-12, and phone editors).

## 7. Recurring usage: study design instead of assuming a subscription

No usage data exists. The business model choice depends on it, so measure.

| Question | Why it matters | How measured (see CUSTOMER_VALIDATION_PLAN.md) |
|---|---|---|
| How many projects per month does the participant produce? | Subscription needs frequent use | Interview Q on last 4 weeks; diary study of 2 weeks for 6 participants |
| What share contains AI-generated flat media that needs an element-level edit? | Defines frequency of the core use case | Count in diary (task log) |
| Does the participant reuse brand assets across projects? | Creative profile value | Observed in the profile task (T5, T6) |
| Do they run a local GPU? | Cloud credit demand | Screener |
| How long does the current workaround take? | Value per use | Timed baseline tasks |
| What do they already pay per month for creative tools? | Budget ceiling | Interview, Van Westendorp |

Decision rules (all HYPOTHESIS thresholds):
- If median projects with element-level edits is **below 4 per month**, prefer perpetual + credits over subscription.
- If at least **40 %** of participants in the professional segments would pay a monthly fee for studio features in a hands-on test, run a pricing page test for R4/R10.
- If cloud credit intent exists for at most **20 %**, treat cloud as a convenience cost centre, not a revenue stream.

## 8. Risks to the business model

| Risk | Evidence | Mitigation |
|---|---|---|
| Free competitors absorb the use cases | Kokon, Scumble, OpenFilm, Affinity, Photopea all free (section 1) | Do not charge for what they do; charge for what they do not (clean models, studio features, reporting) |
| HeyGen's HyperFrames bundles reverse, cloud, models at $25 | BZ-06, BZ-08 | Compete on neutrality, local-first, stills + video, no credit lock |
| Open-source clones copy a visible feature quickly | Kokon created 2026-10-08 and already at 326 stars; Scumble 174 stars (COMPETITOR_MAP.md section 2) | Do not build the business on a single feature (PRODUCT_DIFFERENTIATION.md) |
| Model licence changes | Qwen 2.1 turned research-only (BZ-20) | Manifest per model; keep a swappable pack |
| Support burden of lifetime plans | formats drift | Cap lifetime or avoid |
| Credits resold at low margin | Cost per call is cents (section 2) | Pass-through BYO key by default |
| Pricing too high relative to $8 to $25 cluster | Section 1.1 | Test in Van Westendorp |
| Regulatory and tax unknowns | Not researched | UNVERIFIED; counsel |

## 9. Recommendations

1. **RECOMMENDATION** Launch free for local Case A; first paid offer is R2 (perpetual, 12 month updates) with the commercial-clean pack, only after at least 5 professionals say they would pay in the validation tests.
2. **RECOMMENDATION** Add metered credits (R8/R9) only for features that need servers, with BYO key first.
3. **RECOMMENDATION** Run Van Westendorp across segments with price ranges starting from the $8 to $25 cluster plus a $79 to $399 one-time range, and report by segment.
4. **RECOMMENDATION** Treat agency licence (R10) as a HYPOTHESIS to explore with 4 agencies before building admin features.
5. **UNVERIFIED** Adobe, Canva, GPT Image, Gemini image, Krita pricing detail. Re-check when pages are reachable.

## 10. Sources

BZ-01 to BZ-24 (this feature), CM-01, CM-15, CM-17, CM-19, PL-25, PL-29, PL-30, PL-34, PS-04, PS-11, PS-13 and the study files COMPETITOR_MAP.md, OPEN_SOURCE_AND_LICENSING.md, PERFORMANCE_AND_HARDWARE.md, REAL_CUSTOMER_PROBLEMS.md. All retrieved 2026-11-10.
