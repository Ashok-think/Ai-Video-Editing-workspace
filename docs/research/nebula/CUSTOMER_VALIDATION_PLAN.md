# Customer Validation Plan (Part 13)

Project Nebula. Written 2026-11-09 (target date 2026-11-10). Source ids are in `SOURCE_REGISTER.md`. This is a plan (RECOMMENDATION) built on the evidence gaps listed in the other reports. Nothing here has been run.

## 0. Principles and what counts as evidence

1. **No verbal enthusiasm counts as demand.** "That sounds great" and "I would pay for that" are recorded but scored zero. The evidence hierarchy, strongest first: (a) money moved (deposit, paid pilot, invoice paid); (b) a signed letter of intent naming a price and a date plus a named budget owner; (c) behaviour (the person sends us real files, returns unprompted, invites a teammate, or reuses a recipe); (d) past behaviour reported with specifics (what they did last month, what it cost, what they used); (e) stated intent. Only (a) to (c) can unlock the build decision.
2. **Ask about the past, not the future** ("Tell me about the last video you finished with an agent" rather than "would you use...").
3. **Test the hardest assumption first:** will a team pay for a hosted layer **when OpenFilm, HyperFrames Studio and Remotion tooling are free?** (CUSTOMER_PROBLEM_RESEARCH.md section 3, BUSINESS_MODEL_AND_UNIT_ECONOMICS.md section 8.)
4. **Sampling bias warning:** the existing evidence came from GitHub bug reports and two HN threads. The people who file bugs on free software are not the buyers. The interview sample must therefore include **budget owners** (marketing leads, agency owners, producers), not only tool builders.
5. **Kill criteria are set in advance** (section 9) so that a disappointing result cannot be reinterpreted.

## 1. Hypotheses to test

| ID | Hypothesis | Falsified if | Source of the hypothesis |
|---|---|---|---|
| H1 | Small technical/dev-marketing teams produce **recurring** branded videos with coding agents (at least weekly or monthly) | Fewer than 6 of 15 interviewees can show 3 or more such videos from the last 90 days | CUSTOMER_PROBLEM_RESEARCH.md section 4 |
| H2 | Render failures or silent wrong output cost them real time or rework | Fewer than 5 of 15 describe a concrete incident in the last 60 days | Problem 3 |
| H3 | Fine-edit after the agent is a pain that the framework's free editor does not resolve | Most users say HyperFrames Studio, OpenFilm Studio or Remotion tooling is "enough" in a hands-on test | Problem 1 |
| H4 | Revision cascades (narration, captions, timing) happen in practice | Fewer than 5 of 15 have redone captions or voice after a wording change in the last 60 days | Problem 2 |
| H5 | Brand and recipe reuse is manual today and valuable | They already use a working template system (their own repo, skills) and do not want to change it | Problem 5 |
| H6 | A team will pay a recurring fee for a hosted workspace with validation, brand system and review | Fewer than 3 of 15 reach a paid pilot | BUSINESS_MODEL_AND_UNIT_ECONOMICS.md |
| H7 | A remote MCP is useful to their agents beyond a skill plus CLI | In the A/B test (section 5.4) the skill+CLI arm matches the MCP arm on task success | Remotion retired its hosted MCP (CP-04) |

## 2. The 15-interview plan

### 2.1 Quota (RECOMMENDATION)

| Group | n | Who | Why | Where to find (examples; all UNVERIFIED as channels) |
|---|---|---|---|---|
| A. Dev-marketing and product teams shipping launch/changelog/explainer videos | 5 | Marketing lead, DevRel, product marketer, or founder at 1 to 50 person software companies | Primary segment hypothesis; has budget | Authors of public HyperFrames/Remotion showcase videos; Launch HN and product-launch video makers; DevRel communities |
| B. Small agencies and freelancers delivering recurring video for software clients | 4 | Agency owner or producer | Budget plus brand-consistency need | LinkedIn outreach; agencies listing AI video services |
| C. AI-video developers (tool builders) | 3 | Maintainers and contributors who file issues | Highest problem intensity; likely not buyers, but key as channel and as skeptics | Issue authors in the Remotion, HyperFrames, OpenFilm repos (register ids CU-xx) |
| D. Motion designers and typographic/kinetic text creators | 2 | Working designers | Test the "pro finishing" claim and the NLE handoff | Design communities |
| E. Disconfirming sample: users of Kino, ChatCut, Descript agent features | 1 (more if available) | Paying users of a direct competitor | Learn what they already pay and why | Product communities; Kino launch thread (CP-35) |

