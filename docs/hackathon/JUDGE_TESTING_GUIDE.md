# LayerStage: judge testing guide

LayerStage is a Windows desktop app for making videos and posters. You can edit every layer yourself, or connect Codex or Claude Code and let AI Studio produce the piece. This guide lets you test it without writing code.

- Website: https://layerstage.netlify.app
- Installer (GitHub Releases): https://github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10
- Version 4.5.10, Windows 10 or 11, 64-bit. Free.

## What needs an account, and what does not

| Part | Needs an account? | Who pays |
| --- | --- | --- |
| Installing, opening the example project, editing, saving, exporting | No | Free |
| FFmpeg (to export video) | No | Free |
| Whisper captions, faster-whisper, Earshot | No | Free, run on your computer |
| AI Studio (autonomous production) | Yes: Codex or Claude Code | Your OpenAI or Anthropic plan |
| Edit-mode chat | Yes: an agent, or an API key from any OpenAI-compatible provider (including free tiers or a local model) | That provider |
| Narration | Yes: ElevenLabs (optional) | Your ElevenLabs credits |

**Open issue (needs the owner's decision): free judge access to AI Studio is not solved.** AI Studio needs Codex or Claude Code, both tied to a paid plan. No key, token or password is built into the app, the website or the repository, and none should be. The options are listed in `WEBSITE_AND_RELEASE_REPORT.md` under "AI access for judges". Until one is chosen, judges can test everything except a live AI Studio run, and can look at finished AI Studio productions (below).

## 1. Install (about 5 minutes)

1. Download `LayerStage-4.5.10-windows-x64-setup.exe` (134 MB) from the release page above.
2. Optional: check the file in PowerShell. The result must be `35ff4b36d3b0657815f971abfef8a78ade3cdf08c789c1a8e28ca148c069ad71`.
   ```powershell
   Get-FileHash .\LayerStage-4.5.10-windows-x64-setup.exe -Algorithm SHA256
   ```
3. Run it and choose **Only for me** (no administrator rights needed).
4. The installer is not code-signed yet, so Windows may show *Windows protected your PC*. If the checksum matched, choose **More info** → **Run anyway**. Please do not turn off SmartScreen or antivirus.
5. Open LayerStage from the Start menu. **It worked if** the Home screen shows AI Creative Studio, Layer Editor and the **Launch kit** example.

## 2. Essential setup: FFmpeg (about 2 minutes)

1. On Home, open **Setup Center**.
2. Next to **FFmpeg**, press **Install**. LayerStage runs winget for the FFmpeg essentials build (110 MB) and shows progress.
3. **It worked if** the FFmpeg row turns green and says **Installed**.

No winget? Download the release essentials zip from https://www.gyan.dev/ffmpeg/builds/, extract it so `ffmpeg.exe` is at `C:\ffmpeg\bin\ffmpeg.exe`, then press **Check again**.

## 3. Test the editor with the example project (no account)

The **Launch kit** example is a real LayerStage project (`project.json`, its assets and revision history), shipped with the app. It is labelled **Example** on Home and is not AI-generated during your test.

1. Open **Launch kit** on Home.
2. Press Play to preview the video.
3. Click a text on the canvas. Change its words in the Inspector on the right, or its font, size or colour.
4. Drag a clip on the timeline to move it. Press **Ctrl+Z** to undo, **Ctrl+Y** to redo.
5. Changes save by themselves: the title bar shows `saved · r<number>`, and the number goes up with each change.
6. Press **Export** → **MP4**. **It worked if** the exports folder opens with the new video.

This flow is covered by an automated test that runs on the packaged app: `apps/desktop/e2e-electron/studio-workflow.spec.ts` ("Layer Editor manually edits, undoes, reopens and exports the example poster and video").

Also worth trying without an account:

- **Circle to Change:** press **Circle to change** above the canvas, draw around a title and type a request. LayerStage lists the layers inside the circle. Sending it needs an agent.
- **Posters:** Home → New poster → pick a template. Every word and photo is its own layer.
- **Setup Center:** Settings → Setup Center shows what is installed, in green or red.
- **Auto captions:** install Whisper (English) in the Setup Center (87 MB), then open the Captions panel on a video with a voice and press **Generate captions**.

## 4. Test AI Studio (needs Codex or Claude Code)

1. Install Node.js 22 or newer: `winget install --exact --id OpenJS.NodeJS.LTS`.
2. Install one agent and sign in once in a terminal:
   - Codex: `npm install -g @openai/codex`, then run `codex` and choose **Sign in with ChatGPT**.
   - Claude Code: `irm https://claude.ai/install.ps1 | iex`, then run `claude` and sign in.
3. Restart LayerStage. In Settings → **Connect agents**, press **Test**. **It worked if** it says **Ready**.
4. Home → **Open Creative Studio**. Write a brief, for example: "A 20-second 16:9 explainer about how a rainbow forms, clean motion graphics, no narration." Choose the agent and press **Auto Create**.
5. The timeline is locked while the agent works, and the panel shows each step. A short production takes several minutes with Codex; the agent's speed and limits depend on your plan.

Narration (optional): connect ElevenLabs in Codex (`codex mcp add elevenlabs --url https://api.elevenlabs.io/v1/mcp`) or Claude Code (`claude mcp add --transport http elevenlabs https://api.elevenlabs.io/v1/mcp`), sign in through `/mcp`, then tick **Let Claude Code and Codex in LayerStage use the MCP servers you added to them** in Settings → MCP servers.

### Finished AI Studio work you can watch without an account

The website's Showcase has real outputs, each labelled with how it was made:

- **Elon Musk: from $500 to space**: AI Studio with Codex, ElevenLabs narration, Whisper timing. An unofficial explainer made to test LayerStage.
- **How sunlight becomes electricity**: AI Studio with Codex. An early production with a Windows system voice.
- **Saturday, freshly baked**: a poster made in AI Studio.

These are pre-made examples, shown as videos and images. They are not live AI runs.

## 5. Updates

From 4.5.10 on, LayerStage checks GitHub Releases when it starts and every few hours. It downloads a new version in the background and installs it on restart. Settings → About shows the state and has **Check for updates**.

## If something goes wrong

- **Export fails:** FFmpeg is missing. The error has an **Open Setup Center** button.
- **Agent not connected:** check `codex --version` or `claude --version` and `node --version` in a new terminal, restart LayerStage, then press **Test**.
- **Installer will not run over an older copy:** close every LayerStage window (check Task Manager), then run it again.

More in the Setup Guide: https://layerstage.netlify.app/setup/
