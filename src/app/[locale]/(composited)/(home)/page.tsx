import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import HomeArkHero, {HERO_OPENING_SCRIPT} from "@/app/[locale]/(composited)/(home)/_components/home-ark-hero";
import HomeLiveNumbers from "@/app/[locale]/(composited)/(home)/_components/home-live-numbers";
import HomeArkDay, {type HomeArkDayFrame} from "@/app/[locale]/(composited)/(home)/_components/home-ark-day";
import HomeArkPopulations from "@/app/[locale]/(composited)/(home)/_components/home-ark-populations";
import HomeLoopVideo from "@/app/[locale]/(composited)/(home)/_components/home-loop-video";
import HomeArkBand from "@/app/[locale]/(composited)/(home)/_components/home-ark-band";
import HomeRhythm from "@/app/[locale]/(composited)/(home)/_components/home-rhythm";
import {readHomeRhythmPick} from "@/data/ark-home-rhythm";
import HomeFoodChains from "@/app/[locale]/(composited)/(home)/_components/home-food-chains";
import {readArkFoodChainAboard, readArkFoodChainFeatured} from "@/data/ark-food-chain";
import {homeFoodChainCandidates, homeFoodChains} from "@/lib/home-food-chains";
import {arkIconUrl} from "@/ark-scene/placeholder-icon";
import Anchor from "@/app/[locale]/(composited)/_components/anchor";
import {ARK_HOW_IT_WORKS_HREF, HOW_IT_WORKS_HREF, TALK_HREF} from "@/data/public-navigation";
import PlatformStoreBadges from "@/components/store/platform-store-badges";
import {readArkHomeCounts} from "@/data/ark-home-counts";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {ARK_RENDER_IMAGE} from "@/lib/seo/ark-pages";
import {homeFeatureList} from "@/lib/seo/home-features";
import {homeJsonLd, jsonLdHtml} from "@/lib/seo/structured-data";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator, type ScopedTranslator} from "@/loaders/translation";
import {createDevRequestTimer, finishDevRequestTimer, timeDevStep} from "@/lib/dev-request-timing";
import {tideAt, weatherAt} from "@/lib/ark-clock";
import {daylightAt} from "@/lib/ark-daylight";

/**
 * The home page (landing lane S2, 2026-11-12): the live Ark first, then what it is made of, in pictures.
 *
 *   1. The hero: a real Komodo dragon (a frame of the owner's own footage), its capture card, then the push into the
 *      real Ark (a frame of it, then the live 3D world), behind the headline and the slogan.
 *   2. Who is aboard right now (the public read and the event log).
 *   3. From your camera to the Ark: a real capture, a Komodo dragon in the Ark, its talking model.
 *   4. A day on the Ark: one real day of the shared clock, as the reader scrolls.
 *   5. The food chain, from the stored food links (SEO lane S3's compact explorer).
 *   6. Populations over time, from the event log.
 *   7. Get the app.
 *
 * Words are few on purpose: the text pages (/ark/how-it-works, /ark/food-chain, /about) carry the explanation.
 * Honest by construction: the world is built from each animal's field guide and never called accurate; every number
 * is read live, and nothing personal reaches the page (no names, no chats, no problems).
 */

const ART = "/images/home/ark";

/** A day on the Ark: the frames drawn, each at its island hour of 10 November 2026 (island time is UTC). */
const DAY_FRAMES: Array<{key: string; hours: number}> = [
    {key: "0200", hours: 2},
    {key: "0600", hours: 6},
    {key: "1100", hours: 11},
    {key: "1400", hours: 14},
    {key: "1736", hours: 17.6},
    {key: "1824", hours: 18.4},
    {key: "2100", hours: 21}
];
const DAY_AT = Date.UTC(2026, 10, 10);