Recruiting rules: no friends and family; at least 8 of 15 must have **made a video with a coding agent in the last 30 days**; at least 6 must be able to approve spend or know the budget. Offer a modest incentive (gift card or a free pilot), disclosed up front; record only with consent. Aim for 15 completed; recruit 40 to 60 invitations (response rates are unknown; **do not assume** a rate).

### 2.2 Interview script (45 minutes)

Part 1 Context (5 min)
1. What videos do you make or manage, for whom, and how often? Show me the last three (screen share).
2. Who else touches them (design, product, clients)? Who approves?

Part 2 Last-video walkthrough (15 min, the core)
3. Walk me through the last video you finished with an agent, from first prompt to published file. Which tools, which agent, how long, what went wrong?
4. Where did you stop prompting and start fixing by hand? What did you fix and how? (H3)
5. Did anything render wrong, differently on another machine, or silently drop text, audio or media? What did you do? How long did that take? (H2)
6. Did a wording or voice change force you to redo captions, timing or later scenes? Show me. (H4)
7. How did you keep the style/brand consistent with the previous video? Where do the brand assets live? Who owns them? (H5)
8. How did the client or teammate review it? How many rounds? How were comments handled?

Part 3 Money and alternatives (10 min)
9. What do you pay today for anything in this workflow (tools, renders, subscriptions, freelancers, agent plans)? Per month?
10. What did you try before settling on your current approach? Why did you stop using it? (Descript, CapCut, HyperFrames Studio, Kino, ChatCut, Remotion, OpenFilm, Premiere)
11. If a free tool already did the editing, what would you still pay for, if anything? Why would you not just use the free one? (H6)
12. Who would have to approve a $50 or $150 monthly tool? What happened the last time you bought a tool like that?

Part 4 Disconfirmation (5 min)
13. What would make you not use a hosted service at all (privacy, client contracts, cost, trust)?
14. What is the single thing in this process you would pay to make go away entirely?

Part 5 Close and commitment (5 min)
15. Can you send us one real project (or one brief) so we can show you what we can do with it? When?
16. Would you take part in a paid pilot for 4 weeks? (Not "would you like": ask for the next concrete step in section 8.)

Rules: do not describe our product before question 14; do not ask "would you pay" before asking what they pay now; do not leave without a next step; log every quote with date and context.

### 2.3 Scoring sheet per interview

| Field | Values |
|---|---|
| Segment (A to E) | |
| Videos made with agents in last 90 days | number and evidence shown (yes/no) |
| Recurring (monthly or more) | yes/no |
| Problem incident in last 60 days (render / fine-edit / cascade / brand / review) | which, with detail |
| Time lost per incident (their words, not ours) | hours or "unknown" |
| Current spend on related tools | $ per month |
| Budget owner present | yes/no |
| Free first-party tool judged sufficient | yes/no/unknown |
| Next step agreed | none / send project / trial / paid pilot / deposit |
| Evidence level (a to e above) | |

## 3. Competitor testing exercises

Run these **ourselves** (the register records that no competitor was operated, so many "advertised" claims are UNVERIFIED). Use one fixed test brief and 3 starting projects (one HyperFrames, one Remotion, one OpenFilm) made with Claude Code and Codex.

| Exercise | Tools | What we measure | Pass signal that a gap exists |
|---|---|---|---|
| E1 Install-to-first-video | OpenFilm (`npx openfilm`), HyperFrames Studio, Remotion Studio, Kino, ChatCut, Descript | Minutes from zero to a rendered file; commands; failures | Competitors need more than 15 minutes or fail on a clean machine |
| E2 Fine-edit after agent | Same | Time to change a headline, retime a scene, replace a music bed, fix a caption, without re-prompting | A hands-on edit takes more than 10 minutes in the free tools or requires code |
| E3 Revision cascade | Same | Change one sentence of narration: how many manual steps to get voice, captions and timing consistent | More than 3 manual steps |
| E4 Render reliability | OpenFilm, HyperFrames CLI, Remotion CLI/Lambda; our spike | 20 projects, three machines (macOS, Windows, Linux container): success rate, visual drift, missing fonts/media | Failure or silent difference rate worth paying to remove (set threshold in advance, for example more than 1 in 20) |
| E5 Brand reuse | Same | Make video 2 in the same brand: minutes and number of re-specified parameters | Video 2 takes more than 50 percent of video 1 time |
| E6 Review loop | Kino, HyperFrames review, Descript, Frame-style link | Time from "ready" to "approved" with 2 reviewers; comments to applied changes | No tool maps a comment to a precise change |
| E7 Handoff | OpenFilm exports (FCPXML, XMEML, CapCut draft), Premiere/Resolve import | Does the project open with editable layers? | Imports lose layers, text or timing |
| E8 Agent interface | Remote MCP vs skill+CLI for the same edits | Task success and token use per task | See H7 test in 5.4 |

