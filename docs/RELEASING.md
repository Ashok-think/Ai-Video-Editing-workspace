# Releasing and auto-update

LayerStage updates itself with [electron-updater](https://www.electron.build/auto-update). There is no update server of our own. GitHub hosts the files:

- The app source stays in this private repository.
- Installers and the small `latest.yml`, `latest-mac.yml` and `latest-linux.yml` files go to the **public** repository `Ashok-think/layerstage-releases`. It holds no source code.
- Installed apps read those `.yml` files about 15 seconds after starting and then every 6 hours. When a newer version is listed, they download it in the background, check its SHA-512 hash and show **Restart to update**.

A private repository cannot be used for updates without putting a GitHub token inside the app, and anyone could read that token. That is why the releases live in their own public repository.

## What updates by itself

| Install | Update |
| --- | --- |
| Windows (NSIS `.exe`) | Downloads in the background. **Restart to update** installs it. |
| Linux AppImage | Same as Windows. |
| Linux `.deb` | Shows a download link. Install the new `.deb` over the old one. |
| macOS `.dmg` | Shows a download link. macOS only lets apps signed with an Apple Developer ID replace themselves. When builds are signed, change `canSelfUpdate` in `apps/desktop/src/main/updates.ts`. |

People can turn off automatic checks, or check right away, in **Settings → About**. Development builds (`pnpm dev`) never check. Setting `LAYERSTAGE_NO_UPDATES=1` turns checks off, which the tests use.

## One-time setup (about 5 minutes)

1. **Create the releases repository.** On GitHub choose **New repository**:
   - Owner `Ashok-think`, name `layerstage-releases`.
   - Visibility **Public**.
   - Tick **Add a README file**, so the repository has a first commit for release tags.
2. **Create a token** that can publish releases there. Go to GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → Generate new token:
   - Repository access: **Only select repositories** → `layerstage-releases`.
   - Permissions: **Contents: Read and write**.
   - Pick an expiry date and write it down. Releases fail after it, and you then make a new token.
3. **Save the token as a secret** in this repository: `Ai-Video-Editing-workspace` → Settings → Secrets and variables → Actions → **New repository secret**. Name it `RELEASES_TOKEN` and paste the token.

If you choose another owner or repository name, change it in three places: `publish` in `apps/desktop/electron-builder.yml`, `RELEASES_REPO` in `.github/workflows/release.yml`, and `RELEASES_URL` in `apps/desktop/src/shared/api.ts`.

## Publishing a version

1. Raise `"version"` in `apps/desktop/package.json`, for example `0.1.0` → `0.2.0`. Merge it into `main`.
2. Tag that commit and push the tag:

   ```sh
   git checkout main && git pull
   git tag v0.2.0
   git push origin v0.2.0
   ```

3. The **Release** workflow (`.github/workflows/release.yml`) runs:
   - It stops if the tag and the version differ.
   - It creates a draft release `v0.2.0` in `layerstage-releases`.
   - It builds on Windows, macOS and Linux and uploads the installers and `.yml` files to the draft.
   - Only after all three uploads succeed does it publish the draft. Apps never see half a release.
4. Installed apps pick up the new version within 6 hours, or at once with **Settings → About → Check for updates**.

If a build fails, the draft stays hidden. Fix the problem, delete the draft and the tag, then tag again:

```sh
git push origin :refs/tags/v0.2.0 && git tag -d v0.2.0
```

Never reuse a version number that was already published. Installed apps compare version numbers, so a republished `0.2.0` would not reach people who already have `0.2.0`.

## The first install

Auto-update starts from the first version that contains it (the next release after 0.1.0). Anyone on an older build installs once by hand from <https://github.com/Ashok-think/layerstage-releases/releases/latest>. From then on, updates arrive by themselves.
