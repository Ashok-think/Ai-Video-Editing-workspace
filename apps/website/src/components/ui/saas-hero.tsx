/**
 * The LayerStage hero, adapted from the 21st.dev "SaaS template" hero: a centred
 * announcement pill, headline, lede and call to action, then the product picture
 * with a light rising behind its top edge. Changes from the original:
 * - LayerStage's copy, release facts and real app screenshot instead of the
 *   template's dashboard image; the light is the app's violet, drawn in CSS
 *   (no image from cdn.21st.dev, no Google Fonts request);
 * - the page navigation stays in Nav.astro, so this is only the hero;
 * - it is rendered to static HTML by Astro (no client directive), so it sends no
 *   JavaScript. Watch Demo is wired up by scripts/site.ts through data attributes.
 */
import { ArrowRight, Download, Play } from "lucide-react";
import { ASSET_URL, DEMO, RELEASE, megabytes, published } from "../../data/release.ts";

export interface SaasHeroProps {
  /** The announcement in the pill above the headline. */
  badge: string;
  badgeLink: { label: string; href: string };
  screenshot: { name: string; alt: string };
}

const buttonBase = "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-2 focus-visible:ring-offset-2 focus-visible:ring-offset-ink";

export default function SaasHero({ badge, badgeLink, screenshot }: SaasHeroProps) {
  const demo = DEMO.youtubeId ? { "data-view-youtube": DEMO.youtubeId } : { "data-view-video": DEMO.recording, "data-poster": DEMO.poster, "data-muted": "" };
  return (
    <section className="saas-hero relative flex flex-col items-center overflow-hidden px-5 pt-14 md:pt-20">
      <a href={badgeLink.href} className="hero-in hero-pill mb-8 inline-flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-line-2 bg-panel px-4 py-2 text-[13px] text-fg-2 no-underline transition-colors hover:border-muted hover:text-fg" style={{ ["--d" as string]: 0 }}>
        <span className="hero-pill-dot" aria-hidden="true" />
        <span>{badge}</span>
        <span className="inline-flex items-center gap-1 text-violet-2">
          {badgeLink.label} <ArrowRight size={13} aria-hidden="true" />
        </span>
      </a>

      <h1 className="hero-in saas-title mb-6 max-w-4xl text-center" style={{ ["--d" as string]: 1 }}>
        From imagination <br className="hidden sm:block" />
        to creation.
      </h1>

      <p className="hero-in mb-10 max-w-2xl text-center text-[17px] leading-relaxed text-fg-2 md:text-lg" style={{ ["--d" as string]: 2 }}>
        A creative workspace for videos, posters and everything in between. <br className="hidden md:block" />
        Edit it yourself or let AI bring your ideas to life.
      </p>

      <div className="hero-in relative z-10 mb-5 flex flex-wrap items-center justify-center gap-3" style={{ ["--d" as string]: 3 }}>
        <a href={published ? ASSET_URL : "/download/"} {...(published ? { rel: "noopener" } : {})} className={`${buttonBase} saas-cta h-12 px-7 text-base text-ink no-underline hover:scale-[1.03] active:scale-[0.98]`}>
          <Download size={18} aria-hidden="true" /> Download for Windows
        </a>
        <button type="button" {...demo} data-caption={DEMO.caption} className={`${buttonBase} h-12 border border-line-2 bg-ink px-6 text-base text-fg hover:border-muted hover:bg-panel`}>
          <Play size={17} aria-hidden="true" /> Watch Demo
        </button>
      </div>

      <p className="hero-in mb-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[13.5px] text-fg-2" style={{ ["--d" as string]: 4 }}>
        <span>Version {RELEASE.version}</span>
        <span aria-hidden="true">·</span>
        <span>{megabytes(RELEASE.bytes)} installer</span>
        <span aria-hidden="true">·</span>
        <span>Windows 10 and 11, 64-bit</span>
        <span aria-hidden="true">·</span>
        <span>Free</span>
      </p>
      <p className="hero-in mb-16 max-w-xl text-center text-[13px] leading-relaxed text-muted md:mb-20" style={{ ["--d" as string]: 4 }}>
        Video export needs FFmpeg, which is free; LayerStage installs it when you agree. AI features use your own Codex, Claude Code or ElevenLabs account.{" "}
        <a href="/setup/" className="text-violet-2">
          See what you need
        </a>
        .
      </p>

      <div className="saas-stage relative w-full max-w-6xl pb-6">
        <div className="saas-rise relative">
          <div className="saas-glow" aria-hidden="true" />
          <div className="saas-beam" aria-hidden="true" />
          <div className="saas-frame relative z-10">
            <img
              src={`/media/app/${screenshot.name}-1600.webp`}
              srcSet={`/media/app/${screenshot.name}-960.webp 960w, /media/app/${screenshot.name}-1600.webp 1600w, /media/app/${screenshot.name}-2400.webp 2400w`}
              sizes="(max-width: 1200px) 100vw, 1150px"
              width={1600}
              height={1000}
              alt={screenshot.alt}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="block h-auto w-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
