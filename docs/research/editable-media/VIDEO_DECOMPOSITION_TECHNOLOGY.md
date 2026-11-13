# VIDEO DECOMPOSITION TECHNOLOGY

Report date: 2026-11-10. Retrieval date for every source: 2026-11-10. IDs (TE-xx, CM-xx, PS-xx) refer to SOURCE_REGISTER.md.
Labels: VERIFIED, ASSUMPTION, HYPOTHESIS, RECOMMENDATION, UNVERIFIED.
Scope: Case B, flat video (MP4, MOV, a clip from a generator). Research only. No model was run, so every quality or speed statement is either a vendor/README claim (labelled) or an ASSUMPTION.

## 0. Honest bottom line

1. **VERIFIED** The parts exist as separate open tools: promptable video segmentation and tracking (SAM 2.1 Apache-2.0, SAM 3 and 3.1 under the custom SAM License, Cutie MIT, XMem MIT), depth (Video-Depth-Anything), audio separation (Demucs MIT). Sources TE-01 to TE-06, TE-21, TE-22, TE-24.
2. **VERIFIED** The best known open **video inpainting** model, ProPainter, is under the **S-Lab License 1.0: non-commercial use only**; commercial use needs permission from its authors (TE-23). That blocks the "temporal background reconstruction" step for any commercial product unless a licence is obtained or a different model is used. Other video inpainters were not verified in this report (UNVERIFIED).
3. **VERIFIED** ProPainter memory is large: README table shows 28 GB fp32 or 19 GB fp16 for 50 frames at 1280x720, and out of memory at 80 frames in fp32 (TE-23). Long clips must be chunked.
4. **RECOMMENDATION** Treat video decomposition as **a few foreground objects over a mostly static or slowly moving background, for short shots**. Do not promise it for whole films, crowds, heavy motion blur, or camera moves with parallax.
5. **Never claim perfect reconstruction.** Hidden pixels in video are, like images, gone. Video adds a second problem: *temporal consistency*. An invented background must stay stable over time or it shimmers.

## 1. What a flat video loses

```
 time ->  t0      t1      t2      t3
 frame   [BG][A]  [BG][A]  [BG|A]  [BG][A]
              ^ A moves right, covers different background each frame

 Truth available:   A visible pixels per frame (maybe)
                    BG pixels where A is NOT, per frame
 Truth missing:     BG behind A at the moment A covers it
 But sometimes:     BG behind A at t0 is visible at t3 (A moved away)
                    => temporal background reconstruction can COPY real pixels
```

Key insight (**VERIFIED** as logic, **ASSUMPTION** on how often it holds): if the camera is static and the object moves, much of the hidden background is visible in *other frames*. Reconstructing from those frames recovers **real** pixels, not invented ones. That is more honest than image inpainting. If the object never moves, or the camera moves with it, the pixels are truly gone and must be invented, as in section 1 of IMAGE_DECOMPOSITION_TECHNOLOGY.md.

| Lost information | Recoverable? | How | Honest label |
|---|---|---|---|
| Background behind a moving object, camera static | Often, from other frames | Temporal median / propagation, video inpainting | AI Reconstructed (real pixels where propagated, invented elsewhere) |
| Background behind a static object | No, only invented | Image inpainting on one frame, propagated | AI Reconstructed (invented) |
| Camera motion | Estimated | Homography / optical flow fit | AI Reconstructed |
| Original cut points | Detectable | Scene detection | AI Reconstructed (usually correct on hard cuts, unreliable on dissolves) |
| Original text/title animation | Only the final look | OCR + text tracking per frame | Often Flattened; position track is AI Reconstructed |
| Original easing curves | Fitted from tracks | Curve fitting on positions | AI Reconstructed (approximation of a path, not the original keyframes) |
| Audio stems | Partially separated | Source separation | AI Reconstructed (artefacts) |
| Motion blur, rolling shutter, compression | Not separable | None | Flattened |

## 2. Pipeline

```
 flat video
     |
     v
 [1 Scene detection]  split into shots (hard cuts easy, dissolves hard)
     |
     v  per shot
 [2 Keyframe analysis]  run image pipeline on first/middle frame (objects, text, people)
     |
     v
 [3 Track]   SAM 2.1 / SAM 3 / Cutie / XMem: mask per frame per object ID
     |            |
     |            +-- occlusion and re-identification checks (confidence drops)
     v
 [4 Per-frame matting]  alpha for each tracked object, temporally smoothed
     |
     v
 [5 Background plate]  remove all tracked objects, reconstruct plate over time
     |                  (static camera: temporal fill; moving camera: flow-warp then fill)
     v
 [6 Text/face/character tracks]  OCR per N frames + track; face/character IDs (local only)
     |
     v
 [7 Motion export]  fit paths -> keyframes (position, scale, rotation, opacity); store raw track too
     |
     v
 [8 Audio]  Demucs stems (music/vocals/drums/bass/other), transcript (outside scope here)
     |
     v
 [9 Assemble scene graph on a timeline]  object = clip with alpha video/frames asset + keyframes
     |
     v
 [10 Verify]  recomposite, diff per frame, flag frames over threshold
```

