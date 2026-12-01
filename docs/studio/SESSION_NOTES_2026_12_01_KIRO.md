# Kiro session notes, 2026-12-01 (working file)

Picked up from Codex, which stopped at its usage limit. HEAD is 5f5e87c, the same as origin/main.

## What Codex left uncommitted
- `apps/desktop/src/main/project-service.ts`:
  - a preview epoch, so a stale project never warms the renderer;
  - prewarm on HTML scene selection;
  - prewarm for `creative_scene:*` provenance;
  - timing fields `bindingLookup` / `sourceLookup` / `serviceTotal`.
- `apps/desktop/test/preview-prewarm.test.ts` (new, 9 cases).
- `apps/desktop/e2e-electron/preview-performance.spec.ts`: an opt-in benchmark (`LAYERSTAGE_PREVIEW_PROFILE=1`).
- Evidence in `C:/LayerStage/research/preview-2026-12-01/`: before.json, after.json, screenshots, release-audit.json.

## Plan, in order
1. Verify Codex's preview change: compare before.json and after.json, run the unit test and the desktop typecheck, then commit if they're good.
2. Remaining work from CONTINUE_NEXT_2026_12_01.md:
   - The installer lifecycle can't be tested safely on this machine without replacing the working install. Record it as blocked unless a VM is available.
   - Quality: the person wants better outputs, specialist agents inside LayerStage, posters, and editable results.
3. Check what exists for agents and skills (studio-skills.ts, quality-director.ts) and for posters. Fill the gaps.
4. Keep the handoff current and commit by file name.

## Progress
- [x] Preview change verified. The prewarm tests pass (9/9), and the node, web and e2e typechecks pass. For e2e, `electron-vite/node` types were added to `tsconfig.e2e.json`, because the new unit test imports project-service.ts.

### Matched preview measurement
Codex's opt-in benchmark ran 3 trials per mode, each in a fresh Electron profile on the same project copy (sha cc60bc6a…).

| First usable frame (ms) | before | after |
|---|---|---|
| Prewarm requested | 756, 678, 677 (median 678) | 1389, 549, 506 (median 549) |
| Cold renderer (opened 12.75 s earlier) | 482, 501, 493 (median 493) | 595, 581, 537 (median 581) |

- **Prewarm now works.** `windowSetup` fell from 79-88 ms to 1.5-2 ms. Before the fix, Studio scenes carry `creative_scene:*` provenance, which the old check didn't match, so they were never prewarmed.
- **Outlier.** The first "after" prewarm trial (1389 ms) spent 732 ms in `pageLoad`, which looks like first-run disk cache. The other two took 40 ms.
- **Cold path.** It didn't change in code (only the ~5 ms `bindingLookup` timing was added), yet the median rose by 88 ms, mostly `windowSetup` and `encode`. With 3 trials this can't be told apart from machine variance. Re-measure with more trials before claiming anything for the cold path.
- **Not reproduced.** The historical 0.86 → 1.34 s cold-preview change was not reproduced in these matched runs: cold stays around 0.5-0.6 s.
