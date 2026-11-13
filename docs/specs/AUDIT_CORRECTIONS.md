# Status of the audit corrections C1 to C12

Source: [../research/INDEPENDENT_AUDIT.md](../research/INDEPENDENT_AUDIT.md), section 3. The original research documents in `docs/research/` are kept unchanged; corrected specifications live in `docs/specs/`.

| # | Finding | Status | What changed | Where it is proven |
|---|---|---|---|---|
| C1 | Schema could not hold a still and a video in one project | **Fixed** | `compositions[]` with per-composition kind, stage, fps and duration; project-level `variables`, `tokens`, `assets`; `component_id` distinct from `node_id` | `PROJECT_FORMAT.md`; `patch.test.ts` cross-media tests; e2e test 3 and 4 |
| C2 | One editability badge mixes container and content | **Fixed** | `computeEditability` returns `container`, `inner_content` and per-property levels; UI shows two badges per layer | `editability.ts`; `evaluate.test.ts`; e2e test 1 |
| C3 | MVP not minimal | **Followed** | Built only the thin vertical slice: schema, two compositions, text/image/rect, PNG + MP4, undo, stdio MCP. No decomposition, no OpenFilm import, no style catalogue | This repository |
| C4 | H.264 path not demonstrated | **Partly fixed** | H.264 export works and is tested, but only with libx264 in a GPL dev build. Each export records the FFmpeg build and licence. A distributable encoder path is not chosen yet | `ENCODING_AND_LICENSING.md`; `export.test.ts` |
| C5 | Code islands execute untrusted code | **Fixed for v1** | No code nodes exist; strict schema rejects scripts; paths confined; renderer sandboxed; rules written for future importers | `SECURITY.md`; `validate.test.ts`; `store.test.ts` |
| C6 | Millisecond seconds drift | **Fixed** | Integer ticks (705,600,000 per second), exact for NTSC and 44.1/48 kHz; frame-aligned durations; determinism checked on decoded frame hashes | `time.ts`; `time.test.ts`; `export.test.ts` |
| C7 | Validation study thresholds biased and inconsistent | **Spec corrected** | New sampling and gate rules | `VALIDATION_STUDY_CORRECTIONS.md` |
| C8 | MCP auth stated as mandatory OAuth | **Fixed** | stdio first; HTTP deferred; serves 2026-07-28 and 2025-era clients | `SECURITY.md`; `mcp.test.ts` |
| C9 | Hardware targets unsupported | **Partly measured** | Real timings and memory for this prototype on one server; no 8 GB laptop yet; no models used, so model-pack figures still unmeasured | `../POC_RESULTS.md` |
| C10 | Uniqueness claims provisional | **Unchanged, acknowledged** | Nothing in this repository claims "first". Competitive comparison remains a validation task | `../POC_RESULTS.md` next steps |
| C11 | Interchange is a promise until round-trip tests | **Not started** | No importers or exporters to OpenFilm, Remotion, HyperFrames, PSD or ORA yet | |
| C12 | Legal and business caveats | **Acknowledged** | Licence notes per component; no name, domain or trademark decisions; no licence chosen for this code | `THIRD_PARTY_NOTICES.md`, `ENCODING_AND_LICENSING.md` |