## 3. Component survey (as of 2026-11-10)

### 3.1 Video object segmentation and tracking

| Model | Licence | State | Notes | Label, source |
|---|---|---|---|---|
| SAM 2 / 2.1 | Apache-2.0 | Repo push 2026-05-30, 20,126 stars | Prompt on one frame, propagate through video with memory. Permissive default | VERIFIED TE-01 |
| SAM 3 | Custom SAM License; HF gated manual; repo NOASSERTION | Repo push 2026-10-23, 12,253 stars | Text and exemplar prompts, detect, segment, track in video | VERIFIED TE-02, TE-04 |
| SAM 3.1 | Custom SAM License; gated manual | Created 2026-03-26 | Object Multiplex: shared-memory joint multi-object tracking, README says faster at same accuracy (vendor claim) | VERIFIED metadata; speed UNVERIFIED TE-04 |
| Cutie | MIT | Repo last push 2024-11-08, 1,131 stars | Semi-supervised VOS, needs first-frame mask (SAM can supply it). Not updated for a year | VERIFIED licence TE-22; weight licence UNVERIFIED |
| XMem | MIT | Repo last push 2024-11-15, 1,998 stars | Long-video VOS with memory. Older, similar caveats | VERIFIED licence TE-22; weight licence UNVERIFIED |
| Ultralytics YOLO11 trackers | AGPL-3.0 | Modified 2026-06-26 | Multi-object tracking (detection based); AGPL | VERIFIED TE-06; MOT use is ASSUMPTION |

**SAM licence in plain words**: SAM 1 and SAM 2 are Apache-2.0. SAM 3, SAM 3.1 and SAM-Audio use the SAM License (redistribution only under the same agreement, must acknowledge in published research, no reverse engineering, trade-control and weapon/military end-use bans). Gated weights need manual approval. Not legal advice, effect UNVERIFIED (TE-03).

**RECOMMENDATION** Baseline: SAM 2.1 (Apache-2.0, ungated) for tracking, with Cutie or XMem as optional second opinions. Multi-object tracking (MOT) in the sense of many people in a crowd is **not** verified for any of these here; SAM 3.1's Object Multiplex is the only one that claims joint multi-object tracking (vendor claim).

### 3.2 Shots, flow, depth

| Task | Tools | Verification status |
|---|---|---|
| Scene/shot detection | PySceneDetect or ffmpeg scene score | **UNVERIFIED**: not fetched in this report. Method is well known (ASSUMPTION): reliable on hard cuts, weak on fades and dissolves |
| Optical flow | RAFT family and others | **UNVERIFIED**: licence not fetched. Needed for camera motion and for propagating fills |
| Depth per frame | Video-Depth-Anything Small Apache-2.0, Large CC-BY-NC-4.0 (modified 2025-01-23); DA3 Small/Base Apache-2.0, Large/Giant CC-BY-NC-4.0 | VERIFIED TE-21. Use for layer order and parallax, not for recovering pixels |
| Camera tracking | Homography/feature matching (OpenCV) | UNVERIFIED here; ASSUMPTION works for planar or distant backgrounds |

### 3.3 Video inpainting and temporal background

| Model | Licence | Notes | Label, source |
|---|---|---|---|
| ProPainter | S-Lab License 1.0 (non-commercial; commercial needs permission) | Repo push 2026-10-27, 7,053 stars; 28 GB / 19 GB for 50 frames at 1280x720; sub-video chunking to cope; HF re-uploads exist (camenduru, shauray, ruffy369) with unknown terms | VERIFIED TE-23; re-upload terms UNVERIFIED |
| Other open video inpainters (E2FGVI, FuseFormer, diffusion-based, etc.) | Not fetched | Candidates exist but not checked in this report | **UNVERIFIED**. RECOMMENDATION: check licence and weights before choosing; this is a blocking research gap |
| Temporal median / copy-from-other-frames plate | Own code (OpenCV/numpy) | No model licence issue. Works only for static camera and moving object | ASSUMPTION; RECOMMENDATION to build first because it needs no model |
| Per-frame image inpainting (LaMa) + temporal smoothing | LaMa Apache-2.0 | Flicker risk because each frame is filled independently; mitigate by inpainting one reference frame and warping it | VERIFIED LaMa licence TE-10; flicker is ASSUMPTION |

