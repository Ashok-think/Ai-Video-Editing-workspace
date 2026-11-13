# Recommended MVP and Product Requirements (Part 14)

Project Nebula. Written 2026-11-09 (target date 2026-11-10). Source ids are in `SOURCE_REGISTER.md`. This is a requirements document for a build that should start **only if** the gates in `CUSTOMER_VALIDATION_PLAN.md` section 9 are passed. No product code was written for this research.

Labels: **VERIFIED**, **ASSUMPTION**, **HYPOTHESIS**, **RECOMMENDATION**, **UNVERIFIED** as in the other reports. Everything in this document is a **RECOMMENDATION** unless it cites a source.

## 0. The smallest product that solves one meaningful recurring problem

**Problem chosen:** *"My agent-made videos render wrongly or inconsistently, I find out late, and every release or campaign I redo the same brand work."* This combines the best-evidenced problem (render failures and silent wrong output, CUSTOMER_PROBLEM_RESEARCH.md problem 3, many independent items) with the best-fit recurring one (style and brand reuse, problem 5) and the one with no precise competitor claim (revision cascades, problem 2) as a later step.

**MVP in one sentence (working name "Nebula Finish"):** a hosted service that takes an agent-made video project (HyperFrames or OpenFilm folder; others later), applies the team's **brand profile and recipe**, renders it in a **pinned, sandboxed environment**, runs an **automated validation report** (pass/fail with the precise failing check), and lets a teammate **review and approve** it through a link, all callable from the team's own agent through a **skill + CLI first, thin remote MCP second**.

**Why this slice and not an "AI video editor":**
- It does not compete head-on with free editors (OpenFilm Studio, HyperFrames Studio, Remotion tooling). It sits **after** the agent has produced a project and **before** delivery.
- It is the only slice where a hosted service has an unarguable advantage over a local folder: a shared pinned environment, shared brand state and shared review (OPENFILM_TECHNICAL_AUDIT.md section 10 Q3 to Q5).
- Its infrastructure cost is small (BUSINESS_MODEL_AND_UNIT_ECONOMICS.md section 4), so the risk is demand, which the validation plan tests.
- It avoids the build-heavy parts with the least differentiation: a full timeline editor, real-time collaboration and a marketplace.

**Honest caveat (HYPOTHESIS):** "validation and brand" may be perceived as a feature of the framework owners, not as a product. HyperFrames already offers hosted MCP, cloud exports and a review feature in progress (CP-09, CP-10). If interviews show teams treat validation as a nice-to-have, the MVP is a feature, not a business.

## 1. Core user journey

Primary persona (HYPOTHESIS from CUSTOMER_PROBLEM_RESEARCH.md section 4): a developer-marketing lead or small agency producing a recurring video type (weekly changelog, product-launch cut, explainer series) with Claude Code or Codex.

1. **Install (once):** the user adds the Nebula skill and CLI (`npx` package, name TBD, see executive summary appendix) to their agent, or connects the remote MCP endpoint (OAuth). First authentication links the agent to a team workspace. Subscription logins are never stored; only our own OAuth tokens (MCP_INTEGRATION_RESEARCH.md).
2. **Create a brand profile (once per brand):** upload logos and fonts, set colours, caption style, loudness target, safe areas, music beds. Stored as a versioned profile. A starter template is offered.
3. **Make the video with the agent (as today):** the agent writes the project locally (or in a Nebula workspace) following the **agent contract** (stable ids, seekable time, declared editable surfaces; VIDEO_FORMAT_COMPATIBILITY.md section 6).
4. **Submit:** `nebula submit` (or the MCP tool `start_render`) uploads the project; the service classifies it (capability tier T0 to T3, VIDEO_FORMAT_COMPATIBILITY.md section 4), applies the brand profile and recipe, and enqueues a job. The job runs in a sandbox with no ambient credentials and no network egress (SECURITY_AND_INFRASTRUCTURE.md).
5. **Validate:** the report lists checks: assets present, fonts embedded, text overflow, safe areas, brand colours, caption presence and sync, loudness (LUFS) and true peak, resolution/fps/codec, duration, black frames, frozen frames, determinism probe (two renders compared within a tolerance). Each failure names the element and the fix; the agent can read the report as structured data and repair the project.
6. **Preview and review:** reviewers open a link, watch the render, comment at timecodes, and approve or request changes. Comments are available to the agent as a task list.
7. **Revise:** the agent resubmits; the service shows a **diff** (what changed visually and in the report) and keeps history.
8. **Deliver:** signed download of MP4 plus the **editable project bundle** (not only the flat video) and the report. Export of the project bundle is part of the promise, to avoid lock-in.
9. **Repeat:** next week's video starts from the **recipe** ("weekly changelog") and the brand profile. The value metric is the speed of video 2 versus video 1.

