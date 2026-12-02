# LayerStage: website, Setup Center and release report

Status on 3 December 2026. Every result below was run or measured in this session unless it says otherwise.

## 1. What is live

| What | Where | Checked |
| --- | --- | --- |
| Website | https://layerstage.netlify.app | All pages return 200; the 404 page returns 404; cache and security headers present |
| Windows installer 4.5.10 | https://github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10 | Downloaded anonymously; SHA-256 matches |
| Auto-update feed | `latest.yml` in the same release | The packaged 4.5.10 app checked it and reported `latest` |
| Netlify ← GitHub | Push to `main` → Netlify build → production | Commit `99241f0` built on Netlify and was published (deploy `6b1081bd…`, state ready) |

## 2. Website

- **Folder:** `apps/website` (pnpm workspace package `@layerstage/website`).
- **Stack:** Astro 7.4 (static output), React 19 for two islands (feature tabs, before/after slider), Tailwind CSS 4, GSAP 3.15 with ScrollTrigger, Lucide icons, native HTML5 video. No desktop package is used.
- **Pages:** Home (`/`), Download centre (`/download/`), Setup Guide (`/setup/`), 404.
- **Hero:** `src/components/ui/saas-hero.tsx`, adapted from the 21st.dev "SaaS template" hero: centred pill, headline, download button and the real editor screenshot with a violet light above it. It renders to static HTML with no JavaScript and loads nothing from `cdn.21st.dev` or Google Fonts.
- **One source of release facts:** `src/data/release.ts` (version, file, bytes, SHA-256, repositories, published flag, demo video). Product counts are in `src/data/facts.ts`, each with the source file it was counted from. Showcase entries are in `src/data/showcase.ts`, with how each was made and its credits.
- **Animation:** CSS hero entrance; GSAP reveals, a scrubbed screenshot tilt, counting numbers, the workflow progress line, the architecture diagram and a pointer spotlight on cards. GSAP loads when the browser is idle, and never loads with `prefers-reduced-motion`. Native scrolling only; nothing is pinned.
- **Video:** showcase cards are muted 8-second loops (H.264 and VP9) with `preload="none"`. They play only while on screen, one at a time, never with reduced motion. Full videos load only in the viewer. Watch Demo plays the site's own recording until a YouTube id is set in `release.ts`.

Commands (from the repository root):

```powershell
pnpm install --filter @layerstage/website
pnpm --filter @layerstage/website dev       # http://localhost:5180
pnpm --filter @layerstage/website build     # apps/website/dist
pnpm --filter @layerstage/website preview   # http://localhost:4180
```

### Measured performance (Lighthouse 12, local production build)

| Page | Form | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Home | Mobile | 97 | 100 | 100 | 100 | 2.6 s | 0 | 10 ms |
| Home | Desktop | 100 | 100 | 100 | 100 | 0.7 s | 0 | 0 ms |
| Download | Mobile | 100 | 100 | 100 | 100 | 1.8 s | 0 | 50 ms |
| Download | Desktop | 100 | 100 | 100 | 100 | 0.4 s | 0 | 0 ms |
| Setup | Mobile | 100 | 100 | 100 | 100 | 1.9 s | 0 | 60 ms |
| Setup | Desktop | 100 | 100 | 100 | 100 | 0.4 s | 0 | 0 ms |

Lighthouse's mobile run simulates a slow phone and network. INP needs real visits, so it is not measured; TBT (lab) stands in for it. 60 FPS was not profiled frame by frame. All animations use transform, opacity or clip-path, and the large blur filters and backdrop blurs were removed after the first measurement.

Also checked with Playwright at 1440×900 and 390×844: no console errors, no failed requests, no page-wide sideways scroll, no content left hidden after reveals.

JavaScript: 5 KB site script on every page. GSAP is 116 KB, loaded when idle. React is 212 KB, loaded only when an island scrolls into view.

### Netlify settings

`apps/website/netlify.toml` holds the build. In the Netlify UI only **Package directory = `apps/website`** is set.

