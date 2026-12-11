import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import HomeHero, {HERO_LITE_SCRIPT} from "@/app/[locale]/(composited)/(home)/_components/home-hero";
import HomeLoopVideo from "@/app/[locale]/(composited)/(home)/_components/home-loop-video";
import HomeArkBand from "@/app/[locale]/(composited)/(home)/_components/home-ark-band";
import HomePhotoWall from "@/app/[locale]/(composited)/(home)/_components/home-photo-wall";
import HomeRobloxBand from "@/app/[locale]/(composited)/(home)/_components/home-roblox-band";
import SectionHead from "@/app/[locale]/(composited)/(home)/_components/home-section-head";
import Anchor from "@/app/[locale]/(composited)/_components/anchor";
import {ARK_HOW_IT_WORKS_HREF, HOW_IT_WORKS_HREF, TALK_HREF} from "@/data/public-navigation";
import PlatformStoreBadges from "@/components/store/platform-store-badges";
import {readArkHomeCounts} from "@/data/ark-home-counts";
import {readHomePhotoWall, type HomeWallPhoto} from "@/data/home-photo-wall";
import {readRobloxShots} from "@/data/roblox-shots";
import {HOME_WALL_SIZE} from "@/lib/home-photo-wall";
import {robloxExperienceUrl} from "@/lib/roblox-experience";
import {getCatalogSpeciesPower} from "@/lib/species-power";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {ARK_RENDER_IMAGE} from "@/lib/seo/ark-pages";
import {homeFeatureList} from "@/lib/seo/home-features";
import {homeJsonLd, jsonLdHtml} from "@/lib/seo/structured-data";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator, type ScopedTranslator} from "@/loaders/translation";
import {createDevRequestTimer, finishDevRequestTimer, timeDevStep} from "@/lib/dev-request-timing";

/**
 * The home page (landing photos lane, owner 2026-12-11: "showcase more photography from our users, maybe it's too
 * focused on the Ark"): people's photographs first, the Ark one section near the foot.
 *
 *   1. The hero: a real Komodo dragon (a frame of the owner's own footage) and its capture card behind the motto,
 *      "Every animal has a lesson.", with the app as the one button and the Ark a quiet link.
 *   2. Today's photo wall: twelve of the best public captures, rotated by the day (`data/home-photo-wall.ts`).
 *   3. Three steps: photograph it, it becomes your card, learn its lesson, one real animal across all three.
 *   4. One lesson, shown: another real animal, its lesson's name and its line.
 *   5. Talk to it (the Komodo conversation).
 *   6. "AnimalDex Ark: coming soon to Roblox", one slim band (`ROBLOX_EXPERIENCE_URL` turns it into "Play on Roblox").
 *   7. The Ark: every animal you catch lives on in it. (Its clock, food chain and populations are on How the Ark works.)
 *   8. Get the app.
 *
 * Words are few on purpose: the text pages (/how-it-works, /ark/how-it-works, /about) carry the explanation. Honest by
 * construction: every photo is a real public capture by a named person who shared it; nothing personal reaches the page.
 */

const ART = "/images/home/ark";

/** The Komodo dragon's capture (a player's public card, shown without their name). */
const CAPTURED_AT = Date.UTC(2026, 9, 14);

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