Record screen captures, dates and versions, and put results in a new `COMPETITOR_TEST_LOG` (not part of this research set). Update `COMPETITOR_ANALYSIS.md` claims from UNVERIFIED to VERIFIED only from this log.

## 4. Prototype requirements for validation (not the MVP)

Build the **smallest thing that lets a real team do a real job**. Time boxes are not estimated here; scope is the control.

1. **Concierge prototype (week-zero style):** a human-operated pipeline: the customer sends an agent-made project (HyperFrames, OpenFilm or Remotion output). We render it in a pinned container, run an automated checklist (media present, fonts present, loudness, captions, safe areas, brand colours), and return the MP4, a pass/fail report and a diff against the last version. No UI, no accounts, no MCP.
2. **Brand profile as a JSON/YAML file** plus a one-page "recipe" document per recurring video type, applied by us manually at first.
3. **A read-only review page** with a share link and comment capture (can be a static page).
4. **Instrumentation:** log project count, versions, renders, failures, time-to-approved per customer.
5. **Only after** two or three teams complete repeat cycles: add a thin remote MCP in front of the same pipeline and run the H7 test.

What the prototype must NOT include: a timeline editor, a marketplace, storage plans, a payments UI beyond invoices. Those are what the later MVP builds if validation passes.

## 5. Usability experiments

### 5.1 Task-based tests (5 to 8 participants per round, moderated)
- Give a participant an agent-made project they have not seen and ask them to: change a headline, replace the music, fix one caption, apply a brand profile, and export to 9:16. Measure time on task, errors, assistance requests, and a post-task difficulty rating. Compare our prototype against their current tool.
- **First-click and navigation tests** on our UI sketches (four-pane layout: assets, viewer, inspector/chat, timeline) with a prototype built in a design tool.

### 5.2 Comprehension tests on the value proposition
- Show the validation report and ask participants to explain what happened and what to do next. Success if at least 80 percent identify the failing check and the fix.

### 5.3 Concurrency and trust tests
- Two people (and one agent) edit the same project. Do they understand which version is live, who changed what, and recover from a conflict? (The single-user merge model in OpenFilm is not adequate here, OPENFILM_TECHNICAL_AUDIT.md section 10 Q5.)

### 5.4 Agent-interface A/B test (H7)
- 10 identical edit tasks (retime scene, swap asset, apply brand, run validation, export) executed by Claude Code and Codex, arm A with a remote MCP, arm B with a skill plus CLI wrapper, on the same backend. Measure success rate, number of tool calls, tokens, time, and failure reasons (auth, timeouts, tool not exposed). Decision rule: ship MCP only if it beats skill+CLI on success rate or tokens by a pre-set margin, or if remote use cases (CI, other machines) cannot be served otherwise. This test addresses CU-50 to CU-53 and CP-04.

### 5.5 Design-review guard
- Before any public UI release, compare our screens with OpenFilm's official screenshot and style tokens (OPENFILM_TECHNICAL_AUDIT.md section 12) to confirm we did not reproduce its distinctive expression.

## 6. Success metrics

### 6.1 Interview phase (gates the prototype)
| Metric | Go threshold (proposed) | Evidence level |
|---|---|---|
| Interviewees who show 3 or more agent-made videos from the last 90 days | at least 8 of 15 | (d) |
| Interviewees describing a concrete render or revision incident in the last 60 days | at least 6 of 15 | (d) |
| Interviewees with budget authority who currently pay for 1 or more related tools | at least 5 of 15 | (d) |
| Interviewees who say a free first-party editor is sufficient (after the hands-on test) | at most 7 of 15 | (c) |
| Interviewees who send a real project | at least 6 of 15 | (c) |

