import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import HomeArkHero, {HERO_OPENING_SCRIPT} from "@/app/[locale]/(composited)/(home)/_components/home-ark-hero";
import HomeArkDay, {type HomeArkDayFrame} from "@/app/[locale]/(composited)/(home)/_components/home-ark-day";
import HomeArkWeek from "@/app/[locale]/(composited)/(home)/_components/home-ark-week";
import type {HomeArkPinView} from "@/app/[locale]/(composited)/(home)/_components/home-ark-pins";
import HomeLoopVideo from "@/app/[locale]/(composited)/(home)/_components/home-loop-video";
import HomePhotoWall from "@/app/[locale]/(composited)/(home)/_components/home-photo-wall";
import HomeRobloxBand from "@/app/[locale]/(composited)/(home)/_components/home-roblox-band";
import SectionHead, {StepLabel} from "@/app/[locale]/(composited)/(home)/_components/home-section-head";
import Anchor from "@/app/[locale]/(composited)/_components/anchor";
import {ARK_HOW_IT_WORKS_HREF, HOW_IT_WORKS_HREF, TALK_HREF} from "@/data/public-navigation";
import PlatformStoreBadges from "@/components/store/platform-store-badges";
import {EXAMPLE_TEN, exampleDays} from "@/components/ark-week/example";
import WeekLink from "@/components/ark-week/week-link";
import SeasonSign, {HEART} from "@/components/season/season-signs";
import {readHomePhotoWall, type HomeWallPhoto} from "@/data/home-photo-wall";
import {readRobloxShots, readRobloxTrailer} from "@/data/roblox-shots";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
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
import {loadArkWeek} from "@/lib/ark-week/on";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {seasonWordsOf} from "@/lib/season-words";
import {speciesPictureSrc} from "@/data/species-artwork-index";

