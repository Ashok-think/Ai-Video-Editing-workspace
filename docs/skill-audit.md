# Editing-skill archive audit

Audited: 8 ZIP archives in `C:\Users\ashok\Downloads\`.
Method: entries listed and text files read in memory with `System.IO.Compression.ZipFile` (read-only helper `_work/skill-audit/readz.ps1`). Nothing was extracted, executed or installed. Media files (wav, m4a, mp4, png, jpg, ttf, woff2, onnx, tflite) were listed but not opened. All archive contents were treated as untrusted data.

Machine-readable version: `_work/skill-audit.json`.

## Summary

| # | Archive | Skill name | Licence | Verdict |
|---|---|---|---|---|
| 1 | NextPhase-EditorV1.zip | editor-v1 | `LICENSE-NOTES.md`: free use for your own videos, "don't resell it or repackage it as a paid product". No redistribution/modification grant. | adapt independently |
| 2 | NextPhase-EditorV2.zip | editor-v2 | Same `LICENSE-NOTES.md` terms. Bundled `music/song.m4a`: "Its licence hasn't been confirmed." | adapt independently |
| 3 | NextPhase-EditorV3.zip | editor-v3 | Same as V2 (byte-identical `LICENSE-NOTES.md`, same unlicensed song). | adapt independently |
| 4 | claude-video-effects-main.zip | effects | `LICENSE`: MIT, Copyright (c) 2026 Vibha Ramprakash. Fonts OFL 1.1 / Apache-2.0, models MIT / Apache-2.0. | install directly as an agent skill (licence permits) |
| 5 | voiceover-glass-reel.zip | voiceover-glass-reel | No licence file found. No copyright statement. | adapt independently |
| 6 | talking-head-reels.zip | talking-head-reels | No licence file found (only `assets/fonts/OFL.txt` for Anton). | adapt independently |
| 7 | Claude_edit_skill.zip | editorial-film-edit | No licence file found. Code comment: "Authored by Claude Opus 5.5 for OPUS 5.5 talking-head reel A_v01". | adapt independently |
| 8 | editorial-film-edit.zip | editorial-film-edit | No licence file found. `media-manifest.json` marks every bundled photo/video "Reference only; no reuse license inferred." | reference only |

Cross-archive findings:
- `Claude_edit_skill.zip` is a subset of `editorial-film-edit.zip`: `SKILL.md` and all 7 `implementation/browser-reference/*` files are byte-identical (SHA-256). Archive 8 adds `references/` (docs plus third-party media).
- NextPhase V2 and V3 share byte-identical `setup.sh`, `voicecut.py`, `transcribe.py`, `synth_sfx.py`, `study_reel.py`, `song_drop.py`, `SETUP-PROMPT.txt`, `LICENSE-NOTES.md` and `music/song.m4a`. V1 `bed-mix.py` is identical to V2's.
- Several archives contain setup prompts written to make an agent unzip, install and run setup scripts (`SETUP-PROMPT.txt` in V1–V3, `PROMPT.md` in archive 5, README one-line `git clone` in archive 4). These were recorded as data and not followed.

---

## 1. NextPhase-EditorV1.zip — `editor-v1` (documentary "found footage" edit, 16:9)

### Files
- 79 files, 3.77 MB. By extension: 25 `.wav`, 18 `.py`, 14 `.md`, 8 `.woff2`, 7 `.txt`, 4 `.sh`, 1 `.mjs`, 1 `.json`, 1 `.css`.
- Notable folders: `skill/editor-v1/components/` (device library, `ev1_devices.py` 32 KB, `ev1_more.py` 39 KB), `scripts/` (16 scripts), `reference/edl/` (frame-by-frame breakdowns REF-1/2/3 and SOUND.md, 180 KB of text), `sfx/ev1kit/` (22 synthesised WAVs), `assets/fonts/`, `template/example/` (worked 45 s build, no media).
- Scripts: yes (py, sh, mjs). Binaries: none. Music: none. Audio: 25 WAV SFX (stated as synthesised in code). Video: none. Fonts: 8 woff2 (Inter 600/700/900, Playfair Display Italic, Bodoni Moda 700, Arimo 700, JetBrains Mono 400). Images: none.

### Purpose and workflow
Turns a talking-head recording into a fast 16:9 documentary edit where nearly every line gets a real sourced picture (company pages, Wikimedia, NASA, Prelinger), re-coloured and animated with "devices" measured frame-by-frame from three reference reels. Rendered as HTML→MP4 with HyperFrames.

Workflow: `new-video.sh` (30 fps CFR plate, keyframe each second, `vo.wav`) → `transcribe.py` (20 s windows) + `snap-onsets.py` → plan and source every line into `PLAN.md` with licence column and FLAGs, wait for approval → treat stills/clips (`ev1_treat.py`, `ev1_clip.py`), RVM matte for hero beats → `build.py` one device per line keyed to word onsets → `hf lint`, `hf snapshot` every beat, look at every frame → `hf render -q high -f 30` → `bed-mix.py` + `finish.sh` → re-transcribe final and diff against the take to catch masked words.

### Techniques taught (specific)
- Pace: picture changes every 0.6–1.5 s; held-shot median 0.79 s (REF-1) / 0.56 s (REF-2); 60–180 images/min; "a 4-second hold is a mistake". Long-form: cold open and chapter opens at reference pace, body 1.2–2.0 s per picture. Speaker on camera 25–35% of runtime in 1.2–2.5 s stretches, never two face beats in a row.
- Moving footage share 50–75% of runtime; metaphors/puns on 15–59% of lines.
- Motion on everything: steady 4–7.5%/s zoom, new cuts open defocused and sharpen over ~9 frames, hard punch-ins on the stressed word, windows growing in hard steps 40% → 63% → full.
- Tile-flash reveal: rule-of-thirds 3×3 grid, panes switch one per frame in shuffled order, each pane is a white box for 1 frame then the new picture, ~9 frames total, one click per pane.
- Cut-out on a changing world: speaker RVM-matted standing still while the background swaps by tile reveals; "mega" word (Inter 900, red, ~560 px) set between plate and matte, i.e. behind the head. Layer order: world → tiles → mega (z+10) → matte (z+20) → captions → grid/vignette → flashes.
- Pop collage / pop-shatter: one card per spoken item, a 1-frame white box of the card's size before each, a pop every 2 frames with a click each, stack pulls out ~11%, then breaks into white slabs (2f slabs, 1f white, 1f smear, hit).
- Shape-matched strobe: 2–4 frames per image, every image in the burst shares one shape (circles, banknotes, blades), a hopping small square, one click each.
- 3D wall: perspective plane of real tiles, 0.8–3.5 s sweep, blur on the move, silent.
- Flash vocabulary: neg flash 1–2 frames; chapter entry = double negative (last 2 frames out + first 2 in inverted); 1 white frame; 3–4 frame datamosh with glitch sound; whip-out zoom ×1.15, 1.30, 1.45, 1.83 + motion blur.
- Grades for found material only: teal split (teal shadows, cream highlights, 40% to grey), hard mono B&W, warm amber, invert, hue-band recolour (blend in RGB by hue weight to avoid rainbow fringes), halftone 0.16–0.35, natural + push + vignette. Speaker camera stays RAW (no grade/LUT/vignette). No grain, no lifted blacks.
- Type, three display tiers + one caption tier: caption 62 px Inter 600 white, soft shadow + faint bloom, centre of frame, word-by-word at onsets ±1 frame, ink with paper halo on light pages; key 150 px Inter 700 blur-in 6 frames; title 136 px Playfair Display italic chrome; shock 176 px Bodoni Moda caps `#F2030A`, once or twice a minute; mega ~560 px behind head. Animate transform/opacity/filter only.
- Page card: real page edge to edge, rack-focus in, slow push, highlighter sweeps OCR/DOM-measured boxes, soft click each. Also calendar (real dates land as chips), terminal/code scroll/typewriter, comment box, slap-caps parody captions, black card ("nothing" on black, bed pulls down).
- Self-reference beats (two-pass build): the video's own edit timeline, waveform with silences, filmstrip of its shots, player window shrinking 100% → 70% → 46%.
- Sound: 78–113 SFX/music onsets per minute in references; clicks 2–7 dB under the voice, landing 4–14 ms after the picture; devices write their own cue sheet; rotate `click_1..4`. Gain/pre-roll table (e.g. tile click train 0.39 gain, 17 ms pre-roll; swish 0.20, 270 ms; riser 0.50, 760 ms peaking on the cut). No booms on flashes, no whoosh on the wall, no typing sound.
- Bed: ~5.5 LU under the voice from frame 0, NOT ducked; cut to −70 dB under the punchline and slam back on the next line; −8 dB under a black card; −4 under UI card. Worked example −18.9 LUFS integrated, −3.3 dBTP. Never put a drop/impact on a short punchline word (masks consonants); verify by re-transcribing.
- Onset snap: first word after each pause moved onto the actual sound (transcriber is 60–220 ms early).
- Sourcing rules: real material on every beat; verify facts; flag unclear rights in PLAN.md before rendering; no emojis on screen; no random people.

### Dependencies
HyperFrames renderer via `npx` (Apache-2.0) with its headless Chrome; GSAP 3.14.2 (downloaded from jsDelivr, GSAP Standard "No Charge" License); Node.js 22+; ffmpeg; Python 3.9+ with numpy, OpenCV, Pillow, soundfile; speech model (Parakeet or whisper, via HyperFrames); optional PyTorch + Robust Video Matting loaded with `torch.hub.load(..., trust_repo=True)` (GPL-3.0, executes remote repo code); Google Chrome for `capture.mjs`; yt-dlp; network APIs: Wikimedia Commons, NASA Images, archive.org, Mixkit, api.fxtwitter.com. No API keys or paid services. macOS/Linux (Windows via WSL).

### Licence
- File: `NextPhase-EditorV1/LICENSE-NOTES.md`. Key terms: "The skill (SKILL.md, reference/, components/, scripts/, template/, the design tokens and the synthesised sounds in sfx/) is shared free by NextPhase. Use it to make your own videos, personal or commercial. Please don't resell it or repackage it as a paid product."
- Redistribution: not granted. No permission to modify or redistribute; resale/repackaging as a paid product is explicitly refused.
- Bundled media rights: fonts are SIL OFL 1.1 with full licence texts beside each (`*.LICENSE.txt`). SFX "generated by scripts/synth-sfx.py ... Free to use in your videos" (use in videos, not redistribution). No music, footage or reference frames included. RVM is GPL-3.0 (not shipped).

### Verdict: adapt independently
The notes allow using the kit to make videos, not shipping it inside another product. Bundling into LayerStage could count as "repackaging". Reimplement the measured techniques in LayerStage's own code. Avoid GPL-3.0 RVM; use an Apache/MIT segmenter instead. Regenerate SFX with LayerStage's own synth.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `tile-flash-reveal` | 3×3 thirds grid, panes switch 1/frame shuffled, white 1f then picture, ~9f, click per pane | html-renderer, images, sfx-cues |
| `cutout-world-swap` | matted speaker stands still while the world behind swaps via tile reveals | person-matte, footage, html-renderer |
| `mega-word-behind-head` | ~560 px Inter 900 red word between plate and matte, rides the punch-in | person-matte, voiceover-with-word-timing |
| `pop-collage-shatter` | one card per spoken item, 1f white box first, pop/2f with click, pull-out 11%, slab shatter | voiceover-with-word-timing, images, sfx-cues |
| `shape-matched-strobe` | 2–4 frame images sharing one shape, hopping square, click each | images, sfx-cues |
| `found-image-grades` | teal split / hard mono / amber / invert / hue-band recolour / halftone; speaker stays raw | ffmpeg or webgl |
| `broll-push-focus-in` | 4–7.5%/s zoom, defocus→sharp over 9f, punch on stressed word, stepped window 40/63/100% | html-renderer, footage |
| `display-word-tiers` | caption 62 px / key 150 px blur-in 6f / chrome serif title 136 px / red Didone shock 176 px | html-renderer, fonts, voiceover-with-word-timing |
| `caption-ink-switch` | word-by-word captions that turn ink with a paper halo on light backgrounds | voiceover-with-word-timing, html-renderer |
| `flash-vocabulary` | 1–2f negative, double-negative chapter entry, 1f white, 3–4f datamosh, accelerating whip-out zoom | html-renderer or ffmpeg |
| `wall3d-sweep` | perspective plane of tiles swept over 0.8–3.5 s with motion blur, silent | html-renderer, images |
| `page-card-highlight` | page racks into focus, slow push, highlighter sweeps measured text boxes with soft clicks | html-renderer, web-capture, ocr |
| `device-sfx-cues` | each device writes its own SFX cues; clicks 2–7 dB under voice, 4–14 ms after picture, rotated variants | sfx-library, ffmpeg |
| `bed-cut-not-duck` | bed 5.5 LU under voice, hard cut under punchline, slam back next line, verify by re-transcribing | music-bed, ffmpeg, loudness-metering, transcription |
| `onset-snap` | move first word after a pause onto the measured audio onset | voiceover-with-word-timing, python |
| `self-reference-timeline` | two-pass build showing the edit's own timeline/waveform/filmstrip | html-renderer, two-pass-render |
| `synth-sfx-kit` | clicks/risers/impacts synthesised from noise/sine envelopes, licence-free | python or webaudio |

---

## 2. NextPhase-EditorV2.zip — `editor-v2` (montage-hook storytelling edit, 16:9)

### Files
- 24 files, 7.15 MB. By extension: 15 `.py`, 4 `.md`, 2 `.sh`, 1 extensionless bash wrapper (`scripts/py`), 1 `.txt`, 1 `.m4a`.
- Notable folders: `skill/editor-v2/examples/raw-footage/` (worked code of one real video: `hook.py`, `edit.py`, `endcard.py`, `lib.py`, `pull.py`, `mix.py`, `matte_seg.py`), `scripts/`, `music/`.
- Scripts: yes (py, sh). Binaries: none. Music: yes, `music/song.m4a` (7.4 MB, ~5 min). Video: none. Fonts: none (uses system Impact / DIN Condensed Bold). Images: none. SFX are generated at setup by `synth_sfx.py`.

### Purpose and workflow
A storytelling edit that opens on a fast picture-montage hook, then the speaker with B-roll, huge red captions behind the speaker, and a massive end title the speaker stands in front of then walks away from.

Workflow: `new_project.sh` → transcribe → `cut.json` + `voicecut.py` (removes pauses, keeps breath pad) → re-transcribe each section (`--from/--to`) to catch duplicated lines → pull free material (Commons, Prelinger) with a credits list → `hook.py` (keep the reference cut points, swap pictures) → `edit.py` (voice is the clock) → `mix.py` → `endcard.py` + `matte_seg.py` → measure against the reference on a 25 fps grid (`study_reel.py`) → check frames either side of every cut, transcribe each section with music on.

### Techniques taught (specific)
- Hook (9.25 s, measured on 25 fps grid): ~30 pictures, ~75 placements. 0–0.43 s flash in (grey noise, white, streak blur, 83 ms black); 0.43–2.20 s first pass, 22 sharp pictures at 2 frames (80 ms), 16.4 cuts/s; 2.20–3.35 s pictures return drifting in motion blur at 3 frames (120 ms); 3.35–4.55 s X-rays smear then solarize; 4.55–6.87 s solarized colour pass with white/black polarity flicker every 1–2 frames, 19 cuts/s; 6.87–9.25 s slows to 6 then 8–9 frames (240–350 ms), 7.6 cuts/s. 40% of frames near B&W, 11% strong colour; 6.4 brightness flips/s.
- "Blur is the variation": the same picture returns smeared/solarized so repeats feel new.
- Voice starts on frame 0 and runs over the hook ("a silent montage has no context").
- Click roll as its own layer, not one per cut: ~16 clicks/s in rushes (62 ms gaps), ~8/s in rests, decelerating 245, 240, 240, 280, 400, 360, 240 ms. Click = one 5–9 ms transient with ~7 kHz ring, gone in ~20 ms, energy above 2 kHz, three variants. Hook sound layers: sub rumble 30–100 Hz, slow melody 150–800 Hz, hiss fading by 6.5 s, one downward sweep ~4.35 s, low boom ~5.1 s.
- Body: shots follow the words; rushes at reel speed on key words, holds 1–2.6 s between, nothing over 3 s. No zooms on talking shots (no punch-ins, no slow push).
- Captions behind the speaker: huge red Impact on the wall above the shoulders, word by word, person cut out in front ("magazine cover"); short words spread wide so the head hides less; a long phrase keeps one layout as words arrive; a click per word.
- End card: name massive, heavy, red on the wall of a B&W room; lands while the speaker is well inside frame, then they walk out; empty room plate from a locked-off clip; person mask = matte + difference from empty room, counted only near the body; type kept above desk objects; slide the cut-out off with motion blur if the clip ends early; hold ~2.3 s.
- Looks library (`lib.py`, `hook.py`): B&W S-curve, high threshold, negative, gradient maps (thermal, orange, gold, rose, teal, cold, sepia, bone), solarize, noisy threshold, ghost, directional long-exposure smear ("drift"), radial blur, midtone lift, a different look per frame inside a shot.
- Mix: hook bed 5 LU under the voice; song after the hook with its drop on a line, 5.5 LU under the voice, cut out for punchlines; `song_drop.py` finds energy jumps.
- QA: measure picture changes/s on the same 25 fps grid (a first render measured 11 vs 17.7 changes/s); fix with a small push on sharp frames and a thrown frame on blurred ones.

### Dependencies
ffmpeg with ebur128, loudnorm, alimiter and libx264; Python 3.9–3.13; numpy, opencv-python-headless, pillow, soundfile; faster-whisper (MIT) for word timing; optional PyTorch/torchvision + Robust Video Matting (GPL-3.0) for cut-outs; optional Demucs (MIT) for studying references; Wikimedia Commons API and archive.org Prelinger. System fonts Impact / DIN Condensed Bold. No API keys, no paid services. macOS/Linux (WSL).

### Licence
- File: `NextPhase-EditorV2/LICENSE-NOTES.md`. Same kit terms as V1: free for your own videos; "Please don't resell it or repackage it as a paid product."
- Music: "`music/song.m4a` is included so the edit has music straight away. **Its licence hasn't been confirmed.** A platform could flag it."
- Reference: `reference/study.md` credits an Instagram reel (vxwx8, watermark @just.virals); only measurements included.
- Redistribution: not granted. The song must not be redistributed.

### Verdict: adapt independently
Same restriction as V1. The bundled song has unconfirmed rights and must not be shipped or used. The hook timing, click-roll and behind-speaker caption techniques are reproducible from the written measurements.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `montage-hook` | 9 s picture montage on a 25 fps grid: 2f sharp pass, 3f blurred repeats, solarized pass, slow landing 6→9f, voice from frame 0 | images, ffmpeg or html-renderer, voiceover |
| `repeat-with-variation-looks` | the same pictures return smeared, solarized, gradient-mapped or polarity-flickered | python or webgl |
| `shutter-click-roll` | independent click layer ~16/s in rushes, ~8/s in rests, decelerating; 5–9 ms 7 kHz tick | sfx-synth, ffmpeg |
| `giant-captions-behind-speaker` | huge red condensed caps on the wall above the shoulders, word by word, speaker in front, click per word | person-matte, voiceover-with-word-timing |
| `endcard-stand-in-front-walk-out` | massive title on the wall lands while the speaker is in frame, then they walk out; empty-plate + matte + local diff | footage-locked-off, person-matte |
| `voice-cut-pauses` | remove pauses above a threshold keeping breath pad; re-transcribe each section to catch repeats | transcription, ffmpeg |
| `talking-hold-rules` | holds 1–2.6 s, nothing over 3 s, no zoom on talking shots, B-roll changes the picture | voiceover-with-word-timing |
| `song-drop-placement` | find the song's drop by energy jumps, land it on a line, bed 5.5 LU under voice, cut under punchlines | music-bed, loudness-metering |
| `pace-measurement` | measure cuts/s and sound hits/s per second against a reference; contact sheets | ffmpeg, python |

---

## 3. NextPhase-EditorV3.zip — `editor-v3` (side-profile silhouette edit, 16:9)

### Files
- 23 files, 7.16 MB. By extension: 12 `.py`, 5 `.md`, 3 `.sh`, 1 extensionless bash wrapper, 1 `.txt`, 1 `.m4a`.
- Notable folders: `skill/editor-v3/template/` (`shots.py`, `gfx.py`, `comp.py`, `edit.py`, `mix.py`, `storyboard.py`, `render_all.sh`), `reference/` (`study.md`, `prompts.md`), `music/`.
- Scripts: yes. Binaries: none. Music: yes, `music/song.m4a` (byte-identical to V2's). Video, fonts, images: none.

### Purpose and workflow
A cinematic long-format edit: the speaker as a near-black backlit side-profile silhouette on a colour backdrop (one colour per chapter), with date titles inside the head, huge words behind the head, film burns, typed screens, counting charts and sparse B-roll. The silhouette clips are generated in Higgsfield (paid credits) from the user's side take; everything else is local.

Workflow: transcribe the front take, `voicecut.py`, re-transcribe sections → align front and side takes phrase by phrase → plan shots in `shots.py` from the beat map → show storyboard + credit cost and wait for approval → generate chapter stills (`gpt_image_2_5`) and silhouette clips (`kling_video_edit`, Kling 3.0 Omni Edit) → `edit.py` with knots mapping voice time to side-take time → `mix.py` → `render_all.sh` (4 parallel pieces) → check frames and transcribe with music on.

### Techniques taught (specific)
- Measured palette: red chapter `#8c0000`→`#6b0000`, blue `#000174`→`#000059`, pale teal `#aab9ad`–`#c2cdc5`→`#61888a`, subject `#060b0e`–`#090b0f`, film-burn wash ~`#b6e6e6`. Backdrop bright centre behind the head, strong vignette.
- Screen-time shares: silhouette 51%, B&W/blue pictures 17%, dark graphic screens 14%, black 5%, real B&W photos 5%, colour B-roll 4%.
- Hard punch-ins inside a shot on tense lines, 1.3×–1.7×; slow handheld drift.
- Captions: white medium neo-grotesque, very tight tracking, 1–4 words, small on purpose; 16:9 translation: centred under the chin at 82–87% height, cap height ~2.2% of frame height; fade in/out over 2–3 frames; cut-off line ends with a hyphen; no captions at the lowest emotional moment.
- Date title: white heavy caps, tight tracking, at eye level inside the head, opens each chapter. Title stretch: scales up and smears sideways over 6 frames, one frame of radial pixel smear, then the head scales up over 5 frames until its black fills the screen.
- Words behind the head: huge bold glowing caps, hard pop or typed with a `|` cursor.
- Head as a window: hard punch-in crushes the subject to pure black, a tiny title grows inside the head, the next picture fades up only inside the head over 16 frames.
- Film burn: 1 frame thin vertical scratch + speck, 1 frame teal wash, 2 frames full cyan, then next shot or 0.67 s hard black in total silence, then scratch/edge/cyan leak with the next date. Sound: in-sound, silence on black, whoosh to 10 kHz out.
- Counting chart screen: dot-matrix dark screen, red Publish button, click, button drops with motion blur, axes draw, number counts up decelerating, red halftone area rises; digital ticks 1.5–15 kHz over counting numbers.
- Typed screen: chapter colour on black with glow and `<` cursor, ~1 letter every 2 frames, slow push until it crops; keyboard ticks ~8/s.
- LED picture: blue monochrome LED-grid pictures (pitch 8–10 px, duty 0.72, glow), new picture ~every 4 frames, 3–4 versions per object, single-frame brightness flicks.
- Pacing: 0.6 cuts/s overall, 89 of 121 s with no cut; bursts only (blue pictures ~6/s, photos 2–4/s, peak 16 changes in one second). "Edit density falls as the meaning rises": the payoff is one plain 20 s take with captions only. Hard cut to black after the biggest question (3.5 s) and emotional peak (2 s). Ending: head pans off frame left in 13 frames with motion blur, backdrop holds 3.4 s.
- Sound: music+effects 3.5–8.6 dB under the voice the whole time; voice ~−15 LUFS, music ~5.5 LU under; check content above 300 Hz for laptop/phone speakers; final master −14 LUFS with limiter at 0.89.
- Script structure: dated first-person diary, three dates/chapters, rule of three with a repeated line and moving numbers, a false win, a stopping question, then the real answer.

### Dependencies
Same local stack as V2 (ffmpeg, Python 3.9–3.13, numpy, OpenCV, Pillow, soundfile, faster-whisper, optional Demucs/PyTorch). Paid: a Higgsfield account with credits connected to the agent: `kling_video_edit` (Kling 3.0 Omni Edit, `pro` 2 credits/s at 1080p, `std` 1.5 at 720p, `4k` 6), `gpt_image_2_5` stills (0.25 credits each), about 100 credits per 70 s video; `models_explore` to check prices. Requires a second side-profile take of the same script. System font Helvetica Neue.

### Licence
- File: `NextPhase-EditorV3/LICENSE-NOTES.md` (byte-identical to V2). Same "don't resell or repackage as a paid product" terms; song licence "hasn't been confirmed"; "Higgsfield has its own terms".
- Reference: `reference/study.md` credits "The Life Cycle of a Creator (pt. 2)" by Will Schafer (@willtschafer), Instagram; measurements only.
- Redistribution: not granted.

### Verdict: adapt independently
Same licence restriction. The core look depends on a paid generative service; LayerStage can reproduce the editing grammar (chapters, film burn, head window, typed screens, charts, LED pictures, captions) locally, with the silhouette done via segmentation + backdrop replacement or user-supplied footage.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `chapter-colour-backdrops` | one measured backdrop colour per chapter with centre glow and vignette, near-black subject | person-matte or generative-video, footage |
| `date-title-in-head` | heavy caps date title at eye level inside the head; exits by sideways stretch-smear + radial smear frame, head push fills black | person-matte, html-renderer |
| `glow-words-behind-head` | huge glowing caps behind the subject, hard pop or typed with a cursor | person-matte, voiceover-with-word-timing |
| `head-window-transition` | punch-in crushes subject to black, next picture fades up only inside the head over 16 frames | person-matte |
| `film-burn-transition` | scratch 1f, teal wash 1f, cyan 2f, optional 0.67 s silent black, whoosh out | html-renderer or ffmpeg, sfx |
| `counting-chart-screen` | dot-matrix dark chart: click, button drops, axes draw, decelerating count-up with digital ticks | html-renderer, sfx |
| `typed-screen` | chapter-colour text on black with glow and cursor, 1 letter / 2 frames, slow push to crop, key ticks ~8/s | html-renderer, sfx |
| `led-grid-picture` | real frames shown through a blue LED dot grid (pitch 8–10 px, duty 0.72, bloom), ~4f per picture | images, webgl or python |
| `small-tight-captions` | 1–4 word small captions at 82–87% height, 2–3f fades, none at the lowest moment | voiceover-with-word-timing |
| `pan-off-ending` | subject leaves frame in 13 frames with motion blur, empty backdrop holds 3.4 s | footage, person-matte |
| `density-falls-with-meaning` | busy graphics early, sparse cuts later, final plain take with captions only | edit-planner |
| `speaker-band-mix-check` | music 3.5–8.6 dB under voice, check energy above 300 Hz, master −14 LUFS limiter 0.89 | ffmpeg, loudness-metering |

---

## 4. claude-video-effects-main.zip — `effects` ("Claude Video Effects / Vibha effects")

### Files
- 29 files, 3.76 MB. By extension: 9 `.ttf`, 9 `.txt` (licences + requirements), 3 `.md`, 2 `.py`, 1 `.sh`, 1 `.onnx`, 1 `.tflite`, 1 `.jpg`, 1 `.gitignore`, 1 extensionless `LICENSE`.
- Notable folders: `scripts/` (`fx.py` 154 KB, all 51 effects in one file; `words.py`; `setup.sh`), `fonts/`, `models/`, `assets/preview.jpg`.
- Scripts: yes (py, sh). Binaries: yes, ML models `models/yunet.onnx` (YuNet face detector) and `models/selfie_segmenter.tflite` (MediaPipe). Music/audio: none. Video: none. Fonts: Anton, Archivo Black, Instrument Serif Italic, Inter (variable), Montserrat, Permanent Marker, Playfair Display (+Italic), Space Mono Bold. Images: `assets/preview.jpg` (promo collage).

### Purpose and workflow
51 starter effects for vertical talking-head videos. Every effect tracks the face and can sit behind the person's head. The user names an effect and a time window; the agent writes a JSON plan, renders check stills, then renders the MP4 keeping the original audio. No captions or SFX are added ("add those in CapCut").

Workflow: `setup.sh` (venv, `pip install -r requirements.txt`) → `words.py` for word times (mlx-whisper on Mac, else faster-whisper `base` on CPU with VAD) → `<video>_effects.json` plan `{effects:[{fx,start,end,...}]}` → `fx.py --plan ... --still t1,t2` → look at stills, fix face overlaps → full render at 1080p (`--width 2160` for 4K).

### Techniques taught (specific)
- Person mask: MediaPipe selfie segmenter confidence mask → guided filter (r 8, eps 2e-3) against the grey frame → contrast `(m−0.5)·1.6+0.5` → temporal EMA 0.65 new / 0.35 previous.
- Face track: YuNet (score 0.6, NMS 0.3), largest/most confident face; fallback from the top of the mask. Track smoothed with a forward-then-backward exponential pass (tau 0.18 s) so it has no lag.
- Compositing modes: `behind=True` multiplies layer alpha by (1−mask) so graphics sit behind the person; `guard=True` hides only inside a face ellipse (0.95×face width by 1.35×). Rule: never cover the face.
- Camera: zoom toward a point, capped at 2× to stay sharp; `face_cam` keeps the face at 40% of frame height. `lean-in` punch: zoom 1.45 with cubic ease-out over 0.18 s. `slow-push` to 1.6× while the room blurs. `locked-on` brackets + 1.35× follow.
- `backdrop-word`: giant word fitted to 94% width drops in behind the head with ease-back over 0.42 s, ends 1.05 face-widths above the face.
- `spotlight`: room darkens to 20–65% outside an elliptical pool centred under the face, the person brightened 4%, optional glowing serif word behind; `glitter-spotlight` adds golden rays and sparkles.
- Liquid glass panel: rounded-rect SDF, refraction offset along the normal with a 3-term exponential falloff, per-channel refraction (R 1.10, G 1.0, B 0.90) for a chromatic fringe, light blur, top-to-bottom tint, specular rim lit from the top-left (credited "after liquid-glass-js (MIT, dashersw)" and React Bits GlassSurface). Frosted-card fallback.
- Grades: moody (desaturate to 60%, gamma 1.3, ×0.88, teal shadows/warm highlights, contrast 1.12 about 0.42), bw (contrast 1.25), warm, cool, pop (sat 1.35); oval vignette 0.35.
- Easing set: cubic ease-out, smoothstep in-out, ease-back (s 1.7); fade in 0.25 s / out 0.2 s.
- UI mock overlays: Instagram comment typing and posting, Follow→Following tap, iMessage notification stack, checklist with spinner→green tick, iPhone toggles flipping per line, receipt printout ("the bill"), tier list, select-box drag-resize, tape label on chest, reject stamp, countdown flip clock, uninstall glitch bar.
- Card systems: orbit (cards circle the head, in front at the bottom and behind at the top), 3D carousel spin, phone fan, fan-build, profile wall with counter, place-in-grid (speaker shrinks into the centre of a 3×3 grid, 8 tiles pop in one per frame with view counts).
- Text-behind effects: huge-strike (serif word wipes in then red strike line), crayon-write, LED sign typing behind the head with lights dropping, match-cut news pages locked in a red box behind the head, red-collage (B&W person, giant red word behind, three lines slam in), cover-star magazine cover.
- `dot-reveal`: shot builds from glowing dots then snaps to the full picture. `wave-trim`: on-screen waveform whose silent ends collapse. `rabbit-hole`: frame tunnels into itself, spinning.
- Timing guidance: 1.5–4 s per effect looks best; stack effects with camera effects first.

### Dependencies
ffmpeg + ffprobe; Python 3.10+; `numpy`, `opencv-python`, `pillow`, `mediapipe` (requirements.txt, unpinned); bundled YuNet ONNX (MIT) and MediaPipe Selfie Segmenter (Apache-2.0); `faster-whisper` (auto pip-installed at runtime by `words.py` if missing) or `mlx-whisper` with `mlx-community/whisper-large-v3-turbo` (downloads from Hugging Face). No API keys, no paid services. Setup docs suggest `brew`/`winget` installs.

### Licence
- File: `claude-video-effects-main/LICENSE`. MIT License, "Copyright (c) 2026 Vibha Ramprakash". Permits use, copy, modify, merge, publish, distribute, sublicense and sell, provided the copyright notice and permission notice are included. Adds: "The fonts in fonts/ and the models in models/ keep their own licences (see README.md, fonts/*.txt and models/NOTICE.md)."
- Fonts: SIL OFL 1.1 for Anton, Archivo Black, Instrument Serif, Inter, Montserrat, Playfair Display, Space Mono; Apache-2.0 for Permanent Marker (`fonts/LICENSE-PermanentMarker.txt`). Compliance gap: `OFL-Anton.txt` and `OFL-Montserrat.txt` are one-line stubs, not the full OFL text that OFL §2 requires with each redistributed copy. Add the full texts if redistributing.
- Models: `models/NOTICE.md`: YuNet MIT (opencv_zoo), Selfie Segmenter Apache-2.0.
- `assets/preview.jpg`: no separate rights statement; it is a promotional image of the author's reels. Do not ship it.
- README promotes a paid product ("Hop Studio"); the free repo is MIT regardless.

### Verdict: install directly as an agent skill (licence permits)
MIT allows redistribution and modification; bundled fonts/models are under permissive licences. Conditions and recommended changes before shipping in LayerStage:
1. Keep `LICENSE`, `models/NOTICE.md` and font licences; replace the Anton/Montserrat stubs with the full OFL text.
2. Remove the `exec(open(_PRIV).read(), globals())` hook at `scripts/fx.py` ~line 2066, which runs any `fx_private.py` placed next to it.
3. Remove the runtime `pip install faster-whisper` in `scripts/words.py`; use LayerStage's own transcription.
4. Pin `requirements.txt` versions; replace the brew/winget install instructions in `SKILL.md` with LayerStage's managed environment.
5. Drop `assets/preview.jpg` and the promotional README links.
Longer term, porting the effects to LayerStage's HTML renderer would avoid a Python/MediaPipe runtime, but that is optional.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `behind-head-compositing` | graphics multiplied by (1 − person mask) so they sit behind the speaker, plus a face-ellipse guard | person-matte, face-tracking |
| `refined-person-matte` | segmenter mask + guided filter + contrast + temporal EMA (0.65/0.35) | person-matte, python or webgl |
| `face-tracked-camera` | zoom/punch toward the tracked face, zero-lag forward-backward smoothing (tau 0.18 s), max 2× | face-tracking |
| `lean-in-punch` | 1.45× punch-in on one word, cubic ease-out over 0.18 s | face-tracking, voiceover-with-word-timing |
| `backdrop-word-drop` | giant word fitted to 94% width drops behind the head with ease-back 0.42 s | person-matte, face-tracking |
| `spotlight-room-dim` | room drops to ~20% outside a pool under the face, speaker stays lit, glowing word behind | person-matte, face-tracking |
| `liquid-glass-panel` | SDF rounded rect with normal refraction, RGB fringe (1.10/1.0/0.90), light blur, specular top-left rim | webgl or python |
| `liquid-glass-graph` | glass card with climbing line graph and counting number beside the head | liquid-glass-panel, face-tracking |
| `ui-mock-overlays` | comment typing, follow tap, iMessage stack, checklist ticks, iPhone toggles, receipt, select-resize | html-renderer, voiceover-with-word-timing |
| `orbit-cards` | thumbnail cards orbit the head, in front at the bottom and behind at the top; 3D carousel variant | person-matte, face-tracking, images |
| `place-in-grid` | speaker shrinks into the centre of a 3×3 grid, 8 tiles pop in 1/frame with view counts | images, html-renderer |
| `text-behind-strike-crayon` | huge serif word behind the head then a red strike line; crayon write + underline | person-matte, html-renderer |
| `led-sign-behind` | lights drop and an LED sign types out behind the speaker | person-matte, html-renderer |
| `look-grades` | moody / bw / warm / cool / pop grades plus oval vignette | ffmpeg or webgl |
| `dot-reveal` | shot builds from glowing dots then snaps to the full picture | webgl or python |
| `wave-trim-visual` | on-screen voice waveform whose silent ends collapse to the words | audio-analysis, html-renderer |

---

## 5. voiceover-glass-reel.zip — `voiceover-glass-reel`

### Files
- 19 files, 0.11 MB. By extension: 6 `.md`, 4 `.swift`, 4 `.sh`, 2 `.jsx`, 1 `.py`, 1 `.json`, 1 `.plist`.
- Notable folders: `scripts/ae/` (`build_reel.jsx` 25 KB, `reel_lib.jsx`), `scripts/tools/` (Swift tools: `to_wav`, `transcribe`, `facebox`, `frames`), `references/`.
- Scripts: yes (py, sh, jsx, swift). Binaries: none (Swift is compiled at setup). Music, audio, video, fonts, images: none.

### Purpose and workflow
Turns any voiceover (no footage needed) into a 16:9 documentary-style reel built natively in After Effects: pauses and breaths cut, a visual story written against word indices, every picture/clip/music generated in Higgsfield, a lip-synced host on an old TV, glass-framed clips, a perspective grid behind spoken lists.

Workflow: `reel.py prep` (convert, on-device transcription, remove pauses/breaths) → `reel.py words` (indexed transcript) → write `story.json` (shots keyed to word indices) → quote Higgsfield total and get one approval → generate host portrait, TV plate, character sheets (faces boxed out), locations, story clips, music → `reel.py chunks` + lip-sync host clips + `reel.py align` → `reel.py screen` (find green screen) → `reel.py sfx` → `reel.py plan` → `build.sh` (AE project) → `render.sh --half` + frame check → final `render.sh` (1920×1080, 25 fps, ~40 Mbps).

### Techniques taught (specific)
- Voice: pauses and breaths removed with threshold = speech median − 6 dB; joins on whole frames with 8 ms fades. Every cut lands one frame before its word.
- Shot mix: host shots 3–6 per reel, 2–6 s, ~15–20% of runtime, at the hook/turns/CTA, never two in a row; clip shots 1.5–3 s; type pages ≤ 6 words; giant-word pages for a named concept; cards when the voice lists people/products; shot lengths vary 1.2–3.5 s; never show the same clip second twice; one 8–12 s generated clip of 2 s sub-shots feeds 3–5 shots via different in-points.
- Glass frame clip: cover-fit to 1500×844 (78% of width), rounded matte r 34; push-in 100→107% ease-in-out across the shot; glass pane white 9%; 2 px border in `glow` colour (`#CFF3FF`) at 80% + Glow (radius 18, ×1.6); 1 px inner edge at 28%; drop shadow (opacity 160, distance 22, softness 70); floats 546→534 px; enters 95→100% in 6 frames (quint out) only on the first clip of a run.
- Ambient light: the same clip at 125%, blur 90, exposure −1.8, behind the glass.
- List grid: 3D floor of 3 px lines every 120 px, rotate X 78°, cyan `#7FDFFF` at 55% with glow, slides 2 cells/s toward the viewer, horizon fade, centre haze, across the whole list section.
- Keyword flip: scale Y 100→0 (2 frames quint in) → 100 (2 frames quint out), colour holds to accent (`#FFD23F` default) at +2 frames, a tick sound.
- Captions: one line per phrase (≤ 4 words) spread across 1380 px with 48–200 px gaps; normal words 58 px medium `#E6E6E6`, key words 82 px bold white flickering in 35/100/35/100/35/100%; y 560 over clips, 880 over the host; soft glow + dark halo; at most one key per sentence; hidden on pages that carry their own text.
- Type page: black, typewriter font 76 px, letters over min(0.05 s × characters, 70% of the shot), glow, grain, vignette, typing sound.
- Giant page: dark page with a faint 96 px grid, word in condensed black fitted to 1560 px, red label box, serif italic sub-line; drifts sideways 12 px/s and pushes in 2%/s.
- Cards page: up to 4 paper cards 340×410 rotated ±4–5° at the corners, each snaps 108→100% in 5 frames on its word, round logo badge, name in big serif in the middle until the next card.
- Flash: exposure +4, +2.2, +0.8, 0 on the first 4 frames of a clip/cards shot; hold keys half a frame early to avoid motion-blur blending.
- Hits: invert (negative frame before the cut, 1 normal, 1 near-black) on 3–6 cuts; strobe W/B/W/B/W from −3 frames on ≤ 2 moments; burn (2 blown-out posterised frames) on ≤ 2 peaks.
- Host on TV: TV plate keyed (Keylight), host clip cover-fit to the screen box, B&W, levels, grain, CRT bloom, screen spill (blur 160, screen 26%), vignette 40%, push-in 2%/s.
- Film grain: Noise 2% over everything.
- Levels: music bed −17 dB (0.4 s fade in, 1.5 s out); SFX whoosh −15 before new cuts, impact −9 on pages, flash −17, pop −13 on cards/labels, tick −12 on flips, typing −15, glitch −12 on hits. SFX synthesised in `reel.py`.
- Lip-sync alignment: onset-strength envelope (10 ms hops) of the generated clip vs the voice chunk, Pearson correlation over a lag range; clips that fail are marked CHECK.

### Dependencies
macOS 26+ (on-device SpeechAnalyzer transcription), Adobe After Effects 2024+ (paid) running with "Allow Scripts to Write Files and Access Network", Keylight, `aerender`, AppleScript (`osascript`) automation; Xcode command-line tools (`swiftc`) with AVFoundation, Vision, Speech, CoreGraphics frameworks; Python 3.9+ standard library. Paid Higgsfield credits: `soul_cinematic`, `seedream_v5_pro`, `cinematic_studio_2_5`, `seedance_2_5` (omni_reference, lip-sync with `audio_references`), `elevenlabs_music_v2_5`, plus `media_upload`/`jobs_wait`. Logos from Wikimedia Commons after user approval. Fonts: SF Pro / Helvetica Neue / Georgia / American Typewriter (system).

### Licence
- No licence file found. No copyright or licence statement in `SKILL.md`, `PROMPT.md` or scripts. The only licence mentions concern generated media and Commons logos ("sfx: synthesised, licence-free").
- Redistribution: not permitted by default (all rights reserved by the unknown author).
- Bundled media: none.

### Verdict: adapt independently
No licence, so the code and docs cannot be copied. The design numbers (glass frame, grid, keyword flip, caption spread, page types) are clear enough to reimplement in LayerStage's HTML renderer without After Effects or paid generation.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `pause-breath-removal` | cut pauses/breaths below speech median −6 dB, joins on whole frames with 8 ms fades | ffmpeg, audio-analysis |
| `cut-one-frame-before-word` | every cut lands one frame before its word onset | voiceover-with-word-timing |
| `glass-frame-clip` | clip in a 78%-width rounded glass frame, glowing 2 px border, shadow, 100→107% push, float, 6f land on first of run | html-renderer, footage |
| `ambient-blur-backdrop` | the same clip at 125%, blur 90, exposure −1.8 behind the glass frame | html-renderer, footage |
| `perspective-grid-list` | 3D floor grid (120 px cells, rotX 78°, cyan 55%) sliding 2 cells/s behind a spoken list | html-renderer |
| `keyword-colour-flip` | caption word flips via scaleY 100→0→100 in 4 frames and turns accent colour, with a tick | voiceover-with-word-timing, html-renderer, sfx |
| `spread-phrase-captions` | ≤ 4-word phrases spread across 1380 px, 58 px normal / 82 px key words with 3-flicker entrance | voiceover-with-word-timing, html-renderer |
| `typewriter-page` | black page, 76 px typewriter text typed over min(0.05 s × chars, 70% of shot), typing sound | html-renderer, sfx |
| `giant-word-page` | condensed word fitted to 1560 px on a 96 px grid, red label box, italic serif sub-line, drift + push | html-renderer |
| `photo-cards-page` | up to 4 rotated paper cards snapping 108→100% in 5f on their words, logo badge, big serif name | html-renderer, images, voiceover-with-word-timing |
| `bleach-flash-in` | exposure +4/+2.2/+0.8/0 over the first 4 frames of a shot | html-renderer or ffmpeg |
| `cut-hits` | invert (neg, normal, near-black), W/B strobe from −3f, 2-frame posterised burn | html-renderer or ffmpeg |
| `host-on-crt-tv` | presenter footage keyed into a CRT TV screen with B&W, grain, bloom, spill, slow push | footage, chroma-key, html-renderer |
| `sfx-level-table` | per-event SFX gains (whoosh −15, impact −9, flash −17, pop −13, tick −12, typing −15, glitch −12) | sfx-library, ffmpeg |
| `lipsync-offset-align` | measure clip-to-voice offset by onset-envelope cross-correlation | audio-analysis, python |

---

## 6. talking-head-reels.zip — `talking-head-reels` (vertical 9:16 editorial reel)

### Files
- 28 files, 0.91 MB. By extension: 15 `.py`, 6 `.md`, 3 `.swift`, 1 `.ttf`, 1 `.txt`, 1 `.png`, 1 `.json`.
- Notable folders: `scripts/` (EDL renderer `render_reel.py` 46 KB, `reel_plan.py`, `textass.py` libass kinetic type, `validate_edl.py`, `cut_pauses.py`, `master_audio.py`), `scripts/vision/` (Apple Vision Swift mask tools), `references/` (style guide, planning, EDL schema, renderer, B-roll sourcing), `assets/` (`fonts/Anton-Regular.ttf`, `textures/halftone_1080x1920.png`, `examples/example_edl.json`).
- Scripts: yes (py, swift). Binaries: none. Music/audio/video: none. Fonts: Anton. Images: halftone texture PNG.

### Purpose and workflow
Turns a talking-head recording into a finished 1080×1920 reel with kinetic Anton + Didot type, a red/white/B&W palette, B-roll inserts that illustrate the exact words, splits, camera-move transitions, film grain, voice at −14 LUFS. Rendered entirely in code from an edit decision list (numpy compositing + ffmpeg/libass).

Workflow: `check_setup.py` → `prepare_project.py` (with grade or LUT) → `transcribe.py` → `cut_pauses.py` (remove false starts with `--remove`) → `master_audio.py` → `presenter_mattes.py` → beat sheet, user approval → footage (own, generated, licensed stock) → `edl.json` → `validate_edl.py` → `render_reel.py --stills` contact sheet → full render → numbered revision rounds, each a new `edl_vN.json` and `_vN.mp4`.

### Techniques taught (specific)
- Pause tightening: 0.22 s after a sentence, 0.14 s inside one; no breaths, false starts or repeated takes. Voice mastered to −14 LUFS integrated, −1.5 dBTP.
- Pacing: something changes every 2–4 s; presenter never alone more than ~6 s (except hook/CTA); inserts 0.8–3.5 s and always moving.
- Palette: accent red `#ED3B22`, white, near-black `#161216`. B-roll B&W by default: luminance, contrast +42, tinted black `#0E0C0E` → paper white `#EDE6DE`; at most ~1 in 3 shots in colour when colour carries meaning; coloured figures on a B&W shot via matte. Presenter keeps the user's grade.
- Typography: Anton caps 130–270 px (typically 170–200) for 1–3 key words and numbers, tracking −10; Didot Bold lower case 100–170 px (typically 150) for the softer half of a phrase, tracking −60 to −100 for short phrases; Helvetica Neue Medium 80–100 px for subtitles/labels. Lines under ~960 px wide. Red Anton gets a soft red glow (75%, wide, no offset); subtitles get a soft black shadow (45%).
- Centre stack (1080×1920): all text centred at x 540 in y ~700–1360; nothing in the bottom fifth; lead-in ~140 px above the big word, subtitle ~130 px below. Presenter beats: big word y 1120–1230 "under the neck", subtitle y 1290–1320. Full insert: big word y ~960. Split: big word y ~840–880 just above the seam.
- Text animation: Anton `build` = letters arrive in random order, stretched tall and widely spaced, outlined first, then filled, locking in 3–5 stepped jumps of ~2 frames, then 106→100% drift; Didot `soft` = fade from blur with 94→100% grow; subtitles `words` = each word on its spoken time, line lands 108→100%; labels `pop` 118→100%. Exit: letters dissolve in random order with slight grow and blur; subtitles fade over ~0.16 s. Big word holds to end of shot.
- Presenter: no head tracking; two fixed framings (`wide`, `tight` ~30% closer) alternating at cuts to hide jump cuts; face at ~40% height; slow 3% push inside every segment; before an insert punch 100→122% over 0.18 s and settle back after.
- Inserts/layouts: `full`; `split` (footage top half, presenter bottom, thin divider; consecutive splits keep the presenter); photo-on-photo stacking with offset and shadow; `frame` opening from a thin horizontal line for shape match cuts (eyes, circles, screens); `band` strip with subject breaking out via cut-out matte; UI inserts (`cards`, `bar`, `number`, `converge`, `logo_flash`) flat on near-black with a faint blurred clip behind; `vsplit` for two opposing actions; counters "no. 1 no. 2 no. 3" side by side.
- Transitions: `whip`/`whipL` (fast horizontal slide with motion blur), `zoom` (lands from 165%), `bulge` (lens bulge + zoom), `cut`; no rotations/spins; outgoing shot stays still underneath so nothing reveals black. Flashes: 2-frame invert on most insert entries; 3-frame white presenter silhouette on black for a hard moment.
- Look layers: halftone overlay 24%, oval vignette 42%, fine grain 4.
- Process: EDL as single source of truth; deterministic render; stills contact sheets before full renders; QA checklist (no empty edges mid-transition, nothing over eyes/mouth, nothing in bottom fifth, every insert moves, footage matches the words).
- Generated B-roll prompt template with explicit "HARD FAILURE CONDITION" clauses (framing, second-by-second action, unknown faces, wardrobe bans, look, counts).

### Dependencies
macOS; Python 3.9+ with numpy, faster-whisper, imageio-ffmpeg; ffmpeg with libass; optional Xcode CLT `swiftc` + Apple Vision/CoreImage/AVFoundation for person/subject mattes; system fonts Didot, Didot Bold, Helvetica Neue; optional Higgsfield Seedance 2.5 (paid credits) for generated B-roll; free stock (Pexels, Pixabay, Mixkit, Wikimedia Commons).

### Licence
- No licence file found. No copyright statement in `SKILL.md` or references. `assets/fonts/OFL.txt` covers Anton only ("Copyright 2020 The Anton Project Authors", SIL OFL 1.1).
- Redistribution: not permitted by default for the code/docs.
- Bundled media: Anton font rights stated (OFL). `halftone_1080x1920.png` rights not stated. `example_edl.json` reproduces a real client production ("68 rounds of client notes"); its rights are not stated.

### Verdict: adapt independently
No licence for the skill itself. The style guide is specific (sizes, positions, colours, animation recipes) and maps well onto LayerStage's vertical templates; reimplement. Anton can be sourced directly from Google Fonts under OFL.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `pause-tightening` | keep 0.22 s after sentences, 0.14 s inside; manual removal ranges for false starts | voiceover-with-word-timing, ffmpeg |
| `voice-master-14-lufs` | master the cut voice to −14 LUFS integrated, −1.5 dBTP | ffmpeg, loudness-metering |
| `centre-stack-layout` | lead-in / big word / subtitle stack centred in y 700–1360, under the neck on presenter beats, nothing in the bottom fifth | html-renderer, face-tracking (optional) |
| `anton-build-animation` | letters arrive in random order stretched and outlined, fill, lock in 3–5 stepped 2-frame jumps; random-letter dissolve exit | html-renderer, fonts |
| `didot-soft-accent` | serif accent fades from blur with 94→100% grow | html-renderer, fonts |
| `word-timed-subtitles` | 2–4 word chunks, each word on its spoken time, line lands 108→100% | voiceover-with-word-timing, html-renderer |
| `wide-tight-framing` | two fixed presenter framings alternating at cuts, 3% push, 100→122% punch over 0.18 s before inserts | footage |
| `bw-paper-tint-broll` | B-roll luminance, contrast +42, tint #0E0C0E→#EDE6DE; ≤ 1/3 shots in colour | ffmpeg or webgl, footage |
| `colour-figures-on-bw` | matte coloured figures kept in colour over a B&W shot | person-matte, footage |
| `split-presenter-9x16` | footage top half, presenter bottom half, thin divider; presenter persists across consecutive splits | footage, html-renderer |
| `photo-on-photo-stack` | each new clip lands on top of the previous with offset and shadow | html-renderer, footage |
| `frame-shape-match-cut` | rectangle opens from a thin line; similar shapes cut inside the same frame | html-renderer, footage |
| `band-breakout` | footage shown in a horizontal band, cut-out subject breaks out of the strip | person-matte, footage |
| `camera-move-transitions` | whip with horizontal motion blur, zoom-in landing from 165%, lens bulge; never reveal black | html-renderer or webgl |
| `invert-silhouette-flash` | 2-frame invert on insert entries; 3-frame white silhouette on black for hard moments | person-matte, html-renderer |
| `halftone-vignette-grain` | halftone overlay 24%, oval vignette 42%, fine grain | webgl or ffmpeg |
| `edl-stills-revision-loop` | EDL-driven deterministic render, validator, stills contact sheet, versioned revision rounds | edl-schema, html-renderer |

---

## 7. Claude_edit_skill.zip — `editorial-film-edit` (code only)

### Files
- 12 entries, 0.08 MB. By extension: 6 `.js`, 4 `.DS_Store` (2 under `__MACOSX/`), 1 `.css`, 1 `.md`.
- Notable folders: `Claude edit skill/implementation/browser-reference/` (`engine.js`, `picture.js`, `typeLayers.js`, `captions.js`, `split-layout.js`, `fonts.js`, `reel.css`).
- Scripts: yes (JavaScript ES modules). Binaries: only macOS `.DS_Store` metadata. Music, video, fonts, images: none.
- `SKILL.md` references `references/style-guide.md` etc., which are NOT in this archive (they are in archive 8). All shared files are byte-identical to archive 8.

### Purpose and workflow
Same `SKILL.md` as archive 8: edit footage in a soft archival editorial style with kinetic text, temporal film grain, bloom, masks and presenter splits; preserve source duration/order/speech by default; test light/dark inserts, B&W, typography, a split and a mask before a full export; deliver MP4 + editable project + sources list + version without music.

### Techniques taught (specific, from the code)
- `engine.js`: everything is a pure function of absolute time t (scrub-exact); key tracks `[[t, value, ease]]`, ease on a key shapes the arriving segment; layer `in`/`out` shorthands compile to keys; exits start from the property's current value; camera presets with `{t, to, dur, ease}` moves; `posterT()` for selective stepped time.
- `picture.js` (WebGL): bright-pass + 4× downsample, separable 13-tap Gaussian (σ ≈ 3.2 texels at quarter res) → bloom; main pass: gate weave → softness → bloom/halation → grade (doc / light neutral B&W / film) → print + archive age → vignette → grain in film coordinates → dust/scratches → flash. Grain is jittered-blob sparse-convolution noise, one Gaussian blob per cell over a 3×3 neighbourhood, two octaves (1.15 px fine cells, 2.6 px coarse with ~10% of the variance), hashed with (cell, frame) so it is independent every frame, weighted by luminance (less in shadows/highlights), using sine-free hashes. The comments document why an earlier grain looked like a "static sticker" (translated single noise field, screen-space grain under a moving picture, frame index modulo 997 repeating at 39.9 s).
- Safe starting values: `grainIns 0.018`, `grainSize 1.15`, `grainColor 0`, `bloom 0.12`, `bloomThr 0.68`, `film 0`, `age 0`, `halation 0`, `vignette 0`.
- `typeLayers.js`: DOM emphasis text driven by t; enters `soft|blur|rise|cut|type|wipe|slam|pop|blurpop|draw|flicker`, exits `cut|blur|fade (0.12 s)|drift (0.28 s)`; per-word reveal on spoken words; continuous drift/sway/tracking over the layer's whole life that does not reset at picture cuts; per-layer posterize windows (stop-motion steps) while picture and grain run at full rate; `*word*` → italic serif accent; readability halo option.
- `captions.js`: bold white grotesque, words appear one by one in their final place as spoken, lines justified across a shared width, key words in italic Didot; a chunk keeps one position for its whole life across picture cuts; words arrive with expo-out 0.24 s, small rise and light blur; block drifts up slowly.
- `split-layout.js`: restrained push entry only for horizontal splits containing one presenter; insert keeps its final crop during the slide; presenter re-cropped, never squeezed; grain/effect region follows the panel.
- `fonts.js`: exactly three families (sans Helvetica Neue, serif Didot, mono Menlo); heavy words are weight 800 of the sans, not a fourth family.

### Dependencies
Browser DOM, 2D canvas, WebGL (no fallback), `document.fonts`; caller must supply stage, media loader, masks, frame capture, audio mix and encoder (e.g. ffmpeg). Fonts Helvetica Neue / Didot / Menlo (macOS system fonts). Optional Higgsfield/Seedance 2.5 for generated inserts (paid). No package.json, no third-party JS imports.

### Licence
- No licence file found. No copyright notice. `engine.js` header: "Authored by Claude Opus 5.5 for OPUS 5.5 talking-head reel A_v01." No package.json.
- Redistribution: not permitted by default (unknown owner; no grant).
- Bundled media: none.

### Verdict: adapt independently
No licence, so do not copy the JS. The approaches (frame-hashed temporal grain, multi-scale bloom, posterized type clocks, cross-cut caption continuity, presenter split geometry) are well documented and can be reimplemented in LayerStage's renderer.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `temporal-film-grain` | jittered-blob grain, 2 octaves, hashed by (cell, frame index), luminance-weighted, in film coordinates | webgl, html-renderer |
| `highlight-bloom` | soft-knee bright pass, 4× downsample, separable Gaussian, restrained mix (0.12 at threshold 0.68) | webgl |
| `soft-bright-bw` | neutral B&W with open midtones, controlled blacks, smooth highlights, no split toning | webgl or ffmpeg |
| `posterized-type-motion` | stepped text animation at 10–15 updates/s (every 2 frames at 25 fps) while picture runs full rate | html-renderer |
| `continuous-type-across-cuts` | text layers keep position and an unbroken drift clock across picture cuts | html-renderer |
| `justified-word-captions` | words appear one by one in final justified positions, italic serif accents, expo-out 0.24 s rise + blur | voiceover-with-word-timing, html-renderer |
| `presenter-split-entry` | insert panel slides in over 0.3–0.45 s, presenter re-cropped not squeezed, grain region follows the panel | footage, html-renderer |
| `three-font-roles` | sans / editorial serif / mono only; bold is a weight, not a new family | fonts |
| `time-pure-engine` | every layer property a pure function of t with eased key tracks, so scrubbing equals rendering | html-renderer |

---

## 8. editorial-film-edit.zip — `editorial-film-edit` (full package)

### Files
- 29 files, 35.22 MB. By extension: 8 `.jpg`, 6 `.js`, 5 `.md`, 4 `.png`, 4 `.mp4`, 1 `.css`, 1 `.json`.
- Notable folders: `references/videos/` (4 silent MP4 copies of Instagram reels, 2.0–9.8 MB each), `references/frames/` (8 contact/dense frame sheets derived from them), `references/photos/` (4 user-supplied collage/equipment photos), `references/*.md` (style guide, reference map, implementation guide, revision checklist), `implementation/browser-reference/` (identical to archive 7).
- Scripts: yes (JS). Binaries: none. Music/audio: none (videos are silent). Video: 4 MP4. Fonts: none. Images: 12.
- Only text/markdown/json files were read; media were listed only.

### Purpose and workflow
As archive 7, plus the written style system. The style guide describes a soft archival editorial look: cream and charcoal base, dusty ochre and muted oxide red accents, physically convincing paper collages, one focal point per frame, meaning-driven cuts, lively fine temporal grain, soft bloom, bright soft B&W, three font roles, soft active type with selective stepped motion, text behind a person with real masks, and a calm presenter split entry.

### Techniques taught (specific, beyond archive 7)
- Art direction: archival materials chosen for the topic (CRTs/cables/labs only for technology stories); limited meaningful collage elements, scale differences, real paper edges, delicate shadows; technical labels and red markings only when tied to the topic; no pseudo-documentary details that could pass illustration off as evidence.
- Grain rules: fine, mostly monochrome, new pattern every master frame, seed from the integer output-frame index, weaker at tonal extremes; calibrate on real light and dark frames at full res and on the final encode; treatment belongs to the insert region in splits; keep presenter skin, interfaces and info graphics clean by default; dust/scratches/flicker off unless requested.
- Bloom rules: gradual threshold, multi-scale soft blur, preserve lamp shapes and thin lettering, no grey veil; bloom/grain/aging/exposure/halation independently controllable; protect white captions from coloured halos; B&W must not get orange/red outlines.
- Type timing starting values: accent entrance 0.2–0.45 s, exit 0.15–0.25 s; stepped motion 10–15 updates/s; a phrase may continue across a cut while the thought continues.
- Text behind a person: background → text → exact foreground cutout, mask tied to exact source/time/crop; check hair, glasses, fingers across consecutive frames; never show hidden letters translucently through a body; if the mask is unstable, don't occlude.
- Presenter split: panel enters calmly from left or right over 0.3–0.45 s with soft ease, only when a presenter and insert are both visible.
- Delivery QA: verify resolution, PAR, fps, frame count, duration, colour; fully decode the final file; watch and listen at normal speed; check both sides of each transition; distinguish viewing/listening/technical checks in the report; deliver a version without added music.
- Reference timing windows (described in `reference-map.md`): words appearing in sequence around a seated figure (~55.12–55.48 s), a large numeral persisting across a cut to an interview (~72.64 s), a large sans phrase settling then continuing over changing images (~1.875–2.50 s), words accumulating around and partly occluded by the presenter (~2.28 s).

### Dependencies
Same as archive 7 (browser/WebGL renderer, frame capture, ffmpeg encoder, mask tool, transcript; macOS fonts Helvetica Neue / Didot / Menlo). Optional Higgsfield + Seedance 2.5 with an agreed budget.

### Licence
- No licence file found. No copyright notice for the skill text or code.
- `references/media-manifest.json` (revision 3, prepared 2026-10-10): every photo and video entry has `"rights": "Reference only; no reuse license inferred."`. Videos are saved copies of `instagram.com/reel/DeL0qoEvYmD`, `Ddi7KJjsMjR`, `DeKZK_ZNbUN`, `DduIcDJI3vP`; photos are "user-supplied-photo-reference" with `source_url: null`. Pinterest links listed with `"pinterest_viewed": false`.
- `SKILL.md`: "The local examples demonstrate motion and materials, but do not grant permission to automatically include them as B-roll in a new video."
- Redistribution: not permitted. The MP4s and frames are copies of third-party Instagram content and must not be redistributed or shipped with LayerStage.

### Verdict: reference only
The package's distinguishing content is third-party reference media explicitly marked reference-only, and its code is byte-identical to archive 7 (which has no licence). Use the written style guide as design input for LayerStage's own implementation (tracked under archive 7's technique ids) and do not copy any file from this archive.

### Techniques worth implementing in LayerStage
| id | description | prerequisites |
|---|---|---|
| `archival-collage-art-direction` | cream/charcoal base, ochre and oxide-red accents, real paper edges, one focal point per frame, topic-appropriate archive objects | images, html-renderer |
| `grain-calibration-qa` | calibrate grain on real light/dark frames and the final encode; region-limited treatment that follows split panels | temporal-film-grain, ffmpeg |
| `masked-text-occlusion` | background → text → exact foreground cutout, checked across consecutive frames; fall back to no occlusion if the mask is unstable | person-matte, html-renderer |
| `delivery-acceptance-checks` | verify dims/PAR/fps/frame count/duration, full decode, watch + listen, both sides of every transition, music-free version | ffmpeg |

---

## Security and safety notes (observed, not acted on)
- Agent-directed install prompts: `SETUP-PROMPT.txt` (V1–V3), `PROMPT.md` (archive 5) and the README of archive 4 instruct an agent to unzip/clone into `~/.claude/skills/` and run setup scripts. Not followed.
- Remote code execution at runtime: V1 `scripts/matte.py` line 39 `torch.hub.load('PeterL1n/RobustVideoMatting', 'mobilenetv3', trust_repo=True)` downloads and runs a GitHub repo's code. V1 `doctor.sh` downloads GSAP from jsDelivr and runs `npx hyperframes`.
- Dynamic code loading: archive 4 `scripts/fx.py` ~line 2066 executes `fx_private.py` if present next to it via `exec(...)`.
- Runtime package installs: archive 4 `scripts/words.py` runs `pip install faster-whisper` if missing; V1–V3 and archive 4 setup scripts `pip install` unpinned packages.
- Scraping/downloading: V1 `find-footage.py` uses `yt-dlp` YouTube search and archive.org/Mixkit/NASA/Commons endpoints; `capture.mjs` drives Chrome via CDP and clicks consent "Accept" buttons.
- System automation: archive 5 `ae_run.sh` drives After Effects via `osascript` and requires AE's "Allow Scripts to Write Files and Access Network".
- Paid services: V3 (Higgsfield Kling/GPT image), archive 5 (Higgsfield Seedance/Soul/ElevenLabs music), optional in archives 6–8.
- Unlicensed media: V2/V3 `music/song.m4a` (licence unconfirmed by the kit itself); archive 8 Instagram video copies.