**HYPOTHESIS** For most short product/social clips (static camera or gentle drift), "temporal median plate plus one LaMa-filled reference frame for never-visible holes" produces fewer flicker artefacts than running a heavy video inpainter, and avoids the ProPainter licence. Needs a test on 20 real clips.

### 3.4 Audio separation

| Tool | Licence | State | Notes | Source |
|---|---|---|---|---|
| Demucs (adefossez/demucs, maintained) | MIT | Push 2026-10-26, 3,525 stars; official repo facebookresearch/demucs is **archived** (last push 2024-04-24) | htdemucs default, htdemucs_ft fine-tuned; trained on MusDB + 800 songs, so it separates *music* stems (vocals, drums, bass, other), not speech vs. room noise vs. foley | VERIFIED TE-24 |
| SAM-Audio | SAM License, gated manual | Created 2025-12-12 | Prompted audio separation; quality untested | VERIFIED metadata TE-05 |

Weight licences for Demucs checkpoints were not separately checked: **UNVERIFIED**.

## 4. Per-operation feasibility ratings

Scale as in the image file: **A** reliable, **B** works with manual correction, **C** research grade or narrow domain, **D** not feasible. All **ASSUMPTION** from capabilities (no runs).

| # | Operation | Rating | Tools | Main failure | Mitigation |
|---|---|---|---|---|---|
| 1 | Shot/scene detection | A- cuts, C dissolves | PySceneDetect-class (UNVERIFIED) | Dissolves, flashes, fast motion | User-adjustable cut list |
| 2 | Single-object video segmentation | B+ | SAM 2.1, Cutie, XMem | Drift after long occlusion | Re-prompt frames, confidence view |
| 3 | Multi-object tracking | B (few objects), C (crowds) | SAM 3.1 claims joint tracking; SAM 2.1 per object | ID swaps, merges | Per-object re-seed |
| 4 | Alpha matte over time | B- | Video matting not verified here; per-frame matting + smoothing | Hair flicker, edge breathing | Temporal smoothing, feather |
| 5 | Occlusion handling | C | Memory trackers | Reappearance in new state | Mark track gaps explicitly |
| 6 | Optical flow / camera motion | B on static or gentle | Flow models (UNVERIFIED), homography | Parallax, fast motion | Declare camera-static shots |
| 7 | Depth per frame | B | Video-Depth-Anything | Flicker, thin structures | Smooth; use only for ordering |
| 8 | Background plate, static camera | B+ | Temporal fill | Object never moves | Fallback image inpaint |
| 9 | Background plate, moving camera | C | Flow warp + fill | Parallax, blur | Limit to short shots; mark low confidence |
| 10 | Video inpainting (generic) | B- quality, **licence-blocked** for commercial | ProPainter (non-commercial) | Licence, memory, blur on large holes | Own temporal fill; check other models |
| 11 | Text tracking (moving captions/titles) | B | OCR on keyframes + tracker | Motion blur, partial occlusion | Track box, re-OCR |
| 12 | Face/character tracking | B- | Segmentation tracker; identity re-ID not verified | Re-identification across cuts | Local only; no biometric identification (see risks) |
| 13 | Animation reconstruction (paths to keyframes) | B for translate/scale/rotate/opacity, C for deformation | Curve fitting on tracks | Fitted curve differs from original easing; non-rigid motion | Keep raw track as fallback |
| 14 | Objects become timeline elements | B | Alpha video or frame-sequence asset + keyframes | Seams on edges; background plate changes | Level 2 label per element |
| 15 | Audio source separation | B (music), C (speech/foley) | Demucs | Bleed, artefacts, music-only training | Keep original mix track |
| 16 | Preserve exact original timing/motion | B | Keep source frame mapping, never retime tracks | Rounding to project fps | Store source time per node |
| 17 | Temporal consistency of invented content | C | Reference-frame warp, video inpaint | Shimmer, drift | Flag; show side-by-side |
| 18 | Whole-film automatic decomposition | **D** | none | Cost, error accumulation | Do not promise |
| 19 | Recover original editable project | **D** | none | Information lost | Never claim |

## 5. Can detected objects become timeline elements? (answer)

**Yes, with caveats.** (**RECOMMENDATION**, design in UNIFIED_LAYER_ENGINE.md.)

