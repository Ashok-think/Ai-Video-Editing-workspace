# Validation study corrections (audit correction C7)

This replaces the recruitment and gate rules in `docs/research/editable-media/CUSTOMER_VALIDATION_PLAN.md`. The interview questions and task designs there remain usable.

## What was wrong

1. Gate G1 was evaluated "after the first 12 interviews" but its threshold was written out of 18.
2. Screener S4 required at least 10 of 18 recruits who already say they need element-level editing, and G1 then asked whether 10 of 18 report that need. The sample was built to pass the gate.
3. G4 (willingness to pay) used 12 professionals, but quotas guaranteed only 6.
4. Stated prices were treated as willingness to pay.

## Corrected sampling

Recruit **18** people in two pre-registered strata, screened on **behaviour** (what they made in the last 30 days), not on whether they agree with the problem:

| Stratum | n | Screen |
|---|---|---|
| E: exposed | 12 | Shipped at least 3 pieces of AI-generated image or video content in the last 30 days, at least 6 of the 12 paid for that work (freelance, agency or in-house) |
| N: adjacent | 6 | Ships the same kinds of content, mostly without AI generation |

The screener does **not** ask whether they want element-level editing. That is measured in the interview.

If G4 is to use professionals only, recruit **12 paid professionals** explicitly (6 inside E plus 6 more), so n = 24 in total, and report G4 out of 12.

## Corrected gates

Every gate is evaluated **only after its full denominator is collected**. Thresholds are fixed before the first interview and reported as counts with the denominator, never as prevalence.

| Gate | Evidence | Denominator | Pass | Fail |
|---|---|---|---|---|
| G1 problem | Participant shows a real example from the last 30 days where they redid or abandoned a piece because one element could not be changed, and states the time lost | 18 (all) | ≥ 9 of 18, including ≥ 7 of 12 in stratum E | ≤ 4 of 18 |
| G2 alternatives | After trying Canva Magic Layers (where available), Kokon or Scumble, and OpenFilm or HyperFrames on their own example, the participant still names an unmet need | 12 (stratum E) | ≥ 6 of 12 | ≤ 3 of 12 |
| G3 advantage | Same task on the prototype versus the participant's own workflow: faster with no more errors | 12 task sessions | ≥ 7 of 12 and median time saving ≥ 30 % | ≤ 4 of 12 |
| G4 payment | **Behaviour**: paid pilot, pre-order or signed letter with a price; stated price alone does not count | 12 paid professionals | ≥ 3 of 12 commit money | 0 of 12 |
| G5 repeat use | Diary or telemetry over 14 days | 6 diary participants | ≥ 3 of 6 use it in at least 2 separate weeks for real work | ≤ 1 of 6 |

Between pass and fail the result is "validate further".

## Rules

- Do not stop early because a gate already looks passed.
- Report every participant, including ones who were not a fit.
- Separate interviewer and analyst where possible; code the transcripts against the rules above before looking at totals.
- Survey enthusiasm, sign-ups, waitlists and stated prices are reported but never count toward G4.
