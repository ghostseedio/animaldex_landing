import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import HomeArkHero, {HERO_OPENING_SCRIPT} from "@/app/[locale]/(composited)/(home)/_components/home-ark-hero";
import HomeArkDay, {type HomeArkDayFrame} from "@/app/[locale]/(composited)/(home)/_components/home-ark-day";
import type {HomeArkPinView} from "@/app/[locale]/(composited)/(home)/_components/home-ark-pins";
import HomeLoopVideo from "@/app/[locale]/(composited)/(home)/_components/home-loop-video";
import HomePhotoWall from "@/app/[locale]/(composited)/(home)/_components/home-photo-wall";
import HomeRobloxBand from "@/app/[locale]/(composited)/(home)/_components/home-roblox-band";
import SectionHead from "@/app/[locale]/(composited)/(home)/_components/home-section-head";
import Anchor from "@/app/[locale]/(composited)/_components/anchor";
import {ARK_HOW_IT_WORKS_HREF, HOW_IT_WORKS_HREF, TALK_HREF} from "@/data/public-navigation";
import PlatformStoreBadges from "@/components/store/platform-store-badges";
import {readHomePhotoWall, type HomeWallPhoto} from "@/data/home-photo-wall";
import {readRobloxShots, readRobloxTrailer} from "@/data/roblox-shots";
import {HOME_WALL_SIZE} from "@/lib/home-photo-wall";
import {robloxExperienceUrl} from "@/lib/roblox-experience";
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
 * The home page. Landing photos lane (owner 2026-12-11, "showcase more photography from our users"), then the same day
 * (owner: "you also got rid of a lot from the old homepage which I said I liked, like the changing time / pause position
 * scrolling effect and the Ark in the header"): the Ark first again, then people's photographs.
 *
 *   1. The hero: the live Ark (the real Komodo opening, then the world), under the motto "Every animal has a lesson."
 *      and the app as its one button; pins on real animals aboard, each with the real photo that brought it aboard.
 *   2. A day on the Ark: one real day of the shared clock, as the reader scrolls (the frames pause in place).
 *   3. Today's photo wall: twelve of the best public captures, rotated by the day (`data/home-photo-wall.ts`).
 *   4. One lesson, shown: a real animal, its lesson's name and its line.
 *   5. Talk to it (the Komodo conversation).
 *   6. "AnimalDex Ark: coming soon to Roblox", one slim band (`ROBLOX_EXPERIENCE_URL` turns it into "Play on Roblox").
 *   7. Get the app.
 *
 * Every capture photo here (wall, lesson, pins) passed the same rules: top grades, wild, clear, credited, no people, no
 * one possibly under 18, and called authentic AND original by the identity model (no photos of screens or prints:
 * `looksRephotographed`). The food chain, populations and rhythm stay on How the Ark works.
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

function shortDate(ms: number, locale: string) {
    return new Intl.DateTimeFormat(locale, {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"}).format(new Date(ms));
}

/** A line with its day in it, "Photographed {date}": the day is marked as one for whoever reads the page's code. */
function datedLine(line: string, ms: number, locale: string) {
    const [before, after] = line.split("{date}");
    return <>{before}<time dateTime={new Date(ms).toISOString().slice(0, 10)}>{shortDate(ms, locale)}</time>{after}</>;
}

/** The figure's specimen label: what it is, its scientific name in italic, and where or when. */
function Specimen({name, latin, line}: {name: string; latin: string; line: string}) {
    return (
        <div className="absolute bottom-3 left-3 right-3 max-w-[18rem] rounded-sm bg-[#f4f1e8] px-3 py-2.5 text-[#13221a] shadow-[0_10px_30px_rgba(0,0,0,0.28)]">
            <p className="truncate font-display text-lg font-bold leading-none">{name}</p>
            {latin ? <p className="mt-1 truncate text-[13px] italic leading-tight text-[#13221a]/75">{latin}</p> : null}
            {line ? <p className="mt-2 border-t border-[#13221a]/15 pt-1.5 text-[11px] font-semibold uppercase leading-snug tracking-[0.12em] text-[#13221a]/70">{line}</p> : null}
        </div>
    );
}

/** For a preload link: without it the browser gives a preloaded picture the lowest priority. (The types know it on `<img>` only.) */
const FETCH_FIRST = {fetchPriority: "high"};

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


/** The animal "one lesson, shown" is about: a real public photo (medium size), credited, and its lesson. */
type LessonFigure = {src: string; alt: string; animal: string; latin: string | null; credit: string; lesson: {name: string; line: string} | null};

function figureOf(photo: HomeWallPhoto, t: ScopedTranslator): LessonFigure {
    return {
        src: photo.medium,
        alt: t("wall.alt", {animal: photo.animal, place: photo.place, handle: photo.handle}),
        animal: photo.animal,
        latin: photo.latin,
        credit: `${photo.place} · ${t("wall.by", {handle: photo.handle})}`,
        lesson: photo.lesson
    };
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

        // The opening's real frame: the owner's own footage of a wild Komodo dragon (Komodo Island, Komodo National Park, 14 October 2026),
        // one frame each for wide and tall screens, cut clear of passers-by (`public/images/home/ark/real-komodo-*`).
        const realWide = (format: string) => [1024, 1480].map((width) => `${ART}/real-komodo-wide-${width}.${format} ${width}w`).join(", ");
        const realTall = (format: string) => [480, 680].map((width) => `${ART}/real-komodo-tall-${width}.${format} ${width}w`).join(", ");
        const posterWide = (format: string) => [1280, 1920, 2400].map((width) => `${ART}/poster-wide-${width}.${format} ${width}w`).join(", ");
        const posterTall = (format: string) => [640, 828, 1080].map((width) => `${ART}/poster-tall-${width}.${format} ${width}w`).join(", ");
        // (No clock or date: the poster is one fixed render, and a days-old stamp read as "now" on phones.)
        const posterCaption = t("hero.poster");
        const cardSizes = "(min-width: 1024px) 16rem, (min-width: 768px) 14rem, (min-width: 640px) 11rem, 8.75rem";
        const dayFrames = DAY_FRAMES.map((frame) => dayFrame(frame, t, locale));
        // Today's photographs: the hero's pins, the wall and the animal with a lesson (read through the fetch cache; empty = they leave).
        const photos = await timeDevStep(timer, "photo-wall", () => readHomePhotoWall().catch(() => null));
        const wall = photos && photos.wall.length >= HOME_WALL_SIZE ? photos.wall.slice(0, HOME_WALL_SIZE) : [];
        const pins: HomeArkPinView[] = (photos?.pins ?? []).map((pin) => ({
            animalId: pin.animalId,
            captureId: pin.captureId,
            href: pin.href,
            thumb: pin.thumb,
            animal: pin.animal,
            place: pin.place,
            handle: pin.handle,
            alt: t("wall.alt", {animal: pin.animal, place: pin.place, handle: pin.handle})
        }));
        const byTemplate = t("wall.by", {handle: "{handle}"});
        const lessonPhoto = photos?.lessonPhoto ?? photos?.stepsPhoto ?? null;
        const lessonFigure = lessonPhoto ? figureOf(lessonPhoto, t) : null;
        const robloxUrl = robloxExperienceUrl();
        const robloxShots = await readRobloxShots();
        const robloxTrailer = await readRobloxTrailer();

        return (
            <>
                {/* No FAQPage: the questions left the page (2026-11-01), and the markup has to match what is shown. */}
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(homeSchema)}} />
                {/* The hero's real frame, fetched first; and whether the opening already played this session (before the first paint). */}
                <link rel="preload" as="image" type="image/avif" media="(min-width: 768px)" imageSrcSet={realWide("avif")} imageSizes="100vw" {...FETCH_FIRST} />
                <link rel="preload" as="image" type="image/avif" media="(max-width: 767px)" imageSrcSet={realTall("avif")} imageSizes="100vw" {...FETCH_FIRST} />
                <script dangerouslySetInnerHTML={{__html: HERO_OPENING_SCRIPT}} />

                {/* 1. The live Ark, the motto, the app; pins on real animals aboard. */}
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
                        catchLine: datedLine(t("steps.catchLabel", {date: "{date}"}), CAPTURED_AT, locale),
                        aboardLine: datedLine(t("steps.aboardLabel", {date: "{date}"}), ABOARD_AT, locale),
                        catchArt: <Picture name="catch-komodo" widths={[480, 960]} alt="" sizes={cardSizes} className="h-full w-full object-cover object-[50%_20%]" loading="eager" fetchPriority="low" />,
                        aboardArt: <Picture name="aboard-komodo" widths={[480, 720]} alt="" sizes={cardSizes} className="h-full w-full object-cover object-[50%_20%]" loading="eager" fetchPriority="low" />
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
                    pins={pins}
                    pinWords={{aboard: t("pins.aboard"), byTemplate, open: t("pins.open")}}
                >
                    {/* The motto is the one tagline (owner 2026-12-10, "nothing else"); the line under it says what the app does. */}
                    <h1 className="max-w-5xl font-display text-[3.1rem] font-extrabold uppercase leading-[0.86] tracking-[-0.005em] text-white [text-wrap:balance] sm:text-7xl lg:text-[6.25rem]">{t("hero.slogan")}</h1>
                    <p className="mt-4 max-w-2xl font-display-italic text-xl font-semibold italic leading-snug text-white/90 [text-wrap:balance] sm:text-2xl lg:mt-5 lg:text-[1.9rem]">{t("hero.sub")}</p>
                    {/* The store badge is the hero's one button; the Ark is a quiet text link under it. */}
                    <div className="mt-7 flex flex-col items-start gap-y-3">
                        <StoreBadges locale={locale} placement="home_hero" t={t} />
                        <Link href="/ark" data-hero-ark-link="" className="inline-flex min-h-11 items-center gap-1.5 text-[0.8125rem] font-semibold text-white/70 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60">
                            {t("hero.explore")}
                            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                        </Link>
                    </div>
                </HomeArkHero>

                {/* 2. A day on the Ark: the head here, the day itself full bleed below (the frames pause as the reader scrolls). */}
                <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                    <section aria-labelledby="home-day-title" className="pt-16 md:pt-24">
                        <SectionHead id="home-day-title" index="01" eyebrow={t("day.eyebrow")} title={t("day.title")} intro={t("day.intro")} />
                    </section>
                </div>
                <div className="mt-10 md:mt-14">
                    <HomeArkDay frames={dayFrames} locale={locale} words={{awake: t("day.awake"), awakeLabel: t("day.awakeLabel"), date: t("day.date")}} />
                </div>

                {/* 3. Today's photographs, by the people who took them: a flush grid, edge to edge. Nothing when they cannot be read. */}
                {wall.length ? (
                    <section aria-labelledby="home-wall-title" className="pt-24 md:pt-32">
                        <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                            <SectionHead id="home-wall-title" index="02" eyebrow={t("wall.eyebrow")} title={t("wall.title")} intro={t("wall.intro")} />
                        </div>
                        <div className="mt-8 md:mt-12">
                            <HomePhotoWall photos={wall} words={{alt: (photo) => t("wall.alt", {animal: photo.animal, place: photo.place, handle: photo.handle}), by: (photo) => t("wall.by", {handle: photo.handle})}} />
                        </div>
                    </section>
                ) : null}

                <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                    {/* 4. One lesson, shown: a real animal, its lesson's name and its line. Nothing when there is none today. */}
                    {lessonFigure?.lesson ? (
                        <section aria-labelledby="home-lesson-title" className="pt-24 md:pt-32">
                            <p className="flex items-center gap-3 border-t border-line-200 pt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300">
                                <span className="text-primary-200 [font-variant-numeric:tabular-nums]">03</span>
                                <span>{t("lesson.eyebrow")}</span>
                            </p>
                            <div className="mt-8 grid items-center gap-x-10 gap-y-8 md:mt-10 md:grid-cols-12">
                                <div data-capture-media="" className="md:col-span-7">
                                    <figure className="theme-dark relative aspect-[4/3] overflow-hidden rounded-sm bg-surface-900">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={lessonFigure.src} alt={lessonFigure.alt} width={960} height={720} loading="lazy" decoding="async" draggable={false} sizes="(min-width: 1024px) 50rem, 92vw" className="h-full w-full select-none object-cover" />
                                        <Specimen name={lessonFigure.animal} latin={lessonFigure.latin ?? ""} line={lessonFigure.credit} />
                                    </figure>
                                </div>
                                <div className="md:col-span-5">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-200">{t("lesson.kicker")}</p>
                                    <h2 id="home-lesson-title" className="mt-3 font-display text-[2.75rem] font-bold leading-[0.92] tracking-tight text-white [text-wrap:balance] md:text-6xl lg:text-7xl">{lessonFigure.lesson.name}</h2>
                                    <p className="mt-5 max-w-md font-display-italic text-xl italic leading-snug text-ink-100 md:text-2xl">{lessonFigure.lesson.line}</p>
                                </div>
                            </div>
                            {/* The text pages carry the explanation (SEO lane S3): one quiet row of links, not more words here. */}
                            <p className="mt-12 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-200 pt-4 text-sm font-bold">
                                <Link href={HOW_IT_WORKS_HREF} className="inline-flex min-h-11 items-center text-white underline decoration-white/30 underline-offset-[6px] hover:decoration-primary-400">{t("steps.howItWorks")}</Link>
                                <Link href={ARK_HOW_IT_WORKS_HREF} className="inline-flex min-h-11 items-center text-white underline decoration-white/30 underline-offset-[6px] hover:decoration-primary-400">{t("steps.howTheArkWorks")}</Link>
                            </p>
                        </section>
                    ) : null}

                    {/* 5. Talk to it: the Komodo conversation. */}
                    <section aria-labelledby="home-talk-title" className="pt-24 md:pt-32">
                        <p className="flex items-center gap-3 border-t border-line-200 pt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300">
                            <span className="text-primary-200 [font-variant-numeric:tabular-nums]">04</span>
                            <span>{t("talk.eyebrow")}</span>
                        </p>
                        <div className="mt-8 grid items-center gap-x-10 gap-y-8 md:mt-10 md:grid-cols-12">
                            <div className="md:col-span-6 lg:col-span-7">
                                <h2 id="home-talk-title" className="font-display text-[2.75rem] font-bold leading-[0.92] tracking-tight text-white [text-wrap:balance] md:text-6xl lg:text-7xl">{t("steps.talkTitle")}</h2>
                                <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-200 md:text-xl">{t("steps.talkBody")}</p>
                                <p className="mt-8">
                                    <Link href={TALK_HREF} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-200/60 px-5 text-sm font-bold text-white transition-colors hover:border-primary-400 hover:bg-primary-400 hover:text-canvas-950">
                                        {t("steps.talkCta")}
                                        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                                    </Link>
                                </p>
                            </div>
                            <figure className="md:col-span-5 md:col-start-8 lg:col-span-4 lg:col-start-9">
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
                            </figure>
                        </div>
                    </section>
                </div>

                {/* 6. AnimalDex Ark on Roblox: one slim band, edge to edge. */}
                <HomeRobloxBand
                    url={robloxUrl}
                    shots={robloxShots}
                    trailer={robloxTrailer}
                    words={{
                        eyebrow: t("roblox.eyebrow"),
                        title: t("roblox.title"),
                        line: t("roblox.line"),
                        soon: t("roblox.soon"),
                        play: t("roblox.play"),
                        shotAlt: t("roblox.shotAlt"),
                        markAlt: t("roblox.markAlt")
                    }}
                />

                <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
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