```
 TRACK (per object)                    TIMELINE ELEMENT
 +----------------------------+        +----------------------------------+
 | object_id: obj_07          |        | id: el_obj_07, type: video-cutout|
 | frames: 120..310           |  --->  | timing: start 4.0s, dur 6.33s    |
 | masks/alpha per frame      |        | asset: cutouts/obj_07/%04d.png   |
 | bbox/centre per frame      |        |   or alpha WebM (VP9 alpha)      |
 | confidence per frame       |        | animation: keyframes (fitted)    |
 +----------------------------+        |   + raw track kept as fallback   |
                                       | provenance: model, version, conf |
                                       | level: 2 (AI Reconstructed)      |
                                       +----------------------------------+
```

Properties that make it work: (1) element timing equals the object's visible frame range; (2) the cut-out pixels keep their original motion inside the object (a walking person's limbs move because the pixels are the original frames), so only the *whole-object* path becomes editable keyframes; (3) the background becomes its own plate element behind it. What you can **not** do: change the person's pose, re-time the walk without changing the whole clip's speed, or move the object far from where it was without lighting mismatch.

**ASSUMPTION** that alpha WebM (VP9 with alpha) or PNG sequences are acceptable storage; browser support for alpha video playback is not verified here (the prior study's caniuse scratch exists but is not cited). Use PNG sequence or alpha WebM only after a playback test. UNVERIFIED.

## 6. Preserving motion, timing and consistency

1. **RECOMMENDATION** Keep a **source time map** per element: `source_in`, `source_out`, `speed`, so the element always traces to original frames. OpenFilm expresses this as `#t=in,out` plus `speed` (TE-25).
2. **RECOMMENDATION** Store tracks at source frame rate, and fit keyframes with a recorded **fit error**. Never discard the raw track; the user can revert from fitted keyframes to raw.
3. **RECOMMENDATION** Process in chunks with overlap (ProPainter itself needs sub-video chunks, TE-23); blend overlaps; flag seams.
4. **RECOMMENDATION** Determinism: run models with fixed seeds, record versions, so a re-run yields the same project. Still not bit exact on GPUs (ASSUMPTION).
5. **VERIFIED** OpenFilm requires "a frame is a function of t" (TE-25). Cut-outs as video or image-sequence assets satisfy this if sought by `currentTime`; per-frame decode seeking cost is not measured here.

## 7. Risks

| Risk | Likelihood | Impact | Evidence | Mitigation |
|---|---|---|---|---|
| ProPainter non-commercial licence | Certain if used commercially | Legal block | TE-23 | Own temporal fill; check other models; seek permission |
| Unverified alternatives (flow, other inpainters, scene detection) | Certain (not researched) | Plan relies on assumptions | This report | Follow-up licence/model check before build |
| Temporal flicker of invented background | High | Looks broken in motion | Method behaviour, ASSUMPTION | Reference-frame warping; show review UI |
| Tracker drift or ID swap | High over long shots | Wrong object in layer | General knowledge, ASSUMPTION | Confidence, re-prompt UI |
| Compute cost and memory | High | 19 to 28 GB for 50 frames of 720p inpainting (TE-23) | TE-23 | Chunk, lower res, preview first |
| Gated SAM 3 weights | Medium | Setup friction | TE-02 | Default to SAM 2.1 |
| Privacy: face/character tracking | Medium | Legal and ethical | ASSUMPTION | Local processing; no identity recognition of private persons |
| Copyright of source footage | Medium | User responsibility | ASSUMPTION | Terms of use; no claim of rights |
| Demucs music bias | Medium | Poor speech/foley separation | TE-24 | Keep original mix; label |
| Overpromising | High | Reputational | Competitor claims, see COMPETITOR_MAP.md | Level labels; "AI Reconstructed" language |

## 8. Recommendation for a first video build

1. **RECOMMENDATION** Scope v1 to *short shots, static or gentle camera, 1 to 5 salient objects, user clicks to select*. SAM 2.1 tracking, temporal median plate, LaMa reference fill, fitted position/scale/rotate/opacity keyframes, raw track retained.
2. **RECOMMENDATION** Before committing, check licences and weights for flow, shot detection, other video inpainters and video matting (UNVERIFIED gaps listed in section 3).
3. **RECOMMENDATION** Test on 20 real clips; measure recomposition error per frame, flicker score, user minutes to fix. Without it ratings stay ASSUMPTION.
4. **UNVERIFIED** Whether any customer needs video decomposition vs. generating structured projects in the first place (Case A, see STRUCTURED_EDITABLE_GENERATION.md). The cheaper path to editability is not to flatten at all.

## 9. Source index

TE-01 to TE-06, TE-10, TE-21 to TE-25 and CM-13 in SOURCE_REGISTER.md. Retrieval date 2026-11-10.