/** The hero's loading stages: the Ark's own `loader` words in the site's language (`lib/ark-loading.ts`). */
function arkLoaderStages(messages: Record<string, unknown>): {data: string; world: string} {
    const loader = ((messages.ark as {loader?: Record<string, unknown>} | undefined)?.loader ?? {}) as Record<string, unknown>;
    return {
        data: typeof loader.data === "string" ? loader.data : "Reading who is aboard",
        world: typeof loader.world === "string" ? loader.world : "Building the island"
    };
}

/** The capture (a player's public card, shown without their name) and the Komodo dragon aboard. */
const CAPTURED_AT = Date.UTC(2026, 9, 14);
const ABOARD_AT = Date.UTC(2026, 10, 9);

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

type HomePageProps = {
    params: {locale: string};
};

export async function generateMetadata({params}: HomePageProps): Promise<Metadata> {
    const locale = localeConfig.locales.includes(params.locale) ? params.locale : localeConfig.defaultLocale;
    const messages = await loadLocaleMessages(locale);
    const meta = (messages.meta || {}) as Record<string, unknown>;
    const fullTitle = typeof meta.fullTitle === "string" ? meta.fullTitle : "AnimalDex";
    const description = typeof meta.description === "string" ? meta.description : fullTitle;
    const canonicalPath = getLocalePath(locale);

    return {
        alternates: {
            canonical: canonicalPath,
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale)
            } as Record<string, string>)
        },
        // A page's openGraph replaces the layout's wholesale, so the brand card
        // has to be repeated here or the home page shares with no image at all.
        openGraph: {
            type: "website",
            url: canonicalPath,
            locale: getMetadataLocale(locale),
            title: fullTitle,
            description,
            siteName: "AnimalDex",
            images: [{url: ARK_RENDER_IMAGE, width: 1200, height: 630, alt: fullTitle}]
        },
        twitter: {
            card: "summary_large_image",
            title: fullTitle,
            description,
            images: [{url: ARK_RENDER_IMAGE, alt: fullTitle}]
        }
    };
}

