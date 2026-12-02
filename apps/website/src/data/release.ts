/**
 * The one place the website reads release facts from. Update it when a release
 * is published (see DEPLOYMENT.md, "Publishing a release"):
 *
 * - status: "published" only after the GitHub release and its asset are public.
 * - bytes and sha256: measured from the exact file uploaded. A file rebuilt by
 *   the release workflow has a different checksum; measure that one.
 *
 * Measured for the 4.5.10 installer built on 2026-12-02 (release-4.5.10), published on
 * 3 December 2026 at github.com/Ashok-think/layerstage-releases/releases/tag/v4.5.10.
 * The downloaded asset was checked against this SHA-256.
 */
export interface Release {
  product: string;
  version: string;
  date: string;
  status: "published" | "unpublished";
  file: string;
  bytes: number;
  sha256: string;
  installedBytes: number;
  os: string;
  arch: string;
  /** Where installers are published (electron-builder `publish` and docs/RELEASING.md). */
  releases: { owner: string; repo: string };
  /** The source code repository (git remote). */
  source: { owner: string; repo: string; public: boolean };
  signed: boolean;
  autoUpdates: boolean;
  portable: boolean;
}

export const RELEASE: Release = {
  product: "LayerStage",
  version: "4.5.10",
  date: "2 December 2026",
  status: "published",
  file: "LayerStage-4.5.10-windows-x64-setup.exe",
  bytes: 140_680_616,
  sha256: "35ff4b36d3b0657815f971abfef8a78ade3cdf08c789c1a8e28ca148c069ad71",
  installedBytes: 440_365_366,
  os: "Windows 10 or Windows 11, 64-bit",
  arch: "x64",
  releases: { owner: "Ashok-think", repo: "layerstage-releases" },
  source: { owner: "Ashok-think", repo: "Ai-Video-Editing-workspace", public: false },
  signed: false,
  /** Installed copies check the releases repository, download in the background and install on restart. */
  autoUpdates: true,
  portable: false,
};

/**
 * Watch Demo. Until a YouTube demo exists, the site plays its own screen recording
 * (public/media/demo/walkthrough.mp4). Set youtubeId to the video's id once it is
 * uploaded: the player is then loaded only when someone presses Watch Demo.
 */
export const DEMO: { youtubeId?: string; recording: string; poster: string; caption: string } = {
  recording: "/media/demo/walkthrough.mp4",
  poster: "/media/demo/walkthrough-poster.webp",
  caption: "A silent screen recording of the LayerStage 4.5.10 app, driven by a test script: Home, a video project playing, a poster, Circle to Change, an AI Studio brief and the Setup Center.",
};

export const TAG = `v${RELEASE.version}`;
export const RELEASES_URL = `https://github.com/${RELEASE.releases.owner}/${RELEASE.releases.repo}/releases`;
export const RELEASE_PAGE_URL = `${RELEASES_URL}/tag/${TAG}`;
export const ASSET_URL = `${RELEASES_URL}/download/${TAG}/${RELEASE.file}`;
export const SOURCE_URL = `https://github.com/${RELEASE.source.owner}/${RELEASE.source.repo}`;
export const published = RELEASE.status === "published";

/** "134 MB", in the binary megabytes Windows Explorer shows. */
export function megabytes(bytes: number): string {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}