## 2. Required features (MVP)

| # | Feature | Detail | Why (evidence) |
|---|---|---|---|
| M1 | Workspace, users, roles | Team, owner/editor/reviewer roles; magic link or OAuth login (the choice of IdP is **UNVERIFIED**, not researched) | Teams are the paid unit (BUSINESS_MODEL section 7) |
| M2 | Project ingest | Upload a folder/zip of a HyperFrames or OpenFilm project; safe unzip, type sniffing, size limits, malware scan | SECURITY_AND_INFRASTRUCTURE.md (Zip Slip SE-02, file upload SE-01) |
| M3 | Classification | Detect project dialect and capability tier; report what the service can and cannot know | VIDEO_FORMAT_COMPATIBILITY.md section 4 |
| M4 | Pinned render plane | `RenderEngine` interface, first implementation HyperFrames engine (Apache-2.0) in an isolated worker; pinned Chromium and FFmpeg image; chunked/retry; job states | TECHNICAL_ARCHITECTURE.md section 0 (FM-08, FM-10); render failures (CU-20 to 31) |
| M5 | Validation report | The checks in journey step 5; JSON schema plus human view; stable check ids | Silent bad output is problem 3; OpenFilm's `look` and `--loudness` show a smaller local version (OF-10, CU-35 to 37) |
| M6 | Brand profile and recipe v0 | Versioned JSON/YAML: colours, fonts, logo placements, caption style, loudness target, safe areas, sound beds; recipe = parameterised project template + checklist | CREATIVE_SYSTEM_RESEARCH.md; problem 5 |
| M7 | Review links | Share link, timecoded comments, approve/request changes, audit trail | Problem 9; Kino has this (CP-35), so keep the first version minimal |
| M8 | History and diff | Immutable revisions per submission; before/after render comparison | Problem 2 groundwork |
| M9 | Agent interfaces | (a) Skill + CLI (b) thin remote MCP exposing 6 to 8 tools | MCP_INTEGRATION_RESEARCH.md; Remotion retired its hosted MCP (CP-04) |
| M10 | Storage and exports | Object storage with quarantine/library/exports; signed URLs; editable bundle export | TECHNICAL_ARCHITECTURE.md; R2 pricing (AR-02) |
| M11 | Billing and metering | Subscription seats plus render-minute pool and overage; usage ledger; invoices | BUSINESS_MODEL section 5 |
| M12 | Observability and abuse controls | Per-tenant quotas, job time/memory caps, kill switch, logs without customer media | SECURITY_AND_INFRASTRUCTURE.md |

### Thin MCP tool set (RECOMMENDATION; names illustrative)
`list_projects`, `create_project_from_upload` (returns a signed upload URL), `start_render` (returns `job_id`), `get_job`, `get_validation_report`, `apply_brand_profile`, `list_recipes`, `get_review_comments`. All long operations use the **job-handle pattern** (MCP_INTEGRATION_RESEARCH.md bottom line 3) and every mutating call takes an idempotency key (clients re-issue lost calls under the 2026-07-28 revision, MC-02). Authentication follows MC-03 (OAuth 2.1 resource server, RFC 9728 metadata, audience-bound tokens). Tool descriptions must fit within Codex's server-instruction budget (first 512 characters are read, MC-13).

## 3. Features to exclude from the MVP (and why)