/**
 * The home page. Landing photos lane (owner 2026-12-11, "showcase more photography from our users"), then the same day
 * (owner: "you also got rid of a lot from the old homepage which I said I liked, like the changing time / pause position
 * scrolling effect and the Ark in the header"): the Ark first again, then people's photographs.
 *
 *   The hero: the live Ark (the real Komodo opening, then the world), under the motto "Every animal has a lesson." and
 *   the app as its one button; pins on real animals aboard, each with the real photo that brought it aboard.
 *
 *   Then the app's own loop, in its order (29 Dec 2026): what a person does, and what comes of it.
 *   1. Photograph it: today's photo wall, twelve of the best public captures, rotated by the day (`data/home-photo-wall.ts`).
 *   2. Learn its lesson: one real animal, its lesson's name and its line.
 *   3. Watch it live: one real day on the Ark's shared clock, as the reader scrolls (the frames pause in place).
 *
 *   Then: talk to it (the Komodo conversation); "AnimalDex Ark: coming soon to Roblox", one slim band
 *   (`ROBLOX_EXPERIENCE_URL` turns it into "Play on Roblox"); get the app.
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
            } as Record<string, string>),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes("/") : undefined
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
        <div className="absolute bottom-3 left-3 right-3 max-w-[18rem] rounded-control bg-[#f4f1e8] px-3 py-2.5 text-[#13221a] shadow-[0_10px_30px_rgba(0,0,0,0.28)]">
            <p className="truncate font-display text-lg font-bold leading-none">{name}</p>
            {latin ? <p className="mt-1 truncate text-[13px] italic leading-tight text-[#13221a]/75">{latin}</p> : null}
            {line ? <p className="mt-2 border-t border-[#13221a]/15 pt-1.5 text-[13px] font-medium leading-snug text-[#13221a]/75">{line}</p> : null}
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
        // The steps are counted only when all three are there: a page that opens on a 3 reads as broken.
        const step = (n: number) => (wall.length && lessonFigure?.lesson ? n : undefined);
        const robloxUrl = robloxExperienceUrl();
        const robloxShots = await readRobloxShots();
        const robloxTrailer = await readRobloxTrailer();
        // "Last one standing", once it is there for everybody: the hero's link, the card and step 3 speak of the week.
        const week = await loadArkWeek() ? arkWeekWordsOf(messages.arkWeek) : null;
        const {left: nLeft, title: lastStanding} = seasonWordsOf(messages.appSeason);
        const weekLive = week ? {quiet: lastStanding, watch: week.watchLive, left: week.leftWatchLive} : null;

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
                        aboardLine: week ? (
                            <span className="flex flex-col gap-1">
                                <span aria-hidden="true" className="flex gap-1"><SeasonSign name="heart" size={14} className={HEART} /></span>
                                {week.cardLine}
                            </span>
                        ) : datedLine(t("steps.aboardLabel", {date: "{date}"}), ABOARD_AT, locale),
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
                        {weekLive ? (
                            <WeekLink data-hero-ark-link="" words={weekLive} language={locale} className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-white/90 underline decoration-white/35 underline-offset-4 transition-colors hover:text-white hover:decoration-white" />
                        ) : (
                            <Link href="/ark" data-hero-ark-link="" className="inline-flex min-h-11 items-center gap-1.5 text-[0.8125rem] font-semibold text-white/70 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60">
                                {t("hero.explore")}
                                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                            </Link>
                        )}
                    </div>
                </HomeArkHero>

                {/* 1. Photograph it: today's photographs, by the people who took them, edge to edge. Nothing when they cannot be read. */}
                {wall.length ? (
                    <section aria-labelledby="home-wall-title" className="pt-16 md:pt-24">
                        <div className="mx-auto w-full max-w-[88rem] px-4 md:px-8">
                            <SectionHead id="home-wall-title" step={step(1)} label={t("steps.s1Title")} title={t("wall.title")} intro={t("wall.intro")} />
                        </div>
                        <div className="mt-8 md:mt-12">
                            <HomePhotoWall photos={wall} words={{alt: (photo) => t("wall.alt", {animal: photo.animal, place: photo.place, handle: photo.handle}), by: (photo) => t("wall.by", {handle: photo.handle})}} />
                        </div>
                    </section>
                ) : null}

                {/* 2. Learn its lesson: a real animal, its lesson's name and its line. Nothing when there is none today. */}
                {lessonFigure?.lesson ? (
                    <section aria-labelledby="home-lesson-title" className="mx-auto w-full max-w-[88rem] px-4 pt-20 md:px-8 md:pt-32">
                        <div className="grid items-center gap-x-10 gap-y-6 md:grid-cols-12">
                            <div className="md:order-2 md:col-span-5">
                                <StepLabel step={step(2)} label={t("steps.s3Title")} />
                                <h2 id="home-lesson-title" className="mt-4 font-display text-[2.75rem] font-bold leading-[0.92] tracking-tight text-white md:text-6xl lg:text-7xl">{lessonFigure.lesson.name}</h2>
                                <p className="mt-4 max-w-md font-display-italic text-xl italic leading-snug text-ink-100 md:mt-5 md:text-2xl">{lessonFigure.lesson.line}</p>
                            </div>
                            <div data-capture-media="" className="md:order-1 md:col-span-7">
                                <figure className="theme-dark relative aspect-[4/3] overflow-hidden rounded-control bg-surface-900">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={lessonFigure.src} alt={lessonFigure.alt} width={960} height={720} loading="lazy" decoding="async" draggable={false} sizes="(min-width: 1024px) 50rem, 92vw" className="h-full w-full select-none object-cover" />
                                    <Specimen name={lessonFigure.animal} latin={lessonFigure.latin ?? ""} line={lessonFigure.credit} />
                                </figure>
                            </div>
                        </div>
                    </section>
                ) : null}

                {/* 3. Watch it live: the head here, the day itself full bleed below (the frames pause as the reader scrolls). */}
                <section aria-labelledby="home-day-title" className="pt-20 md:pt-32">
                    <div className="mx-auto w-full max-w-[88rem] px-4 md:px-8">
                        <SectionHead id="home-day-title" step={step(3)} label={t("steps.s4Title")} title={week ? week.day8 : t("day.title")} intro={week ? week.homeIntro : t("day.intro")} />
                    </div>
                    <div className="mt-8 md:mt-12">
                        {week ? (
                            <HomeArkWeek days={exampleDays(week, nLeft, locale)} ten={EXAMPLE_TEN.map((animal) => ({...animal, src: speciesPictureSrc(animal.slug)}))} template={nLeft} example={week.example} language={locale} />
                        ) : <HomeArkDay frames={dayFrames} locale={locale} words={{awake: t("day.awake"), awakeLabel: t("day.awakeLabel"), date: t("day.date")}} />}
                    </div>
                    {/* From the example to the real one. */}
                    {weekLive ? <div className="mx-auto w-full max-w-[88rem] px-4 pt-6 md:px-8"><WeekLink words={weekLive} language={locale} className="btn btn-second" /></div> : null}
                    {/* The text pages carry the explanation (SEO lane S3): one quiet row of links, not more words here. */}
                    <p className="mx-auto flex w-full max-w-[88rem] flex-wrap gap-x-8 gap-y-2 px-4 pt-6 text-base font-semibold [&_a:hover]:decoration-primary-400 [&_a]:inline-flex [&_a]:min-h-[2.75rem] [&_a]:items-center [&_a]:text-white [&_a]:underline [&_a]:decoration-white/30 [&_a]:underline-offset-[6px] md:px-8">
                        <Link href={HOW_IT_WORKS_HREF}>{t("steps.howItWorks")}</Link>
                        {week ? <Link href={`${HOW_IT_WORKS_HREF}#week`}>{week.dayByDay}</Link> : <Link href={ARK_HOW_IT_WORKS_HREF}>{t("steps.howTheArkWorks")}</Link>}
                    </p>
                </section>

                {/* Talk to it: the Komodo conversation. */}
                <section aria-labelledby="home-talk-title" className="mx-auto w-full max-w-[88rem] px-4 pt-20 md:px-8 md:pt-32">
                    <div className="grid items-center gap-x-10 gap-y-8 md:grid-cols-12">
                        <div className="md:col-span-6 lg:col-span-7">
                            <StepLabel label={t("talk.eyebrow")} />
                            <h2 id="home-talk-title" className="mt-4 font-display text-[2.75rem] font-bold leading-[0.92] tracking-tight text-white md:text-6xl lg:text-7xl">{t("steps.talkTitle")}</h2>
                            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-200 md:text-xl">{t("steps.talkBody")}</p>
                            <p className="mt-6">
                                <Link href={TALK_HREF} className="btn btn-second">{t("steps.talkCta")}</Link>
                            </p>
                        </div>
                        <figure className="md:col-span-5 md:col-start-8 lg:col-span-4 lg:col-start-9">
                            <div className="theme-dark relative grid items-end overflow-hidden rounded-control bg-[#3a2a17] before:aspect-[4/5] before:w-full before:content-[''] before:[grid-area:1/1]">
                                <HomeLoopVideo
                                    sources={[{src: `${ART}/talk-komodo.webm`, type: "video/webm"}, {src: `${ART}/talk-komodo.mp4`, type: "video/mp4"}]}
                                    poster={`${ART}/talk-komodo-960.webp`}
                                    label={t("steps.talkAlt")}
                                    className="absolute inset-0 h-full w-full object-cover"
                                />
                                <div className="relative flex flex-col gap-2 p-3 [grid-area:1/1]">
                                    <p className="ml-auto max-w-[80%] rounded-control rounded-br-tag bg-primary-400 px-3 py-2 text-sm font-semibold leading-snug text-canvas-950">{t("steps.you")}</p>
                                    <p className="max-w-[92%] rounded-control rounded-bl-tag bg-[#0b130e]/90 px-3 py-2 text-sm leading-snug text-white">{t("steps.reply")}</p>
                                    <p className="text-[13px] font-medium text-white/80">{t("steps.example")}</p>
                                </div>
                            </div>
                        </figure>
                    </div>
                </section>

                {/* AnimalDex Ark on Roblox: one slim band, edge to edge. */}
                <HomeRobloxBand
                    url={robloxUrl}
                    shots={robloxShots}
                    trailer={robloxTrailer}
                    words={{
                        title: t("roblox.title"),
                        line: t("roblox.line"),
                        soon: t("roblox.soon"),
                        play: t("roblox.play"),
                        shotAlt: t("roblox.shotAlt"),
                        markAlt: t("roblox.markAlt")
                    }}
                />

                {/* Get the app. */}
                <Anchor id="download" className="md:-top-24" />
                <section aria-labelledby="home-app-title" className="mx-auto w-full max-w-[88rem] px-4 py-20 md:px-8 md:py-28">
                    <div className="grid items-center gap-10 md:grid-cols-12 md:gap-8">
                        <div className="flex flex-col gap-5 md:col-span-8">
                            <h2 id="home-app-title" className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white md:text-6xl">{week ? week.appTitle : t("app.title")}</h2>
                            <p className="text-base text-ink-200 md:text-lg">{t("app.body")}</p>
                            <StoreBadges locale={locale} placement="home_download" t={t} />
                        </div>
                        <figure className="hidden flex-col items-start gap-3 md:col-span-4 md:flex md:items-end">
                            <div className="rounded-control bg-white p-4">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${ART}/qr-get-app.svg`} alt={t("app.qrAlt")} width={144} height={144} loading="lazy" className="h-36 w-36" />
                            </div>
                            <figcaption className="text-[0.9375rem] font-medium text-ink-200">{t("app.qr")}</figcaption>
                        </figure>
                    </div>
                </section>
            </>
        );
    } finally {
        finishDevRequestTimer(timer, {locale});
    }
}
