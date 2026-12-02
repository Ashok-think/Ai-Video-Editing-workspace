# Deploying the LayerStage website (Netlify)

The website is a static Astro site in `apps/website`. It builds to plain HTML, CSS, JavaScript and media in `apps/website/dist`. There is no server, database or account system, so it runs on Netlify's free plan, or on any static host.

The site uses no desktop package. Its dependencies are Astro, React (two small interactive islands, plus the hero rendered to static HTML), Tailwind CSS, GSAP and Lucide icons. Nothing from Electron, FFmpeg, Python, `@napi-rs/canvas` or the desktop engine is installed or built.

## Run it locally

From the repository root:

```powershell
pnpm install --filter @layerstage/website
pnpm --filter @layerstage/website dev        # http://localhost:5180
pnpm --filter @layerstage/website build      # writes apps/website/dist
pnpm --filter @layerstage/website preview    # serves dist on http://localhost:4180
```

## Netlify settings

Create one Netlify site from the existing GitHub repository (`Ashok-think/Ai-Video-Editing-workspace`): **Add new site → Import an existing project → GitHub**. Do not create a new repository.

| Setting | Value |
| --- | --- |
| Base directory | leave empty (the repository root, where `pnpm-lock.yaml` and `pnpm-workspace.yaml` are) |
| Package directory | `apps/website` |
| Build command | `pnpm --filter @layerstage/website run build` |
| Publish directory | `apps/website/dist` |
| Functions directory | leave empty |

`apps/website/netlify.toml` holds the build command, publish directory, cache and security headers, and these build environment variables, so the UI only needs the **Package directory**:

| Variable | Value | Why |
| --- | --- | --- |
| `NODE_VERSION` | `24` | Node 24's built-in Corepack supports the `pnpm@12.18.0` named in the root `package.json`. Netlify users have reported Corepack failures with pnpm 12 on Node 26 (Netlify forum, September 2026). |
| `PNPM_FLAGS` | `--filter @layerstage/website` | Netlify's install step then installs only the website. A full install would also fetch Electron, `ffmpeg-static` and Playwright and run their download scripts. |

Optional: set `SITE_URL` (for example `https://layerstage.netlify.app`) in **Site configuration → Environment variables**. It adds canonical links and full `og:image` addresses.

The `ignore` command in `netlify.toml` skips a deploy when a commit changes nothing in `apps/website` or the lockfile, so desktop-only commits do not use build minutes.

Netlify serves `dist/404.html` for missing pages automatically.

### What was checked before handing this over

- `pnpm install --filter @layerstage/website` and the production build were run on Windows in this repository.
- The build output was served locally and checked with Lighthouse and Playwright at desktop and phone sizes. The report in `docs/hackathon/WEBSITE_AND_RELEASE_REPORT.md` has the measured numbers.
- A real Netlify build has not been run yet. It needs the owner's Netlify account; the first deploy log will confirm the Node and pnpm versions.

## Installers are not hosted here

The Windows installer is about 134 MB. It goes on **GitHub Releases**, never into this site or the Git tree; the site only links to it.

The release facts live in one file: `apps/website/src/data/release.ts`. It holds the version, file name, size, SHA-256, release repository and whether the release is published. Every page reads it.

### Publishing a release (needs the owner's approval)

1. Choose where releases live. The app's updater and `docs/RELEASING.md` use the public repository `Ashok-think/layerstage-releases`, which does not exist yet. Create it, or make the source repository public and publish there; then set `releases` in `release.ts` to match.
2. Upload the installer, its `.blockmap`, `latest.yml` and `SHA256SUMS.txt` to a release tagged `v<version>`. With the GitHub CLI:
   ```powershell
   gh release create v4.5.10 --repo Ashok-think/layerstage-releases --draft --title "LayerStage 4.5.10" --notes-file docs/hackathon/RELEASE_NOTES_4.5.10.md `
     "C:\LayerStage\research\release-4.5.10\LayerStage-4.5.10-windows-x64-setup.exe" `
     "C:\LayerStage\research\release-4.5.10\LayerStage-4.5.10-windows-x64-setup.exe.blockmap" `
     "C:\LayerStage\research\release-4.5.10\latest.yml" `
     docs/hackathon/SHA256SUMS.txt
   ```
3. Check the uploaded file's SHA-256 against `release.ts`. If the release workflow built a new installer instead, measure that file and update `bytes` and `sha256`.
4. Publish the draft, set `status: "published"` in `release.ts`, and push: Netlify redeploys. Until then the download centre says the release is not published and links nowhere.

## Watch Demo

The button plays `public/media/demo/walkthrough.mp4`, a silent screen recording of the app made by `apps/desktop/e2e-electron/website-shots.spec.ts`. To use a YouTube demo instead, set `DEMO.youtubeId` in `release.ts`; the YouTube player then loads only when someone presses the button.

## The hero component

`src/components/ui/saas-hero.tsx` is adapted from the 21st.dev "SaaS template" hero. It lives in `components/ui`, the folder shadcn and 21st.dev components expect, so more of them can be added the same way (import with `@/components/ui/...`). It is rendered to static HTML at build time and sends no JavaScript. Unlike the original, it uses no images from `cdn.21st.dev` and no Google Fonts request: the screenshot is LayerStage's own and the violet light is CSS.

## Updating screenshots and media

- App screenshots: run `apps/desktop/e2e-electron/website-shots.spec.ts` against the packaged app (the steps are at the top of that file), then convert the PNGs to WebP at 960, 1600 and 2400 px wide.
- Showcase media: made with FFmpeg from real LayerStage exports. Loops are 8 seconds, muted, H.264 and VP9; full videos are H.264 with AAC at 1280 px wide. The report lists the commands.