| Excluded | Reason |
|---|---|
| A full multi-track timeline editor | OpenFilm's timeline alone is 5,092 lines and it is a moving free competitor (OF-31, OPENFILM_TECHNICAL_AUDIT.md); HyperFrames Studio and Remotion work are first-party. Offer a **minimal editor**: text and timing edits only on elements the contract declares editable, in V1 |
| Real-time multi-user editing (CRDT) | Not needed while agents act through ops and humans review; revisit if V1 interviews show concurrent human editing (TECHNICAL_ARCHITECTURE.md section 3) |
| AI video/image/voice generation | Not our problem; BYOK or links; avoids provider cost and risk (BUSINESS_MODEL section 5) |
| A hosted chat agent | Token cost and the Remotion lesson (CP-04); the user's own agent does this |
| Marketplace for recipes or templates | Needs liquidity; premium templates have little standalone value while CC0 libraries exist (OF-27) |
| Enterprise features (SSO, SCIM, custom retention, data residency) | No evidence of demand; costly; revisit after pilots |
| Remotion adapter | Licence and per-render fee (FM-25); the format is code-structured; later, priced pass-through |
| Premiere, Resolve, CapCut export beyond what the engine already gives | Medium evidence (CU-45 to 47), high effort; V1 at earliest |
| Mobile apps, desktop companion | Not needed for the journey |
| Publishing integrations (YouTube, TikTok) | Not the recurring pain |
| Public landing-page-driven self-serve free plan | Free tiers attract abuse (arbitrary code); start with invited teams |

## 4. Technology stack (RECOMMENDATION; details and options in TECHNICAL_ARCHITECTURE.md)

| Layer | Choice | Notes |
|---|---|---|
| Web app | React 19, TypeScript, Vite | Same ecosystem as the engines we integrate (VERIFIED for OpenFilm: React 19/Vite/Tailwind 4) |
| API | TypeScript (Node) or Go, REST + WebSocket events | Language choice is a team-skill ASSUMPTION |
| MCP server | Official TypeScript SDK (version and fitness for 2026-07-28 **UNVERIFIED**), stateless Streamable HTTP | MC-01, MC-02, MC-04 |
| Database | PostgreSQL (tenants, projects, revisions, jobs, audit), row-level security | Postgres-backed job queue first |
| Object storage | Cloudflare R2 (S3-compatible, free egress) | AR-02; compare S3 (BM-03, BM-04) |
| Render workers | Containers on a managed platform (Fargate or similar) with gVisor/Firecracker isolation as the security review dictates; HyperFrames engine, headless Chromium, FFmpeg | Cost per minute about $0.007 at r=2 (BUSINESS_MODEL 4.2); isolation adds cost that is **not modelled** |
| Auth | OAuth 2.1 authorization server supporting CIMD/DCR/static clients; hosted IdP for human login (choice **UNVERIFIED**) | MC-03 |
| Payments | Stripe subscriptions and metered usage | BM-09 (fee), product features not researched |
| Distribution | Skill (`SKILL.md`), npm CLI, Claude/Codex/Cursor/Gemini plugin packaging | MC-14 to MC-22, MC-25 |
| CI/testing | Contract tests per engine, golden-frame comparison, load/failure injection | Section 8 |

## 5. Architecture (MVP slice of the reference architecture)

```
Agent (Codex, Claude Code, Cursor, ...)          Browser (reviewers, admins)
   |  skill + CLI | remote MCP (OAuth 2.1)             |
   v                                                   v
 API gateway (TLS, rate limits, auth) ---------> Web app + REST/WS API
        |                                              |
        v                                              v
  Nebula core: Project service (revisions, diff) | Asset service | Profile/Recipe service | Report service
        |                         |                        |
   PostgreSQL            Object storage (R2)        Job queue (Postgres)
                                                      |
                                    Sandboxed workers: ingest/scan -> classify -> RenderEngine(HyperFrames) -> analyse (LUFS, frames) -> report
```
Key rules: a project is untrusted code; workers have no ambient credentials and no egress; the preview origin is separate and cookieless; exports and reports are served by signed URL; tenancy via `tenant_id` and row-level security (SECURITY_AND_INFRASTRUCTURE.md, TECHNICAL_ARCHITECTURE.md section 2). The canonical **Nebula Project Model** begins as a thin envelope (ids, assets, tier, profile reference, revision) around the original project files; the full model arrives with the V1 editor (VIDEO_FORMAT_COMPATIBILITY.md section 7).

