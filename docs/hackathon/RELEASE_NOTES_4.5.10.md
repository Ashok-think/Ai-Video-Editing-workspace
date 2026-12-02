# LayerStage 4.5.10

A Windows creative workspace for videos and posters. Edit every layer yourself, or let Codex or Claude Code produce the video or poster in AI Studio.

## Download

| File | Size | SHA-256 |
| --- | --- | --- |
| `LayerStage-4.5.10-windows-x64-setup.exe` | 140,680,616 bytes (134 MB) | `35ff4b36d3b0657815f971abfef8a78ade3cdf08c789c1a8e28ca148c069ad71` |

Check the file in PowerShell before running it:

```powershell
Get-FileHash .\LayerStage-4.5.10-windows-x64-setup.exe -Algorithm SHA256
```

## System requirements

- Windows 10 or Windows 11, 64-bit (x64).
- About 420 MB of disk space for LayerStage, plus room for projects.
- FFmpeg (free) to export video. LayerStage installs it with winget when you press Install in the Setup Center.
- For AI Studio: Node.js 22 or newer, and Codex or Claude Code signed in with your own account. Narration uses your ElevenLabs account (optional).

## What is new

- **Setup Center** (Home, or Settings → Setup Center). It checks FFmpeg, Codex, Claude Code, ElevenLabs, Whisper, Python, faster-whisper, Earshot and your sound library. Each one shows green when it is found and red when it is missing. Programs install only when you press Install, and each shows its download size and source first.
- **Audio-first AI Studio.** Your script is used word for word, your own recording can drive the cut, and "no audio" means none.
- Eight studied video styles, including Kinetic launch, and five poster styles, as "Start in a style" cards on Home.
- Auto captions from the voice, in about 100 languages with faster-whisper, and "Apply to all captions".
- Sound effects are levelled when imported, and the same file is never added twice.
- Messages no longer point to Settings pages that do not exist.

## Install

1. Run the installer. Choose **Only for me** to install without administrator rights.
2. The installer is not code-signed yet, so Windows may show *Windows protected your PC*. Check the SHA-256 above; if it matches, choose **More info** → **Run anyway**. Keep SmartScreen and your antivirus turned on.
3. Open LayerStage, then open **Setup Center** on Home and install FFmpeg.

Full guide: the Setup Guide on the LayerStage website.

## Updates

From this version on, LayerStage checks this repository for new versions. It downloads an update in the background and installs it when you restart. Updates can be turned off in Settings → About.

## Known limitations

- The installer is not code-signed.
- FFmpeg is not bundled; the Setup Center installs it on request.
- AI Studio needs Codex or Claude Code with your own account. This release was run end to end with Codex.
- Windows only. There is no macOS, Linux or portable build in this release.

## Licences

LayerStage bundles fonts under the SIL Open Font License 1.1 or Apache 2.0, and sound effects and music beds under CC0. Their notices are in `THIRD_PARTY_NOTICES.md`, installed in the app's `resources` folder. FFmpeg, Python, Whisper, Earshot and the AI agents are separate programs with their own licences, installed only when you choose.