function shortDate(ms: number, locale: string) {
    return new Intl.DateTimeFormat(locale, {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"}).format(new Date(ms));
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


/** The one animal the three steps follow: a real public photo (medium size) and what the app makes of it. */
type StepFigure = {
    src: string;
    alt: string;
    animal: string;
    latin: string | null;
    /** "by @user" and the place, when the photo is a person's public capture. */
    credit: string | null;
    grade: number | null;
    lesson: {name: string; line: string} | null;
};

function figureOf(photo: HomeWallPhoto, t: ScopedTranslator): StepFigure {
    const by = t("wall.by", {handle: photo.handle});
    return {
        src: photo.medium,
        alt: t("wall.alt", {animal: photo.animal, place: photo.place, handle: photo.handle}),
        animal: photo.animal,
        latin: photo.latin,
        credit: `${photo.place} · ${by}`,
        grade: photo.grade,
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
        const cardSizes = "(min-width: 1024px) 16rem, (min-width: 768px) 14rem, (min-width: 640px) 11rem, 8.75rem";
        // Today's photographs: the wall, and the two animals with a lesson (read through the fetch cache; empty = the sections leave).
        const photos = await timeDevStep(timer, "photo-wall", () => readHomePhotoWall().catch(() => null));
        const wall = photos && photos.wall.length >= HOME_WALL_SIZE ? photos.wall.slice(0, HOME_WALL_SIZE) : [];
        const komodoLesson = getCatalogSpeciesPower("komodo-dragon");
        // The three steps follow one animal: a person's photo when there is one today, else the Komodo dragon from the hero.
        const steps: StepFigure = photos?.stepsPhoto
            ? figureOf(photos.stepsPhoto, t)
            : {
                src: `${ART}/catch-komodo-960.webp`,
                alt: t("steps.catchAlt"),
                animal: "Komodo Dragon",
                latin: "Varanus komodoensis",
                credit: null,
                grade: null,
                lesson: komodoLesson?.name && komodoLesson.lesson ? {name: komodoLesson.name, line: komodoLesson.lesson} : null
            };
        const lessonFigure = photos?.lessonPhoto ? figureOf(photos.lessonPhoto, t) : null;
        const plateSizes = "(min-width: 1024px) 28rem, (min-width: 640px) 45vw, 92vw";
        // The Ark band's counts (CC 3): the public read's cached counts with the service role, once per ISR window.
        const arkCounts = await timeDevStep(timer, "ark-counts", () => readArkHomeCounts());
        const robloxUrl = robloxExperienceUrl();
        const robloxShots = await readRobloxShots();

        return (
            <>
                {/* No FAQPage: the questions left the page (2026-11-01), and the markup has to match what is shown. */}
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(homeSchema)}} />
                {/* The hero's real frame, fetched first; a data saver or a 2G/3G connection drops the drift (before the first paint). */}
                <link rel="preload" as="image" type="image/avif" media="(min-width: 768px)" imageSrcSet={realWide("avif")} imageSizes="100vw" />
                <link rel="preload" as="image" type="image/avif" media="(max-width: 767px)" imageSrcSet={realTall("avif")} imageSizes="100vw" />
                <script dangerouslySetInnerHTML={{__html: HERO_LITE_SCRIPT}} />

                {/* 1. The hero: a real animal, the motto, the app. */}
                <HomeHero
                    caption={t("hero.real")}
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
                        art: <Picture name="catch-komodo" widths={[480, 960]} alt="" sizes={cardSizes} className="h-full w-full object-cover" loading="eager" fetchPriority="low" />
                    }}
                >
                    {/* The motto is the one tagline (owner 2026-12-10, "nothing else"); the line under it says what the app does. */}
                    <h1 className="max-w-5xl font-display text-[3.1rem] font-extrabold uppercase leading-[0.86] tracking-[-0.005em] text-white [text-wrap:balance] sm:text-7xl lg:text-[6.25rem]">{t("hero.slogan")}</h1>
                    <p className="mt-4 max-w-2xl font-display-italic text-xl font-semibold italic leading-snug text-white/90 [text-wrap:balance] sm:text-2xl lg:mt-5 lg:text-[1.9rem]">{t("hero.sub")}</p>
                    {/* The store badge is the hero's one button; the Ark is a quiet text link under it. */}
                    <div className="mt-7 flex flex-col items-start gap-y-3">
                        <StoreBadges locale={locale} placement="home_hero" t={t} />
                        <Link href="/ark" className="inline-flex min-h-11 items-center gap-1.5 text-[0.8125rem] font-semibold text-white/70 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60">
                            {t("hero.seeArk")}
                            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                        </Link>
                    </div>
                </HomeHero>

                {/* 2. Today's photographs, by the people who took them: a flush grid, edge to edge. Nothing when they cannot be read. */}
                {wall.length ? (
                    <section aria-labelledby="home-wall-title" className="pt-16 md:pt-24">
                        <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                            <SectionHead id="home-wall-title" index="01" eyebrow={t("wall.eyebrow")} title={t("wall.title")} intro={t("wall.intro")} />
                        </div>
                        <div className="mt-8 md:mt-12">
                            <HomePhotoWall photos={wall} words={{alt: (photo) => t("wall.alt", {animal: photo.animal, place: photo.place, handle: photo.handle}), by: (photo) => t("wall.by", {handle: photo.handle})}} />
                        </div>
                    </section>
                ) : null}

                <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                    {/* 3. Three steps, one animal: its photograph, its card, its lesson. */}
                    <section aria-labelledby="home-steps-title" className="pt-24 md:pt-32">
                        <SectionHead id="home-steps-title" index="02" eyebrow={t("steps.eyebrow")} title={t("steps.title")} />
                        <div data-capture-media="" className="mt-10 md:mt-14">
                            <ol className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                                <li>
                                    <figure>
                                        <div className="theme-dark relative aspect-[4/3] overflow-hidden rounded-sm bg-surface-900">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={steps.src} alt={steps.alt} width={960} height={720} loading="lazy" decoding="async" draggable={false} sizes={plateSizes} className="h-full w-full select-none object-cover" />
                                            <Specimen name={steps.animal} latin={steps.latin ?? ""} line={steps.credit ?? t("steps.catchLabel", {date: shortDate(CAPTURED_AT, locale)})} />
                                        </div>
                                        <figcaption className="mt-5 grid grid-cols-[3.5rem_1fr] gap-x-3">
                                            <span className="pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary-200">{t("steps.fig", {n: "1"})}</span>
                                            <span>
                                                <span className="block font-display text-3xl font-bold leading-none text-white">{t("steps.s1Title")}</span>
                                                <span className="mt-2 block text-base leading-relaxed text-ink-200">{t("steps.s1Body")}</span>
                                            </span>
                                        </figcaption>
                                    </figure>
                                </li>
                                <li>
                                    <figure>
                                        <div className="theme-dark relative aspect-[4/3] overflow-hidden rounded-sm bg-surface-900">
                                            {/* The same photograph, dimmed behind its card: what the app makes of it. */}
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={steps.src} alt="" width={960} height={720} loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full scale-110 select-none object-cover opacity-60 blur-[2px]" />
                                            <div className="absolute inset-0 flex items-center justify-center p-5">
                                                <div className="w-[62%] max-w-[17rem] overflow-hidden rounded-sm bg-[#f4f1e8] shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img src={steps.src} alt="" width={960} height={720} loading="lazy" decoding="async" draggable={false} className="aspect-[4/3] w-full select-none object-cover" />
                                                    <div className="px-3 py-2.5 text-[#13221a]">
                                                        <p className="truncate font-display text-lg font-bold leading-none">{steps.animal}</p>
                                                        {steps.latin ? <p className="mt-1 truncate text-[13px] italic leading-tight text-[#13221a]/75">{steps.latin}</p> : null}
                                                        {steps.grade ? <p className="mt-2 border-t border-[#13221a]/15 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#13221a]/70">{t("steps.cardGrade", {grade: String(steps.grade)})}</p> : null}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        <figcaption className="mt-5 grid grid-cols-[3.5rem_1fr] gap-x-3">
                                            <span className="pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary-200">{t("steps.fig", {n: "2"})}</span>
                                            <span>
                                                <span className="block font-display text-3xl font-bold leading-none text-white">{t("steps.s2Title")}</span>
                                                <span className="mt-2 block text-base leading-relaxed text-ink-200">{t("steps.s2Body")}</span>
                                            </span>
                                        </figcaption>
                                    </figure>
                                </li>
                                <li className="sm:col-span-2 lg:col-span-1">
                                    <figure className="sm:mx-auto sm:max-w-[calc(50%-1rem)] lg:max-w-none">
                                        <div className="theme-dark relative aspect-[4/3] overflow-hidden rounded-sm bg-surface-900">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={steps.src} alt="" width={960} height={720} loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full select-none object-cover" />
                                            <div aria-hidden="true" className="absolute inset-0 bg-[#07110b]/70" />
                                            {steps.lesson ? (
                                                <div className="absolute inset-0 flex flex-col items-start justify-center gap-2 p-5 sm:p-6">
                                                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-200">{t("lesson.kicker")}</p>
                                                    <p className="font-display text-3xl font-bold leading-[0.95] text-white [text-wrap:balance] sm:text-4xl">{steps.lesson.name}</p>
                                                    <p className="max-w-[26ch] font-display-italic text-base italic leading-snug text-white/85 sm:text-lg">{steps.lesson.line}</p>
                                                </div>
                                            ) : null}
                                        </div>
                                        <figcaption className="mt-5 grid grid-cols-[3.5rem_1fr] gap-x-3">
                                            <span className="pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary-200">{t("steps.fig", {n: "3"})}</span>
                                            <span>
                                                <span className="block font-display text-3xl font-bold leading-none text-white">{t("steps.s3Title")}</span>
                                                <span className="mt-2 block text-base leading-relaxed text-ink-200">{t("steps.s3Body")}</span>
                                            </span>
                                        </figcaption>
                                    </figure>
                                </li>
                            </ol>
                        </div>
                        {/* The text pages carry the explanation (SEO lane S3): one quiet row of links, not more words here. */}
                        <p className="mt-12 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-200 pt-4 text-sm font-bold">
                            <Link href={HOW_IT_WORKS_HREF} className="inline-flex min-h-11 items-center text-white underline decoration-white/30 underline-offset-[6px] hover:decoration-primary-400">{t("steps.howItWorks")}</Link>
                            <Link href={ARK_HOW_IT_WORKS_HREF} className="inline-flex min-h-11 items-center text-white underline decoration-white/30 underline-offset-[6px] hover:decoration-primary-400">{t("steps.howTheArkWorks")}</Link>
                        </p>
                    </section>

                    {/* 4. One lesson, shown: another real animal, its lesson's name and its line. Nothing when there is none today. */}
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
                                        <Specimen name={lessonFigure.animal} latin={lessonFigure.latin ?? ""} line={lessonFigure.credit ?? ""} />
                                    </figure>
                                </div>
                                <div className="md:col-span-5">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-200">{t("lesson.kicker")}</p>
                                    <h2 id="home-lesson-title" className="mt-3 font-display text-[2.75rem] font-bold leading-[0.92] tracking-tight text-white [text-wrap:balance] md:text-6xl lg:text-7xl">{lessonFigure.lesson.name}</h2>
                                    <p className="mt-5 max-w-md font-display-italic text-xl italic leading-snug text-ink-100 md:text-2xl">{lessonFigure.lesson.line}</p>
                                </div>
                            </div>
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
                    {/* 7. The Ark (CC 3): every animal caught lives on in it; the live counts, a still, the way in. */}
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

                    {/* 8. Get the app. */}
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