## 6. Implementation priorities and development dependencies

### 6.1 Priority order (sequencing only; **no time estimates are given**, because none could be evidenced)
1. **Spike (P0):** render 20 agent-made projects from three agents through the HyperFrames engine in a sandbox on three machine types; record success rate, seconds per output second (replaces assumption A1), determinism; confirm the licence reading with counsel.
2. **Pipeline (P1):** ingest, classify, render, report, storage. CLI first.
3. **Profile and recipe v0 (P2).**
4. **Review and history (P3).**
5. **Remote MCP and skill packaging (P4).** Run the H7 A/B test (CUSTOMER_VALIDATION_PLAN.md 5.4).
6. **Billing and metering (P5).**
7. **Hardening (P6):** abuse controls, quota, incident drills.

### 6.2 Dependencies
| Dependency | Status | Risk |
|---|---|---|
| HyperFrames engine (Apache-2.0, pre-1.0, 0.9.26 on 2026-11-09) | VERIFIED existence (FM-08, FM-11); per-package `license` fields absent, repo licence Apache-2.0 | Upstream churn; owned by HeyGen, a competitor (CP-09); mitigate with the `RenderEngine` interface and pinned versions |
| `HeadlessExperimental.beginFrame` / `chrome-headless-shell` | VERIFIED used by the engine (FM-11) | Experimental Chrome API (ASSUMPTION about stability) |
| FFmpeg | GPL/LGPL implications for distribution **UNVERIFIED** | Server-side use differs from distribution; counsel |
| OpenFilm format | MIT; draft 0.1 (OF-03, OPENFILM_TECHNICAL_AUDIT.md) | Format churn; name/trademark limits (OF-05) |
| MCP client behaviour | Documented, not tested (MCP_INTEGRATION_RESEARCH.md) | Per-client quirks; review lead times unknown |
| Cloud account, domain, Stripe, OAuth provider | Not researched beyond fees | Setup cost |
| Counsel for licences, privacy, terms | Required | Not legal advice anywhere in this research |

## 7. Major technical risks

| Risk | Likelihood / impact (RECOMMENDATION-level) | Mitigation |
|---|---|---|
| Arbitrary HTML/JS execution escapes the sandbox, exfiltrates data or mines crypto | Medium / Severe | Micro-VM/gVisor, no egress, CPU/time caps, separate origin, per-tenant keys, abuse detection (SECURITY_AND_INFRASTRUCTURE.md) |
| Non-deterministic renders make the "guarantee" untrue | High / High | Determinism probe; tolerance thresholds; clear report wording; OpenFilm SPEC itself admits equality only within tolerance |
| Render time is much higher than assumed (r > 4) | Medium / Medium | Spike measures r; chunked rendering; GPU or higher CPU; by the section 4.4 arithmetic the Daily profile at r=15 would cost about $6.7 compute (about 78 percent gross margin on $39), so r alone is unlikely to break margins, but 4K and long-form multipliers can |
| Upstream engine changes break us | High / Medium | Pinned versions, contract tests, two engines eventually |
| Validation false positives/negatives destroy trust | Medium / High | Conservative checks first, human-readable evidence frames, opt-out per check |
| Generic importers fail across formats | High / Medium | Tiered capability; start with two formats; never promise editability beyond the declared surface |
| Agents ignore or misuse the tools | High / Medium | Skill + CLI first; small tool set; structured errors; task descriptions that fit instruction budgets (MC-13) |
| Security and cost abuse via free usage | High / Medium | Invite-only; quotas; payment-verified tiers |
| Free competitors close the gap | High / Severe | Speed of learning, focus on team governance, neutral multi-framework stance |
| Legal: licences (FFmpeg, Chromium, fonts), names, user content | Medium / High | Counsel; licence scan; clear terms |

