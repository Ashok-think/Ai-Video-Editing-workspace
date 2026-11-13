# Encoding and licensing (audit correction C4)

Not legal advice. This records facts measured in this repository and the decisions they lead to.

## What the prototype does

- Frames are rendered by Skia (`@napi-rs/canvas`, MIT) and streamed as raw RGBA to an **external FFmpeg process**.
- FFmpeg is found in this order: an explicit path, the `LAYERSTAGE_FFMPEG` environment variable, the `ffmpeg-static` development dependency, then `ffmpeg` on `PATH`.
- Every export writes `<file>.report.json` with the FFmpeg version, its full `configure` flags, the licence derived from those flags (`--enable-gpl` → GPL, `--enable-version3` → v3, `--enable-nonfree` → non-redistributable), the encoder used and a plain licensing note.
- Colour: RGBA is converted to BT.709 limited-range YUV 4:2:0 and tagged BT.709.

## Measured on 2026-11-13

| Item | Value |
|---|---|
| FFmpeg used in development and tests | 7.0.2-static from `ffmpeg-static` 5.3.0 (johnvansickle.com build) |
| Configure flags include | `--enable-gpl --enable-version3 --enable-static ... --enable-libx264 ... --enable-libvpx` |
| Derived licence | **GPL-3.0-or-later** |
| H.264 encoder | libx264 (GPL) |
| VP9 encoder | libvpx-vp9 (BSD) inside the same GPL build |

The same dependency installs a **different binary on each OS**. In CI on 2026-11-13 the licence check reported:

| OS (GitHub Actions runner) | Binary source per ffmpeg-static | Derived licence |
|---|---|---|
| Linux x64 | johnvansickle.com static build | GPL-3.0-or-later |
| Windows x64 | gyan.dev / BtbN build | GPL (export test passed with libx264) |
| macOS | evermeet.cx / osxexperts.net build | **non-free** (`--enable-nonfree`): must not be redistributed at all |

This is exactly why the licence is read from each binary's configure flags at export time rather than assumed.

So the H.264 path that is tested here is **libx264 in a GPL or non-free build**. That is fine for local development and for users who supply their own FFmpeg. It is **not** cleared for bundling inside a closed-source installer.

## Options for a distributable build (to decide before any release)

| Option | Licence picture | Patent picture | Work |
|---|---|---|---|
| A. User-supplied FFmpeg (`LAYERSTAGE_FFMPEG`) | Nothing bundled | User's responsibility | Settings screen and docs |
| B. Bundle an LGPL FFmpeg (no `--enable-gpl`) with VP9/AV1 only; export MP4 only via platform encoders | LGPL obligations (dynamic linking or separate process, notices, source offer) | VP9/AV1 royalty-free | Build pipeline per OS; verify `-buildconf` and encoders of the exact binary |
| C. LGPL FFmpeg plus OS hardware H.264: `h264_videotoolbox` (macOS), `h264_mf` (Windows Media Foundation), `h264_vaapi` (Linux, optional) | LGPL | OS vendor licenses the encoder on those platforms (to confirm with counsel) | Per-OS testing; quality and determinism differ from libx264 |
| D. Cisco OpenH264 binary downloaded at runtime by the user (`libopenh264`) | BSD wrapper; Cisco binary license | Cisco covers MPEG LA royalties only for its own downloaded binary | Download flow; the encoder code path already accepts `libopenh264` |
| E. WebCodecs `VideoEncoder` inside Electron | Chromium's licence | Uses platform encoders; availability varies | Different pipeline; encoder output not bit-identical across machines |

**Recommendation for the next step:** implement C with A as the override and keep WebM (VP9) as the always-available fallback. Before distribution, record `ffmpeg -buildconf` and `ffmpeg -encoders` for each shipped binary in CI and get a licence review. Keep the prototype's distribution separate from any commercial packaging.

## Other licences in use

| Component | Licence | Notes |
|---|---|---|
| Electron | MIT | Ships Chromium and its own `libffmpeg` (decoding only, proprietary codecs config) |
| @napi-rs/canvas (Skia) | MIT (Skia BSD-3-Clause) | Prebuilt native binaries |
| React, Zustand, Zod, @noble/hashes | MIT | |
| MCP TypeScript SDK v2 (`@modelcontextprotocol/server`, `/client`) | Apache-2.0 | |
| Anton, Archivo Black, Inter fonts | SIL OFL 1.1 | Notices in `examples/launch-kit/assets/` |
| ffmpeg-static | GPL-3.0-or-later | **Development dependency only** |

No GPL or AGPL application code, no non-commercial or gated AI model weights, and no OpenFilm, Remotion or HyperFrames code are used.