### 6.2 Concierge phase (gates the MVP build)
| Metric | Go threshold (proposed) |
|---|---|
| Teams that complete 3 or more cycles in 6 weeks | at least 4 |
| Validation report finds a real defect the team did not catch | in at least half the cycles |
| Time-to-approved versus their baseline | at least 30 percent shorter, self-timed |
| Teams that submit a second, different video type | at least 3 |
| Teams that ask for the prototype to stay on after the pilot | at least 3 |

Thresholds are **starting proposals** with no empirical basis; the point is to fix them before data arrives.

## 7. Repeat-usage measurements

Measured in the concierge phase, then in product telemetry:

| Measure | Definition | Why |
|---|---|---|
| Weekly active projects | Distinct projects with at least one render, edit or review in a calendar week | Tests "why customers return every week" |
| Cadence | Median days between consecutive submissions per team; share of teams submitting at least 3 weeks of 4 | Shows a recurring production rhythm |
| Recipe reuse | Share of new videos that use an existing recipe or brand profile | Tests the "repeatable system" claim |
| Second-video speedup | (time to approval of video 2) / (video 1) for the same team and type | The direct value metric for recipes |
| Revision rounds | Median review rounds per video | Tests revision-cascade value |
| Teammate invites | Invited reviewers and editors per team | Shows team value, the paid unit |
| Week-4 and week-8 retention | Teams active in week 4 / 8 after their first submission | Needed before pricing |
| Failure catch rate | Validation failures caught before delivery per 100 renders | The core "guarantee" value |
| Substitute check | Share of submissions where the team also used a free tool for the same job | Reveals whether we replace or just shadow free tools |

## 8. Paid-pilot validation

Design (RECOMMENDATION): a **4 to 6 week paid pilot**, priced to be a real commitment, not a favour.

1. **Offer:** managed validation + brand system + review for up to N videos per week, white-glove onboarding, an agreed success measure (for example "all weekly changelog videos delivered with a passing report and approved within 24 hours").
2. **Price to test:** at least two price points across customers (for example a Team seat price of $29 and $50 per seat per month, the competitor-anchored range from BUSINESS_MODEL_AND_UNIT_ECONOMICS.md section 3, plus a flat pilot fee). Never discount below cost to produce a fake yes. A pilot given away free **does not** count as paid-pilot evidence.
3. **Commitment ladder (each rung is stronger evidence):** (i) books a second call and sends a real project; (ii) agrees to a written pilot scope and success measure; (iii) pays a deposit or the first month; (iv) renews or converts after the pilot; (v) refers a second team.
4. **Pre-sale option:** a landing page is not enough and the brief rejects "superficial landing page" outcomes. If used at all, it is only to route qualified buyers to a call and a deposit, never as proof of demand by sign-up count.
5. **Pilot exit survey** (after the money has moved): what you would have done without us, what would have to be true to cancel, what you would pay for next.
6. **Pricing experiment inside the pilot:** present price at the end of week 2 and observe objection types; do not ask "would you pay" hypothetically.

## 9. Decision rules and kill criteria

| Result | Decision |
|---|---|
| Interview thresholds met, at least 3 teams in paid pilots, at least 2 renew after week 6 | **GO** to the MVP described in `MVP_PRODUCT_REQUIREMENTS.md` |
| Interview thresholds met, but fewer than 3 pilots convert | **Narrow or pivot** (for example validation-as-a-service for one framework, or agency-only) and run one more cycle |
| Most interviewees say the free first-party editor is enough, or no budget owner exists | **NO-GO** for the cloud workspace; consider a free open-source adapter or a consulting-led wedge |
| Teams value only rendering | Reposition as a render-and-validate service (compete on price with Shotstack and HeyGen, a different, thinner business) |
| H7 shows skill+CLI equals MCP | Build the skill and CLI first; keep MCP thin |

## 10. How to establish demand before building the platform

1. 15 interviews with quotas (section 2); evidence log with quotes and dates.
2. Hands-on competitor tests (section 3) to remove the largest UNVERIFIED claims.
3. A render-reliability spike on 20 agent-made projects (also required by the architecture phase 0).
4. A concierge service for 3 to 6 teams with a paid pilot (section 8).
5. Only then build the MVP, and only the slice those teams used repeatedly.

## 11. Ethics and data handling
- Obtain consent for recordings; do not collect customer videos without a written agreement; store test projects in access-controlled storage; delete on request; disclose that we are building a competing product when asked.
- Do not scrape or message people in channels whose terms forbid it; Reddit, Discord and review sites were not accessible in this research (CUSTOMER_PROBLEM_RESEARCH.md section 0), so any use of them requires an approved route.