## 8. Testing plan

1. **Contract tests** for each adapter and the `RenderEngine` interface using a corpus of at least 20 real agent-made projects (the same corpus as the spike), versioned and anonymised.
2. **Golden-frame tests:** render fixed frames and compare with tolerance (SSIM or similar; threshold set from the determinism probe).
3. **Validation-rule tests:** each check has pass and fail fixtures including fonts missing, media missing, clipped audio, silent track, text overflow, black frames.
4. **Security tests:** zip bomb, Zip Slip, path traversal, SSRF from HTML, DNS rebinding, huge media, fork bombs, infinite loops (SE-01 to SE-05); a review before launch by someone independent of the authors.
5. **MCP conformance:** against 2025-11-25 and 2026-07-28 behaviours; client matrix manually exercised with Claude Code, Codex, Cursor, Gemini CLI/Antigravity, Copilot (MC-13 to MC-40). Record results as VERIFIED only after running.
6. **Load and failure injection:** worker kill mid-render, resumption, duplicate submissions (idempotency), queue backlog.
7. **Usability tests** per CUSTOMER_VALIDATION_PLAN.md section 5.
8. **Cost telemetry:** compute seconds per output second, storage growth, retries; alerts on margin drift.

## 9. Success criteria

| Level | Criterion |
|---|---|
| Technical | At least 95 percent of the spike corpus renders without manual intervention; determinism probe passes within tolerance on at least 90 percent; mean r measured (replaces assumption); security review has no unresolved high findings |
| Product | At least 4 teams produce 3 or more videos each in 6 weeks; validation reports find real defects in at least half of the cycles; median time-to-approval at least 30 percent shorter than their baseline |
| Commercial | At least 3 teams pay for 3 consecutive months at a price at or above the base plan ($29 per seat or the pilot flat fee equivalent); logo retention at week 8 at least 70 percent; gross margin at least 80 percent measured |
| Agent | MCP vs skill+CLI A/B test reported; at least 2 agent clients complete the full journey unaided |

All thresholds are proposals; their purpose is to be set before the data arrives.

## 10. Roadmap: MVP, Version 1, Version 2, long-term platform

| Stage | Scope | Gate to enter |
|---|---|---|
| **MVP** | The journey in section 1: ingest (HyperFrames, OpenFilm), pinned render, validation report, brand profile and recipe v0, review links, history and diff, skill + CLI, thin MCP, billing, editable-bundle export | Validation plan passed: at least 3 paid pilots converting |
| **Version 1** | Minimal browser editor for declared editable surfaces (text, timing, replace asset, apply profile); revision-cascade linking of narration, captions and timing (problem 2); Nebula Project Model v1 with stable ids; sound library and loudness assistant; second and third export presets (9:16, 1:1, 16:9 variants); Claude, Codex, Cursor, Gemini plugin listings; roles and comment threads | At least 10 paying teams and retained usage; interviews confirm editing demand |
| **Version 2** | More adapters (Lottie, plain HTML/WAAPI, flat video with limited editing, Remotion pass-through); NLE handoff (FCPXML/XMEML, CapCut draft) where evidenced; live co-editing if needed; bulk variants/localisation; API for CI; SSO for early enterprise asks; template packs | Evidence of demand for each item; adapter tests |
| **Long-term platform** | Recipe marketplace; org-wide brand governance and approvals; audit/retention controls; enterprise tenancy; partner ecosystem; optional managed generation credits; possibly an own render engine | Only after repeatable revenue; marketplace needs liquidity |

## 11. Open questions (UNVERIFIED)
- Does the service's value hold when the framework owners add hosted validation and review? (Watch HyperFrames and Kino release notes monthly.)
- Which paying segment exists for this slice? (The validation plan decides.)
- Real render speed, determinism and cost per minute (spike).
- Legal effect of per-package licence omissions in `@hyperframes/*`, FFmpeg build licensing, and OpenFilm trademark limits for adapters that mention its name.