| Setting | Value |
| --- | --- |
| Site | `layerstage` (team "Ashok Kumar's team"), https://layerstage.netlify.app |
| Repository | `Ashok-think/Ai-Video-Editing-workspace`, branch `main` (private; read-only deploy key and push webhook) |
| Base directory | repository root |
| Package directory | `apps/website` |
| Build command | `pnpm --filter @layerstage/website run build` |
| Publish directory | `apps/website/dist` |
| Environment | `NODE_VERSION=24`, `PNPM_FLAGS=--filter @layerstage/website` |
| Skip builds | `ignore` runs `git diff` on `apps/website`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` |

Manual deploy, as asked: `netlify deploy --no-build --dir="<repo>\apps\website\dist" --prod --site ae8cca3b-1999-42ca-9365-ab50e0260855`. `--no-build` is needed because the CLI otherwise runs the build again from the repository root. The full path is needed because the CLI resolves `dist` against the root.

Full steps: `apps/website/DEPLOYMENT.md`.

## 3. Screenshots and media used

All of these are real: screenshots of the packaged 4.5.10 app, and exports made by LayerStage.

- App screenshots (`public/media/app`, WebP at 960/1600/2400 px): edit-video, edit-poster, circle-to-change, studio-brief, studio-elon, setup-center-first-run. They were taken by `apps/desktop/e2e-electron/website-shots.spec.ts` on copies of real projects. The first-run Setup Center was taken with an empty profile and no tools on PATH.
- Walkthrough (`public/media/demo/walkthrough.mp4`, 1.1 MB, silent): recorded by the same spec with scripted input. The caption says so.
- Showcase (`public/media/showcase`):

| Item | Made with | Provenance (from the project's history) |
| --- | --- | --- |
| Elon Musk: from $500 to space | AI Studio, Codex, ElevenLabs, Whisper | `Downloads\elon.mp4` (the person's final export). Labelled unofficial and not affiliated. |
| How was Earth born? | Edit mode, Codex in chat, then by hand | NASA and NASA/ESA (CC BY 4.0) images, CC0 music and sounds |
| How sunlight becomes electricity | AI Studio, Codex | Original diagrams. The narration is a Windows system voice, which the site says. |
| Form follows feeling | By hand, Swiss grid template | Photo: Wilfredor, CC0 |
| Two robots, one red planet | By hand, Photo on top template | NASA/JPL-Caltech/MSSS |
| Saturday, freshly baked | AI Studio | Photo: Missvain, CC0 |
| Sunday yoga | Agent layout, then by hand | Photo: Bali Real Estate, CC0 |
| Before and after | Two frames 3 s into the solar project's second scene, first render and after the requested revision | From the project's own asset files |

Media were made with FFmpeg. Loops: 8 s, 960 px, `libx264 -crf 27/28 -preset slow -movflags +faststart` and `libvpx-vp9 -crf 38/40`. Full videos: 1280 px, `-crf 23/24`, AAC 128 kb/s. Posters and stills: WebP quality 78 to 86.

### Assets still wanted from the owner

- A narrated demo video under three minutes on YouTube (Kiroween needs one). Its id goes in `DEMO.youtubeId`.
- Permission to keep the Elon Musk video public. It shows a real person and company names; it is labelled unofficial, but remove it if you prefer.
- A custom domain, if you want one instead of `layerstage.netlify.app`.

## 4. Setup Center (in the app)

Settings → Setup Center (also a card on Home). Three groups with real status:

- **Essential:** FFmpeg. Install runs `winget install --exact --id Gyan.FFmpeg.Essentials`. The app then finds the new `ffmpeg.exe` itself and remembers it.
- **AI connections:** Codex, Claude Code (from the agent checks the app already runs) and ElevenLabs (from LayerStage's MCP list and, when allowed, the servers set up in Codex and Claude Code). **Connect** opens the Settings page that owns each one. Nothing is installed or signed in for you.
- **Optional extras:** Whisper (pinned whisper.cpp and tiny.en, checked by SHA-256), Python 3.12 (winget, user scope), faster-whisper and Earshot (fixed commit, GitHub archive) in LayerStage's own Python folder, and your sound library (folder picker).
- Statuses: Installed, Missing, Configured, Not connected, Not set, Installing, Installation failed. Each install shows its size and source before you press it.
- Commands are fixed in the code, and the renderer can send only known ids. One install runs at a time, without administrator rights.
- Messages that pointed to Settings pages that do not exist were fixed.

Checked on this computer: all rows green. With a fresh profile, the rows were red, and Whisper (189 s), faster-whisper (108 s) and Earshot (250 s) really installed and turned green. The FFmpeg and Python winget installs were not run here, because both were already installed.

## 5. Windows release

| | |
| --- | --- |
| Version | 4.5.10 (patch bump per this repository's convention) |
| File | `LayerStage-4.5.10-windows-x64-setup.exe` |
| Size | 140,680,616 bytes (134 MB); installed about 420 MB |
| SHA-256 | `35ff4b36d3b0657815f971abfef8a78ade3cdf08c789c1a8e28ca148c069ad71` |
| Built | `C:\LayerStage\research\release-4.5.10` (NSIS, x64, per-user, folder can be changed) |
| Published | https://github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10, marked Latest |
| Assets | installer, `.blockmap`, `latest.yml` (update feed), `SHA256SUMS.txt` |
| Notes | `docs/hackathon/RELEASE_NOTES_4.5.10.md` (system requirements, setup, limitations, licences) |
| Signing | Not code-signed |

The releases repository `Ashok-think/layerstage-releases` was created in this session as a public repository with only a README. It is the one the app's updater and `docs/RELEASING.md` already named.

**Auto-update:** 4.5.10 checks the feed at start and every few hours, downloads in the background and installs on restart. Copies that already have the same feed address (the installed 4.5.8 on this PC does) will offer 4.5.10 on their next check.

**Next release:** bump `apps/desktop/package.json`, build with `electron-builder --win nsis --x64 --publish never`, run `C:\LayerStage\research\release-publish.ps1` (with the version changed), then update `release.ts` and push. The release workflow in `.github/workflows/release.yml` can do the upload instead once the `RELEASES_TOKEN` secret is added.

**Secret scan:** the packaged app (`app.asar`, `app-update.yml`) and the 140 changed files were searched for API keys, tokens, private keys, the owner's email and `C:\Users\ashok` paths. Nothing was found.

## 6. Judge access and AI accounts

- Judges can install, set up, open the example, edit, save and export without any account: `docs/hackathon/JUDGE_TESTING_GUIDE.md`.
- **Not solved: free access to a live AI Studio run.** Codex and Claude Code need paid plans, and no credential may be built in. Options for the owner:
  1. Ask the organisers whether judges bring their own Codex or Claude Code access (the usual case for agent tools), and say so on the submission page.
  2. Provide a time-limited, spend-capped API key in the private submission notes for judges only, used by Codex with an API key. It is never committed.
  3. Rely on the pre-made AI Studio examples and the demo video. They are clearly labelled as pre-made and are never presented as live.
- Kiroween rules page (https://kiroween.devpost.com/rules) returned 403 to automated fetches. The points below come from the 2025 rules guide and search results. **Check them yourself:**
  - **Public repository with an OSI open-source licence:** not met. `Ai-Video-Editing-workspace` is private and has no LICENSE, and the README says the code is proprietary until a licence is chosen. Choosing the licence and making the repository public is the owner's decision.
  - **`/.kiro` at the root, not ignored:** met (`.kiro/steering/git-workflow.md`). There are no Kiro specs or hooks in the repository.
  - **Demo video under three minutes:** not made yet.
  - **Project started in the submission window:** the first commit is 13 November 2026, inside 30 October to 4 December 2026.

## 7. Known limitations and open bugs

- The installer is unsigned, so SmartScreen warns.
- FFmpeg is not bundled (licence). The Setup Center installs it on request.
- AI Studio has been run end to end with Codex only. Claude Code shares the connection and tools but had no full production run in this session.
- A real Netlify build has run once (commit `99241f0`). Later changes to pnpm or Node versions on Netlify could break it; the deploy log will show it.
- One Electron test ("a failed production can retry its saved workspace after reopening") is timing-sensitive. Its first step waits up to 45 s for a capability check that loads the Python extras. It failed twice and passed on the third run.
- Each AI Studio job spends 15 to 45 s checking the Python extras, because the check imports Kokoro and torch, which are no longer used. This is not fixed.

## 8. Tests and builds run

- Desktop: typecheck (node, web, e2e) passed; unit tests 70 passed.
- Engine: typecheck passed; `sound-library` and `python-find` 17 passed.
- Agents: typecheck passed, 24 tests passed. Edits and MCP server: typecheck passed. MCP tests 62 passed, 1 skipped (on 4.5.9 code; changes since are text only).
- Browser e2e: 81 passed (with the Setup Center test).
- Electron e2e on 4.5.9 code: 25 passed, 3 skipped, 1 timing failure (see above). Packaged 4.5.10: website screenshot specs 3 passed; update check passed.
- Installer 4.5.10: built; `DESKTOP_BUILD 0`, `PACKAGE 0`.
- Website: `astro build` and `tsc` passed; Lighthouse and Playwright as above; Netlify production build passed.

## 9. Changed files

Commits `c85a31f`, `10b6f68` and `99241f0` on `main` (131 files). Main ones:

- Desktop: `apps/desktop/src/main/setup-service.ts`, `src/shared/setup.ts`, `src/renderer/src/components/SetupPage.tsx`, `src/main/index.ts`, Settings pages, the fixes for Settings paths that do not exist, `e2e-electron/website-shots.spec.ts`, tests.
- Engine: `python-find.ts`, `ffmpeg.ts` (finding FFmpeg after install), `earshot.ts` and `python-extras.ts` (pinned spec, hints), `pro.ts`.
- Website: everything under `apps/website`.
- Docs: `docs/hackathon/*`.

Three files were never touched and are still uncommitted, as agreed: `apps/desktop/e2e-electron/real-agent.spec.ts`, `packages/core/src/production.ts`, `packages/core/test/pro.test.ts`.

## 10. Needs the owner's approval

1. Choose an OSI licence, check third-party rights, and make the source repository public (Kiroween).
2. Decide how judges get AI Studio access (section 6).
3. Keep or remove the Elon Musk video on the public site.
4. Record the three-minute demo video and set its YouTube id.
5. Optional: code signing, a custom domain, and the `RELEASES_TOKEN` secret for the release workflow.
6. Optional: install 4.5.10 on this PC. The installed 4.5.8 will also offer it by itself.

## 11. Deployment checklist

- [x] Website builds on Windows and on Netlify (Linux).
- [x] Website live at https://layerstage.netlify.app with the correct download link.
- [x] Installer on GitHub Releases, checksum verified, marked Latest.
- [x] Update feed reachable from the packaged app.
- [x] Netlify redeploys on push to `main`.
- [x] No secrets or personal paths in the installer or the repository changes.
- [ ] Source repository public with a licence.
- [ ] Demo video.
- [ ] Judge AI access decided.
