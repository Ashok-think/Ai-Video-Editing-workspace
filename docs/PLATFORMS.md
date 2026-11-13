# Platforms: Windows, macOS, Linux now, Android later

## What Electron is, in plain words

LayerStage's editor is built with web technology (React and an HTML canvas). **Electron** is a free, open-source toolkit (MIT licence) that packages a web app together with its own copy of the Chromium browser engine and Node.js into a normal desktop program. Users install it like any other app and never see a browser. VS Code, Slack, Discord, Figma's desktop app and OpenFilm's desktop app are built the same way.

We use it because:

- One code base produces the Windows, macOS and Linux apps, and every platform runs the same Chromium. The preview therefore looks identical everywhere.
- The app can read and write project folders, run FFmpeg and use the native Skia renderer. A website cannot do those things.
- The editor runs inside a locked-down (sandboxed) window, and the file and export work happens in separate processes.

What it costs: installers are large (about 140 MB for the Linux AppImage measured here) and idle memory use is higher than a fully native app's.

## Desktop status

| Platform | Installer | Built | Launched and tested |
|---|---|---|---|
| Linux x64 | `LayerStage-<version>-linux-x86_64.AppImage`, `.deb` | AppImage built in the Kiro sandbox (141 MB). `.deb` needs `fpm`, which the sandbox lacks; the CI job builds it on Ubuntu | CI: Electron smoke test under a virtual display (open, edit, agent edit, MP4 export) |
| macOS arm64 and x64 | `LayerStage-<version>-macos-<arch>.dmg` (unsigned) | CI job | CI smoke test passed on macOS (run for commit `65adbe4`) |
| Windows x64 | `LayerStage-<version>-windows-x64-setup.exe` (NSIS) | CI job | CI smoke test on Windows |

How to get an installer: open the repository's **Actions** tab, choose the latest **Desktop installers** run, and download `LayerStage-windows`, `LayerStage-macos` or `LayerStage-linux` under **Artifacts**.

Preview builds are **unsigned**:
- **Windows:** SmartScreen will warn. Choose *More info* and then *Run anyway*.
- **macOS:** Right-click the app, choose *Open*, then confirm.
- **Linux AppImage:** `chmod +x` the file, then run it.

Code signing (an Apple Developer ID and a Windows code-signing certificate) is needed before a public release.

**Video export in installed builds:** FFmpeg is not bundled yet, for licensing reasons (see `specs/ENCODING_AND_LICENSING.md`). PNG export always works. For MP4 and WebM:
- install FFmpeg yourself (`winget install ffmpeg`, `brew install ffmpeg` or `apt install ffmpeg`), or
- set `LAYERSTAGE_FFMPEG` to the path of an `ffmpeg` binary.

## Android (later) and iOS (later)

Electron does not run on phones. The plan below reuses the parts that are already platform-neutral.

| Part | Desktop today | Android plan |
|---|---|---|
| Project format, validation, patches, undo (`@layerstage/core`) | Pure TypeScript | Same code, unchanged |
| Painter and hit testing (`@layerstage/render`) | Browser canvas in the editor | Same code in the Android WebView canvas |
| Editor UI (React) | Inside Electron | Same components, with a phone and tablet layout added (bottom sheet inspector, touch timeline) |
| Backend (open, save, export) | Electron main process plus Node | A new `Backend` implementation on **Capacitor** (MIT): Android storage APIs for project folders, plus video export through the browser's WebCodecs `VideoEncoder` (hardware H.264 through Android MediaCodec) and an MP4 muxer |
| MCP for agents | stdio server on the desktop | Not on the phone. Agents keep working on the desktop; the phone opens the same project through a synced folder |

The browser build (`pnpm dev:web`) already runs the full editor UI with no Node.js. The Playwright tests use it, so the move to Capacitor is mostly a new backend plus a touch layout, not a rewrite.

Why not switch to Tauri 2 (which supports desktop and mobile) now? Tauri uses each OS's own web view, which differs between Windows, macOS and Linux. It also has no Node.js, so the Skia renderer, the FFmpeg pipeline and the MCP server would need a Rust or sidecar rewrite. That is worth revisiting after the creator tests, not before.