function islandClock(ms: number, locale: string) {
    return new Intl.DateTimeFormat(locale, {hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC"}).format(new Date(ms));
}

function shortDate(ms: number, locale: string) {
    return new Intl.DateTimeFormat(locale, {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"}).format(new Date(ms));
}

/** The shared clock's words for one frame: its phase of the day, its weather and its tide, at that exact moment. */
function dayFrame(frame: {key: string; hours: number}, t: ScopedTranslator, locale: string): HomeArkDayFrame {
    const ms = DAY_AT + frame.hours * 3_600_000;
    const tide = tideAt(ms);
    const tideKey = tide.height > 0.75 * tide.amplitude ? "high" : tide.height < -0.75 * tide.amplitude ? "low" : tide.rising ? "rising" : "falling";
    const time = islandClock(ms, locale);
    const srcset = (format: string) => [960, 1600].map((width) => `${ART}/day-${frame.key}-${width}.${format} ${width}w`).join(", ");
    return {
        key: frame.key,
        hours: frame.hours,
        time,
        phase: t(`day.phase.${daylightAt(frame.hours).phase}`),
        weather: t(`day.weather.${weatherAt(ms).kind}`),
        tide: t(`day.tide.${tideKey}`),
        alt: t("day.frameAlt", {time}),
        avif: srcset("avif"),
        webp: srcset("webp")
    };
}

/** A section's head, the same everywhere: a numbered plate label over a hairline, the title, a line of intro. */
function SectionHead({index, eyebrow, title, intro, id}: {index: string; eyebrow: string; title: string; intro?: string; id: string}) {
    return (
        <header className="grid gap-y-4 md:grid-cols-12 md:gap-x-8">
            <p className="flex items-center gap-3 border-t border-line-200 pt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300 md:col-span-12">
                <span className="text-primary-200 [font-variant-numeric:tabular-nums]">{index}</span>
                <span>{eyebrow}</span>
            </p>
            <h2 id={id} className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:col-span-7 md:text-6xl">{title}</h2>
            {intro ? <p className="max-w-xl self-end text-base leading-relaxed text-ink-200 md:col-span-5 md:text-lg">{intro}</p> : null}
        </header>
    );
}

/** The figure's specimen label: what it is, its scientific name in italic, and where or when. */
function Specimen({name, latin, line}: {name: string; latin: string; line: string}) {
    return (
        <div className="absolute bottom-3 left-3 right-3 max-w-[18rem] rounded-sm bg-[#f4f1e8] px-3 py-2.5 text-[#13221a] shadow-[0_10px_30px_rgba(0,0,0,0.28)]">
            <p className="font-display text-lg font-bold leading-none">{name}</p>
            <p className="mt-1 text-[13px] italic leading-tight text-[#13221a]/75">{latin}</p>
            <p className="mt-2 border-t border-[#13221a]/15 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#13221a]/70">{line}</p>
        </div>
    );
}

function Picture({name, widths, alt, sizes, className, loading = "lazy", fetchPriority}: {name: string; widths: number[]; alt: string; sizes: string; className?: string; loading?: "lazy" | "eager"; fetchPriority?: "high" | "low" | "auto"}) {
    const set = (format: string) => widths.map((width) => `${ART}/${name}-${width}.${format} ${width}w`).join(", ");
    return (
        <picture>
            <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${ART}/${name}-${widths[0]}.webp`} srcSet={set("webp")} sizes={sizes} alt={alt} loading={loading} fetchPriority={fetchPriority} decoding="async" className={className} />
        </picture>
    );
}

/**
 * The official store badges (Apple's and Google's own artwork), with the placement each was clicked from. The server
 * renders both; after hydration the visitor's own store leads and the other is a text link (`PlatformStoreBadges`).
 */
function StoreBadges({locale, placement, t}: {locale: string; placement: "home_hero" | "home_download"; t: ScopedTranslator}) {
    return (
        <PlatformStoreBadges
            locale={locale}
            placement={placement}
            inheritPlacement={placement === "home_download"}
            art={ART}
            words={{appStore: t("app.appStore"), googlePlay: t("app.googlePlay"), alsoAppStore: t("app.alsoAppStore"), alsoGooglePlay: t("app.alsoGooglePlay")}}
        />
    );
}

export default async function Home({params}: HomePageProps) {
    const timer = createDevRequestTimer("home.page");
    const locale = localeConfig.locales.includes(params.locale) ? params.locale : localeConfig.defaultLocale;

    try {
        const [t, messages] = await timeDevStep(timer, "translations", () => Promise.all([
            getScopedTranslator(locale, "landing"),
            loadLocaleMessages(locale)
        ]));
        // Structured data (SEO lane S3, S1's audit): one app entity in the world positioning, no SearchAction.
        const homeSchema = homeJsonLd({
            locale,
            name: "AnimalDex",
            description: String((messages.meta as {description?: unknown} | undefined)?.description ?? ""),
            // The app itself in the talk positioning (`home.intro`): ask any animal anything, one small step, the shared Ark.
            appDescription: String((messages.home as {intro?: unknown} | undefined)?.intro ?? ""),
            image: ARK_RENDER_IMAGE,
            featureList: homeFeatureList(locale)
        });

        const posterWide = (format: string) => [1280, 1920, 2400].map((width) => `${ART}/poster-wide-${width}.${format} ${width}w`).join(", ");
        const posterTall = (format: string) => [640, 828, 1080].map((width) => `${ART}/poster-tall-${width}.${format} ${width}w`).join(", ");
        // (No clock or date: the poster is one fixed render, and a days-old stamp read as "now" on phones.)
        const posterCaption = t("hero.poster");
        // The opening's real frame: the owner's own footage of a wild Komodo dragon (Komodo Island, Komodo National Park, 14 October 2026),
        // one frame each for wide and tall screens, cut clear of passers-by (`public/images/home/ark/real-komodo-*`).
        const realWide = (format: string) => [1024, 1480].map((width) => `${ART}/real-komodo-wide-${width}.${format} ${width}w`).join(", ");
        const realTall = (format: string) => [480, 680].map((width) => `${ART}/real-komodo-tall-${width}.${format} ${width}w`).join(", ");
        const cardSizes = "(min-width: 1024px) 16rem, (min-width: 768px) 14rem, (min-width: 640px) 11rem, 8.75rem";
        const dayFrames = DAY_FRAMES.map((frame) => dayFrame(frame, t, locale));
        const plateSizes = "(min-width: 1024px) 28rem, (min-width: 640px) 45vw, 92vw";
        // Who eats whom, as a picture (owner, 2026-11-16: the explorer was "too complex and too much text for a landing
        // page, not visual at all"): three short chains of icons from the stored food links between the animals aboard.
        // The explorer itself (diet phrases, every predator and prey) is /ark/food-chain. Nothing when it can't be read.
        const foodRead = await readArkFoodChainAboard(3600).catch(() => null);
        const foodEntries = foodRead ? await readArkFoodChainFeatured(foodRead, 12).catch(() => []) : [];
        // (Only animals whose icon art exists: a generic figure in a picture of three reads as broken. One HEAD each, a day.)
        const drawn = new Set((await Promise.all(homeFoodChainCandidates(foodEntries).map((slug) =>
            fetch(arkIconUrl(slug), {method: "HEAD", next: {revalidate: 86_400}}).then((response) => (response.ok ? slug : null)).catch(() => null)
        ))).filter((slug): slug is string => slug !== null));
        const foodChains = homeFoodChains(foodEntries, 3, (species) => drawn.has(species.slug));
        // The Ark band's counts (CC 3): the public read's cached counts with the service role, once per ISR window.
        const arkCounts = await timeDevStep(timer, "ark-counts", () => readArkHomeCounts());
        // The rhythm section's animal (lane ark-sd-align): a named founder's animal aboard, by the day; none, no section.
        const rhythmPick = await timeDevStep(timer, "rhythm-pick", () => readHomeRhythmPick().catch(() => null));

        return (
            <>
                {/* No FAQPage: the questions left the page (2026-11-01), and the markup has to match what is shown. */}
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(homeSchema)}} />
                {/* The hero's real frame, fetched first; and whether the opening already played this session (before the first paint). */}
                <link rel="preload" as="image" type="image/avif" media="(min-width: 768px)" imageSrcSet={realWide("avif")} imageSizes="100vw" />
                <link rel="preload" as="image" type="image/avif" media="(max-width: 767px)" imageSrcSet={realTall("avif")} imageSizes="100vw" />
                <script dangerouslySetInnerHTML={{__html: HERO_OPENING_SCRIPT}} />

                {/* 1. The live Ark. */}
                <HomeArkHero
                    locale={locale}
                    lang={locale}
                    words={{
                        seeLive: t("hero.seeLive"),
                        loading: t("hero.loading"),
                        interact: t("hero.interact"),
                        interactDone: t("hero.interactDone"),
                        poster: posterCaption,
                        live: t("hero.live"),
                        sceneLabel: t("hero.sceneLabel"),
                        stages: arkLoaderStages(messages),
                        real: t("hero.real"),
                        replay: t("hero.replay")
                    }}
                    real={
                        <picture>
                            <source media="(min-width: 768px)" type="image/avif" srcSet={realWide("avif")} sizes="100vw" />
                            <source media="(min-width: 768px)" type="image/webp" srcSet={realWide("webp")} sizes="100vw" />
                            <source type="image/avif" srcSet={realTall("avif")} sizes="100vw" />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={`${ART}/real-komodo-tall-480.webp`}
                                srcSet={realTall("webp")}
                                sizes="100vw"
                                alt=""
                                fetchPriority="high"
                                className="h-full w-full object-cover object-[50%_20%] md:object-[50%_12%]"
                            />
                        </picture>
                    }
                    card={{
                        name: "Komodo Dragon",
                        latin: "Varanus komodoensis",
                        catchLine: t("steps.catchLabel", {date: shortDate(CAPTURED_AT, locale)}),
                        aboardLine: t("steps.aboardLabel", {date: shortDate(ABOARD_AT, locale)}),
                        catchArt: <Picture name="catch-komodo" widths={[480, 960]} alt="" sizes={cardSizes} className="h-full w-full object-cover" loading="eager" fetchPriority="low" />,
                        aboardArt: <Picture name="aboard-komodo" widths={[480, 720]} alt="" sizes={cardSizes} className="h-full w-full object-cover" loading="eager" fetchPriority="low" />
                    }}
                    poster={
                        <picture>
                            <source media="(min-width: 768px)" type="image/avif" srcSet={posterWide("avif")} sizes="100vw" />
                            <source media="(min-width: 768px)" type="image/webp" srcSet={posterWide("webp")} sizes="100vw" />
                            <source type="image/avif" srcSet={posterTall("avif")} sizes="100vw" />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                data-ark-poster=""
                                src={`${ART}/poster-tall-640.webp`}
                                srcSet={posterTall("webp")}
                                sizes="100vw"
                                alt={posterCaption}
                                fetchPriority="low"
                                className="h-full w-full object-cover object-[50%_40%] md:object-[38%_50%]"
                            />
                        </picture>
                    }
                >
                    <h1 className="max-w-5xl text-white">
                        <span className="block font-display text-[3.1rem] font-extrabold uppercase leading-[0.86] tracking-[-0.005em] [text-wrap:balance] sm:text-7xl lg:text-[6.25rem]">{t("hero.taglineLead")}</span>
                        {/* What the app does, first (R7, owner 2026-12-09): "Photograph any animal. It lives on and tells you its
                            story." in two lines, few words (owner, 2026-11-16: "easy to understand for the simplest of people").
                            The slogan stays in the description, the footer and the Organization's schema. */}
                        <span className="mt-3 block font-display-italic text-[2.1rem] font-semibold italic leading-[1.02] text-white/90 [text-wrap:balance] sm:text-5xl lg:mt-4 lg:text-[3.6rem]">{t("hero.taglineRest")}</span>
                    </h1>
                    {/* R7 (owner, 2026-12-09): the store badge is the hero's one button; the Ark is a quiet text link under it. */}
                    <div className="mt-7 flex flex-col items-start gap-y-3">
                        <StoreBadges locale={locale} placement="home_hero" t={t} />
                        <Link href="/ark" data-hero-ark-link="" className="inline-flex min-h-11 items-center gap-1.5 text-[0.8125rem] font-semibold text-white/70 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60">
                            {t("hero.explore")}
                            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                        </Link>
                    </div>
                </HomeArkHero>

                <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                    {/* 2. Who is aboard right now. */}
                    <section aria-labelledby="home-numbers-title" className="pt-10 md:pt-14">
                        <h2 id="home-numbers-title" className="mb-4 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300">{t("numbers.title")}</h2>
                        <HomeLiveNumbers
                            locale={locale}
                            words={{
                                title: t("numbers.title"),
                                animals: t("numbers.animals"),
                                species: t("numbers.species"),
                                founders: t("numbers.founders"),
                                births: t("numbers.births"),
                                meals: t("numbers.meals"),
                                extinct: t("numbers.extinct"),
                                populationsLost: t("numbers.populationsLost"),
                                loneLivesOne: t("numbers.loneLivesOne"),
                                loneLivesOther: t("numbers.loneLivesOther"),
                                changeDay: t("numbers.changeDay"),
                                changeWeek: t("numbers.changeWeek"),
                                asOf: t("numbers.asOf"),
                                unavailable: t("numbers.unavailable"),
                                hunts: {firstOn: t("numbers.huntsFirstOn"), firstIn: t("numbers.huntsFirstIn"), nextOn: t("numbers.huntsNextOn"), nextIn: t("numbers.huntsNextIn")},
                                top: t("numbers.top")
                            }}
                        />
                    </section>

                    {/* 3. From your camera to the Ark. */}
                    <section aria-labelledby="home-steps-title" className="pt-24 md:pt-32">
                        <SectionHead id="home-steps-title" index="01" eyebrow={t("steps.eyebrow")} title={t("steps.title")} />
                        <ol className="mt-10 grid gap-x-8 gap-y-12 md:mt-14 sm:grid-cols-2 lg:grid-cols-3">
                            <li>
                                <figure>
                                    <div className="relative aspect-[4/5] overflow-hidden rounded-sm bg-surface-900">
                                        <Picture name="catch-komodo" widths={[480, 960]} alt={t("steps.catchAlt")} sizes={plateSizes} className="h-full w-full object-cover" />
                                        <Specimen name="Komodo Dragon" latin="Varanus komodoensis" line={t("steps.catchLabel", {date: shortDate(CAPTURED_AT, locale)})} />
                                    </div>
                                    <figcaption className="mt-5 grid grid-cols-[3.5rem_1fr] gap-x-3">
                                        <span className="pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary-200">{t("steps.fig", {n: "2a"})}</span>
                                        <span>
                                            <span className="block font-display text-3xl font-bold leading-none text-white">{t("steps.catchTitle")}</span>
                                            <span className="mt-2 block text-base leading-relaxed text-ink-200">{t("steps.catchBody")}</span>
                                        </span>
                                    </figcaption>
                                </figure>
                            </li>
                            <li>
                                <figure>
                                    <div className="relative aspect-[4/5] overflow-hidden rounded-sm bg-surface-900">
                                        <Picture name="aboard-komodo" widths={[480, 720]} alt={t("steps.aboardAlt")} sizes={plateSizes} className="h-full w-full object-cover" />
                                        <Specimen name="Komodo Dragon" latin="Varanus komodoensis" line={t("steps.aboardLabel", {date: shortDate(ABOARD_AT, locale)})} />
                                    </div>
                                    <figcaption className="mt-5 grid grid-cols-[3.5rem_1fr] gap-x-3">
                                        <span className="pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary-200">{t("steps.fig", {n: "2b"})}</span>
                                        <span>
                                            <span className="block font-display text-3xl font-bold leading-none text-white">{t("steps.aboardTitle")}</span>
                                            <span className="mt-2 block text-base leading-relaxed text-ink-200">{t("steps.aboardBody")}</span>
                                        </span>
                                    </figcaption>
                                </figure>
                            </li>
                            <li className="sm:col-span-2 lg:col-span-1">
                                <figure className="sm:mx-auto sm:max-w-[calc(50%-1rem)] lg:max-w-none">
                                    <div className="theme-dark relative aspect-[4/5] overflow-hidden rounded-sm bg-[#3a2a17]">
                                        <HomeLoopVideo
                                            sources={[{src: `${ART}/talk-komodo.webm`, type: "video/webm"}, {src: `${ART}/talk-komodo.mp4`, type: "video/mp4"}]}
                                            poster={`${ART}/talk-komodo-960.webp`}
                                            label={t("steps.talkAlt")}
                                            className="h-full w-full object-cover"
                                        />
                                        <div className="absolute inset-x-3 bottom-3 flex flex-col gap-2">
                                            <p className="ml-auto max-w-[80%] rounded-sm bg-primary-400 px-3 py-2 text-sm font-semibold leading-snug text-canvas-950">{t("steps.you")}</p>
                                            <p className="max-w-[92%] rounded-sm bg-[#0b130e]/90 px-3 py-2 text-sm leading-snug text-white backdrop-blur-sm">{t("steps.reply")}</p>
                                            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/70">{t("steps.example")}</p>
                                        </div>
                                    </div>
                                    <figcaption className="mt-5 grid grid-cols-[3.5rem_1fr] gap-x-3">
                                        <span className="pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary-200">{t("steps.fig", {n: "2c"})}</span>
                                        <span>
                                            <span className="block font-display text-3xl font-bold leading-none text-white">{t("steps.talkTitle")}</span>
                                            <span className="mt-2 block text-base leading-relaxed text-ink-200">{t("steps.talkBody")}</span>
                                            <Link href={TALK_HREF} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-white underline decoration-white/40 underline-offset-[6px] transition-colors hover:decoration-primary-400">
                                                {t("steps.talkCta")}
                                                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                                            </Link>
                                        </span>
                                    </figcaption>
                                </figure>
                            </li>
                        </ol>
                        {/* The text pages carry the explanation (SEO lane S3): one quiet row of links, not more words here. */}
                        <p className="mt-12 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-200 pt-4 text-sm font-bold">
                            <Link href={HOW_IT_WORKS_HREF} className="inline-flex min-h-11 items-center text-white underline decoration-white/30 underline-offset-[6px] hover:decoration-primary-400">{t("steps.howItWorks")}</Link>
                            <Link href={ARK_HOW_IT_WORKS_HREF} className="inline-flex min-h-11 items-center text-white underline decoration-white/30 underline-offset-[6px] hover:decoration-primary-400">{t("steps.howTheArkWorks")}</Link>
                        </p>
                    </section>

                    {/* 3a. In rhythm with its nature (lane ark-sd-align): one real animal's day against its System Dynamics, and the loop. */}
                    {rhythmPick ? (
                        <section aria-labelledby="home-rhythm-title" className="pt-24 md:pt-32">
                            <header className="grid gap-y-4 border-t border-line-200 pt-3 md:grid-cols-12 md:gap-x-8">
                                <p className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300 md:col-span-12">
                                    <span>{t("rhythm.eyebrow")}</span>
                                </p>
                                <h2 id="home-rhythm-title" className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:col-span-7 md:text-6xl">{t("rhythm.title")}</h2>
                                <p className="max-w-xl self-end text-base leading-relaxed text-ink-200 md:col-span-5 md:text-lg">{t("rhythm.line")}</p>
                            </header>
                            <div className="mt-8 md:mt-10">
                                <HomeRhythm
                                    pick={rhythmPick}
                                    words={{eyebrow: t("rhythm.eyebrow"), title: t("rhythm.title"), line: t("rhythm.line"), sd: t("rhythm.sd"), ark: t("rhythm.ark"), live: t("rhythm.live"), kind: t("rhythm.kind"), step: t("rhythm.step"), see: t("rhythm.see"), by: t("rhythm.by")}}
                                />
                            </div>
                            {/* What the dotted line is, for anyone who has never heard the term (owner, 2026-11-16): an "i", the
                                question, and the plainest answer, opened by a tap (a native disclosure: no script, crawlable). */}
                            <details className="group mt-3 max-w-2xl">
                                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-white/75 transition-colors hover:text-white [&::-webkit-details-marker]:hidden">
                                    <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/45 font-serif text-[12px] font-bold italic leading-none group-open:border-primary-400 group-open:text-primary-200">i</span>
                                    <span className="underline decoration-white/25 underline-offset-4">{t("rhythm.whatTitle")}</span>
                                </summary>
                                <p className="pb-1 pl-7 text-sm leading-relaxed text-ink-200">{t("rhythm.whatBody")}</p>
                            </details>
                        </section>
                    ) : null}

                    {/* 3b. The shared Ark (CC 3): every animal caught comes aboard; the live counts, a still, the way in. */}
                    <HomeArkBand
                        locale={locale}
                        counts={arkCounts}
                        words={{
                            eyebrow: t("ark.eyebrow"),
                            title: t("ark.title"),
                            animals: t("ark.animals"),
                            bringers: t("ark.bringers"),
                            cta: t("ark.cta"),
                            alt: t("ark.alt")
                        }}
                    />

                    {/* 4. A day on the Ark: the head here, the day itself full bleed below. */}
                    <section aria-labelledby="home-day-title" className="pt-24 md:pt-32">
                        <SectionHead id="home-day-title" index="02" eyebrow={t("day.eyebrow")} title={t("day.title")} intro={t("day.intro")} />
                    </section>
                </div>

                <div className="mt-10 md:mt-14">
                    <HomeArkDay frames={dayFrames} locale={locale} words={{awake: t("day.awake"), awakeLabel: t("day.awakeLabel"), date: t("day.date")}} />
                </div>

                <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                    {/* 5. Who eats whom (S3's compact explorer, its own heading set in this page's section style); nothing when it can't be read. */}
                    {foodChains.length ? (
                        <section aria-labelledby="home-food-chain-title" className="pt-24 md:pt-32">
                            <SectionHead id="home-food-chain-title" index="03" eyebrow={t("foodChain.eyebrow")} title={t("foodChain.title")} />
                            <div className="mt-10 md:mt-14">
                                <HomeFoodChains chains={foodChains} locale={locale} arkHref={getLocalePath(locale, "/ark")} words={{eats: t("foodChain.eats"), seeInArk: (animal) => t("foodChain.seeInArk", {animal})}} />
                            </div>
                            <p className="mt-10">
                                <Link href="/ark/food-chain" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-200/60 px-5 text-sm font-bold text-white transition-colors hover:border-primary-400 hover:bg-primary-400 hover:text-canvas-950">
                                    {t("foodChain.more")} <span aria-hidden="true">→</span>
                                </Link>
                            </p>
                        </section>
                    ) : null}

                    {/* 6. Populations over time. */}
                    <section aria-labelledby="home-population-title" className="pt-24 md:pt-32">
                        <SectionHead id="home-population-title" index="04" eyebrow={t("population.eyebrow")} title={t("population.title")} intro={t("population.intro")} />
                        <div className="mt-10 md:mt-14">
                            <HomeArkPopulations
                                locale={locale}
                                words={{
                                    total: t("population.total"),
                                    backfill: t("population.backfill"),
                                    day24: t("population.day24"),
                                    same: t("population.same"),
                                    unavailable: t("population.unavailable"),
                                    axisStart: t("population.axisStart"),
                                    axisNow: t("population.axisNow"),
                                    legend: t("population.legend")
                                }}
                            />
                        </div>
                    </section>

                    {/* 7. Get the app. */}
                    <Anchor id="download" className="md:-top-24" />
                    <section aria-labelledby="home-app-title" className="py-24 md:py-32">
                        <div className="grid gap-10 border-t border-line-200 pt-10 md:grid-cols-12 md:gap-8 md:pt-14">
                            <div className="flex flex-col gap-5 md:col-span-8">
                                <p className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300">
                                    <span className="text-primary-200">05</span>
                                    <span>{t("app.eyebrow")}</span>
                                </p>
                                <h2 id="home-app-title" className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:text-6xl">{t("app.title")}</h2>
                                <p className="text-base text-ink-200 md:text-lg">{t("app.body")}</p>
                                <StoreBadges locale={locale} placement="home_download" t={t} />
                            </div>
                            <figure className="hidden flex-col items-start gap-3 md:col-span-4 md:flex md:items-end">
                                <div className="rounded-sm bg-white p-4 shadow-[0_18px_60px_rgba(0,0,0,0.25)]">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={`${ART}/qr-get-app.svg`} alt={t("app.qrAlt")} width={144} height={144} loading="lazy" className="h-36 w-36" />
                                </div>
                                <figcaption className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-300">{t("app.qr")}</figcaption>
                            </figure>
                        </div>
                    </section>
                </div>
            </>
        );
    } finally {
        finishDevRequestTimer(timer, {locale});
    }
}
